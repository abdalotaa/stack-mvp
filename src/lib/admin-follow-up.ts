import type { DataRecord, LocalDatabase } from '../types/runtime.ts';
import C from './core.ts';

const inactive = ['Cancelada', 'cancelada', 'No asistió', 'No_Show', 'Completada'];
const closedResults = ['Compra concretada', 'Compra no concretada'];

function needsFollowUp(c: DataRecord, db: LocalDatabase, now: number) {
    if (c.es_bloqueo || c.seguimiento_cerrado_en || inactive.includes(c.estado_cita)) return false;
    const end = Date.parse(c.fecha_hora) + Number(c.duracion_minutos || db.config.duracion_cita || 30) * 60000;
    const quote = db.cotizaciones_leads.find(q => q.id === c.cotizacion_id);
    return Number.isFinite(end) && end <= now && !(c.estado_cita === 'Asistió' && quote && closedResults.includes(quote.resultado_operacion));
}
export function overdueAppointments(db: LocalDatabase, now = Date.now()) {
  return db.citas.filter(c=>needsFollowUp(c,db,now)).sort((a,b) => Date.parse(a.fecha_hora)-Date.parse(b.fecha_hora));
}

export function appointmentNextStep(c: DataRecord, db: LocalDatabase, now = Date.now()) {
  if (c.es_bloqueo) return 'Este horario está reservado para uso interno.';
  const quote = db.cotizaciones_leads.find(q => q.id === c.cotizacion_id);
  if (c.seguimiento_cerrado_en) return `Seguimiento cerrado: ${c.motivo_cierre || 'Resultado registrado'}`;
  if (c.estado_cita === 'Asistió' && !(quote && closedResults.includes(quote.resultado_operacion))) return 'El cliente asistió. Falta registrar el resultado de la operación.';
  if (needsFollowUp(c, db, now)) return 'Esta cita ya pasó. Revisa si el cliente asistió o necesita otra fecha.';
  if (c.estado_cita === 'Pendiente de confirmación') return 'Contacta al cliente para confirmar el día y la hora de su visita.';
  if (['Agendada','Programada'].includes(c.estado_cita)) return 'Cita confirmada. Al terminar, registra si el cliente asistió.';
  if (['No asistió','No_Show','Cancelada','cancelada'].includes(c.estado_cita)) return 'Puedes contactar al cliente para reprogramar o cerrar la operación con un motivo.';
  return 'Resultado registrado. Consulta el historial de la operación.';
}

