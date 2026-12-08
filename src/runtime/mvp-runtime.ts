import { snapshotCache } from '../lib/snapshot-cache.ts';
import { quoteSaleAction,quoteOperationLabel } from '../lib/admin-sale-actions.ts';
import { initializeImageZoom } from './image-zoom';
import { selectAdminInventory, type InventoryOrder } from '../lib/admin-inventory.ts';
import { renderCustomerOpinions } from '../lib/customer-opinions.ts';
import { inventoryAge, inventoryAgeLevel, recommendedProducts, validateRecommendations, defaultRecommendations } from '../lib/inventory-recommendations.ts';
import { catalogCapacity, selectCatalogProducts, similarAvailableProducts, restoreCatalogFilters, productFacts, storefrontFaq, type CatalogFilters } from '../lib/catalog-experience.ts';
import { initializeCustomerFlow } from './customer-flow';
import { submitLocalCustomerRequest, customerRequestView, publicAnalyticsLocation } from '../lib/customer-request.ts';
import { appointmentNextStep, closeLocalQuote, customerWhatsApp, renderAdminAttention, renderReservationDecision } from '../lib/admin-follow-up.ts';
import { bookLocalAppointment } from '../lib/public-booking.ts';
import { reviewQuoteAmount, physicalReview }  from '../lib/quote-review.ts';
import { inventoryDeletionSummary, deleteLocalInventory } from '../lib/inventory-deletion.ts';
import { isInventoryPublished, setLocalInventoryVisibility } from '../lib/inventory-visibility.ts';
import { availableAppointmentSlots, availableSlotsByDay, saveLocalAdminAppointment, deleteLocalAppointment, groupQuotes, quoteDisplayStatus, quoteReadyForAppointment, normalizeQuoteResult, inactiveAppointmentStatuses } from '../lib/admin-scheduling.ts';
import { approveLocalTradeIn, acceptLocalQuote, updateLocalQuoteIntent } from '../lib/trade-in.ts';
import { buildOperations, renderOperations, renderToday, renderInventoryCards, renderFicha, renderPanelHeader, renderTabBar, activeCount, type InventoryFilter } from '../lib/admin-operations.ts';
import { renderActivityDashboard, type ActivityState } from '../lib/activity-dashboard.ts';
import { mexicoDate, shiftDay, renderAppointmentCalendar, type CalendarState } from '../lib/appointment-calendar.ts';
import type { DataRecord, DataTable, LocalDatabase, DisplayProduct, QuoteOptions, RenderOptions } from '../types/runtime';
import { errorMessage, equipmentData } from '../types/runtime';
import { byId, query, all, controlTarget } from './dom';
import StackCore from '../lib/core.ts';
import type { Reference, CSVData } from '../lib/core';
import { imageAttributes, setResponsiveImage } from '../lib/responsive-images';
import * as lucide from 'lucide';
import { prepareMasterCSV, catalogFamilies, advisorMessage, validateCatalogRows,customerEquipmentReference,customerModelName,publicReference,customerEquipmentFamilies,filterPriceCatalog,sourceEquipmentReference } from '../lib/price-catalog.ts';
import { localReference, localCatalogRows, saveLocalCatalog, searchLocalCatalog } from './local-price-store.ts';
import { completeLocalOperation, completeLocalSale, operationAmounts, completionPlan,operationAppointment } from '../lib/operation-completion.ts';
import { comparableModel } from '../lib/reference-matching.ts';
import { searchModels, type ModelGroup } from '../lib/device-selector.ts';
import {manageLocalRequest,requestDisplayStatus} from '../lib/admin-request.ts';
import { sortPromotions, validatePromotion, validatePromotionOrder, visiblePromotions, type Promotion } from '../lib/promotions.ts';
import { createPromotionsAdmin } from './admin-promotions';
import { promotionShowcase, initializePromotionShowcase } from './promotion-showcase';

export async function initializeMVP({ demo = false, signal = new AbortController().signal }: { demo?: boolean; signal?: AbortSignal } = {}) {
  if (signal.aborted) return;
  initializeImageZoom(signal);
  window.StackMVPInitialized = false;
  let initialPresentationPending = true;
  window.lucide = { createIcons: () => lucide.createIcons({ icons: lucide.icons }) };

// ---- Movimiento ----
const motionUI = (() => {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const easeOut = 'cubic-bezier(0.23, 1, 0.32, 1)';
  const animations = new WeakMap<Element, Animation>();
  let proposalTransition: ViewTransition | undefined;

  document.addEventListener('pointerdown', () => {
    document.body.dataset.input = 'pointer';
  }, {...({ passive: true }),signal});
  document.addEventListener('keydown', () => {
    document.body.dataset.input = 'keyboard';
  }, {capture:true,signal});

  function enabled(explicit = false) {
    return !initialPresentationPending && !signal.aborted && !reducedMotion.matches && (explicit || document.body.dataset.input !== 'keyboard');
  }

  function enter(element: Element | null, { delay = 0, distance = 8, duration = 240 } = {}) {
    if (!element || !enabled()) return;
    animations.get(element)?.cancel();
    const animation = element.animate([
      { opacity: 0, transform: `translateY(${distance}px)` },
      { opacity: 1, transform: 'translateY(0)' },
    ], { duration, delay, easing: easeOut, fill: 'backwards' });
    animations.set(element, animation);
  }

  const focalAnimations = new Set<Animation>();
  const playedGraphics = new WeakSet<Element>();
  const sceneAnimations=new WeakMap<Element,Animation[]>();
  const galleryRequests = new WeakMap<HTMLImageElement, object>();

  async function gallery(image: HTMLImageElement, source: string) {
    const request = {};
    galleryRequests.set(image, request);
    const next = new Image();
    setResponsiveImage(next, source);
    try { await next.decode(); } catch { return false; }
    if (signal.aborted || !image.isConnected || galleryRequests.get(image) !== request) return false;
    animations.get(image)?.cancel();
    setResponsiveImage(image, source);
    if (enabled()) {
      const animation = image.animate([{ opacity: .25 }, { opacity: 1 }], { duration: 220, easing: easeOut });
      animations.set(image, animation);
    }
    return true;
  }

  function quoteStep(element: Element | null, direction: number) {
    if (!element || !enabled()) return;
    animateGraphic(element, [
      { opacity: .35, transform: `translateX(${direction * 12}px)` },
      { opacity: 1, transform: 'none' },
    ], { duration: 240 });
  }

  const formEntrances = new WeakMap<HTMLElement, Animation[]>();
  const formEntranceFrames = new WeakMap<HTMLElement, number>();
  function formEntrance(root: HTMLElement) {
    formEntrances.get(root)?.forEach(animation => animation.cancel());
    observer.disconnect();
    revealObserver.disconnect();
    const pending = formEntranceFrames.get(root);
    if (pending !== undefined) cancelAnimationFrame(pending);
    // Use the latest form after synchronous loading/availability updates.
    formEntranceFrames.set(root, requestAnimationFrame(() => {
      formEntranceFrames.delete(root);
      if (root.hidden) return;
      if (!enabled() || document.hidden) return;
      const active: Animation[] = [];
      const arrive = (element: Element | null, delay: number, distance: number) => {
        if (!element) return;
        active.push(animateGraphic(element, [
          { opacity: .2, transform: `translateY(${distance}px)` },
          { opacity: 1, transform: 'none' },
        ], { duration: 460, delay }));
      };
      arrive(root.querySelector('.quote-exit'), 0, 6);
      arrive(root.querySelector('.quote-topline'), 0, 10);
      arrive(root.querySelector('.quote-progress'), 30, 10);
      arrive(root.querySelector('#quote-heading'), 40, 14);
      arrive(root.querySelector('.quote-intro'), 80, 14);
      arrive(root.querySelector('.quote-resume'), 60, 10);
      arrive(root.querySelector('.trade-exchange'), 90, 12);
      root.querySelectorAll('.quote-content form > *').forEach((element, index) => {
        arrive(element, 110 + Math.min(index * 35, 140), 18);
      });
      formEntrances.set(root, active);
    }));
  }

  function cancelFormEntrance(root: HTMLElement) {
    formEntrances.get(root)?.forEach(animation => animation.cancel());
    formEntrances.delete(root);
  }

  function confirmation(element: Element | null) {
    if (!element || !enabled()) return;
    const check = element.querySelector<SVGGeometryElement>('.success-icon svg path, .success-icon svg polyline');
    if (check) {
      const length = check.getTotalLength();
      animateGraphic(check, [
        { strokeDasharray: `${length}`, strokeDashoffset: length },
        { strokeDasharray: `${length}`, strokeDashoffset: 0 },
      ], { duration: 360 });
    }
    const summary = element.querySelector('.quote-complete-summary');
    if (summary) animateGraphic(summary, [
      { opacity: .4, transform: 'translateY(6px)' },
      { opacity: 1, transform: 'none' },
    ], { duration: 240 });
  }
  function animateGraphic(element:Element,keyframes:Keyframe[],options:KeyframeAnimationOptions){
    const animation=element.animate(keyframes,{...options,easing:easeOut,fill:'backwards'});
    focalAnimations.add(animation);
    animation.finished.catch(()=>{}).finally(()=>focalAnimations.delete(animation));
    return animation;
  }
  function tradeGraphic(element:Element,explicit=false){
    if(!enabled(explicit)||document.hidden)return;
    const left=element.querySelector('.trade-motion-source'),right=element.querySelector('.trade-motion-next'),line=element.querySelector('.trade-motion-line'),value=element.querySelector('.trade-motion-value');
    if(!left||!right||!line||!value)return;
    // Approach, transfer the value, then settle both devices in their final places.
    animateGraphic(left,[
      {transform:'none',opacity:1},
      {transform:'translateX(14px) rotate(2deg) scale(.98)',opacity:.85,offset:.4},
      {transform:'none',opacity:1},
    ],{duration:2480});
    animateGraphic(line,[{transform:'scaleX(0)',opacity:.25},{transform:'scaleX(1)',opacity:1}],{duration:1360,delay:400});
    animateGraphic(value,[
      {transform:'translateX(-24px) scale(.9)',opacity:0},
      {transform:'translateX(20px) scale(1.06)',opacity:1,offset:.65},
      {transform:'none',opacity:1},
    ],{duration:1680,delay:640});
    animateGraphic(right,[
      {transform:'translateX(14px) scale(.95)',opacity:.6},
      {transform:'translateX(-8px) scale(1.025)',opacity:1,offset:.7},
      {transform:'none',opacity:1},
    ],{duration:1760,delay:880});
  }
  function playScene(element:Element,explicit=false){
    sceneAnimations.get(element)?.forEach(animation=>animation.cancel());
    if(!enabled(explicit)||document.hidden)return;
    const active:Animation[]=[];
    const play=(target:Element|null,keyframes:Keyframe[],options:KeyframeAnimationOptions)=>{if(target)active.push(animateGraphic(target,keyframes,options));};
    if(element.matches('.trade-motion')){
      const before=new Set(focalAnimations);tradeGraphic(element,explicit);
      focalAnimations.forEach(animation=>{if(!before.has(animation))active.push(animation);});
    }else if(element.getAttribute('data-motion-scene')==='process'){
      element.querySelectorAll('.process-motion-node').forEach((node,index)=>play(node,[
        {transform:'scale(1)',color:'var(--ink)'},
        {transform:'scale(1.06)',color:'var(--accent)',offset:.45},
        {transform:'scale(1)',color:'var(--ink)'},
      ],{duration:1520,delay:index*1040}));
      const axis=matchMedia('(max-width:760px)').matches?'scaleY':'scaleX';
      element.querySelectorAll('.process-motion-flow').forEach((line,index)=>play(line,[{transform:`${axis}(0)`},{transform:`${axis}(1)`}],{duration:992,delay:480+index*1040}));
      element.querySelectorAll('.process-grid article h3').forEach((heading,index)=>play(heading,[{opacity:.55,transform:'translateY(6px)'},{opacity:1,transform:'none'}],{duration:720,delay:index*1040}));
    }else if(element.getAttribute('data-motion-scene')==='inspection'){
      play(element.querySelector('.inspection-editorial img'),[{opacity:.5,transform:'translateY(14px) scale(1.08)'},{opacity:1,transform:'scale(1.16)'}],{duration:640});
      element.querySelectorAll('.inspection-copy li').forEach((item,index)=>{
        play(item,[{opacity:.3,transform:'translateX(-10px)'},{opacity:1,transform:'none'}],{duration:480,delay:160+index*110});
        play(item.querySelector('svg'),[{transform:'scale(.6)'},{transform:'scale(1.15)',offset:.6},{transform:'scale(1)'}],{duration:520,delay:200+index*110});
      });
    }else if(element.getAttribute('data-motion-scene')==='grades'){
      element.querySelectorAll('.grade-card').forEach((card,index)=>{
        const base=index*360;
        play(card.querySelector('.grade-letter'),[{transform:'scale(.6)',opacity:.4},{transform:'scale(1.14)',opacity:1,offset:.6},{transform:'scale(1)',opacity:1}],{duration:640,delay:base});
        card.querySelectorAll('.grade-meter i.on').forEach((segment,step)=>play(segment,[{transform:'scaleX(0)'},{transform:'scaleX(1)'}],{duration:420,delay:base+240+step*160}));
        play(card.querySelector('.grade-ring'),[{transform:'scale(1)',opacity:.55},{transform:'scale(1.9)',opacity:0}],{duration:900,delay:base+420});
      });
    }else if(element.getAttribute('data-motion-scene')==='sale'){
      element.querySelectorAll('.sale-motion-step').forEach((step,index)=>play(step,[{transform:`translateX(${index===0?-8:8}px)`,opacity:.45},{transform:'none',opacity:1}],{duration:800,delay:index*704}));
      element.querySelectorAll('.sale-motion-line').forEach((line,index)=>play(line,[{transform:'scaleX(0)'},{transform:'scaleX(1)'}],{duration:800,delay:288+index*704}));
    }
    sceneAnimations.set(element,active);
  }
  const observer = new IntersectionObserver(entries=>{
    entries.forEach(entry=>{
      if(!entry.isIntersecting||playedGraphics.has(entry.target))return;
      playedGraphics.add(entry.target);playScene(entry.target);observer.unobserve(entry.target);
    });
  },{threshold:.45});

  const revealed = new WeakSet<Element>();
  function heroEntrance(image: HTMLImageElement) {
    const arrive = () => {
      if (!image.isConnected || !image.naturalWidth || byId('page').hidden || !enabled() || document.hidden) return;
      animateGraphic(image, [
        { opacity: .25, transform: 'translateY(36px) scale(.94) rotate(-1deg)' },
        { opacity: 1, transform: 'none' },
      ], { duration: 850 });
    };
    if (image.complete) arrive();
    else image.addEventListener('load', arrive, { once: true, signal });
  }
  const revealObserver = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      revealObserver.unobserve(entry.target);
      if (revealed.has(entry.target)) continue;
      revealed.add(entry.target);
      if (!enabled() || document.hidden) continue;
      const element = entry.target;
      if (element.matches('.hero-image')) {
        heroEntrance(element as HTMLImageElement);
      } else {
        const siblings = [...(element.parentElement?.children || [])];
        const stagger = element.matches('article, .family-strip > a, .merch-grid > a, .trust-strip > div, .faq details');
        animateGraphic(element, [
          { opacity: .15, transform: 'translateY(24px)' },
          { opacity: 1, transform: 'none' },
        ], { duration: 560, delay: stagger ? Math.min(siblings.indexOf(element) * 65, 195) : 0 });
      }
    }
  }, { threshold: .15 });

  function productDetail(root: HTMLElement) {
    observer.disconnect();
    revealObserver.disconnect();
    focalAnimations.forEach(animation => animation.cancel());
    if (!enabled() || document.hidden) return;
    const photo = root.querySelector<HTMLImageElement>('#gallery-main');
    if (photo) {
      const arrive = () => {
        if (!photo.isConnected || !photo.naturalWidth || root.hidden || !enabled() || document.hidden) return;
        animateGraphic(photo, [
          { opacity: .2, transform: 'translateY(24px) scale(.94)' },
          { opacity: 1, transform: 'none' },
        ], { duration: 650 });
      };
      if (photo.complete) arrive();
      else photo.addEventListener('load', arrive, { once: true, signal });
    }
    root.querySelectorAll('.product-copy > *').forEach((element, index) => {
      animateGraphic(element, [
        { opacity: .15, transform: 'translateY(18px)' },
        { opacity: 1, transform: 'none' },
      ], { duration: 460, delay: Math.min(index * 65, 260) });
    });
  }

  // The one authored moment of the landing: the veil lifts like a curtain while the hero assembles itself.
  function heroSequence() {
    const hero = document.querySelector<HTMLElement>('#page .hero');
    if (!hero || hero.getBoundingClientRect().bottom <= 0) return;
    const base = 240;
    const image = hero.querySelector<HTMLImageElement>('.hero-image');
    if (image) {
      revealed.add(image);
      const arrive = () => {
        if (!image.isConnected || !image.naturalWidth || byId('page').hidden || !enabled() || document.hidden) return;
        animateGraphic(image, [
          { opacity: .35, transform: 'scale(1.12)', filter: 'blur(12px)' },
          { opacity: 1, transform: 'none', filter: 'blur(0)' },
        ], { duration: 1500, delay: base });
      };
      if (image.complete) arrive(); else image.addEventListener('load', arrive, { once: true, signal });
    }
    const heading = hero.querySelector<HTMLElement>('h1');
    if (heading) {
      revealed.add(heading);
      // Each word rises out of its own mask.
      const nodes = [...heading.childNodes];
      heading.textContent = '';
      for (const node of nodes) {
        if (node.nodeType !== Node.TEXT_NODE) { heading.append(node); continue; }
        for (const token of (node.textContent || '').split(/(\s+)/)) {
          if (!token) continue;
          if (/^\s+$/.test(token)) { heading.append(' '); continue; }
          const mask = document.createElement('span');
          mask.className = 'hero-word';
          const word = document.createElement('span');
          word.textContent = token;
          mask.append(word);
          heading.append(mask);
        }
      }
      heading.querySelectorAll('.hero-word > span').forEach((word, index) => {
        animateGraphic(word, [{ transform: 'translateY(108%)' }, { transform: 'none' }], { duration: 950, delay: base + 140 + index * 75 });
      });
    }
    const rise = (selector: string, delay: number) => hero.querySelectorAll(selector).forEach((element, index) => {
      animateGraphic(element, [{ opacity: 0, transform: 'translateY(22px)' }, { opacity: 1, transform: 'none' }], { duration: 800, delay: base + delay + index * 90 });
    });
    rise('.hero-copy .eyebrow', 500);
    rise('.hero-description', 700);
    rise('.hero-actions > *', 820);
    rise('.hero-note', 1000);
    document.querySelectorAll('.site-header .logo, .site-header nav > *, .site-header .header-tools > *').forEach((element, index) => {
      animateGraphic(element, [{ opacity: 0, transform: 'translateY(-12px)' }, { opacity: 1, transform: 'none' }], { duration: 700, delay: base + 120 + index * 55 });
    });
  }

  function page({ entrance = false } = {}) {
    observer.disconnect();revealObserver.disconnect();focalAnimations.forEach(animation=>animation.cancel());focalAnimations.clear();
    if(!enabled())return;
    if (entrance) heroSequence();
    // Observe the final landing DOM, including the asynchronous inventory refresh.
    // Content is visible by default: skipping/cancelling an entrance never hides it.
    all('#page .hero-image, #page .hero h1, #page .section-heading, #page .trust-strip > div, #page .family-strip > a, #page .merch-grid > a, #page .product-grid > article, #page .grade-grid > article, #page .inspection-copy > h2, #page .trade-in-copy > h2, #page .sell-copy > h2, #page .faq > h2, #page .faq details').forEach(element => {
      if (!revealed.has(element)) revealObserver.observe(element);
    });
    all('.trade-motion,[data-motion-scene]').forEach(graphic=>{if(!playedGraphics.has(graphic))observer.observe(graphic);});
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden){focalAnimations.forEach(animation=>animation.cancel());focalAnimations.clear();}}, {signal});
  document.addEventListener('click',event=>{
    const button=controlTarget(event).closest<HTMLElement>('[data-replay-trade],[data-replay-motion]');
    if(!button)return;const graphic=button.closest('.trade-motion,[data-motion-scene]');if(graphic)playScene(graphic,true);
  }, {signal});

  function products() {
    all('.product:not([hidden])').forEach((element, index) => {
      enter(element, { delay: index * 25, distance: 6, duration: 200 });
    });
  }

  function proposal(update: () => void) {
    proposalTransition?.skipTransition();
    if (!enabled() || !document.startViewTransition) {
      document.body.classList.remove('switching-proposal');
      update();
      return;
    }
    document.body.classList.add('switching-proposal');
    const transition = document.startViewTransition(update);
    proposalTransition = transition;
    transition.finished.catch(() => {}).finally(() => {
      if (proposalTransition !== transition) return;
      document.body.classList.remove('switching-proposal');
      proposalTransition = undefined;
    });
  }

  const faqTransitions = new WeakMap<HTMLDetailsElement, { animation: Animation; open: boolean }>();
  function animateFaq(details: HTMLDetailsElement, open: boolean) {
    const previous = faqTransitions.get(details);
    previous?.animation.cancel();
    const from = details.getBoundingClientRect().height;
    details.open = open;
    const to = details.getBoundingClientRect().height;
    // Keep native content available until the closing animation finishes.
    details.open = true;
    details.classList.toggle('is-closing', !open);
    details.style.overflow = 'hidden';
    const animation = details.animate([{ height: `${from}px` }, { height: `${to}px` }], {
      duration: 450, easing: easeOut,
    });
    faqTransitions.set(details, { animation, open });
    animation.onfinish = () => {
      if (faqTransitions.get(details)?.animation !== animation) return;
      details.open = open;
      details.style.overflow = '';
      details.classList.remove('is-closing');
      faqTransitions.delete(details);
    };
  }
  document.addEventListener('click', event => {
    const summary = controlTarget(event).closest<HTMLElement>('.faq summary');
    if (!summary || !enabled(true)) return;
    const details = summary.parentElement as HTMLDetailsElement;
    const previous = faqTransitions.get(details);
    const open = previous ? !previous.open : !details.open;
    event.preventDefault();
    // One answer at a time: opening a question folds the others.
    if (open) details.closest('.faq')?.querySelectorAll<HTMLDetailsElement>('details').forEach(other => {
      if (other !== details && (other.open || faqTransitions.get(other)?.open)) animateFaq(other, false);
    });
    animateFaq(details, open);
  }, {signal});
  // Without animation the native toggle still keeps a single answer open.
  document.addEventListener('toggle', event => {
    const details = event.target as HTMLDetailsElement;
    if (!details.matches?.('.faq details') || !details.open || faqTransitions.has(details)) return;
    details.closest('.faq')?.querySelectorAll<HTMLDetailsElement>('details[open]').forEach(other => { if (other !== details && !faqTransitions.has(other)) other.open = false; });
  }, { capture: true, signal });
  document.addEventListener('click', event => {
    const toggle = controlTarget(event).closest<HTMLElement>('[data-faq-more]');
    if (!toggle) return;
    const extra = document.getElementById('faq-extra');
    if (!extra) return;
    const expand = extra.hidden;
    extra.hidden = !expand;
    toggle.setAttribute('aria-expanded', String(expand));
    const label = toggle.querySelector('span');
    if (label) label.textContent = expand ? 'Ver menos preguntas' : `Ver ${toggle.dataset.faqMore} preguntas más`;
  }, {signal});

  reducedMotion.addEventListener('change', () => {
    proposalTransition?.skipTransition();
    if (!reducedMotion.matches) return;
    observer.disconnect();
    revealObserver.disconnect();
    all('[data-reveal]').forEach(element => delete element.dataset.reveal);
    document.getAnimations().forEach(animation => animation.finish());
  }, {signal});

  signal.addEventListener('abort', () => {
    observer.disconnect();
    revealObserver.disconnect();
    proposalTransition?.skipTransition();
    focalAnimations.forEach(animation => animation.cancel());
    focalAnimations.clear();
    all('#page, #quote-page, #product-page, #admin-page').forEach(root => root.getAnimations({subtree:true}).forEach(animation => animation.cancel()));
    document.body.classList.remove('switching-proposal');
    window.StackMVPInitialized = false;
  }, {once:true});
  return { page, products, proposal, enter, gallery, quoteStep, confirmation, productDetail, formEntrance, cancelFormEntrance };
})();


