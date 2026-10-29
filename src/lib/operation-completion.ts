import C from './core.ts';
import type { DataRecord, LocalDatabase } from '../types/runtime.ts';

export function operationAmounts(quote:DataRecord,appointment:DataRecord|undefined,item:DataRecord|undefined,config:LocalDatabase['config']) {
  const base=quote.monto_oferta_final==null?NaN:Number(quote.monto_oferta_final), adjustment=Number(appointment?.ajuste_plaza??(appointment&&appointment.lugar!=='Tienda STACK'?config.ajuste_plaza:0));
  const after=base-adjustment, bonus=quote.tipo_operacion==='Trade-In'?Math.round(after*Number(config.bonificacion_trade_in)/100*100)/100:0;
  const credit=Math.round((after+bonus)*100)/100;
  return {base,adjustment,bonus,credit,price:quote.tipo_operacion==='Trade-In'?Number(item?.precio_publicacion):0,difference:quote.tipo_operacion==='Trade-In'?Math.round((Number(item?.precio_publicacion)-credit)*100)/100:0};
}
export function completionPlan(db:LocalDatabase,quoteId:string,input:DataRecord) {
  const q=db.cotizaciones_leads.find(q=>q.id===quoteId);
  if(!q)throw new Error('Cotización no encontrada.');
  if(q.resultado_operacion==='Compra no concretada')throw new Error('La operación está cerrada.');
  if(q.resultado_operacion==='Compra concretada')return {existing:true,quote:q};
  if(!['A','B','C'].includes(q.clasificacion_validada)||!(Number(q.monto_oferta_final)>0))throw new Error('Guarda la revisión y la oferta final antes de concretar.');
  const review=q.especificaciones_declaradas?._revision_presencial||{};
  const eq={...review,familia:q.equipo_familia};
  const error=C.eligibilidad(eq,db.config);if(error)throw new Error(error);
  if(!(db.config.accesorios[q.equipo_familia]||['Solo equipo']).includes(review.accesorios))throw new Error('Completa los accesorios revisados.');
  const family=db.config.familias[q.equipo_familia];
  if(family?.bateria&&review.bateria==null||family?.ciclos&&review.ciclos==null)throw new Error('Completa la revisión presencial de batería.');
  const appointments=db.citas.filter(c=>c.cotizacion_id===q.id&&!['Cancelada','No asistió'].includes(c.estado_cita));
  if(!appointments.some(c=>c.estado_cita==='Asistió'))throw new Error('Registra la asistencia antes de concretar la operación.');
  const appointment=appointments.sort((a,b)=>Date.parse(b.fecha_hora)-Date.parse(a.fecha_hora))[0];
  const item=db.inventario.find(i=>i.id===q.inventario_id);
  if(q.tipo_operacion==='Trade-In'&&(!q.trade_in_aprobado_en||!item||item.eliminado_en||item.estado!=='Apartado'))throw new Error('Revisa el equipo apartado antes de concretar el Trade-In.');
  if(q.tipo_operacion==='Trade-In'&&item&&(!item.fecha_compra||item.costo==null||!Number.isFinite(Number(item.costo))))throw new Error('Completa el costo y fecha del equipo entregado.');
  const amounts=operationAmounts(q,appointment,item,db.config);
  if(input.expected_credit!==undefined&&(Number(input.expected_credit)!==amounts.credit||Number(input.expected_difference)!==amounts.difference))throw new Error('Los importes cambiaron. Vuelve a revisar el cierre.');
  if(!Number.isFinite(amounts.credit)||amounts.credit<=0||!Number.isFinite(amounts.difference))throw new Error('Revisa los importes finales.');
  if(!['Efectivo','Transferencia','Trade-In'].includes(input.forma_pago))throw new Error('Selecciona cómo se liquidó la operación.');
  if(!(Number(input.precio_publicacion)>0)||!Number.isFinite(Number(input.precio_publicacion)))throw new Error('Indica el precio de publicación del producto recibido.');
  return {existing:false,quote:q,appointment,item,amounts,price:Number(input.precio_publicacion),payment:input.forma_pago};
}
export function completeLocalOperation(db:LocalDatabase,quoteId:string,input:DataRecord,now=Date.now()) {
  const next=structuredClone(db),plan=completionPlan(next,quoteId,input);
  if(plan.existing)return plan.quote;
  const {quote:q,item,amounts,price,payment}=plan;
  const incoming={id:crypto.randomUUID(),sku:`STK${String(Math.max(0,...next.inventario.map(i=>Number(String(i.sku||'').replace('STK',''))||0))+1).padStart(6,'0')}`,
    marca:q.equipo_marca,familia:q.equipo_familia,modelo:q.equipo_modelo,clasificacion:q.clasificacion_validada,especificaciones:structuredClone(q.especificaciones_declaradas),
    estado:'Stock',visible_catalogo:false,costo:amounts!.credit,fecha_compra:new Date(now).toISOString().slice(0,10),precio_publicacion:price,proveedor_origen:q.cliente_nombre,
    forma_pago_compra:q.tipo_operacion==='Trade-In'?'Trade-In':payment,origen:`Cotización ${q.id}`,imagenes:[],accesorios_incluidos:[q.especificaciones_declaradas?._revision_presencial?.accesorios||'Solo equipo'],created_at:new Date(now).toISOString()};
  next.inventario.push(incoming);
  if(q.tipo_operacion==='Trade-In'&&item)Object.assign(item,{estado:'Vendido',precio_final_venta:amounts!.price,comprador:q.cliente_nombre,forma_pago_venta:'Trade-In',fecha_venta:new Date(now).toISOString(),...C.metricas({precio_final_venta:amounts!.price,costo:item.costo,fecha_compra:item.fecha_compra,fecha_venta:new Date(now).toISOString()})});
  Object.assign(q,{resultado_operacion:'Compra concretada',inventario_recibido_id:incoming.id,cierre_operacion:{...amounts,payment,fecha:new Date(now).toISOString()},seguimiento_cerrado_en:new Date(now).toISOString()});
  next.citas.filter(c=>c.cotizacion_id===q.id&&!['Cancelada','No asistió'].includes(c.estado_cita)).forEach(c=>Object.assign(c,{estado_cita:'Completada',seguimiento_cerrado_en:new Date(now).toISOString()}));
  Object.assign(db,next);return q;
}
export function completeLocalSale(db:LocalDatabase,id:string,input:DataRecord,now=Date.now()) {
  const next=structuredClone(db),item=next.inventario.find(i=>i.id===id&&!i.eliminado_en);
  if(!item||!['Stock','Apartado'].includes(item.estado))throw new Error('El producto ya no está disponible para registrar esta venta.');
  if(next.cotizaciones_leads.some(q=>q.inventario_id===id&&q.trade_in_aprobado_en&&!['Compra concretada','Compra no concretada'].includes(q.resultado_operacion)))throw new Error('Este producto está comprometido en un Trade-In. Cierra la operación desde Cotizaciones.');
  if(!(Number(input.precio_final_venta)>0)||!Number.isFinite(Number(input.precio_final_venta))||!String(input.comprador||'').trim()||!['Efectivo','Transferencia','Trade-In'].includes(input.forma_pago_venta)||!Number.isFinite(Date.parse(input.fecha_venta))||item.costo==null||!item.fecha_compra)throw new Error('Completa los datos de compra y venta.');
  const c=input.cita_id?next.citas.find(c=>c.id===input.cita_id):undefined;
  if(input.cita_id&&(!c||c.tipo!=='Compra'||c.inventario_id!==id||c.estado_cita!=='Asistió'||c.cotizacion_id))throw new Error('Selecciona una visita de compra con asistencia registrada.');
  const before=structuredClone(item);
  Object.assign(item,input,{estado:'Vendido',historial_ventas:[...item.historial_ventas||[],{fecha:new Date(now).toISOString(),motivo:'Venta registrada',antes:before}],...C.metricas({precio_final_venta:input.precio_final_venta,costo:item.costo,fecha_compra:item.fecha_compra,fecha_venta:input.fecha_venta})});delete item.cita_id;
  if(c)Object.assign(c,{estado_cita:'Completada',seguimiento_cerrado_en:new Date(now).toISOString()});
  Object.assign(db,next);return item;
}
