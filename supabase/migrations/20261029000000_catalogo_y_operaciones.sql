begin;
create table if not exists public.catalogo_precios (
  box_id text primary key, marca text not null, modelo text not null, modelo_base text not null default '', categoria text not null, familia text not null,
  capacidad text not null default '', clasificacion text not null default '',
  precio_referencia numeric not null check(precio_referencia>0), precio_vale numeric not null check(precio_vale>=0),
  precio_venta_estimado numeric not null check(precio_venta_estimado>=0), fecha_extraccion text not null,
  requiere_revision boolean not null default true, ultima_actualizacion timestamptz not null default now()
);
create index if not exists catalogo_precios_modelo on public.catalogo_precios(modelo_base);
create index if not exists catalogo_precios_familia on public.catalogo_precios(familia,box_id);
alter table public.catalogo_precios enable row level security;
revoke all on public.catalogo_precios from public,anon,authenticated;
grant all on public.catalogo_precios to service_role;
alter table public.cotizaciones_leads add column if not exists inventario_recibido_id uuid references public.inventario(id);
alter table public.cotizaciones_leads add column if not exists cierre_operacion jsonb;
create table if not exists public.historial_operaciones (
  id uuid primary key default gen_random_uuid(), entidad_id uuid not null, tipo text not null,
  antes jsonb, despues jsonb, motivo text not null, fecha timestamptz not null default now()
);
alter table public.historial_operaciones enable row level security;
revoke all on public.historial_operaciones from public,anon,authenticated;
grant select,insert on public.historial_operaciones to service_role;

