-- Ejecutar una vez en el SQL Editor de Supabase, después del script de activación.
-- No borra productos, cotizaciones ni citas. Conserva legal_aprobado=false.
-- La API solo acepta este aviso con Next en development, localhost y la opción local activa.
begin;
do $estados$
declare
  regla record;
  columna smallint;
  permitidos text := $$estado_cita in ('Agendada','Asistió','No asistió','Cancelada','Completada')$$;
begin
  select attnum into columna from pg_catalog.pg_attribute
    where attrelid='public.citas'::regclass and attname='estado_cita' and not attisdropped;
  select oid,conkey,contype,pg_catalog.pg_get_expr(conbin,conrelid) as expresion,
    pg_catalog.obj_description(oid,'pg_constraint') as version
    into regla from pg_catalog.pg_constraint
    where conrelid='public.citas'::regclass and conname='citas_estado_cita_check';
  if found then
    if regla.contype<>'c' or regla.conkey is distinct from array[columna]::smallint[] then
      raise exception 'La restricción también afecta otras columnas; requiere revisión. No se modificaron registros.';
    end if;
    if regla.version='stack-estados-citas-v1' then return; end if;
    -- Conserva la expresión original para que los estados históricos sigan siendo válidos.
    permitidos := format('(%s) OR (%s)',regla.expresion,permitidos);
    alter table public.citas drop constraint citas_estado_cita_check;
  end if;
  execute format('alter table public.citas add constraint citas_estado_cita_check check (%s)',permitidos);
  comment on constraint citas_estado_cita_check on public.citas is 'stack-estados-citas-v1';
