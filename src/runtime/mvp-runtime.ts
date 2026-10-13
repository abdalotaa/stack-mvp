import { inventoryDeletionSummary, deleteLocalInventory } from '../lib/inventory-deletion.ts';
import { isInventoryPublished, setLocalInventoryVisibility } from '../lib/inventory-visibility.ts';
import { availableAppointmentSlots, saveLocalAdminAppointment, deleteLocalAppointment, groupQuotes, quoteDisplayStatus, normalizeQuoteResult, inactiveAppointmentStatuses } from '../lib/admin-scheduling.ts';
import { approveLocalTradeIn, acceptLocalQuote, updateLocalQuoteIntent } from '../lib/trade-in.ts';
import { renderActivityDashboard, type ActivityState } from '../lib/activity-dashboard.ts';
import { mexicoDate, shiftDay, renderAppointmentCalendar, type CalendarState } from '../lib/appointment-calendar.ts';
import type { DataRecord, DataTable, LocalDatabase, DisplayProduct, QuoteOptions, RenderOptions } from '../types/runtime';
import { errorMessage, equipmentData } from '../types/runtime';
import { byId, query, all, controlTarget } from './dom';
import StackCore from '../lib/core.ts';
import type { Reference, CSVData } from '../lib/core';
import { imageAttributes, setResponsiveImage } from '../lib/responsive-images';
import * as lucide from 'lucide';

