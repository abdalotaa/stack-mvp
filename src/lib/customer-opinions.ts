import C from './core.ts';
import type { DataRecord } from '../types/runtime.ts';

export function customerOpinions(events:DataRecord[]) {
  return events.filter(event=>event.tipo_evento==='respuesta_rechazo_guardada'&&Number.isFinite(Date.parse(event.fecha_evento))).sort((a,b)=>Date.parse(b.fecha_evento)-Date.parse(a.fecha_evento));
}
export function renderCustomerOpinions(events:DataRecord[]) {
  const opinions=customerOpinions(events),e=C.escape;
  const render=(event:DataRecord)=>{
    const d=event.datos_evento||{},amount=Number(d.monto_esperado);
    const external=d.tiene_oferta_externa===true?'Sí':d.tiene_oferta_externa===false?'No':'No indicado';
    const info=[['Monto esperado',d.monto_esperado!=null&&Number.isFinite(amount)&&amount>=0?`${C.money(amount)} MXN`:'No indicado'],['Otra oferta',external],...(d.tiene_oferta_externa===true&&d.fuente_oferta_externa?[['Dónde la recibió',d.fuente_oferta_externa]]:[])];
    return `<li><div class="customer-opinion-heading"><h3>${e(d.motivo_categoria||'Sin motivo indicado')}</h3><time datetime="${e(event.fecha_evento)}">${e(new Date(event.fecha_evento).toLocaleString('es-MX',{timeZone:'America/Mexico_City',dateStyle:'medium',timeStyle:'short'}))}</time></div><dl>${info.map(([key,value])=>`<div><dt>${e(key)}</dt><dd>${e(value)}</dd></div>`).join('')}</dl></li>`;
  };
  return `<section class="customer-opinions" aria-labelledby="customer-opinions-heading"><header><h2 id="customer-opinions-heading">Opiniones de clientes</h2><p>Respuestas anónimas sobre la oferta, la forma de pago o el lugar de entrega.</p></header>${opinions.length?`<ul>${opinions.slice(0,5).map(render).join('')}</ul>${opinions.length>5?`<details><summary>Ver ${opinions.length-5} opiniones anteriores</summary><ul>${opinions.slice(5).map(render).join('')}</ul></details>`:''}`:'<p class="customer-opinions-empty">Todavía no hay opiniones recibidas.</p>'}</section>`;
}
