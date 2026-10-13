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
-- Nuevas cotizaciones: intención, equipo solicitado y aprobación administrativa.
-- No reclasifica registros ni libera apartados anteriores.
alter table public.cotizaciones_leads add column if not exists tipo_operacion text
  check (tipo_operacion in ('Venta a STACK','Trade-In'));
alter table public.cotizaciones_leads add column if not exists inventario_id uuid references public.inventario(id);
alter table public.cotizaciones_leads add column if not exists trade_in_aprobado_en timestamptz;

-- Conserva el inventario y sus relaciones; controla únicamente la publicación.
alter table public.inventario add column if not exists visible_catalogo boolean not null default true;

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
    if q.resultado_operacion='Aceptado' and (q.tipo_operacion is distinct from case when pago='Trade-In' then 'Trade-In' else 'Venta a STACK' end
      or (pago='Trade-In' and q.inventario_id is distinct from (p_datos->>'inventario_id')::uuid))
      then raise exception 'Cotización ya aceptada para revisión'; end if;
    update public.cotizaciones_leads set estado_cotizacion='Aceptada',
      tipo_operacion=case when pago='Trade-In' then 'Trade-In' else 'Venta a STACK' end,
      inventario_id=case when pago='Trade-In' then (p_datos->>'inventario_id')::uuid else null end
      where id=q.id;
  end if;
  if p_datos->>'tipo'<>'Compra' and pago<>'Trade-In' and nullif(p_datos->>'inventario_id','') is not null
    then raise exception 'Preferencia de pago inválida'; end if;
  if nullif(p_datos->>'inventario_id','') is not null then
    select * into i from public.inventario where id=(p_datos->>'inventario_id')::uuid for update;
    if i.id is null or (not i.visible_catalogo and not coalesce(pago='Trade-In' and q.trade_in_aprobado_en is not null and q.inventario_id=i.id,false)) or (i.estado is distinct from 'Stock' and not coalesce(pago='Trade-In' and q.trade_in_aprobado_en is not null and q.inventario_id=i.id and i.estado='Apartado',false))
      then raise exception 'Equipo no disponible'; end if;
    if p_datos->>'tipo'='Compra' then
      update public.inventario set estado='Apartado' where id=i.id;
    end if;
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


-- Conserva CHECK históricos de resultado, añadiendo el nuevo estado.
do $$ declare r record; begin
  for r in select c.conname,pg_get_expr(c.conbin,c.conrelid) as expression from pg_constraint c
    join pg_attribute a on a.attrelid=c.conrelid and a.attname='resultado_operacion'
    where c.conrelid='public.cotizaciones_leads'::regclass and c.contype='c' and a.attnum=any(c.conkey)
  loop
    if position('Aceptado' in r.expression)=0 then
      execute format('alter table public.cotizaciones_leads drop constraint %I',r.conname);
      execute format('alter table public.cotizaciones_leads add constraint %I check ((%s) or resultado_operacion=''Aceptado'')',r.conname,r.expression);
    end if;
  end loop;
end $$;

