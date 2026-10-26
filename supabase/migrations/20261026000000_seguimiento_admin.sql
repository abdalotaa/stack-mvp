-- Seguimiento administrativo: cierres con motivo y decisión transaccional del apartado.
alter table public.citas add column if not exists motivo_cierre text;
alter table public.citas add column if not exists seguimiento_cerrado_en timestamptz;
alter table public.citas add column if not exists decision_apartado text;
alter table public.cotizaciones_leads add column if not exists motivo_cierre text;
alter table public.cotizaciones_leads add column if not exists seguimiento_cerrado_en timestamptz;

create or replace function public.resolver_apartado_admin_stack(p_inventario_id uuid, p_cita_id uuid, p_cotizacion_id uuid, p_decision text)
returns void language plpgsql security definer set search_path='' as $$
declare i public.inventario;
begin
  perform pg_advisory_xact_lock(820260106);
  select * into i from public.inventario where id=p_inventario_id and eliminado_en is null for update;
  if i.id is null or i.estado is distinct from 'Apartado' then return; end if;
  if p_decision is null or p_decision not in ('conservar','liberar') then raise exception 'Elige si quieres conservar o liberar el apartado.'; end if;
  if p_decision='liberar' then
    if exists(select 1 from public.citas c where c.inventario_id=i.id and c.id is distinct from p_cita_id
      and not coalesce(c.es_bloqueo,false) and c.seguimiento_cerrado_en is null
      and coalesce(c.estado_cita,'Agendada') not in ('Cancelada','cancelada','No asistió','No_Show','Completada'))
      or exists(select 1 from public.cotizaciones_leads q where q.inventario_id=i.id and q.id is distinct from p_cotizacion_id
        and coalesce(q.resultado_operacion,'Pendiente') not in ('Compra concretada','Compra no concretada')
        and coalesce(q.estado_cotizacion,'Pendiente')<>'Rechazada' and (q.trade_in_aprobado_en is not null or q.resultado_operacion='Aceptado'))
      then raise exception 'El equipo tiene otro compromiso. Conserva el apartado y revisa las otras operaciones.'; end if;
    update public.inventario set estado='Stock' where id=i.id;
  end if;