// ---- Servicio de datos ----
const StackService = (() => {
  const C = StackCore;
  let mode = 'local';
  let token = sessionStorage.getItem('stack_token') || '';
  const key = 'stack_mvp_v2';
  const blank = () => ({ inventario: [], precios_referencia: [], cotizaciones_leads: [], citas: [], eventos_analitica: [], config: structuredClone(C.defaults) });
  let db: LocalDatabase;
  try { db = JSON.parse(localStorage.getItem(key) || 'null') || blank(); } catch { db = blank(); }
  db.config = {...structuredClone(C.defaults), ...db.config};
  db.config.familias={...C.defaults.familias,...db.config.familias};
  db.config.reglas={...C.defaults.reglas,...db.config.reglas};
  db.config.accesorios={...C.defaults.accesorios,...db.config.accesorios};
  function persist() { localStorage.setItem(key, JSON.stringify(db)); window.dispatchEvent(new Event('stack-data')); }
  const uuid = () => crypto.randomUUID();
  const capabilities = new Map<string, string>();
  const adminSnapshot=snapshotCache<LocalDatabase>(()=>request<LocalDatabase>('admin',undefined,'GET'));
  async function request<T = DataRecord>(path: string, body: unknown, method = 'POST'): Promise<T> {
    const response = await fetch(`/api/${path}`, { signal, method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const result = await response.json(); if (!response.ok) throw new Error(result.error || 'No pudimos completar la operación.');if(method!=='GET'&&(path.startsWith('admin/')||path==='login'))adminSnapshot.invalidate();return result as T;
  }
  async function init(samples: DisplayProduct[]) {
    if (!demo && location.protocol !== 'file:') {
      const settings = await request('config', undefined, 'GET');
      if(!['local','supabase'].includes(settings.mode))throw new Error('Modo de datos inválido.');
      mode = settings.mode; if(mode !== 'local') db.config = settings.config;
    }
    if (mode === 'local' && !db.inventario.length) {
      db.inventario = samples.map((p,i) => ({ id:uuid(), sku:`STK${String(i+1).padStart(6,'0')}`, marca:p.brand, familia:p.category==='Mac'?'MacBook':p.category==='Windows'?'Computadoras':p.category, subfamilia:'', modelo:p.name, especificaciones:{ resumen:p.spec }, clasificacion: p.condition==='Excelente'?'A':p.condition==='Buena'?'C':'B', bateria_porcentaje: parseInt(p.battery || '')||null, accesorios_incluidos:[p.included], imagenes:[p.image], estado:'Stock', precio_publicacion:Number(p.price.replace(/[^\d]/g,'')), destacado:i<4, etiqueta_comercial: i<2?'Lo más HOT':'REESTRENA', created_at:new Date().toISOString() }));
      persist();
    }
    return config();
  }
  function config() { return db.config; }
  async function inventory() { return mode==='local' ? structuredClone(db.inventario.filter(isInventoryPublished).map(i=>({...i,recomendaciones_ids:recommendedProducts(db.inventario,i,db.config.recomendaciones[i.id]).map(p=>p.id)}))) : request<DataRecord[]>('inventario',undefined,'GET'); }
  async function saveRecommendations(id:string,value:unknown){
    const settings=validateRecommendations(value);
    if(settings.productIds.includes(id))throw new Error('Un equipo no puede recomendarse a sí mismo.');
    if(mode!=='local')return request('admin/recomendaciones',{id,settings});
    db.config.recomendaciones={...db.config.recomendaciones,[id]:settings};persist();return settings;
  }
  async function inventoryVisibility(id:string,visible_catalogo:boolean){
    if(mode!=='local')return request('admin/visibilidad-inventario',{id,visible_catalogo});
    const result=setLocalInventoryVisibility(db,id,visible_catalogo);persist();return result;
  }
  async function deleteInventory(id:string,linked:boolean,expected:{cotizaciones:number;citas:number}){
    if(mode!=='local')return request('admin/eliminar-inventario',{id,eliminar_vinculados:linked,esperado:expected});
    const result=deleteLocalInventory(db,id,linked,expected);persist();return result;
  }
  async function quote(equipo: DataRecord, contact: {nombre:string;whatsapp:string}, consentimiento: boolean, tipo_operacion: 'Venta a STACK' | 'Trade-In', inventario_id: string | null) {
    if (mode!=='local') { const result=await request('cotizaciones', {equipo,contact,consentimiento,tipo_operacion,inventario_id}); capabilities.set(result.id,result.access); return result; }
    if (!consentimiento || !contact.nombre.trim() || !/^\+?[\d\s()-]{10,22}$/.test(contact.whatsapp) || contact.whatsapp.replace(/\D/g,'').length < 10 || contact.whatsapp.replace(/\D/g,'').length > 15) throw new Error('Revisa tu nombre, WhatsApp y consentimiento.');
    const result = C.oferta(equipmentData(equipo), db.precios_referencia as Reference[], db.config);
    const now = new Date();
    if(tipo_operacion==='Trade-In' && inventario_id && !db.inventario.some(i=>i.id===inventario_id && i.estado==='Stock' && isInventoryPublished(i)))throw new Error('Este equipo ya no está disponible.');
    const row = { tipo_operacion, inventario_id:tipo_operacion==='Trade-In'?inventario_id:null, id:uuid(), cliente_nombre:contact.nombre.trim(), cliente_whatsapp:contact.whatsapp, equipo_marca:equipo.marca, equipo_familia:equipo.familia, equipo_modelo:equipo.modelo, clasificacion_declarada:equipo.clasificacion, especificaciones_declaradas:equipo, accesorios_declarados:equipo.accesorios, monto_oferta_preliminar:result.monto ?? null, fecha_creacion:now.toISOString(), vigencia_hasta:new Date(+now+86400000).toISOString(), estado_cotizacion:'Pendiente', consentimiento_fecha:now.toISOString(), consentimiento_version:db.config.version_privacidad };
    db.cotizaciones_leads.push(row); persist(); return {...row, ...result};
  }
  async function quoteIntent(quoteId: string, tipo_operacion: string, inventario_id: string | null) {
    if(mode!=='local')return request(`cotizaciones/${quoteId}/intencion`,{tipo_operacion,inventario_id,access:capabilities.get(quoteId)});
    const result=updateLocalQuoteIntent(db,quoteId,tipo_operacion,inventario_id);persist();return result;
  }
  async function feedback(id: string, body: DataRecord) {
    if(mode!=='local') return request(`cotizaciones/${id}/respuesta`,{...body,access:capabilities.get(id)});
    const row = db.cotizaciones_leads.find(r=>r.id===id); if(!row) throw new Error('No encontramos la cotización.'); Object.assign(row,body); persist(); return row;
  }
  async function availability(fecha: string, lugar: string) {
    if(mode!=='local') return request<string[]>(`disponibilidad?fecha=${encodeURIComponent(fecha)}&lugar=${encodeURIComponent(lugar)}`,undefined,'GET');
    return availableAppointmentSlots(db.config,db.citas,fecha);
  }
  async function availabilityRange(desde: string, hasta: string, lugar: string) {
    if(mode!=='local') return request<Record<string,string[]>>(`disponibilidad?desde=${encodeURIComponent(desde)}&hasta=${encodeURIComponent(hasta)}&lugar=${encodeURIComponent(lugar)}`,undefined,'GET');
    return availableSlotsByDay(db.config,db.citas,desde,hasta);
  }
  async function adminAvailability(fecha: string,lugar: string,excludeId?: string) {
    if(mode!=='local')return request<string[]>(`admin/disponibilidad?fecha=${encodeURIComponent(fecha)}&lugar=${encodeURIComponent(lugar)}${excludeId?'&excluir='+encodeURIComponent(excludeId):''}`,undefined,'GET');
    const old=db.citas.find(c=>c.id===excludeId);
    return availableAppointmentSlots(db.config,db.citas,fecha,excludeId,Number(old?.duracion_minutos||db.config.duracion_cita));
  }
  async function scheduleAppointment(body: DataRecord) {
    if(mode!=='local')return request('admin/agendar-cita',body);
    const result=saveLocalAdminAppointment(db,body);persist();return result;
  }
  async function deleteAppointment(id: string) {
    if(mode!=='local')return request('admin/eliminar-cita',{id});
    const result=deleteLocalAppointment(db,id);persist();return result;
  }
  async function book(body: DataRecord) {
    if(body.tipo==='Compra')body={...body,cotizacion_id:null,preferencia_recepcion_valor:null};
    if(mode!=='local') return request('citas',{...body,access:capabilities.get(body.cotizacion_id)});
    const row=bookLocalAppointment(db,body);persist();return row;
  }
  async function estimate(equipment:DataRecord) {
    if(mode!=='local')return request('estimacion',{equipo:equipment});
    const result=C.oferta(equipmentData(equipment),await referencesFor(equipment),db.config,true);
    return {...result,monto_oferta_preliminar:result.monto??null};
  }
  async function submitRequest(input:DataRecord) {
    if(mode!=='local')return request('solicitudes',input);
    db.catalogo_precios=input.equipo?await referencesFor(input.equipo):[];
    try{const row=submitLocalCustomerRequest(db,input);delete db.catalogo_precios;persist();return row;}finally{delete db.catalogo_precios;}
  }
  async function referencesFor(eq:DataRecord):Promise<Reference[]> {const model=comparableModel(eq.modelo||'',eq.familia||'');const rows=model?(await localCatalogRows()).filter(r=>r.modelo_base===model):eq.box_id?[await localReference(eq.box_id)].filter(Boolean):[];return [...db.precios_referencia,...rows] as Reference[];}
  async function modelCatalog(q='',family=''):Promise<{groups:ModelGroup[];more:boolean}> {
    if(mode!=='local')return request(`modelos?q=${encodeURIComponent(q)}&familia=${encodeURIComponent(family)}`,undefined,'GET');
    const rows=(await localCatalogRows()).filter(sourceEquipmentReference).filter(customerEquipmentReference).map(r=>({...publicReference(r),modelo:customerModelName(r)}));
    return searchModels(rows,q,family);
  }
  async function priceCatalog(q='',page=0,family='',admin=false):Promise<{items:DataRecord[];hasMore:boolean}> {
    if(mode!=='local')return request(`referencias?q=${encodeURIComponent(q)}&page=${page}&familia=${encodeURIComponent(family)}${admin?'&admin=1&solo_equipos=1':''}`,undefined,'GET');
    const result=filterPriceCatalog((await localCatalogRows()).filter(sourceEquipmentReference),q,family,page);return admin?result:{...result,items:result.items.filter(customerEquipmentReference).map(r=>({...publicReference(r),modelo:customerModelName(r)}))};
  }
  async function importCatalog(rows:DataRecord[]) {const checked=validateCatalogRows(rows);if(mode!=='local')return request('admin/importar-catalogo',{rows:checked});return saveLocalCatalog(checked);}
  async function importSummary(ids:string[]) {if(mode!=='local')return request('admin/resumen-catalogo',{ids});const existing=new Set((await localCatalogRows()).map(r=>r.box_id));const updated=ids.filter(id=>existing.has(id)).length;return {nuevos:ids.length-updated,actualizados:updated};}
  async function completeOperation(id:string,input:DataRecord) {if(mode!=='local')return request('admin/concretar-operacion',{id,...input});const result=completeLocalOperation(db,id,input);persist();return result;}
  async function registerSale(id:string,input:DataRecord) {if(mode!=='local')return request('admin/registrar-venta',{id,...input});const result=completeLocalSale(db,id,input);persist();return result;}
  async function voidSale(id:string,motivo:string) {
    if(mode!=='local')return request('admin/anular-venta',{id,motivo});
    const item=db.inventario.find(i=>i.id===id);if(!item||item.estado!=='Vendido'||!motivo.trim())throw new Error('Selecciona una venta e indica el motivo.');
    if(db.cotizaciones_leads.some(q=>q.inventario_id===id&&q.resultado_operacion==='Compra concretada'))throw new Error('Esta venta pertenece a un Trade-In. Revisa la operación completa.');
    item.historial_ventas=[...item.historial_ventas||[],{fecha:new Date().toISOString(),motivo,venta:{precio_final_venta:item.precio_final_venta,comprador:item.comprador,forma_pago_venta:item.forma_pago_venta,fecha_venta:item.fecha_venta}}];
    Object.assign(item,{estado:'Stock',precio_final_venta:null,comprador:null,forma_pago_venta:null,fecha_venta:null,utilidad_calculada:null,margen_calculado:null,dias_en_inventario:null});persist();return item;
  }
  async function requestStatus(id:string,access:string) {
    if(mode!=='local')return request('seguimiento',{id,access});
    const row=db.citas.find(c=>c.id===id);
    if(!row||row.seguimiento_access!==access||!(row.seguimiento_hasta>Date.now()))throw new Error('Este enlace no es válido o ya venció. En una prueba, ábrelo en el navegador donde creaste la solicitud.');
    const quote=db.cotizaciones_leads.find(q=>q.id===row.cotizacion_id);
    return customerRequestView(row,quote,db.inventario.find(i=>i.id===(row.inventario_id||quote?.inventario_id)));
  }
  async function manageRequest(cotizacion_id:string,input:DataRecord){
    if(mode!=='local')return request('admin/gestionar-solicitud',{cotizacion_id,...input});
    const result=manageLocalRequest(db,cotizacion_id,input);persist();return result;
  }
  async function approveTradeIn(cotizacion_id: string) {
    if(mode!=='local')return request('admin/aprobar-trade-in',{cotizacion_id});
    const result=approveLocalTradeIn(db,cotizacion_id);persist();return result;
  }
  async function event(tipo_evento: keyof typeof StackCore.eventos, datos_evento: DataRecord) {
    if(!C.eventos[tipo_evento]) return;
    const body = {tipo_evento,datos_evento,origen_dispositivo:matchMedia('(max-width:760px)').matches?'Móvil':'Escritorio'};
    if(mode!=='local') return request('eventos',body);
    db.eventos_analitica.push({...body,id:uuid(),fecha_evento:new Date().toISOString()}); db.eventos_analitica=db.eventos_analitica.slice(-3000); persist();
  }
  async function admin() { return mode==='local' ? structuredClone(db) : adminSnapshot.get(); }
  async function save(table: DataTable | "config", row: DataRecord) {
    if(mode!=='local') return request(`admin/${table}`,row);
    if(table==='citas'){const result=saveLocalAdminAppointment(db,{id:row.id,estado_cita:row.estado_cita,cerrar_operacion:row.cerrar_operacion,motivo_cierre:row.motivo_cierre,decision_apartado:row.decision_apartado,motivo_estado:row.motivo_estado});persist();return result;}
    if(table==='cotizaciones_leads'&&db.cotizaciones_leads.some(q=>q.id===row.id&&['Compra concretada','Compra no concretada'].includes(q.resultado_operacion)))throw new Error('La operación ya está cerrada. Consulta su historial.');
    if(table==='cotizaciones_leads' && normalizeQuoteResult(row.resultado_operacion)==='Compra no concretada'){const result=closeLocalQuote(db,row.id,row);persist();return result;}
    if(table==='config') { db.config={...db.config,...row}; persist(); return db.config; }
    if(!['inventario','precios_referencia','citas','cotizaciones_leads'].includes(table)) throw new Error('Tabla no permitida.');
    const old=db[table as DataTable].find(r=>r.id===row.id);
    if(table==='inventario' && old?.eliminado_en)throw new Error('Este equipo fue eliminado.');
    if(table==='inventario' && old && row.estado==='Vendido') { if(!(Number(row.precio_final_venta)>0) || !row.comprador || !row.forma_pago_venta || !row.fecha_venta || !row.fecha_compra || !Number.isFinite(Number(row.costo))) throw new Error('Completa los datos de compra y venta para calcular las métricas.'); Object.assign(row,C.metricas({precio_final_venta:row.precio_final_venta,costo:row.costo,fecha_venta:row.fecha_venta,fecha_compra:row.fecha_compra})); }
    if(table==='cotizaciones_leads' && row.resultado_operacion==='Aceptado'){const accepted=acceptLocalQuote(db,row.id);row.trade_in_aprobado_en=accepted.trade_in_aprobado_en;row.resultado_operacion=accepted.resultado_operacion;}
    if(old) Object.assign(old,row,{updated_at:new Date().toISOString()}); else db[table as DataTable].push({...row,id:uuid(),...(table==='inventario'?{sku:`STK${String(Math.max(0,...db.inventario.map(r=>Number(r.sku.replace('STK',''))))+1).padStart(6,'0')}`}:{})});
    persist(); return row;
  }
  async function importPrices(rows: DataRecord[]) {
    if(mode!=='local') return request('admin/importar-precios',{rows});
    for(const row of rows) { const old=db.precios_referencia.find(r=>['marca','modelo','capacidad','clasificacion'].every(k=>C.slug(r[k])===C.slug(row[k]))); if(old) Object.assign(old,row,{ultima_actualizacion:new Date().toISOString()}); else db.precios_referencia.push({...row,id:uuid(),ultima_actualizacion:new Date().toISOString()}); }
    persist(); return {count:rows.length};
  }
  async function importStock(rows: DataRecord[]){if(mode!=='local')return request('admin/importar-stock',{rows});for(const row of rows)await save('inventario',row);return {count:rows.length};}
  async function upload(file: File){
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5*1024*1024)throw new Error('Usa JPG, PNG o WebP de hasta 5 MB.');
    if(mode==='local'&&file.size>500*1024)throw new Error('En la prueba local usa imágenes de hasta 500 KB o una URL HTTPS. Con Storage se permiten 5 MB.');
    const base64=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result || ''));reader.onerror=()=>reject(new Error('No pudimos leer la foto.'));reader.readAsDataURL(file);});
    return mode==='local'?{url:base64}:request('admin/subir-foto',{base64});
  }
  // Promociones del inicio. En la prueba local viven en el navegador, igual que el resto del MVP.
  async function promotions():Promise<Promotion[]> {
    if(mode!=='local')return (await request<{items:Promotion[]}>('promociones',undefined,'GET')).items;
    return visiblePromotions((db.promociones||[]) as Promotion[],db.config.promociones_visibles!==false);
  }
  async function adminPromotions():Promise<{visible:boolean;items:Promotion[]}> {
    if(mode!=='local')return request('admin/promociones',undefined,'GET');
    return {visible:db.config.promociones_visibles!==false,items:sortPromotions(structuredClone((db.promociones||[]) as Promotion[]))};
  }
  async function savePromotion(input:DataRecord):Promise<Promotion> {
    if(mode!=='local')return request<Promotion>('admin/promociones',validatePromotion(input));
    const clean=validatePromotion(input,{allowData:true}),list=(db.promociones||=[]),now=new Date().toISOString();
    if(clean.id){const old=list.find(p=>p.id===clean.id);if(!old)throw new Error('Promoción no encontrada.');Object.assign(old,clean,{updated_at:now});persist();return old as Promotion;}
    const row={...clean,id:uuid(),created_at:now,updated_at:now};list.push(row);persist();return row;
  }
  async function deletePromotion(id:string){
    if(mode!=='local')return request('admin/eliminar-promocion',{id});
    db.promociones=(db.promociones||[]).filter(p=>p.id!==id);persist();return {id};
  }
  async function reorderPromotions(ids:string[]){
    if(mode!=='local')return request('admin/ordenar-promociones',{ids:validatePromotionOrder(ids)});
    validatePromotionOrder(ids).forEach((id,orden)=>{const row=(db.promociones||[]).find(p=>p.id===id);if(row)row.orden=orden;});persist();return {ids};
  }
  async function setPromotionsVisible(visible:boolean){
    if(mode!=='local')return request('admin/promociones-visibles',{visible});
    db.config.promociones_visibles=visible;persist();return {visible};
  }
  async function login(email: string,password: string) { const result=await request('login',{email,password}); token=result.access_token; sessionStorage.setItem('stack_token',token); return result; }
  function logout(){adminSnapshot.invalidate();token=''; sessionStorage.removeItem('stack_token');}
  return {promotions,adminPromotions,savePromotion,deletePromotion,reorderPromotions,setPromotionsVisible,manageRequest,modelCatalog,priceCatalog,importCatalog,importSummary,referencesFor,completeOperation,registerSale,voidSale,saveRecommendations,estimate,submitRequest,requestStatus,init,config,inventory,inventoryVisibility,deleteInventory,quote,quoteIntent,feedback,availability,availabilityRange,adminAvailability,scheduleAppointment,deleteAppointment,book,approveTradeIn,event,admin,save,importPrices,importStock,upload,login,logout,mode:()=>mode};
})();


// ---- Seguimiento ----
const StackAnalytics = (() => {
  let session = sessionStorage.getItem('stack_session');
  if(!session) { session=crypto.randomUUID(); sessionStorage.setItem('stack_session',session); }
  // Allow-list prevents names, phone numbers, IMEI, series and free-text responses from entering analytics.
  const allowed = ['producto_id','cotizacion_id','cita_id','sku','familia','modelo','capacidad','clasificacion','monto_oferta','monto_esperado','motivo_categoria','tiene_oferta_externa','fuente_oferta_externa','lugar','preferencia_pago','estado','resultados','bonificacion','diferencia','paso'];
  let loadedId='';
  function protectPrivateView(active:boolean){if(loadedId)(window as unknown as Record<string,unknown>)[`ga-disable-${loadedId}`]=active;}
  function configure(){
    const privateView=location.hash.startsWith('#solicitud/');protectPrivateView(privateView);if(privateView)return;
    const measurement=StackService.config().ga4_id;
    if(localStorage.getItem('stack_analytics_consent')!=='si'||!/^G-[A-Z0-9]+$/.test(measurement||'')||loadedId)return;
    loadedId=measurement;window.dataLayer=window.dataLayer||[];window.gtag=window.gtag||function(){window.dataLayer!.push(arguments);};
    window.gtag('consent','default',{analytics_storage:'granted',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
    const script=document.createElement('script');script.async=true;script.src=`https://www.googletagmanager.com/gtag/js?id=${measurement}`;document.head.append(script);
    window.gtag('js',new Date());window.gtag('config',measurement,{send_page_view:false,page_location:publicAnalyticsLocation(location.href)});
  }
  let failures = 0;
  function track(name: keyof typeof StackCore.eventos, data: DataRecord={}) {
    if(!StackCore.eventos[name]) return;
    const clean=Object.fromEntries(allowed.filter(k=>data[k]!==undefined).map(k=>[k,data[k]]));
    clean.sesion_id=session; clean.pagina=location.pathname + (location.hash.startsWith('#solicitud/')?'#solicitud':location.hash.split('?')[0]);
    const search=String(data.termino_busqueda||'').trim().slice(0,100);
    const operational={...clean};
    if(name==='busqueda_realizada'&&search&&!/@|\d[\d\s()-]{8,}\d/.test(search))operational.termino_busqueda=search;
    StackService.event(name,operational).catch(()=>{failures++;});configure();
    if(!location.hash.startsWith('#solicitud/')&&localStorage.getItem('stack_analytics_consent')==='si' && typeof window.gtag==='function') window.gtag('event',name,{...clean,page_location:publicAnalyticsLocation(location.href)});
    window.dispatchEvent(new CustomEvent('stack-event',{detail:{name,data:clean}}));
  }
  function consent(value: string){localStorage.setItem('stack_analytics_consent',value);if(typeof window.gtag==='function')window.gtag('consent','update',{analytics_storage:value==='si'?'granted':'denied'});if(value==='si')configure();}
  return { track, configure, consent, protectPrivateView, failures:()=>failures };
})();


// ---- Presentación ----
function updateResultCount() {
  const count = byId('result-count');
  if (count) {const total=matchingProducts().length;count.textContent=`${total} ${total===1?'equipo':'equipos'}${searchQuery ? ` · Búsqueda: “${searchQuery}”` : ''}`;}
}

  // A muted product film that ping-pongs (the file already holds the rewind). Plays only while visible;
  // reduced motion shows a still frame instead of playing.
  function productFilm({ base, className, stillAt, label }: { base: string; className: string; stillAt: number; label: string }) {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const video = document.createElement('video');
    video.className = className;
    video.muted = true; video.loop = true; video.playsInline = true; video.preload = still ? 'metadata' : 'auto';
    video.poster = `${base}-poster.jpg`;
    video.setAttribute('aria-label', label);
    video.setAttribute('role', 'img');
    video.innerHTML = `<source src="${base}.webm" type="video/webm"><source src="${base}.mp4" type="video/mp4">`;
    if (still) video.addEventListener('loadedmetadata', () => { video.currentTime = stillAt; }, { once: true });
    else {
      const watcher = new IntersectionObserver(entries => entries.forEach(entry => {
        if (entry.isIntersecting) video.play().catch(() => {}); else video.pause();
      }), { threshold: .25 });
      watcher.observe(video);
      signal.addEventListener('abort', () => watcher.disconnect());
    }
    return video;
  }

function premiumContent() {
  const equipment = byId('equipos');
  setResponsiveImage(query<HTMLImageElement>('.hero-image'), 'assets/iphone-hero.png');
  query('.hero-copy .eyebrow').textContent = 'Tecnología premium.';
  query('.hero-copy h1').textContent = 'Una nueva historia.';
  query('.hero-description').innerHTML = 'Compra iPhone, iPad y Mac de segunda mano. <br>Compara sus detalles y encuentra tu próximo equipo.';
  query('.hero-actions .primary').innerHTML = `Explorar equipos ${icon('arrow-right')}`;
  query('.hero-actions .secondary').textContent = 'Vender mi equipo';
  query('.hero-note').innerHTML = '<span><strong>Trade In:</strong> tomamos tu Mac o iPhone a cuenta.</span>';
  query('.section-heading h2').textContent = 'Encuentra tu próximo favorito.';
  equipment.querySelector<HTMLElement>('.section-heading p:not(.eyebrow)')!.textContent = 'Compara modelos, capacidad, condición y precio. Todos los datos de esta selección son ilustrativos.';
  equipment.querySelector<HTMLElement>('.section-heading')!.insertAdjacentHTML('afterend', `<form class="catalog-search equipment-search"><label>${icon('search')}<input type="search" placeholder="Busca iPhone, iPad, Mac o una marca..." aria-label="Buscar en el catálogo"></label><button class="primary" type="submit">Buscar ${icon('arrow-right')}</button></form>`);
  equipment.querySelector<HTMLElement>('.product-grid')!.insertAdjacentHTML('beforebegin', `<div class="catalog-status"><span id="result-count" role="status" aria-live="polite"></span><span>Precios de ejemplo · MXN</span></div>`);
  // The hero visual is a muted product film on a ping-pong loop (it plays forward, then rewinds).
  const heroPhoto = query<HTMLElement>('.hero-image');
  if (heroPhoto.tagName !== 'VIDEO') heroPhoto.replaceWith(productFilm({ base: '/assets/hero/stack-hero', className: 'hero-image hero-video', stillAt: 3.4, label: 'Un smartphone de gama alta con luz que recorre sus lentes sobre fondo negro' }));
  // The sale band shows a laptop opening, same treatment.
  const saleImage = document.querySelector<HTMLElement>('.sell-band > img');
  if (saleImage) saleImage.replaceWith(productFilm({ base: '/assets/sell/stack-sell', className: 'sell-film', stillAt: 8.3, label: 'Una MacBook negra que se abre despacio sobre fondo oscuro' }));
  query('.trust-strip').insertAdjacentHTML('afterend', `<section class="family-strip" aria-label="Comprar por familia">${[['iPhone',photos.iphone15,'Siempre contigo'],['iPad',photos.ipadBlue,'Ideas sin límites'],['Mac',photos.work,'Potencia para crear'],['Windows',photos.laptop,'Trabajo a tu ritmo'],['Consolas',photos.console,'Juega a otro nivel']].map(([name,image,description])=>`<a href="#equipos" data-filter="${name}"><img ${imageAttributes(image, '76px')} loading="lazy" alt="${name}, imagen de referencia"><span><strong>${name}</strong><small>${description}</small></span>${icon('arrow-right')}</a>`).join('')}</section>`);
  // "Cómo funciona" already says what the proof points said (condition A, B or C; review in person), so they are not repeated.
  query('.trust-strip').remove();
  query('.process').insertAdjacentHTML('beforebegin', `<section class="condition-guide section-wrap" id="condicion"><div class="section-heading"><div><h2>Seminuevo.<br>Conoce lo que compras.</h2><p>Compara la condición, consulta la batería y revisa las fotografías de cada equipo antes de decidir.</p></div></div><div class="grade-grid">${[['sparkles','Excelente','Una apariencia casi impecable. Puede presentar marcas mínimas de uso.','Para quienes cuidan cada detalle.'],['badge-check','Muy buena','Marcas ligeras en la carcasa. Un equipo con uso visible, sin daños estéticos importantes.','El equilibrio entre condición y precio.'],['scan-eye','Buena','Rayones o desgaste visible, descritos en la ficha. Las fotos deben mostrar cada detalle.','Más valor para lo que necesitas.']].map(([symbol,title,description,note])=>`<article>${icon(symbol)}<h3>${title}</h3><p>${description}</p><small>${note}</small></article>`).join('')}</div><p class="condition-footnote">La condición estética y el estado de batería se indican por separado. Las fichas de este mock muestran datos de ejemplo.</p></section><section class="inspection-section section-wrap"><div class="inspection-editorial"><img src="/assets/ipad-pencil.webp" width="678" height="452" decoding="async" alt="iPad Pro con Apple Pencil sobre fondo negro, imagen de referencia" loading="lazy"></div><div class="inspection-copy"><h2>Todo lo importante,<br>a la vista.</h2><p>Este es el protocolo de revisión propuesto para cada equipo en STACK.</p><ul>${[['scan-line','Pantalla y respuesta táctil'],['battery-charging','Batería y carga'],['camera','Cámaras, audio y micrófono'],['wifi','Conectividad y puertos'],['fingerprint','Biometría y estado de bloqueo'],['package-check','Condición y accesorios incluidos']].map(([symbol,title])=>`<li>${icon(symbol)}${title}</li>`).join('')}</ul></div></section>`);
  const steps = all('.process-grid article');
  const copy = [['search','Elige tu equipo','Filtra por familia o marca. Compara la capacidad, condición y batería en cada ficha.'],['messages-square','Confirma los detalles','Consulta disponibilidad, accesorios, cobertura y opciones de entrega antes de comprar.'],['package-check','Recibe y empieza','Conoce las condiciones de entrega y revisión. Tu siguiente historia comienza con un equipo listo para ti.']];
  steps.forEach((element,index)=>{const [symbol,title,description]=copy[index];element.innerHTML=`<span class="step-number">0${index+1}</span>${icon(symbol)}<h3>${title}</h3><p>${description}</p>`;});
  query('.faq > div').insertAdjacentHTML('beforeend', [
    ['¿Cómo funciona Trade In?', 'Tomamos tu Mac o iPhone a cuenta de tu próximo equipo. Cotiza en tres pasos; el valor final se confirma después de revisar su modelo, funcionamiento y condición.'],
    ['¿Qué significa el porcentaje de batería?', 'En los iPhones del catálogo se muestra un porcentaje de salud de batería de ejemplo. En una ficha real, este dato debe corresponder al equipo que recibirás y confirmarse antes de comprar.'],
    ['¿Qué accesorios están incluidos?', 'Consulta la ficha de cada equipo. Los iPhones de muestra incluyen cable; las computadoras y iPads incluyen los accesorios indicados. Pencil, teclados y accesorios que aparezcan en fotografías no se incluyen salvo que la ficha lo indique.'],
    ['¿Los equipos tienen garantía?', 'La propuesta muestra una cobertura ilustrativa de 90 días en las fichas. Su alcance, exclusiones y procedimiento requieren definición con STACK antes de ofrecerla al público.'],
    ['¿Cómo se entrega mi equipo?', 'La entrega se coordinaría después de confirmar disponibilidad. Zona de cobertura, costo, tiempos y opciones de recolección deben confirmarse con STACK; este mock no genera pedidos ni envíos.'],
  ].map(([title,text])=>`<details><summary>${title}${icon('plus')}</summary><p>${text}</p></details>`).join(''));
}

let productDetails = function(item: DisplayProduct) {
  const rows = [['Marca',item.brand],['Características',item.spec],['Condición de ejemplo',item.condition],['Batería de ejemplo',item.battery],['Incluye',item.included],['Cobertura propuesta','90 días · Ilustrativa']];
  openModal(`<img class="detail-photo" ${imageAttributes(item.image)} alt="${item.name}"><p class="eyebrow">SELECCIÓN STACK · EQUIPO DE MUESTRA</p><h2>${item.name}</h2><p>${item.tag}</p><strong class="detail-price">${item.price} MXN</strong><dl class="detail-spec">${rows.map(([label,value])=>`<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl><p class="dialog-note">Fotografía de referencia, precio y estado ilustrativos. Accesorios como Pencil o teclados no están incluidos salvo indicación expresa. Disponibilidad y cobertura pendientes de confirmación.</p><button class="primary" data-trade-in>Dar mi Mac o iPhone a cuenta ${icon('arrow-right')}</button><a class="detail-process" href="#proceso" data-close>Conocer el proceso de compra ${icon('arrow-up-right')}</a>`);
};

document.addEventListener('click', event => {
  if (!controlTarget(event).closest<HTMLElement>('#clear-filters')) return;
  filter = 'Todos'; brandFilter = 'Todas';
  byId<HTMLSelectElement>('brand-filter').value = 'Todas';
  const input = query<HTMLInputElement>('.equipment-search input');
  if (input) input.value = '';
  updateProducts('');
}, {signal});


// ---- Catálogo ----
const photos = {
  hero: 'assets/macbook-pro.jpg',
  mac: 'assets/macbook-pro.jpg',
  laptop: 'assets/dell-laptop.png',
  desk: 'assets/lenovo-thinkpad.png',
  work: 'assets/macbook-air.jpg',
  iphone: 'assets/iphone-pro.png',
  iphone15: 'assets/iphone-15.jpg',
  iphone14: 'assets/iphone-14.jpg',
  iphone14plus: 'assets/iphone-14-plus.jpg',
  ipadPro: 'assets/ipad-pro.jpg',
  ipadAir: 'assets/ipad-air.jpg',
  ipadBlue: 'assets/ipad-blue.jpg',
  ipadPink: 'assets/ipad-pink.jpg',
  console: '/assets/consola-xbox.png',
};
const products: DisplayProduct[] = [
  {name:'MacBook Pro 13”',brand:'Apple',tag:'Para crear sin límites',spec:'Apple M1 · 8 GB · 256 GB SSD',price:'$12,490',category:'Mac',image:photos.mac},
  {name:'Laptop ultraligera',brand:'Dell',tag:'Tu oficina, donde sea',spec:'Core i5 · 16 GB · 512 GB SSD',price:'$8,990',category:'Windows',image:photos.laptop},
  {name:'MacBook Air',brand:'Apple',tag:'Todo el día contigo',spec:'Apple M1 · 8 GB · 256 GB SSD',price:'$10,490',category:'Mac',image:photos.work},
  {name:'Laptop profesional',brand:'Lenovo',tag:'Lista para tu próximo reto',spec:'Core i7 · 16 GB · 512 GB SSD',price:'$11,990',category:'Windows',image:photos.desk},
  {name:'iPhone Pro',brand:'Apple',tag:'Tu próximo gran cambio',spec:'256 GB · Titanio · Desbloqueado',price:'$16,490',category:'iPhone',image:photos.iphone},
  {name:'iPhone 15',brand:'Apple',tag:'Todo lo que haces, más cerca',spec:'128 GB · Azul · USB-C',price:'$11,990',category:'iPhone',image:photos.iphone15,condition:'Excelente',battery:'93%',included:'Cable USB-C'},
  {name:'iPhone 14',brand:'Apple',tag:'Un gran cambio, a tu alcance',spec:'128 GB · Medianoche · Desbloqueado',price:'$8,990',category:'iPhone',image:photos.iphone14,condition:'Muy buena',battery:'88%',included:'Cable Lightning'},
  {name:'iPhone 14 Plus',brand:'Apple',tag:'Más pantalla para tu día',spec:'256 GB · Azul · Desbloqueado',price:'$10,990',category:'iPhone',image:photos.iphone14plus,condition:'Buena',battery:'87%',included:'Cable Lightning'},
  {name:'iPad Pro 11” M2',brand:'Apple',tag:'Tu estudio, donde quieras',spec:'256 GB · Wi-Fi · Gris espacial',price:'$13,990',category:'iPad',image:photos.ipadPro,condition:'Excelente',battery:'Funcional',included:'Cable y adaptador USB-C'},
  {name:'iPad Air M2',brand:'Apple',tag:'Ligero para llevar. Grande para crear.',spec:'128 GB · Wi-Fi · 11 pulgadas',price:'$10,490',category:'iPad',image:photos.ipadAir,condition:'Muy buena',battery:'Funcional',included:'Cable y adaptador USB-C'},
  {name:'iPad 10ª gen · Azul',brand:'Apple',tag:'Clases, ideas y todo lo demás',spec:'64 GB · Wi-Fi · 10.9 pulgadas',price:'$6,490',category:'iPad',image:photos.ipadBlue,condition:'Excelente',battery:'Funcional',included:'Cable y adaptador USB-C'},
  {name:'iPad 10ª gen · Rosa',brand:'Apple',tag:'Un espacio para tus ideas',spec:'256 GB · Wi-Fi · 10.9 pulgadas',price:'$7,990',category:'iPad',image:photos.ipadPink,condition:'Buena',battery:'Funcional',included:'Cable y adaptador USB-C'},
];
products.forEach(item => {
  item.condition ||= 'Muy buena';
  item.battery ||= item.category === 'iPhone' ? '92%' : 'Funcional';
  item.included ||= item.category === 'iPhone' ? 'Cable USB-C' : 'Cargador';
});
const themes: Record<string, DataRecord> = {
  premium:{eyebrow:'GRANDES EQUIPOS. NUEVAS HISTORIAS.',title:'Tu próxima<br>gran idea<br>empieza aquí.',description:'Tecnología premium con una segunda vida. Encuentra el equipo que quieres, a un precio que hace sentido.',cta:'Encuentra tu equipo',section:'Potencia para lo que sigue.',subtitle:'Una selección para trabajar, estudiar y crear.',sell:'Tu equipo aún<br>tiene mucho que dar.',sellText:'Lo que ya no usas puede ser el comienzo de alguien más. Dale una nueva historia con STACK.'},
  catalogo:{eyebrow:'TU SIGUIENTE EQUIPO ESTÁ EN STACK',title:'El equipo correcto.<br>El precio también.',description:'Mac, laptops y más. Compara, conoce cada detalle y encuentra tecnología que va contigo.',cta:'Explorar equipos',section:'Encuentra tu próximo favorito.',subtitle:'Elige por lo que necesitas. Quédate por lo que puedes hacer.',sell:'¿Ya no lo usas?<br>Que siga haciendo más.',sellText:'Haz espacio para lo nuevo. Empieza con una cotización de tu equipo, en un solo lugar.'},
  circular:{eyebrow:'MENOS NUEVO. MÁS POSIBILIDADES.',title:'Nueva vida.<br>Misma potencia.',description:'Las buenas ideas no necesitan un equipo nuevo. Necesitan el equipo correcto. Encuéntralo en STACK.',cta:'Dale play a lo que sigue',section:'Un nuevo comienzo para tu escritorio.',subtitle:'Equipos con historia. Listos para escribir la tuya.',sell:'Cambia de equipo.<br>No de planeta.',sellText:'Tu laptop puede seguir creando, estudiando y trabajando. Hagamos que vuelva a circular.'},
  transparencia:{eyebrow:'CONOCE LO QUE COMPRAS',title:'Equipos reales.<br>Información clara.',description:'Una segunda vida empieza con confianza. Conoce el estado, las características y los detalles de tu próximo equipo.',cta:'Ver catálogo',section:'Elige con toda la información.',subtitle:'La tecnología se disfruta más cuando sabes lo que recibes.',sell:'El siguiente capítulo<br>de tu equipo empieza aquí.',sellText:'Cuéntanos sobre tu equipo. Revisamos sus características para preparar una propuesta.'},
};
let current = new URLSearchParams(location.search).get('propuesta') || 'premium';
if (!themes[current]) current = 'premium';
let filter = 'Todos';
let brandFilter = 'Todas';
let searchQuery = '';
let persistCatalogState=()=>{};
let showCatalogResults=()=>{byId('equipos').scrollIntoView();};
const icon = (name: string )=> `<i data-lucide="${name}" aria-hidden="true"></i>`;
function processIllustration(index: number) {
  const drawings = [
    '<rect x="10" y="6" width="28" height="46" rx="5"/><path d="M20 12h8m-7 34h6"/><path d="M34 31h12l13 13-15 15-13-13V34a3 3 0 0 1 3-3Z" fill="var(--diagram-surface)" stroke="var(--accent)"/><circle cx="38" cy="38" r="1.5" fill="var(--accent)" stroke="none"/>',
    '<rect x="8" y="12" width="48" height="42" rx="6"/><path d="M8 25h48M20 6v12M44 6v12"/><path d="M18 34h3m-3 10h3m7-10h2m-2 10h2"/><rect x="36" y="32" width="13" height="13" rx="3" fill="var(--diagram-surface)" stroke="var(--accent)"/><path d="m39 38 2.5 2.5 4.5-5" stroke="var(--accent)"/>',
    '<rect x="9" y="10" width="39" height="29" rx="4"/><path d="M14 34h23M9 39l-6 9a2 2 0 0 0 2 3h35"/><circle cx="46" cy="44" r="13" fill="var(--diagram-surface)" stroke="var(--accent)"/><path d="m40 44 4 4 8-9" stroke="var(--accent)"/>',
  ];
  return `<svg class="process-illustration" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${drawings[index]}</svg>`;
}
function renderIcons(){if(signal.aborted)return;window.lucide?.createIcons();}
let matchingProducts = function(){return products.filter(p=>(filter==='Todos'||p.category===filter)&&(brandFilter==='Todas'||p.brand===brandFilter)&&[p.name,p.brand,p.spec,p.category].join(' ').toLowerCase().includes(searchQuery));};
let cards = function(){return matchingProducts().map(p=>`<article class="product"><button class="product-image" data-product="${products.indexOf(p)}" aria-label="Ver ${p.name}"><img ${imageAttributes(p.image, '(max-width: 760px) 44vw, 320px')} alt="${p.name}, fotografía ilustrativa" loading="lazy"><span class="product-badge">${p.condition}</span><span class="image-arrow">${icon('arrow-up-right')}</span></button><p class="product-tag">${p.brand} · ${p.tag}</p><div class="product-title"><h3>${p.name}</h3>${icon('arrow-up-right')}</div><p class="spec">${p.spec}</p><p class="product-condition">${icon(p.category==='iPhone'?'battery-medium':'badge-check')}${p.category==='iPhone'?`Batería ${p.battery}`:'Revisión de ejemplo'}<span>Segunda vida</span></p><div class="product-bottom"><strong>${p.price}<small> MXN</small></strong><button data-product="${products.indexOf(p)}">Ver equipo ${icon('arrow-right')}</button></div></article>`).join('');};
let render = function({ entrance = false } = {}){
  const t=themes[current];document.body.dataset.theme=current;
  const tabs = [...all('.proposal-tabs [data-theme]')];
  tabs.forEach(b=>{b.setAttribute('aria-selected',String(b.dataset.theme===current));b.tabIndex=b.dataset.theme===current?0:-1;});
  query('.proposal-tabs').style.setProperty('--selected-tab', String(tabs.findIndex(b=>b.dataset.theme===current)));
  byId('page').innerHTML=`
    ${current==='catalogo'?`<form class="catalog-search"><label>${icon('search')}<input type="search" placeholder="¿Qué equipo estás buscando?" aria-label="Buscar equipo"></label><button class="primary" type="submit">Buscar ${icon('arrow-right')}</button></form>`:''}
    <section class="hero"><img class="hero-image" ${imageAttributes(current==='circular'?photos.work:current==='transparencia'?photos.desk:photos.hero)} alt="Laptop premium sobre un escritorio"><div class="hero-overlay"></div><div class="hero-copy"><p class="eyebrow">${t.eyebrow}</p><h1>${t.title}</h1><p class="hero-description">${t.description}</p><div class="hero-actions"><a class="primary" href="#equipos">${t.cta} ${icon('arrow-right')}</a><button class="secondary" data-sell>Vender mi equipo ${icon('arrow-up-right')}</button></div><div class="hero-note">${icon('sparkles')} Tecnología con más futuro.</div></div>${current==='transparencia'?`<aside class="inspection"><div class="inspection-title">Conoce cada detalle ${icon('scan-line')}</div><img ${imageAttributes(photos.laptop)} alt="Equipo de ejemplo"><dl><div><dt>Condición</dt><dd>Muy buena</dd></div><div><dt>Memoria</dt><dd>16 GB RAM</dd></div><div><dt>Almacenamiento</dt><dd>512 GB SSD</dd></div><div><dt>Incluye</dt><dd>Cargador</dd></div></dl><span>Ficha ilustrativa</span></aside>`:''}${current==='circular'?`<div class="circular-stamp">BUENA TECNOLOGÍA<br>${icon('refresh-cw')}<br>OTRA OPORTUNIDAD</div>`:''}</section>
    <section class="trust-strip"><div>${icon('badge-check')}<span>Equipos seleccionados<small>Para seguir haciendo más</small></span></div><div>${icon('clipboard-check')}<span>Condición clara<small>Clasificación A, B o C en cada ficha</small></span></div><div>${icon('user-check')}<span>Revisión en persona<small>Confirmas el equipo antes de cerrar</small></span></div></section>
    ${current==='catalogo'?`<section class="categories"><a href="#equipos" data-filter="Todos">${icon('laptop')}<span>Laptops<small>Trabajo, estudio y más</small></span>${icon('arrow-right')}</a><a href="#equipos" data-filter="Mac">${icon('command')}<span>Mac<small>Tu lado creativo</small></span>${icon('arrow-right')}</a><a href="#equipos" data-filter="Windows">${icon('monitor')}<span>Windows<small>Productividad a tu ritmo</small></span>${icon('arrow-right')}</a><button data-sell>${icon('refresh-cw')}<span>Vende tu equipo<small>Una nueva oportunidad</small></span>${icon('arrow-right')}</button></section>`:''}
    <section class="equipment section-wrap" id="equipos"><div class="section-heading"><div><h2>${t.section}</h2><p>${t.subtitle}</p></div></div><div class="filters" aria-label="Filtrar equipos">${['Todos','Mac','Windows'].map(f=>`<button data-filter="${f}" aria-pressed="${f===filter}">${f==='Todos'?'Todos los equipos':f}</button>`).join('')}<span>Selección ilustrativa</span></div><div class="product-grid">${cards()}</div><div class="empty" hidden>No encontramos equipos con ese nombre.</div></section>
    <section class="process section-wrap" id="proceso"><div class="section-heading"><div><p class="eyebrow">${current==='transparencia'?'CADA DETALLE CUENTA':'ASÍ DE SIMPLE'}</p><h2>${current==='transparencia'?'La confianza está en los detalles.':'Tu próximo equipo, sin complicarte.'}</h2></div><span class="process-intro">Una mejor forma de darle<br>continuidad a la tecnología.</span></div><div class="process-grid">${(current==='transparencia'?[['keyboard','Funcionamiento','Teclado, pantalla y conexiones. Conoce los componentes de cada equipo.'],['scan-eye','Condición visible','Una descripción clara del estado estético y los detalles del equipo.'],['file-check-2','Información completa','Características y accesorios en una ficha fácil de comparar.']]:[['search','Encuentra el tuyo','Explora equipos y elige el que mejor se adapte a lo que haces.'],['list-checks','Conoce los detalles','Consulta las características y la condición antes de decidir.'],['laptop','Empieza lo que sigue','Un equipo con otra historia, listo para ser parte de la tuya.']]).map((s,i)=>`<article><span class="step-number">0${i+1}</span>${icon(s[0])}<h3>${s[1]}</h3><p>${s[2]}</p></article>`).join('')}</div></section>
    <section class="sell-band"><img src="/assets/macbook-dark.webp" width="1728" height="912" decoding="async" alt="MacBook negra entreabierta sobre fondo oscuro, imagen de referencia" loading="lazy"><div class="sell-copy"><h2>${t.sell}</h2><p>${t.sellText}</p><button class="primary" data-sell>Vender mi equipo ${icon('arrow-up-right')}</button></div></section>
    <section class="faq section-wrap"><h2>Todo claro, desde el principio.</h2><div>${[['¿Qué significa un equipo de segunda vida?','Es un equipo que tuvo un dueño anterior y puede seguir siendo útil. Su condición y características se presentan en su ficha.'],['¿Puedo vender mi equipo a STACK?','Esta propuesta contempla un flujo de cotización. Puedes probarlo con el botón “Vender mi equipo”; en este mock no se envían datos.'],['¿Los equipos y precios están disponibles?','El inventario, los precios y las condiciones de esta propuesta son ilustrativos. La disponibilidad y las políticas finales se definirán con STACK.']].map(q=>`<details><summary>${q[0]}${icon('plus')}</summary><p>${q[1]}</p></details>`).join('')}</div></section>`;
  renderIcons();
  query('.sell-band').insertAdjacentHTML('beforebegin', `<section class="trade-in-band section-wrap" id="trade-in"><div class="trade-in-copy"><p class="eyebrow">STACK TRADE IN</p><h2>Tu Mac o iPhone.<br>A cuenta de lo que sigue.</h2><p>Tomamos tu Mac o iPhone a cuenta para que estrenes tu próximo equipo. Cotiza el tuyo, conoce su valor y paga la diferencia.</p><button class="primary" data-trade-in>Cotizar mi Trade In ${icon('arrow-right')}</button><small>El valor a cuenta se confirma después de revisar tu equipo.</small></div><div class="trade-in-media trade-motion" role="group" aria-label="Tu equipo se usa a cuenta de tu próximo equipo"><figure class="trade-motion-source"><span class="trade-device-stage"><img ${imageAttributes('/assets/trade-in-equipo-actual.png')} alt="iPhone blanco como ejemplo del equipo que entregas" loading="lazy"></span><figcaption>El que tienes</figcaption></figure><div class="trade-motion-transfer" aria-hidden="true"><div class="trade-motion-line"></div><span class="trade-motion-value"><svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17h33m-7-7 7 7-7 7M41 31H8m7-7-7 7 7 7"/></svg></span></div><figure class="trade-motion-next"><span class="trade-device-stage"><img ${imageAttributes('/assets/trade-in-equipo-siguiente.png')} alt="iPhone color vino como ejemplo del equipo que quieres" loading="lazy"></span><figcaption>El que quieres</figcaption></figure><div class="trade-motion-caption"><span>El valor de tu equipo se aplica al siguiente.</span><button type="button" data-replay-trade aria-label="Volver a ver el intercambio">${icon('rotate-ccw')}Ver intercambio</button></div></div><ol class="trade-in-steps"><li><span>1</span>Cotiza tu Mac o iPhone</li><li><span>2</span>Elige tu próximo equipo</li><li><span>3</span>Entrega el tuyo y paga la diferencia</li></ol></section>`);
  query('.hero-note').innerHTML = `${icon('arrow-right-left')} Trade In: tomamos tu Mac o iPhone a cuenta.`;
  ['iPhone','iPad'].forEach(category => {
    const button = document.createElement('button');
    button.dataset.filter = category;
    button.textContent = category;
    button.setAttribute('aria-pressed', String(filter === category));
    query('.filters > span').before(button);
  });
  if (current === 'premium') premiumContent();
  query<HTMLImageElement>('.hero-image').alt = current === 'premium' ? 'iPhones en negro, blanco, azul y vino sobre fondo blanco, imagen de referencia' : 'Equipo premium, fotografía de producto sobre fondo limpio';
  renderIcons();
  const filters = query('.filters');
  filters.insertAdjacentHTML('beforeend', `<label class="brand-filter">Marca<select id="brand-filter"><option value="Todas">Todas las marcas</option>${[...new Set(products.map(p=>p.brand))].sort().map(brand=>`<option${brandFilter===brand?' selected':''}>${brand}</option>`).join('')}</select></label>`);
  query('.empty').textContent = 'No encontramos equipos con estos filtros. Prueba otra marca o categoría.';
  query('.empty').hidden = all('.product').length > 0;
  updateResultCount();

};
const modal=byId<HTMLDialogElement>('modal');
function openModal(content: string){
  const alreadyOpen = modal.open;
  const container = byId('modal-content');
  container.innerHTML = content;
  const heading=container.querySelector('h2');if(heading){heading.id='stack-modal-title';modal.setAttribute('aria-labelledby',heading.id);}else{modal.removeAttribute('aria-labelledby');modal.setAttribute('aria-label','Información de STACK');}
  modal.showModal();
  modal.scrollTop = 0;
  renderIcons();
  if (alreadyOpen) motionUI.enter(container, { distance: 6, duration: 200 });
}
function updateProducts(searchValue = searchQuery) {
  searchQuery = searchValue;
  document.querySelectorAll<HTMLInputElement>('.catalog-search input').forEach(input=>input.value=searchQuery);
  const grid = query('.product-grid');
  grid.innerHTML = cards();
  all('.filters button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.filter===filter)));
  query('.empty').hidden = !!grid.querySelector<HTMLElement>('.product:not([hidden])')!;
  updateResultCount();
  persistCatalogState();
  renderIcons();
  motionUI.products();
}
function sell(){if(modal.open)modal.close();quoteFlow.start();}
document.addEventListener('click',e=>{
 const theme=controlTarget(e).closest<HTMLElement>('.proposal-tabs [data-theme]');if(theme && theme.dataset.theme !== current){current=theme.dataset.theme || 'premium';filter='Todos';brandFilter='Todas';searchQuery='';history.replaceState(null,'',`?propuesta=${current}`);motionUI.proposal(()=>{render();window.scrollTo({top:0,behavior:'instant'});});}
 if(controlTarget(e).closest<HTMLElement>('[data-sell]')){if(controlTarget(e).closest<HTMLElement>('#modal')){modal.close();quoteFlow.start({tradeIn:true});}else sell();}
 const tradeButton=controlTarget(e).closest<HTMLElement>('[data-trade-in]');if(tradeButton){if(modal.open)modal.close();quoteFlow.start({tradeIn:true,requestedProduct:products.find(p=>p.record?.id===tradeButton.dataset.tradeIn)?.record});}
 const f=controlTarget(e).closest<HTMLElement>('[data-filter]');if(f){filter=f.dataset.filter || 'Todos';updateProducts();}
 const p=controlTarget(e).closest<HTMLElement>('[data-product]');if(p){productDetails(products[Number(p.dataset.product)]);}
 if(controlTarget(e).closest<HTMLElement>('.close, [data-close]'))modal.close();

}, {signal});
document.addEventListener('change',e=>{if(controlTarget(e).id==='brand-filter'){brandFilter=controlTarget(e).value;updateProducts();}}, {signal});
document.addEventListener('submit',e=>{if(!controlTarget(e).matches('.catalog-search, .modal-search'))return;e.preventDefault();const q=controlTarget(e).querySelector<HTMLInputElement>('input')!.value.toLowerCase().trim();filter='Todos';updateProducts(q);if(modal.open)modal.close();showCatalogResults();}, {signal});
byId('search-toggle').addEventListener('click',()=>openModal(`<h2>Encuentra tu equipo.</h2><form class="modal-search"><label>Marca, modelo o característica<input autofocus type="search" placeholder="Mac, Core i5, 16 GB..." required></label><button class="primary">Buscar ${icon('search')}</button></form>`), {signal});
byId('menu-toggle').addEventListener('click',()=>{const header=query('.site-header');header.classList.toggle('menu-open');byId('menu-toggle').setAttribute('aria-expanded',String(header.classList.contains('menu-open')));}, {signal});
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&query('.site-header').classList.contains('menu-open')){query('.site-header').classList.remove('menu-open');byId('menu-toggle').setAttribute('aria-expanded','false');byId('menu-toggle').focus();}},{signal});
query('nav').addEventListener('click',()=>{query('.site-header').classList.remove('menu-open');byId('menu-toggle').setAttribute('aria-expanded',String('false'));}, {signal});
modal.addEventListener('click',e=>{if(e.target===modal){const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)modal.close();}}, {signal});
query('.proposal-tabs').addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();const buttons=[...all('.proposal-tabs [data-theme]')];const index=buttons.findIndex(b=>b.dataset.theme===current);const next=buttons[(index+(e.key==='ArrowRight'?1:3))%4];next.click();next.focus();}, {signal});
render({ entrance: true });


