import C from './core.ts';
import { mexicoDate, shiftDay } from './appointment-calendar.ts';
import type { DataRecord, LocalDatabase } from '../types/runtime';

export interface ActivityState { period: 'today' | '7' | '30' | 'all'; category: string; limit: number }
const categories = ['Todas', 'Catálogo', 'Contacto', 'Cotizaciones', 'Citas', 'Operación'];
const labels: Record<string, [string, string, string]> = {
  busqueda_realizada: ['Se realizó una búsqueda', 'Catálogo', 'Alguien buscó equipos en el catálogo.'],
  producto_visto: ['Se consultó un equipo', 'Catálogo', 'Se abrió una ficha para conocer sus características.'],
  vista_producto: ['Se consultó un equipo', 'Catálogo', 'Se abrió una ficha para conocer sus características.'],
  clic_ficha: ['Se eligió un equipo del catálogo', 'Catálogo', 'Se pulsó una tarjeta o enlace de producto.'],
  filtro_catalogo: ['Se filtró el catálogo', 'Catálogo', 'Se ajustó la selección de equipos.'],
  clic_whatsapp: ['Se abrió el contacto por WhatsApp', 'Contacto', 'Se pulsó el enlace de contacto; no confirma que se haya enviado un mensaje.'],
  cotizacion_iniciada: ['Se inició una cotización', 'Cotizaciones', 'Alguien empezó a consultar cuánto puede recibir por su equipo.'],
  cotizacion_terminada: ['Se recibió una cotización', 'Cotizaciones', 'Se guardaron los datos del equipo y el contacto.'],
  oferta_mostrada: ['Se presentó una oferta', 'Cotizaciones', 'Se mostró el monto preliminar por el equipo.'],
  oferta_aceptada: ['Se aceptó una oferta', 'Cotizaciones', 'La persona eligió continuar para agendar su visita.'],
  oferta_rechazada: ['Se rechazó una oferta', 'Cotizaciones', 'La persona indicó que el monto no le funcionaba.'],
  respuesta_rechazo_guardada: ['Se explicó por qué no funcionó la oferta', 'Cotizaciones', 'Se guardó información para dar seguimiento al rechazo.'],
  cita_iniciada: ['Se abrió la agenda de citas', 'Citas', 'Alguien empezó a elegir día y horario para su visita.'],
  cita_agendada: ['Se recibió una solicitud de cita', 'Citas', 'Se guardó una solicitud de visita. Consulta su estado actual en Citas.'],
  asistencia_registrada: ['Se registró una asistencia', 'Citas', 'El equipo de STACK marcó que la persona acudió a su cita.'],
  inasistencia_registrada: ['Se registró una inasistencia', 'Citas', 'El equipo de STACK marcó que la persona no acudió.'],
  compra_concretada: ['STACK compró un equipo', 'Operación', 'Se registró una compra concretada después de revisar el equipo.'],
  compra_no_concretada: ['Una compra no se concretó', 'Operación', 'Se registró que STACK no adquirió el equipo.'],
  venta_registrada: ['Se registró una venta', 'Operación', 'Un equipo del inventario se marcó como vendido.'],
  forma_pago_preferida: ['Se eligió cómo recibir el valor', 'Cotizaciones', 'Se indicó la preferencia de efectivo, transferencia o Trade-In.'],
  trade_in_seleccionado: ['Se eligió dejar un equipo a cuenta', 'Cotizaciones', 'La persona seleccionó Trade-In para su operación.'],
  producto_interes_trade_in: ['Se eligió un equipo para Trade-In', 'Catálogo', 'Se seleccionó un equipo del catálogo para recibirlo a cuenta.'],
};
const icon = (kind: string) => {
  const paths: Record<string, string> = {
    Catálogo: '<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 7h8M8 11h5M8 17h8"/>',
    Contacto: '<path d="M20 11.5a8.5 8.5 0 0 1-8.5 8.5H4l1.4-4A8.5 8.5 0 1 1 20 11.5Z"/><path d="M8 11h8M8 14h5"/>',
    Cotizaciones: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 11h3m3 0h2m-8 4h3m3 0h2"/>',
    Citas: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 11h18m-13 5 2 2 4-4"/>',
    Operación: '<path d="m5 12 4 4L19 6"/>',
  };
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[kind] || paths.Operación}</svg>`;
};
const deviceLabel = (value: unknown) => ['Móvil', 'Mobile', 'mobile'].includes(String(value)) ? 'Celular' : ['Escritorio', 'Desktop', 'desktop'].includes(String(value)) ? 'Computadora' : 'Dispositivo no identificado';
export function activityEvents(data: LocalDatabase, period: ActivityState['period'], now = Date.now()) {
  const today = mexicoDate(now);
  const first = period === 'today' ? today : shiftDay(today, period === '7' ? -6 : -29);
  return data.eventos_analitica.filter(event => {
    const timestamp = Date.parse(event.fecha_evento);
    return Number.isFinite(timestamp) && timestamp <= now && (period === 'all' || mexicoDate(timestamp) >= first);
  }).sort((a, b) => Date.parse(b.fecha_evento) - Date.parse(a.fecha_evento));
}
export function describeActivity(event: DataRecord, data: LocalDatabase) {
  const type = String(event.tipo_evento || '');
  const [title, category, explanation] = labels[type] || ['Se registró actividad', 'Operación', 'Hay un registro adicional disponible para consulta.'];
  const details: DataRecord = event.datos_evento && typeof event.datos_evento === 'object' && !Array.isArray(event.datos_evento) ? event.datos_evento : {};
  const product = data.inventario.find(item => (details.producto_id && item.id === details.producto_id) || (details.sku && item.sku === details.sku));
  const model = String(details.modelo || product?.modelo || '');
  const info: [string, string][] = [];
  if (model) info.push(['Equipo', model]);
  if (details.sku || product?.sku) info.push(['Código de equipo', String(details.sku || product?.sku)]);
  if (details.termino_busqueda) info.push(['Búsqueda', String(details.termino_busqueda)]);
  if (typeof details.resultados === 'number') info.push(['Equipos encontrados', String(details.resultados)]);
  if (details.lugar) info.push(['Lugar', String(details.lugar)]);
  if (details.preferencia_pago) info.push(['Preferencia de pago', String(details.preferencia_pago)]);
  if (typeof details.monto_oferta === 'number') info.push(['Oferta preliminar', C.money(details.monto_oferta)]);
  if (typeof details.monto_esperado === 'number') info.push(['Monto esperado', C.money(details.monto_esperado)]);
  if (details.motivo_categoria) info.push(['Motivo del rechazo', String(details.motivo_categoria)]);
  let detail = explanation;
  if (model) detail = `${model}. ${explanation}`;
  if (type === 'busqueda_realizada' && details.termino_busqueda) detail = `Se buscó “${details.termino_busqueda}”${typeof details.resultados === 'number' ? details.resultados === 1 ? ' y se encontró 1 equipo' : ` y se encontraron ${details.resultados} equipos` : ''}.`;
  return { title, category, explanation: detail, model, info, device: deviceLabel(event.origen_dispositivo) };
}
export function activitySummary(events: DataRecord[]) {
  const count = (...names: string[]) => events.filter(event => names.includes(event.tipo_evento)).length;
  return { views: count('producto_visto', 'vista_producto'), quotes: count('cotizacion_terminada'), whatsapp: count('clic_whatsapp'), bookings: count('cita_agendada') };
}
export function renderActivityDashboard(data: LocalDatabase, state: ActivityState, local: boolean, failures: number, now = Date.now()) {
  const events = activityEvents(data, state.period, now), summary = activitySummary(events);
  const feed = events.filter(event => state.category === 'Todas' || describeActivity(event, data).category === state.category);
  const selected = feed.slice(0, state.limit), today = mexicoDate(now), yesterday = shiftDay(today, -1);
  const dateLabel = (day: string) => day === today ? 'Hoy' : day === yesterday ? 'Ayer' : new Date(`${day}T12:00:00Z`).toLocaleDateString('es-MX', { timeZone: 'America/Mexico_City', day: 'numeric', month: 'long', year: 'numeric' });
  const number = (value: number) => value.toLocaleString('es-MX');
  const periodLabel = ({ today: 'hoy', '7': 'en los últimos 7 días', '30': 'en los últimos 30 días', all: 'en los registros disponibles' })[state.period];
  const cards = [
    ['Fichas consultadas', summary.views, 'Veces que se abrió la información de un equipo.', 'Catálogo'],
    ['Cotizaciones recibidas', summary.quotes, 'Solicitudes con datos del equipo y contacto guardados.', 'Cotizaciones'],
    ['Clics en WhatsApp', summary.whatsapp, 'Interés en contactar; no confirma mensajes enviados.', 'Contacto'],
    ['Solicitudes de cita recibidas', summary.bookings, 'Solicitudes guardadas desde el sitio; su confirmación se consulta en Citas.', 'Citas'],
  ] as const;
  const popular = new Map<string, number>();
  for (const event of events.filter(event => ['producto_visto', 'vista_producto'].includes(event.tipo_evento))) {
    const { model } = describeActivity(event, data);
    if (model) popular.set(model, (popular.get(model) || 0) + 1);
  }
  const top = [...popular].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const count = (type: string) => events.filter(event => event.tipo_evento === type).length;
  const mobile = events.filter(event => deviceLabel(event.origen_dispositivo) === 'Celular').length;
  const desktop = events.filter(event => deviceLabel(event.origen_dispositivo) === 'Computadora').length;
  let previousDay = '';
  return `<section class="activity-dashboard" aria-label="Resumen de actividad"><header class="activity-heading"><div><h2>Lo que pasa en STACK</h2><p>${number(events.length)} acciones registradas ${periodLabel}.</p></div><label>Periodo<select data-activity-period aria-label="Periodo de actividad">${([['today', 'Hoy'], ['7', 'Últimos 7 días'], ['30', 'Últimos 30 días'], ['all', 'Todos los registros']] as const).map(([value, label]) => `<option value="${value}" ${state.period === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label></header>
    <dl class="activity-kpis">${cards.map(([label, value, help, category]) => `<div><dt>${icon(category)}${label}</dt><dd>${number(value)}</dd><p>${help}</p></div>`).join('')}</dl>
    <dl class="activity-kpis activity-operational" aria-label="Estado actual de las citas">${[['Esperan confirmación',data.citas.filter(c=>!c.es_bloqueo&&!c.seguimiento_cerrado_en&&c.estado_cita==='Pendiente de confirmación').length],['Confirmadas por atender',data.citas.filter(c=>!c.es_bloqueo&&!c.seguimiento_cerrado_en&&['Agendada','Programada'].includes(c.estado_cita)).length],['Asistencias registradas',data.citas.filter(c=>!c.es_bloqueo&&['Asistió','Completada'].includes(c.estado_cita)).length]].map(([label,value])=>`<div><dt>${label}</dt><dd>${number(Number(value))}</dd></div>`).join('')}</dl><p class="admin-intro">Estado actual de todos los registros disponibles. Estos conteos son independientes del periodo de actividad seleccionado.</p>
    <div class="activity-layout"><section class="activity-history" aria-label="Historial de actividad"><header><div><h3>Historial de actividad</h3><p>Las acciones más recientes aparecen primero.</p></div><select data-activity-category aria-label="Filtrar historial por actividad">${categories.map(category => `<option value="${category}" ${state.category === category ? 'selected' : ''}>${category === 'Todas' ? 'Todas las actividades' : category}</option>`).join('')}</select></header><div class="activity-log">
    ${selected.map((event, index) => {
      const day = mexicoDate(event.fecha_evento), description = describeActivity(event, data);
      const heading = day !== previousDay ? `<h4 class="activity-day">${dateLabel(day)}</h4>` : ''; previousDay = day;
      const time = new Date(event.fecha_evento).toLocaleTimeString('es-MX', { timeZone: 'America/Mexico_City', hour: '2-digit', minute: '2-digit', hour12: false });
      return `${heading}<article class="activity-entry"><span class="activity-entry-icon ${description.category === 'Operación' ? 'operation' : ''}">${icon(description.category)}</span><div class="activity-entry-copy"><div class="activity-entry-title"><h5>${C.escape(description.title)}</h5><time datetime="${C.escape(event.fecha_evento)}">${time}</time></div><p>${C.escape(description.explanation)}</p><div class="activity-entry-meta"><span>${description.category}</span><span>${description.device}</span></div><details><summary>Más información</summary>${description.info.length ? `<dl>${description.info.map(([label, value]) => `<div><dt>${label}</dt><dd>${C.escape(value)}</dd></div>`).join('')}</dl>` : '<p>Este registro no incluye más información del equipo o la operación.</p>'}<details class="activity-technical"><summary>Datos técnicos</summary><p>Identificador de la acción: <code>${C.escape(event.tipo_evento)}</code></p><pre>${C.escape(JSON.stringify(event.datos_evento || {}, null, 2))}</pre></details></details></div></article>`;
    }).join('') || `<div class="activity-empty">${icon('Catálogo')}<h4>${events.length ? 'No hay actividad de este tipo' : 'Todavía no hay actividad en este periodo'}</h4><p>${events.length ? 'Elige otra actividad para consultar el historial.' : 'Cuando alguien consulte equipos, cotice o agende, podrás verlo aquí. También puedes ampliar el periodo.'}</p></div>`}
    </div><footer class="activity-history-footer"><span>${selected.length} de ${feed.length} acciones</span>${feed.length > selected.length ? '<button type="button" data-activity-more>Ver más actividad</button>' : ''}</footer></section>
    <aside class="activity-insights"><section><h3>Equipos que despiertan interés</h3><p>Los más consultados ${periodLabel}.</p>${top.length ? `<ol>${top.map(([model, views]) => `<li><span>${C.escape(model)}</span><strong>${number(views)} <small>${views === 1 ? 'consulta' : 'consultas'}</small></strong></li>`).join('')}</ol>` : '<div class="activity-small-empty">Aún no hay consultas con un equipo identificado.</div>'}</section>
    <section><h3>Del interés a la visita</h3><dl class="activity-journey">${[['Iniciaron una cotización', count('cotizacion_iniciada')], ['Aceptaron una oferta', count('oferta_aceptada')], ['Solicitaron una cita', summary.bookings], ['Asistencias registradas', count('asistencia_registrada')]].map(([label, value]) => `<div><dt>${label}</dt><dd>${number(Number(value))}</dd></div>`).join('')}</dl><p>Son acciones registradas; una persona puede realizar más de una.</p></section>
    <section><h3>Desde dónde navegan</h3><dl class="activity-journey"><div><dt>Celular</dt><dd>${number(mobile)}</dd></div><div><dt>Computadora</dt><dd>${number(desktop)}</dd></div>${events.length - mobile - desktop ? `<div><dt>Sin identificar</dt><dd>${number(events.length - mobile - desktop)}</dd></div>` : ''}</dl><p>Cantidad de acciones por dispositivo.</p></section></aside></div>
    <p class="activity-note">${local ? 'Estás viendo actividad de prueba guardada en este navegador.' : 'Resumen de los registros disponibles en STACK.'} Los clics y las consultas no equivalen a ventas.${data.eventos_analitica.length >= 3000 ? ' El resumen está limitado a los 3,000 registros cargados.' : ''}</p>${failures ? `<p class="activity-warning" role="status">No se pudieron guardar ${failures} acciones en esta visita. El resumen podría estar incompleto.</p>` : ''}
  </section>`;
}
