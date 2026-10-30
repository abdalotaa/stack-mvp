-- Captura del importe acordado al registrar; revisión opcional, sin validaciones físicas inventadas.
begin;
create or replace function public.concretar_operacion_stack(p_id uuid,p_datos jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare q public.cotizaciones_leads; c public.citas; i public.inventario; recibido public.inventario; settings jsonb;
  base_acordada numeric; ajuste numeric; credito numeric; bono numeric; precio numeric:=0; diferencia numeric:=0;
begin
  perform pg_advisory_xact_lock(820260106);
  select * into q from public.cotizaciones_leads where id=p_id for update;
  if q.id is null then raise exception 'Cotización no encontrada'; end if;
  if q.resultado_operacion='Compra concretada' and q.inventario_recibido_id is not null then return to_jsonb(q); end if;
  if q.resultado_operacion in ('Compra concretada','Compra no concretada') then raise exception 'Esta operación ya está cerrada'; end if;
  if q.especificaciones_declaradas is distinct from p_datos->'revision_esperada' or q.monto_oferta_final is distinct from (p_datos->>'monto_esperado')::numeric then raise exception 'La revisión cambió. Actualiza la pantalla'; end if;
  base_acordada:=coalesce((p_datos->>'monto_compra')::numeric,q.monto_oferta_final);
  if base_acordada is null or base_acordada<=0 then raise exception 'Indica el importe acordado de compra'; end if;
  select * into c from public.citas where cotizacion_id=q.id and not coalesce(es_bloqueo,false) and seguimiento_cerrado_en is null
    and coalesce(estado_cita,'Pendiente de confirmación') not in ('Cancelada','cancelada','No asistió','No_Show','Completada')
    order by fecha_hora desc,id desc limit 1 for update;
  select valor into settings from public.configuracion_stack where clave='principal' for update;
  ajuste:=coalesce(c.ajuste_plaza,case when c.id is not null and c.lugar<>'Tienda STACK' then coalesce((settings->>'ajuste_plaza')::numeric,0) else 0 end);credito:=base_acordada-ajuste;bono:=0;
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
    values(q.equipo_marca,q.equipo_familia,q.equipo_modelo,coalesce(q.clasificacion_validada,q.clasificacion_declarada),q.especificaciones_declaradas,'Stock',false,credito,current_date,(p_datos->>'precio_publicacion')::numeric,q.cliente_nombre,case when q.tipo_operacion='Trade-In' then 'Trade-In' else p_datos->>'forma_pago' end,'Cotización '||q.id,array[]::text[],case when q.especificaciones_declaradas->'_revision_presencial'->>'accesorios' is not null then jsonb_build_array(q.especificaciones_declaradas->'_revision_presencial'->>'accesorios') else '[]'::jsonb end,(q.especificaciones_declaradas->'_revision_presencial'->>'bateria')::numeric,(q.especificaciones_declaradas->'_revision_presencial'->>'ciclos')::integer) returning * into recibido;
  if q.tipo_operacion='Trade-In' then
    update public.inventario set estado='Vendido',precio_final_venta=precio,fecha_venta=coalesce((p_datos->>'fecha_venta')::timestamptz,now()),comprador=coalesce(nullif(btrim(p_datos->>'comprador'),''),q.cliente_nombre),forma_pago_venta='Trade-In' where id=i.id;
    insert into public.historial_operaciones(entidad_id,tipo,antes,motivo) values(i.id,'venta_trade_in',to_jsonb(i),'Cierre de cotización '||q.id);
  end if;
  insert into public.historial_operaciones(entidad_id,tipo,antes,motivo) values(q.id,'compra_concretada',to_jsonb(q),'Recepción de inventario '||recibido.id);
  update public.cotizaciones_leads set monto_oferta_final=base_acordada,resultado_operacion='Compra concretada',inventario_recibido_id=recibido.id,seguimiento_cerrado_en=now(),cierre_operacion=jsonb_build_object('base',base_acordada,'adjustment',ajuste,'bonus',bono,'credit',credito,'price',precio,'difference',diferencia,'payment',p_datos->>'forma_pago','fecha',now()) where id=q.id returning * into q;
  update public.citas set estado_cita='Completada',seguimiento_cerrado_en=now() where cotizacion_id=q.id and estado_cita not in ('Cancelada','No asistió');
  return to_jsonb(q);
end $$;
revoke all on function public.concretar_operacion_stack(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.concretar_operacion_stack(uuid,jsonb) to service_role;

notify pgrst,'reload schema';
commit;
