begin;
-- Nuevas cotizaciones: intención, equipo solicitado y aprobación administrativa.
-- No reclasifica registros ni libera apartados anteriores.
alter table public.cotizaciones_leads add column if not exists tipo_operacion text
  check (tipo_operacion in ('Venta a STACK','Trade-In'));
alter table public.cotizaciones_leads add column if not exists inventario_id uuid references public.inventario(id);
alter table public.cotizaciones_leads add column if not exists trade_in_aprobado_en timestamptz;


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
    if i.id is null or (i.estado is distinct from 'Stock' and not coalesce(pago='Trade-In' and q.trade_in_aprobado_en is not null and q.inventario_id=i.id and i.estado='Apartado',false))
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
    if i.id is null or i.estado is distinct from 'Stock' then raise exception 'Equipo no disponible'; end if;
  end if;
  update public.cotizaciones_leads set tipo_operacion=p_tipo,inventario_id=case when p_tipo='Trade-In' then p_inventario_id else null end
    where id=q.id returning * into q;
  return jsonb_build_object('id',q.id,'tipo_operacion',q.tipo_operacion,'inventario_id',q.inventario_id);
end $$;
revoke all on function public.actualizar_intencion_cotizacion_stack(uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.actualizar_intencion_cotizacion_stack(uuid,text,uuid) to service_role;

notify pgrst, 'reload schema';
commit;
