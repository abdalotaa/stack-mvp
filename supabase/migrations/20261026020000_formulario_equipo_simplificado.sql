begin;
-- La captura pública permite datos pendientes. Los valores presentes se validan;
-- la revisión física se registra aparte y la API exige completarla al cerrar.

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
    if (settings->'reglas'->q.equipo_familia->>'funcional'='true' and q.especificaciones_declaradas ? 'funcional' and coalesce(q.especificaciones_declaradas->>'funcional','')<>'Sí')
      or (settings->'reglas'->q.equipo_familia->>'sin_bloqueo'='true' and q.especificaciones_declaradas ? 'bloqueo' and q.especificaciones_declaradas->>'bloqueo' is distinct from 'No')
      or (settings->'reglas'->q.equipo_familia->>'sin_pantalla_rota'='true' and q.especificaciones_declaradas ? 'pantalla_rota' and q.especificaciones_declaradas->>'pantalla_rota' is distinct from 'No')
      or (settings->'reglas'->q.equipo_familia->>'sin_piezas_cambiadas'='true' and q.especificaciones_declaradas ? 'piezas_cambiadas' and q.especificaciones_declaradas->>'piezas_cambiadas' is distinct from 'No')
      or (coalesce((settings->'reglas'->q.equipo_familia->>'bateria_minima')::numeric,0)>0 and q.especificaciones_declaradas ? 'bateria' and coalesce((q.especificaciones_declaradas->>'bateria')::numeric,-1)<(settings->'reglas'->q.equipo_familia->>'bateria_minima')::numeric)
      then raise exception 'El equipo no cumple las condiciones para solicitar una revisión'; end if;
    if pago='Trade-In' and nullif(p_datos->>'inventario_id','') is null then raise exception 'Selecciona el equipo de Trade-In'; end if;
    if (q.resultado_operacion='Aceptado' or q.trade_in_aprobado_en is not null) and (q.tipo_operacion is distinct from case when pago='Trade-In' then 'Trade-In' else 'Venta a STACK' end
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
    resultado_operacion=case when resultado='Aceptado' and q.tipo_operacion='Trade-In' then 'Pendiente' else resultado end,trade_in_aprobado_en=q.trade_in_aprobado_en,
    clasificacion_validada=case when p_revision ? 'clasificacion_validada' then nullif(p_revision->>'clasificacion_validada','') else q.clasificacion_validada end,
    monto_oferta_final=case when p_revision ? 'monto_oferta_final' then (p_revision->>'monto_oferta_final')::numeric else q.monto_oferta_final end,
    contrato_url=case when p_revision ? 'contrato_url' then p_revision->>'contrato_url' else q.contrato_url end,
    especificaciones_declaradas=case when p_revision ? 'revision_equipo' then coalesce(q.especificaciones_declaradas,'{}'::jsonb)||jsonb_build_object('_revision_presencial',coalesce(q.especificaciones_declaradas->'_revision_presencial','{}'::jsonb)||p_revision->'revision_equipo') else q.especificaciones_declaradas end,
    notas_revision=case when p_revision ? 'notas_revision' then p_revision->>'notas_revision' else q.notas_revision end
    where id=q.id returning * into q;
  return to_jsonb(q);
end $$;

notify pgrst, 'reload schema';
commit;