export async function initializeMVP({ demo = false, signal = new AbortController().signal }: { demo?: boolean; signal?: AbortSignal } = {}) {
  if (signal.aborted) return;
  window.StackMVPInitialized = false;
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
    return !signal.aborted && !reducedMotion.matches && (explicit || document.body.dataset.input !== 'keyboard');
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
    // A single transfer: the current device settles, its value connects, then the next device arrives.
    animateGraphic(left,[{transform:'translateX(-14px) rotate(-2deg)',opacity:.65},{transform:'none',opacity:1}],{duration:620});
    animateGraphic(line,[{transform:'scaleX(0)',opacity:.3},{transform:'scaleX(1)',opacity:1}],{duration:720,delay:220});
    animateGraphic(value,[{transform:'translateY(6px)',opacity:0},{transform:'none',opacity:1}],{duration:380,delay:460});
    animateGraphic(right,[{transform:'translateX(18px) scale(.96)',opacity:.45},{transform:'none',opacity:1}],{duration:700,delay:680});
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
      element.querySelectorAll('.process-motion-node').forEach((node,index)=>play(node,[{transform:'scale(.92)',opacity:.55},{transform:'scale(1)',opacity:1}],{duration:400,delay:index*420}));
      const axis=matchMedia('(max-width:760px)').matches?'scaleY':'scaleX';
      element.querySelectorAll('.process-motion-line').forEach((line,index)=>play(line,[{transform:`${axis}(0)`,opacity:.2},{transform:`${axis}(1)`,opacity:1}],{duration:580,delay:180+index*420}));
    }else if(element.getAttribute('data-motion-scene')==='inspection'){
      element.querySelectorAll('.inspection-motion-tag').forEach((tag,index)=>{
        play(tag,[{transform:'translateY(6px)',opacity:.25},{transform:'none',opacity:1}],{duration:450,delay:index*420});
        play(element.querySelectorAll('.inspection-copy li svg')[index],[{opacity:.6},{opacity:1}],{duration:450,delay:index*420});
      });
    }else if(element.getAttribute('data-motion-scene')==='sale'){
      element.querySelectorAll('.sale-motion-step').forEach((step,index)=>play(step,[{transform:`translateX(${index===0?-8:8}px)`,opacity:.45},{transform:'none',opacity:1}],{duration:500,delay:index*440}));
      element.querySelectorAll('.sale-motion-line').forEach((line,index)=>play(line,[{transform:'scaleX(0)'},{transform:'scaleX(1)'}],{duration:500,delay:180+index*440}));
    }
    sceneAnimations.set(element,active);
  }
  const observer = new IntersectionObserver(entries=>{
    entries.forEach(entry=>{
      if(!entry.isIntersecting||playedGraphics.has(entry.target))return;
      playedGraphics.add(entry.target);playScene(entry.target);observer.unobserve(entry.target);
    });
  },{threshold:.45});

  function page({ entrance = false } = {}) {
    observer.disconnect();focalAnimations.forEach(animation=>animation.cancel());focalAnimations.clear();
    if(!enabled())return;
    if(entrance){
      // Keep the heading and actions available immediately; give only the product photograph a brief settling motion.
      const hero=query<HTMLImageElement>('.hero-image');
      const settle=()=>{if(hero?.isConnected&&enabled()&&!document.hidden)animateGraphic(hero,[{transform:'translateY(12px) scale(1.025)',opacity:.75},{transform:'none',opacity:1}],{duration:700});};
      if(hero?.complete)settle();else hero?.addEventListener('load',settle,{...({once:true}),signal});
    }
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

  document.addEventListener('toggle', event => {
    if (controlTarget(event).matches('.faq details[open]')) {
      enter(controlTarget(event).querySelector<HTMLElement>('p')!, { distance: 4, duration: 180 });
    }
  }, {capture:true,signal});

  reducedMotion.addEventListener('change', () => {
    proposalTransition?.skipTransition();
    if (!reducedMotion.matches) return;
    observer.disconnect();
    all('[data-reveal]').forEach(element => delete element.dataset.reveal);
    document.getAnimations().forEach(animation => animation.finish());
  }, {signal});

  signal.addEventListener('abort', () => {
    observer.disconnect();
    proposalTransition?.skipTransition();
    focalAnimations.forEach(animation => animation.cancel());
    focalAnimations.clear();
    all('#page, #quote-page, #product-page, #admin-page').forEach(root => root.getAnimations({subtree:true}).forEach(animation => animation.cancel()));
    document.body.classList.remove('switching-proposal');
    window.StackMVPInitialized = false;
  }, {once:true});
  return { page, products, proposal, enter };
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
  function persist() { localStorage.setItem(key, JSON.stringify(db)); window.dispatchEvent(new Event('stack-data')); }
  const uuid = () => crypto.randomUUID();
  const capabilities = new Map<string, string>();
  async function request<T = DataRecord>(path: string, body: unknown, method = 'POST'): Promise<T> {
    const response = await fetch(`/api/${path}`, { signal, method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const result = await response.json(); if (!response.ok) throw new Error(result.error || 'No pudimos completar la operación.'); return result as T;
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
  async function inventory() { return mode==='local' ? structuredClone(db.inventario.filter(isInventoryPublished)) : request<DataRecord[]>('inventario',undefined,'GET'); }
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
    const q = db.cotizaciones_leads.find(r=>r.id===body.cotizacion_id);
    if(body.tipo!=='Compra' && (!q || !q.monto_oferta_preliminar || Date.parse(q.vigencia_hasta) < Date.now())) throw new Error('La oferta venció o no está disponible. Vuelve a cotizar.');
    if(q && db.citas.some(c=>c.cotizacion_id===q.id && !inactiveAppointmentStatuses.includes(c.estado_cita)))throw new Error('La cotización ya tiene una cita. Edita o reprograma la existente.');
    const [date,time] = body.fecha_hora.split('T');
    if(!(await availability(date,body.lugar)).includes(time.slice(0,5))) throw new Error('Este horario ya no está disponible. Elige otro.');
    const item = db.inventario.find(r=>r.id===body.inventario_id);
    if(q?.resultado_operacion==='Aceptado' && (q.tipo_operacion!==(body.preferencia_recepcion_valor==='Trade-In'?'Trade-In':'Venta a STACK') || (body.preferencia_recepcion_valor==='Trade-In'&&q.inventario_id!==body.inventario_id)))throw new Error('Esta cotización ya fue aceptada para revisión.');
    if(body.inventario_id && (!item || item.eliminado_en || (!isInventoryPublished(item) && !(body.preferencia_recepcion_valor==='Trade-In' && q?.trade_in_aprobado_en && q.inventario_id===item.id)) || (item.estado!=='Stock' && !(item.estado==='Apartado' && q?.trade_in_aprobado_en && q.inventario_id===item.id)))) throw new Error('Este equipo ya no está disponible.');
    if(item && body.tipo==='Compra') item.estado='Apartado';
    const row = { ...body, id:uuid(), estado_cita:'Agendada', created_at:new Date().toISOString(), ajuste_plaza:body.lugar==='Tienda STACK'?0:db.config.ajuste_plaza };
    if(q) Object.assign(q,{estado_cotizacion:'Aceptada',tipo_operacion:body.preferencia_recepcion_valor==='Trade-In'?'Trade-In':'Venta a STACK',inventario_id:body.preferencia_recepcion_valor==='Trade-In'?body.inventario_id:null}); db.citas.push(row); persist(); return row;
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
  async function admin() { return mode==='local' ? structuredClone(db) : request<LocalDatabase>('admin',undefined,'GET'); }
  async function save(table: DataTable | "config", row: DataRecord) {
    if(mode!=='local') return request(`admin/${table}`,row);
    if(table==='citas'){const result=saveLocalAdminAppointment(db,{id:row.id,estado_cita:row.estado_cita});persist();return result;}
    if(table==='config') { db.config={...db.config,...row}; persist(); return db.config; }
    if(!['inventario','precios_referencia','citas','cotizaciones_leads'].includes(table)) throw new Error('Tabla no permitida.');
    const old=db[table as DataTable].find(r=>r.id===row.id);
    if(table==='inventario' && old?.eliminado_en)throw new Error('Este equipo fue eliminado.');
    if(table==='inventario' && old && row.estado==='Vendido') { if(!(Number(row.precio_final_venta)>0) || !row.comprador || !row.forma_pago_venta || !row.fecha_venta || !row.fecha_compra || !Number.isFinite(Number(row.costo))) throw new Error('Completa los datos de compra y venta para calcular las métricas.'); Object.assign(row,C.metricas({precio_final_venta:row.precio_final_venta,costo:row.costo,fecha_venta:row.fecha_venta,fecha_compra:row.fecha_compra})); }
    if(table==='cotizaciones_leads' && row.resultado_operacion==='Aceptado'){const accepted=acceptLocalQuote(db,row.id);row.trade_in_aprobado_en=accepted.trade_in_aprobado_en;}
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
  async function login(email: string,password: string) { const result=await request('login',{email,password}); token=result.access_token; sessionStorage.setItem('stack_token',token); return result; }
  function logout(){token=''; sessionStorage.removeItem('stack_token');}
  return {init,config,inventory,inventoryVisibility,deleteInventory,quote,quoteIntent,feedback,availability,adminAvailability,scheduleAppointment,deleteAppointment,book,approveTradeIn,event,admin,save,importPrices,importStock,upload,login,logout,mode:()=>mode};
})();


// ---- Seguimiento ----
const StackAnalytics = (() => {
  let session = sessionStorage.getItem('stack_session');
  if(!session) { session=crypto.randomUUID(); sessionStorage.setItem('stack_session',session); }
  // Allow-list prevents names, phone numbers, IMEI, series and free-text responses from entering analytics.
  const allowed = ['producto_id','cotizacion_id','cita_id','sku','familia','modelo','capacidad','clasificacion','monto_oferta','monto_esperado','motivo_categoria','tiene_oferta_externa','fuente_oferta_externa','lugar','preferencia_pago','estado','resultados','bonificacion','diferencia','paso'];
  let loadedId='';
  function configure(){
    const measurement=StackService.config().ga4_id;
    if(localStorage.getItem('stack_analytics_consent')!=='si'||!/^G-[A-Z0-9]+$/.test(measurement||'')||loadedId)return;
    loadedId=measurement;window.dataLayer=window.dataLayer||[];window.gtag=window.gtag||function(){window.dataLayer!.push(arguments);};
    window.gtag('consent','default',{analytics_storage:'granted',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
    const script=document.createElement('script');script.async=true;script.src=`https://www.googletagmanager.com/gtag/js?id=${measurement}`;document.head.append(script);
    window.gtag('js',new Date());window.gtag('config',measurement,{send_page_view:false});
  }
  let failures = 0;
  function track(name: keyof typeof StackCore.eventos, data: DataRecord={}) {
    if(!StackCore.eventos[name]) return;
    const clean=Object.fromEntries(allowed.filter(k=>data[k]!==undefined).map(k=>[k,data[k]]));
    clean.sesion_id=session; clean.pagina=location.pathname + location.hash.split('?')[0];
    const search=String(data.termino_busqueda||'').trim().slice(0,100);
    const operational={...clean};
    if(name==='busqueda_realizada'&&search&&!/@|\d[\d\s()-]{8,}\d/.test(search))operational.termino_busqueda=search;
    StackService.event(name,operational).catch(()=>{failures++;});configure();
    if(localStorage.getItem('stack_analytics_consent')==='si' && typeof window.gtag==='function') window.gtag('event',name,clean);
    window.dispatchEvent(new CustomEvent('stack-event',{detail:{name,data:clean}}));
  }
  function consent(value: string){localStorage.setItem('stack_analytics_consent',value);if(typeof window.gtag==='function')window.gtag('consent','update',{analytics_storage:value==='si'?'granted':'denied'});if(value==='si')configure();}
  return { track, configure, consent, failures:()=>failures };
})();


// ---- Presentación ----
function updateResultCount() {
  const count = byId('result-count');
  if (count) count.textContent = `${matchingProducts().length} equipos${searchQuery ? ` · Búsqueda: “${searchQuery}”` : ''}`;
}

function premiumContent() {
  const equipment = byId('equipos');
  setResponsiveImage(query<HTMLImageElement>('.hero-image'), 'assets/iphone-hero.png');
  query('.hero-copy h1').innerHTML = 'Tecnología premium.<br>Una nueva historia.';
  query('.hero-description').innerHTML = 'Compra iPhone, iPad y Mac de segunda mano. <br>Compara sus detalles y encuentra tu próximo equipo.';
  query('.hero-actions .primary').innerHTML = `Explorar equipos ${icon('arrow-right')}`;
  query('.hero-actions .secondary').textContent = 'Cotizar mi equipo';
  query('.hero-note').innerHTML = '<span><strong>Trade In:</strong> tomamos tu Mac o iPhone a cuenta.</span>';
  query('.section-heading h2').textContent = 'Encuentra tu próximo favorito.';
  equipment.querySelector<HTMLElement>('.section-heading p:not(.eyebrow)')!.textContent = 'Compara modelos, capacidad, condición y precio. Todos los datos de esta selección son ilustrativos.';
  equipment.querySelector<HTMLElement>('.section-heading')!.insertAdjacentHTML('afterend', `<form class="catalog-search equipment-search"><label>${icon('search')}<input type="search" placeholder="Busca iPhone, iPad, Mac o una marca..." aria-label="Buscar en el catálogo"></label><button class="primary" type="submit">Buscar ${icon('arrow-right')}</button></form>`);
  equipment.querySelector<HTMLElement>('.product-grid')!.insertAdjacentHTML('beforebegin', `<div class="catalog-status"><span id="result-count" role="status" aria-live="polite"></span><button type="button" id="clear-filters">${icon('rotate-ccw')} Limpiar filtros</button><span>Precios de ejemplo · MXN</span></div>`);
  query('.trust-strip').insertAdjacentHTML('afterend', `<section class="family-strip" aria-label="Comprar por familia">${[['iPhone',photos.iphone15,'Siempre contigo'],['iPad',photos.ipadBlue,'Ideas sin límites'],['Mac',photos.work,'Potencia para crear'],['Windows',photos.laptop,'Trabajo a tu ritmo']].map(([name,image,description])=>`<a href="#equipos" data-filter="${name}"><img ${imageAttributes(image, '76px')} loading="lazy" alt="${name}, imagen de referencia"><span><strong>${name}</strong><small>${description}</small></span>${icon('arrow-right')}</a>`).join('')}</section>`);
  query('.process').insertAdjacentHTML('beforebegin', `<section class="condition-guide section-wrap" id="condicion"><div class="section-heading"><div><h2>Segunda vida.<br>Primera claridad.</h2><p>La condición de un equipo debe ser tan fácil de entender como su precio.</p></div><span class="guide-note">Guía de condición propuesta<br>para el catálogo de STACK.</span></div><div class="grade-grid">${[['sparkles','Excelente','Una apariencia casi impecable. Puede presentar marcas mínimas de uso.','Para quienes cuidan cada detalle.'],['badge-check','Muy buena','Marcas ligeras en la carcasa. Un equipo con uso visible, sin daños estéticos importantes.','El equilibrio entre condición y precio.'],['scan-eye','Buena','Rayones o desgaste visible, descritos en la ficha. Las fotos deben mostrar cada detalle.','Más valor para lo que necesitas.']].map(([symbol,title,description,note])=>`<article>${icon(symbol)}<h3>${title}</h3><p>${description}</p><small>${note}</small></article>`).join('')}</div><p class="condition-footnote">La condición estética y el estado de batería se indican por separado. Las fichas de este mock muestran datos de ejemplo.</p></section><section class="inspection-section section-wrap"><div class="inspection-editorial"><img ${imageAttributes(photos.ipadPro)} alt="iPad Pro, fotografía editorial de producto" loading="lazy"><span>Detalles que hacen la diferencia.</span></div><div class="inspection-copy"><h2>Todo lo importante,<br>a la vista.</h2><p>Este es el protocolo de revisión propuesto para cada equipo en STACK.</p><ul>${[['scan-line','Pantalla y respuesta táctil'],['battery-charging','Batería y carga'],['camera','Cámaras, audio y micrófono'],['wifi','Conectividad y puertos'],['fingerprint','Biometría y estado de bloqueo'],['package-check','Condición y accesorios incluidos']].map(([symbol,title])=>`<li>${icon(symbol)}${title}</li>`).join('')}</ul><a href="#equipos">Ver catálogo ${icon('arrow-right')}</a></div></section>`);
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
  query<HTMLImageElement>('.sell-band > img').src = photos.work;
  query<HTMLImageElement>('.sell-band > img').alt = 'MacBook Air, fotografía de producto';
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
const icon = (name: string )=> `<i data-lucide="${name}" aria-hidden="true"></i>`;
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
    <section class="hero"><img class="hero-image" ${imageAttributes(current==='circular'?photos.work:current==='transparencia'?photos.desk:photos.hero)} alt="Laptop premium sobre un escritorio"><div class="hero-overlay"></div><div class="hero-copy"><p class="eyebrow">${t.eyebrow}</p><h1>${t.title}</h1><p class="hero-description">${t.description}</p><div class="hero-actions"><a class="primary" href="#equipos">${t.cta} ${icon('arrow-right')}</a><button class="secondary" data-sell>Cotizar mi equipo ${icon('arrow-up-right')}</button></div><div class="hero-note">${icon('sparkles')} Tecnología con más futuro.</div></div>${current==='transparencia'?`<aside class="inspection"><div class="inspection-title">Conoce cada detalle ${icon('scan-line')}</div><img ${imageAttributes(photos.laptop)} alt="Equipo de ejemplo"><dl><div><dt>Condición</dt><dd>Muy buena</dd></div><div><dt>Memoria</dt><dd>16 GB RAM</dd></div><div><dt>Almacenamiento</dt><dd>512 GB SSD</dd></div><div><dt>Incluye</dt><dd>Cargador</dd></div></dl><span>Ficha ilustrativa</span></aside>`:''}${current==='circular'?`<div class="circular-stamp">BUENA TECNOLOGÍA<br>${icon('refresh-cw')}<br>OTRA OPORTUNIDAD</div>`:''}</section>
    <section class="trust-strip"><div>${icon('badge-check')}<span>Equipos seleccionados<small>Para seguir haciendo más</small></span></div><div>${icon('clipboard-check')}<span>Detalles a la vista<small>Elige con información clara</small></span></div><div>${icon('refresh-cw')}<span>Compra y vende<small>La tecnología sigue en movimiento</small></span></div></section>
    ${current==='catalogo'?`<section class="categories"><a href="#equipos" data-filter="Todos">${icon('laptop')}<span>Laptops<small>Trabajo, estudio y más</small></span>${icon('arrow-right')}</a><a href="#equipos" data-filter="Mac">${icon('command')}<span>Mac<small>Tu lado creativo</small></span>${icon('arrow-right')}</a><a href="#equipos" data-filter="Windows">${icon('monitor')}<span>Windows<small>Productividad a tu ritmo</small></span>${icon('arrow-right')}</a><button data-sell>${icon('refresh-cw')}<span>Vende tu equipo<small>Una nueva oportunidad</small></span>${icon('arrow-right')}</button></section>`:''}
    <section class="equipment section-wrap" id="equipos"><div class="section-heading"><div><h2>${t.section}</h2><p>${t.subtitle}</p></div><a href="#equipos" id="show-all">Ver todos ${icon('arrow-right')}</a></div><div class="filters" aria-label="Filtrar equipos">${['Todos','Mac','Windows'].map(f=>`<button data-filter="${f}" aria-pressed="${f===filter}">${f==='Todos'?'Todos los equipos':f}</button>`).join('')}<span>Selección ilustrativa</span></div><div class="product-grid">${cards()}</div><p class="empty" hidden>No encontramos equipos con ese nombre.</p></section>
    <section class="process section-wrap" id="proceso"><div class="section-heading"><div><p class="eyebrow">${current==='transparencia'?'CADA DETALLE CUENTA':'ASÍ DE SIMPLE'}</p><h2>${current==='transparencia'?'La confianza está en los detalles.':'Tu próximo equipo, sin complicarte.'}</h2></div><span class="process-intro">Una mejor forma de darle<br>continuidad a la tecnología.</span></div><div class="process-grid">${(current==='transparencia'?[['keyboard','Funcionamiento','Teclado, pantalla y conexiones. Conoce los componentes de cada equipo.'],['scan-eye','Condición visible','Una descripción clara del estado estético y los detalles del equipo.'],['file-check-2','Información completa','Características y accesorios en una ficha fácil de comparar.']]:[['search','Encuentra el tuyo','Explora equipos y elige el que mejor se adapte a lo que haces.'],['list-checks','Conoce los detalles','Consulta las características y la condición antes de decidir.'],['laptop','Empieza lo que sigue','Un equipo con otra historia, listo para ser parte de la tuya.']]).map((s,i)=>`<article><span class="step-number">0${i+1}</span>${icon(s[0])}<h3>${s[1]}</h3><p>${s[2]}</p></article>`).join('')}</div></section>
    <section class="sell-band"><img ${imageAttributes(photos.laptop)} alt="Laptop con una nueva oportunidad" loading="lazy"><div class="sell-copy"><h2>${t.sell}</h2><p>${t.sellText}</p><button class="primary" data-sell>Cotizar mi equipo ${icon('arrow-up-right')}</button></div></section>
    <section class="faq section-wrap"><h2>Todo claro, desde el principio.</h2><div>${[['¿Qué significa un equipo de segunda vida?','Es un equipo que tuvo un dueño anterior y puede seguir siendo útil. Su condición y características se presentan en su ficha.'],['¿Puedo vender mi equipo a STACK?','Esta propuesta contempla un flujo de cotización. Puedes probarlo con el botón “Cotizar mi equipo”; en este mock no se envían datos.'],['¿Los equipos y precios están disponibles?','El inventario, los precios y las condiciones de esta propuesta son ilustrativos. La disponibilidad y las políticas finales se definirán con STACK.']].map(q=>`<details><summary>${q[0]}${icon('plus')}</summary><p>${q[1]}</p></details>`).join('')}</div></section>`;
  renderIcons();
  query('.sell-band').insertAdjacentHTML('beforebegin', `<section class="trade-in-band section-wrap" id="trade-in"><div class="trade-in-copy"><p class="eyebrow">STACK TRADE IN</p><h2>Tu Mac o iPhone.<br>A cuenta de lo que sigue.</h2><p>Tomamos tu Mac o iPhone a cuenta para que estrenes tu próximo equipo. Cotiza el tuyo, conoce su valor y paga la diferencia.</p><button class="primary" data-trade-in>Cotizar mi Trade In ${icon('arrow-right')}</button><small>El valor a cuenta se confirma después de revisar tu equipo.</small></div><div class="trade-in-media trade-motion" role="group" aria-label="Tu equipo se usa a cuenta de tu próximo equipo"><figure class="trade-motion-source"><img ${imageAttributes('/assets/trade-in-equipo-actual.png')} alt="iPhone blanco como ejemplo del equipo que entregas" loading="lazy"><figcaption>El que tienes</figcaption></figure><div class="trade-motion-transfer" aria-hidden="true"><div class="trade-motion-line"></div><span class="trade-motion-value">A cuenta</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 12h16m-6-6 6 6-6 6"/></svg></div><figure class="trade-motion-next"><img ${imageAttributes('/assets/trade-in-equipo-siguiente.png')} alt="iPhone color vino como ejemplo del equipo que quieres" loading="lazy"><figcaption>El que quieres</figcaption></figure><div class="trade-motion-caption"><span>El valor de tu equipo se aplica al siguiente.</span><button type="button" data-replay-trade aria-label="Volver a ver el intercambio">${icon('rotate-ccw')}Ver intercambio</button></div></div><ol class="trade-in-steps"><li><span>1</span>Cotiza tu Mac o iPhone</li><li><span>2</span>Elige tu próximo equipo</li><li><span>3</span>Entrega el tuyo y paga la diferencia</li></ol></section>`);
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
  modal.showModal();
  modal.scrollTop = 0;
  renderIcons();
  if (alreadyOpen) motionUI.enter(container, { distance: 6, duration: 200 });
}
function updateProducts(searchValue = searchQuery) {
  searchQuery = searchValue;
  const grid = query('.product-grid');
  grid.innerHTML = cards();
  all('.filters button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.filter===filter)));
  query('.empty').hidden = !!grid.querySelector<HTMLElement>('.product:not([hidden])')!;
  updateResultCount();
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
 if(controlTarget(e).closest<HTMLElement>('#show-all')){filter='Todos';brandFilter='Todas';byId<HTMLSelectElement>('brand-filter').value='Todas';updateProducts('');}
}, {signal});
document.addEventListener('change',e=>{if(controlTarget(e).id==='brand-filter'){brandFilter=controlTarget(e).value;updateProducts();}}, {signal});
document.addEventListener('submit',e=>{if(!controlTarget(e).matches('.catalog-search, .modal-search'))return;e.preventDefault();const q=controlTarget(e).querySelector<HTMLInputElement>('input')!.value.toLowerCase().trim();filter='Todos';updateProducts(q);if(modal.open)modal.close();if(location.hash.startsWith('#cotizar/'))location.hash='equipos';else byId('equipos').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});}, {signal});
byId('search-toggle').addEventListener('click',()=>openModal(`<h2>Encuentra tu equipo.</h2><form class="modal-search"><label>Marca, modelo o característica<input autofocus type="search" placeholder="Mac, Core i5, 16 GB..." required></label><button class="primary">Buscar ${icon('search')}</button></form>`), {signal});
byId('menu-toggle').addEventListener('click',()=>{const header=query('.site-header');header.classList.toggle('menu-open');byId('menu-toggle').setAttribute('aria-expanded',String(header.classList.contains('menu-open')));}, {signal});
query('nav').addEventListener('click',()=>{query('.site-header').classList.remove('menu-open');byId('menu-toggle').setAttribute('aria-expanded',String('false'));}, {signal});
modal.addEventListener('click',e=>{if(e.target===modal){const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)modal.close();}}, {signal});
query('.proposal-tabs').addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();const buttons=[...all('.proposal-tabs [data-theme]')];const index=buttons.findIndex(b=>b.dataset.theme===current);const next=buttons[(index+(e.key==='ArrowRight'?1:3))%4];next.click();next.focus();}, {signal});
render({ entrance: true });


