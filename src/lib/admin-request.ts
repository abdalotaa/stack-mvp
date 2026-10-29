import type {DataRecord,LocalDatabase} from '../types/runtime.ts';
import {acceptLocalQuote} from './trade-in.ts';
import {saveLocalAdminAppointment,closedQuoteResults} from './admin-scheduling.ts';

/** Accept the request and save its visit together; a scheduling failure saves neither. */
export function manageLocalRequest(db:LocalDatabase,quoteId:string,input:DataRecord,now=Date.now()) {
  const next=structuredClone(db),q=next.cotizaciones_leads.find(q=>q.id===quoteId);
  if(!q||closedQuoteResults.includes(q.resultado_operacion))throw new Error('Esta solicitud ya no se puede modificar.');
  const appointments=next.citas.filter(c=>c.cotizacion_id===quoteId);
  const appointment=input.id?appointments.find(c=>c.id===input.id):appointments.sort((a,b)=>Date.parse(b.fecha_hora)-Date.parse(a.fecha_hora))[0];
  if(input.id&&!appointment)throw new Error('La visita no pertenece a esta solicitud.');
  if(['Agendada','Asistió'].includes(input.estado_cita))acceptLocalQuote(next,quoteId);
  const saved=saveLocalAdminAppointment(next,{...input,id:appointment?.id,cotizacion_id:quoteId},now);
  Object.assign(db,next);
  return {cotizacion:next.cotizaciones_leads.find(q=>q.id===quoteId),cita:saved};
}

export function requestDisplayStatus(q:DataRecord,appointments:DataRecord[]) {
  if(closedQuoteResults.includes(q.resultado_operacion))return q.resultado_operacion;
  const c=appointments.filter(c=>c.cotizacion_id===q.id).sort((a,b)=>Date.parse(b.fecha_hora)-Date.parse(a.fecha_hora))[0];
  if(c)return ({Agendada:'Visita confirmada',Asistió:'En revisión',Cancelada:'Visita cancelada','No asistió':'No asistió','Pendiente de confirmación':'Por confirmar'} as Record<string,string>)[c.estado_cita]||c.estado_cita;
  return 'Sin visita';
}