end $$;
revoke all on function public.resolver_apartado_admin_stack(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.resolver_apartado_admin_stack(uuid,uuid,uuid,text) to service_role;

create or replace function public.cerrar_cotizacion_admin_stack(p_id uuid,p_datos jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare q public.cotizaciones_leads; motivo text;
begin
  perform pg_advisory_xact_lock(820260106);
  select * into q from public.cotizaciones_leads where id=p_id for update;
  if q.id is null then raise exception 'Cotización no encontrada.'; end if;
  if q.resultado_operacion='Compra concretada' then raise exception 'Esta compra ya está concretada. Revisa su resultado antes de cerrarla.'; end if;
  motivo:=btrim(p_datos->>'motivo_cierre');
  if nullif(motivo,'') is null or length(motivo)>500 then raise exception 'Escribe un motivo de cierre de hasta 500 caracteres.'; end if;
  update public.citas set estado_cita=case when estado_cita in ('Asistió','Completada') then 'Completada'
    when estado_cita in ('No asistió','No_Show') then 'No asistió' else 'Cancelada' end,
    motivo_cierre=motivo,seguimiento_cerrado_en=now(),decision_apartado=p_datos->>'decision_apartado'
    where cotizacion_id=q.id and not coalesce(es_bloqueo,false);
  perform public.resolver_apartado_admin_stack(q.inventario_id,null,q.id,p_datos->>'decision_apartado');
  update public.cotizaciones_leads set resultado_operacion='Compra no concretada',motivo_cierre=motivo,seguimiento_cerrado_en=now()
    where id=q.id returning * into q;
  return to_jsonb(q);
end $$;
revoke all on function public.cerrar_cotizacion_admin_stack(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.cerrar_cotizacion_admin_stack(uuid,jsonb) to service_role;

create or replace function public.guardar_cita_admin_stack(p_datos jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  anterior public.citas; c public.citas; q public.cotizaciones_leads; settings jsonb;
  t timestamptz; final_bloqueo timestamptz; local_time timestamp; bloque boolean; minutos integer;
  nombre text; telefono text; estado text; sitio text; motivo text; cerrar boolean; razon_cierre text;
begin
  perform pg_advisory_xact_lock(820260106);
  if nullif(p_datos->>'id','') is not null then
    select * into anterior from public.citas where id=(p_datos->>'id')::uuid for update;
    if anterior.id is null then raise exception 'Cita no encontrada'; end if;
  end if;
  cerrar:=coalesce((p_datos->>'cerrar_operacion')::boolean,false);
  if cerrar and (anterior.id is null or coalesce(anterior.es_bloqueo,false)) then raise exception 'Selecciona una cita de cliente para cerrar.'; end if;
  if anterior.seguimiento_cerrado_en is not null and not cerrar and coalesce(p_datos->>'estado_cita',anterior.estado_cita) not in ('Cancelada','No asistió','Completada') then raise exception 'Esta operación ya está cerrada. Crea una nueva solicitud para continuar.'; end if;
  select valor into settings from public.configuracion_stack where clave='principal';
  bloque:=case when anterior.id is not null then anterior.es_bloqueo else coalesce((p_datos->>'es_bloqueo')::boolean,false) end;
  t:=coalesce((p_datos->>'fecha_hora')::timestamptz,anterior.fecha_hora);
  estado:=coalesce(p_datos->>'estado_cita',anterior.estado_cita,'Agendada');
  if cerrar then estado:=case when anterior.estado_cita in ('Asistió','Completada') then 'Completada' when anterior.estado_cita in ('No asistió','No_Show') then 'No asistió' else 'Cancelada' end; end if;
  if estado not in ('Pendiente de confirmación','Agendada','Asistió','No asistió','Cancelada','Completada') then raise exception 'Estado de cita inválido'; end if;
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
      if anterior.id is null and q.resultado_operacion is distinct from 'Aceptado' and not coalesce(q.tipo_operacion='Trade-In' and q.trade_in_aprobado_en is not null,false)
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
  if cerrar then
    razon_cierre:=btrim(p_datos->>'motivo_cierre');
    if nullif(razon_cierre,'') is null or length(razon_cierre)>500 then raise exception 'Escribe un motivo de cierre de hasta 500 caracteres.'; end if;
    if c.cotizacion_id is not null then
      perform public.cerrar_cotizacion_admin_stack(c.cotizacion_id,p_datos);
    else
      perform public.resolver_apartado_admin_stack(c.inventario_id,c.id,null,p_datos->>'decision_apartado');
      update public.citas set motivo_cierre=razon_cierre,seguimiento_cerrado_en=now() where id=c.id;
    end if;
  elsif not bloque and estado in ('Cancelada','No asistió') then
    perform public.resolver_apartado_admin_stack(c.inventario_id,c.id,c.cotizacion_id,p_datos->>'decision_apartado');
  end if;
  if p_datos ? 'decision_apartado' then update public.citas set decision_apartado=p_datos->>'decision_apartado' where id=c.id; end if;
  select * into c from public.citas where id=c.id;
  return to_jsonb(c);
end $$;
revoke all on function public.guardar_cita_admin_stack(jsonb) from public,anon,authenticated;
grant execute on function public.guardar_cita_admin_stack(jsonb) to service_role;

-- New API entry point fails before any write if the migration has not been applied.
create or replace function public.atender_cita_admin_stack(p_datos jsonb)
returns jsonb language sql security definer set search_path='' as $$
  select public.guardar_cita_admin_stack(p_datos);
$$;
revoke all on function public.atender_cita_admin_stack(jsonb) from public,anon,authenticated;
grant execute on function public.atender_cita_admin_stack(jsonb) to service_role;
