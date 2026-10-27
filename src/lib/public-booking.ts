import C from './core.ts';
import { availableAppointmentSlots, inactiveAppointmentStatuses } from './admin-scheduling.ts';
import { isInventoryPublished } from './inventory-visibility.ts';
import type { DataRecord, LocalDatabase } from '../types/runtime.ts';
import { equipmentData } from '../types/runtime.ts';

export function bookLocalAppointment(db: LocalDatabase, body: DataRecord, now = Date.now()): DataRecord {
  const purchase = body.tipo === 'Compra';
  const q = purchase ? undefined : db.cotizaciones_leads.find(r => r.id === body.cotizacion_id);
  if (!purchase) {
    if (!q) throw new Error('No encontramos la cotización.');
    if (db.citas.some(c => c.cotizacion_id === q.id && !inactiveAppointmentStatuses.includes(c.estado_cita))) throw new Error('La cotización ya tiene una cita. Edita o reprograma la existente.');
    if (!q || q.estado_cotizacion !== 'Pendiente' || Date.parse(q.vigencia_hasta) <= now) throw new Error('La cotización venció o ya no está disponible. Vuelve a cotizar.');
    const eligibility = C.eligibilidad(equipmentData({...q.especificaciones_declaradas, familia:q.equipo_familia}), db.config,true);
    if (eligibility) throw new Error(eligibility);
    if (!['Efectivo', 'Transferencia', 'Trade-In'].includes(body.preferencia_recepcion_valor)) throw new Error('Selecciona forma de pago.');
    if (body.preferencia_recepcion_valor === 'Trade-In' && !body.inventario_id) throw new Error('Selecciona el equipo que te interesa.');
    if ((q.resultado_operacion === 'Aceptado' || q.trade_in_aprobado_en) && (q.tipo_operacion !== (body.preferencia_recepcion_valor === 'Trade-In' ? 'Trade-In' : 'Venta a STACK') || (body.preferencia_recepcion_valor === 'Trade-In' && q.inventario_id !== body.inventario_id))) throw new Error('Esta cotización ya fue aceptada para revisión.');
  }
  const [day, time] = String(body.fecha_hora).split('T');
  if (!db.config.lugares.includes(body.lugar) || !time || !availableAppointmentSlots(db.config,db.citas,day,undefined,Number(db.config.duracion_cita),now).includes(time.slice(0,5))) throw new Error('Este horario ya no está disponible. Elige otro.');
  const item = db.inventario.find(r => r.id === body.inventario_id);
  const approved = body.preferencia_recepcion_valor === 'Trade-In' && q?.trade_in_aprobado_en && q.inventario_id === item?.id;
  if ((purchase || body.inventario_id) && (!item || item.eliminado_en || (!isInventoryPublished(item) && !approved) || (item.estado !== 'Stock' && !(approved && item.estado === 'Apartado')))) throw new Error('Este equipo ya no está disponible.');
  const row = {...body, id:crypto.randomUUID(), estado_cita:'Pendiente de confirmación',
    cliente_nombre:q?.cliente_nombre || body.cliente_nombre, cliente_whatsapp:q?.cliente_whatsapp || body.cliente_whatsapp,
    duracion_minutos:Number(db.config.duracion_cita), created_at:new Date(now).toISOString(), ajuste_plaza:body.lugar==='Tienda STACK'?0:db.config.ajuste_plaza};
  if (item && purchase) item.estado = 'Apartado';
  if (q) Object.assign(q,{tipo_operacion:body.preferencia_recepcion_valor==='Trade-In'?'Trade-In':'Venta a STACK',inventario_id:body.preferencia_recepcion_valor==='Trade-In'?body.inventario_id:null});
  db.citas.push(row);
  return row;
}