-- Guardar revisión y aceptar el trato forman una sola transacción.
create or replace function public.guardar_revision_cotizacion_stack(p_id uuid,p_revision jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare q public.cotizaciones_leads; c public.citas; i public.inventario; resultado text;
begin
  perform pg_advisory_xact_lock(820260106);
  select * into q from public.cotizaciones_leads where id=p_id for update;
  if q.id is null then raise exception 'Cotización no encontrada'; end if;
  resultado:=coalesce(p_revision->>'resultado_operacion',q.resultado_operacion,'Pendiente');
  if resultado not in ('Pendiente','Aceptado','Compra concretada','Compra no concretada') then raise exception 'Resultado inválido'; end if;
  if resultado='Aceptado' then
    if q.tipo_operacion is null then raise exception 'Tipo de cotización inválido'; end if;
    select * into c from public.citas where cotizacion_id=q.id order by created_at desc limit 1 for update;
    if c.id is not null and c.estado_cita in ('Cancelada','No asistió','No_Show','cancelada')
      then raise exception 'Cita de Trade-In no disponible'; end if;
    if q.tipo_operacion='Trade-In' then
      if q.inventario_id is null then raise exception 'Trade-In pendiente no encontrado'; end if;
      if q.trade_in_aprobado_en is null then
        select * into i from public.inventario where id=q.inventario_id for update;
        if i.id is null or i.estado is distinct from 'Stock' then raise exception 'Equipo no disponible'; end if;
        update public.inventario set estado='Apartado' where id=i.id;
        q.trade_in_aprobado_en:=now();
      end if;
    end if;
  end if;
  update public.cotizaciones_leads set
    resultado_operacion=resultado,trade_in_aprobado_en=q.trade_in_aprobado_en,
    clasificacion_validada=case when p_revision ? 'clasificacion_validada' then nullif(p_revision->>'clasificacion_validada','') else q.clasificacion_validada end,
    monto_oferta_final=case when p_revision ? 'monto_oferta_final' then (p_revision->>'monto_oferta_final')::numeric else q.monto_oferta_final end,
    contrato_url=case when p_revision ? 'contrato_url' then p_revision->>'contrato_url' else q.contrato_url end,
    notas_revision=case when p_revision ? 'notas_revision' then p_revision->>'notas_revision' else q.notas_revision end
    where id=q.id returning * into q;
  return to_jsonb(q);
end $$;
revoke all on function public.guardar_revision_cotizacion_stack(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.guardar_revision_cotizacion_stack(uuid,jsonb) to service_role;

create or replace function public.aprobar_trade_in_stack(p_cotizacion_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform pg_advisory_xact_lock(820260106);
  if not exists(select 1 from public.cotizaciones_leads where id=p_cotizacion_id and tipo_operacion='Trade-In')
    then raise exception 'Trade-In pendiente no encontrado'; end if;
  return public.guardar_revision_cotizacion_stack(p_cotizacion_id,'{"resultado_operacion":"Aceptado"}'::jsonb);
end $$;
revoke all on function public.aprobar_trade_in_stack(uuid) from public,anon,authenticated;
grant execute on function public.aprobar_trade_in_stack(uuid) to service_role;

-- La selección se guarda antes de agendar. Una reserva aprobada no puede cambiarse.
create or replace function public.actualizar_intencion_cotizacion_stack(p_id uuid,p_tipo text,p_inventario_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare q public.cotizaciones_leads; i public.inventario;
begin
  perform pg_advisory_xact_lock(820260106);
  select * into q from public.cotizaciones_leads where id=p_id for update;
  if q.id is null or q.estado_cotizacion is distinct from 'Pendiente' or q.trade_in_aprobado_en is not null or q.resultado_operacion='Aceptado'
    then raise exception 'Cotización ya aceptada para revisión'; end if;
  if p_tipo is null or p_tipo not in ('Venta a STACK','Trade-In') then raise exception 'Tipo de cotización inválido'; end if;
  if p_tipo='Trade-In' and p_inventario_id is not null then
    select * into i from public.inventario where id=p_inventario_id for update;
    if i.id is null or i.estado is distinct from 'Stock' or not i.visible_catalogo then raise exception 'Equipo no disponible'; end if;
  end if;
  update public.cotizaciones_leads set tipo_operacion=p_tipo,inventario_id=case when p_tipo='Trade-In' then p_inventario_id else null end
    where id=q.id returning * into q;
  return jsonb_build_object('id',q.id,'tipo_operacion',q.tipo_operacion,'inventario_id',q.inventario_id);
end $$;
revoke all on function public.actualizar_intencion_cotizacion_stack(uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.actualizar_intencion_cotizacion_stack(uuid,text,uuid) to service_role;

-- Agenda administrativa; los bloques internos no exponen sus motivos al catálogo.
alter table public.citas add column if not exists es_bloqueo boolean not null default false;
alter table public.citas add column if not exists motivo_bloqueo text;

create or replace function private.stack_validar_agenda()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform pg_advisory_xact_lock(820260106);
  if new.fecha_hora is null or new.duracion_minutos is null or new.duracion_minutos<1 or new.duracion_minutos>1440
    then raise exception 'Intervalo de agenda inválido'; end if;
  if coalesce(new.estado_cita,'Agendada') not in ('Cancelada','No asistió','No_Show','cancelada') and exists(
    select 1 from public.citas c where c.id is distinct from new.id
    and coalesce(c.estado_cita,'Agendada') not in ('Cancelada','No asistió','No_Show','cancelada')
    and c.fecha_hora < new.fecha_hora+make_interval(mins=>new.duracion_minutos)
    and c.fecha_hora+make_interval(mins=>c.duracion_minutos)>new.fecha_hora)
    then raise exception 'Horario ocupado'; end if;
  if new.cotizacion_id is not null and coalesce(new.estado_cita,'Agendada') not in ('Cancelada','No asistió','No_Show','cancelada')
    and exists(select 1 from public.citas c where c.id is distinct from new.id and c.cotizacion_id=new.cotizacion_id
      and coalesce(c.estado_cita,'Agendada') not in ('Cancelada','No asistió','No_Show','cancelada'))
    then raise exception 'Cotización con cita existente'; end if;
  return new;
end $$;
drop trigger if exists stack_validar_agenda on public.citas;
create trigger stack_validar_agenda before insert or update of fecha_hora,duracion_minutos,estado_cita on public.citas
  for each row execute function private.stack_validar_agenda();

create or replace function public.guardar_cita_admin_stack(p_datos jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  anterior public.citas; c public.citas; q public.cotizaciones_leads; settings jsonb;
  t timestamptz; final_bloqueo timestamptz; local_time timestamp; bloque boolean; minutos integer;
  nombre text; telefono text; estado text; sitio text; motivo text;
begin
  perform pg_advisory_xact_lock(820260106);
  if nullif(p_datos->>'id','') is not null then
    select * into anterior from public.citas where id=(p_datos->>'id')::uuid for update;
    if anterior.id is null then raise exception 'Cita no encontrada'; end if;
  end if;
  select valor into settings from public.configuracion_stack where clave='principal';
  bloque:=case when anterior.id is not null then anterior.es_bloqueo else coalesce((p_datos->>'es_bloqueo')::boolean,false) end;
  t:=coalesce((p_datos->>'fecha_hora')::timestamptz,anterior.fecha_hora);
  estado:=coalesce(p_datos->>'estado_cita',anterior.estado_cita,'Agendada');
  if estado not in ('Agendada','Asistió','No asistió','Cancelada','Completada') then raise exception 'Estado de cita inválido'; end if;
  if t is null or ((anterior.id is null or t is distinct from anterior.fecha_hora) and t<=now()) then raise exception 'Elige un horario futuro'; end if;
  if bloque then
    final_bloqueo:=coalesce((p_datos->>'fin_bloqueo')::timestamptz,anterior.fecha_hora+make_interval(mins=>anterior.duracion_minutos));
    if final_bloqueo is null or final_bloqueo<=t or extract(second from t)<>0 or extract(second from final_bloqueo)<>0 or extract(epoch from final_bloqueo-t)::integer%60<>0
      or (final_bloqueo at time zone 'America/Mexico_City')::date is distinct from (t at time zone 'America/Mexico_City')::date
      then raise exception 'Intervalo de agenda inválido'; end if;
    minutos:=extract(epoch from final_bloqueo-t)::integer/60;
    motivo:=coalesce(p_datos->>'motivo_bloqueo',anterior.motivo_bloqueo);
    if nullif(btrim(motivo),'') is null or length(motivo)>200 then raise exception 'Indica el motivo del bloqueo'; end if;
    sitio:='Agenda interna';
  else
    if anterior.cotizacion_id is not null or (anterior.id is null and nullif(p_datos->>'cotizacion_id','') is not null) then
      select * into q from public.cotizaciones_leads where id=coalesce(anterior.cotizacion_id,(p_datos->>'cotizacion_id')::uuid) for update;
      if q.id is null then raise exception 'Cotización no encontrada'; end if;
      if anterior.id is null and q.resultado_operacion is distinct from 'Aceptado'
        then raise exception 'Acepta la recepción antes de agendar'; end if;
      if exists(select 1 from public.citas a where a.cotizacion_id=q.id and a.id is distinct from anterior.id
        and coalesce(a.estado_cita,'Agendada') not in ('Cancelada','No asistió','No_Show','cancelada'))
        then raise exception 'Cotización con cita existente'; end if;
    end if;
    minutos:=coalesce(anterior.duracion_minutos,(settings->>'duracion_cita')::integer);
    sitio:=coalesce(p_datos->>'lugar',anterior.lugar);
    local_time:=t at time zone 'America/Mexico_City';
    if anterior.id is null or t is distinct from anterior.fecha_hora or sitio is distinct from anterior.lugar then
      if settings is null or sitio is null or not(settings->'lugares' ? sitio)
        or not(settings->'horarios' ? to_char(local_time,'HH24:MI')) or extract(second from local_time)<>0
        or not exists(select 1 from jsonb_array_elements_text(settings->'dias_abiertos') d where d::integer=extract(dow from local_time)::integer)
        then raise exception 'Fecha, lugar o duración inválidos'; end if;
    end if;
    nombre:=coalesce(p_datos->>'cliente_nombre',anterior.cliente_nombre,q.cliente_nombre);
    telefono:=coalesce(p_datos->>'cliente_whatsapp',anterior.cliente_whatsapp,q.cliente_whatsapp);
    if nullif(btrim(nombre),'') is null or length(nombre)>100 or telefono is null or telefono !~ '^\+?[0-9 ()-]+$'
      or length(regexp_replace(telefono,'[^0-9]','','g')) not between 10 and 15 then raise exception 'Revisa nombre y WhatsApp'; end if;
  end if;
  if anterior.id is null then
    insert into public.citas(fecha_hora,lugar,duracion_minutos,estado_cita,es_bloqueo,motivo_bloqueo,
      cotizacion_id,inventario_id,tipo,preferencia_recepcion_valor,cliente_nombre,cliente_whatsapp,ajuste_plaza)
    values(t,sitio,minutos,estado,bloque,motivo,q.id,q.inventario_id,case when q.id is not null then 'Venta a STACK' else null end,
      case when q.tipo_operacion='Trade-In' then 'Trade-In' else null end,btrim(nombre),telefono,
      case when sitio='Tienda STACK' or bloque then 0 else coalesce((settings->>'ajuste_plaza')::numeric,0) end) returning * into c;
  else
    update public.citas set fecha_hora=t,lugar=sitio,duracion_minutos=minutos,estado_cita=estado,motivo_bloqueo=motivo,
      cliente_nombre=btrim(nombre),cliente_whatsapp=telefono where id=anterior.id returning * into c;
  end if;
  if q.id is not null then update public.cotizaciones_leads set cliente_nombre=btrim(nombre),cliente_whatsapp=telefono where id=q.id; end if;
  return to_jsonb(c);
end $$;
revoke all on function public.guardar_cita_admin_stack(jsonb) from public,anon,authenticated;
grant execute on function public.guardar_cita_admin_stack(jsonb) to service_role;

-- Elimina solo la cita o bloqueo; conserva cotizaciones y apartados de inventario.
create or replace function public.eliminar_cita_admin_stack(p_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare eliminado record;
begin
  perform pg_advisory_xact_lock(820260106);
  delete from public.citas where id=p_id returning id,es_bloqueo into eliminado;
  if not found then raise exception 'Cita no encontrada'; end if;
  return jsonb_build_object('id',eliminado.id,'es_bloqueo',eliminado.es_bloqueo);
end $$;
revoke all on function public.eliminar_cita_admin_stack(uuid) from public,anon,authenticated;
grant execute on function public.eliminar_cita_admin_stack(uuid) to service_role;

grant select (visible_catalogo) on public.inventario to anon;
drop policy if exists stack_public_catalog on public.inventario;
create policy stack_public_catalog on public.inventario for select to anon
  using (visible_catalogo and (estado in ('Stock','Apartado') or (estado='Vendido' and mostrar_vendido)));

-- Eliminación de inventario con historial conservado.
begin;
alter table public.inventario add column if not exists eliminado_en timestamptz;
alter table public.inventario drop constraint if exists stack_inventario_eliminado_oculto;
alter table public.inventario add constraint stack_inventario_eliminado_oculto check (eliminado_en is null or visible_catalogo=false);

-- Preserve the row for historical references and financial reporting, while making
-- deletion final for the operational inventory. A deleted SKU is never reused.
create or replace function private.stack_proteger_inventario_eliminado()
returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
  if old.eliminado_en is not null then raise exception 'Este equipo fue eliminado.'; end if;
  return new;
end $$;
drop trigger if exists stack_proteger_inventario_eliminado on public.inventario;
create trigger stack_proteger_inventario_eliminado before update on public.inventario for each row execute function private.stack_proteger_inventario_eliminado();

-- Serialize new links with deletion so a concurrent request cannot attach a new
-- quote or appointment to a deleted product. Existing historical links remain.
create or replace function private.stack_validar_equipo_no_eliminado()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare removed timestamptz;
begin
  if new.inventario_id is not null then
    select eliminado_en into removed from public.inventario where id=new.inventario_id for update;
    if removed is not null then raise exception 'Este equipo fue eliminado.'; end if;
  end if;
  return new;
end $$;
drop trigger if exists stack_equipo_no_eliminado on public.cotizaciones_leads;
create trigger stack_equipo_no_eliminado before insert or update of inventario_id on public.cotizaciones_leads for each row execute function private.stack_validar_equipo_no_eliminado();
drop trigger if exists stack_equipo_no_eliminado on public.citas;
create trigger stack_equipo_no_eliminado before insert on public.citas for each row execute function private.stack_validar_equipo_no_eliminado();

create or replace function public.eliminar_inventario_admin_stack(p_id uuid,p_vinculados boolean,p_cotizaciones integer,p_citas integer)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare item public.inventario%rowtype; quote_ids uuid[]; quote_count integer; appointment_count integer;
begin
  if p_vinculados is null or p_cotizaciones is null or p_citas is null or p_cotizaciones<0 or p_citas<0 then raise exception 'Confirmación de eliminación inválida.'; end if;
  perform pg_advisory_xact_lock(820260106);
  select * into item from public.inventario where id=p_id for update;
  if item.id is null or item.eliminado_en is not null then raise exception 'Equipo no encontrado o ya eliminado.'; end if;
  perform 1 from public.cotizaciones_leads where inventario_id=p_id for update;
  select coalesce(array_agg(id),array[]::uuid[]),count(*) into quote_ids,quote_count from public.cotizaciones_leads where inventario_id=p_id;
  perform 1 from public.citas where inventario_id=p_id or cotizacion_id=any(quote_ids) for update;
  select count(*) into appointment_count from public.citas where inventario_id=p_id or cotizacion_id=any(quote_ids);
  if quote_count<>p_cotizaciones or appointment_count<>p_citas then raise exception 'Los registros vinculados cambiaron. Cierra el aviso y vuelve a revisar.'; end if;
  if p_vinculados then
    delete from public.citas where inventario_id=p_id or cotizacion_id=any(quote_ids);
    delete from public.cotizaciones_leads where id=any(quote_ids);
  end if;
  update public.inventario set eliminado_en=now(),visible_catalogo=false where id=p_id;
  return jsonb_build_object('id',p_id,'cotizaciones',case when p_vinculados then quote_count else 0 end,'citas',case when p_vinculados then appointment_count else 0 end);
end $$;
revoke all on function public.eliminar_inventario_admin_stack(uuid,boolean,integer,integer) from public,anon,authenticated;
grant execute on function public.eliminar_inventario_admin_stack(uuid,boolean,integer,integer) to service_role;
revoke all on function private.stack_proteger_inventario_eliminado() from public,anon,authenticated;
revoke all on function private.stack_validar_equipo_no_eliminado() from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
