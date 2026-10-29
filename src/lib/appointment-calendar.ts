import { appointmentPurpose, appointmentPurposeRows } from './appointment-purpose.ts';
import C from './core.ts';
import { appointmentNextStep, customerWhatsApp, renderReservationDecision } from './admin-follow-up.ts';
import type { LocalDatabase } from '../types/runtime';

const zone = 'America/Mexico_City';
const escape = C.escape;
export interface CalendarState { month: string; day: string; status: string; view?: 'week' | 'list'; appointmentId?: string | null; search?: string }
export const appointmentStatuses = ['Pendiente de confirmación', 'Agendada', 'Asistió', 'No asistió', 'Cancelada', 'Completada'];
export function mexicoDate(value: string | number | Date = Date.now()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value));
}
const dateFromKey = (day: string) => new Date(`${day}T12:00:00Z`);
const dateKey = (date: Date) => date.toISOString().slice(0, 10);
const formatDate = (day: string, options: Intl.DateTimeFormatOptions) => dateFromKey(day).toLocaleDateString('es-MX', { timeZone: zone, ...options });
export function shiftMonth(month: string, offset: number): string {
  const [year, index] = month.split('-').map(Number);
  return dateKey(new Date(Date.UTC(year, index - 1 + offset, 1, 12))).slice(0, 7);
}
export function monthDays(month: string): string[] {
  const first = dateFromKey(`${month}-01`);
  const offset = (first.getUTCDay() + 6) % 7;
  return Array.from({ length: 42 }, (_, index) => dateKey(new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), 1 - offset + index, 12))));
}
export function calendarAppointments(data: LocalDatabase, status: string) {
  return data.citas.filter(c => Number.isFinite(Date.parse(c.fecha_hora)) && (status === 'Todas' || normalizedStatus(c.estado_cita) === normalizedStatus(status)))
    .sort((a, b) => Date.parse(a.fecha_hora) - Date.parse(b.fecha_hora))
    .map(c => {
      const quote = data.cotizaciones_leads.find(q => q.id === c.cotizacion_id);
      const item = data.inventario.find(i => i.id === (c.inventario_id||quote?.inventario_id));
      const purpose=appointmentPurpose(c,quote,item);
      return {
        id: String(c.id), day: mexicoDate(c.fecha_hora), timestamp: Date.parse(c.fecha_hora),
        time: new Date(c.fecha_hora).toLocaleTimeString('es-MX', { timeZone: zone, hour: '2-digit', minute: '2-digit', hour12: false }),
        client: c.es_bloqueo?'Bloqueo interno':String(c.cliente_nombre || quote?.cliente_nombre || 'Cliente'),
        product: c.es_bloqueo?String(c.motivo_bloqueo || 'Tiempo reservado'):purpose.kind==='trade'?`${purpose.customerEquipment} → ${purpose.targetEquipment}`:String(quote?.equipo_modelo || item?.modelo || 'Cita en STACK'),
        phone: String(c.cliente_whatsapp || quote?.cliente_whatsapp || ''),
        sku: String(item?.sku || ''), place: String(c.lugar || 'Lugar por confirmar'),
        type: c.es_bloqueo?'Bloqueo interno':String(c.tipo || (quote?'Venta a STACK':'Visita a STACK')),
        payment: c.tipo === 'Compra' ? 'Compra de inventario' : String(c.preferencia_recepcion_valor || 'Por confirmar'),
        purpose, trade:purpose.kind==='trade', status: String(c.estado_cita || 'Agendada'),
        duration: Number(c.duracion_minutos || data.config.duracion_cita || 30), block: !!c.es_bloqueo,
      };
    });
}
export function normalizedStatus(status: string): string {
  return ({ Programada: 'Agendada', No_Show: 'No asistió' })[status] || status;
}
const statusLabel = (status: string) => normalizedStatus(status) === 'Agendada' ? 'Confirmada' : normalizedStatus(status);
const statusClass = (status: string) => ({ Agendada: 'scheduled', Asistió: 'attended', 'No asistió': 'missed', Cancelada: 'cancelled', Completada: 'completed' })[normalizedStatus(status)] || 'scheduled';
const icon = (name: 'left' | 'right' | 'calendar' | 'list' | 'close' | 'search') => {
  const paths = { left: '<path d="m14 6-6 6 6 6"/>', right: '<path d="m10 6 6 6-6 6"/>', calendar: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4m8-4v4M4 10h16"/>', list: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>', close: '<path d="m6 6 12 12M6 18 18 6"/>', search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>' };
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
};
export function shiftDay(day: string, offset: number): string {
  const date = dateFromKey(day);
  date.setUTCDate(date.getUTCDate() + offset);
  return dateKey(date);
}
export function weekDays(day: string): string[] {
  const first = shiftDay(day, -((dateFromKey(day).getUTCDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, index) => shiftDay(first, index));
}
type Appointment = ReturnType<typeof calendarAppointments>[number];
const minuteOfDay = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const timeLabel = (minute: number) => `${String(Math.floor(minute / 60) % 24).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
export function appointmentLanes(appointments: Appointment[], duration: number) {
  const result: { appointment: Appointment; lane: number; columns: number }[] = [];
  let group: typeof result = [], end = -1, laneEnds: number[] = [];
  const finish = () => { for (const item of group) item.columns = laneEnds.length; group = []; laneEnds = []; };
  for (const appointment of appointments) {
    const start = minuteOfDay(appointment.time);
    if (start >= end) finish();
    let lane = laneEnds.findIndex(value => value <= start);
    if (lane < 0) lane = laneEnds.length;
    laneEnds[lane] = start + (appointment.duration || duration);
    const item = { appointment, lane, columns: 1 };
    result.push(item); group.push(item); end = Math.max(end, start + (appointment.duration || duration));
  }
  finish();
  return result;
}
export function renderAppointmentCalendar(data: LocalDatabase, state: CalendarState, busy = false): string {
  const today = mexicoDate(), days = weekDays(state.day), view = state.view || 'week';
  const all = calendarAppointments(data, state.status);
  const search = (state.search || '').trim().toLocaleLowerCase('es-MX');
  const appointments = all.filter(c => days.includes(c.day) && (!search || `${c.client} ${c.product} ${c.sku} ${c.place} ${c.trade?'Trade-In':''} ${c.purpose.reason}`.toLocaleLowerCase('es-MX').includes(search)));
  const duration = Math.max(10, Math.min(120, Number(data.config.duracion_cita) || 30));
  const times = [...(data.config.horarios || []).map(minuteOfDay), ...appointments.map(c => minuteOfDay(c.time))].filter(Number.isFinite);
  const start = Math.max(0, Math.floor(Math.min(540, ...times) / 60) * 60);
  const end = Math.min(1440, Math.ceil(Math.max(1080, ...times.map(time => time + duration), ...appointments.map(c=>minuteOfDay(c.time)+c.duration)) / 60) * 60);
  const pixels = 2.6, height = (end - start) * pixels;
  const range = `${formatDate(days[0], { day: 'numeric', month: 'short' })} — ${formatDate(days[6], { day: 'numeric', month: 'short', year: 'numeric' })}`;
  const selected = all.find(c => c.id === state.appointmentId);
  const selectedRow = data.citas.find(c=>c.id===selected?.id);
  const selectedClosed=!!selectedRow?.seguimiento_cerrado_en||selected?.status==='Completada'||data.cotizaciones_leads.some(q=>q.id===selectedRow?.cotizacion_id&&['Compra concretada','Compra no concretada'].includes(q.resultado_operacion));
  const stateOptions=!selected?[]:selected.block?['Agendada','Cancelada']:appointmentStatuses.filter(status=>status!=='Completada'&&(status===normalizedStatus(selected?.status||'')||status==='Cancelada'||status==='Agendada'&&selected!.timestamp>Date.now()||['Asistió','No asistió'].includes(status)&&selected!.timestamp<=Date.now()));
  const contactURL = selected ? customerWhatsApp(selected.phone, `Hola ${selected.client}, somos STACK. Te contactamos por tu cita. Folio ${selected.id.slice(0,8)}.`) : null;
  const nowTime = new Date().toLocaleTimeString('es-MX', { timeZone: zone, hour: '2-digit', minute: '2-digit', hour12: false });
  const nowMinute = minuteOfDay(nowTime);
  const clients=appointments.filter(c=>!c.block).length,blocks=appointments.filter(c=>c.block).length;
  const counts = `${clients} ${clients===1?'cita':'citas'}${blocks?` · ${blocks} ${blocks===1?'bloqueo interno':'bloqueos internos'}`:''} esta semana`;
  const eventLabel = (c: Appointment) => `${c.trade?'Trade-In, ':''}${c.client}, ${c.product}, ${formatDate(c.day, { weekday: 'long', day: 'numeric', month: 'long' })}, ${c.time}, ${statusLabel(c.status)}`;
  const detail = selected ? `<section class="week-detail" aria-labelledby="appointment-detail-title"><header><div><span>${selected.trade?'Trade-In · ':''}${formatDate(selected.day, { weekday: 'long', day: 'numeric', month: 'long' })} · ${selected.time}</span><h3 id="appointment-detail-title" tabindex="-1">${escape(selected.client)}</h3></div><button type="button" class="week-icon-button" data-calendar-close aria-label="Cerrar detalle de cita">${icon('close')}</button></header><div class="week-detail-body">${selectedRow&&!selected.block?`<p class="follow-up-next" role="status">${escape(appointmentNextStep(selectedRow,data))}</p>${contactURL?`<a class="secondary" href="${escape(contactURL)}" target="_blank" rel="noopener noreferrer">Abrir WhatsApp</a>`:''}`:''}${selected.block?`<dl><div><dt>Motivo interno</dt><dd>${escape(selected.product)}</dd></div><div><dt>Duración</dt><dd>${selected.duration} minutos</dd></div></dl>`:`<dl>${appointmentPurposeRows(selected.purpose)}<div><dt>WhatsApp</dt><dd>${escape(selected.phone || 'Sin WhatsApp registrado')}</dd></div><div><dt>Lugar</dt><dd>${escape(selected.place)}</dd></div></dl>`}${selectedClosed?'':`<button type="button" class="secondary" data-edit-appointment="${escape(selected.id)}">${selected.block?'Cambiar horario del bloqueo':'Editar horario o contacto'}</button>`}${!selected.block&&!selectedClosed&&!selectedRow?.cotizacion_id?`<button type="button" class="secondary" data-close-operation="${escape(selected.id)}">Terminar seguimiento sin compra</button>`:''}${selected.block?`<details class="row-more"><summary>Más acciones</summary><button type="button" class="secondary appointment-delete-button" data-delete-appointment="${escape(selected.id)}" ${busy?'disabled':''}>Eliminar bloqueo</button></details>`:''}${selectedRow?.tipo==='Compra'&&selected.status==='Asistió'&&selectedRow.inventario_id?`<button type="button" class="primary" data-quick-sale="${escape(selectedRow.inventario_id)}" data-sale-appointment="${escape(selected.id)}">Registrar venta y completar visita</button>`:''}${selectedRow?.cotizacion_id?`<button type="button" class="${selected.status==='Asistió'?'primary':'secondary'}" data-open-quote="${escape(selectedRow.cotizacion_id)}">${selected.status==='Asistió'?'Continuar con revisión del equipo':'Ver cotización del equipo'}</button>`:''}${selectedClosed?'':`<form data-appointment="${escape(selected.id)}"><label>${selected.block?'Estado del bloqueo':'Estado de la cita'}<select name="estado_cita" ${busy ? 'disabled' : ''}>${stateOptions.map(status => `<option value="${status}" ${normalizedStatus(selected.status) === status ? 'selected' : ''}>${statusLabel(status)}</option>`).join('')}</select></label>${!selected.block?renderReservationDecision(data,selectedRow?.inventario_id,selected.id,selectedRow?.cotizacion_id,!['Cancelada','No asistió'].includes(selected.status)):''}${!selected.block?`<label class="quote-field" data-state-reason ${['Cancelada','No asistió'].includes(selected.status)?'':'hidden'}>Motivo del cambio (opcional)<textarea name="motivo_estado" maxlength="500" ${['Cancelada','No asistió'].includes(selected.status)?'':'disabled'}>${escape(selectedRow?.motivo_estado||'')}</textarea></label>`:''}<button class="primary" ${busy ? 'disabled' : ''}>Guardar estado de la visita</button></form>`}</div><p>${selected.block?'Al cancelar el bloqueo, este intervalo vuelve a estar disponible.':selectedClosed?'El motivo y los datos de la visita se conservan en el historial.':'Al cancelar o registrar inasistencia, elige qué hacer con el apartado si corresponde.'}</p></section>` : '';
  if(selected)return `<section class="appointment-calendar appointment-focus" aria-label="Detalle de la visita"><button type="button" class="record-back" data-calendar-close>← Volver a la agenda</button>${detail}</section>`;
  return `<section class="appointment-calendar week-calendar" aria-label="Agenda semanal de citas">
    <div class="week-viewbar"><div class="week-view-switch" aria-label="Vista de citas"><button type="button" data-calendar-view="list" aria-pressed="${view === 'list'}">${icon('list')}Lista</button><button type="button" data-calendar-view="week" aria-pressed="${view === 'week'}">${icon('calendar')}Calendario</button></div><label class="week-search">${icon('search')}<input type="search" data-calendar-search aria-label="Buscar citas" placeholder="Buscar cliente o equipo…" value="${escape(state.search || '')}"></label></div>
    <header class="week-toolbar"><div class="week-date-controls"><button type="button" class="week-icon-button" data-calendar-step="-7" aria-label="Semana anterior">${icon('left')}</button><label class="week-date-picker">${icon('calendar')}<input type="date" data-calendar-date aria-label="Elegir fecha de la agenda" value="${state.day}"></label><button type="button" class="week-icon-button" data-calendar-step="7" aria-label="Semana siguiente">${icon('right')}</button><button type="button" class="week-today" data-calendar-today>Hoy</button></div><p class="week-count">${counts}</p><select class="week-filter" data-calendar-filter aria-label="Filtrar citas por estado">${['Todas', ...appointmentStatuses].map(status => `<option value="${status}" ${state.status === status ? 'selected' : ''}>${status === 'Todas' ? 'Todos los estados' : statusLabel(status)}</option>`).join('')}</select></header>
    <div class="week-range"><h2 id="calendar-month-title">${range}</h2><span>Ciudad de México · UTC−6</span></div>
    <nav class="week-mobile-days" aria-label="Seleccionar día">${days.map(day => `<button type="button" data-calendar-day="${day}" aria-label="${formatDate(day, { weekday: 'long', day: 'numeric', month: 'long' })}" aria-pressed="${state.day === day}"><span>${formatDate(day, { weekday: 'short' })}</span><strong>${Number(day.slice(-2))}</strong>${appointments.some(c => c.day === day) ? '<i></i>' : ''}</button>`).join('')}</nav>
    ${view === 'week' ? `<div class="week-scroll" tabindex="0" aria-label="Horarios de la semana"><div class="week-grid-header"><span class="week-zone">UTC−6</span>${days.map(day => `<button type="button" class="week-day-header ${day === today ? 'is-today' : ''} ${day === state.day ? 'is-selected' : ''}" data-calendar-day="${day}" aria-label="${formatDate(day, { weekday: 'long', day: 'numeric', month: 'long' })}" aria-pressed="${day === state.day}"><span>${formatDate(day, { weekday: 'short' })}</span><strong>${Number(day.slice(-2))}</strong></button>`).join('')}</div>
      <div class="week-grid-body" style="height:${height}px"><div class="week-time-axis">${Array.from({ length: (end - start) / 60 + 1 }, (_, index) => `<time style="top:${index * 60 * pixels}px">${timeLabel(start + index * 60)}</time>`).join('')}</div>${days.map(day => `<div class="week-column ${day === state.day ? 'is-selected' : ''}" aria-label="${formatDate(day, { weekday: 'long', day: 'numeric', month: 'long' })}">${appointmentLanes(appointments.filter(c => c.day === day), duration).map(({ appointment: c, lane, columns }) => `<button type="button" data-calendar-appointment="${escape(c.id)}" class="week-event ${c.block?'internal-block':''} ${statusClass(c.status)} ${state.appointmentId === c.id ? 'is-selected' : ''}" aria-label="${escape(eventLabel(c))}" aria-expanded="${state.appointmentId === c.id}" style="top:${(minuteOfDay(c.time) - start) * pixels}px;height:${Math.min(c.duration, 1440 - minuteOfDay(c.time)) * pixels - 4}px;left:calc(${lane * 100 / columns}% + 4px);width:calc(${100 / columns}% - 8px)"><time>${c.time} – ${timeLabel(minuteOfDay(c.time) + c.duration)}</time><strong>${escape(c.client)}</strong><span class="week-event-product">${escape(c.product)}</span><span class="week-event-status">${c.block?'Bloqueo interno · ':c.trade?'Trade-In · ':''}${statusLabel(c.status)}</span></button>`).join('')}${day === today && nowMinute >= start && nowMinute <= end ? `<div class="week-now" style="top:${(nowMinute - start) * pixels}px" aria-label="Hora actual ${nowTime}"><span>${nowTime}</span></div>` : ''}</div>`).join('')}</div></div>` : `<div class="week-list" aria-label="Lista de citas de la semana">${appointments.map(c => `<button type="button" data-calendar-appointment="${escape(c.id)}" class="week-list-row" aria-label="${escape(eventLabel(c))}"><span class="week-list-date">${formatDate(c.day, { weekday: 'short', day: 'numeric', month: 'short' })}<time>${c.time}</time></span><span><strong>${escape(c.client)}</strong><small>${escape(c.product)} · ${escape(c.place)}</small></span><span class="week-list-status ${statusClass(c.status)}">${c.block?'Bloqueo · ':c.trade?'Trade-In · ':''}${statusLabel(c.status)}</span>${icon('right')}</button>`).join('') || `<div class="week-empty"><h3>No hay citas en esta semana</h3><p>Prueba otra fecha o cambia los filtros.</p></div>`}</div>`}
    <footer class="week-footer"><span>${counts}</span><span>${duration} min por cita</span></footer>
  </section>`;
}
