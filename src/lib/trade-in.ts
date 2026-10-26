import type { LocalDatabase } from '../types/runtime.ts';

// Mirrors the transactional RPCs for the explicit browser-only demo.
export function acceptLocalQuote(db: LocalDatabase, quoteId: string) {
  const quote = db.cotizaciones_leads.find(q => q.id === quoteId);
  if (!quote || !['Venta a STACK', 'Trade-In'].includes(quote.tipo_operacion)) {
    throw new Error('Tipo de cotización inválido.');
  }
  const appointment = db.citas.find(c => c.cotizacion_id === quoteId);
  if (appointment && ['Cancelada', 'No asistió', 'No_Show', 'cancelada'].includes(appointment.estado_cita)) {
    throw new Error('No puedes aceptar una cotización con cita cancelada o marcada como No asistió.');
  }
  if (quote.tipo_operacion === 'Trade-In' && !quote.trade_in_aprobado_en) {
    if (!quote.inventario_id) throw new Error('Selecciona el equipo solicitado antes de aceptar el Trade-In.');
    const item = db.inventario.find(i => i.id === quote.inventario_id);
    if (!item || item.eliminado_en || item.estado !== 'Stock') throw new Error('Este equipo ya no está disponible para reservar.');
    item.estado = 'Apartado';
    quote.trade_in_aprobado_en = new Date().toISOString();
  }
  quote.resultado_operacion = quote.tipo_operacion === 'Trade-In' ? 'Pendiente' : 'Aceptado';
  return quote;
}

export function approveLocalTradeIn(db: LocalDatabase, quoteId: string) {
  const quote = db.cotizaciones_leads.find(q => q.id === quoteId);
  if (!quote || quote.tipo_operacion !== 'Trade-In' || !quote.inventario_id) {
    throw new Error('No encontramos un Trade-In con equipo seleccionado para aprobar.');
  }
  return acceptLocalQuote(db, quoteId);
}

export function updateLocalQuoteIntent(db: LocalDatabase, quoteId: string, type: string, itemId: string | null) {
  const quote = db.cotizaciones_leads.find(q => q.id === quoteId);
  if (!quote || quote.estado_cotizacion !== 'Pendiente' || quote.trade_in_aprobado_en || quote.resultado_operacion === 'Aceptado' || db.citas.some(c=>c.cotizacion_id===quoteId && !['Cancelada','No asistió','No_Show','cancelada'].includes(c.estado_cita))) {
    throw new Error('Esta cotización ya fue aceptada o agendada y no se puede cambiar el equipo solicitado.');
  }
  if (!['Venta a STACK', 'Trade-In'].includes(type)) throw new Error('Tipo de cotización inválido.');
  if (type === 'Trade-In' && itemId && !db.inventario.some(i => i.id === itemId && i.estado === 'Stock' && !i.eliminado_en && i.visible_catalogo !== false)) {
    throw new Error('Este equipo ya no está disponible para reservar.');
  }
  quote.tipo_operacion = type;
  quote.inventario_id = type === 'Trade-In' ? itemId : null;
  return quote;
}
