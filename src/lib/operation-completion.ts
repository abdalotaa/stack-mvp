import { mexicoDate } from './appointment-calendar.ts';
import C from './core.ts';
import type { DataRecord, LocalDatabase } from '../types/runtime.ts';

export function operationAmounts(quote:DataRecord,appointment:DataRecord|undefined,item:DataRecord|undefined,config:LocalDatabase['config'],salePrice?:number) {
  const base=quote.monto_oferta_final==null?NaN:Number(quote.monto_oferta_final), adjustment=Number(appointment?.ajuste_plaza??(appointment&&appointment.lugar!=='Tienda STACK'?config.ajuste_plaza:0));
  const after=base-adjustment, bonus=quote.tipo_operacion==='Trade-In'?Math.round(after*Number(config.bonificacion_trade_in)/100*100)/100:0;
  const credit=Math.round((after+bonus)*100)/100,price=quote.tipo_operacion==='Trade-In'?Number(salePrice??item?.precio_publicacion):0;
  return {base,adjustment,bonus,credit,price,difference:quote.tipo_operacion==='Trade-In'?Math.round((price-credit)*100)/100:0};
}
export function operationAppointment(appointments:DataRecord[],quoteId:string) {
  return appointments.filter(c=>c.cotizacion_id===quoteId&&!c.es_bloqueo&&!c.seguimiento_cerrado_en&&!['Cancelada','cancelada','No asistió','No_Show','Completada'].includes(c.estado_cita))
    .sort((a,b)=>Date.parse(b.fecha_hora)-Date.parse(a.fecha_hora)||String(b.id).localeCompare(String(a.id)))[0];
}
export function completionPlan(db:LocalDatabase,quoteId:string,input:DataRecord,now=Date.now()) {
  const q=db.cotizaciones_leads.find(q=>q.id===quoteId);
  if(!q)throw new Error('Cotización no encontrada.');
  if(q.resultado_operacion==='Compra no concretada')throw new Error('La operación está cerrada.');
  if(q.resultado_operacion==='Compra concretada')return {existing:true,quote:q};
  const base=Number(input.monto_compra??q.monto_oferta_final);
  if(!Number.isFinite(base)||base<=0)throw new Error('Indica el importe acordado de compra.');
  const appointment=operationAppointment(db.citas,q.id);
  const item=db.inventario.find(i=>i.id===q.inventario_id);
  if(q.tipo_operacion==='Trade-In'&&(!q.trade_in_aprobado_en||!item||item.eliminado_en||item.estado!=='Apartado'))throw new Error('Revisa el equipo apartado antes de concretar el Trade-In.');
  if(q.tipo_operacion==='Trade-In'&&item&&(!item.fecha_compra||item.costo==null||!Number.isFinite(Number(item.costo))))throw new Error('Completa el costo y fecha del equipo entregado.');
  const salePrice=input.precio_final_venta==null?undefined:Number(input.precio_final_venta);
  if(salePrice!==undefined&&(q.tipo_operacion!=='Trade-In'||!Number.isFinite(salePrice)||salePrice<=0))throw new Error('Revisa el precio final de venta.');
  const buyer=input.comprador==null?q.cliente_nombre:String(input.comprador).trim();
  const saleDate=input.fecha_venta==null?new Date(now).toISOString():String(input.fecha_venta);
  if(!buyer||buyer.length>100||!Number.isFinite(Date.parse(saleDate))||mexicoDate(Date.parse(saleDate))>mexicoDate(now))throw new Error('Revisa comprador y fecha de venta.');
  const amounts=operationAmounts({...q,monto_oferta_final:base},appointment,item,db.config,salePrice);
  if(input.expected_credit!==undefined&&(Number(input.expected_credit)!==amounts.credit||Number(input.expected_difference)!==amounts.difference))throw new Error('Los importes cambiaron. Vuelve a revisar el cierre.');
  if(!Number.isFinite(amounts.credit)||amounts.credit<=0||!Number.isFinite(amounts.difference))throw new Error('Revisa los importes finales.');
  if(!['Efectivo','Transferencia','Trade-In'].includes(input.forma_pago))throw new Error('Selecciona cómo se liquidó la operación.');
  if(!(Number(input.precio_publicacion)>0)||!Number.isFinite(Number(input.precio_publicacion)))throw new Error('Indica el precio de publicación del producto recibido.');
  return {existing:false,quote:q,appointment,item,amounts,price:Number(input.precio_publicacion),payment:input.forma_pago,buyer,saleDate};
}
export function completeLocalOperation(db:LocalDatabase,quoteId:string,input:DataRecord,now=Date.now()) {
  const next=structuredClone(db),plan=completionPlan(next,quoteId,input,now);
  if(plan.existing)return plan.quote;
  const {quote:q,item,amounts,price,payment,buyer,saleDate}=plan;
  const incoming={id:crypto.randomUUID(),sku:`STK${String(Math.max(0,...next.inventario.map(i=>Number(String(i.sku||'').replace('STK',''))||0))+1).padStart(6,'0')}`,
    marca:q.equipo_marca,familia:q.equipo_familia,modelo:q.equipo_modelo,clasificacion:q.clasificacion_validada||q.clasificacion_declarada||null,especificaciones:structuredClone(q.especificaciones_declaradas),
    estado:'Stock',visible_catalogo:false,costo:amounts!.credit,fecha_compra:new Date(now).toISOString().slice(0,10),precio_publicacion:price,proveedor_origen:q.cliente_nombre,
    forma_pago_compra:q.tipo_operacion==='Trade-In'?'Trade-In':payment,origen:`Cotización ${q.id}`,imagenes:[],accesorios_incluidos:q.especificaciones_declaradas?._revision_presencial?.accesorios?[q.especificaciones_declaradas._revision_presencial.accesorios]:[],created_at:new Date(now).toISOString()};
  next.inventario.push(incoming);
  if(q.tipo_operacion==='Trade-In'&&item)Object.assign(item,{estado:'Vendido',precio_final_venta:amounts!.price,comprador:buyer,forma_pago_venta:'Trade-In',fecha_venta:saleDate,...C.metricas({precio_final_venta:amounts!.price,costo:item.costo,fecha_compra:item.fecha_compra,fecha_venta:saleDate})});
  Object.assign(q,{monto_oferta_final:amounts!.base,resultado_operacion:'Compra concretada',inventario_recibido_id:incoming.id,cierre_operacion:{...amounts,payment,fecha:new Date(now).toISOString()},seguimiento_cerrado_en:new Date(now).toISOString()});
  next.citas.filter(c=>c.cotizacion_id===q.id&&!['Cancelada','No asistió'].includes(c.estado_cita)).forEach(c=>Object.assign(c,{estado_cita:'Completada',seguimiento_cerrado_en:new Date(now).toISOString()}));
  Object.assign(db,next);return q;
}
export function completeLocalSale(db:LocalDatabase,id:string,input:DataRecord,now=Date.now()) {
  const next=structuredClone(db),item=next.inventario.find(i=>i.id===id&&!i.eliminado_en);
  if(!item||!['Stock','Apartado'].includes(item.estado))throw new Error('El producto ya no está disponible para registrar esta venta.');
  if(next.cotizaciones_leads.some(q=>q.inventario_id===id&&q.trade_in_aprobado_en&&!['Compra concretada','Compra no concretada'].includes(q.resultado_operacion)))throw new Error('Este producto está comprometido en un Trade-In. Cierra la operación desde Cotizaciones.');
  if(!(Number(input.precio_final_venta)>0)||!Number.isFinite(Number(input.precio_final_venta))||!String(input.comprador||'').trim()||!['Efectivo','Transferencia','Trade-In'].includes(input.forma_pago_venta)||!Number.isFinite(Date.parse(input.fecha_venta))||item.costo==null||!item.fecha_compra)throw new Error('Completa los datos de compra y venta.');
  const c=input.cita_id?next.citas.find(c=>c.id===input.cita_id):undefined;
  if(input.cita_id&&(!c||c.tipo!=='Compra'||c.es_bloqueo||c.inventario_id!==id||c.seguimiento_cerrado_en||['Cancelada','cancelada','No asistió','No_Show','Completada'].includes(c.estado_cita)||c.cotizacion_id))throw new Error('Selecciona una visita de compra abierta para este equipo.');
  const before=structuredClone(item);
  Object.assign(item,input,{estado:'Vendido',historial_ventas:[...item.historial_ventas||[],{fecha:new Date(now).toISOString(),motivo:'Venta registrada',antes:before}],...C.metricas({precio_final_venta:input.precio_final_venta,costo:item.costo,fecha_compra:item.fecha_compra,fecha_venta:input.fecha_venta})});delete item.cita_id;
  if(c)Object.assign(c,{estado_cita:'Completada',seguimiento_cerrado_en:new Date(now).toISOString()});
  Object.assign(db,next);return item;
}
