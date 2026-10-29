begin;
create or replace function public.gestionar_solicitud_admin_stack(p_id uuid,p_datos jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare q public.cotizaciones_leads; c public.citas; saved jsonb; datos jsonb;
begin
  perform pg_advisory_xact_lock(820260106);
  select * into q from public.cotizaciones_leads where id=p_id for update;
  if q.id is null or q.resultado_operacion in ('Compra concretada','Compra no concretada') then
    raise exception 'Esta solicitud ya no se puede modificar.';
  end if;
  if nullif(p_datos->>'id','') is not null then
    select * into c from public.citas where id=(p_datos->>'id')::uuid and cotizacion_id=q.id for update;
    if c.id is null then raise exception 'La visita no pertenece a esta solicitud.'; end if;
  else
    select * into c from public.citas where cotizacion_id=q.id order by fecha_hora desc limit 1 for update;
  end if;
  if p_datos->>'estado_cita' in ('Agendada','Asistió') then
    perform public.guardar_revision_cotizacion_stack(q.id,'{"resultado_operacion":"Aceptado"}'::jsonb);
  end if;
  datos:=p_datos||jsonb_build_object('id',c.id,'cotizacion_id',q.id);
  saved:=public.atender_cita_admin_stack(datos);
  select * into q from public.cotizaciones_leads where id=p_id;
  return jsonb_build_object('cotizacion',to_jsonb(q),'cita',saved);
end $$;
revoke all on function public.gestionar_solicitud_admin_stack(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.gestionar_solicitud_admin_stack(uuid,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