create or replace function public.importar_catalogo_stack(p_rows jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare n integer; nuevos integer;
begin
  perform pg_advisory_xact_lock(820260129);
  if jsonb_typeof(p_rows)<>'array' or jsonb_array_length(p_rows) not between 1 and 1000 then raise exception 'Lote inválido'; end if;
  if exists(select 1 from jsonb_array_elements(p_rows) r where nullif(r->>'box_id','') is null or nullif(r->>'modelo','') is null or (r->>'precio_referencia')::numeric<=0) then raise exception 'Referencia inválida'; end if;
  select count(*) into nuevos from jsonb_array_elements(p_rows) r where not exists(select 1 from public.catalogo_precios p where p.box_id=r->>'box_id');
  insert into public.historial_operaciones(entidad_id,tipo,antes,despues,motivo)
    select gen_random_uuid(),'actualizacion_precio',to_jsonb(p),r,'Importación STACK_MASTER' from jsonb_array_elements(p_rows) r join public.catalogo_precios p on p.box_id=r->>'box_id'
    where to_jsonb(p)-'ultima_actualizacion' is distinct from r;
  insert into public.catalogo_precios(box_id,marca,modelo,modelo_base,categoria,familia,capacidad,clasificacion,precio_referencia,precio_vale,precio_venta_estimado,fecha_extraccion,requiere_revision)
    select r->>'box_id',r->>'marca',r->>'modelo',r->>'modelo_base',r->>'categoria',r->>'familia',r->>'capacidad',r->>'clasificacion',(r->>'precio_referencia')::numeric,(r->>'precio_vale')::numeric,(r->>'precio_venta_estimado')::numeric,r->>'fecha_extraccion',(r->>'requiere_revision')::boolean from jsonb_array_elements(p_rows) r
    on conflict(box_id) do update set marca=excluded.marca,modelo=excluded.modelo,modelo_base=excluded.modelo_base,categoria=excluded.categoria,familia=excluded.familia,capacidad=excluded.capacidad,clasificacion=excluded.clasificacion,precio_referencia=excluded.precio_referencia,precio_vale=excluded.precio_vale,precio_venta_estimado=excluded.precio_venta_estimado,fecha_extraccion=excluded.fecha_extraccion,requiere_revision=excluded.requiere_revision,ultima_actualizacion=now();
  get diagnostics n=row_count;
  return jsonb_build_object('count',n,'nuevos',nuevos,'actualizados',n-nuevos);
end $$;
revoke all on function public.importar_catalogo_stack(jsonb) from public,anon,authenticated;
grant execute on function public.importar_catalogo_stack(jsonb) to service_role;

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
  select * into c from public.citas where cotizacion_id=q.id and estado_cita='Asistió' order by fecha_hora desc limit 1 for update;
  if c.id is null then raise exception 'Registra la asistencia antes de concretar'; end if;
  select valor into settings from public.configuracion_stack where clave='principal' for update;
  ajuste:=coalesce(c.ajuste_plaza,0);credito:=q.monto_oferta_final-ajuste;bono:=0;
  if q.tipo_operacion='Trade-In' then
    if q.trade_in_aprobado_en is null then raise exception 'Autoriza el Trade-In'; end if;
    select * into i from public.inventario where id=q.inventario_id for update;
    if i.id is null or i.eliminado_en is not null or i.estado<>'Apartado' then raise exception 'Equipo no disponible'; end if;
    if exists(select 1 from public.cotizaciones_leads otro where otro.id<>q.id and otro.inventario_id=i.id and otro.trade_in_aprobado_en is not null and coalesce(otro.resultado_operacion,'Pendiente') not in ('Compra concretada','Compra no concretada')) then raise exception 'El equipo tiene otro compromiso'; end if;
    bono:=round(credito*coalesce((settings->>'bonificacion_trade_in')::numeric,0)/100,2);precio:=i.precio_publicacion;
    credito:=credito+bono;diferencia:=precio-credito;
    if i.costo is null or i.fecha_compra is null then raise exception 'Completa el costo y fecha del equipo entregado'; end if;
  end if;
  if credito<=0 or credito is distinct from (p_datos->>'credit')::numeric or precio is distinct from (p_datos->>'price')::numeric or diferencia is distinct from (p_datos->>'difference')::numeric or (p_datos->>'precio_publicacion')::numeric<=0 or p_datos->>'forma_pago' not in ('Efectivo','Transferencia','Trade-In') then raise exception 'Los importes cambiaron. Revisa el cierre'; end if;
  insert into public.inventario(marca,familia,modelo,clasificacion,especificaciones,estado,visible_catalogo,costo,fecha_compra,precio_publicacion,proveedor_origen,forma_pago_compra,origen,imagenes,accesorios_incluidos,bateria_porcentaje,bateria_ciclos)
    values(q.equipo_marca,q.equipo_familia,q.equipo_modelo,q.clasificacion_validada,q.especificaciones_declaradas,'Stock',false,credito,current_date,(p_datos->>'precio_publicacion')::numeric,q.cliente_nombre,case when q.tipo_operacion='Trade-In' then 'Trade-In' else p_datos->>'forma_pago' end,'Cotización '||q.id,array[]::text[],jsonb_build_array(q.especificaciones_declaradas->'_revision_presencial'->>'accesorios'),(q.especificaciones_declaradas->'_revision_presencial'->>'bateria')::numeric,(q.especificaciones_declaradas->'_revision_presencial'->>'ciclos')::integer) returning * into recibido;
  if q.tipo_operacion='Trade-In' then
    update public.inventario set estado='Vendido',precio_final_venta=precio,fecha_venta=now(),comprador=q.cliente_nombre,forma_pago_venta='Trade-In' where id=i.id;
    insert into public.historial_operaciones(entidad_id,tipo,antes,motivo) values(i.id,'venta_trade_in',to_jsonb(i),'Cierre de cotización '||q.id);
  end if;
  insert into public.historial_operaciones(entidad_id,tipo,antes,motivo) values(q.id,'compra_concretada',to_jsonb(q),'Recepción de inventario '||recibido.id);
  update public.cotizaciones_leads set resultado_operacion='Compra concretada',inventario_recibido_id=recibido.id,seguimiento_cerrado_en=now(),cierre_operacion=jsonb_build_object('base',q.monto_oferta_final,'adjustment',ajuste,'bonus',bono,'credit',credito,'price',precio,'difference',diferencia,'payment',p_datos->>'forma_pago','fecha',now()) where id=q.id returning * into q;
  update public.citas set estado_cita='Completada',seguimiento_cerrado_en=now() where cotizacion_id=q.id and estado_cita not in ('Cancelada','No asistió');
  return to_jsonb(q);
end $$;
revoke all on function public.concretar_operacion_stack(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.concretar_operacion_stack(uuid,jsonb) to service_role;

create or replace function public.anular_venta_stack(p_id uuid,p_motivo text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare i public.inventario;
begin
  perform pg_advisory_xact_lock(820260106);
  if nullif(btrim(p_motivo),'') is null or length(p_motivo)>500 then raise exception 'Escribe un motivo'; end if;
  select * into i from public.inventario where id=p_id for update;
  if i.id is null or i.estado<>'Vendido' or i.eliminado_en is not null then raise exception 'Selecciona una venta vigente'; end if;
  if exists(select 1 from public.cotizaciones_leads q where q.inventario_id=i.id and q.resultado_operacion='Compra concretada') then raise exception 'Esta venta pertenece a un Trade-In. Revisa la operación completa antes de anular'; end if;
  insert into public.historial_operaciones(entidad_id,tipo,antes,motivo) values(i.id,'anulacion_venta',to_jsonb(i),btrim(p_motivo));
  update public.inventario set estado='Stock',precio_final_venta=null,fecha_venta=null,comprador=null,forma_pago_venta=null,utilidad_calculada=null,margen_calculado=null,dias_en_inventario=null where id=i.id returning * into i;
  return to_jsonb(i);
end $$;
revoke all on function public.anular_venta_stack(uuid,text) from public,anon,authenticated;
grant execute on function public.anular_venta_stack(uuid,text) to service_role;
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
    if c.id is null or c.tipo is distinct from 'Compra' or c.inventario_id is distinct from i.id or c.estado_cita is distinct from 'Asistió' or c.cotizacion_id is not null then raise exception 'Selecciona una visita de compra con asistencia registrada'; end if;
  end if;
  insert into public.historial_operaciones(entidad_id,tipo,antes,motivo) values(i.id,'venta_registrada',to_jsonb(i),'Venta registrada desde el panel');
  update public.inventario set estado='Vendido',precio_final_venta=(p_datos->>'precio_final_venta')::numeric,comprador=p_datos->>'comprador',forma_pago_venta=p_datos->>'forma_pago_venta',fecha_venta=(p_datos->>'fecha_venta')::timestamptz where id=i.id returning * into i;
  if c.id is not null then update public.citas set estado_cita='Completada',seguimiento_cerrado_en=now() where id=c.id; end if;
  return to_jsonb(i);
end $$;
revoke all on function public.registrar_venta_stack(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.registrar_venta_stack(uuid,jsonb) to service_role;

create or replace function public.resumen_catalogo_stack(p_ids jsonb)
returns jsonb language sql security definer set search_path='' as $$
  select jsonb_build_object('nuevos',count(*) filter(where p.box_id is null),'actualizados',count(*) filter(where p.box_id is not null))
  from jsonb_array_elements_text(p_ids) ids(value) left join public.catalogo_precios p on p.box_id=ids.value;
$$;
revoke all on function public.resumen_catalogo_stack(jsonb) from public,anon,authenticated;
grant execute on function public.resumen_catalogo_stack(jsonb) to service_role;
alter table public.citas add column if not exists motivo_estado text;
create or replace function public.atender_cita_admin_stack(p_datos jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare anterior public.citas; resultado jsonb;
begin
  perform pg_advisory_xact_lock(820260106);
  select * into anterior from public.citas where id=(p_datos->>'id')::uuid for update;
  resultado:=public.guardar_cita_admin_stack(p_datos);
  if p_datos ? 'motivo_estado' then update public.citas set motivo_estado=p_datos->>'motivo_estado' where id=anterior.id; end if;
  if anterior.id is not null and anterior.estado_cita is distinct from resultado->>'estado_cita' then
    insert into public.historial_operaciones(entidad_id,tipo,antes,despues,motivo) values(anterior.id,'estado_cita',to_jsonb(anterior),resultado,coalesce(nullif(btrim(p_datos->>'motivo_estado'),''),nullif(btrim(p_datos->>'motivo_cierre'),''),'Actualización de estado desde el panel'));
  end if;
  return resultado;
end $$;
revoke all on function public.atender_cita_admin_stack(jsonb) from public,anon,authenticated;
grant execute on function public.atender_cita_admin_stack(jsonb) to service_role;
notify pgrst,'reload schema';
commit;
