// Panel · Promociones del inicio: el administrador sube el arte, enlaza un equipo y decide cuánto dura.
import C from '../lib/core.ts';
import { describeSchedule, promotionStatus, scheduleFromHours, scheduleMode, PROMOTION_MAX_HOURS, type Promotion, type PromotionSchedule, type PromotionStatus } from '../lib/promotions.ts';
import { isInventoryPublished } from '../lib/inventory-visibility.ts';
import type { DataRecord } from '../types/runtime.ts';
import { errorMessage } from '../types/runtime.ts';

interface PromotionsService {
  adminPromotions(): Promise<{ visible: boolean; items: Promotion[] }>;
  savePromotion(input: DataRecord): Promise<Promotion>;
  deletePromotion(id: string): Promise<unknown>;
  reorderPromotions(ids: string[]): Promise<unknown>;
  setPromotionsVisible(visible: boolean): Promise<unknown>;
  upload(file: File): Promise<DataRecord>;
}
interface Draft {
  id?: string; titulo: string; imagen_escritorio: string; imagen_movil: string; inventario_id: string;
  activa: boolean; orden: number; mode: PromotionSchedule; desde: string; hasta: string; horas: number;
}
type Slot = 'imagen_escritorio' | 'imagen_movil';

const e = C.escape;
const STATUS: Record<PromotionStatus, string> = { activa: 'Activa', programada: 'Programada', vencida: 'Vencida', pausada: 'Pausada' };
const HOUR_CHIPS = [6, 12, 24, 48, 72];
const SLOT_RATIO: Record<Slot, [number, number, string]> = { imagen_escritorio: [5, 2, '1500 × 600 px'], imagen_movil: [4, 5, '1080 × 1350 px'] };
const svg = (d: string) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const ICON = {
  up: svg('m6 15 6-6 6 6'), down: svg('m6 9 6 6 6-6'), upload: svg('M12 16V4m-5 5 5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3'),
  link: svg('M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1'),
  back: svg('m15 6-6 6 6 6'), search: svg('m20 20-4-4m2-5a7 7 0 1 1-14 0 7 7 0 0 1 14 0'), x: svg('M6 6l12 12M18 6 6 18'),
};
/** ISO → valor de <input type="datetime-local"> en la hora del navegador. */
const toLocalInput = (iso: string | null) => { if (!iso) return ''; const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
const fromLocalInput = (value: string) => value ? new Date(value).toISOString() : null;
const when = (ms: number) => new Intl.DateTimeFormat('es-MX', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(ms));

export function createPromotionsAdmin(deps: {
  service: PromotionsService;
  inventory: () => DataRecord[];
  imageURL: (src: string) => string;
  rerender: () => void;
}) {
  const { service } = deps;
  let visible = true, items: Promotion[] = [], loaded = false, busy = false, draft: Draft | null = null;
  let error = '', notice = '', query = '', uploading: Slot | null = null, warnings: Partial<Record<Slot, string>> = {}, confirmDelete: string | null = null;

  async function load(force = false) {
    if (loaded && !force) return;
    try { const result = await service.adminPromotions(); visible = result.visible; items = result.items; loaded = true; }
    catch (err) { error = errorMessage(err); }
  }
  const linkable = () => deps.inventory().filter(i => !i.eliminado_en && isInventoryPublished(i) && ['Stock', 'Apartado'].includes(i.estado));
  const findItem = (id: string | null | undefined) => id ? deps.inventory().find(i => i.id === id) : undefined;
  const thumb = (item?: DataRecord) => item?.imagenes?.[0] ? `<img src="${e(deps.imageURL(item.imagenes[0]))}" alt="" loading="lazy">` : '<span class="promo-thumb-empty" aria-hidden="true"></span>';
  const status = (msg: string, kind: 'error' | 'notice') => msg ? `<p class="${kind === 'error' ? 'form-error' : 'admin-status'}" role="${kind === 'error' ? 'alert' : 'status'}">${e(msg)}</p>` : '';

  function view(): string {
    return `<section class="promo-admin" data-promos-admin>${draft ? editor(draft) : list()}</section>`;
  }

  function list(): string {
    const now = Date.now(), live = items.filter(p => promotionStatus(p, now) === 'activa').length;
    const switchText = !visible ? 'Oculta para los clientes' : live ? `Visible · ${live} ${live === 1 ? 'promoción activa' : 'promociones activas'}` : 'Visible · sin promociones activas, no se muestra';
    const cards = items.map((p, index) => {
      const st = promotionStatus(p, now), item = findItem(p.inventario_id);
      const linkText = p.inventario_id ? (item ? `${e(item.modelo)} · ${C.money(item.precio_publicacion)}` : 'Equipo ya no disponible') : 'Sin equipo enlazado';
      const removing = confirmDelete === p.id;
      return `<li class="promo-admin-card is-${st}">
        <div class="promo-admin-media"><img src="${e(deps.imageURL(p.imagen_escritorio))}" alt="" loading="lazy"><span class="promo-badge is-${st}">${STATUS[st]}</span></div>
        <div class="promo-admin-body"><h2>${e(p.titulo)}</h2><p>${e(describeSchedule(p, now))}</p><p class="promo-admin-link">${ICON.link}<span>${linkText}</span></p></div>
        <div class="promo-admin-actions">${removing
          ? `<p class="promo-admin-confirm">¿Eliminar esta promoción? No se puede deshacer.</p><button type="button" class="p-btn p-btn-secondary" data-promo-cancel-delete>Cancelar</button><button type="button" class="p-btn promo-btn-danger" data-promo-delete="${e(p.id)}" ${busy ? 'disabled' : ''}>Sí, eliminar</button>`
          : `<div class="promo-order" role="group" aria-label="Orden"><button type="button" class="promo-icon-btn" data-promo-move="${index}" data-dir="-1" aria-label="Subir ${e(p.titulo)}" ${index === 0 || busy ? 'disabled' : ''}>${ICON.up}</button><button type="button" class="promo-icon-btn" data-promo-move="${index}" data-dir="1" aria-label="Bajar ${e(p.titulo)}" ${index === items.length - 1 || busy ? 'disabled' : ''}>${ICON.down}</button></div>
             <button type="button" class="p-btn p-btn-secondary" data-promo-toggle="${e(p.id)}" ${busy ? 'disabled' : ''}>${p.activa ? 'Pausar' : 'Activar'}</button>
             <button type="button" class="p-btn p-btn-secondary" data-promo-edit="${e(p.id)}">Editar</button>
             <button type="button" class="promo-text-danger" data-promo-ask-delete="${e(p.id)}">Eliminar</button>`}</div>
      </li>`;
    }).join('');
    return `<header class="p-page-head promo-admin-head"><div><p class="p-eyebrow">INICIO DEL SITIO</p><h1>Promociones</h1><p class="promo-admin-intro">Banners que pasan en una tira arriba del video principal. Tú decides cuáles se ven y por cuánto tiempo.</p></div>
      <button type="button" class="p-btn p-btn-primary" data-promo-new>+ Nueva promoción</button></header>
      <div class="promo-admin-wrap">${status(error, 'error')}${status(notice, 'notice')}
      <button type="button" class="promo-switch" role="switch" aria-checked="${visible}" data-promos-visible ${busy ? 'disabled' : ''}><span class="promo-switch-track" aria-hidden="true"><span></span></span><span class="promo-switch-text"><strong>Mostrar promociones en el inicio</strong><small>${switchText}</small></span></button>
      ${items.length ? `<ol class="promo-admin-list">${cards}</ol>` : `<div class="promo-admin-empty"><h2>Todavía no hay promociones.</h2><p>Sube el arte de tu primera promoción: un Hot Sale, un equipo destacado o una temporada.</p><button type="button" class="p-btn p-btn-primary" data-promo-new>Crear la primera</button></div>`}
      </div>`;
  }

  function uploadBox(slot: Slot, d: Draft) {
    const [w, h, size] = SLOT_RATIO[slot], value = d[slot], desktop = slot === 'imagen_escritorio';
    const label = desktop ? 'Banner' : 'Para celular', need = desktop ? '<span class="promo-req">Obligatoria</span>' : '<span class="promo-opt">Opcional</span>';
    const body = uploading === slot ? '<span class="promo-drop-state" role="status">Subiendo imagen…</span>'
      : value ? `<img src="${e(deps.imageURL(value))}" alt="Vista previa ${label.toLowerCase()}"><span class="promo-drop-actions"><span class="promo-drop-change">Cambiar</span>${desktop ? '' : `<button type="button" class="promo-drop-remove" data-promo-remove-image="${slot}" aria-label="Quitar imagen para celular">${ICON.x}</button>`}</span>`
      : `<span class="promo-drop-empty">${ICON.upload}<strong>Arrastra la imagen o tócala para elegirla</strong><small>JPG, PNG o WebP · ${size}</small></span>`;
    return `<div class="promo-upload is-${desktop ? 'desktop' : 'mobile'}"><p class="promo-upload-label"><span>${label}</span>${need}</p>
      <label class="promo-drop${value ? ' has-image' : ''}" style="aspect-ratio:${w}/${h}"><input type="file" accept="image/jpeg,image/png,image/webp" data-promo-file="${slot}" aria-label="${value ? 'Cambiar' : 'Elegir'} imagen ${label.toLowerCase()}" ${uploading ? 'disabled' : ''}>${body}</label>
      ${warnings[slot] ? `<p class="promo-warning">${e(warnings[slot])}</p>` : ''}${desktop ? '<p class="promo-help">La misma imagen se usa en computadora y celular. Se ve pequeña y en movimiento: usa pocas palabras y letras grandes.</p>' : ''}</div>`;
  }

  function productResults() {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const rows = linkable().filter(i => words.every(w => [i.modelo, i.marca, i.sku, i.especificaciones?.capacidad].join(' ').toLowerCase().includes(w))).slice(0, 6);
    if (!rows.length) return `<p class="promo-help">${words.length ? 'No encontramos equipos publicados con ese nombre.' : 'No hay equipos publicados para enlazar.'}</p>`;
    return `<ul class="promo-product-results">${rows.map(i => `<li><button type="button" class="promo-product" data-promo-pick="${e(i.id)}">${thumb(i)}<span><strong>${e(i.modelo)}</strong><small>${e([i.sku, i.especificaciones?.capacidad, i.estado === 'Apartado' ? 'Apartado' : ''].filter(Boolean).join(' · '))}</small></span><b>${C.money(i.precio_publicacion)}</b></button></li>`).join('')}</ul>`;
  }

  function schedulePreview(d: Draft) {
    if (d.mode === 'horas') return Number.isInteger(d.horas) && d.horas >= 1 && d.horas <= PROMOTION_MAX_HOURS ? `Se publica al guardar y se oculta sola el <strong>${e(when(Date.now() + d.horas * 3600000))}</strong>` : `Indica entre 1 y ${PROMOTION_MAX_HOURS} horas.`;
    if (d.mode === 'fechas') {
      const from = d.desde ? Date.parse(d.desde) : Date.now(), to = d.hasta ? Date.parse(d.hasta) : NaN;
      if (!d.hasta) return d.desde ? `Aparece el <strong>${e(when(from))}</strong> y se queda hasta que la pauses.` : 'Elige al menos la fecha de fin.';
      if (to <= from) return 'La fecha de fin debe ser posterior al inicio.';
      return `${d.desde ? `Aparece el <strong>${e(when(from))}</strong>` : 'Aparece al guardar'} y se oculta sola el <strong>${e(when(to))}</strong>`;
    }
    return 'Se queda visible hasta que la pauses o la elimines.';
  }

  function editor(d: Draft): string {
    const item = findItem(d.inventario_id), ready = !!d.imagen_escritorio;
    const modes: [PromotionSchedule, string][] = [['sin-limite', 'Sin límite'], ['fechas', 'De tal día a tal día'], ['horas', 'Por horas']];
    return `<form class="promo-editor" data-promo-form novalidate>
      <header class="p-page-head promo-admin-head"><div><button type="button" class="promo-back" data-promo-cancel>${ICON.back}Promociones</button><h1>${d.id ? 'Editar promoción' : 'Nueva promoción'}</h1></div></header>
      <div class="promo-admin-wrap">${status(error, 'error')}
      <section class="promo-step" aria-labelledby="promo-step-1"><h2 id="promo-step-1"><b>1</b>Imagen de la promoción</h2><p class="promo-step-intro">Sube el arte terminado, con el texto y los precios ya incluidos en la imagen.</p>
        <div class="promo-uploads">${uploadBox('imagen_escritorio', d)}</div>
        <label class="promo-field"><span>Nombre de la promoción</span><input name="titulo" maxlength="120" required value="${e(d.titulo)}" placeholder="Ej. Hot Sale iPhone 15" autocomplete="off"><small>Lo ves tú en esta lista y lo leen los lectores de pantalla.</small></label>
      </section>
      ${ready ? `<section class="promo-step" aria-labelledby="promo-step-2"><h2 id="promo-step-2"><b>2</b>¿Enlazar a un equipo?<span class="promo-opt">Opcional</span></h2><p class="promo-step-intro">Al tocar el banner, el cliente va directo a la ficha del equipo.</p>
        ${item ? `<div class="promo-linked">${thumb(item)}<span><strong>${e(item.modelo)}</strong><small>${e(item.sku)} · ${C.money(item.precio_publicacion)}</small></span><button type="button" class="p-btn p-btn-ghost" data-promo-unlink>Quitar enlace</button></div>`
          : `<label class="promo-search">${ICON.search}<input type="search" data-promo-query value="${e(query)}" placeholder="Busca por modelo o SKU" aria-label="Buscar equipo para enlazar" autocomplete="off"></label><div data-promo-results>${productResults()}</div>`}
      </section>
      <section class="promo-step" aria-labelledby="promo-step-3"><h2 id="promo-step-3"><b>3</b>¿Cuánto tiempo estará visible?<span class="promo-opt">Opcional</span></h2>
        <div class="promo-segment" role="radiogroup" aria-label="Vigencia">${modes.map(([value, label]) => `<label><input type="radio" name="mode" value="${value}" ${d.mode === value ? 'checked' : ''}><span>${label}</span></label>`).join('')}</div>
        ${d.mode === 'fechas' ? `<div class="promo-dates"><label class="promo-field"><span>Desde <em>(vacío: al guardar)</em></span><input type="datetime-local" name="desde" value="${e(d.desde)}"></label><label class="promo-field"><span>Hasta</span><input type="datetime-local" name="hasta" value="${e(d.hasta)}"></label></div>` : ''}
        ${d.mode === 'horas' ? `<div class="promo-hours"><label class="promo-field"><span>Horas</span><input type="number" name="horas" min="1" max="${PROMOTION_MAX_HOURS}" step="1" inputmode="numeric" value="${e(d.horas)}"></label><div class="promo-chips" role="group" aria-label="Duraciones rápidas">${HOUR_CHIPS.map(h => `<button type="button" data-promo-hours="${h}" aria-pressed="${d.horas === h}">${h} h</button>`).join('')}</div></div>` : ''}
        <p class="promo-preview" data-promo-preview>${schedulePreview(d)}</p>
      </section>` : '<p class="promo-next-hint">Sube la imagen del banner para continuar con el equipo y la vigencia.</p>'}
      <div class="promo-editor-foot"><label class="promo-publish"><input type="checkbox" name="activa" ${d.activa ? 'checked' : ''}><span>Publicar en cuanto la guarde</span></label><div><button type="button" class="p-btn p-btn-secondary" data-promo-cancel>Cancelar</button><button class="p-btn p-btn-primary" ${busy || uploading ? 'disabled' : ''}>${busy ? 'Guardando…' : 'Guardar promoción'}</button></div></div>
      </div></form>`;
  }

  function startDraft(p?: Promotion) {
    error = ''; notice = ''; query = ''; warnings = {}; confirmDelete = null;
    draft = p ? { id: p.id, titulo: p.titulo, imagen_escritorio: p.imagen_escritorio, imagen_movil: p.imagen_movil || '', inventario_id: p.inventario_id || '', activa: p.activa, orden: p.orden, mode: scheduleMode(p), desde: toLocalInput(p.inicia_en), hasta: toLocalInput(p.termina_en), horas: 24 }
      : { titulo: '', imagen_escritorio: '', imagen_movil: '', inventario_id: '', activa: true, orden: items.length ? Math.max(...items.map(i => i.orden)) + 1 : 0, mode: 'sin-limite', desde: '', hasta: '', horas: 24 };
    deps.rerender();
    requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-promos-admin] h1')?.focus?.());
  }

  async function run(task: () => Promise<void>, success = '') {
    busy = true; error = ''; notice = ''; deps.rerender();
    try { await task(); notice = success; } catch (err) { error = errorMessage(err); }
    finally { busy = false; deps.rerender(); }
  }

  async function upload(slot: Slot, file: File) {
    if (!draft) return;
    uploading = slot; error = ''; delete warnings[slot]; deps.rerender();
    try {
      const { url } = await service.upload(file);
      if (typeof url !== 'string') throw new Error('No pudimos subir la imagen.');
      draft[slot] = url;
      const [w, h] = SLOT_RATIO[slot], size = await imageSize(url).catch(() => null);
      if (size && Math.abs(size.width / size.height - w / h) > 0.12) warnings[slot] = `La imagen mide ${size.width} × ${size.height} px. Se recortará para llenar el espacio ${w}:${h}; revisa que el texto no quede en las orillas.`;
      if (!draft.titulo.trim()) draft.titulo = file.name.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ').trim().slice(0, 120);
    } catch (err) { error = errorMessage(err); }
    finally { uploading = null; deps.rerender(); }
  }
  const imageSize = (src: string) => new Promise<{ width: number; height: number }>((resolve, reject) => { const img = new Image(); img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight }); img.onerror = reject; img.src = deps.imageURL(src); });

  function payload(d: Draft): DataRecord {
    let inicia_en: string | null = null, termina_en: string | null = null;
    if (d.mode === 'horas') ({ inicia_en, termina_en } = scheduleFromHours(Number(d.horas)));
    if (d.mode === 'fechas') { inicia_en = fromLocalInput(d.desde); termina_en = fromLocalInput(d.hasta); if (!inicia_en && !termina_en) throw new Error('Elige las fechas o cambia la vigencia a "Sin límite".'); }
    return { ...(d.id ? { id: d.id } : {}), titulo: d.titulo, imagen_escritorio: d.imagen_escritorio, imagen_movil: d.imagen_movil || null, inventario_id: d.inventario_id || null, activa: d.activa, orden: d.orden, inicia_en, termina_en };
  }
  function refreshPreview() { const node = document.querySelector('[data-promo-preview]'); if (node && draft) node.innerHTML = schedulePreview(draft); }

  function attach(root: HTMLElement, signal: AbortSignal) {
    const inside = (event: Event) => (event.target as Element).closest?.('[data-promos-admin]');
    root.addEventListener('click', async event => {
      if (!inside(event)) return;
      const t = (event.target as Element).closest<HTMLElement>('button');
      if (!t) return;
      if (t.hasAttribute('data-promo-new')) { startDraft(); return; }
      if (t.dataset.promoEdit) { startDraft(items.find(p => p.id === t.dataset.promoEdit)); return; }
      if (t.hasAttribute('data-promo-cancel')) { draft = null; error = ''; deps.rerender(); return; }
      if (t.hasAttribute('data-promos-visible')) { const next = !visible; await run(async () => { await service.setPromotionsVisible(next); visible = next; }, next ? 'La sección de promociones se muestra en el inicio.' : 'La sección de promociones quedó oculta.'); return; }
      if (t.dataset.promoToggle) { const p = items.find(x => x.id === t.dataset.promoToggle); if (!p) return; await run(async () => { const saved = await service.savePromotion({ ...p, activa: !p.activa }); Object.assign(p, saved); }, p.activa ? 'Promoción pausada.' : 'Promoción activada.'); return; }
      if (t.dataset.promoMove) { const from = Number(t.dataset.promoMove), to = from + Number(t.dataset.dir); if (to < 0 || to >= items.length) return; const next = [...items]; [next[from], next[to]] = [next[to], next[from]]; await run(async () => { await service.reorderPromotions(next.map(p => p.id)); next.forEach((p, i) => p.orden = i); items = next; }); root.querySelector<HTMLElement>(`[data-promo-move="${to}"][data-dir="${t.dataset.dir}"]:not(:disabled)`)?.focus(); return; }
      if (t.dataset.promoAskDelete) { confirmDelete = t.dataset.promoAskDelete; deps.rerender(); return; }
      if (t.hasAttribute('data-promo-cancel-delete')) { confirmDelete = null; deps.rerender(); return; }
      if (t.dataset.promoDelete) { const id = t.dataset.promoDelete; await run(async () => { await service.deletePromotion(id); items = items.filter(p => p.id !== id); confirmDelete = null; }, 'Promoción eliminada.'); return; }
      if (!draft) return;
      if (t.dataset.promoRemoveImage) { event.preventDefault(); draft.imagen_movil = ''; delete warnings.imagen_movil; deps.rerender(); return; }
      if (t.dataset.promoPick) { draft.inventario_id = t.dataset.promoPick; query = ''; deps.rerender(); return; }
      if (t.hasAttribute('data-promo-unlink')) { draft.inventario_id = ''; deps.rerender(); requestAnimationFrame(() => root.querySelector<HTMLInputElement>('[data-promo-query]')?.focus()); return; }
      if (t.dataset.promoHours) { draft.horas = Number(t.dataset.promoHours); const input = root.querySelector<HTMLInputElement>('[name=horas]'); if (input) input.value = String(draft.horas); root.querySelectorAll('[data-promo-hours]').forEach(b => b.setAttribute('aria-pressed', String(b === t))); refreshPreview(); }
    }, { signal });
    root.addEventListener('input', event => {
      if (!inside(event) || !draft) return;
      const t = event.target as HTMLInputElement;
      if (t.hasAttribute('data-promo-query')) { query = t.value; const host = root.querySelector('[data-promo-results]'); if (host) host.innerHTML = productResults(); return; }
      if (t.name === 'titulo') draft.titulo = t.value;
      if (t.name === 'desde' || t.name === 'hasta') { draft[t.name] = t.value; refreshPreview(); }
      if (t.name === 'horas') { draft.horas = Number(t.value); root.querySelectorAll<HTMLElement>('[data-promo-hours]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.promoHours) === draft!.horas))); refreshPreview(); }
    }, { signal });
    root.addEventListener('change', event => {
      if (!inside(event) || !draft) return;
      const t = event.target as HTMLInputElement;
      if (t.dataset.promoFile) { const file = t.files?.[0]; if (file) void upload(t.dataset.promoFile as Slot, file); return; }
      if (t.name === 'mode') { draft.mode = t.value as PromotionSchedule; deps.rerender(); requestAnimationFrame(() => root.querySelector<HTMLInputElement>('[data-promos-admin] [name=mode]:checked')?.focus()); return; }
      if (t.name === 'activa') draft.activa = t.checked;
    }, { signal });
    root.addEventListener('submit', async event => {
      const form = (event.target as HTMLElement).closest('[data-promo-form]');
      if (!form || !draft) return;
      // El panel tiene un manejador general de formularios; esta pantalla guarda por su cuenta.
      event.preventDefault(); event.stopImmediatePropagation();
      const d = draft;
      if (!d.imagen_escritorio) { error = 'Sube la imagen del banner.'; deps.rerender(); return; }
      if (!d.titulo.trim()) { error = 'Escribe un nombre para la promoción.'; deps.rerender(); root.querySelector<HTMLInputElement>('[name=titulo]')?.focus(); return; }
      let body: DataRecord;
      try { body = payload(d); } catch (err) { error = errorMessage(err); deps.rerender(); return; }
      await run(async () => {
        const saved = await service.savePromotion(body);
        const old = items.findIndex(p => p.id === saved.id);
        if (old >= 0) items[old] = saved; else items = [...items, saved];
        draft = null;
      }, d.id ? 'Promoción actualizada.' : d.activa ? 'Promoción publicada.' : 'Promoción guardada en pausa.');
      requestAnimationFrame(() => root.querySelector<HTMLElement>('[data-promos-admin] .admin-status')?.focus?.());
    }, { signal });
  }

  return { load, view, attach, isEditing: () => !!draft };
}
