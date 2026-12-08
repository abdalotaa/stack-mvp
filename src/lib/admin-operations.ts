import C from './core.ts';
import { mexicoDate } from './appointment-calendar.ts';
import { appointmentPurpose } from './appointment-purpose.ts';
import { customerWhatsApp, overdueAppointments } from './admin-follow-up.ts';
import { closedQuoteResults, inactiveAppointmentStatuses } from './admin-scheduling.ts';
import { isInventoryPublished } from './inventory-visibility.ts';
import type { DataRecord, LocalDatabase } from '../types/runtime.ts';

const zone = 'America/Mexico_City';
const e = C.escape;

/** A device is "detenido" with more than this many days in stock, i.e. 18 or more (the red band of the inventory age scale). */
export const STALE_DAYS = 17;
export const STAGES = ['POR CONFIRMAR', 'CONFIRMADA', 'EN REVISIÓN', 'OFERTA FINAL', 'CERRADA'] as const;
export const STAGE_ACTIONS = ['Confirmar visita', 'Registrar asistencia', 'Capturar oferta', 'Cerrar operación', ''] as const;
export const KINDS = ['VENDE', 'COMPRA', 'TRADE-IN', 'VISITA'] as const;
export type OperationKind = typeof KINDS[number];
export type InventoryFilter = 'Todos' | 'Detenidos' | 'Apartados' | 'Sin fotos' | 'Grado A';
export const INVENTORY_FILTERS: InventoryFilter[] = ['Todos', 'Detenidos', 'Apartados', 'Sin fotos', 'Grado A'];

export interface Operation {
  id: string; quoteId: string | null; appointmentId: string | null;
  kind: OperationKind; folio: string; client: string; phone: string; device: string;
  stage: 0 | 1 | 2 | 3 | 4; late: boolean; appointmentStatus: string;
  at: number | null; when: string; amount: string; closedLabel: string; closedAt: number;
  quote?: DataRecord; appointment?: DataRecord; item?: DataRecord;
}
export interface TaskAction { label: string; attr?: string; href?: string }