// ---- Cotizador ----
const quoteFlow = (() => {
  const C=StackCore, root=byId('quote-page');
  let step=1, draft: DataRecord={familia:'iPhone',clasificacion:'A',funcional:'Sí',bloqueo:'No',pantalla_rota:'No',piezas_cambiadas:'No'}, quote: DataRecord | null=null, tradeIn=false, purchase: DataRecord | null=null, completed: DataRecord | null=null, slots: string[]=[], inventory: DataRecord[]=[];
  let loading=false, error='', feedback=false, fecha='', lugar='Tienda STACK';
  const esc=C.escape;
  const input=(name: string,label: string,type='text',extra='')=>`<label class="quote-field">${label}<input name="${name}" type="${type}" value="${esc(draft[name])}" ${extra}></label>`;
  const select=(name: string,label: string,options: string[],required=true)=>`<label class="quote-field">${label}<select name="${name}" ${required?'required':''}><option value="">Selecciona</option>${options.map(v=>`<option value="${esc(v)}" ${draft[name]===v?'selected':''}>${esc(v)}</option>`).join('')}</select></label>`;
  const actions=(label: string,back=true)=>`<div class="quote-actions">${back?'<button type="button" class="secondary" data-back>Atrás</button>':'<a href="#equipos">Volver al catálogo</a>'}<button class="primary" ${loading?'disabled':''}>${loading?'Guardando…':label}${icon('arrow-right')}</button></div>`;
  function equipment(){
    const config=StackService.config(), family=config.familias[draft.familia];
    return `<h1 id="quote-heading" tabindex="-1">¿Qué equipo quieres ${tradeIn?'dar a cuenta':'vender'}?</h1><p class="quote-intro">Selecciona el modelo y cuéntanos su condición. La oferta estará sujeta a revisión.</p><form id="quote-step"><div class="quote-fields">${select('familia','Familia',Object.keys(config.familias))}${select('marca','Marca',family.marcas)}<label class="quote-field">Modelo<input name="modelo" list="modelos" value="${esc(draft.modelo)}" required maxlength="100" placeholder="Escribe o selecciona un modelo"><datalist id="modelos">${family.modelos.map(v=>`<option value="${esc(v)}">`).join('')}</datalist></label>${select('capacidad','Capacidad / almacenamiento',['32 GB','64 GB','128 GB','256 GB','512 GB','1 TB','2 TB'])}${input('color','Color (opcional)','text','maxlength="60"')}${family.ram?select('ram','RAM',['4 GB','8 GB','16 GB','24 GB','32 GB','64 GB']):''}${family.procesador?input('procesador','Procesador','text','required maxlength="100"'):''}${family.bateria?input('bateria','Salud de batería (%)','number','required min="0" max="100"'):''}${family.ciclos?input('ciclos','Ciclos de batería','number','required min="0" max="10000"'):''}</div><fieldset><legend>Condición declarada</legend><div class="quote-choices">${[['A','Excelente','Prácticamente impecable'],['B','Buena','Funcional, señales normales de uso'],['C','Con desgaste','Funcional, desgaste estético evidente']].map(([v,title,description])=>`<label class="quote-choice"><input type="radio" name="clasificacion" value="${v}" ${draft.clasificacion===v?'checked':''}><span><strong>${v} · ${title}</strong><small>${description}</small></span></label>`).join('')}</div></fieldset><div class="quote-fields">${select('accesorios','¿Qué entregas con el equipo?',config.accesorios[draft.familia] || ['Solo equipo'])}${select('funcional','¿Funciona correctamente?',['Sí','No'])}${select('bloqueo','¿Tiene bloqueos de cuenta o de uso?',['No','Sí'])}${select('pantalla_rota','¿La pantalla está rota?',['No','Sí'])}${config.reglas[draft.familia]?.sin_piezas_cambiadas?select('piezas_cambiadas','¿Tiene piezas cambiadas?',['No','Sí']):''}</div><aside class="eligibility"><strong>Antes de cotizar</strong><p>El equipo debe ser funcional y se revisará en persona. ${config.reglas[draft.familia]?.sin_bloqueo?'Sin bloqueos. ':''}${config.reglas[draft.familia]?.sin_pantalla_rota?'Sin pantalla rota. ':''}${config.reglas[draft.familia]?.sin_piezas_cambiadas?'Sin piezas cambiadas. ':''}${config.reglas[draft.familia]?.bateria_minima?`Batería mínima: ${config.reglas[draft.familia].bateria_minima}%.`:''}</p></aside>${actions('Continuar',false)}</form>`;
  }
  function contact(){return `<h1 id="quote-heading" tabindex="-1">¿A quién enviamos la oferta?</h1><p class="quote-intro">${esc(draft.marca)} ${esc(draft.modelo)} · ${esc(draft.capacidad)} · Grado ${esc(draft.clasificacion)}</p><form id="quote-step"><div class="quote-fields">${input('nombre','Tu nombre','text','required maxlength="100" autocomplete="name"')}${input('whatsapp','WhatsApp','tel','required maxlength="22" autocomplete="tel" inputmode="tel" pattern="[+0-9&#32;\\(\\)\\-]{10,22}"')}</div><label class="quote-check"><input type="checkbox" name="consentimiento" required ${draft.consentimiento?'checked':''}><span>Acepto el <a href="#privacidad" target="_blank">aviso de privacidad</a> y las condiciones de cotización.${StackService.config().version_privacidad==='mock-local-v1'?' <strong>(ESTO ES UN MOCK)</strong>':''}</span></label><p class="fine-print">Oferta preliminar válida por 24 horas, sujeta a revisión física y funcional. Puede ajustarse si la condición real difiere de la declarada. ${StackService.mode()==='local'?'El contacto de esta prueba se guarda solo en tu navegador.':''}</p>${actions('Ver mi oferta')}</form>`;}
  function offer(){if(!quote)return '';
    if(Date.parse(quote.vigencia_hasta)<Date.now())return `<h1 id="quote-heading" tabindex="-1">Tu oferta venció.</h1><p class="quote-intro">Cotiza otra vez para consultar la referencia actual.</p><button class="primary" data-restart>Volver a cotizar</button>`;
    if(quote.error || !quote.monto_oferta_preliminar)return `<h1 id="quote-heading" tabindex="-1">Revisemos tu equipo.</h1><p class="quote-intro">${esc(quote.error || 'Este modelo no tiene precio de referencia cargado.')}</p>${StackMVP.whatsappButton(null,`Quiero cotizar ${draft.marca} ${draft.modelo} ${draft.capacidad}.`)}<button class="quote-edit" data-restart>Cotizar otro equipo</button>`;
    if(feedback)return `<h1 id="quote-heading" tabindex="-1">¿Qué faltó para que te funcionara?</h1><p class="quote-intro">Tus respuestas son opcionales. Puedes salir cuando quieras.</p><form id="quote-step"><div class="quote-fields">${select('motivo_rechazo','Motivo',['Monto de oferta','Forma de pago','Lugar de entrega','Otro'],false)}${input('monto_esperado','¿Cuánto esperabas recibir?','number','min="0" max="1000000"')}${select('tiene_oferta_externa','¿Ya tienes una oferta mejor?',['Sí','No'],false)}${select('fuente_oferta_externa','¿Dónde la recibiste?',['Otra tienda','Casa de empeño','Venta entre particulares','Otra plataforma','Otro'],false)}</div>${actions('Guardar respuesta')}</form><a class="quote-edit" href="#equipos">Salir sin responder</a>`;
    return `<h1 id="quote-heading" tabindex="-1">Tu equipo tiene valor.</h1><p class="quote-intro">${esc(draft.marca)} ${esc(draft.modelo)} · ${esc(draft.capacidad)} · Grado ${esc(draft.clasificacion)}</p><section class="quote-estimate"><span>${StackService.mode()==='local'?'Oferta de prueba':'Oferta preliminar'}</span><strong>${C.money(quote.monto_oferta_preliminar)} <small>MXN</small></strong><p>Por la información que nos proporcionaste, podemos ofrecerte hasta este monto por tu equipo. Sujeto a revisión física y funcional.</p><p><strong>Válida hasta ${new Date(quote.vigencia_hasta).toLocaleString('es-MX',{timeZone:'America/Mexico_City'})} · 24 horas.</strong></p></section><div class="offer-actions"><button class="primary" data-accept>Me interesa — agendar cita ${icon('arrow-right')}</button><button class="secondary" data-reject>No me funciona la oferta</button></div><button class="quote-edit" data-restart>Cambiar equipo o condición</button>`;
  }
  function agenda(){
    const config=StackService.config(), item=inventory.find(p=>p.id===draft.inventario_id), adjustment=lugar==='Tienda STACK'?0:Number(config.ajuste_plaza), total=Number(quote?.monto_oferta_preliminar||0)-adjustment;
    const balance=item?C.diferencia(total,item.precio_publicacion,config.bonificacion_trade_in):0;
    return `<h1 id="quote-heading" tabindex="-1">${purchase?'Ven a conocer tu equipo.':'Elige cuándo nos vemos.'}</h1><p class="quote-intro">${esc(purchase?.modelo || draft.modelo)} · Cita de aproximadamente ${config.duracion_cita} minutos.</p><form id="quote-step"><div class="quote-fields"><label class="quote-field">Punto de entrega<select name="lugar" required>${config.lugares.map(v=>`<option ${lugar===v?'selected':''}>${esc(v)}</option>`).join('')}</select></label><label class="quote-field">Día<input type="date" name="fecha" value="${esc(fecha)}" min="${localDate()}" required></label><label class="quote-field">Horario disponible<select name="horario" required ${loading?'disabled':''}><option value="">${loading?'Consultando horarios…':slots.length?'Selecciona un horario':'No hay horarios disponibles'}</option>${slots.map(v=>`<option ${draft.horario===v?'selected':''}>${v}</option>`).join('')}</select></label>${purchase?'':select('preferencia','¿Cómo quieres recibir el valor?',['Efectivo','Transferencia','Trade-In'])}</div>${lugar==='Tienda STACK'?`<p class="fine-print">${esc(config.direccion || 'Dirección de tienda pendiente de confirmar.')}</p>`:`<p class="location-adjustment">${purchase?'Confirma el punto de encuentro con STACK.':`Si la compra se concreta aquí, recibirás ${C.money(adjustment)} menos. Oferta ajustada: ${C.money(total)}.`}</p>`}${purchase?`<div class="quote-fields">${input('nombre','Tu nombre','text','required maxlength="100"')}${input('whatsapp','WhatsApp','tel','required pattern="[+0-9&#32;\\(\\)\\-]{10,22}" maxlength="22"')}</div><label class="quote-check"><input type="checkbox" name="consentimiento" required ${draft.consentimiento?'checked':''}><span>Acepto el <a href="#privacidad" target="_blank">aviso de privacidad</a> y las condiciones de cita.${config.version_privacidad==='mock-local-v1'?' <strong>(ESTO ES UN MOCK)</strong>':''}</span></label>`:''}${draft.preferencia==='Trade-In'?`<section class="trade-picker"><h2>Elige tu próximo equipo</h2><p>Bonificación a cuenta: ${config.bonificacion_trade_in}%. También puedes elegir uno de menor valor.</p><label class="quote-field">Equipo disponible<select name="inventario_id" required><option value="">Selecciona un equipo</option>${inventory.filter(p=>p.estado==='Stock').map(p=>`<option value="${p.id}" ${draft.inventario_id===p.id?'selected':''}>${esc(p.modelo)} · ${esc(p.sku)} · ${C.money(p.precio_publicacion)}</option>`).join('')}</select></label>${item?`<div class="trade-balance"><span>Valor a cuenta ${C.money(total*(1+Number(config.bonificacion_trade_in)/100))}</span><strong>${balance>=0?'Diferencia a pagar':'Saldo estimado a tu favor'}: ${C.money(Math.abs(balance))}</strong></div>`:''}</section>`:''}<p class="fine-print">${purchase?'La disponibilidad se valida al reservar.':draft.preferencia==='Trade-In'?'El equipo solicitado seguirá disponible hasta que STACK apruebe tu Trade-In. El monto final se confirma en la revisión.':'El monto final se confirma en la revisión.'} ${StackService.mode()==='local'?'Horarios y reservas de prueba.':''}</p>${actions('Confirmar cita',!purchase)}</form>`;
  }
  function confirmation(){if(!completed)return ''; return `<div class="quote-complete"><div class="success-icon">${icon('check')}</div><h1 id="quote-heading" tabindex="-1">${StackService.mode()==='local'?'Cita de prueba guardada.':'Tu cita está agendada.'}</h1><p>${esc(draft.nombre)}, este es el resumen de tu visita.</p><div class="quote-complete-summary"><strong>${esc(purchase?.modelo || draft.modelo)}</strong><span>${new Date(completed.fecha_hora).toLocaleString('es-MX',{timeZone:'America/Mexico_City'})}</span><span>${esc(completed.lugar)} · ${StackService.config().duracion_cita} minutos</span><span>${esc(completed.tipo==='Compra'?'Compra de inventario':completed.preferencia_recepcion_valor)}</span><span>Folio: ${esc(completed.id.slice(0,8))}</span>${completed.preferencia_recepcion_valor==='Trade-In'?'<p>Tu Trade-In está pendiente de aprobación. El equipo solicitado seguirá disponible hasta que STACK lo apruebe.</p>':''}</div><p>${StackService.mode()==='local'?'Esta reserva permanece solo en este navegador; no se envió a STACK ni a Google Calendar.':'Conserva este folio para tu visita.'}</p><a class="primary" href="#equipos">Explorar equipos</a><button class="quote-edit" data-restart>Cotizar otro equipo</button></div>`;}
  function render(){if(signal.aborted)return;root.innerHTML=`<div class="quote-wrap"><a href="#equipos" class="quote-exit">${icon('arrow-left')} Volver a STACK</a><div class="quote-topline"><p class="eyebrow">${purchase?'COMPRAR TECNOLOGÍA':tradeIn?'STACK TRADE-IN':'VENDER MI EQUIPO'}</p><span>${completed?'Confirmación':`Paso ${step} de 4`}</span></div>${!purchase?`<ol class="quote-progress">${['Tu equipo','Contacto','Oferta','Cita'].map((v,i)=>`<li class="${i+1<=step?'reached':''}" ${i+1===step?'aria-current="step"':''}><span>${i+1} · ${v}</span></li>`).join('')}</ol>`:''}<div class="quote-content">${completed?confirmation():step===1?equipment():step===2?contact():step===3?offer():agenda()}<p class="form-error" role="alert">${esc(error)}</p></div>${StackService.mode()==='local'?'<p class="mvp-notice">Vista de prueba · Datos guardados solo en este navegador. Ofertas y citas sin validez comercial.</p>':''}</div>`;renderIcons();root.querySelector<HTMLElement>('#quote-heading')!?.focus({preventScroll:true})!;motionUI.enter(root.querySelector<HTMLElement>('.quote-content')!,{distance:8,duration:200});}
  function localDate(){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const v=Object.fromEntries(parts.map(p=>[p.type,p.value]));return `${v.year}-${v.month}-${v.day}`;}
  function go(next: number){step=next;error='';if(location.hash===`#cotizar/${step}`)render();else location.hash=`cotizar/${step}`;}
  async function refreshSlots(){loading=true;error='';render();try{slots=await StackService.availability(fecha,lugar);}catch(e){slots=[];error=errorMessage(e);}loading=false;render();}
  function capture(form: HTMLFormElement){new FormData(form).forEach((value,key)=>draft[key]=value);if(form.elements.namedItem('consentimiento'))draft.consentimiento=(form.elements.namedItem('consentimiento') as HTMLInputElement).checked;}
  root.addEventListener('input',event=>{if(controlTarget(event).name)draft[controlTarget(event).name]=controlTarget(event).type==='checkbox'?controlTarget(event).checked:controlTarget(event).value;}, {signal});
  root.addEventListener('change',async event=>{const form=controlTarget(event).closest<HTMLFormElement>('form');if(!form)return;capture(form);if(controlTarget(event).name==='familia'){['marca','modelo','capacidad','ram','bateria','ciclos','accesorios'].forEach(k=>delete draft[k]);quote=null;render();}if(['fecha','lugar'].includes(controlTarget(event).name)){fecha=draft.fecha||fecha;lugar=draft.lugar||lugar;draft.horario='';refreshSlots();}if(controlTarget(event).name==='preferencia'){tradeIn=draft.preferencia==='Trade-In';StackAnalytics.track('forma_pago_preferida',{preferencia_pago:draft.preferencia});if(tradeIn)StackAnalytics.track('trade_in_seleccionado');else delete draft.inventario_id;render();}if(controlTarget(event).name==='inventario_id'){const item=inventory.find(r=>r.id===draft.inventario_id);StackAnalytics.track('producto_interes_trade_in',{producto_id:item?.id,sku:item?.sku});render();}if(quote && ['preferencia','inventario_id'].includes(controlTarget(event).name)){loading=true;render();try{await StackService.quoteIntent(quote.id,tradeIn?'Trade-In':'Venta a STACK',tradeIn?draft.inventario_id||null:null);}catch(err){error=errorMessage(err);}finally{loading=false;render();}}}, {signal});
  root.addEventListener('click',async event=>{if(controlTarget(event).closest<HTMLElement>('[data-back]'))go(Math.max(1,step-1));if(controlTarget(event).closest<HTMLElement>('[data-restart]'))start();if(controlTarget(event).closest<HTMLElement>('[data-reject]')&&quote){feedback=true;StackAnalytics.track('oferta_rechazada',{cotizacion_id:quote.id,monto_oferta:quote.monto_oferta_preliminar});try{await StackService.feedback(quote.id,{estado_cotizacion:'Rechazada'});}catch(e){error=errorMessage(e);}render();}if(controlTarget(event).closest<HTMLElement>('[data-accept]')&&quote){if(Date.parse(quote.vigencia_hasta)<Date.now()){render();return;}StackAnalytics.track('oferta_aceptada',{cotizacion_id:quote.id,monto_oferta:quote.monto_oferta_preliminar});StackAnalytics.track('cita_iniciada');draft.preferencia=tradeIn?'Trade-In':'Transferencia';if(tradeIn)StackAnalytics.track('trade_in_seleccionado');fecha=localDate();go(4);await refreshSlots();}}, {signal});
  root.addEventListener('submit',async event=>{event.preventDefault();if(loading)return;const form=event.target as HTMLFormElement;if(!form.reportValidity())return;capture(form);error='';if(step===1){error=C.eligibilidad(equipmentData(draft),StackService.config());if(error){render();return;}go(2);return;}loading=true;render();try{if(step===2){quote=await StackService.quote(draft,{nombre:draft.nombre,whatsapp:draft.whatsapp},draft.consentimiento,tradeIn?'Trade-In':'Venta a STACK',tradeIn?draft.inventario_id||null:null);StackAnalytics.track('cotizacion_terminada',{cotizacion_id:quote.id,familia:draft.familia,modelo:draft.modelo,capacidad:draft.capacidad,clasificacion:draft.clasificacion});if(quote.monto_oferta_preliminar)StackAnalytics.track('oferta_mostrada',{cotizacion_id:quote.id,monto_oferta:quote.monto_oferta_preliminar,familia:draft.familia,modelo:draft.modelo});step=3;history.replaceState(null,'','#cotizar/3');}else if(step===3&&feedback&&quote){await StackService.feedback(quote.id,{estado_cotizacion:'Rechazada',motivo_rechazo:draft.motivo_rechazo||null,monto_esperado:draft.monto_esperado?Number(draft.monto_esperado):null,tiene_oferta_externa:draft.tiene_oferta_externa==='Sí',fuente_oferta_externa:draft.tiene_oferta_externa==='Sí'?draft.fuente_oferta_externa||null:null});StackAnalytics.track('respuesta_rechazo_guardada',{monto_esperado:draft.monto_esperado?Number(draft.monto_esperado):undefined,motivo_categoria:draft.motivo_rechazo,tiene_oferta_externa:draft.tiene_oferta_externa==='Sí',fuente_oferta_externa:draft.fuente_oferta_externa});location.hash='equipos';}else if(step===4){completed=await StackService.book({cotizacion_id:purchase?null:quote!.id,inventario_id:purchase?.id||(draft.preferencia==='Trade-In'?draft.inventario_id:null),fecha_hora:`${fecha}T${draft.horario}:00-06:00`,lugar,preferencia_recepcion_valor:purchase?null:draft.preferencia,tipo:purchase?'Compra':'Venta a STACK',cliente_nombre:purchase?draft.nombre:null,cliente_whatsapp:purchase?draft.whatsapp:null,consentimiento:!!draft.consentimiento});StackAnalytics.track('cita_agendada',{cita_id:completed.id,cotizacion_id:completed.cotizacion_id,lugar,preferencia_pago:draft.preferencia,producto_id:completed.inventario_id});await StackMVP.refresh();}}catch(e){error=errorMessage(e);}finally{loading=false;render();}}, {signal});
  function route(){const match=location.hash.match(/^#cotizar\/([1-4])$/);if(!match)return;const requested=Number(match[1]);if(requested>1&&!draft.modelo&&!purchase)step=1;else if(requested>2&&!quote&&!purchase)step=2;else step=requested;if(step!==requested)history.replaceState(null,'',`#cotizar/${step}`);root.hidden=false;['page','product-page','admin-page','legal-page'].forEach(id=>byId(id).hidden=true);render();window.scrollTo({top:0,behavior:'instant'});}
  async function start(options: QuoteOptions={}){await StackMVP.ready;draft={familia:Object.keys(StackService.config().familias)[0],clasificacion:'A',funcional:'Sí',bloqueo:'No',pantalla_rota:'No',piezas_cambiadas:'No'};tradeIn=!!options.tradeIn;if(options.requestedProduct)draft.inventario_id=options.requestedProduct.id;purchase=options.product||null;quote=null;completed=null;feedback=false;error='';loading=false;inventory=await StackService.inventory();StackAnalytics.track(purchase?'cita_iniciada':'cotizacion_iniciada',{producto_id:purchase?.id});if(purchase){fecha=localDate();lugar=StackService.config().lugares[0];go(4);await refreshSlots();}else go(1);}
  window.addEventListener('hashchange',()=>{if(window.StackMVPInitialized)route();}, {signal});
  return {start,route};
})();


// ---- Dashboard ----
const StackAdmin = (() => {
  const C=StackCore,e=C.escape,root=byId('admin-page');
  const activityState: ActivityState = {period:'7',category:'Todas',limit:12};
  function refreshActivity(){if(!data)return;const section=root.querySelector('.activity-dashboard');if(section)section.outerHTML=renderActivityDashboard(data,activityState,StackService.mode()==='local',StackAnalytics.failures());}
  const calendarState: CalendarState = {month:mexicoDate().slice(0,7),day:mexicoDate(),status:'Todas',view:'week',appointmentId:null,search:''};
  function refreshCalendar(){if(!data)return;const calendar=root.querySelector('.appointment-calendar');if(calendar)calendar.outerHTML=renderAppointmentCalendar(data,calendarState,busy);}
  let deletingInventoryId:string|null=null,deleteInventoryAll=false;
  let deletingAppointmentId: string | null=null,inventoryNavigationId: string | null=null;
  let scheduleDraft: DataRecord | null=null,scheduleSlots: string[]=[],scheduleLoading=false,scheduleVersion=0;
  let data: LocalDatabase | null=null,error='',notice='',edit: string | null=null,parsed: CSVData | null=null,mapping: Record<string,string>={},busy=false,importMode='precios',lastTab='';
  const field=(name: string,label: string,value: unknown='',type='text',extra='')=>`<label class="quote-field">${label}<input name="${name}" type="${type}" value="${e(value)}" ${extra}></label>`;
  const select=(name: string,label: string,values: string[],current='')=>`<label class="quote-field">${label}<select name="${name}">${values.map(v=>`<option ${v===current?'selected':''}>${e(v)}</option>`).join('')}</select></label>`;
  const table=(headers: string[],rows: string[])=>rows.length?`<div class="admin-table-wrap"><table class="admin-table"><thead><tr>${headers.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`:'<div class="admin-empty">Todavía no hay registros en esta sección.</div>';
  const row=(values: unknown[])=>`<tr>${values.map(v=>`<td>${v}</td>`).join('')}</tr>`;
  const tabs=[['inventario','Inventario'],['precios','Precios CeX'],['cotizaciones','Cotizaciones'],['citas','Citas'],['configuracion','Configuración'],['eventos','Eventos']];
  function badge(raw: unknown){const value=String(raw || 'Pendiente');const style=['A','Vendido','Aceptada','En trato','Asistió','Compra concretada','Completada'].includes(value)?'good':['B','Agendada'].includes(value)?'blue':['C','Apartado','Pendiente'].includes(value)?'warn':['Rechazada','No asistió','Compra no concretada','Cancelada'].includes(value)?'bad':'';return `<span class="dash-badge ${style}">${e(value||'Pendiente')}</span>`;}
  const dateKey=(value: string | number | Date | null | undefined)=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value instanceof Date ? value.getTime() : value || Date.now()));
  function kpis(){const snapshot=data;if(!snapshot)return '';if(!data)return ''; const now=Date.now(),stock=snapshot.inventario.filter(i=>!i.eliminado_en&&i.estado==='Stock'),sold=snapshot.inventario.filter(i=>i.estado==='Vendido'),recent=sold.filter(i=>Date.parse(i.fecha_venta)>=now-7*86400000&&Date.parse(i.fecha_venta)<=now),pending=snapshot.cotizaciones_leads.filter(q=>quoteDisplayStatus(q)==='Pendiente'),today=snapshot.citas.filter(c=>c.fecha_hora&&dateKey(c.fecha_hora)===dateKey(now)&&c.estado_cita!=='Cancelada'),margins=sold.filter(i=>i.margen_calculado!=null&&Number.isFinite(Number(i.margen_calculado)));const rows=[['Equipos en stock',stock.length,`${snapshot.inventario.filter(i=>!i.eliminado_en&&i.estado==='Apartado').length} apartados`],['Ventas últimos 7 días',C.money(recent.reduce((s,i)=>s+Number(i.precio_final_venta||0),0)),`${recent.length} equipos vendidos`],['Cotizaciones pendientes',pending.length,`${pending.filter(q=>q.vigencia_hasta&&Date.parse(q.vigencia_hasta)<now).length} con oferta vencida`],['Citas de hoy',today.length,'Hora de Ciudad de México'],['Margen promedio',margins.length?(margins.reduce((s,i)=>s+Number(i.margen_calculado),0)/margins.length).toFixed(1)+'%':'—',margins.length?`${margins.length} ventas con margen registrado`:'Sin ventas con margen registrado']];return `<dl class="dashboard-kpis" aria-label="Resumen operativo">${rows.map(([label,value,note])=>`<div class="dashboard-kpi"><dt>${label}</dt><dd>${value}</dd><p>${note}</p></div>`).join('')}</dl>`;}
  function inventory(){const snapshot=data;if(!snapshot)return '';if(!data)return '';
    if(parsed&&importMode==='stock')return stockImport();
    if(edit){const item=snapshot.inventario.find(i=>i.id===edit);if(item?.eliminado_en)return `<h2>${e(item.modelo)} · ${e(item.sku)}</h2><p>Equipo eliminado. Registro conservado para el historial.</p><button type="button" class="secondary" data-cancel>Volver al inventario</button>`;return itemForm(edit==='new'?{}:item||{});}
    return `<div class="admin-tools"><button class="primary" data-new>Dar de alta equipo</button><label class="upload-button">Importar stock CSV<input id="stock-csv" type="file" accept=".csv,text/csv"></label><input id="admin-search" type="search" placeholder="Buscar por SKU, marca o modelo" aria-label="Buscar inventario"></div>${table(['Equipo','Condición','Estado','Publicación','Resultado',''],snapshot.inventario.filter(i=>!i.eliminado_en).map(i=>row([`${e(i.sku)}<small>${e(i.marca)} ${e(i.modelo)}</small>`,e(i.clasificacion),`${e(i.estado)}<small>${isInventoryPublished(i)?'Visible':'Oculto'}</small>`,C.money(i.precio_publicacion),i.estado==='Vendido'?`${C.money(i.utilidad_calculada||0)} utilidad<small>${Number(i.margen_calculado||0).toFixed(1)}% margen · ${i.dias_en_inventario||0} días</small>`:'—',`<button data-edit="${i.id}">Editar</button> · <button data-copy="${i.id}">Reutilizar</button> · <button type="button" data-inventory-visibility="${e(i.id)}" ${busy?'disabled':''}>${isInventoryPublished(i)?'Ocultar':'Volver a mostrar'}</button>`])))}<p class="fine-print">SKU automático. No publiques IMEI, serie, costo, proveedor, comprador ni margen.</p>`;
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
        ${field('modelo','Modelo',item.modelo,'text','required maxlength="100"')}${select('clasificacion','Condición (A, B o C)',['A','B','C'],item.clasificacion)}
        ${field('precio_publicacion','Precio de venta (MXN)',item.precio_publicacion,'number','required min="1" step="0.01"')}${select('estado','Disponibilidad',['Stock','Apartado','Vendido'],item.estado)}
      </div></section>
      ${section('Características y estado físico','Color, capacidad, batería y detalles del equipo',`<div class="quote-fields">${field('color','Color',s.color)}${field('capacidad','Capacidad de almacenamiento',s.capacidad)}${field('bateria_porcentaje','Salud de batería (%)',item.bateria_porcentaje,'number','min="0" max="100"')}${field('estetica_score','Estado estético (1 a 100)',item.estetica_score??100,'number','min="1" max="100" required')}${field('descripcion_estetica','Marcas de uso o detalles',item.descripcion_estetica)}${field('resumen','Resumen de características',s.resumen)}${field('ram','Memoria RAM',s.ram)}${field('procesador','Procesador',s.procesador)}${field('bateria_ciclos','Ciclos de batería',item.bateria_ciclos,'number','min="0"')}${field('subfamilia','Variante o subfamilia',item.subfamilia)}</div>`)}
      ${section('Fotos y publicación',`${(item.imagenes||[]).length} de 5 fotos · Garantía, accesorios y visibilidad`, `<label class="upload-button">Seleccionar fotos ${requirement(false)}<input id="inventory-photos" type="file" accept="image/jpeg,image/png,image/webp" multiple></label><p class="admin-status" id="upload-status" role="status"></p><p class="equipment-help">Hasta 5 imágenes: cuatro del equipo y una promocional.</p><details class="equipment-photo-links"><summary>Agregar o revisar enlaces de fotos</summary><label class="quote-field"><span class="equipment-field-label"><span>Un enlace por línea</span>${requirement(false)}</span><textarea name="imagenes" aria-label="Un enlace por línea">${e((item.imagenes||[]).join('\n'))}</textarea></label><p class="equipment-help">Usa enlaces HTTPS o rutas assets/ para las imágenes de prueba.</p></details><div class="quote-fields">${field('garantia','Garantía para el cliente',item.garantia)}${field('accesorios','Accesorios incluidos (separados por coma)',(item.accesorios_incluidos||[]).join(', '))}${field('etiqueta_comercial','Etiqueta del catálogo',item.etiqueta_comercial)}</div><div class="equipment-options"><label class="quote-check"><input type="checkbox" name="destacado" ${item.destacado?'checked':''}>Destacar en la página de inicio ${requirement(false)}</label><label class="quote-check"><input type="checkbox" name="mostrar_vendido" ${item.mostrar_vendido?'checked':''}>Mantener visible cuando se venda ${requirement(false)}</label></div>`)}
      ${section('Compra y control interno','Costo y fecha de compra requeridos · Datos privados',`<p class="equipment-help">Estos datos son para STACK y no se muestran en el catálogo.</p><div class="quote-fields">${field('costo','Costo de compra (MXN)',item.costo,'number','required min="0" step="0.01"')}${field('fecha_compra','Fecha de compra',item.fecha_compra,'date','required')}${field('precio_minimo','Precio mínimo aceptable (MXN)',item.precio_minimo,'number','min="0" step="0.01"')}${select('forma_pago_compra','Cómo se pagó',['Efectivo','Transferencia','Trade-In'],item.forma_pago_compra)}${field('proveedor_origen','A quién se compró',item.proveedor_origen)}${field('origen','Origen del equipo',item.origen)}${field('imei','IMEI',item.imei)}${field('numero_serie','Número de serie',item.numero_serie)}</div>`)}
      <section class="equipment-sale" ${item.estado==='Vendido'?'':'hidden'} aria-label="Datos de venta"><h3>Datos de la venta</h3><p class="equipment-help">Completa estos datos al marcar el equipo como vendido.</p><div class="quote-fields">${field('precio_final_venta','Precio final (MXN)',item.precio_final_venta,'number','min="1" step="0.01"')}${field('comprador','Comprador',item.comprador)}${select('forma_pago_venta','Cómo pagó el cliente',['Efectivo','Transferencia','Trade-In'],item.forma_pago_venta)}${field('fecha_venta','Fecha de venta',item.fecha_venta?.slice(0,10),'date')}</div></section>
      <div class="equipment-save"><p>${item.id?'Los cambios se aplican al guardar o al eliminar.':'Los cambios se aplican al guardar.'}</p><div class="equipment-save-actions"><button class="primary" ${busy?'disabled':''}>${item.id?'Guardar cambios':'Agregar equipo'}</button>${item.id?`<button type="button" class="primary appointment-delete-confirm" data-delete-inventory="${e(item.id)}" ${busy?'disabled':''}>Eliminar equipo</button>`:''}</div></div>
    </form>`;
  }
  function prices(){const snapshot=data;if(!snapshot)return '';const csvSnapshot=parsed;if(!data)return ''; return `<h2>Precios de referencia CeX</h2><p class="admin-intro">Importa un CSV y relaciona sus columnas. Se actualiza por marca, modelo, capacidad y grado; un equipo sin referencia no recibe una oferta inventada.</p><label class="upload-button">Elegir archivo CSV<input id="prices-csv" type="file" accept=".csv,text/csv"></label>${csvSnapshot?`<form id="csv-form" class="admin-form"><div class="quote-fields">${['marca','modelo','capacidad','clasificacion','precio_referencia'].map(k=>select(k,k.replaceAll('_',' '),csvSnapshot.headers,mapping[k]||k)).join('')}</div><p>${csvSnapshot.rows.length} filas detectadas.</p><div class="csv-preview">${table(csvSnapshot.headers,csvSnapshot.rows.slice(0,6).map(r=>row(csvSnapshot.headers.map(h=>e(r[h])))))}</div><button class="primary" ${busy?'disabled':''}>Validar e importar ${csvSnapshot.rows.length} precios</button></form>`:''}<h3 class="admin-status">Referencias cargadas</h3>${table(['Marca','Modelo','Capacidad','Grado','Referencia'],snapshot.precios_referencia.map(r=>row([e(r.marca),e(r.modelo),e(r.capacidad),e(r.clasificacion),C.money(r.precio_referencia)])))}`;}
  function operationDetails(q: DataRecord, snapshot: LocalDatabase) {
    const item=snapshot.inventario.find(i=>i.id===q.inventario_id);
    const trade=q.tipo_operacion==='Trade-In';
    const appointment=snapshot.citas.find(c=>c.cotizacion_id===q.id && c.inventario_id===q.inventario_id && c.preferencia_recepcion_valor==='Trade-In');
    const inactive=!!appointment && ['Cancelada','No asistió','No_Show','cancelada'].includes(appointment.estado_cita);
    return `<p><strong>${e(q.tipo_operacion || 'Tipo por confirmar')}</strong> · Equipo del cliente: ${e(q.equipo_modelo)} ${e(q.especificaciones_declaradas?.capacidad)}</p><p>Resultado: <strong>${e(q.resultado_operacion==='Aceptado'?'En trato':q.resultado_operacion||'Pendiente')}</strong>${q.resultado_operacion==='Aceptado'?' · Recepción sujeta a revisión':''}</p>${trade?`<p>Equipo solicitado: ${item?`<a href="${isInventoryPublished(item)?`${demo||location.protocol==='file:'?'#equipo/':'/equipos/'}${e(C.slug(item.modelo))}-${e(item.sku.toLowerCase())}`:'#admin/inventario'}" ${isInventoryPublished(item)?'':`data-hidden-inventory="${e(item.id)}"`}>${e(item.modelo)} · ${e(item.sku)}</a>`:'Sin equipo seleccionado'}</p><p>${q.trade_in_aprobado_en?'Equipo apartado provisionalmente · Sujeto a revisión': 'Pendiente de aceptación'}</p>${!q.trade_in_aprobado_en && q.inventario_id?`<button type="button" class="secondary" data-approve-trade-in="${e(q.id)}" ${busy||inactive||!item||item.eliminado_en||item.estado!=='Stock'?'disabled':''}>Aceptar recepción y apartar equipo</button>${inactive?'<p class="fine-print">No puedes aceptar una cita cancelada o marcada como No asistió.</p>':!item||item.eliminado_en||item.estado!=='Stock'?'<p class="fine-print">El equipo solicitado ya no está disponible.</p>':''}`:''}`:''}`;
  }
  function quoteRecord(q: DataRecord,snapshot: LocalDatabase) {return `<article class="admin-record"><div class="dashboard-record-top"><strong>${e(q.cliente_nombre)} · ${e(q.equipo_modelo)}</strong>${badge(quoteDisplayStatus(q))}</div>${operationDetails(q,snapshot)}${q.resultado_operacion==='Aceptado'?`<button type="button" class="secondary" data-schedule-quote="${e(q.id)}">${snapshot.citas.some(c=>c.cotizacion_id===q.id)?'Ver / editar cita':'Agendar cita'}</button>`:''}<p>${e(q.cliente_whatsapp)} · Grado declarado ${e(q.clasificacion_declarada)} · ${e(quoteDisplayStatus(q))}</p><p>Preliminar: ${q.monto_oferta_preliminar?C.money(q.monto_oferta_preliminar):'Sin referencia'} · Final: ${q.monto_oferta_final!=null?C.money(q.monto_oferta_final):'Pendiente'}</p>${q.motivo_rechazo?`<p>Rechazo: ${e(q.motivo_rechazo)} · Esperado ${C.money(q.monto_esperado||0)}</p>`:''}<details class="dashboard-review"><summary>Revisar equipo y oferta final</summary><form data-review="${q.id}" class="admin-form"><div class="quote-fields">${select('clasificacion_validada','Condición validada',['','A','B','C'],q.clasificacion_validada)}${select('resultado_operacion','Resultado',['Pendiente','Aceptado','Compra concretada','Compra no concretada','Cancelar / declinar'],q.resultado_operacion)}${field('contrato_url','Enlace al contrato',q.contrato_url,'url')}${field('notas_revision','Notas de revisión',q.notas_revision)}</div><p class="fine-print">Aceptado confirma la recepción para revisar el equipo; el trato sigue sujeto a su estado real. En Trade-In aparta provisionalmente el equipo solicitado. La oferta final se recalcula desde las referencias vigentes y la condición validada. No se cierra compra si falta una referencia válida.</p><button class="secondary" ${busy?'disabled':''}>Guardar revisión y recalcular</button></form></details></article>`;}
  function leads(){
    const snapshot=data;if(!snapshot)return '';
    const groups=groupQuotes(snapshot.cotizaciones_leads);
    const archive=(title:string,rows:DataRecord[])=>`<details class="quote-archive"><summary><strong>${title}</strong><span class="quote-archive-count">${rows.length}</span></summary><div class="admin-list">${rows.map(q=>quoteRecord(q,snapshot)).join('')||'<p class="admin-empty">Todavía no hay operaciones en esta lista.</p>'}</div></details>`;
    return `${scheduleForm()}<p class="admin-intro">Cotizaciones pendientes y en trato. La recepción se confirma sujeta a revisión del equipo.</p><div class="admin-list">${groups.active.map(q=>quoteRecord(q,snapshot)).join('')||'<div class="admin-empty">No hay cotizaciones activas.</div>'}</div><section class="quote-archives" aria-label="Historial de compras">${archive('Compras concretadas',groups.completed)}${archive('Compras no concretadas',groups.notCompleted)}</section>`;
  }

  function appointments(){return data?`<div class="admin-tools"><button type="button" class="primary" data-new-appointment>Agendar cita</button><button type="button" class="secondary" data-new-block>Bloquear horario</button></div>${scheduleForm()}${renderAppointmentCalendar(data,calendarState,busy)}`:'';}

  function settings(){
    const snapshot=data;if(!snapshot)return '';const c=snapshot.config;
    const marker=(required:boolean)=>`<span class="equipment-requirement ${required?'is-required':''}">${required?'Obligatorio':'Opcional'}</span>`;
    const input=(name:string,label:string,value:unknown,type='text',extra='',hint='')=>`<label class="quote-field"><span class="equipment-field-label"><span>${label}</span>${marker(/\brequired\b/.test(extra))}</span><input aria-label="${e(label)}" name="${name}" type="${type}" value="${e(value)}" ${extra}>${hint?`<small class="settings-field-help">${hint}</small>`:''}</label>`;
    const area=(name:string,label:string,value:string,required=false,hint='')=>`<label class="quote-field"><span class="equipment-field-label"><span>${label}</span>${marker(required)}</span><textarea aria-label="${e(label)}" name="${name}" ${required?'required':''}>${e(value)}</textarea>${hint?`<small class="settings-field-help">${hint}</small>`:''}</label>`;
    const section=(title:string,hint:string,body:string,open=false)=>`<details class="equipment-section settings-section" ${open?'open':''}><summary><span><strong>${title}</strong><small>${e(hint)}</small></span><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg></summary><div class="equipment-section-body">${body}</div></details>`;
    const privacyStatus=c.version_privacidad?.startsWith('mock-')?'Aviso de prueba':c.legal_aprobado?'Aviso marcado como aprobado':'Aviso pendiente de aprobación';
    return `<form id="config-form" class="admin-form equipment-editor settings-editor"><div class="equipment-editor-heading"><div><h2>Ajustes de STACK</h2><p>Abre solo lo que necesitas cambiar. Los demás ajustes se conservan.</p></div></div>
      ${section('Tienda y contacto','WhatsApp, dirección y garantía para tus clientes',`<div class="quote-fields">${input('whatsapp','WhatsApp de la tienda',c.whatsapp,'tel','required pattern="[0-9]{10,15}"','Incluye el código de país, sin espacios. Ejemplo: 525646746029.')}${input('direccion','Dirección de la tienda',c.direccion)}${input('garantia','Garantía para el cliente',c.garantia)}</div>`,true)}
      ${section('Precios y Trade-In',`Bonificación de ${c.bonificacion_trade_in}% · Ajuste en plaza de ${C.money(c.ajuste_plaza)}`,`<div class="quote-fields">${input('bonificacion_trade_in','Extra por entregar un equipo a cuenta (%)',c.bonificacion_trade_in,'number','min="0" max="100" step="0.1" required','Bonificación que se suma al valor del equipo en Trade-In.')}${input('ajuste_plaza','Descuento por entrega en plaza (MXN)',c.ajuste_plaza,'number','min="0" required','Se resta de la oferta al entregar fuera de la tienda.')}${input('diferencia_cex','Diferencia respecto al precio de CeX (MXN)',c.diferencia_cex,'number','min="0" required','Ajuste usado para calcular la oferta a partir de la referencia.')}${input('margen_minimo','Margen mínimo esperado (%)',c.margen_minimo,'number','min="0" max="100"')}${input('capital_maximo','Máximo a pagar por un equipo (MXN)',c.capital_maximo,'number','min="0"','Usa 0 si no quieres establecer un límite.')}</div>`)}
      ${section('Citas y horarios',`${c.duracion_cita} minutos por cita · ${(c.lugares||[]).length} puntos de entrega`, `<div class="quote-fields">${input('duracion_cita','Duración de cada cita (minutos)',c.duracion_cita,'number','min="10" max="120" required')}${area('lugares','Puntos de entrega',(c.lugares||[]).join('\n'),true,'Escribe un lugar por línea. Conserva “Tienda STACK” para las citas en tienda.')}${area('horarios','Horarios de atención',(c.horarios||[]).join('\n'),true,'Un horario por línea, en formato de 24 horas. Ejemplo: 10:00.')}</div><fieldset class="settings-days"><legend>Días de atención <span class="equipment-requirement">Opcional</span></legend><div>${['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'].map((day,index)=>`<label><input type="checkbox" name="dia_${index}" ${c.dias_abiertos.includes(index)?'checked':''}>${day}</label>`).join('')}</div><p class="settings-field-help">Las citas se ofrecen en los días seleccionados.</p></fieldset>`)}
      ${section('Privacidad',privacyStatus, `<p class="equipment-help">La versión y el texto son obligatorios si marcas el aviso como aprobado. Un aviso de prueba no habilita el sitio en producción.</p><div class="quote-fields">${input('version_privacidad','Versión del aviso',c.version_privacidad,'text',c.legal_aprobado?'required':'')}</div>${area('privacidad','Texto del aviso de privacidad',c.privacidad||'',!!c.legal_aprobado)}<label class="quote-check settings-approval"><input type="checkbox" name="legal_aprobado" ${c.legal_aprobado?'checked':''}>El aviso definitivo está revisado y aprobado para publicar</label>`)}
      ${section('Google Analytics',c.ga4_id?'ID de medición configurado':'Sin ID de medición', `<div class="quote-fields">${input('ga4_id','ID de medición',c.ga4_id,'text','','Copia el identificador que empieza con G- de Google Analytics.')}</div>`)}
      ${section('Ajustes técnicos','Familias de equipos, accesorios y reglas de cotización', `<p class="equipment-help">Estos ajustes usan JSON. No necesitas modificarlos para cambiar el contacto, precios o citas.</p>${(['familias','reglas','accesorios'] as const).map(k=>`<details class="settings-json"><summary>${{familias:'Tipos y modelos de equipos',reglas:'Reglas para aceptar equipos',accesorios:'Opciones de accesorios'}[k]}</summary>${area(k,'Configuración en JSON',JSON.stringify(c[k],null,2),true)}</details>`)} `)}
      <div class="equipment-save"><p>Los cambios se aplican al guardar.</p><button class="primary" ${busy?'disabled':''}>Guardar configuración</button></div>
    </form>`;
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
    return `<section class="admin-schedule-panel" aria-labelledby="admin-schedule-title"><h2 id="admin-schedule-title" tabindex="-1">${d.id?'Editar / reprogramar':block?'Bloquear horario':'Agendar cita'}</h2><form id="admin-schedule-form" class="admin-form">${!block&&!d.id?`<label class="quote-field">Cotización en trato (opcional)<select name="cotizacion_id"><option value="">Cita para un cliente</option>${snapshot.cotizaciones_leads.filter(q=>q.resultado_operacion==='Aceptado').map(q=>`<option value="${e(q.id)}" ${q.id===d.cotizacion_id?'selected':''}>${e(q.cliente_nombre)} · ${e(q.equipo_modelo)} · ${e(q.tipo_operacion)}</option>`).join('')}</select></label>`:''}${quote?`<p><strong>${e(quote.tipo_operacion)}</strong> · Equipo del cliente: ${e(quote.equipo_modelo)}${requested?` · Equipo solicitado: ${e(requested.modelo)} (${e(requested.sku)})`:''}</p>`:''}<div class="quote-fields">${block?field('motivo_bloqueo','Motivo del bloqueo',d.motivo_bloqueo,'text','required maxlength="200"'):`${field('cliente_nombre','Nombre del cliente',d.cliente_nombre,'text','required maxlength="100"')}${field('cliente_whatsapp','WhatsApp',d.cliente_whatsapp,'tel','required maxlength="22"')}${select('lugar','Lugar',snapshot.config.lugares,d.lugar)}`}${field('fecha','Día',d.fecha,'date',`required ${d.id?'':`min="${mexicoDate()}"`}`)}${block?`${field('horario','Hora de inicio',d.horario,'time','required step="60"')}${field('hora_fin','Hora de fin',d.hora_fin,'time','required step="60"')}`:`<label class="quote-field">Horario disponible<select name="horario" required ${scheduleLoading?'disabled':''}><option value="">${scheduleLoading?'Consultando horarios…':options.length?'Selecciona un horario':'No hay horarios disponibles'}</option>${options.map(time=>`<option value="${time}" ${time===d.horario?'selected':''}>${time}</option>`).join('')}</select></label>`}${select('estado_cita','Estado',block?['Agendada','Cancelada']:['Agendada','Asistió','No asistió','Cancelada','Completada'],d.estado_cita||'Agendada')}</div><p class="fine-print">${block?'Este intervalo impide agendar citas y su motivo es interno.':'Los horarios se validan al guardar. El contacto corregido se actualiza también en la cotización vinculada.'}</p><div class="offer-actions"><button class="primary" ${busy||scheduleLoading?'disabled':''}>${d.id?'Guardar cambios':block?'Guardar bloqueo':'Guardar cita'}</button><button type="button" class="secondary" data-schedule-cancel>Cancelar</button></div></form></section>`;
  }
  async function loadScheduleSlots(){
    const d=scheduleDraft;if(!d||d.es_bloqueo)return;
    const version=++scheduleVersion;scheduleLoading=true;await render();
    try{const slots=await StackService.adminAvailability(d.fecha,d.lugar,d.id);if(version===scheduleVersion){scheduleSlots=slots;if(!slots.includes(d.horario)&&!(d.id && data?.citas.some(c=>c.id===d.id&&mexicoDate(c.fecha_hora)===d.fecha&&appointmentTime(c.fecha_hora)===d.horario)))d.horario='';}}
    catch(err){if(version===scheduleVersion){scheduleSlots=[];error=errorMessage(err);}}
    finally{if(version===scheduleVersion){scheduleLoading=false;await render();}}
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

  async function render(){if(signal.aborted)return;
    try{data=await StackService.admin();}catch(err){root.innerHTML=`<div class="dashboard-login"><div class="admin-login"><a href="#equipos" class="quote-exit">Volver a STACK</a><h1>Acceso de administración</h1><p class="admin-intro">Edgar y usuarios autorizados.</p><form id="login-form">${field('email','Correo','','email','required autocomplete="username"')}${field('password','Contraseña','','password','required autocomplete="current-password"')}<button class="primary">Entrar</button><p class="form-error" role="alert">${e(error||errorMessage(err))}</p></form></div></div>`;return;}
    const requested=location.hash.split('/')[1]||'inventario',tab=tabs.some(([k])=>k===requested)?requested:'inventario',title=tabs.find(([k])=>k===tab)?.[1] || 'Inventario';
    root.innerHTML=`<div class="dashboard-shell ${tab==='citas'?'dashboard-calendar':tab==='eventos'?'dashboard-activity':''}"><aside class="dashboard-sidebar"><a href="#admin/inventario" class="dashboard-brand" aria-label="STACK panel de operación"><strong>STACK</strong><span>Panel de operación</span></a><nav class="dashboard-nav" aria-label="Panel">${tabs.map(([k,v])=>`<a href="#admin/${k}" ${k===tab?'aria-current="page"':''}>${v}</a>`).join('')}</nav><div class="dashboard-account">${StackService.mode()==='local'?'Panel de prueba local<br>Datos de muestra · Sin autenticación':'Acceso de administración<br>Usuario autorizado<button data-logout>Cerrar sesión</button>'}</div></aside><div class="dashboard-main"><header class="dashboard-topbar"><div><a class="quote-exit" href="/#equipos" data-home>← Volver al sitio</a><h1>${title}</h1></div><div class="dashboard-actions"></div></header><div class="dashboard-content">${['citas','eventos','configuracion'].includes(tab)||(tab==='inventario'&&edit)?'':kpis()}<p class="form-error" role="alert">${e(error)}</p><p class="admin-status" role="status">${e(notice)}</p>${({inventario:inventory,precios:prices,cotizaciones:leads,citas:appointments,configuracion:settings,eventos:events} as Record<string, () => string>)[tab]()}</div></div></div>${deleteAppointmentDialog()}${deleteInventoryDialog()}`;
    const tools=root.querySelector<HTMLElement>('.admin-tools')!;if(tools)root.querySelector<HTMLElement>('.dashboard-actions')!.append(tools);
    if(tab==='precios'){const upload=root.querySelector<HTMLElement>('.upload-button')!;if(upload)root.querySelector<HTMLElement>('.dashboard-actions')!.append(upload);}
    const inv=root.querySelector<HTMLElement>('.admin-table')!;if(tab==='inventario'&&inv){inv.classList.add('dashboard-inventory');inv.querySelectorAll<HTMLTableRowElement>('tbody tr').forEach(tr=>{const cells=tr.cells;if(cells.length<6)return;cells[0].innerHTML=`<span class="dash-sku">${cells[0].innerHTML}</span>`;cells[1].innerHTML=badge(cells[1].textContent.trim());const visibility=cells[2].querySelector('small');const visibilityText=visibility?.textContent||'';visibility?.remove();cells[2].innerHTML=badge(cells[2].textContent.trim())+`<small>${e(visibilityText)}</small>`;});inv.querySelector<HTMLElement>('thead th:last-child')!.textContent='Acciones';}
    const inventoryDialog=root.querySelector<HTMLDialogElement>('#delete-inventory-dialog');if(inventoryDialog&&!inventoryDialog.open)inventoryDialog.showModal();
    const deleteDialog=root.querySelector<HTMLDialogElement>('#delete-appointment-dialog');if(deleteDialog&&!deleteDialog.open)deleteDialog.showModal();
    document.title=`${title} | STACK Operación`;if(lastTab!==tab||location.hash==='#admin')window.scrollTo({top:0,behavior:'instant'});lastTab=tab;renderIcons();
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
    try{await StackService.approveTradeIn(target.dataset.approveTradeIn!);notice='Recepción aceptada. El equipo solicitado quedó apartado provisionalmente, sujeto a revisión.';await StackMVP.refresh();}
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
  root.addEventListener('input',event=>{const target=controlTarget(event);if(target.hasAttribute('data-calendar-search')){calendarState.search=target.value;refreshCalendar();root.querySelector<HTMLInputElement>('[data-calendar-search]')?.focus({preventScroll:true});}}, {signal});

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
  root.addEventListener('change',event=>{const target=controlTarget(event);if(target.name==='estado'&&target.closest('#inventory-form')){const sale=root.querySelector<HTMLElement>('.equipment-sale');if(sale){const required=target.value==='Vendido';sale.hidden=!required;sale.querySelectorAll<HTMLInputElement|HTMLSelectElement>('[data-sale-required]').forEach(control=>{control.required=required;const marker=control.closest('label')?.querySelector<HTMLElement>('.equipment-requirement');if(marker){marker.textContent=required?'Obligatorio':'Opcional';marker.classList.toggle('is-required',required);}});}}}, {signal});
  root.addEventListener('click',event=>{const target=controlTarget(event).closest<HTMLElement>('[data-new],[data-edit],[data-copy],[data-cancel],[data-logout],[data-cancel-import]');if(!target)return;error='';notice='';if(target.hasAttribute('data-new'))edit='new';if(target.dataset.edit)edit=target.dataset.edit;if(target.dataset.copy){edit='new';render().then(()=>{const i=data?.inventario.find(i=>i.id===target.dataset.copy);if(!i)return;root.querySelector<HTMLElement>('#inventory-form')!.outerHTML=itemForm({marca:i.marca,familia:i.familia,subfamilia:i.subfamilia,modelo:i.modelo,especificaciones:i.especificaciones,clasificacion:'A',accesorios_incluidos:i.accesorios_incluidos});root.querySelector<HTMLElement>('.equipment-editor h2')?.focus();});return;}if(target.hasAttribute('data-cancel'))edit=null;if(target.hasAttribute('data-cancel-import'))parsed=null;if(target.hasAttribute('data-logout'))StackService.logout();render().then(()=>{if(edit)root.querySelector<HTMLElement>('.equipment-editor h2')?.focus();});}, {signal});
  root.addEventListener('input',event=>{if(controlTarget(event).id==='admin-search'){const q=controlTarget(event).value.toLowerCase();let visible=0;root.querySelectorAll<HTMLElement>('.admin-table tbody tr').forEach(r=>{r.hidden=!r.textContent.toLowerCase().includes(q);if(!r.hidden)visible++;});let empty=root.querySelector<HTMLElement>('#admin-search-empty')!;if(!empty){empty=document.createElement('p');empty.id='admin-search-empty';empty.className='admin-empty';empty.setAttribute('role',String('status'));root.querySelector<HTMLElement>('.admin-table-wrap')!.after(empty);}empty.hidden=visible>0;empty.textContent=`No se encontraron equipos para “${controlTarget(event).value}”.`;}}, {signal});
  root.addEventListener('change',async event=>{if(controlTarget(event).id==='inventory-photos'){const field=root.querySelector<HTMLTextAreaElement>('[name=imagenes]')!,files=[...(controlTarget(event).files || [])],current=field.value.split(/\r?\n/).filter(Boolean);if(current.length+files.length>5){root.querySelector<HTMLElement>('#upload-status')!.textContent='Máximo 5 fotografías.';return;}try{root.querySelector<HTMLElement>('#upload-status')!.textContent='Subiendo fotografías…';for(const file of files){const result=await StackService.upload(file);current.push(result.url);}field.value=current.join('\n');root.querySelector<HTMLElement>('#upload-status')!.textContent='Fotos listas. Guarda el equipo para conservarlas.';}catch(err){root.querySelector<HTMLElement>('#upload-status')!.textContent=errorMessage(err);}return;}if(!['prices-csv','stock-csv'].includes(controlTarget(event).id))return;importMode=controlTarget(event).id==='stock-csv'?'stock':'precios';try{const file=controlTarget(event).files?.[0];if(!file)return;parsed=C.csv(await file.text());mapping={};error='';notice='';await render();}catch(err){error=errorMessage(err);await render();}}, {signal});
  root.addEventListener('submit',async event=>{
    event.preventDefault();if(busy)return;const form=event.target as HTMLFormElement;if(!form.reportValidity())return;const f: Record<string,string>=Object.fromEntries(Array.from(new FormData(form),([k,v])=>[k,typeof v==='string'?v:v.name]));error='';notice='';busy=true;
    try{
      if(form.id==='login-form'){await StackService.login(f.email,f.password);}else{const snapshot=data;if(!snapshot)throw new Error('Carga el panel antes de guardar.');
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
      if(form.id==='admin-schedule-form'){
        const draft=scheduleDraft;if(!draft)throw new Error('Abre el formulario de cita antes de guardar.');
        const result=await StackService.scheduleAppointment({id:draft.id,cotizacion_id:draft.cotizacion_id,es_bloqueo:!!draft.es_bloqueo,
          fecha_hora:`${f.fecha}T${f.horario}:00-06:00`,fin_bloqueo:draft.es_bloqueo?`${f.fecha}T${f.hora_fin}:00-06:00`:undefined,
          lugar:f.lugar,cliente_nombre:f.cliente_nombre,cliente_whatsapp:f.cliente_whatsapp,estado_cita:f.estado_cita,motivo_bloqueo:f.motivo_bloqueo});
        calendarState.day=mexicoDate(result.fecha_hora);calendarState.month=calendarState.day.slice(0,7);calendarState.appointmentId=result.id;
        scheduleDraft=null;scheduleVersion++;scheduleLoading=false;notice=result.es_bloqueo?'Bloqueo interno guardado.':'Cita guardada. Día y horario reservados.';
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
      if(form.dataset.appointment){const row=snapshot.citas.find(c=>c.id===form.dataset.appointment);await StackService.save('citas',{...row,estado_cita:f.estado_cita});if(f.estado_cita==='Asistió'||f.estado_cita==='No asistió')StackAnalytics.track(f.estado_cita==='Asistió'?'asistencia_registrada':'inasistencia_registrada');notice='Estado de cita actualizado.';}
      if(form.dataset.review){const cancelled=f.resultado_operacion==='Cancelar / declinar';f.resultado_operacion=normalizeQuoteResult(f.resultado_operacion);const q=snapshot.cotizaciones_leads.find(q=>q.id===form.dataset.review);if(!q)throw new Error('Cotización no encontrada.');let monto=f.resultado_operacion==='Compra no concretada'?q.monto_oferta_final??null:null;if(f.clasificacion_validada&&f.resultado_operacion!=='Compra no concretada'){const result=C.oferta({...q.especificaciones_declaradas,familia:q.equipo_familia,marca:q.equipo_marca,modelo:q.equipo_modelo,clasificacion:f.clasificacion_validada},snapshot.precios_referencia as Reference[],snapshot.config);if(result.error)throw new Error(result.error);monto=result.monto;}if(f.resultado_operacion==='Compra concretada'&&monto==null)throw new Error('Valida la condición y recalcula antes de cerrar la compra.');await StackService.save('cotizaciones_leads',{...q,...f,monto_oferta_final:monto});if(['Compra concretada','Compra no concretada'].includes(f.resultado_operacion))StackAnalytics.track(f.resultado_operacion==='Compra concretada'?'compra_concretada':'compra_no_concretada',{monto_oferta:monto});notice=cancelled?'Cotización cancelada / declinada. Se archivó en Compras no concretadas.':f.resultado_operacion==='Aceptado'?'Recepción aceptada, sujeta a revisión del equipo.':'Revisión guardada.';}
      }
      await StackMVP.refresh();
    }catch(err){error=errorMessage(err);}finally{busy=false;await render();}
  }, {signal});
  window.addEventListener('hashchange',()=>{edit=inventoryNavigationId;inventoryNavigationId=null;deletingInventoryId=null;deleteInventoryAll=false;deletingAppointmentId=null;scheduleDraft=null;scheduleVersion++;scheduleLoading=false;error='';notice='';}, {signal});
  return {render};
})();


// ---- Navegación y fichas ----
const StackMVP = (() => {
  const C=StackCore, esc=C.escape;
  let items: DataRecord[]=[], ready: Promise<void>;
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
  function status(item: DataRecord){return item.estado;}
  cards=()=>matchingProducts().map(p=>`<article class="product"><a class="product-image" href="${url(p.record!)}" data-item-link="${p.id}" aria-label="Ver ${esc(p.name)}"><img ${imageAttributes(esc(p.image), '(max-width: 760px) 44vw, (max-width: 1050px) 30vw, 320px')} alt="${esc(p.name)}${StackService.mode()==='local'?', imagen de referencia':''}" loading="lazy"><span class="product-badge">${esc(p.record!.estado)} · ${esc(p.record!.clasificacion)}</span><span class="image-arrow">${icon('arrow-up-right')}</span></a><p class="product-tag">${esc(p.brand)} · ${esc(p.record!.etiqueta_comercial || 'Selección STACK')}</p><div class="product-title"><h3>${esc(p.name)}</h3></div><p class="spec">${esc(p.spec)}</p><p class="product-condition">${icon('badge-check')}Grado ${esc(p.record!.clasificacion)} · ${esc(status(p.record!))}</p><div class="product-bottom"><strong>${p.price}<small> MXN</small></strong><a href="${url(p.record!)}" data-item-link="${p.id}">Ver equipo ${icon('arrow-right')}</a></div></article>`).join('');
  productDetails=(p: DisplayProduct)=>navigate(url(p.record || p));
  function map(item: DataRecord){const s=item.especificaciones||{};return {id:item.id,record:item,name:item.modelo,brand:item.marca,tag:item.etiqueta_comercial||'',spec:s.resumen||[s.capacidad,s.ram,s.procesador,s.color].filter(Boolean).join(' · '),price:C.money(item.precio_publicacion),category:item.familia==='MacBook'?'Mac':item.familia==='Computadoras'?'Windows':item.familia,image:imageURL(item.imagenes?.[0]||'assets/sin-fotografia.svg'),condition:item.clasificacion,battery:item.bateria_porcentaje?`${item.bateria_porcentaje}%`:'No aplica',included:(item.accesorios_incluidos||[]).join(', ')};}
  render=function(options: RenderOptions={}){
    originalRender(options);
    const footerWhatsApp=query<HTMLAnchorElement>('[data-footer-whatsapp]');
    const footerNumber=String(StackService.config().whatsapp||'').replace(/\D/g,'');
    if(footerWhatsApp){footerWhatsApp.hidden=!/^[0-9]{10,15}$/.test(footerNumber);if(!footerWhatsApp.hidden){footerWhatsApp.href=`https://wa.me/${footerNumber}`;query('[data-footer-phone]').textContent=footerNumber.startsWith('52')&&footerNumber.length===12?footerNumber.slice(2).replace(/(\d{2})(\d{4})(\d{4})/,'$1 $2 $3'):`+${footerNumber}`;}}
    const actions=query('.hero-actions');
    actions.innerHTML=`<button class="primary" data-sell>Cotizar mi equipo ${icon('arrow-right')}</button><a class="secondary" href="#equipos">Ver catálogo ${icon('arrow-right')}</a>`;
    query('.hero-description').innerHTML='Cotiza tu equipo y agenda tu visita.<br> O encuentra tecnología para tu siguiente historia.';
    query('.hero-note').textContent='Oferta preliminar · Revisión presencial · Trade-In';
    if(StackService.mode()!=='local'){query('.equipment .section-heading p:not(.eyebrow)').textContent='Compara modelos, capacidad, condición y precio. Consulta disponibilidad en cada ficha.';const statusCopy=query('.catalog-status > span:last-child');if(statusCopy)statusCopy.textContent='Precios en MXN';const guideNote=query('.guide-note');if(guideNote)guideNote.textContent='Clasificación A / B / C';const footnote=query('.condition-footnote');if(footnote)footnote.textContent='La condición estética y la salud de batería se muestran por separado en cada ficha.';query('footer small').textContent='STACK · Compra y venta de tecnología';}
    const faq=query('.faq > div');
    faq.innerHTML=[['¿Cómo se cotiza mi equipo?','Elige modelo, capacidad, condición y accesorios. Captura tu contacto para consultar una oferta preliminar basada en referencias cargadas.'],['¿Cuánto dura la oferta?','24 horas. Se confirma o ajusta después de revisar físicamente el equipo.'],['¿Puedo dejarlo a cuenta?','Sí. Selecciona Trade-In al agendar, elige un equipo disponible y consulta la diferencia estimada.'],['¿Cómo compro un equipo?','Consulta su ficha y contáctanos por WhatsApp o agenda una visita. Los apartados se confirman según disponibilidad.']].map(([h,p])=>`<details><summary>${h}${icon('plus')}</summary><p>${p}</p></details>`).join('');
    const trade=query('.trade-in-copy');trade.querySelector<HTMLElement>('h2')!.innerHTML='El que tienes.<br>A cuenta del que quieres.';trade.querySelector<HTMLElement>('p:not(.eyebrow)')!.textContent='Cotiza tu equipo y elige uno disponible. Conoce la diferencia a pagar o el saldo estimado a tu favor.';
    query('.trade-in-steps li').innerHTML='<span>1</span>Cotiza tu equipo';query('.trade-in-steps li:last-child').innerHTML='<span>3</span>Entrega el tuyo y recibe el valor';
    const categories=['Todos',...new Set(products.map(p=>p.category))];
    query('.filters').innerHTML=`${categories.map(f=>`<button data-filter="${esc(f)}" aria-pressed="${f===filter}">${esc(f==='Todos'?'Todos los equipos':f)}</button>`).join('')}<label class="brand-filter">Marca<select id="brand-filter"><option>Todas</option>${[...new Set(products.map(p=>p.brand))].map(b=>`<option ${brandFilter===b?'selected':''}>${esc(b)}</option>`).join('')}</select></label><label class="brand-filter">Disponibilidad<select id="stock-filter"><option value="Todos">Todos los estados</option>${['Stock','Apartado','Vendido'].map(v=>`<option ${stockFilter===v?'selected':''}>${v}</option>`).join('')}</select></label>`;
    const guide=query('.grade-grid');if(guide)guide.innerHTML=[['A','Excelente','Prácticamente impecable.'],['B','Buena','Funcionamiento completo y señales normales de uso.'],['C','Con desgaste','Funcional, con desgaste estético evidente.']].map(([g,h,p])=>`<article><span class="grade-letter">${g}</span><h3>${h}</h3><p>${p}</p></article>`).join('');
    all('.process-grid article').forEach((el,i)=>{const [h,p]=[['Cotiza tu equipo','Modelo, condición y accesorios para una oferta preliminar.'],['Agenda tu visita','Elige horario, lugar y forma de recibir el valor.'],['Confirma en persona','Revisamos el equipo y cerramos la operación.']][i];el.innerHTML=`<div class="process-motion-track"><span class="process-motion-node" aria-hidden="true">${icon(['smartphone','calendar-days','clipboard-check'][i])}</span>${i<2?'<span class="process-motion-line" aria-hidden="true"></span>':''}</div><span class="step-number">0${i+1}</span><h3>${h}</h3><p>${p}</p>`;});
    const process=query('.process');process.setAttribute('data-motion-scene','process');process.classList.add('process-motion');
    process.insertAdjacentHTML('beforeend',`<div class="scene-replay"><button type="button" data-replay-motion aria-label="Volver a ver el recorrido">${icon('rotate-ccw')}Ver recorrido</button></div>`);
    const inspection=query('.inspection-section');
    if(inspection){
      inspection.setAttribute('data-motion-scene','inspection');
      const media=inspection.querySelector<HTMLElement>('.inspection-editorial')!;
      const image=media.querySelector('img')!;
      image.outerHTML=`<div class="inspection-motion-photo">${image.outerHTML}<div class="inspection-motion-tag tag-screen">${icon('scan-line')}Pantalla</div><div class="inspection-motion-tag tag-battery">${icon('battery-charging')}Batería</div><div class="inspection-motion-tag tag-camera">${icon('camera')}Cámaras</div></div>`;
      media.insertAdjacentHTML('beforeend',`<div class="scene-replay"><button type="button" data-replay-motion aria-label="Volver a ver los puntos de revisión">${icon('rotate-ccw')}Ver revisión</button></div>`);
    }
    const sale=query('.sell-band');sale.setAttribute('data-motion-scene','sale');
    sale.querySelector('.sell-copy > button')!.insertAdjacentHTML('beforebegin',`<div class="sale-motion" role="group" aria-label="Entrega del equipo, revisión y valor acordado">${[['smartphone','Tu equipo'],['clipboard-check','Revisión'],['banknote','Valor acordado']].map(([symbol,label],index)=>`<div class="sale-motion-step">${icon(symbol)}<span>${label}</span></div>${index<2?'<span class="sale-motion-line" aria-hidden="true"></span>':''}`).join('')}</div><p class="sale-motion-note">El monto final se confirma después de revisar tu equipo.</p>`);
    sale.querySelector('.sell-copy')!.insertAdjacentHTML('beforeend',`<div class="scene-replay"><button type="button" data-replay-motion aria-label="Volver a ver el proceso de venta">${icon('rotate-ccw')}Ver venta</button></div>`);
    const modeBar = StackService.mode()==='local'
      ? `<div class="mvp-notice site-mode">Vista de prueba · Inventario de muestra y operaciones locales. <a href="#admin">Abrir panel de prueba</a>${demo?' · <a href="/">Volver al catálogo real</a> · <a href="/#admin">Abrir panel administrativo</a>':''}</div>`
      : '<div class="mvp-notice site-mode"><a href="/demo">Ver inventario de muestra</a> · <a href="/#admin">Abrir panel administrativo</a></div>';
    query('.hero').insertAdjacentHTML('beforebegin',modeBar);
    const merch=items.filter(p=>p.destacado||p.estado==='Vendido'&&p.mostrar_vendido).slice(0,4);
    if(merch.length)query('.family-strip, .trust-strip').insertAdjacentHTML('afterend',`<section class="merch section-wrap"><div class="section-heading"><div><h2>Lo más HOT y oportunidades.</h2></div></div><div class="merch-grid">${merch.map(p=>`<a href="${url(p)}" data-item-link="${p.id}"><span>${esc(p.estado==='Vendido'?status(p):p.etiqueta_comercial||'Destacado')}</span><strong>${esc(p.modelo)}</strong><small>${C.money(p.precio_publicacion)}</small></a>`).join('')}</div></section>`);
    renderIcons();
    motionUI.page(options);
  };
  let stockFilter='Todos';
  const originalMatching=matchingProducts;
  matchingProducts=()=>originalMatching().filter(p=>stockFilter==='Todos'||p.record!.estado===stockFilter);
  async function refresh(){const nextItems=await StackService.inventory();if(signal.aborted)return [];items=nextItems;products.splice(0,products.length,...items.filter(i=>i.estado!=='Vendido'||i.mostrar_vendido).map(map));render();return items;}
  function navigate(target: string){if(target.startsWith('#'))location.hash=target;else{history.pushState(null,'',target);route();}}
  function productRoute(){const key=location.pathname.startsWith('/equipos/')?location.pathname.split('/').pop():location.hash.replace('#equipo/','');return items.find(i=>(key || '').endsWith(i.sku.toLowerCase()));}
  function showOnly(id: string){document.body.classList.toggle('dashboard-mode',id==='admin-page');['page','quote-page','product-page','admin-page','legal-page'].forEach(v=>byId(v).hidden=v!==id);}
  function detail(item: DataRecord | undefined){
    showOnly('product-page');const page=byId('product-page');
    if(!item){page.innerHTML='<div class="quote-wrap"><h1>Este equipo no está disponible.</h1><p>Consulta otras opciones del catálogo.</p><a href="/#equipos" data-home>Volver al catálogo</a></div>';return;}
    const s=item.especificaciones||{}, imgs=(item.imagenes||[]).map(imageURL), live=StackService.mode()!=='local';
    document.title=`${item.modelo} ${item.sku} | STACK`;
    query<HTMLMetaElement>('meta[name=description]').content=`${item.modelo}, grado ${item.clasificacion}. ${item.estado}. Consulta características, accesorios y precio en STACK.`;
    const rows=[['Marca',item.marca],['Color',s.color],['Capacidad',s.capacidad],['RAM',s.ram],['Procesador',s.procesador],['Características',s.resumen],['Grado',item.clasificacion],['Estética',item.descripcion_estetica],['Batería',item.bateria_porcentaje?`${item.bateria_porcentaje}%`:null],['Ciclos',item.bateria_ciclos],['Incluye',(item.accesorios_incluidos||[]).join(', ')],['Garantía',item.garantia||StackService.config().garantia||'Consulta las condiciones con STACK']].filter(([,v])=>v!=null&&v!=='');
    page.innerHTML=`<div class="product-layout section-wrap"><a href="/#equipos" data-home class="quote-exit">${icon('arrow-left')} Volver al catálogo</a><div class="product-detail-grid"><div><div class="product-gallery"><img id="gallery-main" ${imageAttributes(esc(imgs[0]||imageURL('assets/sin-fotografia.svg')))} alt="${esc(item.modelo)}"><div class="gallery-thumbs">${imgs.slice(0,5).map((src: string,i: number)=>`<button data-gallery="${esc(src)}" aria-label="Ver fotografía ${i+1}" aria-pressed="${i===0}"><img ${imageAttributes(esc(src))} alt="Vista ${i+1} del equipo"></button>`).join('')}<button class="trade-gallery" data-trade-in="${item.id}" ${item.estado==='Stock'?'':'disabled'}>${icon('arrow-right-left')} Deja tu equipo a cuenta</button></div></div>${!live?'<p class="fine-print">Fotografías e inventario de muestra. No representan stock real.</p>':''}</div><div class="product-copy"><p class="eyebrow">${esc(item.sku)} · ${esc(status(item))}</p><h1>${esc(item.modelo)}</h1><strong class="detail-price">${C.money(item.precio_publicacion)} MXN</strong><dl class="detail-spec">${rows.map(([h,v])=>`<div><dt>${esc(h)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>${whatsappButton(item)}${item.estado==='Stock'?`<button class="secondary" data-book-product="${item.id}">Agendar cita para verlo</button><button class="quote-edit" data-trade-in="${item.id}">Dar mi equipo a cuenta</button>`:`<p class="stock-message">${item.estado==='Apartado'?'Este equipo está apartado y no se puede reservar de nuevo.':'Este equipo ya se vendió. Consulta opciones similares por WhatsApp.'}</p>`}</div></div></div>`;renderIcons();StackAnalytics.track('producto_visto',{producto_id:item.id,sku:item.sku,familia:item.familia,modelo:item.modelo});
  }
  function legal(){showOnly('legal-page');const config=StackService.config();byId('legal-page').innerHTML=`<article class="legal-copy section-wrap"><a class="quote-exit" href="/#equipos" data-home>Volver a STACK</a><h1>Aviso de privacidad y condiciones de cotización</h1><p class="mvp-notice">${config.version_privacidad==='mock-local-v1'?'(ESTO ES UN MOCK) · Prueba local conectada a Supabase':config.legal_aprobado?'Versión '+esc(config.version_privacidad):'Texto pendiente de aprobación. Esta vista no sustituye el aviso legal final.'}</p><div class="legal-text">${esc(config.privacidad || 'En la vista de prueba, los datos capturados se guardan solo en el navegador utilizado. No se envían a STACK. Para retirar los datos de prueba, borra los datos del sitio desde tu navegador.')}</div>${config.version_privacidad==='mock-local-v1'?'<p><strong>(ESTO ES UN MOCK)</strong></p>':''}<h2>Condiciones de la oferta</h2><p>La cotización es preliminar, válida durante 24 horas y sujeta a revisión física y funcional. Si la condición difiere de la declarada, se podrá reclasificar y recalcular antes de cerrar la compra. La entrega en plaza implica el ajuste mostrado al agendar. El contrato de compraventa se vinculará a la operación correspondiente.</p>${config.version_privacidad==='mock-local-v1'?'<p><strong>(ESTO ES UN MOCK)</strong></p>':''}<h2>Medición de uso</h2><p>Registramos acciones del recorrido para analizar búsquedas, productos, cotizaciones y citas. Puedes elegir si compartir medición adicional con Google Analytics.</p><div class="offer-actions"><button class="secondary" data-analytics="si">Permitir Google Analytics</button><button class="secondary" data-analytics="no">No compartir con Google</button></div><p id="analytics-choice" role="status">Preferencia: ${localStorage.getItem('stack_analytics_consent')==='si'?'permitida':'no permitida'}</p></article>`;}
  function route(){if(!window.StackMVPInitialized)return;if(location.hash.startsWith('#cotizar/')){quoteFlow.route();return;}if(location.hash.startsWith('#admin')){showOnly('admin-page');StackAdmin.render();return;}if(location.hash==='#privacidad'){legal();return;}if(location.pathname.startsWith('/equipos/')||location.hash.startsWith('#equipo/')){detail(productRoute());return;}showOnly('page');document.title='STACK | Compra y vende tecnología';query<HTMLMetaElement>('meta[name=description]').content='Cotiza tu equipo, agenda una visita y encuentra tecnología en STACK.';if(location.hash==='#equipos')byId('equipos')?.scrollIntoView();}
  document.addEventListener('click',e=>{const anchor=controlTarget(e).closest<HTMLAnchorElement>('a');if(anchor&&location.pathname.startsWith('/equipos/')&&['#','#equipos','#proceso','#trade-in','#page'].includes(anchor.getAttribute('href') || '')){e.preventDefault();history.pushState(null,'','/'+anchor.getAttribute('href'));route();return;}const link=controlTarget(e).closest<HTMLElement>('[data-item-link]');if(link){e.preventDefault();StackAnalytics.track('clic_ficha',{producto_id:link.dataset.itemLink});navigate(link.getAttribute('href') || '/#equipos');}if(controlTarget(e).closest<HTMLElement>('[data-home]')){e.preventDefault();if(location.protocol==='file:'||demo)location.hash='equipos';else history.pushState(null,'','/#equipos');route();}const w=controlTarget(e).closest<HTMLElement>('[data-whatsapp]');if(w)StackAnalytics.track('clic_whatsapp',{producto_id:w.dataset.whatsapp});const b=controlTarget(e).closest<HTMLElement>('[data-book-product]');if(b)quoteFlow.start({product:items.find(p=>p.id===b.dataset.bookProduct)});const thumb=controlTarget(e).closest<HTMLElement>('[data-gallery]');if(thumb){setResponsiveImage(byId<HTMLImageElement>('gallery-main'),thumb.dataset.gallery || '');all('[data-gallery]').forEach(t=>t.setAttribute('aria-pressed',String(t===thumb)));}const a=controlTarget(e).closest<HTMLElement>('[data-analytics]');if(a){StackAnalytics.consent(a.dataset.analytics || 'no');byId('analytics-choice').textContent=a.dataset.analytics==='si'?'Medición con Google permitida.':'Medición con Google desactivada.';}}, {signal});
  document.addEventListener('change',e=>{if(controlTarget(e).id==='stock-filter'){stockFilter=controlTarget(e).value;updateProducts();}}, {signal});
  document.addEventListener('click',e=>{if(controlTarget(e).closest<HTMLElement>('#clear-filters, #show-all')){stockFilter='Todos';const select=byId<HTMLSelectElement>('stock-filter');if(select)select.value=stockFilter;updateProducts();}}, {signal});
  document.addEventListener('submit',e=>{if(controlTarget(e).matches('.catalog-search, .modal-search'))StackAnalytics.track('busqueda_realizada',{resultados:matchingProducts().length,termino_busqueda:controlTarget(e).querySelector<HTMLInputElement>('input')!.value});}, {signal});
  window.addEventListener('popstate',route, {signal});window.addEventListener('hashchange',route, {signal});
  window.addEventListener('storage',e=>{if(e.key==='stack_mvp_v2')location.reload();}, {signal});
  ready=StackService.init(products).then(refresh).then(()=>{if(signal.aborted)return;window.StackMVPInitialized=true;StackAnalytics.configure();route();}).catch(e=>{if(signal.aborted)return;byId('page').innerHTML=`<div class="quote-wrap"><h1>No pudimos cargar el catálogo.</h1><p>${esc(errorMessage(e))}</p><button class="primary" onclick="location.reload()">Reintentar</button></div>`;});
  return {ready,refresh,route,whatsappButton,items:()=>items};
})();


  await StackMVP.ready;
}