// ---- Cotizador ----
const quoteFlow = initializeCustomerFlow(StackService,()=>StackMVP.ready,()=>StackMVP.refresh(),StackAnalytics.track,signal,motionUI,StackAnalytics.protectPrivateView);


// ---- Dashboard ----
const StackAdmin = (() => {
  const C=StackCore,e=C.escape,root=byId('admin-page');
  const promotionsAdmin=createPromotionsAdmin({service:StackService,inventory:()=>data?.inventario||[],imageURL:(src:string)=>/^\/?assets\//.test(src||'')?'/'+src.replace(/^\//,''):src,rerender:()=>{void render(true);}});
  promotionsAdmin.attach(root,signal);
  const activityState: ActivityState = {period:'7',category:'Todas',limit:12};
  function refreshActivity(){if(!data)return;const section=root.querySelector('.activity-dashboard');if(section)section.outerHTML=renderActivityDashboard(data,activityState,StackService.mode()==='local',StackAnalytics.failures());}
  const calendarState: CalendarState = {month:mexicoDate().slice(0,7),day:mexicoDate(),status:'Todas',view:'list',appointmentId:null,search:''};
  function refreshCalendar(keepSearch=false){
    if(!data)return;
    if(calendarState.appointmentId&&data.citas.some(c=>c.id===calendarState.appointmentId&&c.cotizacion_id)){void render();return;}
    const calendar=root.querySelector('.appointment-calendar');if(!calendar)return;
    const html=renderAppointmentCalendar(data,calendarState,busy);
    if(!keepSearch){calendar.outerHTML=html;return;}
    const template=document.createElement('template');template.innerHTML=html;
    for(const selector of ['.week-list','.week-scroll','.week-count','.week-footer']){const current=calendar.querySelector(selector),next=template.content.querySelector(selector);if(current&&next)current.replaceWith(next);}
  }
  let closingOperation: {appointmentId?:string;quoteId?:string}|null=null,closingReason='';
  let deletingInventoryId:string|null=null,deleteInventoryAll=false,quickSaleId:string|null=null,photosId:string|null=null,photosDraft:string[]=[],photosStatus='';
  let saleAppointmentId:string|null=null,saleQuoteId:string|null=null;
  let inventoryStatus='',inventoryOrder:InventoryOrder='priority',inventoryQuery='';
  let deletingAppointmentId: string | null=null,inventoryNavigationId: string | null=null;
  let scheduleDraft: DataRecord | null=null,scheduleSlots: string[]=[],scheduleLoading=false,scheduleVersion=0;
  let lastPath='',intentHash='',opKind='Todas',invFilter:InventoryFilter='Todos';
  let data: LocalDatabase | null=null,error='',notice='',edit: string | null=null,parsed: CSVData | null=null,mapping: Record<string,string>={},busy=false,importMode='precios',lastTab='',inventoryView='venta';
  let masterDraft:ReturnType<typeof prepareMasterCSV>|null=null,masterSummary:DataRecord|null=null,masterOffset=0;
  let priceRows:DataRecord[]=[],priceQuery='',priceFamily='',pricePage=0,priceMore=false,priceKey='';
  let quoteSearch='',quoteFilter='Todas',quoteFocus:string|null=null,finishingQuoteId:string|null=null;
  const requestEdits:Record<string,DataRecord>={};
  const field=(name: string,label: string,value: unknown='',type='text',extra='')=>`<label class="quote-field">${label}<input name="${name}" type="${type}" value="${e(value)}" ${extra}></label>`;
  const select=(name: string,label: string,values: string[],current='')=>`<label class="quote-field">${label}<select name="${name}">${values.map(v=>`<option value="${e(v)}" ${v===current?'selected':''}>${e(name==='estado_cita'&&v==='Agendada'?'Confirmada':v)}</option>`).join('')}</select></label>`;
  const table=(headers: string[],rows: string[])=>rows.length?`<div class="admin-table-wrap"><table class="admin-table"><thead><tr>${headers.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`:'<div class="admin-empty">Todavía no hay registros en esta sección.</div>';
  const row=(values: unknown[])=>`<tr>${values.map(v=>`<td>${v}</td>`).join('')}</tr>`;
  const tabs=[['hoy','Hoy'],['operaciones','Operaciones'],['operacion','Operación'],['inicio','Inicio'],['inventario','Inventario'],['precios','Precios para cotización'],['cotizaciones','Cotizaciones'],['citas','Citas'],['configuracion','Configuración'],['eventos','Eventos'],['promociones','Promociones']];
  function home(){return `${kpis()}${renderAdminAttention(data!,true,busy)}<div class="admin-tools"><a class="primary" href="#admin/cotizaciones">Atender solicitudes</a><a class="secondary" href="#admin/citas">Abrir agenda</a><a class="secondary" href="#admin/inventario">Ver inventario</a></div>${renderCustomerOpinions(data!.eventos_analitica)}`;}
  function badge(raw: unknown){const value=String(raw || 'Pendiente');const style=['A','Vendido','Aceptada','Visita confirmada','En revisión','En trato','Revisión autorizada','Asistió','Compra concretada','Completada'].includes(value)?'good':['B','Agendada'].includes(value)?'blue':['C','Apartado','Pendiente'].includes(value)?'warn':['Rechazada','No asistió','Compra no concretada','Cancelada'].includes(value)?'bad':'';return `<span class="dash-badge ${style}">${e(value||'Pendiente')}</span>`;}
  const dateKey=(value: string | number | Date | null | undefined)=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value instanceof Date ? value.getTime() : value || Date.now()));
  const daysInStock=(item:DataRecord)=>inventoryAge(item);
  function ageChip(i: DataRecord){
    if(!['Stock','Apartado'].includes(i.estado))return '';
    const days=daysInStock(i);if(days===null)return '';
    const level=inventoryAgeLevel(days);
    const name={fresh:'Verde',late:'Amarillo',stale:'Rojo'}[level];
    const label=days===0?'Hoy':days===1?'1 día':days<60?`${days} días`:`${Math.floor(days/30)} meses`;
    const title=`Comprado el ${new Date(`${String(i.fecha_compra).slice(0,10)}T12:00:00-06:00`).toLocaleDateString('es-MX',{day:'numeric',month:'long'})} · ${days} días en inventario${i.costo?` · capital parado ${C.money(i.costo)}`:''}`;
    return `<span class="age-chip is-${level}" title="${e(title)}"><i aria-hidden="true"></i>${label}<span class="age-name">${name}</span></span>`;
  }
  function soldInventory(snapshot: LocalDatabase){
    const sold=snapshot.inventario.filter(i=>!i.eliminado_en&&i.estado==='Vendido').sort((a,b)=>Date.parse(b.fecha_venta||'')-Date.parse(a.fecha_venta||''));
    if(!sold.length)return '<div class="admin-empty">Todavía no hay equipos vendidos. Aparecerán aquí al marcar un equipo como Vendido con sus datos de venta.</div>';
    const revenue=sold.reduce((sum,i)=>sum+Number(i.precio_final_venta||0),0),profit=sold.reduce((sum,i)=>sum+Number(i.utilidad_calculada||0),0);
    const withMargin=sold.filter(i=>i.margen_calculado!=null&&Number.isFinite(Number(i.margen_calculado))),withDays=sold.filter(i=>i.dias_en_inventario!=null&&Number.isFinite(Number(i.dias_en_inventario)));
    const stats=[['Vendidos',String(sold.length)],['Ingresos',C.money(revenue)],['Utilidad',C.money(profit)],['Margen promedio',withMargin.length?(withMargin.reduce((sum,i)=>sum+Number(i.margen_calculado),0)/withMargin.length).toFixed(1)+'%':'—'],['Rotación promedio',withDays.length?`${Math.round(withDays.reduce((sum,i)=>sum+Number(i.dias_en_inventario),0)/withDays.length)} días`:'—']];
    const day=(value: string)=>value?new Date(value).toLocaleDateString('es-MX',{timeZone:'America/Mexico_City',day:'numeric',month:'short',year:'numeric'}):'Sin fecha';
    return `<dl class="sold-summary" data-sold-view aria-label="Resumen de ventas">${stats.map(([label,value])=>`<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>${table(['Equipo','Condición','Venta','Precio de venta','Utilidad','Acciones'],sold.map(i=>row([thumbCell(i),e(i.clasificacion),`${day(i.fecha_venta)}<small>${e([i.comprador,i.forma_pago_venta].filter(Boolean).join(' · ')||'Sin comprador registrado')}</small>`,C.money(i.precio_final_venta||0),`${C.money(i.utilidad_calculada||0)}<small>${Number(i.margen_calculado||0).toFixed(1)}% margen · ${i.dias_en_inventario??0} días en inventario</small>`,`<button data-edit="${i.id}">Ver / editar</button> · <button type="button" data-undo-sale="${e(i.id)}" ${busy?'disabled':''}>Anular venta</button>`])))}`;
  }
  function kpis(){const snapshot=data;if(!snapshot)return '';if(!data)return ''; const now=Date.now(),stock=snapshot.inventario.filter(i=>!i.eliminado_en&&i.estado==='Stock'),sold=snapshot.inventario.filter(i=>i.estado==='Vendido'),recent=sold.filter(i=>Date.parse(i.fecha_venta)>=now-7*86400000&&Date.parse(i.fecha_venta)<=now),pending=snapshot.cotizaciones_leads.filter(q=>quoteDisplayStatus(q)==='Pendiente'),today=snapshot.citas.filter(c=>c.fecha_hora&&dateKey(c.fecha_hora)===dateKey(now)&&!c.es_bloqueo&&['Pendiente de confirmación','Agendada','Asistió'].includes(c.estado_cita)),margins=sold.filter(i=>i.margen_calculado!=null&&Number.isFinite(Number(i.margen_calculado)));const rows=[['Equipos en stock',stock.length,`${snapshot.inventario.filter(i=>!i.eliminado_en&&i.estado==='Apartado').length} apartados${(()=>{const stale=snapshot.inventario.filter(i=>!i.eliminado_en&&['Stock','Apartado'].includes(i.estado)&&(daysInStock(i)??0)>=18).length;return stale?` · ${stale} con 18 días o más`:'';})()}`],['Ventas últimos 7 días',C.money(recent.reduce((s,i)=>s+Number(i.precio_final_venta||0),0)),`${recent.length} equipos vendidos`],['Cotizaciones pendientes',pending.length,`${pending.filter(q=>q.vigencia_hasta&&Date.parse(q.vigencia_hasta)<now).length} con oferta vencida`],['Citas de hoy',today.length,'Hora de Ciudad de México'],['Margen promedio',margins.length?(margins.reduce((s,i)=>s+Number(i.margen_calculado),0)/margins.length).toFixed(1)+'%':'—',margins.length?`${margins.length} ventas con margen registrado`:'Sin ventas con margen registrado']];return `<dl class="dashboard-kpis" aria-label="Resumen operativo">${rows.map(([label,value,note])=>`<div class="dashboard-kpi"><dt>${label}</dt><dd>${value}</dd><p>${note}</p></div>`).join('')}</dl>`;}
  function inventory(){const snapshot=data;if(!snapshot)return '';if(!data)return '';
    if(parsed&&importMode==='stock')return stockImport();
    if(edit){const item=snapshot.inventario.find(i=>i.id===edit);if(item?.eliminado_en)return `<h2>${e(item.modelo)} · ${e(item.sku)}</h2><p>Equipo eliminado. Registro conservado para el historial.</p><button type="button" class="secondary" data-cancel>Volver al inventario</button>`;return itemForm(edit==='new'?{}:item||{})+(item?.id?recommendationsForm(item):'');}
    const rows=selectAdminInventory(snapshot.inventario,inventoryStatus,inventoryOrder,inventoryQuery);
    return `<div class="admin-tools"><button class="primary" data-new>Dar de alta equipo</button><details class="row-more"><summary>Más acciones</summary><label class="upload-button">Importar stock CSV<input id="stock-csv" type="file" accept=".csv,text/csv"></label></details><div class="admin-segment" role="group" aria-label="Vista del inventario"><button type="button" data-inv-view="venta" aria-pressed="${inventoryView==='venta'}">En venta <span>${rows.length}</span></button><button type="button" data-inv-view="vendidos" aria-pressed="${inventoryView==='vendidos'}">Vendidos <span>${snapshot.inventario.filter(i=>!i.eliminado_en&&i.estado==='Vendido').length}</span></button></div></div>${inventoryView==='vendidos'?'':`<div class="admin-inventory-filters"><label class="quote-field">Estado<select data-inventory-status><option value="">Todos los equipos</option>${['Stock','Apartado'].map(v=>`<option value="${v}" ${inventoryStatus===v?'selected':''}>${v==='Stock'?'Disponibles':'Apartados'}</option>`).join('')}</select></label><label class="quote-field">Ordenar por<select data-inventory-order>${([['priority','Prioridad: rojos primero'],['green','Verdes primero'],['yellow','Amarillos primero'],['price-desc','Mayor precio'],['price-asc','Menor precio']] as const).map(([v,label])=>`<option value="${v}" ${inventoryOrder===v?'selected':''}>${label}</option>`).join('')}</select></label><p>Verde: 0–10 días · Amarillo: 11–17 · Rojo: 18 o más. Sin fecha, al final.</p></div>`}<div data-inventory-results>${inventoryView==='vendidos'?soldInventory(snapshot):table(['Equipo','Condición','Estado','Precio de venta','Acciones'],rows.map(i=>row([thumbCell(i),e(i.clasificacion),`${e(i.estado)}<small>${isInventoryPublished(i)?'Visible':'Oculto'}</small>${ageChip(i)}`,C.money(i.precio_publicacion),`<div class="inventory-row-actions"><button type="button" class="row-sell" data-quick-sale="${e(i.id)}" ${busy?'disabled':''}>Registrar venta</button><button data-edit="${e(i.id)}">Editar</button><details class="row-more"><summary>Más acciones</summary><button data-copy="${e(i.id)}">Crear equipo similar</button><button type="button" data-inventory-visibility="${e(i.id)}" ${busy?'disabled':''}>${isInventoryPublished(i)?'Ocultar del catálogo':'Mostrar en catálogo'}</button></details></div>`])))}</div><p class="fine-print">El SKU se genera al guardar. Los datos de compra y rentabilidad son privados.</p>`;
  }
  function stockImport(){const csvSnapshot=parsed;if(!csvSnapshot)return ''; return `<h2>Importar únicamente stock vigente</h2><p class="admin-intro">Relaciona las columnas de tu archivo. Si incluye una columna de estado, se importan solo las filas Stock. Los SKU se generan al dar de alta; no se migran ventas históricas.</p><form id="stock-import-form" class="admin-form"><div class="quote-fields">${['marca','familia','modelo','clasificacion','precio_publicacion','costo','fecha_compra'].map(k=>select(k,k.replaceAll('_',' '),csvSnapshot.headers,k)).join('')}${['estado','capacidad','imagen'].map(k=>select(k,k+' (opcional)',['',...csvSnapshot.headers],csvSnapshot.headers.includes(k)?k:'')).join('')}</div><p>${csvSnapshot.rows.length} filas detectadas. Las fotos pueden separarse por |.</p><div class="csv-preview">${table(csvSnapshot.headers,csvSnapshot.rows.slice(0,5).map(r=>row(csvSnapshot.headers.map(h=>e(r[h])))))}</div><div class="offer-actions"><button class="primary">Validar e importar stock</button><button type="button" class="secondary" data-cancel-import>Cancelar importación</button></div></form>`;}
  function itemForm(item: DataRecord){
    const snapshot=data;if(!snapshot)return '';const s=item.especificaciones||{};
    const requirement=(required:boolean)=>`<span class="equipment-requirement ${required?'is-required':''}">${required?'Obligatorio':'Opcional'}</span>`;
    const saleFields=['precio_final_venta','comprador','forma_pago_venta','fecha_venta'];
    const field=(name:string,label:string,value:unknown='',type='text',extra='')=>{
      const sale=saleFields.includes(name),required=/\brequired\b/.test(extra)||(sale&&item.estado==='Vendido');
      return `<label class="quote-field"><span class="equipment-field-label"><span>${label}</span>${requirement(required)}</span><input name="${name}" aria-label="${e(label)}" type="${type}" value="${e(value)}" ${extra} ${sale?'data-sale-required':''} ${required&&!/\brequired\b/.test(extra)?'required':''}></label>`;
    };
    const select=(name:string,label:string,values:string[],current='')=>{
      const sale=saleFields.includes(name),required=['familia','clasificacion','estado'].includes(name)||(sale&&item.estado==='Vendido');
      return `<label class="quote-field"><span class="equipment-field-label"><span>${label}</span>${requirement(required)}</span><select name="${name}" aria-label="${e(label)}" ${required?'required':''} ${sale?'data-sale-required':''}>${values.map(v=>`<option value="${e(v)}" ${v===current?'selected':''}>${e(v)}</option>`).join('')}</select></label>`;
    };
    const section=(title:string,hint:string,body:string,open=false)=>`<details class="equipment-section" ${open?'open':''}><summary><span><strong>${title}</strong><small>${hint}</small></span><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg></summary><div class="equipment-section-body">${body}</div></details>`;
    return `<form class="admin-form equipment-editor" id="inventory-form">
      <div class="equipment-editor-heading"><div><h2 tabindex="-1">${item.id?'Editar equipo':'Agregar equipo'}</h2><p>${item.id?`${e(item.marca)} <a href="${isInventoryPublished(item)?`${demo||location.protocol==='file:'?'#equipo/':'/equipos/'}${e(C.slug(item.modelo))}-${e(item.sku.toLowerCase())}`:'#admin/inventario'}" ${isInventoryPublished(item)?'':`data-hidden-inventory="${e(item.id)}"`}>${e(item.modelo)} · ${e(item.sku)}</a>`:'Completa los campos obligatorios. Los opcionales pueden esperar.'}</p></div><button type="button" class="equipment-back" data-cancel>Volver al inventario</button></div>
      <section class="equipment-essential" aria-label="Datos principales"><div class="quote-fields">
        ${field('marca','Marca',item.marca,'text','required maxlength="100"')}${select('familia','Tipo de equipo',Object.keys(snapshot.config.familias),item.familia)}
        ${field('modelo','Modelo',item.modelo,'text','required maxlength="200"')}${select('clasificacion','Condición (A, B o C)',['A','B','C'],item.clasificacion)}
        ${field('precio_publicacion','Precio de venta (MXN)',item.precio_publicacion,'number','required min="1" step="0.01"')}${select('estado','Disponibilidad',item.estado==='Vendido'?['Vendido']:['Stock','Apartado'],item.estado)}
      </div></section>
      ${section('Características y estado físico','Color, capacidad, batería y detalles del equipo',`<div class="quote-fields">${field('color','Color',s.color)}${field('capacidad','Capacidad de almacenamiento',s.capacidad)}${field('bateria_porcentaje','Salud de batería (%)',item.bateria_porcentaje,'number','min="0" max="100"')}${field('estetica_score','Estado estético (1 a 100)',item.estetica_score??100,'number','min="1" max="100" required')}${field('descripcion_estetica','Marcas de uso o detalles',item.descripcion_estetica)}${field('resumen','Resumen de características',s.resumen)}${field('ram','Memoria RAM',s.ram)}${field('procesador','Procesador',s.procesador)}${field('bateria_ciclos','Ciclos de batería',item.bateria_ciclos,'number','min="0"')}${field('subfamilia','Variante o subfamilia',item.subfamilia)}</div>`)}
      ${section('Fotos y publicación',`${(item.imagenes||[]).length} de 5 fotos · Garantía, accesorios y visibilidad`, `<label class="upload-button">Seleccionar fotos ${requirement(false)}<input id="inventory-photos" type="file" accept="image/jpeg,image/png,image/webp" multiple></label><p class="admin-status" id="upload-status" role="status"></p><p class="equipment-help">Hasta 5 imágenes: cuatro del equipo y una promocional.</p><details class="equipment-photo-links"><summary>Agregar o revisar enlaces de fotos</summary><label class="quote-field"><span class="equipment-field-label"><span>Un enlace por línea</span>${requirement(false)}</span><textarea name="imagenes" aria-label="Un enlace por línea">${e((item.imagenes||[]).join('\n'))}</textarea></label><p class="equipment-help">Usa enlaces HTTPS o rutas assets/ para las imágenes de prueba.</p></details><div class="quote-fields">${field('garantia','Garantía para el cliente',item.garantia)}${field('accesorios','Accesorios incluidos (separados por coma)',(item.accesorios_incluidos||[]).join(', '))}${field('etiqueta_comercial','Etiqueta del catálogo',item.etiqueta_comercial)}</div><div class="equipment-options"><label class="quote-check"><input type="checkbox" name="destacado" ${item.destacado?'checked':''}>Destacar en la página de inicio ${requirement(false)}</label><label class="quote-check"><input type="checkbox" name="mostrar_vendido" ${item.mostrar_vendido?'checked':''}>Mantener visible cuando se venda ${requirement(false)}</label></div>`)}
      ${section('Compra y control interno','Costo y fecha de compra requeridos · Datos privados',`<p class="equipment-help">Estos datos son para STACK y no se muestran en el catálogo.</p><div class="quote-fields">${field('costo','Costo de compra (MXN)',item.costo,'number','required min="0" step="0.01"')}${field('fecha_compra','Fecha de compra',item.fecha_compra,'date','required')}${field('precio_minimo','Precio mínimo aceptable (MXN)',item.precio_minimo,'number','min="0" step="0.01"')}${select('forma_pago_compra','Cómo se pagó',['Efectivo','Transferencia','Trade-In'],item.forma_pago_compra)}${field('proveedor_origen','A quién se compró',item.proveedor_origen)}${field('origen','Origen del equipo',item.origen)}${field('imei','IMEI',item.imei)}${field('numero_serie','Número de serie',item.numero_serie)}</div>`)}
      <section class="equipment-sale" ${item.estado==='Vendido'?'':'hidden'} aria-label="Datos de venta"><h3>Datos de la venta</h3><p class="equipment-help">Completa estos datos al marcar el equipo como vendido.</p><div class="quote-fields">${field('precio_final_venta','Precio final (MXN)',item.precio_final_venta,'number','min="1" step="0.01"')}${field('comprador','Comprador',item.comprador)}${select('forma_pago_venta','Cómo pagó el cliente',['Efectivo','Transferencia','Trade-In'],item.forma_pago_venta)}${field('fecha_venta','Fecha de venta',item.fecha_venta?.slice(0,10),'date')}</div></section>
      <div class="equipment-save"><p>${item.id?'Los cambios se aplican al guardar o al eliminar.':'Los cambios se aplican al guardar.'}</p><div class="equipment-save-actions"><button class="primary" ${busy?'disabled':''}>${item.id?'Guardar cambios':'Agregar equipo'}</button>${item.id?`<button type="button" class="primary appointment-delete-confirm" data-delete-inventory="${e(item.id)}" ${busy?'disabled':''}>Eliminar equipo</button>`:''}</div></div>
    </form>`;
  }
  function recommendationsForm(item:DataRecord){
    if(!data)return '';const settings=data.config.recomendaciones?.[item.id]||defaultRecommendations;
    const options=data.inventario.filter(i=>i.id!==item.id&&!i.eliminado_en&&i.estado==='Stock'&&isInventoryPublished(i));
    return `<form class="admin-form recommendation-editor" id="recommendations-form" data-recommendation-product="${e(item.id)}"><h2>Recomendaciones en la ficha</h2><p>Elige qué equipos verá el cliente debajo de este producto.</p><label class="quote-field">Qué mostrar<select name="recommendation_mode">${([['related','Automático · Equipos relacionados'],['manual','Manual · Solo los que elija'],['promotion','Promover inventario · Amarillos y rojos'],['hidden','No mostrar recomendaciones']] as const).map(([value,label])=>`<option value="${value}" ${settings.mode===value?'selected':''}>${label}</option>`).join('')}</select></label><div data-rec-manual ${settings.mode==='manual'?'':'hidden'}><p class="quote-help">Hasta tres equipos, en este orden. Los espacios vacíos no se completan automáticamente.</p><div class="quote-fields">${[0,1,2].map(index=>`<label class="quote-field">Equipo ${index+1}<select name="recommendation_${index}"><option value="">Sin equipo</option>${options.map(i=>`<option value="${e(i.id)}" ${settings.productIds[index]===i.id?'selected':''}>${e(i.modelo)} · ${e(i.sku)}</option>`).join('')}${settings.productIds[index]&&!options.some(i=>i.id===settings.productIds[index])?`<option value="${e(settings.productIds[index])}" selected>Equipo no disponible (no se muestra al cliente)</option>`:''}</select></label>`).join('')}</div></div><div data-rec-promotion ${settings.mode==='promotion'?'':'hidden'}><p class="quote-help">Prioriza rojos (18 días o más) y después amarillos (11–17), desde su entrada al inventario. Los verdes tienen 0–10 días. Los colores solo se muestran en administración.</p><label class="quote-check"><input type="checkbox" name="recommendation_other" ${settings.otherCategories?'checked':''}>Incluir también equipos de otras categorías</label></div><button class="primary" ${busy?'disabled':''}>Guardar recomendaciones</button></form>`;
  }
  root.addEventListener('change',event=>{
    const target=controlTarget(event);if(target.name!=='recommendation_mode')return;
    const manual=root.querySelector<HTMLElement>('[data-rec-manual]'),promotion=root.querySelector<HTMLElement>('[data-rec-promotion]');
    if(manual)manual.hidden=target.value!=='manual';if(promotion)promotion.hidden=target.value!=='promotion';
  },{signal});
  function prices(){
    if(!data)return '';
    const preview=masterDraft;
    if(preview)return `<section class="catalog-import"><h2>Revisar importación STACK_MASTER</h2><p>${preview.total.toLocaleString('es-MX')} filas leídas · ${preview.rows.length.toLocaleString('es-MX')} referencias con Efectivo positivo · ${preview.excluded.length.toLocaleString('es-MX')} excluidas.</p><p>${masterSummary?`${masterSummary.nuevos} nuevas · ${masterSummary.actualizados} actualizaciones`:'No se pudo calcular el resumen. Vuelve a seleccionar el archivo.'} · ${preview.rows.filter(r=>r.requiere_revision).length} para valoración por un asesor.</p><p>La oferta usa el promedio de Efectivo de productos comparables + ${C.money(data.config.diferencia_cex)} de ajuste STACK. Vale se conserva como referencia y no cambia la fórmula de Trade-In.</p>${table(['Producto','Categoría','Efectivo','Venta de referencia','Tratamiento'],preview.rows.slice(0,10).map(r=>row([e(r.modelo),e(r.familia),C.money(r.precio_referencia),C.money(r.precio_venta_estimado),r.requiere_revision?'Valoración por asesor':'Referencia para estimados'])))}<details><summary>Filas excluidas (${preview.excluded.length})</summary><p>Se muestran las primeras 100. Las referencias con Efectivo cero no se importan.</p>${preview.excluded.slice(0,100).map(r=>`<p>Fila ${r.line}: ${e(r.reason)}</p>`).join('')}</details><form id="master-import-form"><p role="status" id="master-progress">${masterOffset?`${masterOffset} referencias ya guardadas. Puedes continuar desde aquí.`:''}</p><div class="offer-actions"><button class="primary" ${busy||!masterSummary||!preview.rows.length?'disabled':''}>${masterOffset?'Continuar importación':'Confirmar e importar referencias'}</button><button type="button" class="secondary" data-cancel-master ${busy?'disabled':''}>Volver sin importar más</button></div></form></section>`;
    if(parsed)return `<form id="csv-form" class="admin-form"><h2>Relacionar columnas del CSV</h2><div class="quote-fields">${['marca','modelo','capacidad','clasificacion','precio_referencia'].map(k=>select(k,k.replaceAll('_',' '),parsed!.headers,mapping[k]||k)).join('')}</div><p>${parsed.rows.length} filas detectadas.</p><button class="primary" ${busy?'disabled':''}>Validar e importar</button><button type="button" class="secondary" data-cancel-import>Cancelar importación</button></form>`;
    return `<p class="admin-intro">Importa STACK_MASTER o un CSV de referencias. Se excluyen los importes Efectivo en cero. Los productos ambiguos se valoran con un asesor.</p><label class="upload-button">Importar precios CSV<input id="prices-csv" type="file" accept=".csv,text/csv"></label><form id="price-search-form" class="admin-tools admin-filterbar"><label><span>Buscar equipo</span><input name="q" type="search" aria-label="Buscar referencias" placeholder="Modelo, capacidad o variante" value="${e(priceQuery)}"></label><label><span>Tipo de equipo</span><select name="familia" aria-label="Filtrar referencias por categoría"><option value="">Todos los equipos</option>${customerEquipmentFamilies.map(f=>`<option ${priceFamily===f?'selected':''}>${e(f)}</option>`).join('')}</select></label><button class="secondary">Buscar</button></form><p>Oferta: promedio de Efectivo + ${C.money(data.config.diferencia_cex)}. Si falta la capacidad exacta, se identifica como estimado por productos similares.</p>${table(['Producto y variante','Categoría','Efectivo','Vale','Venta de referencia','Origen'],priceRows.map(r=>row([`${e(r.modelo)}<small>${e(r.box_id)}</small>`,`${e(r.familia)}${r.requiere_revision?'<small>Valoración por asesor</small>':''}`,C.money(r.precio_referencia),C.money(r.precio_vale),C.money(r.precio_venta_estimado),`${e(r.fecha_extraccion)}<small>STACK_MASTER</small>`])))}<div class="offer-actions"><button type="button" class="secondary" data-price-page="-1" ${pricePage===0?'disabled':''}>Anterior</button><span>Página ${pricePage+1}</span><button type="button" class="secondary" data-price-page="1" ${priceMore?'':'disabled'}>Siguiente</button></div><details><summary>Referencias anteriores (${data.precios_referencia.length})</summary>${table(['Marca','Modelo','Capacidad','Condición','Referencia'],data.precios_referencia.map(r=>row([e(r.marca),e(r.modelo),e(r.capacidad),e(r.clasificacion),C.money(r.precio_referencia)])))}</details>`;
  }
  function operationDetails(q:DataRecord,snapshot:LocalDatabase){
    const item=snapshot.inventario.find(i=>i.id===q.inventario_id);
    return q.tipo_operacion==='Trade-In'?`<div class="request-equipment"><div><small>Equipo que entrega el cliente</small><strong>${e(q.equipo_modelo)}</strong></div><div><small>Equipo que entrega STACK</small><strong>${e(item?.modelo||'Sin equipo seleccionado')}</strong><span>${e(item?.sku||'')}</span></div></div>`:'';
  }
  function requestVisitForm(q:DataRecord,snapshot:LocalDatabase){
    const c=snapshot.citas.filter(c=>c.cotizacion_id===q.id).sort((a,b)=>Date.parse(b.fecha_hora)-Date.parse(a.fecha_hora))[0];
    if(['Compra concretada','Compra no concretada'].includes(q.resultado_operacion))return '';
    const edits=requestEdits[q.id]||{};
    const pending=!c||c.estado_cita==='Pendiente de confirmación'||!quoteReadyForAppointment(q);
    const current=edits.estado_cita||(c?.estado_cita==='Pendiente de confirmación'?'Agendada':c?.estado_cita||'Agendada');
    const inactive=['Cancelada','No asistió'].includes(c?.estado_cita);
    const statuses=inactive?[current]:[...new Set([current,...(c&&Date.parse(c.fecha_hora)<=Date.now()?['Asistió','No asistió']:['Agendada']),'Cancelada'])];
    return `<section class="request-visit"><h3>Visita y contacto</h3><p>${inactive?'Esta visita está cerrada. La información y cualquier nota se conservan aquí.':pending?'Al aceptar, confirmas la visita y autorizas la revisión del equipo en un solo paso. Puedes ajustar los datos antes.':c?.estado_cita==='Asistió'?'Asistencia registrada. Continúa con la revisión del equipo en esta ficha.':'La visita ya está confirmada. Guarda aquí cualquier cambio de horario, contacto o asistencia.'}</p><form id="request-visit-form" data-request-quote="${e(q.id)}" class="admin-form"><input type="hidden" name="cita_id" value="${e(c?.id||'')}"><div class="quote-fields">${field('cliente_nombre','Nombre del cliente',edits.cliente_nombre||c?.cliente_nombre||q.cliente_nombre,'text','required maxlength="100"')}${field('cliente_whatsapp','WhatsApp',edits.cliente_whatsapp||c?.cliente_whatsapp||q.cliente_whatsapp,'tel','required maxlength="22"')}${field('fecha','Día de la visita',edits.fecha||(c?mexicoDate(c.fecha_hora):mexicoDate()),'date','required')}${field('horario','Hora de la visita',edits.horario||(c?appointmentTime(c.fecha_hora):''),'time','required step="60"')}${select('lugar','Lugar',snapshot.config.lugares,edits.lugar||c?.lugar||snapshot.config.lugares[0])}${select('estado_cita','Estado de la visita',statuses,current)}</div>${renderReservationDecision(snapshot,q.inventario_id,c?.id,q.id,!['Cancelada','No asistió'].includes(current))}<label class="quote-field" data-state-reason ${['Cancelada','No asistió'].includes(current)?'':'hidden'}>Motivo del cambio (opcional)<textarea name="motivo_estado" maxlength="500" ${['Cancelada','No asistió'].includes(current)?'':'disabled'}>${e(edits.motivo_estado??c?.motivo_estado??'')}</textarea></label><div class="request-save"><p>Los cambios se aplican al guardar. El horario se valida en ese momento.</p><button class="primary" ${busy?'disabled':''}>${pending?'Aceptar y confirmar visita':'Guardar cambios de la visita'}</button></div></form></section>`;
  }
  function quoteNextStep(q:DataRecord,snapshot:LocalDatabase) {
    if(q.resultado_operacion==='Compra concretada')return 'Compra concretada. Consulta los datos de la operación.';
    if(q.resultado_operacion==='Compra no concretada')return 'Operación cerrada. Puedes volver a contactar al cliente por WhatsApp.';
    const appointment=snapshot.citas.filter(c=>c.cotizacion_id===q.id).sort((a,b)=>Date.parse(b.created_at||b.fecha_hora)-Date.parse(a.created_at||a.fecha_hora))[0];
    if(appointment&&['Cancelada','No asistió'].includes(appointment.estado_cita))return 'Visita cerrada. Conservamos los datos y el historial de la solicitud.';
    if(q.monto_oferta_final==null)return 'Puedes registrar la operación y capturar el importe acordado en la misma ventana. La revisión y la asistencia son independientes.';
    if(q.tipo_operacion==='Trade-In'&&!q.trade_in_aprobado_en)return 'Confirma el equipo apartado para registrar el Trade-In. La asistencia se registra por separado.';
    return `Importes listos. Puedes ${q.tipo_operacion==='Trade-In'?'registrar el Trade-In':'registrar la compra'}. La asistencia se registra por separado.`;
  }
  function quoteContact(q:DataRecord) {
    const url=customerWhatsApp(q.cliente_whatsapp,`Hola ${q.cliente_nombre||''}, somos STACK. Te contactamos por tu solicitud de ${q.equipo_modelo||'revisión'}. Folio ${String(q.id).slice(0,8)}.`);
    return `<div class="follow-up-actions">${url?`<a class="secondary" href="${e(url)}" target="_blank" rel="noopener noreferrer">Abrir WhatsApp</a>`:''}${!['Compra concretada','Compra no concretada'].includes(q.resultado_operacion)?`<button type="button" class="secondary" data-close-quote="${e(q.id)}" ${busy?'disabled':''}>Terminar seguimiento sin compra</button>`:''}</div>`;
  }
  function inspectionFields(q:DataRecord){
    if(!data)return '';const eq={...q.especificaciones_declaradas,...q.especificaciones_declaradas?._revision_presencial},family=data.config.familias[q.equipo_familia];
    return `<div class="inspection-fields"><div class="quote-fields">${family?.bateria?field('revision_bateria','Salud de batería revisada (%)',eq.bateria,'number','min="0" max="100"'):''}${family?.ciclos?field('revision_ciclos','Ciclos revisados',eq.ciclos,'number','min="0" max="10000"'):''}${select('revision_accesorios','Accesorios revisados',['',...(data.config.accesorios[q.equipo_familia]||['Solo equipo'])],eq.accesorios)}${select('revision_funcional','¿Funciona correctamente?',['','Sí','No'],eq.funcional)}${!['Juegos','Accesorios'].includes(q.equipo_familia)?`${select('revision_bloqueo','¿Tiene bloqueos?',['','No','Sí'],eq.bloqueo)}${select('revision_pantalla_rota','¿Pantalla rota?',['','No','Sí'],eq.pantalla_rota)}`:''}${data.config.reglas[q.equipo_familia]?.sin_piezas_cambiadas?select('revision_piezas_cambiadas','¿Piezas cambiadas?',['','No','Sí'],eq.piezas_cambiadas):''}</div><p class="quote-help">Si realizas una revisión, guarda aquí lo que comprobaste. Los datos declarados se conservan por separado.</p></div>`;
  }
  function reviewForm(q:DataRecord){return `<form data-review="${q.id}" class="admin-form"><input type="hidden" name="recalcular" value="true"><input type="hidden" name="resultado_operacion" value="${e(q.resultado_operacion||'Pendiente')}">${inspectionFields(q)}<div class="quote-fields">${select('clasificacion_validada','Condición validada',['','A','B','C'],q.clasificacion_validada)}${field('contrato_url','Enlace al contrato',q.contrato_url,'url')}${field('notas_revision','Notas de revisión',q.notas_revision)}</div><details><summary>Valorar manualmente un producto sin referencia</summary><div class="quote-fields">${field('monto_manual','Oferta base acordada (MXN)','','number','min="0.01" step="0.01"')}${field('motivo_manual','Motivo y referencias de la valoración')}</div><p>Usa esta opción si el catálogo no permite calcular una referencia confiable.</p></details><button class="secondary" ${busy?'disabled':''}>Calcular y guardar oferta final</button></form>`;}
  function quoteRecord(q:DataRecord,snapshot:LocalDatabase) {
    const requested=snapshot.citas.filter(c=>c.cotizacion_id===q.id).sort((a,b)=>Date.parse(b.fecha_hora)-Date.parse(a.fecha_hora))[0];
    const closed=['Compra concretada','Compra no concretada'].includes(q.resultado_operacion);
    return `<article class="quote-focus" data-quote-record="${e(q.id)}"><button type="button" class="record-back" data-quotes-back>${location.hash.startsWith('#admin/citas')?'← Volver a la agenda':'← Volver a cotizaciones'}</button><header class="record-heading"><div><p>${e(q.tipo_operacion||'Venta a STACK')} · Folio ${e(q.id.slice(0,8))}</p><h2>${e(q.cliente_nombre)}</h2><p>${e(q.equipo_modelo)} ${e(q.especificaciones_declaradas?.capacidad)}</p></div>${badge(requestDisplayStatus(q,snapshot.citas))}</header><div class="quote-record-body"><p class="follow-up-next">${e(quoteNextStep(q,snapshot))}</p><div class="request-operation-actions">${quoteSaleAction(q,busy)}${quoteContact(q)}</div>${operationDetails(q,snapshot)}
      ${q.motivo_cierre?`<p>Motivo de cierre: ${e(q.motivo_cierre)}</p>`:''}
      <p>Contacto: ${e(q.cliente_whatsapp)} · Condición declarada: ${e(q.clasificacion_declarada||'Por revisar')}</p><p>Estimado: ${q.monto_oferta_preliminar?C.money(q.monto_oferta_preliminar):'Valoración por asesor'} · Oferta final base: ${q.monto_oferta_final!=null?C.money(q.monto_oferta_final):'Por revisar'}</p>
      ${q.cierre_operacion?`<p>Valor recibido: ${C.money(q.cierre_operacion.credit)}${q.tipo_operacion==='Trade-In'?` · Diferencia: ${C.money(q.cierre_operacion.difference)}`:''}</p><p>Producto recibido registrado en inventario. Revisa fotos y publicación antes de mostrarlo.</p>`:''}
      ${requestVisitForm(q,snapshot)}
      ${closed?'':`<section class="dashboard-review"><h3>Revisión opcional del equipo</h3><p class="quote-help">Puedes registrar la operación sin completar estos datos. El importe acordado se captura al registrar la compra o el Trade-In.</p><form data-review="${q.id}" class="admin-form"><input type="hidden" name="recalcular" value="true"><input type="hidden" name="resultado_operacion" value="${e(q.resultado_operacion||'Pendiente')}">${inspectionFields(q)}<div class="quote-fields">${select('clasificacion_validada','Condición validada',['','A','B','C'],q.clasificacion_validada)}${field('contrato_url','Enlace al contrato',q.contrato_url,'url')}${field('notas_revision','Notas de revisión',q.notas_revision)}</div><details><summary>Valorar manualmente un producto sin referencia</summary><div class="quote-fields">${field('monto_manual','Oferta base acordada (MXN)','','number','min="0.01" step="0.01"')}${field('motivo_manual','Motivo y referencias de la valoración')}</div><p>Usa esta opción si el catálogo no permite calcular una referencia confiable.</p></details><button class="secondary" ${busy?'disabled':''}>Calcular y guardar oferta final</button></form></section>`}
    </div></article>`;
  }
  function purchaseBreakdown(q:DataRecord,base:number){
    if(!data)return '';const a=operationAmounts({...q,monto_oferta_final:base>0?base:null},operationAppointment(data.citas,q.id),data.inventario.find(i=>i.id===q.inventario_id),data.config);
    const money=(n:number)=>Number.isFinite(n)?C.money(n):'Por capturar';
    return `<dl class="operation-breakdown"><dt>Importe base acordado</dt><dd>${money(a.base)}</dd><dt>Ajuste por lugar</dt><dd>−${money(a.adjustment)}</dd><dt>Pago total al cliente</dt><dd>${money(a.credit)}</dd></dl><input type="hidden" name="expected_credit" value="${a.credit}"><input type="hidden" name="expected_difference" value="${a.difference}">`;
  }
  function finishDialog(){
    if(!data||!finishingQuoteId)return '';
    const q=data.cotizaciones_leads.find(q=>q.id===finishingQuoteId);if(!q)return '';
    const rawBase=q.monto_oferta_final??q.monto_oferta_preliminar,base=rawBase==null?'':Number(rawBase).toFixed(2);
    return `<dialog id="finish-operation-dialog" class="appointment-delete-dialog" aria-labelledby="finish-title"><h2 id="finish-title">${e(quoteOperationLabel(q))}</h2><p>${e(q.cliente_nombre)} · ${e(q.equipo_modelo)}</p><p>Captura el importe acordado para registrar el pago al cliente y la entrada del equipo a STACK.</p><form id="finish-operation-form">${field('monto_compra','Importe base acordado de compra (MXN)',base,'number','required min="0.01" step="0.01"')}<div data-purchase-breakdown>${purchaseBreakdown(q,Number(base))}</div>${field('precio_publicacion','Precio de publicación del producto recibido (MXN)','','number','required min="0.01" step="0.01"')}${select('forma_pago','Cómo se liquidó',['','Efectivo','Transferencia'])}<p>El equipo se guardará oculto del catálogo y la visita quedará completada.</p><label class="quote-check"><input type="checkbox" required>Confirmo que los importes y la liquidación son correctos.</label><p class="form-error" role="alert">${e(error)}</p><div class="offer-actions"><button type="button" class="secondary" data-dismiss-finish>Cancelar</button><button class="primary" ${busy?'disabled':''}>Confirmar compra</button></div></form></dialog>`;
  }

  function leads(){
    const snapshot=data;if(!snapshot)return '';
    const focused=snapshot.cotizaciones_leads.find(q=>q.id===quoteFocus);
    if(focused)return scheduleDraft?scheduleForm():quoteRecord(focused,snapshot);
    const q=C.slug(quoteSearch),filtered=snapshot.cotizaciones_leads.filter(r=>(!q||C.slug(`${r.id} ${r.cliente_nombre} ${r.cliente_whatsapp} ${r.equipo_modelo}`).includes(q))&&(quoteFilter==='Todas'||r.tipo_operacion===quoteFilter));
    const quoteRow=(q:DataRecord)=>row([`<strong>${e(q.cliente_nombre)}</strong><small>Folio ${e(q.id.slice(0,8))}</small>`,`${e(q.equipo_modelo)}<small>${e(q.tipo_operacion)}</small>`,badge(requestDisplayStatus(q,snapshot.citas)),`<div class="request-list-actions">${quoteSaleAction(q,busy)}<button type="button" class="secondary" data-open-quote="${e(q.id)}">Abrir solicitud</button></div>`]);
    const groups=groupQuotes(filtered),archive=(title:string,rows:DataRecord[])=>`<details class="quote-archive" ${rows.some(q=>q.id===quoteFocus)?'open':''}><summary><strong>${title}</strong><span class="quote-archive-count">${rows.length}</span></summary><div class="admin-list">${table(['Cliente','Equipo','Resultado',''],rows.map(quoteRow))}</div></details>`;
    return `<form id="quote-search-form" class="admin-tools admin-filterbar"><label><span>Buscar solicitud</span><input name="q" type="search" aria-label="Buscar cotizaciones" placeholder="Cliente, equipo o folio" value="${e(quoteSearch)}"></label><label><span>Tipo de operación</span><select name="tipo" aria-label="Filtrar cotizaciones">${['Todas','Venta a STACK','Trade-In'].map(t=>`<option ${quoteFilter===t?'selected':''}>${t}</option>`).join('')}</select></label><button class="secondary">Buscar</button></form>${scheduleForm()}<p class="admin-intro">Abre una solicitud para aceptar, ajustar la visita o revisar el equipo. La ficha es la misma desde Citas.</p>${table(['Cliente','Equipo','Estado',''],groups.active.map(quoteRow))}<section class="quote-archives" aria-label="Historial de compras">${archive('Compras concretadas',groups.completed)}${archive('Compras no concretadas',groups.notCompleted)}</section>`;
  }

  function appointments(){
    const appointment=data?.citas.find(c=>c.id===calendarState.appointmentId),quote=data?.cotizaciones_leads.find(q=>q.id===appointment?.cotizacion_id);
    if(data&&quote)return quoteRecord(quote,data);
    return data?`<div class="admin-tools"><button type="button" class="primary" data-new-appointment>Agendar cita</button><button type="button" class="secondary" data-new-block>Bloquear horario</button></div>${scheduleDraft?scheduleForm():renderAppointmentCalendar(data,calendarState,busy)}`:'';}

  function closeOperationDialog(){
    if(!closingOperation||!data)return '';
    const c=data.citas.find(c=>c.id===closingOperation?.appointmentId);
    const q=data.cotizaciones_leads.find(q=>q.id===(closingOperation?.quoteId||c?.cotizacion_id));
    return `<dialog id="close-operation-dialog" class="appointment-delete-dialog follow-up-dialog" aria-labelledby="close-operation-title"><h2 id="close-operation-title">Cerrar operación</h2><p>${e(c?.cliente_nombre||q?.cliente_nombre||'Cliente')} · ${e(q?.equipo_modelo||'Visita a STACK')}</p><p>Se conservará el historial y se cerrará el seguimiento${q?' de esta cotización y sus citas':''}. No se registrará una compra.</p><form id="close-operation-form"><label class="quote-field">¿Por qué no se concretó?<textarea name="motivo_cierre" required maxlength="500" rows="3" autofocus>${e(closingReason)}</textarea></label>${renderReservationDecision(data,c?.inventario_id||q?.inventario_id,q?undefined:c?.id,q?.id)}<p class="form-error" role="alert">${e(error)}</p><div class="offer-actions"><button type="button" class="secondary" data-dismiss-close ${busy?'disabled':''}>Seguir atendiendo</button><button class="primary" ${busy?'disabled':''}>Cerrar y guardar motivo</button></div></form></dialog>`;
  }
  root.addEventListener('click',async event=>{
    const target=controlTarget(event).closest<HTMLElement>('[data-close-operation],[data-close-quote],[data-dismiss-close],[data-follow-up-open]');
    if(!target||busy||!data)return;
    if(target.dataset.followUpOpen){const c=data.citas.find(c=>c.id===target.dataset.followUpOpen);if(!c)return;calendarState.day=mexicoDate(c.fecha_hora);calendarState.status='Todas';calendarState.search='';calendarState.appointmentId=c.id;if(!location.hash.startsWith('#admin/citas')){location.hash='admin/citas';return;}refreshCalendar();root.querySelector<HTMLElement>('#appointment-detail-title')?.focus();return;}
    if(target.hasAttribute('data-dismiss-close')){closingOperation=null;closingReason='';root.querySelector<HTMLDialogElement>('#close-operation-dialog')?.close();root.querySelector('#close-operation-dialog')?.remove();return;}
    closingOperation={appointmentId:target.dataset.closeOperation,quoteId:target.dataset.closeQuote};closingReason='';error='';notice='';
    root.querySelector('#close-operation-dialog')?.remove();root.insertAdjacentHTML('beforeend',closeOperationDialog());root.querySelector<HTMLDialogElement>('#close-operation-dialog')?.showModal();
  },{signal});
  root.addEventListener('input',event=>{const target=controlTarget(event);if(target.name==='motivo_cierre'&&target.closest('#close-operation-form'))closingReason=target.value;},{signal});
  root.addEventListener('cancel',event=>{if((event.target as HTMLElement).id==='close-operation-dialog'){if(busy)event.preventDefault();else{closingOperation=null;closingReason='';}}},true);
  root.addEventListener('toggle',event=>{const target=event.target as HTMLDetailsElement;if(target.hasAttribute('data-quote-record')&&target.open)quoteFocus=target.dataset.quoteRecord||null;},true);
  root.addEventListener('click',async event=>{
    const target=controlTarget(event).closest<HTMLElement>('[data-quotes-back],[data-price-page],[data-cancel-master],[data-accept-quote],[data-show-appointment],[data-open-quote],[data-finish-quote],[data-dismiss-finish]');if(!target||busy)return;
    if(target.hasAttribute('data-cancel-master')){masterDraft=null;masterSummary=null;masterOffset=0;await render();return;}
    if(target.dataset.pricePage){pricePage=Math.max(0,pricePage+Number(target.dataset.pricePage));await render();return;}
    if(target.dataset.showAppointment){const c=data?.citas.find(c=>c.id===target.dataset.showAppointment);if(!c)return;calendarState.day=mexicoDate(c.fecha_hora);calendarState.appointmentId=c.id;calendarState.status='Todas';location.hash='admin/citas';return;}
    if(target.hasAttribute('data-quotes-back')){quoteFocus=null;calendarState.appointmentId=null;void render().then(()=>window.scrollTo({top:0,behavior:'instant'}));return;}
    if(target.dataset.openQuote){quoteFocus=target.dataset.openQuote;quoteSearch='';quoteFilter='Todas';if(location.hash==='#admin/cotizaciones')void render().then(()=>window.scrollTo({top:0,behavior:'instant'}));else location.hash='admin/cotizaciones';return;}
    if(target.hasAttribute('data-dismiss-finish')){const quoteId=finishingQuoteId;finishingQuoteId=null;if(quoteId){if(location.hash.startsWith('#admin/citas'))calendarState.appointmentId=data?.citas.find(c=>c.cotizacion_id===quoteId)?.id||null;else quoteFocus=quoteId;}await render();return;}
    if(target.dataset.finishQuote){finishingQuoteId=target.dataset.finishQuote;error='';await render();return;}
    if(target.dataset.acceptQuote){busy=true;error='';try{await StackService.save('cotizaciones_leads',{id:target.dataset.acceptQuote,resultado_operacion:'Aceptado'});notice='Revisión autorizada. Ya puedes confirmar o agendar la visita.';}catch(err){error=errorMessage(err);}finally{busy=false;await render();}}
  },{signal});
  root.addEventListener('change',event=>{
    const target=controlTarget(event);if(target.name!=='estado_cita')return;
    const form=target.closest('form');if(form?.id==='request-visit-form'){const submit=form.querySelector<HTMLButtonElement>('button.primary');if(submit)submit.textContent=target.value==='Cancelada'?'Guardar cancelación':target.value==='No asistió'?'Registrar inasistencia':target.value==='Asistió'?'Registrar asistencia':target.value==='Agendada'?'Guardar y confirmar visita':'Guardar cambios de la visita';}
    const reason=form?.querySelector<HTMLElement>('[data-state-reason]');if(reason){const show=['Cancelada','No asistió'].includes(target.value);reason.hidden=!show;const input=reason.querySelector<HTMLTextAreaElement>('textarea');if(input){input.disabled=!show;input.required=false;}}const reservation=form?.querySelector<HTMLElement>('[data-reservation-decision]');if(!reservation)return;
    const visible=['Cancelada','No asistió'].includes(target.value);reservation.hidden=!visible;
    reservation.querySelectorAll<HTMLInputElement>('input').forEach(input=>{input.disabled=!visible||(input.value==='liberar'&&!!reservation.querySelector('.follow-up-warning'));input.required=visible&&!input.disabled;if(!visible)input.checked=false;});
  },{signal});

  function settings(){
    const snapshot=data;if(!snapshot)return '';const c=snapshot.config;
    const marker=(required:boolean)=>`<span class="equipment-requirement ${required?'is-required':''}">${required?'Obligatorio':'Opcional'}</span>`;
    const input=(name:string,label:string,value:unknown,type='text',extra='',hint='')=>`<label class="quote-field"><span class="equipment-field-label"><span>${label}</span>${marker(/\brequired\b/.test(extra))}</span><input aria-label="${e(label)}" name="${name}" type="${type}" value="${e(value)}" ${extra}>${hint?`<small class="settings-field-help">${hint}</small>`:''}</label>`;
    const area=(name:string,label:string,value:string,required=false,hint='')=>`<label class="quote-field"><span class="equipment-field-label"><span>${label}</span>${marker(required)}</span><textarea aria-label="${e(label)}" name="${name}" ${required?'required':''}>${e(value)}</textarea>${hint?`<small class="settings-field-help">${hint}</small>`:''}</label>`;
    const section=(title:string,hint:string,body:string,open=false)=>`<details class="equipment-section settings-section" ${open?'open':''}><summary><span><strong>${title}</strong><small>${e(hint)}</small></span><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg></summary><div class="equipment-section-body">${body}</div></details>`;
    const privacyStatus=c.version_privacidad?.startsWith('mock-')?'Aviso de prueba':c.legal_aprobado?'Aviso marcado como aprobado':'Aviso pendiente de aprobación';
    return `<form id="config-form" class="admin-form equipment-editor settings-editor"><div class="equipment-editor-heading"><div><h2>Ajustes de STACK</h2><p>Abre solo lo que necesitas cambiar. Los demás ajustes se conservan.</p></div></div>
      ${section('Tienda y contacto','WhatsApp, dirección y garantía para tus clientes',`<div class="quote-fields">${input('whatsapp','WhatsApp de la tienda',c.whatsapp,'tel','required pattern="[0-9]{10,15}"','Incluye el código de país, sin espacios. Ejemplo: 525646746029.')}${input('direccion','Dirección de la tienda',c.direccion)}${input('garantia','Garantía para el cliente',c.garantia)}</div>`,true)}
      ${section('Precios y Trade-In',`Bonificación de ${c.bonificacion_trade_in}% · Ajuste en plaza de ${C.money(c.ajuste_plaza)}`,`<div class="quote-fields">${input('bonificacion_trade_in','Extra por entregar un equipo a cuenta (%)',c.bonificacion_trade_in,'number','min="0" max="100" step="0.1" required','Bonificación que se suma al valor del equipo en Trade-In.')}${input('ajuste_plaza','Descuento por entrega en plaza (MXN)',c.ajuste_plaza,'number','min="0" required','Se resta de la oferta al entregar fuera de la tienda.')}${input('diferencia_cex','Ajuste de STACK sobre Efectivo (MXN)',c.diferencia_cex,'number','min="0" required','Se suma al promedio de Efectivo de las referencias comparables. Los valores cero se excluyen.')}${input('margen_minimo','Margen mínimo esperado (%)',c.margen_minimo,'number','min="0" max="100"')}${input('capital_maximo','Máximo a pagar por un equipo (MXN)',c.capital_maximo,'number','min="0"','Usa 0 si no quieres establecer un límite.')}</div>`)}
      ${section('Citas y horarios',`${c.duracion_cita} minutos por cita · ${(c.lugares||[]).length} puntos de entrega`, `<div class="quote-fields">${input('duracion_cita','Duración de cada cita (minutos)',c.duracion_cita,'number','min="10" max="120" required')}${area('lugares','Puntos de entrega',(c.lugares||[]).join('\n'),true,'Escribe un lugar por línea. Conserva “Tienda STACK” para las citas en tienda.')}${area('horarios','Horarios de atención',(c.horarios||[]).join('\n'),true,'Un horario por línea, en formato de 24 horas. Ejemplo: 10:00.')}</div><fieldset class="settings-days"><legend>Días de atención <span class="equipment-requirement">Opcional</span></legend><div>${['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'].map((day,index)=>`<label><input type="checkbox" name="dia_${index}" ${c.dias_abiertos.includes(index)?'checked':''}>${day}</label>`).join('')}</div><p class="settings-field-help">Las citas se ofrecen en los días seleccionados.</p></fieldset>`)}
      ${section('Privacidad',privacyStatus, `<p class="equipment-help">La versión y el texto son obligatorios si marcas el aviso como aprobado. Un aviso de prueba no habilita el sitio en producción.</p><div class="quote-fields">${input('version_privacidad','Versión del aviso',c.version_privacidad,'text',c.legal_aprobado?'required':'')}</div>${area('privacidad','Texto del aviso de privacidad',c.privacidad||'',!!c.legal_aprobado)}<label class="quote-check settings-approval"><input type="checkbox" name="legal_aprobado" ${c.legal_aprobado?'checked':''}>El aviso definitivo está revisado y aprobado para publicar</label>`)}
      ${section('Google Analytics',c.ga4_id?'ID de medición configurado':'Sin ID de medición', `<div class="quote-fields">${input('ga4_id','ID de medición',c.ga4_id,'text','','Copia el identificador que empieza con G- de Google Analytics.')}</div>`)}
      ${section('Ajustes técnicos','Familias de equipos, accesorios y reglas de cotización', `<p class="equipment-help">Estos ajustes usan JSON. No necesitas modificarlos para cambiar el contacto, precios o citas.</p>${(['familias','reglas','accesorios'] as const).map(k=>`<details class="settings-json"><summary>${{familias:'Tipos y modelos de equipos',reglas:'Reglas para aceptar equipos',accesorios:'Opciones de accesorios'}[k]}</summary>${area(k,'Configuración en JSON',JSON.stringify(c[k],null,2),true)}</details>`)} `)}
      <div class="equipment-save"><p>Los cambios se aplican al guardar.</p><button class="primary" ${busy?'disabled':''}>Guardar configuración</button></div>
    </form>`;
  }

  const photoSrc=(path: string)=>/^assets\//.test(path)?`/${path}`:path;
  const thumbCell=(i: DataRecord)=>{
    const photos: string[]=i.imagenes||[];
    const thumb=photos.length?`<img src="${e(photoSrc(photos[0]))}" alt="" loading="lazy"><span class="inv-thumb-count">${photos.length}/5</span>`:'<span class="inv-thumb-empty">+ Foto</span>';
    return `<button type="button" class="inv-thumb" data-photos="${e(i.id)}" aria-label="Fotos de ${e(i.modelo)} (${photos.length} de 5)">${thumb}</button><span class="inv-name">${e(i.sku)}<small>${e(i.marca)} ${e(i.modelo)}</small></span>`;
  };
  // Example photos bundled with the project (public/assets), matched by model or family.
  function samplePhotos(item: DataRecord): string[]{
    const text=`${item.marca||''} ${item.modelo||''}`.toLowerCase(),family=String(item.familia||'');
    const rules: [RegExp,string[]][]=[[/iphone 16 pro|iphone.*pro/,['assets/iphone-pro.png']],[/iphone 15/,['assets/iphone-15.jpg']],[/iphone 14 plus/,['assets/iphone-14-plus.jpg']],[/iphone 14/,['assets/iphone-14.jpg']],[/macbook pro/,['assets/macbook-pro.jpg']],[/macbook/,['assets/macbook-air.jpg']],[/ipad pro/,['assets/ipad-pro.jpg']],[/ipad air/,['assets/ipad-air.jpg']],[/ipad/,['assets/ipad-blue.jpg','assets/ipad-pink.jpg']],[/thinkpad|lenovo/,['assets/lenovo-thinkpad.png']],[/inspiron|dell/,['assets/dell-laptop.png']]];
    for(const [pattern,photos] of rules)if(pattern.test(text))return photos;
    if(family==='Android')return ['assets/ejemplo-android.svg'];
    if(family==='Tablets')return ['assets/ejemplo-tablet.svg'];
    if(family==='Consolas')return ['assets/ejemplo-consola.svg'];
    return [];
  }
  async function applySamplePhotos(){
    const targets=(data?.inventario||[]).filter(i=>!i.eliminado_en&&i.estado!=='Vendido'&&!(i.imagenes||[]).length&&samplePhotos(i).length);
    if(!targets.length||!confirm(`Se asignará una foto de ejemplo a ${targets.length} equipo${targets.length===1?'':'s'} sin foto. Podrás cambiarlas cuando quieras. ¿Continuar?`))return;
    busy=true;error='';notice='';
    try{for(const item of targets)await StackService.save('inventario',{...item,imagenes:samplePhotos(item)});notice=`Fotos de ejemplo asignadas a ${targets.length} equipo${targets.length===1?'':'s'}.`;}
    catch(err){error=errorMessage(err);}finally{busy=false;await render();}
  }
  function photosBody(){
    const item=data?.inventario.find(i=>i.id===photosId);if(!item)return '';
    return `<button type="button" class="inventory-delete-close" aria-label="Cerrar" data-photos-close>×</button><h2 id="photos-title">Fotos del equipo</h2><p class="quick-sale-item"><strong>${e(item.modelo)}</strong> · ${e(item.sku)}</p>${photosDraft.length?`<ul class="photo-grid" aria-label="Fotos actuales">${photosDraft.map((path,index)=>`<li class="photo-tile${index===0?' is-cover':''}"><img src="${e(photoSrc(path))}" alt="Foto ${index+1} de ${e(item.modelo)}">${index===0?'<span class="photo-cover-badge">Portada</span>':`<button type="button" class="photo-act" data-photo-cover="${index}">Hacer portada</button>`}<button type="button" class="photo-remove" data-photo-remove="${index}" aria-label="Quitar foto ${index+1}">×</button></li>`).join('')}</ul>`:''}${photosDraft.length<5?`<label class="photo-drop" data-photo-drop><input id="photos-input" type="file" accept="image/jpeg,image/png,image/webp" multiple><strong>Arrastra fotos aquí</strong><span>o toca para elegirlas · JPG, PNG o WebP · ${5-photosDraft.length} disponible${5-photosDraft.length===1?'':'s'}</span></label>`:'<p class="quick-sale-item">Llegaste al máximo de 5 fotos. Quita una para agregar otra.</p>'}${!photosDraft.length&&samplePhotos(item).length?'<button type="button" class="secondary photo-sample" data-photo-sample>Usar foto de ejemplo</button>':''}<p class="photo-status" role="status">${e(photosStatus)}</p><div class="offer-actions"><button type="button" class="secondary" data-photos-close>Cancelar</button><button type="button" class="primary" data-photos-save ${busy?'disabled':''}>Guardar fotos</button></div>`;
  }
  const photosDialog=()=>photosId?`<dialog id="photos-dialog" class="quick-sale-dialog photos-dialog" aria-labelledby="photos-title">${photosBody()}</dialog>`:'';
  const refreshPhotos=()=>{const dialog=root.querySelector<HTMLDialogElement>('#photos-dialog');if(dialog)dialog.innerHTML=photosBody();};
  async function addPhotos(files: File[]){
    for(const file of files){
      if(photosDraft.length>=5){photosStatus='Máximo 5 fotos.';break;}
      try{photosStatus=`Subiendo ${file.name}…`;refreshPhotos();const result=await StackService.upload(file);photosDraft.push(result.url);photosStatus='';}
      catch(err){photosStatus=errorMessage(err);}
    }
    refreshPhotos();
  }
  async function savePhotos(){
    const item=data?.inventario.find(i=>i.id===photosId);if(!item)return;
    busy=true;error='';notice='';refreshPhotos();
    try{await StackService.save('inventario',{...item,imagenes:photosDraft});notice='Fotos guardadas. El catálogo refleja el cambio.';photosId=null;photosDraft=[];photosStatus='';}
    catch(err){photosStatus=errorMessage(err);}finally{busy=false;await render();}
  }
  const payChoices=['Efectivo','Transferencia','Trade-In'];
  function salePreview(item: DataRecord,price: number){
    const cost=Number(item.costo);
    if(item.costo===null||item.costo===undefined||!Number.isFinite(cost)||!(price>0))return 'Escribe el precio final para ver la utilidad.';
    const profit=price-cost;return `Utilidad estimada: <strong>${C.money(profit)}</strong> · ${(profit/price*100).toFixed(1)}% de margen`;
  }
  // One short step: price (prefilled), payment, buyer, date (today). Everything else comes from the record.
  function tradeSalePreview(q:DataRecord,item:DataRecord,price:number,base=Number(q.monto_oferta_final??q.monto_oferta_preliminar)){
    if(!data)return '';const c=operationAppointment(data.citas,q.id);
    const a=operationAmounts({...q,monto_oferta_final:base},c,item,data.config,price);
    return `<dl class="trade-sale-breakdown"><div><dt>Valor total del equipo recibido</dt><dd>${Number.isFinite(a.credit)?C.money(a.credit):'Por revisar'}</dd></div><div><dt>${a.difference>=0?'Diferencia a cobrar':'Saldo a entregar'}</dt><dd>${Number.isFinite(a.difference)?C.money(Math.abs(a.difference)):'Por revisar'}</dd></div></dl><p class="fine-print">Se registran juntos la venta, el equipo recibido y el cierre de la visita.</p>`;
  }
  function quickSaleDialog(){
    const item=data?.inventario.find(i=>i.id===quickSaleId);if(!item||!data)return '';
    const q=data.cotizaciones_leads.find(q=>q.id===saleQuoteId),appointment=data.citas.find(c=>c.id===saleAppointmentId);
    const today=dateKey(Date.now()),incomplete=item.costo===null||item.costo===undefined||!Number.isFinite(Number(item.costo))||!item.fecha_compra;
    const head=`<button type="button" class="inventory-delete-close" aria-label="Cerrar" data-dismiss-quick-sale>×</button><h2 id="quick-sale-title">${q?'Registrar Trade-In':'Registrar venta'}</h2><p class="quick-sale-item"><strong>${e(item.modelo)}</strong> · ${e(item.sku)}</p>`;
    if(incomplete)return `<dialog id="quick-sale-dialog" class="quick-sale-dialog" aria-labelledby="quick-sale-title">${head}<p>A este equipo le falta el costo o la fecha de compra, que se necesitan para calcular la utilidad. Complétalos en la edición y vuelve a marcarlo como vendido.</p><div class="offer-actions"><button type="button" class="secondary" data-dismiss-quick-sale>Cancelar</button><button type="button" class="primary" data-sale-complete-inventory="${e(item.id)}">Completar datos</button></div></dialog>`;
    let readiness='';if(q){try{completionPlan(data,q.id,{monto_compra:Number(q.monto_oferta_final??q.monto_oferta_preliminar)||1,precio_publicacion:1,forma_pago:'Efectivo'});}catch(err){readiness=errorMessage(err);}}
    return `<dialog id="quick-sale-dialog" class="quick-sale-dialog" aria-labelledby="quick-sale-title">${head}${readiness?`<p class="sale-readiness" role="status">${e(readiness)} Puedes completar este paso en la ficha de la solicitud.</p>`:''}<form id="quick-sale-form"><input type="hidden" name="cita_id" value="${e(saleAppointmentId||'')}"><label class="quote-field">${q?'Precio del equipo de STACK (MXN)':'Precio final (MXN)'}<input name="precio_final_venta" type="number" inputmode="decimal" min="1" step="0.01" required value="${e(item.precio_publicacion)}"></label><fieldset class="pay-chips"><legend>${q?'Cómo se liquidó la diferencia':'Cómo pagó'}</legend>${payChoices.map((value,index)=>`<label class="pay-chip"><input type="radio" name="forma_pago_venta" value="${value}" ${index===0?'checked':''}><span>${value}</span></label>`).join('')}</fieldset><label class="quote-field">${q?'Cliente':'Comprador'}<input name="comprador" required maxlength="100" autocomplete="off" placeholder="Nombre del cliente" value="${e(q?.cliente_nombre||appointment?.cliente_nombre||'')}" autofocus></label><label class="quote-field">${q?'Fecha del Trade-In':'Fecha de venta'}<input name="fecha_venta" type="date" required value="${today}" max="${today}"></label>${q?`${field('monto_compra','Importe base acordado por el equipo del cliente (MXN)',q.monto_oferta_final==null&&q.monto_oferta_preliminar==null?'':Number(q.monto_oferta_final??q.monto_oferta_preliminar).toFixed(2),'number','required min="0.01" step="0.01"')}<div data-trade-sale-summary>${tradeSalePreview(q,item,Number(item.precio_publicacion))}</div><label class="quote-field">Precio de publicación del equipo recibido (MXN)<input name="precio_publicacion" type="number" min="0.01" step="0.01" required></label>`:''}<p id="sale-preview" class="sale-preview" role="status">${salePreview(item,Number(item.precio_publicacion))}</p><p class="form-error" role="alert">${e(error)}</p><div class="offer-actions"><button type="button" class="secondary" data-dismiss-quick-sale ${busy?'disabled':''}>Cancelar</button><button class="primary" ${busy||readiness?'disabled':''}>${q?'Confirmar Trade-In':'Confirmar venta'}</button></div></form></dialog>`;
  }
  async function undoSale(id: string){
    const item=data?.inventario.find(i=>i.id===id);if(!item)return;
    const motivo=prompt(`Motivo para anular la venta de ${item.modelo} · ${item.sku}. Se conservará el registro original en el historial.`);if(!motivo?.trim())return;
    busy=true;error='';notice='';
    try{await StackService.voidSale(id,motivo.trim());notice='Venta anulada con motivo. Se conservó el historial y el equipo volvió a Stock.';}
    catch(err){error=errorMessage(err);}finally{busy=false;await render();}
  }
  function deleteInventoryDialog(){
    const item=data?.inventario.find(i=>i.id===deletingInventoryId);if(!item||!data)return '';
    const counts=inventoryDeletionSummary(data,item.id),linked=counts.cotizaciones+counts.citas>0;
    return `<dialog id="delete-inventory-dialog" class="appointment-delete-dialog inventory-delete-dialog" aria-labelledby="delete-inventory-title"><button type="button" class="inventory-delete-close" aria-label="Cerrar confirmación" data-dismiss-inventory-delete ${busy?'disabled':''}>×</button><h2 id="delete-inventory-title">${deleteInventoryAll?'Confirmar eliminación de registros':'¿Eliminar equipo?'}</h2><p><strong>${e(item.modelo)} · ${e(item.sku)}</strong></p><p>Cotizaciones vinculadas: ${counts.cotizaciones} · Citas vinculadas: ${counts.citas}.</p><p>${deleteInventoryAll?'Se eliminarán el producto y estas cotizaciones y citas. Sus horarios quedarán disponibles. Los registros borrados no se pueden recuperar.':'El producto dejará de aparecer en Inventario y en el catálogo. Si eliminas solo el producto, sus cotizaciones y citas conservarán el modelo y SKU.'}</p><p>Las ventas registradas se conservan en el historial y en tus cuentas.</p><p class="form-error" role="alert">${e(error)}</p><form id="delete-inventory-form"><div class="offer-actions"><button type="button" class="secondary" data-dismiss-inventory-delete ${busy?'disabled':''} autofocus>Cancelar</button>${deleteInventoryAll?`<button class="primary appointment-delete-confirm" ${busy?'disabled':''}>Sí, eliminar producto y registros</button>`:`<button class="primary appointment-delete-confirm" ${busy?'disabled':''}>${linked?'Solo el producto':'Sí, eliminar'}</button>${linked?`<button type="button" class="secondary inventory-delete-button" data-delete-inventory-all ${busy?'disabled':''}>Producto y registros vinculados</button>`:''}`}</div></form></dialog>`;
  }
  root.addEventListener('click',async event=>{
    const target=controlTarget(event).closest<HTMLElement>('[data-delete-inventory],[data-dismiss-inventory-delete],[data-delete-inventory-all]');if(!target||busy)return;
    if(target.hasAttribute('data-dismiss-inventory-delete')){deletingInventoryId=null;deleteInventoryAll=false;error='';root.querySelector('#delete-inventory-dialog')?.remove();root.querySelector<HTMLButtonElement>('[data-delete-inventory]')?.focus();return;}
    if(target.hasAttribute('data-delete-inventory-all'))deleteInventoryAll=true;
    else{deletingInventoryId=target.dataset.deleteInventory!;deleteInventoryAll=false;}
    error='';notice='';root.querySelector('#delete-inventory-dialog')?.remove();root.insertAdjacentHTML('beforeend',deleteInventoryDialog());root.querySelector<HTMLDialogElement>('#delete-inventory-dialog')?.showModal();
  });
  root.addEventListener('click',event=>{
    const target=controlTarget(event).closest<HTMLElement>('[data-quick-sale],[data-dismiss-quick-sale],[data-undo-sale],[data-sale-complete-inventory]');if(!target||busy)return;
    if(target.dataset.saleCompleteInventory){quickSaleId=null;saleQuoteId=null;if(location.hash.startsWith('#admin/inventario')){edit=target.dataset.saleCompleteInventory;void render();}else{const targetId=target.dataset.saleCompleteInventory;inventoryNavigationId=targetId;location.hash='admin/inventario';requestAnimationFrame(()=>{if(!signal.aborted&&location.hash.startsWith('#admin/inventario')){edit=targetId;void render();}});}return;}
    if(target.hasAttribute('data-dismiss-quick-sale')){quickSaleId=null;error='';root.querySelector('#quick-sale-dialog')?.remove();return;}
    if(target.dataset.undoSale){void undoSale(target.dataset.undoSale);return;}
    quickSaleId=target.dataset.quickSale||null;saleAppointmentId=target.dataset.saleAppointment||null;saleQuoteId=target.dataset.saleQuote||null;error='';notice='';root.querySelector('#quick-sale-dialog')?.remove();root.insertAdjacentHTML('beforeend',quickSaleDialog());root.querySelector<HTMLDialogElement>('#quick-sale-dialog')?.showModal();
  },{signal});
  root.addEventListener('input',event=>{
    const field=controlTarget(event) as HTMLInputElement;
    if(field.name==='monto_compra'&&field.closest('#finish-operation-form')){
      const quote=data?.cotizaciones_leads.find(q=>q.id===finishingQuoteId),summary=root.querySelector('[data-purchase-breakdown]');if(quote&&summary)summary.innerHTML=purchaseBreakdown(quote,Number(field.value));return;
    }
    if(!['precio_final_venta','monto_compra'].includes(field.name)||!field.closest('#quick-sale-form'))return;
    const form=field.closest('form')!,price=Number((form.elements.namedItem('precio_final_venta') as HTMLInputElement).value),base=Number((form.elements.namedItem('monto_compra') as HTMLInputElement|null)?.value);
    const item=data?.inventario.find(i=>i.id===quickSaleId),out=root.querySelector<HTMLElement>('#sale-preview');if(item&&out)out.innerHTML=salePreview(item,price);
    const quote=data?.cotizaciones_leads.find(q=>q.id===saleQuoteId),summary=root.querySelector('[data-trade-sale-summary]');if(quote&&item&&summary)summary.innerHTML=tradeSalePreview(quote,item,price,base);
  },{signal});
  root.addEventListener('click',event=>{
    const target=controlTarget(event).closest<HTMLElement>('[data-photos],[data-photos-close],[data-photos-save],[data-photo-cover],[data-photo-remove],[data-photo-sample],[data-sample-photos]');if(!target)return;
    if(target.hasAttribute('data-photos-close')){if(busy)return;photosId=null;photosDraft=[];photosStatus='';root.querySelector('#photos-dialog')?.remove();return;}
    if(target.dataset.photoCover){const [path]=photosDraft.splice(Number(target.dataset.photoCover),1);if(path)photosDraft.unshift(path);refreshPhotos();return;}
    if(target.dataset.photoRemove){photosDraft.splice(Number(target.dataset.photoRemove),1);refreshPhotos();return;}
    if(target.hasAttribute('data-photos-save')){if(!busy)void savePhotos();return;}
    if(target.hasAttribute('data-photo-sample')){const item=data?.inventario.find(i=>i.id===photosId);if(item){photosDraft=samplePhotos(item);refreshPhotos();}return;}
    if(target.hasAttribute('data-sample-photos')){if(!busy)void applySamplePhotos();return;}
    if(busy)return;
    const item=data?.inventario.find(i=>i.id===target.dataset.photos);if(!item)return;
    photosId=item.id;photosDraft=[...(item.imagenes||[])];photosStatus='';error='';notice='';
    root.querySelector('#photos-dialog')?.remove();root.insertAdjacentHTML('beforeend',photosDialog());root.querySelector<HTMLDialogElement>('#photos-dialog')?.showModal();
  },{signal});
  root.addEventListener('change',event=>{const input=controlTarget(event) as HTMLInputElement;if(input.id!=='photos-input')return;const files=[...(input.files||[])];input.value='';void addPhotos(files);},{signal});
  root.addEventListener('dragover',event=>{const zone=controlTarget(event).closest<HTMLElement>('[data-photo-drop]');if(!zone)return;event.preventDefault();zone.classList.add('is-over');},{signal});
  root.addEventListener('dragleave',event=>{controlTarget(event).closest<HTMLElement>('[data-photo-drop]')?.classList.remove('is-over');},{signal});
  root.addEventListener('drop',event=>{const zone=controlTarget(event).closest<HTMLElement>('[data-photo-drop]');if(!zone)return;event.preventDefault();zone.classList.remove('is-over');void addPhotos([...((event as DragEvent).dataTransfer?.files||[])]);},{signal});
  root.addEventListener('cancel',event=>{if((event.target as HTMLElement).id==='photos-dialog'){if(busy){event.preventDefault();return;}photosId=null;photosDraft=[];photosStatus='';}},true);
  root.addEventListener('cancel',event=>{if((event.target as HTMLElement).id==='quick-sale-dialog'){if(busy){event.preventDefault();return;}quickSaleId=null;error='';}},true);
  root.addEventListener('cancel',event=>{if((event.target as HTMLElement).id==='delete-inventory-dialog'){if(busy){event.preventDefault();return;}deletingInventoryId=null;deleteInventoryAll=false;}},true);
  function deleteAppointmentDialog(){
    const row=data?.citas.find(c=>c.id===deletingAppointmentId);if(!row)return '';
    const quote=data?.cotizaciones_leads.find(q=>q.id===row.cotizacion_id);
    return `<dialog id="delete-appointment-dialog" class="appointment-delete-dialog" aria-labelledby="delete-appointment-title"><h2 id="delete-appointment-title">¿Eliminar ${row.es_bloqueo?'bloqueo':'cita'}?</h2><p>${e(row.es_bloqueo?row.motivo_bloqueo:row.cliente_nombre||quote?.cliente_nombre||'Cita en STACK')} · ${e(new Date(row.fecha_hora).toLocaleString('es-MX',{timeZone:'America/Mexico_City'}))}</p><p>Se borrará este registro y el horario volverá a estar disponible. Esta acción no se puede deshacer.</p>${row.es_bloqueo?'':'<p>La cotización se conserva. Si hay un equipo apartado, su liberación se revisa desde Inventario.</p>'}<p class="form-error" role="alert">${e(error)}</p><form id="delete-appointment-form"><div class="offer-actions"><button type="button" class="secondary" data-dismiss-delete ${busy?'disabled':''} autofocus>Conservar ${row.es_bloqueo?'bloqueo':'cita'}</button><button class="primary appointment-delete-confirm" ${busy?'disabled':''}>Sí, eliminar ${row.es_bloqueo?'bloqueo':'cita'}</button></div></form></dialog>`;
  }
  root.addEventListener('click',async event=>{
    const target=controlTarget(event).closest<HTMLElement>('[data-delete-appointment],[data-dismiss-delete]');if(!target||busy)return;
    if(target.hasAttribute('data-dismiss-delete')){deletingAppointmentId=null;await render();return;}
    deletingAppointmentId=target.dataset.deleteAppointment!;error='';notice='';await render();
  });
  root.addEventListener('cancel',event=>{if((event.target as HTMLElement).id==='delete-appointment-dialog')deletingAppointmentId=null;},true);
  const appointmentTime=(value:string)=>new Date(value).toLocaleTimeString('es-MX',{timeZone:'America/Mexico_City',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  function scheduleForm(){
    const snapshot=data,d=scheduleDraft;if(!snapshot||!d)return '';
    const quote=snapshot.cotizaciones_leads.find(q=>q.id===d.cotizacion_id),block=!!d.es_bloqueo;
    const old=snapshot.citas.find(c=>c.id===d.id);
    const requested=snapshot.inventario.find(i=>i.id===quote?.inventario_id);
    const options=[...new Set([...scheduleSlots,...(old && d.fecha===mexicoDate(old.fecha_hora)?[appointmentTime(old.fecha_hora)]:[])])].sort();
    return `<section class="admin-schedule-panel" aria-labelledby="admin-schedule-title"><h2 id="admin-schedule-title" tabindex="-1">${d.id && d.estado_cita!=='Pendiente de confirmación'?'Editar / reprogramar':block?'Bloquear horario':'Agendar cita'}</h2><form id="admin-schedule-form" class="admin-form">${!block&&!d.id?`<label class="quote-field">Solicitud revisada (opcional)<select name="cotizacion_id"><option value="">Cita para un cliente</option>${snapshot.cotizaciones_leads.filter(quoteReadyForAppointment).map(q=>`<option value="${e(q.id)}" ${q.id===d.cotizacion_id?'selected':''}>${e(q.cliente_nombre)} · ${e(q.equipo_modelo)} · ${e(q.tipo_operacion)}</option>`).join('')}</select></label>`:''}${quote?`<p><strong>${e(quote.tipo_operacion)}</strong> · Equipo del cliente: ${e(quote.equipo_modelo)}${requested?` · Equipo solicitado: ${e(requested.modelo)} (${e(requested.sku)})`:''}</p>`:''}<div class="quote-fields">${block?field('motivo_bloqueo','Motivo del bloqueo',d.motivo_bloqueo,'text','required maxlength="200"'):`${field('cliente_nombre','Nombre del cliente',d.cliente_nombre,'text','required maxlength="100"')}${field('cliente_whatsapp','WhatsApp',d.cliente_whatsapp,'tel','required maxlength="22"')}${select('lugar','Lugar',snapshot.config.lugares,d.lugar)}`}${field('fecha','Día',d.fecha,'date',`required ${d.id?'':`min="${mexicoDate()}"`}`)}${block?`${field('horario','Hora de inicio',d.horario,'time','required step="60"')}${field('hora_fin','Hora de fin',d.hora_fin,'time','required step="60"')}`:`<label class="quote-field">Horario disponible<select name="horario" required ${scheduleLoading?'disabled':''}><option value="">${scheduleLoading?'Consultando horarios…':options.length?'Selecciona un horario':'No hay horarios disponibles'}</option>${options.map(time=>`<option value="${time}" ${time===d.horario?'selected':''}>${time}</option>`).join('')}</select></label>`}${d.id&&!block?`<input type="hidden" name="estado_cita" value="${e(d.estado_cita)}">`:select('estado_cita','Estado',block?['Agendada','Cancelada']:['Pendiente de confirmación','Agendada'],d.estado_cita||'Agendada')}</div>${!block?renderReservationDecision(snapshot,old?.inventario_id,old?.id,quote?.id,!['Cancelada','No asistió'].includes(d.estado_cita)) : ''}<p class="fine-print">${block?'Este intervalo impide agendar citas y su motivo es interno.':'Los horarios se validan al guardar. El contacto corregido se actualiza también en la cotización vinculada.'}</p><div class="offer-actions"><button class="primary" ${busy||scheduleLoading?'disabled':''}>${d.id?'Guardar cambios':block?'Guardar bloqueo':'Guardar cita'}</button><button type="button" class="secondary" data-schedule-cancel>Cancelar</button></div></form></section>`;
  }
  function updateScheduleOptions(){
    const form=root.querySelector<HTMLFormElement>('#admin-schedule-form');if(!form)return;
    const template=document.createElement('template');template.innerHTML=scheduleForm();
    const current=form.querySelector<HTMLSelectElement>('[name=horario]'),next=template.content.querySelector<HTMLSelectElement>('[name=horario]');
    if(current&&next){current.innerHTML=next.innerHTML;current.disabled=next.disabled;current.value=scheduleDraft?.horario||'';}
    const submit=form.querySelector<HTMLButtonElement>('button.primary');if(submit)submit.disabled=busy||scheduleLoading;
    const message=root.querySelector<HTMLElement>('.dashboard-content>.form-error');if(message)message.textContent=error;
  }
  async function loadScheduleSlots(){
    const d=scheduleDraft;if(!d||d.es_bloqueo)return;
    const version=++scheduleVersion;scheduleLoading=true;updateScheduleOptions();
    try{const slots=await StackService.adminAvailability(d.fecha,d.lugar,d.id);if(version===scheduleVersion){scheduleSlots=slots;if(!slots.includes(d.horario)&&!(d.id && data?.citas.some(c=>c.id===d.id&&mexicoDate(c.fecha_hora)===d.fecha&&appointmentTime(c.fecha_hora)===d.horario)))d.horario='';}}
    catch(err){if(version===scheduleVersion){scheduleSlots=[];error=errorMessage(err);}}
    finally{if(version===scheduleVersion){scheduleLoading=false;updateScheduleOptions();}}
  }
  async function openScheduler(quoteId?:string,appointmentId?:string,block=false){
    const snapshot=data;if(!snapshot)return;
    const linked=quoteId?snapshot.citas.filter(c=>c.cotizacion_id===quoteId).sort((a,b)=>Number(inactiveAppointmentStatuses.includes(a.estado_cita))-Number(inactiveAppointmentStatuses.includes(b.estado_cita))||Date.parse(b.created_at||b.fecha_hora)-Date.parse(a.created_at||a.fecha_hora))[0]:undefined;
    const old=snapshot.citas.find(c=>c.id===(appointmentId||linked?.id));
    const quote=snapshot.cotizaciones_leads.find(q=>q.id===(old?.cotizacion_id||quoteId));
    scheduleVersion++;scheduleLoading=false;scheduleSlots=[];error='';notice='';
    scheduleDraft={...old,es_bloqueo:old?!!old.es_bloqueo:block,cotizacion_id:quote?.id||null,
      cliente_nombre:old?.cliente_nombre||quote?.cliente_nombre||'',cliente_whatsapp:old?.cliente_whatsapp||quote?.cliente_whatsapp||'',
      fecha:old?mexicoDate(old.fecha_hora):mexicoDate(),horario:old?appointmentTime(old.fecha_hora):block?'10:00':'',
      hora_fin:old?appointmentTime(new Date(Date.parse(old.fecha_hora)+Number(old.duracion_minutos)*60000).toISOString()):'11:00',lugar:old?.lugar||snapshot.config.lugares[0],estado_cita:old?.estado_cita||'Agendada'};
    await render();if(!scheduleDraft.es_bloqueo)await loadScheduleSlots();
    root.querySelector<HTMLElement>('#admin-schedule-title')?.focus();root.querySelector('.admin-schedule-panel')?.scrollIntoView({behavior:'smooth',block:'start'});
  }
  root.addEventListener('click',async event=>{
    const target=controlTarget(event).closest<HTMLElement>('[data-new-appointment],[data-new-block],[data-schedule-quote],[data-edit-appointment],[data-schedule-cancel]');
    if(!target||busy)return;
    if(target.hasAttribute('data-schedule-cancel')){scheduleDraft=null;scheduleVersion++;scheduleLoading=false;await render();return;}
    await openScheduler(target.dataset.scheduleQuote,target.dataset.editAppointment,target.hasAttribute('data-new-block'));
  });
  root.addEventListener('input',event=>{const target=controlTarget(event);if(scheduleDraft&&target.closest('#admin-schedule-form')&&target.name)scheduleDraft[target.name]=target.value;});
  root.addEventListener('change',async event=>{
    const target=controlTarget(event);if(!scheduleDraft||!target.closest('#admin-schedule-form'))return;
    scheduleDraft[target.name]=target.value;
    if(target.name==='cotizacion_id'){const id=target.value;await openScheduler(id||undefined);return;}
    if(['fecha','lugar'].includes(target.name))await loadScheduleSlots();
  });
  function events(){return data?renderActivityDashboard(data,activityState,StackService.mode()==='local',StackAnalytics.failures()):'';}

  function decorateInventoryTable(){
    const inv=root.querySelector<HTMLElement>('.admin-table')!;if(inv&&!root.querySelector('[data-sold-view]')){inv.classList.add('dashboard-inventory');inv.querySelectorAll<HTMLTableRowElement>('tbody tr').forEach(tr=>{const cells=tr.cells;if(cells.length<5)return;cells[0].innerHTML=`<span class="dash-sku">${cells[0].innerHTML}</span>`;cells[1].innerHTML=badge(cells[1].textContent.trim());const chip=cells[2].querySelector('.age-chip');const chipHtml=chip?.outerHTML||'';chip?.remove();const visibility=cells[2].querySelector('small');const visibilityText=visibility?.textContent||'';visibility?.remove();cells[2].innerHTML=badge(cells[2].textContent.trim())+`<small>${e(visibilityText)}</small>`+chipHtml;});inv.querySelector<HTMLElement>('thead th:last-child')!.textContent='Acciones';}
  }
  function fichaView(ops:ReturnType<typeof buildOperations>,id:string){
    const snapshot=data;if(!snapshot)return '';
    const op=ops.find(o=>o.id===id);
    return renderFicha(snapshot,op,{details:op?.quote?operationDetails(op.quote,snapshot):'',review:op?.quote?reviewForm(op.quote):'',schedule:scheduleForm(),busy});
  }
  // Pantalla de carga del panel: la misma cortina de marca que la portada.
  let veilShownAt=0,veilTimer:ReturnType<typeof setTimeout>|undefined;
  function showAdminLoader(label='Preparando tu panel…'){
    clearTimeout(veilTimer);let veil=document.getElementById('admin-loading');
    if(!veil){veil=document.createElement('div');veil.id='admin-loading';veil.className='storefront-loading admin-loading';document.body.append(veil);signal.addEventListener('abort',()=>veil?.remove(),{once:true});}
    veil.classList.remove('is-ready');veil.setAttribute('role','status');veil.setAttribute('aria-live','polite');veil.removeAttribute('aria-hidden');
    veil.innerHTML=`<span class="storefront-loading-brand"><img src="/assets/brand/vector/stack-horizontal-core-on-light.svg" width="190" height="61" alt="STACK" /></span><span class="storefront-loading-descriptor">PANEL DE OPERACIÓN</span><span class="storefront-loading-label">${e(label)}</span><span class="storefront-skeleton admin-skeleton" aria-hidden="true"><i class="sk-row"><i></i><i></i><i></i><i></i></i><i class="sk-hero"></i></span>`;
    veilShownAt=performance.now();
  }
  function hideAdminLoader(){
    const veil=document.getElementById('admin-loading');if(!veil)return;
    const wait=Math.max(0,550-(performance.now()-veilShownAt));
    veilTimer=setTimeout(()=>{veil.classList.add('is-ready');veil.removeAttribute('role');veil.setAttribute('aria-hidden','true');veilTimer=setTimeout(()=>veil.remove(),900);},wait);
  }
  let loginEmail='',justLoggedIn=false;
  function loginView(err:unknown){
    let session=false;try{session=!!sessionStorage.getItem('stack_token');}catch{/* Sin almacenamiento no hay sesión previa. */}
    const message=error||(session?errorMessage(err):'');
    return `<div class="admin-auth"><aside class="admin-auth-brand"><a href="#equipos" class="admin-auth-back">${icon('arrow-left')}Volver a STACK</a><img class="admin-auth-logo" src="/assets/brand/vector/stack-horizontal-on-black.svg" width="190" height="61" alt="STACK · Tecnología Premium"><div class="admin-auth-copy"><p class="admin-auth-eyebrow">Panel de operación</p><p class="admin-auth-claim">Buenas historias.<br>Mejores equipos.</p><p class="admin-auth-sub">Solicitudes, agenda, inventario y precios en un solo lugar.</p></div><img class="admin-auth-photo" src="/assets/macbook-dark.webp" alt="" aria-hidden="true" width="640" height="400"><span class="admin-auth-wordmark" aria-hidden="true">STACK<span></span></span></aside><section class="admin-auth-panel" aria-labelledby="admin-auth-title"><div class="admin-auth-card"><img class="admin-auth-mobile-logo" src="/assets/brand/vector/stack-horizontal-core-on-light.svg" width="150" height="48" alt="STACK"><a href="#equipos" class="admin-auth-mobile-back">${icon('arrow-left')}Volver a STACK</a><h1 id="admin-auth-title">Inicia sesión</h1><p class="admin-auth-intro">Acceso exclusivo para el equipo de STACK.</p><form id="login-form" class="admin-auth-form"><label class="auth-field"><span class="auth-label">Correo</span><span class="auth-input">${icon('mail')}<input name="email" type="email" required autocomplete="username" inputmode="email" autocapitalize="none" spellcheck="false" placeholder="nombre@correo.com" value="${e(loginEmail)}" ${message?'aria-invalid="true"':''} aria-describedby="auth-error"></span></label><label class="auth-field"><span class="auth-label">Contraseña</span><span class="auth-input">${icon('lock')}<input name="password" type="password" required autocomplete="current-password" placeholder="Tu contraseña" ${message?'aria-invalid="true"':''} aria-describedby="auth-error auth-caps"><button type="button" class="auth-toggle" data-toggle-password aria-label="Mostrar contraseña" aria-pressed="false">${icon('eye')}</button></span></label><p class="auth-caps" id="auth-caps" hidden>${icon('arrow-big-up')}Bloq Mayús está activado.</p><p class="auth-error" id="auth-error" role="alert" ${message?'':'hidden'}>${message?icon('circle-alert'):''}<span>${e(message)}</span></p><button class="auth-submit"><span>Entrar al panel</span>${icon('arrow-right')}</button></form><p class="auth-foot">${icon('shield-check')}Conexión cifrada · Solo cuentas autorizadas</p></div></section></div>`;
  }
  root.addEventListener('click',event=>{
    const toggle=(event.target as Element).closest<HTMLButtonElement>('[data-toggle-password]');if(!toggle)return;
    const input=toggle.parentElement?.querySelector<HTMLInputElement>('input')!;const visible=input.type==='password';
    input.type=visible?'text':'password';toggle.setAttribute('aria-pressed',String(visible));toggle.setAttribute('aria-label',visible?'Ocultar contraseña':'Mostrar contraseña');toggle.innerHTML=icon(visible?'eye-off':'eye');renderIcons();input.focus();
  },{signal});
  for(const type of ['keydown','keyup'] as const)root.addEventListener(type,event=>{const target=event.target as HTMLInputElement;if(target.name!=='password'||!target.closest('#login-form'))return;const caps=root.querySelector<HTMLElement>('#auth-caps');if(caps)caps.hidden=!(event as KeyboardEvent).getModifierState?.('CapsLock');},{signal});
  async function render(cached=false){
    const veil=!(cached&&data)&&!data&&!signal.aborted&&location.hash.startsWith('#admin')&&(justLoggedIn||!root.querySelector('#login-form'));
    if(veil)showAdminLoader(justLoggedIn?'Entrando a tu panel…':undefined);justLoggedIn=false;
    try{await paint(cached);}finally{if(root.querySelector('#login-form'))renderIcons();if(veil)hideAdminLoader();}
  }
  async function paint(cached=false){if(signal.aborted)return;
    try{if(!(cached&&data))data=await StackService.admin();}catch(err){root.innerHTML=loginView(err);return;}
    const parts=location.hash.split('/'),requested=parts[1]||'hoy',tab=tabs.some(([k])=>k===requested)?requested:'hoy',title=tabs.find(([k])=>k===tab)?.[1] || 'Hoy',sub=parts[2]||'',sub2=parts[3]||'';
    if(tab==='precios'&&!masterDraft&&!parsed){const key=JSON.stringify([priceQuery,pricePage,priceFamily]);if(key!==priceKey){try{const page=await StackService.priceCatalog(priceQuery,pricePage,priceFamily,true);priceRows=page.items;priceMore=page.hasMore;priceKey=key;}catch(err){error=errorMessage(err);}}}
    const pathKey=[tab,sub].join('/');if(lastPath&&pathKey!==lastPath){notice='';error='';}lastPath=pathKey;
    const fresh=intentHash!==location.hash;
    if(fresh&&tab==='inventario'&&sub==='nuevo')edit='new';
    const pendingScheduler=fresh&&(tab==='citas'&&(sub==='nueva'||sub==='bloqueo')?sub:tab==='operacion'&&sub2==='reprogramar'?'reprogramar':'');
    intentHash=location.hash;
    const ops=buildOperations(data),navKey=tab==='operacion'||tab==='cotizaciones'?'operaciones':tab==='inicio'?'hoy':tab;
    const legacy=!['hoy','operaciones','operacion','promociones'].includes(tab);
    if(tab==='promociones')await promotionsAdmin.load();
    const view=tab==='hoy'?renderToday(data,ops,busy):tab==='operaciones'?renderOperations(ops,opKind,busy):tab==='operacion'?fichaView(ops,sub):(({inicio:home,inventario:inventory,precios:prices,cotizaciones:leads,citas:appointments,configuracion:settings,eventos:events,promociones:promotionsAdmin.view} as Record<string, () => string>)[tab]());
    root.innerHTML=`<div class="p-shell is-${tab} ${tab==='citas'?'dashboard-calendar':tab==='eventos'?'dashboard-activity':''}">${renderPanelHeader(navKey,activeCount(ops),StackService.mode()==='local')}<main class="p-content dashboard-content"><div class="p-tools-slot"></div>${legacy?`<div class="p-legacy-head"><h1>${title}</h1></div>`:''}<p class="form-error" role="alert">${e(error)}</p><p class="admin-status" role="status">${e(notice)}</p><div class="admin-attention-slot">${['citas','hoy','operaciones','operacion'].includes(tab)?'':renderAdminAttention(data)}</div>${view}</main>${renderTabBar(navKey)}</div>${deleteAppointmentDialog()}${deleteInventoryDialog()}${quickSaleDialog()}${photosDialog()}${closeOperationDialog()}${finishDialog()}`;
    const tools=root.querySelector<HTMLElement>('.admin-tools');if(tools&&!['precios','cotizaciones'].includes(tab))root.querySelector<HTMLElement>('.p-tools-slot')!.append(tools);
    if(tab==='precios'){const upload=root.querySelector<HTMLElement>('.upload-button');if(upload)root.querySelector<HTMLElement>('.p-tools-slot')!.append(upload);}
    if(tab==='inventario')decorateInventoryTable();
    {const search=root.querySelector<HTMLInputElement>('#admin-search');if(search&&tab==='inventario')search.value=inventoryQuery;}
    const finishModal=root.querySelector<HTMLDialogElement>('#finish-operation-dialog');if(finishModal&&!finishModal.open)finishModal.showModal();
    const closeDialog=root.querySelector<HTMLDialogElement>('#close-operation-dialog');if(closeDialog&&!closeDialog.open)closeDialog.showModal();
    const inventoryDialog=root.querySelector<HTMLDialogElement>('#delete-inventory-dialog');if(inventoryDialog&&!inventoryDialog.open)inventoryDialog.showModal();
    const saleDialog=root.querySelector<HTMLDialogElement>('#quick-sale-dialog');if(saleDialog&&!saleDialog.open)saleDialog.showModal();
    const photosModal=root.querySelector<HTMLDialogElement>('#photos-dialog');if(photosModal&&!photosModal.open)photosModal.showModal();
    const deleteDialog=root.querySelector<HTMLDialogElement>('#delete-appointment-dialog');if(deleteDialog&&!deleteDialog.open)deleteDialog.showModal();
    document.title=`${title} | STACK Operación`;if(lastTab!==tab||location.hash==='#admin')window.scrollTo({top:0,behavior:'instant'});lastTab=tab;renderIcons();
    if(pendingScheduler){const op=pendingScheduler==='reprogramar'?ops.find(o=>o.id===sub):undefined;await openScheduler(op?.quoteId||undefined,op?.appointmentId||undefined,pendingScheduler==='bloqueo');}
  }

  root.addEventListener('click',async event=>{
    const target=controlTarget(event).closest<HTMLElement>('[data-inventory-visibility],[data-hidden-inventory]');if(!target||busy)return;
    if(target.dataset.hiddenInventory){event.preventDefault();inventoryNavigationId=target.dataset.hiddenInventory;location.hash='admin/inventario';return;}
    const item=data?.inventario.find(i=>i.id===target.dataset.inventoryVisibility);if(!item)return;
    const visible=!isInventoryPublished(item);busy=true;error='';notice='';target.setAttribute('disabled','');
    try{await StackService.inventoryVisibility(item.id,visible);notice=visible?'Equipo visible nuevamente en el catálogo.':'Equipo oculto del catálogo. Sigue disponible en administración.';await StackMVP.refresh();}
    catch(err){error=errorMessage(err);}finally{busy=false;await render();}
  });

  root.addEventListener('click',async event=>{
    const target=controlTarget(event).closest<HTMLElement>('[data-approve-trade-in]');
    if(!target || busy)return;
    busy=true;error='';notice='';target.setAttribute('disabled','');
    try{await StackService.approveTradeIn(target.dataset.approveTradeIn!);notice='Revisión autorizada y equipo apartado provisionalmente. La solicitud sigue pendiente; ya puedes agendar la cita.';await StackMVP.refresh();}
    catch(err){error=errorMessage(err);}
    finally{busy=false;await render();}
  });

  root.addEventListener('click',event=>{
    const target=controlTarget(event).closest<HTMLElement>('[data-calendar-day],[data-calendar-step],[data-calendar-today],[data-calendar-view],[data-calendar-appointment],[data-calendar-close]');
    if(!target)return;
    if(target.dataset.calendarDay)calendarState.day=target.dataset.calendarDay;
    if(target.dataset.calendarStep)calendarState.day=shiftDay(calendarState.day,Number(target.dataset.calendarStep));
    if(target.hasAttribute('data-calendar-today'))calendarState.day=mexicoDate();
    if(target.dataset.calendarView)calendarState.view=target.dataset.calendarView==='list'?'list':'week';
    if(target.dataset.calendarAppointment)calendarState.appointmentId=target.dataset.calendarAppointment;
    else calendarState.appointmentId=null;
    calendarState.month=calendarState.day.slice(0,7);
    refreshCalendar();
    if(target.dataset.calendarAppointment){root.querySelector<HTMLElement>('#appointment-detail-title')?.focus({preventScroll:true});root.querySelector('.week-detail')?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'nearest'});}
    else {const selector=target.dataset.calendarDay?`[data-calendar-day="${calendarState.day}"]`:target.hasAttribute('data-calendar-today')?'[data-calendar-today]':target.dataset.calendarStep?`[data-calendar-step="${target.dataset.calendarStep}"]`:target.dataset.calendarView?`[data-calendar-view="${calendarState.view}"]`:'[data-calendar-view="week"]';root.querySelector<HTMLElement>(selector)?.focus({preventScroll:true});}
  }, {signal});
  root.addEventListener('change',event=>{
    const target=controlTarget(event);
    if(target.hasAttribute('data-calendar-filter')){calendarState.status=target.value;calendarState.appointmentId=null;refreshCalendar();root.querySelector<HTMLElement>('[data-calendar-filter]')?.focus({preventScroll:true});}
    if(target.hasAttribute('data-calendar-date')&&/^\d{4}-\d{2}-\d{2}$/.test(target.value)){calendarState.day=target.value;calendarState.month=target.value.slice(0,7);calendarState.appointmentId=null;refreshCalendar();root.querySelector<HTMLElement>('[data-calendar-date]')?.focus({preventScroll:true});}
  }, {signal});
  root.addEventListener('input',event=>{const target=controlTarget(event);if(target.hasAttribute('data-calendar-search')){calendarState.search=target.value;refreshCalendar(true);}}, {signal});

  root.addEventListener('change',event=>{
    const target=controlTarget(event);
    if(target.hasAttribute('data-activity-period')){activityState.period=target.value as ActivityState['period'];activityState.limit=12;refreshActivity();root.querySelector<HTMLElement>('[data-activity-period]')?.focus({preventScroll:true});}
    if(target.hasAttribute('data-activity-category')){activityState.category=target.value;activityState.limit=12;refreshActivity();root.querySelector<HTMLElement>('[data-activity-category]')?.focus({preventScroll:true});}
  }, {signal});
  root.addEventListener('click',event=>{if(controlTarget(event).closest('[data-activity-more]')){activityState.limit+=12;refreshActivity();root.querySelector<HTMLElement>('[data-activity-more]')?.focus({preventScroll:true});}}, {signal});

  root.addEventListener('invalid',event=>{
    const target=event.target as HTMLElement;if(!target.closest('#inventory-form,#config-form'))return;
    let parent=target.parentElement;while(parent){if(parent instanceof HTMLDetailsElement)parent.open=true;parent=parent.parentElement;}
  },{capture:true,signal});
  root.addEventListener('change',event=>{const target=controlTarget(event);if(target.name!=='legal_aprobado'||!target.closest('#config-form'))return;const required=(target as HTMLInputElement).checked;['version_privacidad','privacidad'].forEach(name=>{const field=root.querySelector<HTMLInputElement|HTMLTextAreaElement>(`#config-form [name="${name}"]`);if(!field)return;field.required=required;const marker=field.closest('label')?.querySelector<HTMLElement>('.equipment-requirement');if(marker){marker.textContent=required?'Obligatorio':'Opcional';marker.classList.toggle('is-required',required);}});}, {signal});
  root.addEventListener('change',event=>{const target=controlTarget(event);if(target.hasAttribute('data-inventory-status')){inventoryStatus=target.value;void render();}if(target.hasAttribute('data-inventory-order')){inventoryOrder=target.value as InventoryOrder;void render();}},{signal});
  root.addEventListener('change',event=>{const target=controlTarget(event);if(target.name==='estado'&&target.closest('#inventory-form')){const sale=root.querySelector<HTMLElement>('.equipment-sale');if(sale){const required=target.value==='Vendido';sale.hidden=!required;sale.querySelectorAll<HTMLInputElement|HTMLSelectElement>('[data-sale-required]').forEach(control=>{control.required=required;const marker=control.closest('label')?.querySelector<HTMLElement>('.equipment-requirement');if(marker){marker.textContent=required?'Obligatorio':'Opcional';marker.classList.toggle('is-required',required);}});}}}, {signal});
  root.addEventListener('click',event=>{const target=controlTarget(event).closest<HTMLElement>('[data-new],[data-edit],[data-copy],[data-cancel],[data-logout],[data-cancel-import],[data-inv-view]');if(!target)return;error='';notice='';if(target.dataset.invView)inventoryView=target.dataset.invView==='vendidos'?'vendidos':'venta';if(target.hasAttribute('data-new'))edit='new';if(target.dataset.edit)edit=target.dataset.edit;if(target.dataset.copy){edit='new';render().then(()=>{const i=data?.inventario.find(i=>i.id===target.dataset.copy);if(!i)return;root.querySelector<HTMLElement>('#inventory-form')!.outerHTML=itemForm({marca:i.marca,familia:i.familia,subfamilia:i.subfamilia,modelo:i.modelo,especificaciones:i.especificaciones,clasificacion:'A',accesorios_incluidos:i.accesorios_incluidos});root.querySelector<HTMLElement>('.equipment-editor h2')?.focus();});return;}if(target.hasAttribute('data-cancel'))edit=null;if(target.hasAttribute('data-cancel-import'))parsed=null;if(target.hasAttribute('data-logout'))StackService.logout();render().then(()=>{if(edit)root.querySelector<HTMLElement>('.equipment-editor h2')?.focus();});}, {signal});
  root.addEventListener('input',event=>{if(controlTarget(event).id==='admin-search'){inventoryQuery=controlTarget(event).value;if(inventoryView!=='vendidos'){const template=document.createElement('template');template.innerHTML=inventory();const current=root.querySelector('[data-inventory-results]'),next=template.content.querySelector('[data-inventory-results]');if(current&&next)current.replaceWith(next);decorateInventoryTable();return;}const q=inventoryQuery.toLowerCase();let visible=0;root.querySelectorAll<HTMLElement>('.admin-table tbody tr').forEach(r=>{r.hidden=!r.textContent.toLowerCase().includes(q);if(!r.hidden)visible++;});let empty=root.querySelector<HTMLElement>('#admin-search-empty')!;if(!empty){empty=document.createElement('p');empty.id='admin-search-empty';empty.className='admin-empty';empty.setAttribute('role',String('status'));root.querySelector<HTMLElement>('.admin-table-wrap')!.after(empty);}empty.hidden=visible>0;empty.textContent=`No se encontraron equipos para “${controlTarget(event).value}”.`;}}, {signal});
  root.addEventListener('change',async event=>{if(controlTarget(event).id==='inventory-photos'){const field=root.querySelector<HTMLTextAreaElement>('[name=imagenes]')!,files=[...(controlTarget(event).files || [])],current=field.value.split(/\r?\n/).filter(Boolean);if(current.length+files.length>5){root.querySelector<HTMLElement>('#upload-status')!.textContent='Máximo 5 fotografías.';return;}try{root.querySelector<HTMLElement>('#upload-status')!.textContent='Subiendo fotografías…';for(const file of files){const result=await StackService.upload(file);current.push(result.url);}field.value=current.join('\n');root.querySelector<HTMLElement>('#upload-status')!.textContent='Fotos listas. Guarda el equipo para conservarlas.';}catch(err){root.querySelector<HTMLElement>('#upload-status')!.textContent=errorMessage(err);}return;}if(!['prices-csv','stock-csv'].includes(controlTarget(event).id))return;importMode=controlTarget(event).id==='stock-csv'?'stock':'precios';try{const file=controlTarget(event).files?.[0];if(!file)return;parsed=C.csv(await file.text());masterDraft=null;masterSummary=null;masterOffset=0;if(importMode==='precios'&&parsed.headers.includes('BoxID')){masterDraft=prepareMasterCSV(parsed);parsed=null;masterSummary=await StackService.importSummary(masterDraft.rows.map(r=>r.box_id));}mapping={};error='';notice='';await render();}catch(err){error=errorMessage(err);await render();}}, {signal});
  root.addEventListener('submit',async event=>{
    event.preventDefault();if(busy)return;const form=event.target as HTMLFormElement;if(!form.reportValidity())return;const f: Record<string,string>=Object.fromEntries(Array.from(new FormData(form),([k,v])=>[k,typeof v==='string'?v:v.name]));error='';notice='';busy=true;
    try{
      if(form.id==='price-search-form'){priceQuery=f.q.trim();priceFamily=f.familia;pricePage=0;return;}
      if(form.id==='quote-search-form'){quoteSearch=f.q.trim();quoteFilter=f.tipo;return;}
      if(form.id==='master-import-form'){
        form.querySelectorAll<HTMLButtonElement>('button').forEach(button=>button.disabled=true);
        if(!masterDraft||!masterSummary)throw new Error('Revisa la importación antes de continuar.');
        for(;masterOffset<masterDraft.rows.length;){const batch=masterDraft.rows.slice(masterOffset,masterOffset+1000);await StackService.importCatalog(batch);masterOffset+=batch.length;const progress=root.querySelector('#master-progress');if(progress)progress.textContent=`${masterOffset.toLocaleString('es-MX')} de ${masterDraft.rows.length.toLocaleString('es-MX')} referencias guardadas.`;}
        notice=`${masterOffset.toLocaleString('es-MX')} referencias importadas. Se excluyeron ${masterDraft.excluded.length.toLocaleString('es-MX')} filas.`;masterDraft=null;masterSummary=null;masterOffset=0;priceKey='';return;
      }
      if(form.id==='login-form'){loginEmail=f.email;const submit=form.querySelector<HTMLButtonElement>('.auth-submit');if(submit){submit.disabled=true;submit.classList.add('is-busy');submit.querySelector('span')!.textContent='Entrando…';}await StackService.login(f.email,f.password);loginEmail='';justLoggedIn=true;}else{const snapshot=data;if(!snapshot)throw new Error('Carga el panel antes de guardar.');
      if(form.id==='finish-operation-form'){if(!finishingQuoteId)throw new Error('Selecciona una operación.');await StackService.completeOperation(finishingQuoteId,{monto_compra:Number(f.monto_compra),precio_publicacion:Number(f.precio_publicacion),forma_pago:f.forma_pago,expected_credit:Number(f.expected_credit),expected_difference:Number(f.expected_difference)});finishingQuoteId=null;notice='Operación concretada. Inventario y visita registrados. Revisa la ficha del producto recibido antes de publicarlo.';}
      if(form.id==='close-operation-form'){
        if(!closingOperation)throw new Error('Selecciona una operación.');
        const input={cerrar_operacion:true,motivo_cierre:f.motivo_cierre,decision_apartado:f.decision_apartado};
        if(closingOperation.appointmentId)await StackService.save('citas',{id:closingOperation.appointmentId,...input});
        else await StackService.save('cotizaciones_leads',{id:closingOperation.quoteId,resultado_operacion:'Compra no concretada',...input});
        closingOperation=null;closingReason='';notice='Operación cerrada. El motivo y el historial se conservaron.';
      }
      if(form.id==='quick-sale-form'){
        const item=snapshot.inventario.find(i=>i.id===quickSaleId);if(!item)throw new Error('Selecciona un equipo.');
        const price=Number(f.precio_final_venta);if(!(price>0))throw new Error('Escribe el precio final.');
        if(saleQuoteId){
          const quote=snapshot.cotizaciones_leads.find(q=>q.id===saleQuoteId);if(!quote)throw new Error('Solicitud no encontrada.');
          const appointment=operationAppointment(snapshot.citas,quote.id),amounts=operationAmounts({...quote,monto_oferta_final:Number(f.monto_compra)},appointment,item,snapshot.config,price);
          await StackService.completeOperation(saleQuoteId,{monto_compra:Number(f.monto_compra),precio_final_venta:price,comprador:f.comprador.trim(),fecha_venta:`${f.fecha_venta}T12:00:00-06:00`,precio_publicacion:Number(f.precio_publicacion),forma_pago:f.forma_pago_venta,expected_credit:amounts.credit,expected_difference:amounts.difference});
        }else await StackService.registerSale(item.id,{cita_id:f.cita_id||null,precio_final_venta:price,comprador:f.comprador.trim(),forma_pago_venta:f.forma_pago_venta,fecha_venta:`${f.fecha_venta}T12:00:00-06:00`});
        StackAnalytics.track('venta_registrada',{producto_id:item.id,sku:item.sku});
        quickSaleId=null;saleQuoteId=null;saleAppointmentId=null;notice=`Venta registrada: ${item.modelo} · ${item.sku} por ${C.money(price)}. Revísala en la vista Vendidos.`;
      }
      if(form.id==='delete-inventory-form'){
        if(!deletingInventoryId)throw new Error('Selecciona un equipo.');
        const expected=inventoryDeletionSummary(snapshot,deletingInventoryId);
        form.querySelectorAll<HTMLButtonElement>('button').forEach(button=>button.disabled=true);
        await StackService.deleteInventory(deletingInventoryId,deleteInventoryAll,expected);
        deletingInventoryId=null;deleteInventoryAll=false;edit=null;notice='Equipo eliminado. Las ventas registradas se conservan.';
      }
      if(form.id==='delete-appointment-form'){
        const id=deletingAppointmentId;if(!id)throw new Error('Selecciona una cita o bloqueo para eliminar.');
        form.querySelectorAll<HTMLButtonElement>('button').forEach(button=>button.disabled=true);
        const result=await StackService.deleteAppointment(id);deletingAppointmentId=null;
        if(calendarState.appointmentId===id)calendarState.appointmentId=null;
        if(scheduleDraft?.id===id){scheduleDraft=null;scheduleVersion++;scheduleLoading=false;}
        notice=result.es_bloqueo?'Bloqueo eliminado. El horario está disponible.':'Cita eliminada. El horario está disponible.';
      }
      if(form.id==='request-visit-form'){
        requestEdits[form.dataset.requestQuote!]=f;
        await StackService.manageRequest(form.dataset.requestQuote!,{id:f.cita_id||undefined,fecha_hora:`${f.fecha}T${f.horario}:00-06:00`,lugar:f.lugar,cliente_nombre:f.cliente_nombre,cliente_whatsapp:f.cliente_whatsapp,estado_cita:f.estado_cita,decision_apartado:f.decision_apartado,motivo_estado:f.motivo_estado});
        delete requestEdits[form.dataset.requestQuote!];
        notice=f.estado_cita==='Agendada'?'Solicitud aceptada y visita confirmada. Los datos y el apartado quedaron actualizados.':'Visita actualizada.';
      }
      if(form.id==='admin-schedule-form'){
        const draft=scheduleDraft;if(!draft)throw new Error('Abre el formulario de cita antes de guardar.');
        const result=await StackService.scheduleAppointment({id:draft.id,cotizacion_id:draft.cotizacion_id,es_bloqueo:!!draft.es_bloqueo,
          fecha_hora:`${f.fecha}T${f.horario}:00-06:00`,fin_bloqueo:draft.es_bloqueo?`${f.fecha}T${f.hora_fin}:00-06:00`:undefined,
          lugar:f.lugar,cliente_nombre:f.cliente_nombre,cliente_whatsapp:f.cliente_whatsapp,estado_cita:f.estado_cita,motivo_bloqueo:f.motivo_bloqueo,decision_apartado:f.decision_apartado});
        calendarState.day=mexicoDate(result.fecha_hora);calendarState.month=calendarState.day.slice(0,7);calendarState.appointmentId=result.id;
        scheduleDraft=null;scheduleVersion++;scheduleLoading=false;notice=result.es_bloqueo?'Bloqueo interno guardado.':'Cita guardada. Día y horario reservados.';
      }
      if(form.id==='recommendations-form'){
        const settings=validateRecommendations({mode:f.recommendation_mode,productIds:[0,1,2].map(index=>f[`recommendation_${index}`]).filter(Boolean),otherCategories:!!f.recommendation_other});
        await StackService.saveRecommendations(form.dataset.recommendationProduct!,settings);notice='Recomendaciones guardadas. El catálogo refleja el cambio.';
      }
      if(form.id==='inventory-form'){
        const old=snapshot.inventario.find(i=>i.id===edit)||{};
        const item: DataRecord={...old,...Object.fromEntries(['marca','familia','subfamilia','modelo','descripcion_estetica','imei','numero_serie','fecha_compra','proveedor_origen','forma_pago_compra','origen','estado','garantia','etiqueta_comercial','comprador','forma_pago_venta'].map(k=>[k,f[k]])),especificaciones:Object.fromEntries(['color','capacidad','ram','procesador','resumen'].map(k=>[k,f[k]])),accesorios_incluidos:f.accesorios.split(',').map(v=>v.trim()).filter(Boolean),imagenes:f.imagenes.split(/\r?\n/).map(v=>v.trim()).filter(Boolean).slice(0,5),clasificacion:f.clasificacion,destacado:!!f.destacado,mostrar_vendido:!!f.mostrar_vendido};
        for(const k of ['costo','precio_publicacion','precio_minimo','bateria_porcentaje','bateria_ciclos','estetica_score','precio_final_venta'])item[k]=f[k]===''?null:Number(f[k]);
        item.fecha_venta=f.fecha_venta?`${f.fecha_venta}T12:00:00-06:00`:null;
        if(item.imagenes.some((v: string)=>!/^https:\/\//.test(v)&&!/^assets\/[a-zA-Z0-9._-]+$/.test(v)&&!(StackService.mode()==='local'&&/^data:image\/(jpeg|png|webp);base64,/.test(v))))throw new Error('Usa imágenes HTTPS o rutas assets/ válidas.');
        await StackService.save('inventario',item);if(item.estado==='Vendido')StackAnalytics.track('venta_registrada',{producto_id:old.id,sku:old.sku});edit=null;notice='Equipo guardado. El catálogo refleja el cambio.';
      }
      if(form.id==='stock-import-form'){const rows=C.stockCSV(parsed || {headers:[],rows:[]},f);if(!rows.length)throw new Error('El archivo no contiene filas Stock válidas.');const result=await StackService.importStock(rows);parsed=null;notice=result.count+' equipos importados.';}if(form.id==='csv-form'){mapping=f;const rows=C.referenciasCSV(parsed || {headers:[],rows:[]},f);const result=await StackService.importPrices(rows);notice=`${result.count} referencias importadas.`;parsed=null;}
      if(form.id==='config-form'){
        const config: DataRecord={...snapshot.config,...f,legal_aprobado:!!f.legal_aprobado};
        for(const k of ['familias','reglas','accesorios']){try{config[k]=JSON.parse(f[k]);}catch{throw new Error(`Revisa el formato de ${k}.`);}}
        config.lugares=f.lugares.split(/\r?\n/).map(value=>value.trim()).filter(Boolean);
        config.horarios=f.horarios.split(/\r?\n/).map(value=>value.trim()).filter(Boolean);
        config.dias_abiertos=Array.from({length:7},(_,index)=>index).filter(index=>!!f[`dia_${index}`]);
        for(let index=0;index<7;index++)delete config[`dia_${index}`];
        for(const k of ['bonificacion_trade_in','ajuste_plaza','diferencia_cex','margen_minimo','capital_maximo','duracion_cita'])config[k]=Number(f[k]);
        if(!Object.keys(config.familias).length||Object.values(config.familias as Record<string, DataRecord>).some(v=>!Array.isArray(v.marcas)||!Array.isArray(v.modelos))||!Array.isArray(config.lugares)||!config.lugares.length||config.horarios.some((h: string)=>!/^([01]\d|2[0-3]):[0-5]\d$/.test(h))||config.dias_abiertos.some((d: number)=>!Number.isInteger(d)||d<0||d>6))throw new Error('Revisa familias, lugares, horarios y días abiertos.');
        if(config.legal_aprobado&&(!config.privacidad.trim()||config.version_privacidad==='pendiente'))throw new Error('Completa texto y versión antes de marcar aprobado.');await StackService.save('config',config);notice='Configuración guardada.';
      }
      if(form.dataset.appointment){const row=snapshot.citas.find(c=>c.id===form.dataset.appointment);await StackService.save('citas',{...row,estado_cita:f.estado_cita,decision_apartado:f.decision_apartado,motivo_estado:f.motivo_estado});if(f.estado_cita==='Asistió'||f.estado_cita==='No asistió')StackAnalytics.track(f.estado_cita==='Asistió'?'asistencia_registrada':'inasistencia_registrada');notice='Estado de cita actualizado.';}
      if(form.dataset.review){
        const q=snapshot.cotizaciones_leads.find(q=>q.id===form.dataset.review);if(!q)throw new Error('Cotización no encontrada.');
        const revisionEquipo=physicalReview(f);
        if(f.monto_manual)revisionEquipo.valoracion_manual={monto:Number(f.monto_manual),motivo:f.motivo_manual};
        const monto=StackService.mode()==='local'?reviewQuoteAmount(q,{...f,revision_equipo:revisionEquipo},await StackService.referencesFor(q.especificaciones_declaradas||{}),snapshot.config):q.monto_oferta_final;
        await StackService.save('cotizaciones_leads',{...q,...f,especificaciones_declaradas:{...q.especificaciones_declaradas,_revision_presencial:{...q.especificaciones_declaradas?._revision_presencial,...revisionEquipo}},monto_oferta_final:monto});
        quoteFocus=q.id;notice='Revisión y oferta final guardadas. Revisa los importes antes de concretar la operación.';
      }
      }
      await StackMVP.refresh();
    }catch(err){error=errorMessage(err);}finally{busy=false;await render();}
  }, {signal});
  root.addEventListener('click',async event=>{
    const target=controlTarget(event).closest<HTMLElement>('[data-op-confirm],[data-op-attend],[data-op-kind],[data-inv-filter]');if(!target)return;
    if(target.dataset.opKind){opKind=target.dataset.opKind;await render(true);root.querySelector<HTMLElement>('[data-op-kind][aria-pressed=true]')?.focus({preventScroll:true});return;}
    if(target.dataset.invFilter){invFilter=target.dataset.invFilter as InventoryFilter;inventoryView='venta';await render(true);root.querySelector<HTMLElement>('[data-inv-filter][aria-pressed=true]')?.focus({preventScroll:true});return;}
    if(busy||!data)return;
    const attend=!!target.dataset.opAttend,row=data.citas.find(c=>c.id===(target.dataset.opAttend||target.dataset.opConfirm));if(!row)return;
    busy=true;error='';notice='';target.setAttribute('disabled','');
    try{
      await StackService.save('citas',{...row,estado_cita:attend?'Asistió':'Agendada'});
      if(attend)StackAnalytics.track('asistencia_registrada');
      notice=attend?'Asistencia registrada. La operación pasó a revisión.':'Visita confirmada.';await StackMVP.refresh();
    }catch(err){error=errorMessage(err);}finally{busy=false;await render();}
  },{signal});
  root.addEventListener('input',event=>{
    const input=controlTarget(event);if(input.id!=='admin-search'||root.querySelector('[data-inventory-results]'))return;
    const q=(input as HTMLInputElement).value.trim().toLowerCase();let visible=0,total=0;
    root.querySelectorAll<HTMLElement>('[data-search],.admin-table tbody tr').forEach(r=>{total++;r.hidden=!!q&&!(r.dataset.search||r.textContent.toLowerCase()).includes(q);if(!r.hidden)visible++;});
    if(!total)return;
    let empty=root.querySelector<HTMLElement>('#admin-search-empty');
    if(!empty){empty=document.createElement('p');empty.id='admin-search-empty';empty.className='admin-empty';empty.setAttribute('role','status');root.querySelector('.p-content')?.append(empty);}
    empty.hidden=visible>0||!q;empty.textContent=`No se encontró nada para “${(input as HTMLInputElement).value}”.`;
  },{signal});
  document.addEventListener('keydown',event=>{if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'&&!root.hidden){event.preventDefault();root.querySelector<HTMLInputElement>('#admin-search')?.focus();}},{signal});
  window.addEventListener('hashchange',()=>{edit=inventoryNavigationId;inventoryNavigationId=null;deletingInventoryId=null;deleteInventoryAll=false;quickSaleId=null;saleQuoteId=null;saleAppointmentId=null;photosId=null;photosDraft=[];photosStatus='';deletingAppointmentId=null;closingOperation=null;scheduleDraft=null;scheduleVersion++;scheduleLoading=false;error='';notice='';}, {signal});
  const attentionTimer=window.setInterval(()=>{
    if(!data||root.hidden||!location.hash.startsWith('#admin/inicio')||document.hidden||busy||scheduleDraft||closingOperation||root.querySelector('.admin-follow-up')?.contains(document.activeElement))return;
    const current=root.querySelector('.admin-follow-up');
    if(current)current.outerHTML=renderAdminAttention(data,true,busy);

  },30000);
  signal.addEventListener('abort',()=>clearInterval(attentionTimer),{once:true});
  return {render};
})();


// ---- Navegación y fichas ----
const StackMVP = (() => {
  const C=StackCore, esc=C.escape;
  let items: DataRecord[]=[], ready: Promise<void>;
  let promos: Promotion[]=[], stopPromotions=()=>{};
  let stockFilter='Todos',catalogFilters:CatalogFilters={},catalogScroll=0,restoreCatalogPosition=false;
  let catalogOptionsOpen=false;
  const catalogStorageKey=`stack_catalog_view_v1_${demo?'demo':'site'}`;
  try { const saved=JSON.parse(sessionStorage.getItem(catalogStorageKey)||'null');if(saved){
    catalogFilters=restoreCatalogFilters(saved.filters);filter=catalogFilters.family||'Todos';brandFilter=catalogFilters.brand||'Todas';searchQuery=catalogFilters.query||'';stockFilter=catalogFilters.availability||'Todos';
    catalogScroll=typeof saved.scroll==='number'&&Number.isFinite(saved.scroll)?Math.max(0,saved.scroll):0;restoreCatalogPosition=!!saved.returning;catalogOptionsOpen=!matchMedia('(max-width:760px)').matches&&typeof saved.optionsOpen==='boolean'?saved.optionsOpen:catalogOptionsOpen;
  }}catch{/* Use the current catalogue if storage is unavailable. */}
  function saveCatalogState(){try{const panel=document.querySelector<HTMLElement>('.catalog-refine-panel');if(panel)catalogOptionsOpen=!panel.hidden;
    sessionStorage.setItem(catalogStorageKey,JSON.stringify({filters:{...catalogFilters,query:searchQuery,family:filter,brand:brandFilter,availability:stockFilter},scroll:catalogScroll,returning:restoreCatalogPosition,optionsOpen:catalogOptionsOpen}));
  }catch{/* Filters remain usable without browser storage. */}}
  persistCatalogState=()=>{saveCatalogState();renderActiveFilters();};
  showCatalogResults=()=>{restoreCatalogPosition=false;saveCatalogState();const pagePath=location.pathname.startsWith('/equipos/')?'/':location.pathname;history.pushState(null,'',`${pagePath}${location.search}#equipos`);route();byId('equipos').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});};
  function catalogRefinements(){
    const capacities=[...new Set([...products.map(catalogCapacity).filter((v):v is string=>!!v),...(catalogFilters.capacity?[catalogFilters.capacity]:[])])].sort((a,b)=>a.localeCompare(b,'es-MX',{numeric:true}));
    const brands=[...new Set([...products.map(p=>p.brand),...(brandFilter!=='Todas'?[brandFilter]:[])])].sort();
    const options=(name:string,values:[string,string][],selected:string,extra='')=>`<select name="${name}" ${extra}>${values.map(([value,label])=>`<option value="${esc(value)}" ${value===selected?'selected':''}>${esc(label)}</option>`).join('')}</select>`;
    const sort=options('sort',[['default','Selección de STACK'],['price-asc','Menor precio'],['price-desc','Mayor precio'],['name','Nombre']],catalogFilters.sort||'default','form="catalog-refine-form"');
    return `<div class="catalog-toolbar"><button type="button" class="filter-toggle" data-filter-toggle aria-expanded="${catalogOptionsOpen}" aria-controls="catalog-refine-panel">${icon('sliders-horizontal')}Filtros<span class="filter-count" id="filter-count" hidden></span></button><label class="sort-field"><span>Ordenar por</span>${sort}</label></div>
    <div class="catalog-refine-panel" id="catalog-refine-panel" ${catalogOptionsOpen?'':'hidden'}><div class="sheet-head"><strong>Filtros</strong><button type="button" class="sheet-close" data-filter-toggle aria-label="Cerrar filtros">${icon('x')}</button></div><form id="catalog-refine-form"><label class="refine-field"><span>Marca</span><select id="brand-filter"><option value="Todas">Todas</option>${brands.map(b=>`<option ${brandFilter===b?'selected':''}>${esc(b)}</option>`).join('')}</select></label><label class="refine-field"><span>Disponibilidad</span><select id="stock-filter"><option value="Todos">Todos los estados</option>${['Stock','Apartado','Vendido'].map(v=>`<option value="${v}" ${stockFilter===v?'selected':''}>${v==='Stock'?'Disponible':v}</option>`).join('')}</select></label><label class="refine-field"><span>Condición</span>${options('condition',[['','Cualquiera'],['A','A · Excelente'],['B','B · Buena'],['C','C · Con desgaste']],catalogFilters.condition||'')}</label><label class="refine-field"><span>Capacidad</span>${options('capacity',[['','Cualquiera'],...capacities.map(c=>[c,c] as [string,string])],catalogFilters.capacity||'')}</label><fieldset class="refine-price"><legend>Precio (MXN)</legend><div><input type="number" name="minimum" min="0" step="1" inputmode="numeric" aria-label="Precio mínimo" value="${esc(catalogFilters.minimum??'')}" placeholder="Mínimo"><span aria-hidden="true">–</span><input type="number" name="maximum" min="0" step="1" inputmode="numeric" aria-label="Precio máximo" value="${esc(catalogFilters.maximum??'')}" placeholder="Máximo"><button class="primary">Aplicar</button></div></fieldset><p class="form-error" role="alert" id="catalog-refine-error"></p></form><div class="sheet-foot"><button type="submit" form="catalog-refine-form" class="primary sheet-apply">Ver equipos</button></div></div>
    <div class="catalog-chips" id="catalog-chips" aria-label="Filtros activos"></div>`;
  }
  function renderActiveFilters(){
    const box=document.getElementById('catalog-chips');if(!box)return;
    const money=(n:number)=>`$${n.toLocaleString('es-MX')}`;
    const price=catalogFilters.minimum!=null&&catalogFilters.maximum!=null?`${money(catalogFilters.minimum)} – ${money(catalogFilters.maximum)}`:catalogFilters.minimum!=null?`Desde ${money(catalogFilters.minimum)}`:catalogFilters.maximum!=null?`Hasta ${money(catalogFilters.maximum)}`:'';
    const refine:[string,string][]=[];
    if(brandFilter!=='Todas')refine.push(['brand',brandFilter]);
    if(stockFilter!=='Todos')refine.push(['availability',stockFilter==='Stock'?'Disponible':stockFilter]);
    if(catalogFilters.condition)refine.push(['condition',`Condición ${catalogFilters.condition}`]);
    if(catalogFilters.capacity)refine.push(['capacity',catalogFilters.capacity]);
    if(price)refine.push(['price',price]);
    const chips:[string,string][]=[...(filter!=='Todos'?[['family',filter] as [string,string]]:[]),...refine,...(searchQuery?[['query',`“${searchQuery}”`] as [string,string]]:[])];
    box.innerHTML=chips.length?chips.map(([key,label])=>`<button type="button" class="filter-chip" data-chip="${key}" aria-label="Quitar filtro ${esc(label)}">${esc(label)}${icon('x')}</button>`).join('')+`<button type="button" class="chip-clear" data-reset-catalog>Limpiar todo</button>`:'';
    const apply=document.querySelector('.sheet-apply');if(apply){const n=matchingProducts().length;apply.textContent=`Ver ${n} equipo${n===1?'':'s'}`;}
    const count=document.getElementById('filter-count');if(count){count.hidden=!refine.length;count.textContent=String(refine.length);}
    renderIcons();
  }
  document.addEventListener('click',event=>{
    const target=controlTarget(event),toggle=target.closest<HTMLElement>('[data-filter-toggle]');
    if(toggle){const panel=document.getElementById('catalog-refine-panel');if(panel){panel.hidden=!panel.hidden;document.querySelector('.filter-toggle')?.setAttribute('aria-expanded',String(!panel.hidden));saveCatalogState();}return;}
    const chip=target.closest<HTMLElement>('[data-chip]');if(!chip)return;
    const key=chip.dataset.chip;
    if(key==='family')filter='Todos';else if(key==='brand')brandFilter='Todas';else if(key==='availability')stockFilter='Todos';else if(key==='query')searchQuery='';
    else if(key==='price')catalogFilters={...catalogFilters,minimum:null,maximum:null};else if(key)catalogFilters={...catalogFilters,[key]:''};
    syncCatalogControls();updateProducts();
  },{signal});
  function syncCatalogControls(){
    document.querySelectorAll<HTMLInputElement>('.catalog-search input').forEach(input=>input.value=searchQuery);
    const brand=document.querySelector<HTMLSelectElement>('#brand-filter'),stock=document.querySelector<HTMLSelectElement>('#stock-filter');if(brand)brand.value=brandFilter;if(stock)stock.value=stockFilter;
    const form=document.querySelector<HTMLFormElement>('#catalog-refine-form');if(form)for(const name of ['minimum','maximum','capacity','condition','sort'] as const){const field=form.elements.namedItem(name) as HTMLInputElement|HTMLSelectElement|null;if(field)field.value=String(catalogFilters[name]??(name==='sort'?'default':''));}
  }
  function applyCatalogRefinements(form:HTMLFormElement){
    if(!form.reportValidity())return;
    const values=Object.fromEntries(new FormData(form)),minimum=String(values.minimum||'').trim()===''?null:Number(values.minimum),maximum=String(values.maximum||'').trim()===''?null:Number(values.maximum);
    const error=document.getElementById('catalog-refine-error')!;if(minimum!==null&&maximum!==null&&minimum>maximum){error.textContent='El precio máximo debe ser igual o mayor que el mínimo.';return;}
    error.textContent='';catalogFilters={...catalogFilters,minimum,maximum,capacity:String(values.capacity||''),condition:String(values.condition||''),sort:String(values.sort||'default')};updateProducts();
  }
  function clearCatalogFilters(){filter='Todos';brandFilter='Todas';searchQuery='';stockFilter='Todos';catalogFilters={};syncCatalogControls();const error=document.getElementById('catalog-refine-error');if(error)error.textContent='';updateProducts();}
  document.addEventListener('submit',event=>{const form=event.target as HTMLFormElement;if(form.id==='catalog-refine-form'){event.preventDefault();applyCatalogRefinements(form);if(matchMedia('(max-width:760px)').matches&&!document.getElementById('catalog-refine-error')?.textContent){const sheet=document.getElementById('catalog-refine-panel');if(sheet){sheet.hidden=true;document.querySelector('.filter-toggle')?.setAttribute('aria-expanded','false');saveCatalogState();}}}},{signal});
  document.addEventListener('change',event=>{const input=controlTarget(event);if(input.closest('#catalog-refine-form')&&['capacity','condition','sort'].includes(input.name))applyCatalogRefinements(input.closest<HTMLFormElement>('form')!);},{signal});

  const originalRender=render;
  const path=(item: DataRecord)=>`/equipos/${C.slug(item.modelo)}-${item.sku.toLowerCase()}`;
  const url=(item: DataRecord)=>demo||location.protocol==='file:'?`#equipo/${C.slug(item.modelo)}-${item.sku.toLowerCase()}`:path(item);
  const imageURL=(src: string)=>location.protocol!=='file:'&&/^\/?assets\//.test(src||'')?'/'+src.replace(/^\//,''):src;
  function whatsappButton(item: DataRecord | null,message?: string){
    const number=StackService.config().whatsapp.replace(/\D/g,'');
    if(!number)return '<span class="fine-print">WhatsApp pendiente de configuración.</span>';
    const text=message || `Hola STACK, me interesa ${item?.modelo} (${item?.sku}). ¿Podemos confirmar disponibilidad?`;
    return `<a class="primary" data-whatsapp="${esc(item?.id || '')}" href="https://wa.me/${number}?text=${encodeURIComponent(text)}" target="_blank" rel="noopener noreferrer">Consultar por WhatsApp ${icon('messages-square')}</a>`;
  }
  function shareProduct(item:DataRecord){
    const link=new URL(url(item),`${location.origin}${location.pathname}`).href;
    const message=`${item.modelo} · ${C.money(item.precio_publicacion)} MXN en STACK. ${link}`;
    return `<div class="product-share"><button type="button" class="share-toggle" data-share-toggle aria-expanded="false" aria-controls="product-share-options">${icon('share-2')}Compartir</button><div class="share-options" id="product-share-options" hidden><p>Compartir este equipo</p><a href="https://wa.me/?text=${encodeURIComponent(message)}" target="_blank" rel="noopener noreferrer">${icon('message-circle')}WhatsApp</a><button type="button" data-share-instagram>${icon('instagram')}Instagram</button><a href="https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(link)}" target="_blank" rel="noopener noreferrer">${icon('facebook')}Facebook</a><p class="share-status" role="status" aria-live="polite"></p><input class="share-link" readonly aria-label="Enlace del producto para Instagram" value="${esc(link)}" hidden></div></div>`;
  }
  function closeProductShare(restoreFocus=false){
    const toggle=document.querySelector<HTMLButtonElement>('[data-share-toggle]'),options=document.getElementById('product-share-options');
    if(options)options.hidden=true;
    toggle?.setAttribute('aria-expanded','false');if(restoreFocus)toggle?.focus();
  }
  document.addEventListener('click',async event=>{
    const target=controlTarget(event),toggle=target.closest<HTMLButtonElement>('[data-share-toggle]');
    if(toggle){const options=document.getElementById('product-share-options');if(options){options.hidden=!options.hidden;toggle.setAttribute('aria-expanded',String(!options.hidden));}return;}
    if(target.closest('[data-share-instagram]')){
      const input=document.querySelector<HTMLInputElement>('.share-link'),status=document.querySelector<HTMLElement>('.share-status');if(!input||!status)return;
      try{await navigator.clipboard.writeText(input.value);status.textContent='Enlace copiado; pégalo en Instagram.';}
      catch{input.hidden=false;input.focus();input.select();status.textContent='Copia este enlace y pégalo en Instagram.';}
      return;
    }
    if(!target.closest('.product-share'))closeProductShare();
  },{signal});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&document.querySelector('[data-share-toggle][aria-expanded="true"]'))closeProductShare(true);},{signal});
  document.addEventListener('focusin',event=>{if(!(event.target as Element).closest('.product-share'))closeProductShare();},{signal});
  function status(item: DataRecord){return item.estado;}
  const conditionNames: Record<string, string> = { A: 'Excelente', B: 'Buena', C: 'Con desgaste' };
  function conditionCopy(grade: string) { return [grade, conditionNames[grade]].filter(Boolean).join(' · '); }
  function cardSpecifications(product: DisplayProduct) {
    const specs = product.record?.especificaciones || {};
    const values = [specs.ram, specs.capacidad].filter(Boolean);
    const summary = product.spec.split(' · ');
    const fallback = ['Mac', 'Windows'].includes(product.category) ? summary.slice(-2) : summary.slice(0, 2);
    return values.length ? values.join(' · ') : fallback.join(' · ');
  }
  const productCard=(p:DisplayProduct)=>`<article class="product"><a class="product-image" href="${url(p.record!)}" data-item-link="${p.id}" aria-label="Ver ${esc(p.name)}"><img ${imageAttributes(esc(p.image), '(max-width: 760px) 44vw, (max-width: 1050px) 30vw, 320px')} alt="${esc(p.name)}${StackService.mode()==='local'?', imagen de referencia':''}" loading="lazy"><span class="product-badge">${esc(p.record!.estado==='Stock'?'Disponible':p.record!.estado)}</span><span class="image-arrow">${icon('arrow-up-right')}</span></a><p class="product-tag">${esc(p.record!.etiqueta_comercial || p.brand)}</p><div class="product-title"><h3>${esc(p.name)}</h3></div><p class="spec">${esc(cardSpecifications(p))}</p><p class="product-condition" aria-label="Condición ${esc(conditionCopy(p.record!.clasificacion))}">${icon('badge-check')}${esc(conditionCopy(p.record!.clasificacion))}</p><div class="product-bottom"><strong>${p.price}<small> MXN</small></strong><a href="${url(p.record!)}" data-item-link="${p.id}">Ver equipo ${icon('arrow-right')}</a></div></article>`;
  cards=()=>matchingProducts().map(productCard).join('');
  productDetails=(p: DisplayProduct)=>navigate(url(p.record || p));
  function map(item: DataRecord){const s=item.especificaciones||{};return {id:item.id,record:item,name:item.modelo,brand:item.marca,tag:item.etiqueta_comercial||'',spec:s.resumen||[s.capacidad,s.ram,s.procesador,s.color].filter(Boolean).join(' · '),price:C.money(item.precio_publicacion),category:item.familia==='MacBook'?'Mac':item.familia==='Computadoras'?'Windows':item.familia,image:imageURL(item.imagenes?.[0]||'assets/sin-fotografia.svg'),condition:item.clasificacion,battery:item.bateria_porcentaje?`${item.bateria_porcentaje}%`:'No aplica',included:(item.accesorios_incluidos||[]).join(', ')};}
  render=function(options: RenderOptions={}){
    originalRender(options);
    const footerWhatsApp=query<HTMLAnchorElement>('[data-footer-whatsapp]');
    const footerNumber=String(StackService.config().whatsapp||'').replace(/\D/g,'');
    const floatWhatsApp=query<HTMLAnchorElement>('[data-float-whatsapp]');if(floatWhatsApp){floatWhatsApp.hidden=!/^[0-9]{10,15}$/.test(footerNumber);if(!floatWhatsApp.hidden)floatWhatsApp.href=`https://wa.me/${footerNumber}`;}
    // Logo oficial de WhatsApp (public/assets/brand/whatsapp.png); si no carga, queda el ícono anterior.
    if(floatWhatsApp&&!floatWhatsApp.querySelector('.whatsapp-float-logo')){const logo=new Image();logo.className='whatsapp-float-logo';logo.alt='';logo.width=60;logo.height=60;logo.decoding='async';logo.onload=()=>{if(signal.aborted||floatWhatsApp.querySelector('.whatsapp-float-logo'))return;floatWhatsApp.replaceChildren(logo);floatWhatsApp.classList.add('has-logo');};logo.src='/assets/brand/whatsapp.png';}
    if(footerWhatsApp){footerWhatsApp.hidden=!/^[0-9]{10,15}$/.test(footerNumber);if(!footerWhatsApp.hidden){footerWhatsApp.href=`https://wa.me/${footerNumber}`;query('[data-footer-phone]').textContent=footerNumber.startsWith('52')&&footerNumber.length===12?footerNumber.slice(2).replace(/(\d{2})(\d{4})(\d{4})/,'$1 $2 $3'):`+${footerNumber}`;}}
    const actions=query('.hero-actions');
    actions.innerHTML=`<button class="primary" data-sell>Vender mi equipo ${icon('arrow-right')}</button><a class="secondary" href="#equipos">Comprar un equipo ${icon('arrow-right')}</a>`;
    query('.hero-description').textContent='Dale una nueva historia a tu tecnología. Compra, vende o renueva tu equipo con procesos claros, revisión presencial y atención personalizada.';
    query('.hero-note').textContent='Oferta preliminar · Revisión presencial · Trade-In';
    if(StackService.mode()!=='local'){query('.equipment .section-heading p:not(.eyebrow)').textContent='Compara modelos, capacidad, condición y precio. Consulta disponibilidad en cada ficha.';const statusCopy=query('.catalog-status > span:last-child');if(statusCopy)statusCopy.textContent='Precios en MXN';const footnote=query('.condition-footnote');if(footnote)footnote.textContent='La condición estética y la salud de batería se muestran por separado en cada ficha.';query('footer small').textContent='STACK · Compra y venta de tecnología';const inspectionCopy=query('.inspection-copy > p');if(inspectionCopy)inspectionCopy.textContent='Confirma con STACK estos puntos del equipo antes de comprarlo.';}
    const faq=query('.faq > div');
    const faqItem=([h,p]:[string,string])=>`<details><summary>${esc(h)}${icon('plus')}</summary><p>${esc(p)}</p></details>`,faqRows=storefrontFaq(StackService.config()),faqVisible=4;
    faq.innerHTML=faqRows.slice(0,faqVisible).map(faqItem).join('')+(faqRows.length>faqVisible?`<div class="faq-extra" id="faq-extra" hidden>${faqRows.slice(faqVisible).map(faqItem).join('')}</div><button type="button" class="faq-toggle" aria-expanded="false" aria-controls="faq-extra" data-faq-more="${faqRows.length-faqVisible}"><span>Ver ${faqRows.length-faqVisible} preguntas más</span>${icon('chevron-down')}</button>`:'');
    const trade=query('.trade-in-copy');
    if(!items.some(i=>i.estado==='Stock')){const tradeButton=trade.querySelector<HTMLElement>('[data-trade-in]');if(tradeButton)tradeButton.outerHTML='<p class="trade-in-unavailable" role="status">Por ahora no hay equipos disponibles para Trade-In. Cotiza la venta de tu equipo mientras tanto.</p><button class="secondary" data-sell>Cotizar la venta de mi equipo</button>';}trade.querySelector<HTMLElement>('h2')!.innerHTML='Tu equipo aún tiene valor.<br>Úsalo para dar el siguiente paso.';trade.querySelector<HTMLElement>('p:not(.eyebrow)')!.textContent='Cotiza tu equipo y elige uno disponible. Conoce la diferencia a pagar o el saldo estimado a tu favor.';
    query('.trade-in-steps li').innerHTML='<span>1</span>Cotiza tu equipo';query('.trade-in-steps li:last-child').innerHTML='<span>3</span>Entrega el tuyo y recibe el valor';
    const categories=['Todos',...new Set([...products.map(p=>p.category),...(filter!=='Todos'?[filter]:[])])];
    query('.filters').innerHTML=`${categories.map(f=>`<button data-filter="${esc(f)}" aria-pressed="${f===filter}">${esc(f==='Todos'?'Todos los equipos':f)}</button>`).join('')}`;
    query('.filters').insertAdjacentHTML('afterend',catalogRefinements());syncCatalogControls();renderActiveFilters();
    query('.empty').innerHTML='<h3>No encontramos equipos con esta selección.</h3><p>Prueba ampliar el presupuesto o quitar algún filtro.</p><button type="button" class="secondary" data-reset-catalog>Ver todos los equipos</button>';
    const guide=query('.grade-grid');if(guide){guide.innerHTML=[['A','Excelente','Prácticamente impecable.',3],['B','Buena','Funcionamiento completo y señales normales de uso.',2],['C','Con desgaste','Funcional, con desgaste estético evidente.',1]].map(([g,h,p,n])=>`<article class="grade-card grade-${String(g).toLowerCase()}"><div class="grade-head"><span class="grade-letter"><span class="grade-ring" aria-hidden="true"></span>${g}</span><span class="grade-meter" aria-hidden="true">${[1,2,3].map(i=>`<i${i<=Number(n)?' class="on"':''}></i>`).join('')}</span></div><h3>${h}</h3><p>${p}</p></article>`).join('');query('.condition-guide').setAttribute('data-motion-scene','grades');}
    all('.process-grid article').forEach((el,i)=>{const [h,p]=[['Cotiza tu equipo','Modelo y condición A, B o C para una oferta preliminar.'],['Agenda tu visita','Elige horario, lugar y forma de recibir el valor.'],['Confirma en persona','Revisamos el equipo y cerramos la operación.']][i];el.innerHTML=`<div class="process-motion-track"><span class="process-motion-node" aria-hidden="true">${processIllustration(i)}</span>${i<2?'<span class="process-motion-line" aria-hidden="true"><span class="process-motion-flow"></span></span>':''}</div><span class="step-number">0${i+1}</span><h3>${h}</h3><p>${p}</p>`;});
    const process=query('.process');process.querySelector('h2')!.textContent='Así vendes tu equipo en STACK.';process.setAttribute('data-motion-scene','process');process.classList.add('process-motion');
    process.insertAdjacentHTML('beforeend',`<div class="scene-replay"><button type="button" data-replay-motion aria-label="Volver a ver el recorrido">${icon('rotate-ccw')}Ver recorrido</button></div>`);
    const inspection=query('.inspection-section');
    if(inspection){
      inspection.setAttribute('data-motion-scene','inspection');
    }
    const sale=query('.sell-band');sale.querySelector('h2')!.innerHTML='¿Ya no lo usas?<br>STACK te lo compra.';sale.querySelector('p:not(.eyebrow)')!.textContent='Cotiza tu equipo y agenda una revisión presencial. Conoce la oferta final antes de decidir si lo vendes.';sale.setAttribute('data-motion-scene','sale');
    sale.querySelector('.sell-copy > button')!.insertAdjacentHTML('beforebegin',`<div class="sale-motion" role="group" aria-label="Entrega del equipo, revisión y valor acordado">${[['smartphone','Tu equipo'],['clipboard-check','Revisión'],['banknote','Valor acordado']].map(([symbol,label],index)=>`<div class="sale-motion-step">${icon(symbol)}<span>${label}</span></div>${index<2?'<span class="sale-motion-line" aria-hidden="true"></span>':''}`).join('')}</div><p class="sale-motion-note">El monto final se confirma después de revisar tu equipo.</p>`);
    sale.querySelector('.sell-copy')!.insertAdjacentHTML('beforeend',`<div class="scene-replay"><button type="button" data-replay-motion aria-label="Volver a ver el proceso de venta">${icon('rotate-ccw')}Ver venta</button></div>`);
    const modeBar = StackService.mode()==='local'
      ? `<div class="mvp-notice site-mode">Vista de prueba · Inventario de muestra y operaciones locales. <a href="#admin">Abrir panel de prueba</a>${demo?' · <a href="/">Volver al catálogo real</a> · <a href="/#admin">Abrir panel administrativo</a>':''}</div>`
      : '';
    query('.hero').insertAdjacentHTML('beforebegin',modeBar);
    // Tira de promociones sobre el hero: el equipo enlazado solo se ofrece si sigue publicado y disponible.
    stopPromotions();
    const promoLink=(id:string|null)=>{const item=id?items.find(i=>i.id===id&&i.estado!=='Vendido'):null;return item?{href:url(item),id:item.id}:null;};
    query('.hero').insertAdjacentHTML('beforebegin',promotionShowcase(promos,promoLink,imageURL));
    stopPromotions=initializePromotionShowcase(document.querySelector<HTMLElement>('#page [data-promo-ticker]'),signal);
    const merch=items.filter(p=>p.destacado||p.estado==='Vendido'&&p.mostrar_vendido).slice(0,4);
    if(merch.length)query('.family-strip, .trust-strip').insertAdjacentHTML('afterend',`<section class="merch section-wrap"><div class="section-heading"><div><p class="eyebrow">SELECCIÓN STACK</p><h2>Destacados de STACK.</h2></div></div><div class="merch-grid" data-count="${merch.length}">${merch.map(p=>{const d=map(p);const sold=p.estado==='Vendido';return `<a class="merch-card" href="${url(p)}" data-item-link="${p.id}"><span class="merch-media"><img ${imageAttributes(esc(d.image),'(max-width: 760px) 90vw, 520px')} alt="${esc(d.name)}${StackService.mode()==='local'?', imagen de referencia':''}" loading="lazy"></span><span class="merch-body"><span class="merch-tag">${esc(sold?status(p):p.etiqueta_comercial||'Destacado')}</span><strong class="merch-name">${esc(d.name)}</strong>${d.spec?`<span class="merch-spec">${esc(d.spec)}</span>`:''}<span class="merch-price">${d.price}<small> MXN</small></span><span class="merch-cta">${sold?'Ver detalle':'Ver equipo'} ${icon('arrow-right')}</span></span></a>`;}).join('')}</div></section>`);
    renderIcons();
    motionUI.page(options);
  };
  matchingProducts=()=>selectCatalogProducts(products,{...catalogFilters,query:searchQuery,family:filter,brand:brandFilter,availability:stockFilter});
  async function refresh(){const [nextItems,nextPromos]=await Promise.all([StackService.inventory(),StackService.promotions().catch(()=>[] as Promotion[])]);if(signal.aborted)return [];items=nextItems;promos=nextPromos;products.splice(0,products.length,...items.filter(i=>i.estado!=='Vendido'||i.mostrar_vendido).map(map));render();return items;}
  function navigate(target: string){
    // Browser Back from a product returns to the catalogue, even when the
    // product was opened from a featured item or after scrolling manually.
    if (!byId('page').hidden && (target.startsWith('#equipo/') || target.startsWith('/equipos/'))) {
      catalogScroll=window.scrollY;restoreCatalogPosition=true;saveCatalogState();
      history.replaceState(history.state,'',`${location.pathname}${location.search}#equipos`);
    }
    if(target.startsWith('#'))location.hash=target;
    else{history.pushState(null,'',target);route();}
  }
  function productRoute(){const key=location.pathname.startsWith('/equipos/')?location.pathname.split('/').pop():location.hash.replace('#equipo/','');return items.find(i=>(key || '').endsWith(i.sku.toLowerCase()));}
  function showOnly(id: string){document.body.classList.toggle('dashboard-mode',id==='admin-page');['page','quote-page','product-page','admin-page','legal-page','request-page'].forEach(v=>byId(v).hidden=v!==id);}
  function alternatives(item?:DataRecord){
    const choices=(item?(Array.isArray(item.recomendaciones_ids)?item.recomendaciones_ids.map((id:string)=>items.find(i=>i.id===id&&i.estado==='Stock'&&isInventoryPublished(i))).filter((i:DataRecord|undefined):i is DataRecord=>!!i):similarAvailableProducts(items,item)):items.filter(i=>i.estado==='Stock')).slice(0,6);
    return choices.length?`<section class="detail-recommendations section-wrap" aria-labelledby="alternatives-title"><h2 id="alternatives-title">Otros equipos disponibles</h2><p>También podrían interesarte estas opciones de STACK.</p><div class="product-grid">${choices.map(i=>productCard(map(i))).join('')}</div><div class="detail-recommendations-all"><a class="secondary" href="/#equipos">Ver todo el catálogo ${icon('arrow-right')}</a></div></section>`:'';
  }
  function detail(item: DataRecord | undefined){
    showOnly('product-page');const page=byId('product-page');window.scrollTo({top:0,behavior:'instant'});
    if(!item){page.innerHTML=`<div class="quote-wrap"><h1>Este equipo ya no está disponible.</h1><p>Podemos ayudarte a encontrar otra opción.</p><a class="secondary" href="/#equipos" data-home>Volver al catálogo</a>${alternatives()}</div>`;return;}
    const imgs=(item.imagenes||[]).map(imageURL),live=StackService.mode()!=='local',facts=productFacts(item,StackService.config());
    document.title=`${item.modelo} | STACK`;
    query<HTMLMetaElement>('meta[name=description]').content=`${item.modelo}, ${conditionCopy(item.clasificacion)}. ${item.estado==='Stock'?'Disponible':item.estado}. Consulta características, accesorios y precio en STACK.`;
    const highlights=facts.filter(([name])=>['Capacidad','RAM','Batería','Condición'].includes(name));
    const rows=facts.filter(([name])=>!highlights.some(([label])=>label===name));
    const availability=item.estado==='Stock'?'Disponible para solicitar una visita':item.estado==='Apartado'?'Apartado; por ahora no admite otra reserva':'Vendido; explora otras opciones disponibles';
    page.innerHTML=`<div class="product-layout section-wrap"><a href="/#equipos" data-home class="quote-exit">${icon('arrow-left')} Volver al catálogo</a><div class="product-detail-grid"><div><div class="product-gallery"><div class="product-photo-stage"><img id="gallery-main" ${imageAttributes(esc(imgs[0]||imageURL('assets/sin-fotografia.svg')))} alt="${esc(item.modelo)}"></div>${imgs.length?'':'<p class="fine-print">Fotografía pendiente. Solicita fotos del equipo a STACK.</p>'}<div class="gallery-thumbs">${imgs.slice(0,5).map((src:string,i:number)=>`<button data-gallery="${esc(src)}" aria-label="Ver fotografía ${i+1}" aria-pressed="${i===0}"><img ${imageAttributes(esc(src))} alt="Vista ${i+1} de ${esc(item.modelo)}"></button>`).join('')}</div></div>${!live?'<p class="fine-print">Fotografías e inventario de muestra. No representan stock real.</p>':''}</div><div class="product-copy"><h1>${esc(item.modelo)}</h1><div class="detail-price-row"><strong class="detail-price">${C.money(item.precio_publicacion)} MXN</strong>${shareProduct(item)}</div><p class="detail-availability ${item.estado==='Stock'?'is-available':''}">${esc(availability)}</p><dl class="detail-highlights" aria-label="Lo esencial del equipo">${highlights.map(([label,value])=>`<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl><details class="detail-more"><summary>Características y detalles del equipo</summary><dl class="detail-spec">${rows.map(([label,value])=>`<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl></details><div class="detail-purchase-actions"><div class="purchase-bar-price"><small>Precio</small><strong>${C.money(item.precio_publicacion)} MXN</strong></div>${item.estado==='Stock'?`<button class="primary" data-book-product="${esc(item.id)}">Solicitar visita para verlo</button><button class="secondary" data-trade-in="${esc(item.id)}">Dar mi equipo a cuenta</button>`:''}${whatsappButton(item)}</div><p class="fine-print">${item.estado==='Stock'?'La solicitud queda pendiente de confirmación. STACK te contactará para acordar los detalles.':'Puedes consultar otras opciones con STACK por WhatsApp.'}</p></div></div></div>${alternatives(item)}`;
    renderIcons();const heading=page.querySelector('h1');heading?.setAttribute('tabindex','-1');heading?.focus({preventScroll:true});window.scrollTo({top:0,behavior:'instant'});motionUI.productDetail(page);
    StackAnalytics.track('producto_visto',{producto_id:item.id,sku:item.sku,familia:item.familia,modelo:item.modelo});
  }
  function legal(){showOnly('legal-page');const config=StackService.config();byId('legal-page').innerHTML=`<article class="legal-copy section-wrap"><a class="quote-exit" href="/#equipos" data-home>Volver a STACK</a><h1>Aviso de privacidad y condiciones de cotización</h1><p class="mvp-notice">${config.version_privacidad==='mock-local-v1'?'(ESTO ES UN MOCK) · Prueba local conectada a Supabase':config.legal_aprobado?'Versión '+esc(config.version_privacidad):'Texto pendiente de aprobación. Esta vista no sustituye el aviso legal final.'}</p><div class="legal-text">${esc(config.privacidad || 'En la vista de prueba, los datos capturados se guardan solo en el navegador utilizado. No se envían a STACK. Para retirar los datos de prueba, borra los datos del sitio desde tu navegador.')}</div>${config.version_privacidad==='mock-local-v1'?'<p><strong>(ESTO ES UN MOCK)</strong></p>':''}<h2>Condiciones de la oferta</h2><p>La cotización es preliminar, válida durante 24 horas y sujeta a revisión física y funcional. Si la condición difiere de la declarada, se podrá reclasificar y recalcular antes de cerrar la compra. La entrega en plaza implica el ajuste mostrado al agendar. El contrato de compraventa se vinculará a la operación correspondiente.</p>${config.version_privacidad==='mock-local-v1'?'<p><strong>(ESTO ES UN MOCK)</strong></p>':''}<h2>Medición de uso</h2><p>Registramos acciones del recorrido para analizar búsquedas, productos, cotizaciones y citas. Puedes elegir si compartir medición adicional con Google Analytics.</p><div class="offer-actions"><button class="secondary" data-analytics="si">Permitir Google Analytics</button><button class="secondary" data-analytics="no">No compartir con Google</button></div><p id="analytics-choice" role="status">Preferencia: ${localStorage.getItem('stack_analytics_consent')==='si'?'permitida':'no permitida'}</p></article>`;}
  let lastRouteHref='';
  function route(){if(!window.StackMVPInitialized)return;const expectedView=location.hash.startsWith('#solicitud/')?'request-page':location.hash.startsWith('#cotizar/')?'quote-page':location.hash.startsWith('#admin')?'admin-page':location.hash==='#privacidad'?'legal-page':location.pathname.startsWith('/equipos/')||location.hash.startsWith('#equipo/')?'product-page':'page';if(lastRouteHref===location.href&&!byId(expectedView).hidden)return;lastRouteHref=location.href;StackAnalytics.protectPrivateView(location.hash.startsWith('#solicitud/'));if(location.hash.startsWith('#solicitud/')){void quoteFlow.requestRoute();return;}if(location.hash.startsWith('#cotizar/')){quoteFlow.route();return;}if(location.hash.startsWith('#admin')){showOnly('admin-page');StackAdmin.render();return;}if(location.hash==='#privacidad'){legal();return;}if(location.pathname.startsWith('/equipos/')||location.hash.startsWith('#equipo/')){detail(productRoute());return;}showOnly('page');document.title='STACK | Compra y vende tecnología';query<HTMLMetaElement>('meta[name=description]').content='Cotiza tu equipo, agenda una visita y encuentra tecnología en STACK.';if(location.hash==='#equipos'&&restoreCatalogPosition){window.scrollTo({top:catalogScroll,behavior:'instant'});restoreCatalogPosition=false;saveCatalogState();}else if(['#equipos','#proceso','#trade-in'].includes(location.hash))document.getElementById(location.hash.slice(1))?.scrollIntoView();else if(!location.hash||location.hash==='#'||location.hash==='#page')window.scrollTo({top:0,behavior:'instant'});motionUI.page();}
  document.addEventListener('click',e=>{const anchor=controlTarget(e).closest<HTMLAnchorElement>('a');if(anchor&&location.pathname.startsWith('/equipos/')&&['#','#equipos','#proceso','#trade-in','#page'].includes(anchor.getAttribute('href') || '')){e.preventDefault();history.pushState(null,'','/'+anchor.getAttribute('href'));route();return;}const link=controlTarget(e).closest<HTMLElement>('[data-item-link]');if(link){e.preventDefault();StackAnalytics.track('clic_ficha',{producto_id:link.dataset.itemLink});navigate(link.getAttribute('href') || '/#equipos');}if(controlTarget(e).closest<HTMLElement>('[data-home]')){e.preventDefault();if(location.protocol==='file:'||demo)location.hash='equipos';else history.pushState(null,'','/#equipos');route();}const w=controlTarget(e).closest<HTMLElement>('[data-whatsapp]');if(w)StackAnalytics.track('clic_whatsapp',{producto_id:w.dataset.whatsapp});const b=controlTarget(e).closest<HTMLElement>('[data-book-product]');if(b)quoteFlow.start({product:items.find(p=>p.id===b.dataset.bookProduct)});const thumb=controlTarget(e).closest<HTMLElement>('[data-gallery]');if(thumb){void motionUI.gallery(byId<HTMLImageElement>('gallery-main'),thumb.dataset.gallery || '').then(changed=>{if(changed)all('[data-gallery]').forEach(t=>t.setAttribute('aria-pressed',String(t===thumb)));});}const a=controlTarget(e).closest<HTMLElement>('[data-analytics]');if(a){StackAnalytics.consent(a.dataset.analytics || 'no');byId('analytics-choice').textContent=a.dataset.analytics==='si'?'Medición con Google permitida.':'Medición con Google desactivada.';}}, {signal});
  document.addEventListener('change',e=>{if(controlTarget(e).id==='stock-filter'){stockFilter=controlTarget(e).value;updateProducts();}}, {signal});
  document.addEventListener('click',e=>{if(controlTarget(e).closest<HTMLElement>('#clear-filters, #show-all, [data-reset-catalog]'))clearCatalogFilters();}, {signal});
  document.addEventListener('submit',e=>{if(controlTarget(e).matches('.catalog-search, .modal-search'))StackAnalytics.track('busqueda_realizada',{resultados:matchingProducts().length,termino_busqueda:controlTarget(e).querySelector<HTMLInputElement>('input')!.value});}, {signal});
  window.addEventListener('popstate',route, {signal});window.addEventListener('hashchange',route, {signal});
  window.addEventListener('storage',e=>{if(e.key==='stack_mvp_v2')location.reload();}, {signal});
  ready=StackService.init(products).then(refresh).then(()=>{if(signal.aborted)return;window.StackMVPInitialized=true;StackAnalytics.configure();route();}).catch(e=>{if(signal.aborted)return;byId('page').innerHTML=`<div class="quote-wrap"><h1>No pudimos cargar el catálogo.</h1><p>${esc(errorMessage(e))}</p><button class="primary" onclick="location.reload()">Reintentar</button></div>`;});
  return {ready,refresh,route,whatsappButton,items:()=>items};
})();


  await StackMVP.ready;
  if (signal.aborted) return;

  const navigation = [...document.querySelectorAll<HTMLElement>('.site-header nav a, .site-header nav button, .site-header .header-quote')];
  let navigationFrame: number | undefined;
  function updateNavigation() {
    navigationFrame = undefined;
    if (signal.aborted) return;
    let current: string | undefined;
    let kind = 'location';
    if (!byId('quote-page').hidden) { current = 'quote'; kind = 'page'; }
    else if (!byId('product-page').hidden) { current = '#equipos'; kind = 'page'; }
    else if (!byId('page').hidden) {
      const marker = Math.min(innerHeight * .4, 260);
      current = ['equipos', 'proceso', 'trade-in'].find(id => {
        const rect = document.getElementById(id)?.getBoundingClientRect();
        return rect && rect.top <= marker && rect.bottom > marker;
      });
      if (current) current = `#${current}`;
    }
    document.querySelector('.site-header')?.classList.toggle('is-scrolled', scrollY > 8);
    document.body.dataset.view = !byId('quote-page').hidden ? 'quote' : !byId('product-page').hidden ? 'product' : !byId('request-page').hidden ? 'request' : !byId('admin-page').hidden ? 'admin' : !byId('legal-page').hidden ? 'legal' : 'home';
    for (const control of navigation) {
      const destination = control.hasAttribute('data-sell') ? 'quote' : control.getAttribute('href');
      if (destination === current) control.setAttribute('aria-current', kind);
      else control.removeAttribute('aria-current');
    }
  }
  function scheduleNavigation() {
    if (navigationFrame === undefined) navigationFrame = requestAnimationFrame(updateNavigation);
  }
  const navigationObserver = new MutationObserver(scheduleNavigation);
  all('#page, #quote-page, #product-page, #admin-page, #legal-page, #request-page').forEach(root => {
    navigationObserver.observe(root, { childList: true, attributes: true, attributeFilter: ['hidden'] });
  });
  window.addEventListener('scroll', scheduleNavigation, { passive: true, signal });
  window.addEventListener('resize', scheduleNavigation, { passive: true, signal });
  window.addEventListener('hashchange', scheduleNavigation, { signal });
  window.addEventListener('popstate', scheduleNavigation, { signal });
  signal.addEventListener('abort', () => {
    navigationObserver.disconnect();
    if (navigationFrame !== undefined) cancelAnimationFrame(navigationFrame);
  }, { once: true });
  scheduleNavigation();

  // The data and final DOM are ready. Give the first visible image and fonts
  // a bounded opportunity to decode before React withdraws the loading veil.
  const primaryImage = !byId('page').hidden
    ? document.querySelector<HTMLImageElement>('.hero-image')
    : !byId('product-page').hidden ? document.querySelector<HTMLImageElement>('#gallery-main') : null;
  await new Promise<void>(resolve => {
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(deadline);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const deadline = setTimeout(finish, 3500);
    signal.addEventListener('abort', finish, { once: true });
    Promise.allSettled([document.fonts.ready, primaryImage?.decode?.()]).then(finish);
    if (signal.aborted) finish();
  });
  if (signal.aborted) return;
  return () => {
    if (signal.aborted || !initialPresentationPending) return;
    // Resolve the initial anchor only after React removes inert and the final
    // layout is available, before starting the visible entrance.
    if (!byId('page').hidden) {
      const anchor = ['#equipos', '#proceso', '#trade-in'].includes(location.hash)
        ? document.getElementById(location.hash.slice(1)) : null;
      if (anchor) anchor.scrollIntoView({ behavior: 'instant', block: 'start' });
      else window.scrollTo({ top: 0, behavior: 'instant' });
    }
    initialPresentationPending = false;
    if (!byId('page').hidden) motionUI.page({ entrance: true });
    else if (!byId('product-page').hidden) motionUI.productDetail(byId('product-page'));
    else if (!byId('quote-page').hidden) motionUI.formEntrance(byId('quote-page'));
  };
}