const time = (ms: number) => new Date(ms).toLocaleTimeString('es-MX', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const dayDiff = (ms: number, now: number) => Math.round((Date.parse(`${mexicoDate(ms)}T12:00:00Z`) - Date.parse(`${mexicoDate(now)}T12:00:00Z`)) / 86400000);

export function whenLabel(ms: number, now = Date.now()) {
  const diff = dayDiff(ms, now);
  const label = diff === 0 ? 'Hoy' : diff === 1 ? 'Mañana' : diff === -1 ? 'Ayer'
    : Math.abs(diff) <= 6 ? new Date(ms).toLocaleDateString('es-MX', { timeZone: zone, weekday: 'short' }).replace('.', '').replace(/^./, c => c.toUpperCase())
    : new Date(ms).toLocaleDateString('es-MX', { timeZone: zone, day: 'numeric', month: 'short' }).replace('.', '');
  return `${label} ${time(ms)}`;
}
export const longDate = (now = Date.now()) => {
  const text = new Date(now).toLocaleDateString('es-MX', { timeZone: zone, weekday: 'long', day: 'numeric', month: 'long' });
  return text.charAt(0).toUpperCase() + text.slice(1);
};
export function daysInStock(item: DataRecord, now = Date.now()) {
  if (!item.fecha_compra) return null;
  const days = Math.floor((Date.parse(`${mexicoDate(now)}T12:00:00-06:00`) - Date.parse(`${String(item.fecha_compra).slice(0, 10)}T12:00:00-06:00`)) / 86400000);
  return Number.isFinite(days) ? Math.max(0, days) : null;
}
const isOpenInventory = (i: DataRecord) => !i.eliminado_en && ['Stock', 'Apartado'].includes(i.estado);
const byRecent = (a: DataRecord, b: DataRecord) => Date.parse(b.created_at || b.fecha_hora || '') - Date.parse(a.created_at || a.fecha_hora || '');

/** Quote + appointment → one operation with a board stage. */
export function buildOperations(db: LocalDatabase, now = Date.now()): Operation[] {
  const overdue = new Set(overdueAppointments(db, now).map(c => c.id));
  const ops: Operation[] = [];
  const linked = new Set<string>();
  for (const q of db.cotizaciones_leads) {
    const all = db.citas.filter(c => c.cotizacion_id === q.id && !c.es_bloqueo);
    all.forEach(c => linked.add(c.id));
    const live = all.filter(c => !inactiveAppointmentStatuses.includes(c.estado_cita) && c.estado_cita !== 'Completada');
    const cita = [...(live.length ? live : all)].sort(byRecent)[0];
    const item = db.inventario.find(i => i.id === (cita?.inventario_id || q.inventario_id));
    const purpose = appointmentPurpose(cita || {}, q, item);
    const concreted = q.resultado_operacion === 'Compra concretada';
    const closed = closedQuoteResults.includes(q.resultado_operacion) || !!q.seguimiento_cerrado_en || q.estado_cotizacion === 'Rechazada';
    const stage = closed ? 4 : q.monto_oferta_final != null ? 3 : cita?.estado_cita === 'Asistió' ? 2 : cita && ['Agendada', 'Programada'].includes(cita.estado_cita) ? 1 : 0;
    const at = cita ? Date.parse(cita.fecha_hora) : null;
    const amountValue = concreted || q.monto_oferta_final != null ? q.monto_oferta_final : q.monto_oferta_preliminar;
    ops.push({
      id: q.id, quoteId: q.id, appointmentId: cita?.id || null,
      kind: purpose.kind === 'purchase' ? 'COMPRA' : purpose.kind === 'trade' ? 'TRADE-IN' : purpose.kind === 'sale' ? 'VENDE' : 'VISITA',
      folio: String(q.id).slice(0, 8), client: q.cliente_nombre || cita?.cliente_nombre || 'Cliente', phone: q.cliente_whatsapp || cita?.cliente_whatsapp || '',
      device: [q.equipo_modelo, q.especificaciones_declaradas?.capacidad].filter(Boolean).join(' · ') || item?.modelo || 'Equipo por confirmar',
      stage: stage as Operation['stage'], late: !closed && !!cita && cita.estado_cita !== 'Asistió' && overdue.has(cita.id), appointmentStatus: cita?.estado_cita || '', at,
      when: at ? whenLabel(at, now) : 'Sin cita', amount: amountValue != null && Number(amountValue) > 0 ? C.money(Number(amountValue)) : 'Asesor',
      closedLabel: concreted ? 'Concretada' : q.estado_cotizacion === 'Rechazada' && !q.seguimiento_cerrado_en ? 'Rechazada' : 'No concretada',
      closedAt: Date.parse(q.seguimiento_cerrado_en || q.updated_at || q.created_at || '') || 0, quote: q, appointment: cita, item,
    });
  }
  for (const c of db.citas) {
    if (c.es_bloqueo || linked.has(c.id) || c.cotizacion_id) continue;
    const item = db.inventario.find(i => i.id === c.inventario_id);
    const purpose = appointmentPurpose(c, undefined, item);
    const closed = !!c.seguimiento_cerrado_en || [...inactiveAppointmentStatuses, 'Completada'].includes(c.estado_cita);
    const stage = closed ? 4 : c.estado_cita === 'Asistió' ? 2 : ['Agendada', 'Programada'].includes(c.estado_cita) ? 1 : 0;
    const at = Date.parse(c.fecha_hora);
    ops.push({
      id: `c_${c.id}`, quoteId: null, appointmentId: c.id,
      kind: purpose.kind === 'purchase' ? 'COMPRA' : purpose.kind === 'trade' ? 'TRADE-IN' : purpose.kind === 'sale' ? 'VENDE' : 'VISITA',
      folio: String(c.id).slice(0, 8), client: c.cliente_nombre || 'Cliente', phone: c.cliente_whatsapp || '',
      device: item ? [item.modelo, item.especificaciones?.capacidad].filter(Boolean).join(' · ') : purpose.reason,
      stage: stage as Operation['stage'], late: !closed && c.estado_cita !== 'Asistió' && overdue.has(c.id), appointmentStatus: c.estado_cita, at: Number.isFinite(at) ? at : null,
      when: Number.isFinite(at) ? whenLabel(at, now) : 'Sin cita', amount: item?.precio_publicacion ? C.money(item.precio_publicacion) : 'Asesor',
      closedLabel: c.estado_cita === 'Completada' ? 'Concretada' : c.estado_cita === 'Cancelada' || c.estado_cita === 'cancelada' ? 'Cancelada' : c.estado_cita === 'No asistió' || c.estado_cita === 'No_Show' ? 'No asistió' : 'Cerrada',
      closedAt: Date.parse(c.seguimiento_cerrado_en || c.created_at || c.fecha_hora) || 0, appointment: c, item,
    });
  }
  return ops;
}

export function taskAction(op: Operation): TaskAction | null {
  const appointment = op.appointmentId;
  if (op.stage === 4) return null;
  if (op.late && appointment) return { label: 'Registrar asistencia', attr: `data-op-attend="${e(appointment)}"` };
  if (op.stage === 0 && appointment && op.appointmentStatus === 'Pendiente de confirmación') return { label: 'Confirmar visita', attr: `data-op-confirm="${e(appointment)}"` };
  if (op.stage === 0) return { label: 'Revisar solicitud', href: fichaHref(op) };
  if (op.stage === 1 && appointment) return { label: 'Registrar asistencia', attr: `data-op-attend="${e(appointment)}"` };
  if (op.stage === 2) return { label: 'Capturar oferta', href: fichaHref(op) };
  return op.quoteId ? { label: 'Cerrar operación', attr: `data-finish-quote="${e(op.quoteId)}"` } : { label: 'Cerrar operación', href: fichaHref(op) };
}
export const fichaHref = (op: Pick<Operation, 'id'>, sub = '') => `#admin/operacion/${op.id}${sub ? `/${sub}` : ''}`;

/** Pending tasks, most urgent first: overdue visits, then to-confirm, final offers, reviews. */
export function pendingTasks(ops: Operation[]) {
  const rank = (o: Operation) => o.late ? 0 : o.stage === 0 ? 1 : o.stage === 3 ? 2 : o.stage === 2 ? 3 : o.stage === 1 ? 4 : 9;
  return ops.filter(o => o.stage < 4 && (o.late || o.stage !== 1)).sort((a, b) => rank(a) - rank(b) || (a.at ?? Infinity) - (b.at ?? Infinity));
}
export const matchesKind = (op: Operation, kind: string) => kind === 'Todas' || op.kind === kind.toUpperCase();
export const activeCount = (ops: Operation[]) => ops.filter(o => o.stage < 4).length;

export function staleInventory(db: LocalDatabase, now = Date.now()) {
  return db.inventario.filter(isOpenInventory).map(item => ({ item, days: daysInStock(item, now) ?? 0 })).filter(r => r.days > STALE_DAYS).sort((a, b) => b.days - a.days);
}
export function todayMetrics(db: LocalDatabase, ops: Operation[], now = Date.now()) {
  const today = mexicoDate(now);
  const visits = db.citas.filter(c => !c.es_bloqueo && c.fecha_hora && mexicoDate(c.fecha_hora) === today && !inactiveAppointmentStatuses.includes(c.estado_cita));
  const sold = db.inventario.filter(i => i.estado === 'Vendido' && Date.parse(i.fecha_venta) >= now - 7 * 86400000 && Date.parse(i.fecha_venta) <= now);
  return {
    visits, toConfirm: ops.filter(o => o.stage === 0).length,
    sales: sold.reduce((sum, i) => sum + Number(i.precio_final_venta || 0), 0),
    stock: db.inventario.filter(i => !i.eliminado_en && i.estado === 'Stock').length, stale: staleInventory(db, now).length,
  };
}

const eyebrow = (text: string, extra = '') => `<p class="p-eyebrow ${extra}">${text}</p>`;
const waLink = (phone: string, text: string) => customerWhatsApp(phone, text);
const WA_ICON = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M21 11.5a8.4 8.4 0 0 1-12.3 7.4L3 21l2.1-5.7A8.4 8.4 0 1 1 21 11.5z"></path></svg>';

function actionButton(action: TaskAction, cls: string, busy: boolean) {
  return action.href ? `<a class="${cls}" href="${e(action.href)}">${e(action.label)}</a>` : `<button type="button" class="${cls}" ${action.attr} ${busy ? 'disabled' : ''}>${e(action.label)}</button>`;
}
const statusTone = (op: Operation) => op.late ? 'late' : op.stage === 0 ? 'warn' : 'info';
const searchText = (op: Operation) => e([op.client, op.folio, op.device, op.kind, op.phone].join(' ').toLowerCase());

export function renderPanelHeader(active: string, activeOps: number, local: boolean) {
  const link = (key: string, label: string, badge = '') => `<a href="#admin/${key}" ${key === active ? 'aria-current="page"' : ''}>${label}${badge ? ` <span>${badge}</span>` : ''}</a>`;
  const nav = `${link('hoy', 'HOY')}${link('operaciones', 'OPERACIONES', String(activeOps))}${link('citas', 'CITAS')}${link('inventario', 'INVENTARIO')}${link('precios', 'PRECIOS')}${link('promociones', 'PROMOS')}${link('eventos', 'EVENTOS')}${link('configuracion', 'AJUSTES')}`;
  return `<header class="p-header"><a class="p-logo" href="#admin/hoy" aria-label="STACK inicio del panel"><img src="/assets/panel-logo.svg" alt="STACK"></a>
    <nav class="p-nav" aria-label="Panel">${nav}</nav>
    <label class="p-search"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.5-3.5"></path></svg><input id="admin-search" type="search" aria-label="Buscar en esta pantalla" placeholder="Cliente, folio o SKU" autocomplete="off"><kbd>Ctrl K</kbd></label>
    <details class="p-new"><summary>+ NUEVO</summary><div class="p-menu"><a href="#admin/inventario/nuevo">Equipo en inventario</a><a href="#admin/citas/nueva">Cita con cliente</a><a href="#admin/citas/bloqueo">Bloquear horario</a></div></details>
    <div class="p-account"><a href="/#equipos" data-home>Sitio</a>${local ? '<span>Prueba local</span>' : '<button type="button" data-logout>Salir</button>'}</div></header>`;
}
export function renderTabBar(active: string) {
  const item = (key: string, label: string, path: string) => `<a href="#admin/${key}" ${key === active ? 'aria-current="page"' : ''}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="${path}"></path></svg>${label}</a>`;
  return `<nav class="p-tabbar" aria-label="Panel móvil">${item('hoy', 'HOY', 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z')}${item('operaciones', 'OPERACIONES', 'M3 13h5l1.5 3h5L16 13h5M5 5h14l2 8v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-6z')}${item('inventario', 'INVENTARIO', 'M21 8 12 3 3 8v8l9 5 9-5zM3 8l9 5 9-5M12 13v8')}
    <details class="p-more"><summary><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3" stroke-linecap="round"></path></svg>MÁS</summary><div class="p-menu"><a href="#admin/citas">Citas</a><a href="#admin/precios">Precios</a><a href="#admin/promociones">Promociones</a><a href="#admin/eventos">Eventos</a><a href="#admin/configuracion">Ajustes</a><a href="#admin/inventario/nuevo">+ Equipo</a><a href="#admin/citas/nueva">+ Cita</a></div></details></nav>`;
}

/* ---------- 01 · Hoy ---------- */
export function renderToday(db: LocalDatabase, ops: Operation[], busy: boolean, now = Date.now()) {
  const tasks = pendingTasks(ops), metrics = todayMetrics(db, ops, now), stale = staleInventory(db, now).slice(0, 3);
  const headline = tasks.length === 0 ? 'TODO <span>AL DÍA</span>.' : `TIENES <span>${tasks.length}</span> ${tasks.length === 1 ? 'PENDIENTE' : 'PENDIENTES'}.`;
  const metric = (label: string, value: string, suffix = '') => `<div><p class="p-eyebrow">${label}</p><p class="p-metric">${value}${suffix ? ` <small>${suffix}</small>` : ''}</p></div>`;
  const [first, ...rest] = tasks;
  const hero = first ? (() => {
    const action = taskAction(first)!, wa = waLink(first.phone, `Hola ${first.client}, somos STACK. Te contactamos para dar seguimiento a tu visita. Folio ${first.folio}.`);
    const headlineText = first.late ? `${e(first.client)} no tiene asistencia registrada.` : first.stage === 0 ? `Confirma la visita de ${e(first.client)}.` : first.stage === 2 ? `Captura la oferta de ${e(first.client)}.` : first.stage === 3 ? `${e(first.client)} espera el cierre de su operación.` : `Atiende a ${e(first.client)}.`;
    const label = first.late ? 'VISITA VENCIDA' : STAGES[first.stage];
    return `<article class="p-task p-hero-task" data-search="${searchText(first)}"><div class="p-task-state is-${statusTone(first)}"><i></i><span>${label} · ${e(first.folio)}</span></div><h2>${headlineText}</h2>
      <p class="p-task-meta">Equipo: <b>${e(first.device)}</b> | Estimado: <b>${e(first.amount)}</b> | Visita: <b>${e(first.when)}</b></p>
      <div class="p-actions">${actionButton(action, 'p-btn p-btn-primary', busy)}<a class="p-btn p-btn-secondary" href="${fichaHref(first)}">Abrir ficha</a>${first.appointmentId ? `<a class="p-btn p-btn-secondary" href="${fichaHref(first, 'reprogramar')}">Reprogramar</a>` : ''}${wa ? `<a class="p-btn p-btn-ghost" href="${e(wa)}" target="_blank" rel="noopener noreferrer">${WA_ICON}Escribir por WhatsApp</a>` : ''}</div></article>`;
  })() : `<article class="p-task p-hero-task p-clear"><h2>No hay nada urgente.</h2><p class="p-task-meta">Revisa la agenda de hoy o el tablero de operaciones.</p><div class="p-actions"><a class="p-btn p-btn-primary" href="#admin/operaciones">Ver operaciones</a></div></article>`;
  const rows = rest.map(op => {
    const action = taskAction(op)!;
    return `<li class="p-row" data-search="${searchText(op)}"><span class="p-row-status is-${statusTone(op)}">${op.late ? 'VENCIDA' : STAGES[op.stage]}</span><span class="p-row-main"><a href="${fichaHref(op)}">${e(op.client)}</a><small>${e(op.kind === 'TRADE-IN' ? 'Trade-In' : op.kind === 'VENDE' ? 'Vende' : op.kind === 'COMPRA' ? 'Compra' : 'Visita')} · ${e(op.device)} · ${e(op.when)}</small></span>${actionButton(action, 'p-btn p-btn-row', busy)}</li>`;
  }).join('');
  const agendaItems = [...metrics.visits].sort((a, b) => Date.parse(a.fecha_hora) - Date.parse(b.fecha_hora));
  let marker = false;
  const agenda = agendaItems.map(c => {
    const start = Date.parse(c.fecha_hora), quote = db.cotizaciones_leads.find(q => q.id === c.cotizacion_id), item = db.inventario.find(i => i.id === (c.inventario_id || quote?.inventario_id));
    const purpose = appointmentPurpose(c, quote, item), past = start + Number(c.duracion_minutos || 30) * 60000 <= now;
    const before = !past && !marker ? (marker = true, `<li class="p-now"><span>AHORA ${time(now)}</span><i></i></li>`) : '';
    const state = c.estado_cita === 'Pendiente de confirmación' ? 'pending' : past ? 'past' : 'next';
    return `${before}<li class="p-agenda-item is-${state}"><time>${time(start)}</time><span><b>${e(c.cliente_nombre || quote?.cliente_nombre || 'Cliente')}</b><small>${e(purpose.reason)} · ${e(c.lugar || '')}${c.estado_cita === 'Pendiente de confirmación' ? ' · sin confirmar' : c.estado_cita === 'Asistió' ? ' · asistió' : ''}</small></span></li>`;
  }).join('') + (!marker && agendaItems.length ? `<li class="p-now"><span>AHORA ${time(now)}</span><i></i></li>` : '');
  const staleRows = stale.map(({ item, days }) => `<a class="p-stale" href="#admin/inventario" data-search="${e([item.sku, item.modelo, item.marca].join(' ').toLowerCase())}">${thumb(item, 52)}<span><b>${e(item.modelo)}</b><small>${e(item.sku)} · ${C.money(item.precio_publicacion || 0)}${(item.imagenes || []).length ? '' : ' · sin fotos'}</small></span><strong>${days} d</strong></a>`).join('');
  return `<section class="p-band"><p class="p-leadin">${longDate(now)}.</p><h1>${headline}</h1>
    <div class="p-metrics">${metric('VISITAS HOY', String(metrics.visits.length))}${metric('POR CONFIRMAR', String(metrics.toConfirm))}${metric('VENTAS · 7 DÍAS', C.money(metrics.sales))}${metric('EN STOCK', String(metrics.stock), `· ${metrics.stale} detenidos`)}</div></section>
    <div class="p-columns"><div class="p-main-col">${eyebrow('AHORA')}${hero}
      ${rest.length ? `<div class="p-split">${eyebrow('DESPUÉS')}<p class="p-note">Ordenado por urgencia</p></div><ul class="p-list">${rows}</ul>` : ''}</div>
    <aside class="p-side-col">${eyebrow('AGENDA DE HOY')}${agenda ? `<ol class="p-agenda">${agenda}</ol>` : '<p class="p-empty">No hay visitas programadas para hoy.</p>'}
      ${eyebrow('INVENTARIO DETENIDO', 'p-mt')}${staleRows ? `<div class="p-card-list">${staleRows}</div>` : `<p class="p-empty">Ningún equipo lleva ${STALE_DAYS + 1} días o más.</p>`}</aside></div>`;
}

/* ---------- 02 · Operaciones ---------- */
export function renderBoard(ops: Operation[], kind: string, busy: boolean) {
  const visible = ops.filter(o => matchesKind(o, kind));
  const kindColor: Record<string, string> = { VENDE: 'sell', COMPRA: 'buy', 'TRADE-IN': 'trade', VISITA: 'visit' };
  const closedCap = 8;
  const columns = STAGES.map((title, stage) => {
    const all = visible.filter(o => o.stage === stage).sort((a, b) => stage === 4 ? b.closedAt - a.closedAt : (a.late === b.late ? (a.at ?? Infinity) - (b.at ?? Infinity) : a.late ? -1 : 1));
    const cards = (stage === 4 ? all.slice(0, closedCap) : all).map(o => {
      const action = taskAction(o);
      const whenText = stage === 4 ? o.closedLabel : o.late ? `Vencida · ${o.when}` : o.when;
      return `<article class="p-op ${o.late ? 'is-late' : ''}" data-search="${searchText(o)}"><div class="p-op-top"><span class="p-kind is-${kindColor[o.kind]}">${o.kind}</span><span class="p-folio">${e(o.folio)}</span></div>
        <a class="p-op-name" href="${fichaHref(o)}"><b>${e(o.client)}</b><small>${e(o.device)}</small></a>
        <div class="p-op-foot"><span class="${o.late ? 'is-late' : ''}">${e(whenText)}</span><strong>${e(o.amount)}</strong></div>
        ${action ? actionButton({ ...action, label: `${action.label} →` }, 'p-btn p-btn-card', busy) : ''}</article>`;
    }).join('');
    const extra = stage === 4 && all.length > closedCap ? `<p class="p-empty">+ ${all.length - closedCap} más en <a href="#admin/cotizaciones">Cotizaciones</a>.</p>` : '';
    return `<section class="p-col is-stage-${stage}" aria-label="${title}, ${all.length} ${all.length === 1 ? 'operación' : 'operaciones'}"><div class="p-col-head"><span>${title}</span><b>${all.length}</b></div>${cards}${all.length ? '' : '<p class="p-col-empty">Sin operaciones aquí.</p>'}${extra}</section>`;
  }).join('');
  return `<div class="p-board">${columns}</div>`;
}
export function renderOperations(ops: Operation[], kind: string, busy: boolean) {
  const pills = ['Todas', 'Vende', 'Compra', 'Trade-In'].map(label => `<button type="button" class="p-pill" data-op-kind="${label}" aria-pressed="${label === kind}">${label}</button>`).join('');
  return `<section class="p-page-head"><div><p class="p-leadin dark">Cotizaciones y citas, en un solo lugar.</p><h1>${activeCount(ops)} OPERACIONES ACTIVAS.</h1></div>
    <div class="p-pills">${pills}<span class="p-sep"></span><a class="p-pill" href="#admin/cotizaciones">Cotizaciones</a><a class="p-pill" href="#admin/citas">Calendario</a></div></section>
    <div class="p-board-wrap">${renderBoard(ops, kind, busy)}</div><p class="p-empty p-search-empty" id="admin-search-empty" hidden role="status"></p>`;
}

/* ---------- 03 · Inventario ---------- */
const photoSrc = (path: string) => /^assets\//.test(path) ? `/${path}` : path;
export function thumb(item: DataRecord, size = 52) {
  const photos: string[] = item.imagenes || [];
  return photos.length ? `<img class="p-thumb" style="width:${size}px;height:${size}px" src="${e(photoSrc(photos[0]))}" alt="" loading="lazy">` : `<span class="p-thumb is-empty" style="width:${size}px;height:${size}px" aria-hidden="true"></span>`;
}
export const inventoryFilterTest: Record<InventoryFilter, (i: DataRecord, now: number) => boolean> = {
  'Todos': () => true,
  'Detenidos': (i, now) => (daysInStock(i, now) ?? 0) > STALE_DAYS,
  'Apartados': i => i.estado === 'Apartado',
  'Sin fotos': i => (i.imagenes || []).length < 5,
  'Grado A': i => i.clasificacion === 'A',
};
export function renderInventoryCards(db: LocalDatabase, filter: InventoryFilter, busy: boolean, now = Date.now()) {
  const open = db.inventario.filter(i => isOpenInventory(i)).sort((a, b) => (daysInStock(b, now) ?? -1) - (daysInStock(a, now) ?? -1));
  const list = open.filter(i => inventoryFilterTest[filter](i, now));
  const total = list.reduce((sum, i) => sum + Number(i.precio_publicacion || 0), 0);
  const sold = db.inventario.filter(i => !i.eliminado_en && i.estado === 'Vendido').length;
  const pills = INVENTORY_FILTERS.map(f => `<button type="button" class="p-pill" data-inv-filter="${f}" aria-pressed="${f === filter}">${f} <span>${open.filter(i => inventoryFilterTest[f](i, now)).length}</span></button>`).join('')
    + `<button type="button" class="p-pill" data-inv-view="vendidos" aria-pressed="false">Vendidos <span>${sold}</span></button>`;
  const cards = list.map(i => {
    const days = daysInStock(i, now), photos = (i.imagenes || []).length;
    const tone = days == null ? 'none' : days > STALE_DAYS ? 'bad' : days > 10 ? 'warn' : 'good';
    const flag = i.estado === 'Apartado' ? 'APARTADO' : !isInventoryPublished(i) ? 'OCULTO' : photos < 5 ? `${photos}/5 FOTOS` : '';
    const specs = [i.especificaciones?.capacidad, i.especificaciones?.procesador, i.especificaciones?.ram ? `RAM ${i.especificaciones.ram}` : '', i.bateria_porcentaje != null ? `Batería ${i.bateria_porcentaje} %` : ''].filter(Boolean).join(' · ') || String(i.especificaciones?.resumen || '');
    const name = String(i.modelo || '').toLowerCase().includes(String(i.marca || '').toLowerCase()) ? i.modelo : `${i.marca || ''} ${i.modelo || ''}`.trim();
    return `<article class="p-inv" data-search="${e([i.sku, i.marca, i.modelo, i.clasificacion].join(' ').toLowerCase())}">
      <div class="p-inv-photo"><button type="button" class="p-inv-photo-btn" data-photos="${e(i.id)}" aria-label="Fotos de ${e(i.modelo)} (${photos} de 5)">${photos ? `<img src="${e(photoSrc(i.imagenes[0]))}" alt="${e(i.modelo)}" loading="lazy">` : '<span>+ Foto</span>'}</button>
        <span class="p-badge p-badge-grade">GRADO ${e(i.clasificacion || '—')}</span>${flag ? `<span class="p-badge p-badge-flag">${e(flag)}</span>` : ''}</div>
      <div class="p-inv-body"><span class="p-sku">${e(i.sku)}</span><h3>${e(name)}</h3><p class="p-spec">${e(specs || 'Sin especificaciones')}</p>
        <div class="p-inv-price"><strong>${C.money(i.precio_publicacion || 0)}</strong><span class="is-${tone}">${days == null ? 'Sin fecha' : `${days} ${days === 1 ? 'día' : 'días'}`}</span></div>
        <div class="p-age" aria-hidden="true"><i class="is-${tone}" style="width:${days == null ? 0 : Math.min(100, Math.round(days / 31 * 100))}%"></i></div>
        <div class="p-inv-actions"><button type="button" class="p-btn p-btn-primary" data-quick-sale="${e(i.id)}" ${busy ? 'disabled' : ''}>Vender</button><button type="button" class="p-btn p-btn-secondary" data-edit="${e(i.id)}">Editar</button></div>
        <div class="p-inv-more"><button type="button" data-copy="${e(i.id)}">Reutilizar</button><button type="button" data-inventory-visibility="${e(i.id)}" ${busy ? 'disabled' : ''}>${isInventoryPublished(i) ? 'Ocultar' : 'Mostrar'}</button></div></div></article>`;
  }).join('');
  return `<section class="p-page-head"><div><p class="p-leadin dark">Lo que tienes a la venta.</p><h1>${list.length} ${list.length === 1 ? 'EQUIPO' : 'EQUIPOS'} · ${C.money(total)}.</h1></div><div class="p-pills" role="group" aria-label="Filtrar inventario">${pills}</div></section>
    ${cards ? `<div class="p-inv-grid">${cards}</div>` : '<p class="p-empty">No hay equipos con este filtro.</p>'}<p class="p-empty p-search-empty" id="admin-search-empty" hidden role="status"></p>
    <p class="p-fine">SKU automático. No publiques IMEI, serie, costo, proveedor, comprador ni margen.</p>`;
}

/* ---------- 04 · Ficha ---------- */
export interface FichaParts { details: string; review: string; schedule: string; busy: boolean; notFound?: boolean }
export function renderFicha(db: LocalDatabase, op: Operation | undefined, parts: FichaParts, now = Date.now()) {
  if (!op) return `<section class="p-page-head"><div><h1>NO ENCONTRAMOS ESTA OPERACIÓN.</h1></div></section><p class="p-empty"><a href="#admin/operaciones">Volver a Operaciones</a></p>`;
  const q = op.quote, c = op.appointment, item = op.item;
  const kindName = op.kind === 'TRADE-IN' ? 'Trade-In' : op.kind === 'VENDE' ? 'Venta a STACK' : op.kind === 'COMPRA' ? 'Compra' : 'Visita';
  const labels = ['SOLICITUD', 'VISITA', 'REVISIÓN', 'OFERTA FINAL', 'CIERRE'];
  const steps = labels.map((label, i) => {
    const state = i < op.stage || op.stage === 4 ? 'done' : i === op.stage ? 'current' : 'todo';
    return `<li class="is-${state}" ${state === 'current' ? 'aria-current="step"' : ''}><span>${state === 'done' ? '✓' : `0${i + 1}`}</span><b>${label}</b></li>`;
  }).join('');
  const wa = waLink(op.phone, `Hola ${op.client}, somos STACK. Te contactamos por tu operación. Folio ${op.folio}.`);
  const confirm = op.appointmentId ? { label: 'Confirmar visita', attr: `data-op-confirm="${e(op.appointmentId)}"` } : null;
  const attend = op.appointmentId ? { label: 'Registrar asistencia', attr: `data-op-attend="${e(op.appointmentId)}"` } : null;
  let headline = '', body = '';
  const reschedule = op.appointmentId ? `<button type="button" class="p-btn p-btn-secondary" data-edit-appointment="${e(op.appointmentId)}">Reprogramar</button>` : '';
  const schedule = q && !op.appointmentId ? `<button type="button" class="p-btn p-btn-primary" data-schedule-quote="${e(q.id)}">Agendar cita</button>` : '';
  if (op.stage === 0) {
    headline = op.appointmentStatus === 'Pendiente de confirmación' ? 'Confirma la visita con el cliente.' : 'Revisa la solicitud y agenda la visita.';
    body = `<p class="p-task-meta">${op.appointmentStatus === 'Pendiente de confirmación' ? 'El cliente pidió una cita. Contáctalo y confirma día y hora.' : 'Cuando la recepción esté aceptada podrás agendar la cita con el cliente.'}</p>
      <div class="p-actions">${confirm ? actionButton(confirm, 'p-btn p-btn-primary', parts.busy) : schedule}${reschedule}${wa ? `<a class="p-btn p-btn-ghost" href="${e(wa)}" target="_blank" rel="noopener noreferrer">${WA_ICON}WhatsApp</a>` : ''}</div>`;
  } else if (op.stage === 1) {
    headline = op.late ? 'La visita ya pasó. ¿El cliente asistió?' : 'Cita confirmada. Registra la asistencia al terminar.';
    body = `<div class="p-actions">${attend ? actionButton(attend, 'p-btn p-btn-primary', parts.busy) : ''}${reschedule}${wa ? `<a class="p-btn p-btn-ghost" href="${e(wa)}" target="_blank" rel="noopener noreferrer">${WA_ICON}WhatsApp</a>` : ''}</div>`;
  } else if (op.stage === 2) {
    headline = 'Revisa el equipo y captura la oferta final.';
    body = `<p class="p-task-meta">Valida la condición abajo; el sistema calcula la oferta final con los precios de referencia.</p><a class="p-btn p-btn-primary" href="#p-review">Ir a la revisión</a>`;
  } else if (op.stage === 3) {
    headline = 'Esperando que el cliente acepte.';
    body = `<p class="p-task-meta">Oferta final de <b>${e(op.amount)}</b>. Cuando el cliente acepte, marca el resultado como “Compra concretada”.</p>${q ? `<button type="button" class="p-btn p-btn-primary" data-finish-quote="${e(q.id)}" ${parts.busy ? 'disabled' : ''}>Registrar cierre</button>` : ''}`;
  } else {
    headline = `Operación ${e(op.closedLabel.toLowerCase())}.`;
    body = `<p class="p-task-meta">${q?.motivo_cierre ? `Motivo: ${e(q.motivo_cierre)}` : 'Esta operación ya no requiere acciones.'}</p>${wa ? `<div class="p-actions"><a class="p-btn p-btn-ghost" href="${e(wa)}" target="_blank" rel="noopener noreferrer">${WA_ICON}Volver a contactar</a></div>` : ''}`;
  }
  const customerCard = `<article class="p-equip"><div class="p-equip-photo"><span>${op.kind === 'COMPRA' ? 'CLIENTE · COMPRA' : 'EQUIPO DEL CLIENTE'}</span></div><div class="p-equip-body"><span class="p-sku">${op.kind === 'COMPRA' ? 'LLEVA EL CLIENTE' : 'ENTREGA EL CLIENTE'}</span><h3>${e(q?.equipo_modelo || (op.kind === 'COMPRA' ? op.client : 'Por confirmar'))}</h3><p class="p-spec">${q ? `Memoria: <b>${e(q.especificaciones_declaradas?.capacidad || '—')}</b> | Grado declarado: <b>${e(q.clasificacion_declarada || '—')}</b>${q.clasificacion_validada ? ` | Validado: <b>${e(q.clasificacion_validada)}</b>` : ''}` : 'Sin cotización asociada.'}</p></div></article>`;
  const stackCard = item ? `<article class="p-equip"><div class="p-equip-photo">${(item.imagenes || []).length ? `<img src="${e(photoSrc(item.imagenes[0]))}" alt="${e(item.modelo)}">` : '<span>SIN FOTO</span>'}</div><div class="p-equip-body"><span class="p-sku">ENTREGA STACK · ${e(item.sku)}</span><h3>${e(item.modelo)}</h3><p class="p-spec">Memoria: <b>${e(item.especificaciones?.capacidad || '—')}</b> | Grado: <b>${e(item.clasificacion || '—')}</b> | Precio: <b>${C.money(item.precio_publicacion || 0)}</b></p></div></article>` : '';
  const history: [number, string][] = [];
  if (q?.created_at) history.push([Date.parse(q.created_at), 'Solicitud desde el sitio.']);
  if (c?.created_at) history.push([Date.parse(c.created_at), `Cita solicitada para ${whenLabel(Date.parse(c.fecha_hora), Date.parse(c.created_at))}.`]);
  if (q?.trade_in_aprobado_en) history.push([Date.parse(q.trade_in_aprobado_en), 'Revisión autorizada y equipo apartado.']);
  if (c && ['Asistió', 'Completada'].includes(c.estado_cita)) history.push([Date.parse(c.updated_at || c.fecha_hora), 'Asistió. Revisión iniciada.']);
  if (q?.monto_oferta_final != null) history.push([Date.parse(q.updated_at || q.created_at || ''), `Oferta final: ${C.money(q.monto_oferta_final)}.`]);
  const closedAt = q?.seguimiento_cerrado_en || c?.seguimiento_cerrado_en;
  if (closedAt) history.push([Date.parse(closedAt), `Operación cerrada${q?.motivo_cierre || c?.motivo_cierre ? `: ${q?.motivo_cierre || c?.motivo_cierre}` : ''}.`]);
  const historyRows = history.filter(([t]) => Number.isFinite(t)).sort((a, b) => b[0] - a[0]).map(([t, text]) => `<li><b>${e(whenLabel(t, now))}</b> · ${e(text)}</li>`).join('');
  const closeBtn = op.stage < 4 ? (q ? `<button type="button" class="p-link-danger" data-close-quote="${e(q.id)}" ${parts.busy ? 'disabled' : ''}>Cerrar sin concretar</button>` : c ? `<button type="button" class="p-link-danger" data-close-operation="${e(c.id)}" ${parts.busy ? 'disabled' : ''}>Cerrar sin concretar</button>` : '') : '';
  return `<header class="p-ficha-head"><a href="#admin/operaciones"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6"></path></svg>OPERACIONES</a><span>/</span><span>${e(op.folio)} · ${op.kind}</span></header>
    <section class="p-band p-band-ficha"><p class="p-leadin">${e(kindName)} de</p><h1>${e(op.client.toUpperCase())}.</h1><ol class="p-stepper" aria-label="Avance de la operación">${steps}</ol></section>
    <div class="p-columns"><div class="p-main-col">
      <section class="p-next" aria-labelledby="p-next-title">${eyebrow('SIGUIENTE PASO', 'accent')}<h2 id="p-next-title">${headline}</h2>${body}</section>
      ${parts.schedule}
      <div class="p-equip-grid">${customerCard}${stackCard}</div>
      ${op.stage < 4 && q ? `<section id="p-review" class="p-review"><h3>Revisión y oferta final</h3>${parts.review}</section>` : ''}
      ${parts.details ? `<section class="p-details"><h3>Detalles de la operación</h3>${parts.details}</section>` : ''}</div>
    <aside class="p-side-col"><section class="p-side-card">${eyebrow('VISITA')}${c ? `<p class="p-side-big">${e(whenLabel(Date.parse(c.fecha_hora), now))}</p><p class="p-side-sub">${e(c.lugar || 'Lugar por definir')} · ${e(c.estado_cita === 'Agendada' ? 'Confirmada' : c.estado_cita)}</p>${op.stage < 4 ? `<button type="button" class="p-link" data-edit-appointment="${e(c.id)}">Reprogramar</button>` : ''}` : '<p class="p-side-sub">Sin cita registrada.</p>'}</section>
      <section class="p-side-card">${eyebrow('CLIENTE')}<p class="p-side-name">${e(op.client)}</p><p class="p-side-sub">${e(op.phone || 'Sin teléfono')}</p></section>
      <section class="p-side-card">${eyebrow('HISTORIAL')}${historyRows ? `<ol class="p-history">${historyRows}</ol>` : '<p class="p-side-sub">Todavía no hay movimientos.</p>'}</section>${closeBtn}</aside></div>`;
}