end;
$estados$;
create or replace function public.reservar_cita_stack(p_datos jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  q public.cotizaciones_leads; i public.inventario; c public.citas; settings jsonb;
  t timestamptz := (p_datos->>'fecha_hora')::timestamptz;
  minutos integer; local_time timestamp; pago text := case when p_datos->>'tipo'='Compra' then null else p_datos->>'preferencia_recepcion_valor' end;
begin
  perform pg_advisory_xact_lock(820260106);
  select valor into settings from public.configuracion_stack where clave='principal';
  minutos := (settings->>'duracion_cita')::integer;
  local_time := t at time zone 'America/Mexico_City';
  if settings is null or (settings->>'legal_aprobado' is distinct from 'true'
    and not coalesce((settings->>'version_privacidad' = 'mock-local-v1'
      and settings->>'privacidad' like '(ESTO ES UN MOCK)%'
      and settings->>'privacidad' like '%(ESTO ES UN MOCK)'
      and p_datos->>'mock_local' = 'true'),false))
    or nullif(settings->>'privacidad','') is null
    or nullif(settings->>'version_privacidad','') is null
    or settings->>'version_privacidad'='pendiente'
    or p_datos->>'consentimiento_version' is distinct from settings->>'version_privacidad'
    then raise exception 'Aviso de privacidad pendiente o consentimiento inválido'; end if;
  if t is null or t<=now() or minutos is null or minutos<10 or minutos>120
    or p_datos->>'lugar' is null or not (settings->'lugares' ? (p_datos->>'lugar'))
    or not (settings->'horarios' ? to_char(local_time,'HH24:MI'))
    or extract(second from local_time)<>0
    or not exists(select 1 from jsonb_array_elements_text(settings->'dias_abiertos') d
      where d::integer=extract(dow from local_time)::integer)
    then raise exception 'Fecha, lugar o duración inválidos'; end if;
  if p_datos->>'tipo' is null or p_datos->>'tipo' not in ('Compra','Venta a STACK')
    then raise exception 'Tipo de cita inválido'; end if;
  if exists(select 1 from public.citas a where coalesce(a.estado_cita,'Agendada') not in ('Cancelada','No asistió')
    and a.fecha_hora<t+make_interval(mins=>minutos)
    and a.fecha_hora+make_interval(mins=>a.duracion_minutos)>t)
    then raise exception 'Horario ocupado'; end if;
  if p_datos->>'tipo'='Compra' then
    if nullif(p_datos->>'inventario_id','') is null or nullif(p_datos->>'cliente_nombre','') is null
      or nullif(p_datos->>'cliente_whatsapp','') is null then raise exception 'Completa equipo y contacto'; end if;
  else
    if pago is null or pago not in ('Efectivo','Transferencia','Trade-In') then raise exception 'Preferencia de pago inválida'; end if;
    select * into q from public.cotizaciones_leads where id=(p_datos->>'cotizacion_id')::uuid for update;
    if q.id is null or q.monto_oferta_preliminar is null or q.monto_oferta_preliminar<=0
      or q.vigencia_hasta is null or q.vigencia_hasta<=now()
      or q.estado_cotizacion is distinct from 'Pendiente' then raise exception 'Cotización no disponible o vencida'; end if;
    if pago='Trade-In' and nullif(p_datos->>'inventario_id','') is null then raise exception 'Selecciona el equipo de Trade-In'; end if;
    update public.cotizaciones_leads set estado_cotizacion='Aceptada' where id=q.id;
  end if;
  if nullif(p_datos->>'inventario_id','') is not null then
    select * into i from public.inventario where id=(p_datos->>'inventario_id')::uuid for update;
    if i.id is null or i.estado is distinct from 'Stock' then raise exception 'Equipo no disponible'; end if;
    update public.inventario set estado='Apartado' where id=i.id;
  end if;
  insert into public.citas(cotizacion_id,inventario_id,fecha_hora,lugar,preferencia_recepcion_valor,estado_cita,
    tipo,cliente_nombre,cliente_whatsapp,ajuste_plaza,duracion_minutos,consentimiento_version)
  values(q.id,i.id,t,p_datos->>'lugar',pago,'Agendada',p_datos->>'tipo',
    p_datos->>'cliente_nombre',p_datos->>'cliente_whatsapp',
    case when p_datos->>'lugar'='Tienda STACK' then 0 else (settings->>'ajuste_plaza')::numeric end,
    minutos,p_datos->>'consentimiento_version') returning * into c;
  return to_jsonb(c)-'cliente_nombre'-'cliente_whatsapp';
end $$;
revoke all on function public.reservar_cita_stack(jsonb) from public, anon, authenticated;
grant execute on function public.reservar_cita_stack(jsonb) to service_role;
update public.configuracion_stack
set valor=valor || jsonb_build_object('privacidad', $mock$(ESTO ES UN MOCK)
AVISO DE PRIVACIDAD Y CONDICIONES PARA PRUEBAS LOCALES
Texto provisional para probar STACK; no es el aviso definitivo para lanzamiento.
[PENDIENTE: nombre o razón social y domicilio del responsable de STACK].
Al llenar y enviar el formulario, tu nombre, WhatsApp y datos de la cotización o cita se guardan en la base de datos de STACK alojada en Supabase. Se utilizan para registrar y gestionar tu solicitud, identificar el equipo y coordinar la visita. Aunque el texto es un mock, los registros enviados a Supabase son reales.
[PENDIENTE: contacto y procedimiento para consultas, corrección, eliminación y demás solicitudes sobre tus datos].
[PENDIENTE: definir conservación, terceros, transferencias y revisar el texto definitivo].
CONDICIONES DE COTIZACIÓN Y CITA
La oferta es preliminar, tiene vigencia de 24 horas y depende de la información declarada. Se confirma tras la revisión física y funcional; puede ajustarse si el estado real difiere. Una cita queda confirmada cuando el sistema muestra el folio. La disponibilidad del horario y del equipo se valida al reservar. Un Trade-In y cualquier diferencia se confirman después de la revisión.
[PENDIENTE: dirección definitiva, garantía, cancelaciones y contrato de compraventa].
(ESTO ES UN MOCK)$mock$, 'version_privacidad','mock-local-v1','legal_aprobado',false)
where clave='principal' and (valor->>'version_privacidad' in ('pendiente','mock-local-v1') or valor->>'version_privacidad' is null);
notify pgrst, 'reload schema';
commit;
select valor->>'version_privacidad' as version_privacidad, valor->>'legal_aprobado' as legal_aprobado
from public.configuracion_stack where clave='principal';
