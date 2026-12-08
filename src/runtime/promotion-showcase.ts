// Tira de promociones sobre el hero: pasa sola, despacio y sin fin. El arte llega terminado desde el panel.
import C from '../lib/core.ts';
import type { Promotion } from '../lib/promotions.ts';

const SPEED_PX_PER_SECOND = 28;
const e = C.escape;
const svg = (d: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const PAUSE = svg('M9 6v12M15 6v12'), PLAY = svg('M8 5.5v13l10.5-6.5z');

export interface PromotionLink { href: string; id: string }

/** HTML de la tira; vacío si no hay promociones que mostrar. */
export function promotionShowcase(promos: Promotion[], linkFor: (inventoryId: string | null) => PromotionLink | null, imageURL: (src: string) => string = src => src): string {
  if (!promos.length) return '';
  const cards = promos.map(p => {
    const link = linkFor(p.inventario_id), img = `<img src="${e(imageURL(p.imagen_escritorio))}" alt="${e(p.titulo)}" decoding="async" draggable="false">`;
    return `<li class="promo-item">${link
      ? `<a class="promo-card" href="${e(link.href)}" data-item-link="${e(link.id)}">${img}<span class="promo-card-cta">Ver equipo${svg('M5 12h14m-6-6 6 6-6 6')}</span></a>`
      : `<div class="promo-card promo-card-zoom">${img}</div>`}</li>`;
  }).join('');
  return `<section class="promo-ticker" aria-label="Promociones de STACK" data-promo-ticker><div class="promo-ticker-viewport"><ul class="promo-ticker-track" role="list" data-promo-track><li class="promo-ticker-set"><ul role="list">${cards}</ul></li></ul></div><button type="button" class="promo-ticker-toggle" data-promo-toggle aria-pressed="false" aria-label="Pausar promociones">${PAUSE}</button></section>`;
}

/** Duplica la tira lo necesario para que nunca se vea vacía y ajusta la duración a una velocidad constante. */
export function initializePromotionShowcase(host: HTMLElement | null, signal: AbortSignal): () => void {
  if (!host) return () => {};
  const section: HTMLElement = host;
  const track = section.querySelector<HTMLElement>('[data-promo-track]')!;
  const original = track.querySelector<HTMLElement>('.promo-ticker-set')!;
  const toggle = section.querySelector<HTMLButtonElement>('[data-promo-toggle]')!;
  const local = new AbortController(), options = { signal: local.signal };
  if (signal.aborted) local.abort(); else signal.addEventListener('abort', () => local.abort(), { once: true, signal: local.signal });
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let paused = false;

  function layout() {
    track.querySelectorAll('.promo-ticker-set.is-copy').forEach(copy => copy.remove());
    section.classList.remove('is-static', 'is-fitted');
    section.style.removeProperty('--promo-shift');
    const width = original.getBoundingClientRect().width;
    // Si todas las promociones caben a la vista (1 a 4 en computadora, 1 en celular), no hay nada que desplazar:
    // se quedan quietas y centradas en lugar de repetirse.
    if (width && width <= section.clientWidth * 0.94) { section.classList.add('is-fitted'); return; }
    if (reduced.matches) { section.classList.add('is-static'); return; }
    if (!width) return;
    // Las copias son decorativas: el lector de pantalla y el teclado solo recorren el original.
    const copies = Math.max(1, Math.ceil(section.clientWidth / width));
    for (let i = 0; i < copies; i++) { const copy = original.cloneNode(true) as HTMLElement; copy.classList.add('is-copy'); copy.setAttribute('aria-hidden', 'true'); copy.setAttribute('inert', ''); track.append(copy); }
    section.style.setProperty('--promo-shift', `${width}px`);
    section.style.setProperty('--promo-duration', `${Math.max(12, width / SPEED_PX_PER_SECOND)}s`);
  }
  function paint() {
    section.classList.toggle('is-paused', paused);
    toggle.setAttribute('aria-pressed', String(paused));
    toggle.setAttribute('aria-label', paused ? 'Reanudar promociones' : 'Pausar promociones');
    toggle.innerHTML = paused ? PLAY : PAUSE;
  }
  toggle.addEventListener('click', () => { paused = !paused; paint(); }, options);
  let resizeFrame: number | undefined;
  const relayout = () => { if (resizeFrame !== undefined) cancelAnimationFrame(resizeFrame); resizeFrame = requestAnimationFrame(() => { resizeFrame = undefined; layout(); }); };
  window.addEventListener('resize', relayout, { ...options, passive: true });
  reduced.addEventListener('change', relayout, options);
  // Las imágenes definen el ancho real de la tira: se mide de nuevo cuando terminan de cargar.
  original.querySelectorAll('img').forEach(img => { if (!img.complete) img.addEventListener('load', relayout, { ...options, once: true }); });
  layout(); paint();
  return () => { local.abort(); if (resizeFrame !== undefined) cancelAnimationFrame(resizeFrame); };
}
