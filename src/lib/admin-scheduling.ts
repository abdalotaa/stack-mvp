import type { Config } from './core.ts';
import type { DataRecord, LocalDatabase } from '../types/runtime.ts';
import { applyReservationDecision, closureReason, closeLocalQuote } from './admin-follow-up.ts';

export const inactiveAppointmentStatuses = ['Cancelada', 'No asistió', 'No_Show', 'cancelada'];
export const closedQuoteResults = ['Compra concretada', 'Compra no concretada'];
export function normalizeQuoteResult(result: string): string {
  return result === 'Cancelar / declinar' ? 'Compra no concretada' : result;
}
export function quoteReadyForAppointment(quote: DataRecord) {
  if (closedQuoteResults.includes(quote.resultado_operacion)) return false;
  return quote.resultado_operacion === 'Aceptado' || (quote.tipo_operacion === 'Trade-In' && !!quote.trade_in_aprobado_en);
}
export function quoteDisplayStatus(quote: DataRecord) {
  if (quote.tipo_operacion === 'Trade-In' && !closedQuoteResults.includes(quote.resultado_operacion) && quote.estado_cotizacion !== 'Rechazada') return quote.trade_in_aprobado_en?'Revisión autorizada':'Pendiente';
  return quote.resultado_operacion === 'Aceptado' ? 'En trato' : closedQuoteResults.includes(quote.resultado_operacion) ? quote.resultado_operacion : quote.estado_cotizacion || 'Pendiente';
}
export function groupQuotes(quotes: DataRecord[]) {
  return {
    active: quotes.filter(q => !closedQuoteResults.includes(q.resultado_operacion)),
    completed: quotes.filter(q => q.resultado_operacion === 'Compra concretada'),
    notCompleted: quotes.filter(q => q.resultado_operacion === 'Compra no concretada'),
  };
}
export function overlapsAppointment(rows: DataRecord[], start: number, duration: number, excludeId?: string) {
  return rows.some(c => c.id !== excludeId && !inactiveAppointmentStatuses.includes(c.estado_cita)
    && Date.parse(c.fecha_hora) < start + duration * 60000
    && Date.parse(c.fecha_hora) + Number(c.duracion_minutos || 30) * 60000 > start);
}
export function availableAppointmentSlots(config: Config, rows: DataRecord[], day: string, excludeId?: string, duration = Number(config.duracion_cita), now = Date.now()) {
  if (!config.dias_abiertos.includes(new Date(`${day}T12:00:00-06:00`).getUTCDay())) return [];
  return config.horarios.filter(time => {
    const start = Date.parse(`${day}T${time}:00-06:00`);
    return start > now && !overlapsAppointment(rows, start, duration, excludeId);
  });
}
/** Free slots for every day in [from, to] (YYYY-MM-DD, Mexico City). Closed days map to []. */
export function availableSlotsByDay(config: Config, rows: DataRecord[], from: string, to: string, now = Date.now()) {
  const result: Record<string, string[]> = {};
  for (let t = Date.parse(`${from}T12:00:00-06:00`); t <= Date.parse(`${to}T12:00:00-06:00`); t += 86400000) {
    const day = new Date(t - 6 * 3600000).toISOString().slice(0, 10);
    result[day] = availableAppointmentSlots(config, rows, day, undefined, Number(config.duracion_cita), now);
  }
  return result;
}
const localParts = (value: number) => Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
}).formatToParts(new Date(value)).map(p => [p.type, p.value]));
export function saveLocalAdminAppointment(db: LocalDatabase, input: DataRecord, now = Date.now()) {
  const next = structuredClone(db);
  const old = next.citas.find(c => c.id === input.id);
  const previousStatus=old?.estado_cita;
  const closing = input.cerrar_operacion === true;
  if (old?.seguimiento_cerrado_en && !closing && !['Cancelada','No asistió','Completada'].includes(input.estado_cita || old.estado_cita)) throw new Error('Esta operación ya está cerrada. Crea una nueva solicitud para continuar.');
  if (closing && (!old || old.es_bloqueo)) throw new Error('Selecciona una cita de cliente para cerrar.');
  const status = closing ? (['Asistió','Completada'].includes(old!.estado_cita) ? 'Completada' : ['No asistió','No_Show'].includes(old!.estado_cita) ? 'No asistió' : 'Cancelada') : input.estado_cita;
  const candidate = saveAppointment(next, {...input, estado_cita:status}, now);
  const row = next.citas.find(c=>c.id===candidate.id)!;
  if (closing) {
    const reason = closureReason(input);
    if (row.cotizacion_id) closeLocalQuote(next,row.cotizacion_id,input,now);
    else {
      applyReservationDecision(next,input,row.inventario_id,row.id);
      Object.assign(row,{seguimiento_cerrado_en:new Date(now).toISOString(),motivo_cierre:reason});
    }
  } else if (!row.es_bloqueo && ['Cancelada','No asistió'].includes(row.estado_cita)) {
    applyReservationDecision(next,input,row.inventario_id,row.id,row.cotizacion_id);
  }
  if (input.decision_apartado) row.decision_apartado=input.decision_apartado;
  const saved=next.citas.find(c=>c.id===row.id)!;
  if(old&&previousStatus!==saved.estado_cita){saved.historial_estados=[...old.historial_estados||[],{fecha:new Date(now).toISOString(),anterior:previousStatus,nuevo:saved.estado_cita,motivo:input.motivo_estado||input.motivo_cierre||'Actualización desde el panel'}];}
  if(input.motivo_estado)saved.motivo_estado=input.motivo_estado;
  Object.assign(db,next);
  return saved;
}

