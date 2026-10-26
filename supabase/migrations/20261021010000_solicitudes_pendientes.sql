begin;
-- Solicitar revisión no equivale a aceptar una cotización.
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
    if q.id is null or q.vigencia_hasta is null or q.vigencia_hasta<=now()
      or q.estado_cotizacion is distinct from 'Pendiente' then raise exception 'Cotización no disponible o vencida'; end if;
    if (settings->'reglas'->q.equipo_familia->>'funcional'='true' and coalesce(q.especificaciones_declaradas->>'funcional','')<>'Sí')
      or (settings->'reglas'->q.equipo_familia->>'sin_bloqueo'='true' and q.especificaciones_declaradas->>'bloqueo' is distinct from 'No')
      or (settings->'reglas'->q.equipo_familia->>'sin_pantalla_rota'='true' and q.especificaciones_declaradas->>'pantalla_rota' is distinct from 'No')
      or (settings->'reglas'->q.equipo_familia->>'sin_piezas_cambiadas'='true' and q.especificaciones_declaradas->>'piezas_cambiadas' is distinct from 'No')
      or (coalesce((settings->'reglas'->q.equipo_familia->>'bateria_minima')::numeric,0)>0 and coalesce((q.especificaciones_declaradas->>'bateria')::numeric,-1)<(settings->'reglas'->q.equipo_familia->>'bateria_minima')::numeric)
      then raise exception 'El equipo no cumple las condiciones para solicitar una revisión'; end if;
    if pago='Trade-In' and nullif(p_datos->>'inventario_id','') is null then raise exception 'Selecciona el equipo de Trade-In'; end if;
    if q.resultado_operacion='Aceptado' and (q.tipo_operacion is distinct from case when pago='Trade-In' then 'Trade-In' else 'Venta a STACK' end
      or (pago='Trade-In' and q.inventario_id is distinct from (p_datos->>'inventario_id')::uuid))
      then raise exception 'Cotización ya aceptada para revisión'; end if;
    update public.cotizaciones_leads set tipo_operacion=case when pago='Trade-In' then 'Trade-In' else 'Venta a STACK' end,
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
  values(q.id,i.id,t,p_datos->>'lugar',pago,'Pendiente de confirmación',p_datos->>'tipo',
    case when q.id is not null then q.cliente_nombre else p_datos->>'cliente_nombre' end,
    case when q.id is not null then q.cliente_whatsapp else p_datos->>'cliente_whatsapp' end,
    case when p_datos->>'lugar'='Tienda STACK' then 0 else (settings->>'ajuste_plaza')::numeric end,
    minutos,p_datos->>'consentimiento_version') returning * into c;
  return to_jsonb(c)-'cliente_nombre'-'cliente_whatsapp';
end $$;

create or replace function public.actualizar_intencion_cotizacion_stack(p_id uuid,p_tipo text,p_inventario_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare q public.cotizaciones_leads; i public.inventario;
begin
  perform pg_advisory_xact_lock(820260106);
  select * into q from public.cotizaciones_leads where id=p_id for update;
  if q.id is null or q.estado_cotizacion is distinct from 'Pendiente' or q.trade_in_aprobado_en is not null or q.resultado_operacion='Aceptado'
    or exists(select 1 from public.citas where cotizacion_id=p_id and coalesce(estado_cita,'Agendada') not in ('Cancelada','No asistió','No_Show','cancelada'))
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

notify pgrst, 'reload schema';
commit;
