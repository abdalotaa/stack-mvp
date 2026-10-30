-- La asistencia es independiente del registro financiero: compra, venta y Trade-In.
begin;
create or replace function public.concretar_operacion_stack(p_id uuid,p_datos jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare q public.cotizaciones_leads; c public.citas; i public.inventario; recibido public.inventario; settings jsonb;
  ajuste numeric; credito numeric; bono numeric; precio numeric:=0; diferencia numeric:=0;
begin
  perform pg_advisory_xact_lock(820260106);
  select * into q from public.cotizaciones_leads where id=p_id for update;
  if q.id is null then raise exception 'Cotización no encontrada'; end if;
  if q.resultado_operacion='Compra concretada' and q.inventario_recibido_id is not null then return to_jsonb(q); end if;
  if q.resultado_operacion in ('Compra concretada','Compra no concretada') then raise exception 'Esta operación ya está cerrada'; end if;
  if q.especificaciones_declaradas is distinct from p_datos->'revision_esperada' or q.monto_oferta_final is distinct from (p_datos->>'monto_esperado')::numeric then raise exception 'La revisión cambió. Actualiza la pantalla'; end if;
  if q.monto_oferta_final is null or q.monto_oferta_final<=0 or q.clasificacion_validada not in ('A','B','C') then raise exception 'Valida la revisión y oferta final'; end if;
  select * into c from public.citas where cotizacion_id=q.id and not coalesce(es_bloqueo,false) and seguimiento_cerrado_en is null
    and coalesce(estado_cita,'Pendiente de confirmación') not in ('Cancelada','cancelada','No asistió','No_Show','Completada')
    order by fecha_hora desc,id desc limit 1 for update;
  select valor into settings from public.configuracion_stack where clave='principal' for update;
  ajuste:=coalesce(c.ajuste_plaza,case when c.id is not null and c.lugar<>'Tienda STACK' then coalesce((settings->>'ajuste_plaza')::numeric,0) else 0 end);credito:=q.monto_oferta_final-ajuste;bono:=0;
  if q.tipo_operacion='Trade-In' then
    if q.trade_in_aprobado_en is null then raise exception 'Autoriza el Trade-In'; end if;
    select * into i from public.inventario where id=q.inventario_id for update;
    if i.id is null or i.eliminado_en is not null or i.estado<>'Apartado' then raise exception 'Equipo no disponible'; end if;
    if exists(select 1 from public.cotizaciones_leads otro where otro.id<>q.id and otro.inventario_id=i.id and otro.trade_in_aprobado_en is not null and coalesce(otro.resultado_operacion,'Pendiente') not in ('Compra concretada','Compra no concretada')) then raise exception 'El equipo tiene otro compromiso'; end if;
    bono:=round(credito*coalesce((settings->>'bonificacion_trade_in')::numeric,0)/100,2);precio:=coalesce((p_datos->>'precio_final_venta')::numeric,i.precio_publicacion);
    if precio is null or precio<=0 then raise exception 'Revisa el precio final de venta'; end if;
    credito:=credito+bono;diferencia:=precio-credito;
    if i.costo is null or i.fecha_compra is null then raise exception 'Completa el costo y fecha del equipo entregado'; end if;
  end if;
  if credito<=0 or credito is distinct from (p_datos->>'credit')::numeric or precio is distinct from (p_datos->>'price')::numeric or diferencia is distinct from (p_datos->>'difference')::numeric or (p_datos->>'precio_publicacion')::numeric<=0 or p_datos->>'forma_pago' not in ('Efectivo','Transferencia','Trade-In') then raise exception 'Los importes cambiaron. Revisa el cierre'; end if;
  if p_datos->>'fecha_venta' is not null and ((p_datos->>'fecha_venta')::timestamptz at time zone 'America/Mexico_City')::date>(now() at time zone 'America/Mexico_City')::date then raise exception 'Revisa la fecha de venta'; end if;
  insert into public.inventario(marca,familia,modelo,clasificacion,especificaciones,estado,visible_catalogo,costo,fecha_compra,precio_publicacion,proveedor_origen,forma_pago_compra,origen,imagenes,accesorios_incluidos,bateria_porcentaje,bateria_ciclos)
    values(q.equipo_marca,q.equipo_familia,q.equipo_modelo,q.clasificacion_validada,q.especificaciones_declaradas,'Stock',false,credito,current_date,(p_datos->>'precio_publicacion')::numeric,q.cliente_nombre,case when q.tipo_operacion='Trade-In' then 'Trade-In' else p_datos->>'forma_pago' end,'Cotización '||q.id,array[]::text[],jsonb_build_array(q.especificaciones_declaradas->'_revision_presencial'->>'accesorios'),(q.especificaciones_declaradas->'_revision_presencial'->>'bateria')::numeric,(q.especificaciones_declaradas->'_revision_presencial'->>'ciclos')::integer) returning * into recibido;
  if q.tipo_operacion='Trade-In' then
    update public.inventario set estado='Vendido',precio_final_venta=precio,fecha_venta=coalesce((p_datos->>'fecha_venta')::timestamptz,now()),comprador=coalesce(nullif(btrim(p_datos->>'comprador'),''),q.cliente_nombre),forma_pago_venta='Trade-In' where id=i.id;
    insert into public.historial_operaciones(entidad_id,tipo,antes,motivo) values(i.id,'venta_trade_in',to_jsonb(i),'Cierre de cotización '||q.id);
  end if;
  insert into public.historial_operaciones(entidad_id,tipo,antes,motivo) values(q.id,'compra_concretada',to_jsonb(q),'Recepción de inventario '||recibido.id);
  update public.cotizaciones_leads set resultado_operacion='Compra concretada',inventario_recibido_id=recibido.id,seguimiento_cerrado_en=now(),cierre_operacion=jsonb_build_object('base',q.monto_oferta_final,'adjustment',ajuste,'bonus',bono,'credit',credito,'price',precio,'difference',diferencia,'payment',p_datos->>'forma_pago','fecha',now()) where id=q.id returning * into q;
  update public.citas set estado_cita='Completada',seguimiento_cerrado_en=now() where cotizacion_id=q.id and estado_cita not in ('Cancelada','No asistió');
  return to_jsonb(q);
end $$;
revoke all on function public.concretar_operacion_stack(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.concretar_operacion_stack(uuid,jsonb) to service_role;

create or replace function public.registrar_venta_stack(p_id uuid,p_datos jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare i public.inventario; c public.citas;
begin
  perform pg_advisory_xact_lock(820260106);
  select * into i from public.inventario where id=p_id for update;
  if i.id is null or i.eliminado_en is not null or i.estado not in ('Stock','Apartado') then raise exception 'Equipo no disponible'; end if;
  if i.costo is null or i.fecha_compra is null or (p_datos->>'precio_final_venta')::numeric<=0 or nullif(btrim(p_datos->>'comprador'),'') is null or p_datos->>'forma_pago_venta' not in ('Efectivo','Transferencia','Trade-In') or (p_datos->>'fecha_venta')::timestamptz is null then raise exception 'Completa los datos de compra y venta'; end if;
  if exists(select 1 from public.cotizaciones_leads q where q.inventario_id=i.id and q.trade_in_aprobado_en is not null and coalesce(q.resultado_operacion,'Pendiente') not in ('Compra concretada','Compra no concretada')) then raise exception 'El producto está comprometido en un Trade-In'; end if;
  if nullif(p_datos->>'cita_id','') is not null then
    select * into c from public.citas where id=(p_datos->>'cita_id')::uuid for update;
    if c.id is null or c.tipo is distinct from 'Compra' or c.inventario_id is distinct from i.id or coalesce(c.es_bloqueo,false) or c.seguimiento_cerrado_en is not null or coalesce(c.estado_cita,'Pendiente de confirmación') in ('Cancelada','cancelada','No asistió','No_Show','Completada') or c.cotizacion_id is not null then raise exception 'Selecciona una visita de compra abierta para este equipo'; end if;
  end if;
  insert into public.historial_operaciones(entidad_id,tipo,antes,motivo) values(i.id,'venta_registrada',to_jsonb(i),'Venta registrada desde el panel');
  update public.inventario set estado='Vendido',precio_final_venta=(p_datos->>'precio_final_venta')::numeric,comprador=p_datos->>'comprador',forma_pago_venta=p_datos->>'forma_pago_venta',fecha_venta=(p_datos->>'fecha_venta')::timestamptz where id=i.id returning * into i;
  if c.id is not null then update public.citas set estado_cita='Completada',seguimiento_cerrado_en=now() where id=c.id; end if;
  return to_jsonb(i);
end $$;
revoke all on function public.registrar_venta_stack(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.registrar_venta_stack(uuid,jsonb) to service_role;

notify pgrst,'reload schema';
commit;