export function customerWhatsApp(phone: unknown, message: string) {
  let digits = String(phone || '').replace(/\D/g,'');
  if (digits.length === 10) digits = '52' + digits;
  return /^\d{11,15}$/.test(digits) ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}` : null;
}

export function reservationContext(db: LocalDatabase, inventoryId?: string, appointmentId?: string, quoteId?: string) {
  const item = db.inventario.find(i => i.id === inventoryId && !i.eliminado_en);
  const conflicts = item ? [
    ...db.citas.filter(c => c.inventario_id === item.id && c.id !== appointmentId && (appointmentId || !quoteId || c.cotizacion_id !== quoteId) && !c.es_bloqueo && !c.seguimiento_cerrado_en && !inactive.includes(c.estado_cita))
      .map(c => `Cita de ${c.cliente_nombre || 'otro cliente'} · ${c.fecha_hora}`),
    ...db.cotizaciones_leads.filter(q => q.inventario_id === item.id && q.id !== quoteId && !closedResults.includes(q.resultado_operacion)
      && q.estado_cotizacion !== 'Rechazada' && (q.trade_in_aprobado_en || q.resultado_operacion === 'Aceptado'))
      .map(q => `Revisión autorizada de ${q.cliente_nombre || 'otro cliente'}`),
  ] : [];
  return {item, conflicts};
}

export function applyReservationDecision(db: LocalDatabase, input: DataRecord, inventoryId?: string, appointmentId?: string, quoteId?: string) {
  const {item, conflicts} = reservationContext(db, inventoryId, appointmentId, quoteId);
  if (!item || item.estado !== 'Apartado') return;
  if (!['conservar','liberar'].includes(input.decision_apartado)) throw new Error('Elige si quieres conservar o liberar el apartado.');
  if (input.decision_apartado === 'liberar') {
    if (conflicts.length) throw new Error('El equipo tiene otro compromiso. Conserva el apartado y revisa las otras operaciones.');
    item.estado = 'Stock';
  }
}

export function closureReason(input: DataRecord) {
  const reason = typeof input.motivo_cierre === 'string' ? input.motivo_cierre.trim() : '';
  if (!reason || reason.length > 500) throw new Error('Escribe un motivo de cierre de hasta 500 caracteres.');
  return reason;
}

export function closeLocalQuote(db: LocalDatabase, quoteId: string, input: DataRecord, now = Date.now()) {
  const next = structuredClone(db);
  const quote = next.cotizaciones_leads.find(q => q.id === quoteId);
  if (!quote) throw new Error('Cotización no encontrada.');
  if (quote.resultado_operacion === 'Compra concretada') throw new Error('Esta compra ya está concretada. Revisa su resultado antes de cerrarla.');
  const reason = closureReason(input), closedAt = new Date(now).toISOString();
  for (const c of next.citas.filter(c => c.cotizacion_id === quoteId && !c.es_bloqueo)) {
    c.estado_cita = ['Asistió','Completada'].includes(c.estado_cita) ? 'Completada' : ['No asistió','No_Show'].includes(c.estado_cita) ? 'No asistió' : 'Cancelada';
    Object.assign(c, {seguimiento_cerrado_en:closedAt, motivo_cierre:reason, decision_apartado:input.decision_apartado || null});
  }
  applyReservationDecision(next,input,quote.inventario_id,undefined,quoteId);
  Object.assign(quote,{resultado_operacion:'Compra no concretada',motivo_cierre:reason,seguimiento_cerrado_en:closedAt});
  Object.assign(db,next);
  return quote;
}

export function renderReservationDecision(db: LocalDatabase, inventoryId?: string, appointmentId?: string, quoteId?: string, hidden = false) {
  const {item, conflicts}=reservationContext(db,inventoryId,appointmentId,quoteId);
  if (!item || item.estado !== 'Apartado') return '';
  return `<fieldset class="follow-up-reservation" data-reservation-decision ${hidden?'hidden':''}><legend>¿Qué hacemos con el equipo apartado?</legend><p>${C.escape(item.modelo)} · ${C.escape(item.sku || '')}</p>${conflicts.length?`<p class="follow-up-warning">Tiene otros compromisos. Conserva el apartado y revisa las operaciones relacionadas.</p><ul>${conflicts.map(text=>`<li>${C.escape(text)}</li>`).join('')}</ul>`:'<p>Revisa si todavía necesitas reservarlo para este cliente.</p>'}<label><input type="radio" name="decision_apartado" value="conservar" ${hidden?'disabled':'required'}> Conservar apartado</label><label><input type="radio" name="decision_apartado" value="liberar" ${hidden||conflicts.length?'disabled':'required'}> Liberar y volver a ofrecerlo</label></fieldset>`;
}

export function renderAdminAttention(db: LocalDatabase, expanded = false, busy = false, now = Date.now()) {
  const overdue=overdueAppointments(db,now), overdueIds=new Set(overdue.map(c=>c.id)), pending=db.citas.filter(c=>!c.es_bloqueo&&!c.seguimiento_cerrado_en&&!overdueIds.has(c.id)&&c.estado_cita==='Pendiente de confirmación');
  if (!expanded) return overdue.length||pending.length ? `<aside class="admin-attention" aria-label="Pendientes de atención"><div><strong>${overdue.length?`${overdue.length} ${overdue.length===1?'cita pasada sin resolver':'citas pasadas sin resolver'}`:'Tienes solicitudes por confirmar'}</strong><p>${pending.length} ${pending.length===1?'solicitud espera':'solicitudes esperan'} confirmación. Revisa qué sigue para cada cliente.</p></div><a class="secondary" href="#admin/citas">Ver pendientes</a></aside>` : '';
  return `<section class="admin-follow-up" aria-labelledby="follow-up-title"><header><div><h2 id="follow-up-title">Pendientes</h2><p>Tu bandeja de trabajo. Cada visita aparece una sola vez; abre la ficha para resolver el siguiente paso.</p></div><span>${overdue.length} sin resolver · ${pending.length} por confirmar</span></header>${overdue.length?`<details open><summary>Citas pasadas sin resolver (${overdue.length})</summary><div class="follow-up-list">${overdue.map(c=>attentionCard(c,db,busy,now)).join('')}</div></details>`:'<p class="follow-up-clear">No tienes citas pasadas sin resolver.</p>'}${pending.length?`<details ${overdue.length?'':'open'}><summary>Solicitudes por confirmar (${pending.length})</summary><div class="follow-up-list">${pending.map(c=>attentionCard(c,db,busy,now)).join('')}</div></details>`:''}</section>`;
}

function attentionCard(c: DataRecord, db: LocalDatabase, busy: boolean, now: number) {
  const q=db.cotizaciones_leads.find(q=>q.id===c.cotizacion_id);
  const phone=customerWhatsApp(c.cliente_whatsapp||q?.cliente_whatsapp,`Hola ${c.cliente_nombre||q?.cliente_nombre||''}, somos STACK. Te contactamos para dar seguimiento a tu visita. Folio ${String(c.id).slice(0,8)}.`);
  return `<article class="follow-up-card"><div><strong>${C.escape(c.cliente_nombre||q?.cliente_nombre||'Cliente')}</strong><time>${C.escape(new Date(c.fecha_hora).toLocaleString('es-MX',{timeZone:'America/Mexico_City'}))}</time><p>${C.escape(appointmentNextStep(c,db,now))}</p></div><div class="follow-up-actions"><button type="button" class="primary" data-follow-up-open="${C.escape(c.id)}" ${busy?'disabled':''}>Atender visita</button>${phone?`<a class="secondary" href="${C.escape(phone)}" target="_blank" rel="noopener noreferrer">Abrir WhatsApp</a>`:''}</div></article>`;
}
