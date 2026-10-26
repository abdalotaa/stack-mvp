-- Una solicitud completa guarda cotización y cita juntas, o no guarda ninguna.
alter table public.citas add column if not exists solicitud_publica_id uuid;
alter table public.citas add column if not exists solicitud_publica_hash text;
create unique index if not exists citas_solicitud_publica_id_key on public.citas(solicitud_publica_id) where solicitud_publica_id is not null;

create or replace function public.enviar_solicitud_cliente_stack(p_datos jsonb,p_cotizacion jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.citas; q public.cotizaciones_leads; resultado jsonb; solicitud uuid;
begin
  perform pg_advisory_xact_lock(820260106);
  solicitud:=(p_datos->>'solicitud_publica_id')::uuid;
  if solicitud is null or p_datos->>'solicitud_publica_hash' is null or p_datos->>'solicitud_publica_hash' !~ '^[a-f0-9]{64}$' then raise exception 'Solicitud incompleta'; end if;
  select * into c from public.citas where solicitud_publica_id=solicitud for update;
  if c.id is not null then
    if c.solicitud_publica_hash is distinct from p_datos->>'solicitud_publica_hash' then raise exception 'La solicitud ya fue enviada. Consulta su enlace privado.'; end if;
    return to_jsonb(c)-'cliente_nombre'-'cliente_whatsapp'-'solicitud_publica_hash';
  end if;
  if p_datos->>'tipo'<>'Compra' then
    if p_cotizacion is null or nullif(p_cotizacion->>'equipo_modelo','') is null then raise exception 'Solicitud incompleta'; end if;
    if (p_cotizacion->>'monto_oferta_preliminar')::numeric is distinct from (p_datos->>'monto_visto')::numeric then raise exception 'La oferta se actualizó. Revisa el estimado antes de enviar.'; end if;
    insert into public.cotizaciones_leads(cliente_nombre,cliente_whatsapp,equipo_marca,equipo_familia,equipo_modelo,
      clasificacion_declarada,especificaciones_declaradas,accesorios_declarados,monto_oferta_preliminar,
      tipo_operacion,estado_cotizacion,fecha_creacion,vigencia_hasta,consentimiento_fecha,consentimiento_version)
    values(p_cotizacion->>'cliente_nombre',p_cotizacion->>'cliente_whatsapp',p_cotizacion->>'equipo_marca',p_cotizacion->>'equipo_familia',p_cotizacion->>'equipo_modelo',
      p_cotizacion->>'clasificacion_declarada',p_cotizacion->'especificaciones_declaradas',p_cotizacion->>'accesorios_declarados',(p_cotizacion->>'monto_oferta_preliminar')::numeric,
      p_cotizacion->>'tipo_operacion','Pendiente',now(),now()+interval '24 hours',now(),p_cotizacion->>'consentimiento_version') returning * into q;
  end if;
  resultado:=public.reservar_cita_stack((p_datos-'solicitud_publica_id'-'solicitud_publica_hash')||jsonb_build_object('cotizacion_id',q.id));
  update public.citas set solicitud_publica_id=solicitud,solicitud_publica_hash=p_datos->>'solicitud_publica_hash'
    where id=(resultado->>'id')::uuid returning * into c;
  return to_jsonb(c)-'cliente_nombre'-'cliente_whatsapp'-'solicitud_publica_hash';
end $$;
revoke all on function public.enviar_solicitud_cliente_stack(jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.enviar_solicitud_cliente_stack(jsonb,jsonb) to service_role;