function saveAppointment(db: LocalDatabase, input: DataRecord, now: number) {
  const old = input.id ? db.citas.find(c => c.id === input.id) : undefined;
  if (input.id && !old) throw new Error('Cita no encontrada.');
  const block = old ? !!old.es_bloqueo : input.es_bloqueo === true;
  const quoteId = old ? old.cotizacion_id : input.cotizacion_id;
  const quote = quoteId ? db.cotizaciones_leads.find(q => q.id === quoteId) : undefined;
  if (quoteId && !quote) throw new Error('Cotización no encontrada.');
  if (!old && quote?.inventario_id && db.inventario.some(i=>i.id===quote.inventario_id&&i.eliminado_en)) throw new Error('Este equipo fue eliminado.');
  if (!old && quote && !quoteReadyForAppointment(quote)) throw new Error('Acepta la recepción antes de agendar desde la cotización.');
  if (!old && quote && db.citas.some(c => c.cotizacion_id === quote.id && !inactiveAppointmentStatuses.includes(c.estado_cita))) throw new Error('La cotización ya tiene una cita. Edita o reprograma la existente.');
  const start = Date.parse(input.fecha_hora || old?.fecha_hora);
  const status = input.estado_cita || old?.estado_cita || 'Agendada';
  if (!['Pendiente de confirmación', 'Agendada', 'Asistió', 'No asistió', 'Cancelada', 'Completada'].includes(status)) throw new Error('Estado de cita inválido.');
  const duration = block ? ((input.fin_bloqueo?Date.parse(input.fin_bloqueo):Date.parse(old?.fecha_hora)+Number(old?.duracion_minutos)*60000) - start) / 60000 : Number(old?.duracion_minutos || db.config.duracion_cita);
  if (!Number.isFinite(start) || !Number.isInteger(duration) || duration < 1 || duration > 1440) throw new Error('Revisa el inicio y el fin del horario.');
  if ((!old || start !== Date.parse(old.fecha_hora)) && start <= now) throw new Error('Elige un horario futuro.');
  const parts = localParts(start), endParts = localParts(start + duration * 60000);
  const place = block ? 'Agenda interna' : input.lugar || old?.lugar;
  if (block) {
    if (`${parts.year}-${parts.month}-${parts.day}` !== `${endParts.year}-${endParts.month}-${endParts.day}` || !(input.motivo_bloqueo ?? old?.motivo_bloqueo ?? '').trim()) throw new Error('Indica el motivo y un intervalo dentro del mismo día.');
  } else if ((!old || start !== Date.parse(old.fecha_hora) || place !== old.lugar) && (!db.config.lugares.includes(place)
    || !db.config.horarios.includes(`${parts.hour}:${parts.minute}`) || !db.config.dias_abiertos.includes(new Date(start - 6 * 3600000).getUTCDay()))) throw new Error('Fecha, lugar o duración inválidos.');
  if (!inactiveAppointmentStatuses.includes(status) && overlapsAppointment(db.citas, start, duration, old?.id)) throw new Error('Este horario ya está ocupado por una cita o un bloqueo interno.');
  const name = block ? null : input.cliente_nombre ?? old?.cliente_nombre ?? quote?.cliente_nombre;
  const phone = block ? null : input.cliente_whatsapp ?? old?.cliente_whatsapp ?? quote?.cliente_whatsapp;
  if (!block && (typeof name !== 'string' || !name.trim() || name.length > 100 || typeof phone !== 'string' || !/^\+?[\d\s()-]+$/.test(phone) || phone.replace(/\D/g, '').length < 10 || phone.replace(/\D/g, '').length > 15)) throw new Error('Revisa nombre y WhatsApp.');
  const row = {...old, id: old?.id || crypto.randomUUID(), fecha_hora: new Date(start).toISOString(), lugar: place, estado_cita: status,
    es_bloqueo: block, motivo_bloqueo: block ? (input.motivo_bloqueo ?? old?.motivo_bloqueo).trim() : null, duracion_minutos: duration,
    cotizacion_id: quote?.id || null, inventario_id: quote?.inventario_id || old?.inventario_id || null,
    tipo: quote ? 'Venta a STACK' : old?.tipo || null, preferencia_recepcion_valor: quote?.tipo_operacion === 'Trade-In' ? 'Trade-In' : old?.preferencia_recepcion_valor || null,
    cliente_nombre: name?.trim() || null, cliente_whatsapp: phone || null, created_at: old?.created_at || new Date(now).toISOString()};
  if (old) Object.assign(old, row); else db.citas.push(row);
  if (quote) Object.assign(quote, {cliente_nombre: row.cliente_nombre, cliente_whatsapp: row.cliente_whatsapp});
  return row;
}

export function deleteLocalAppointment(db: LocalDatabase, id: string) {
  const index = db.citas.findIndex(c => c.id === id);
  if (index < 0) throw new Error('No encontramos la cita o el bloqueo para eliminar.');
  const [deleted] = db.citas.splice(index, 1);
  return { id: deleted.id, es_bloqueo: !!deleted.es_bloqueo };
}
