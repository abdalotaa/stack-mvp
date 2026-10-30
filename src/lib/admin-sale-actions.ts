import C from './core.ts';
import type { DataRecord } from '../types/runtime.ts';

export const quoteOperationLabel=(quote:DataRecord)=>quote.tipo_operacion==='Trade-In'?'Registrar Trade-In':'Registrar compra';
const closedResults=['Compra concretada','Compra no concretada'];
export function quoteSaleAction(quote:DataRecord,busy=false){
  if(closedResults.includes(quote.resultado_operacion)||quote.seguimiento_cerrado_en)return '';
  const attributes=quote.tipo_operacion==='Trade-In'&&quote.inventario_id
    ?`data-quick-sale="${C.escape(quote.inventario_id)}" data-sale-quote="${C.escape(quote.id)}"`
    :`data-finish-quote="${C.escape(quote.id)}"`;
  return `<button type="button" class="row-sell" ${attributes} ${busy?'disabled':''}>${quoteOperationLabel(quote)}</button>`;
}
export function appointmentSaleAction(appointment:DataRecord|undefined,quotes:DataRecord[],busy=false){
  if(!appointment||appointment.es_bloqueo||appointment.seguimiento_cerrado_en||['Cancelada','cancelada','No asistió','No_Show','Completada'].includes(appointment.estado_cita))return '';
  const quote=quotes.find(q=>q.id===appointment.cotizacion_id);
  if(quote)return quoteSaleAction(quote,busy);
  if(appointment.tipo!=='Compra'||!appointment.inventario_id)return '';
  return `<button type="button" class="row-sell" data-quick-sale="${C.escape(appointment.inventario_id)}" data-sale-appointment="${C.escape(appointment.id)}" ${busy?'disabled':''}>Registrar venta</button>`;
}
