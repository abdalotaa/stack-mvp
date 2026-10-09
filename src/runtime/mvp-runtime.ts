import type { DataRecord, DataTable, LocalDatabase, DisplayProduct, QuoteOptions, RenderOptions } from '../types/runtime';
import { errorMessage, equipmentData } from '../types/runtime';
import { byId, query, all, controlTarget } from './dom';
import StackCore from '../lib/core.ts';
import type { Reference, CSVData } from '../lib/core';
import * as lucide from 'lucide';

export async function initializeMVP({ demo = false }: { demo?: boolean } = {}) {
  window.lucide = { createIcons: () => lucide.createIcons({ icons: lucide.icons }) };

// ---- Movimiento ----
const motionUI = (() => {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const easeOut = 'cubic-bezier(0.23, 1, 0.32, 1)';
  const animations = new WeakMap<Element, Animation>();
  let proposalTransition: ViewTransition | undefined;

  document.addEventListener('pointerdown', () => {
    document.body.dataset.input = 'pointer';
  }, { passive: true });
  document.addEventListener('keydown', () => {
    document.body.dataset.input = 'keyboard';
  }, true);

  function enabled() {
    return !reducedMotion.matches && document.body.dataset.input !== 'keyboard';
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

  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      (entry.target as HTMLElement).dataset.reveal = 'visible';
      observer.unobserve(entry.target);
    });
  }, { threshold: 0.08, rootMargin: '0px 0px -24px 0px' });

  function page({ entrance = false } = {}) {
    observer.disconnect();
    if (!enabled()) return;
    if (entrance) {
      all('.hero-copy > *').forEach((element, index) => {
        enter(element, { delay: index * 35, distance: 10, duration: 300 });
      });
    }
    all('.section-heading, .product, .process-grid article, .sell-copy, .faq > *').forEach(element => {
      // Reveal once, and only below the viewport; visible content stays ready.
      if (element.getBoundingClientRect().top < innerHeight) return;
      element.dataset.reveal = 'pending';
      observer.observe(element);
    });
  }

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
  }, true);

  reducedMotion.addEventListener('change', () => {
    proposalTransition?.skipTransition();
    if (!reducedMotion.matches) return;
    observer.disconnect();
    all('[data-reveal]').forEach(element => delete element.dataset.reveal);
    document.getAnimations().forEach(animation => animation.finish());
  });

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
    const response = await fetch(`/api/${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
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
  async function inventory() { return mode==='local' ? structuredClone(db.inventario) : request<DataRecord[]>('inventario',undefined,'GET'); }
  async function quote(equipo: DataRecord, contact: {nombre:string;whatsapp:string}, consentimiento: boolean) {
    if (mode!=='local') { const result=await request('cotizaciones', {equipo,contact,consentimiento}); capabilities.set(result.id,result.access); return result; }
    if (!consentimiento || !contact.nombre.trim() || !/^\+?[\d\s()-]{10,22}$/.test(contact.whatsapp) || contact.whatsapp.replace(/\D/g,'').length < 10 || contact.whatsapp.replace(/\D/g,'').length > 15) throw new Error('Revisa tu nombre, WhatsApp y consentimiento.');
    const result = C.oferta(equipmentData(equipo), db.precios_referencia as Reference[], db.config);
    const now = new Date();
    const row = { id:uuid(), cliente_nombre:contact.nombre.trim(), cliente_whatsapp:contact.whatsapp, equipo_marca:equipo.marca, equipo_familia:equipo.familia, equipo_modelo:equipo.modelo, clasificacion_declarada:equipo.clasificacion, especificaciones_declaradas:equipo, accesorios_declarados:equipo.accesorios, monto_oferta_preliminar:result.monto ?? null, fecha_creacion:now.toISOString(), vigencia_hasta:new Date(+now+86400000).toISOString(), estado_cotizacion:result.error?'Sin oferta':'Pendiente', consentimiento_fecha:now.toISOString(), consentimiento_version:db.config.version_privacidad };
    db.cotizaciones_leads.push(row); persist(); return {...row, ...result};
  }
  async function feedback(id: string, body: DataRecord) {
    if(mode!=='local') return request(`cotizaciones/${id}/respuesta`,{...body,access:capabilities.get(id)});
    const row = db.cotizaciones_leads.find(r=>r.id===id); if(!row) throw new Error('No encontramos la cotización.'); Object.assign(row,body); persist(); return row;
  }
  async function availability(fecha: string, lugar: string) {
    if(mode!=='local') return request<string[]>(`disponibilidad?fecha=${encodeURIComponent(fecha)}&lugar=${encodeURIComponent(lugar)}`,undefined,'GET');
    const day = new Date(`${fecha}T12:00:00-06:00`).getUTCDay();
    if (!db.config.dias_abiertos.includes(day)) return [];
    return db.config.horarios.filter(h => new Date(`${fecha}T${h}:00-06:00`) > new Date() && !db.citas.some(c => c.fecha_hora === `${fecha}T${h}:00-06:00` && !['Cancelada','No asistió'].includes(c.estado_cita)));
  }
  async function book(body: DataRecord) {
    if(body.tipo==='Compra')body={...body,cotizacion_id:null,preferencia_recepcion_valor:null};
    if(mode!=='local') return request('citas',{...body,access:capabilities.get(body.cotizacion_id)});
    const q = db.cotizaciones_leads.find(r=>r.id===body.cotizacion_id);
    if(body.tipo!=='Compra' && (!q || !q.monto_oferta_preliminar || Date.parse(q.vigencia_hasta) < Date.now())) throw new Error('La oferta venció o no está disponible. Vuelve a cotizar.');
    const [date,time] = body.fecha_hora.split('T');
    if(!(await availability(date,body.lugar)).includes(time.slice(0,5))) throw new Error('Este horario ya no está disponible. Elige otro.');
    const item = db.inventario.find(r=>r.id===body.inventario_id);
    if(body.inventario_id && (!item || item.estado!=='Stock')) throw new Error('Este equipo ya no está disponible.');
    if(item) item.estado='Apartado';
    const row = { ...body, id:uuid(), estado_cita:'Agendada', created_at:new Date().toISOString(), ajuste_plaza:body.lugar==='Tienda STACK'?0:db.config.ajuste_plaza };
    if(q) q.estado_cotizacion='Aceptada'; db.citas.push(row); persist(); return row;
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
    if(table==='config') { db.config={...db.config,...row}; persist(); return db.config; }
    if(!['inventario','precios_referencia','citas','cotizaciones_leads'].includes(table)) throw new Error('Tabla no permitida.');
    const old=db[table as DataTable].find(r=>r.id===row.id);
    if(table==='inventario' && old && row.estado==='Vendido') { if(!(Number(row.precio_final_venta)>0) || !row.comprador || !row.forma_pago_venta || !row.fecha_venta || !row.fecha_compra || !Number.isFinite(Number(row.costo))) throw new Error('Completa los datos de compra y venta para calcular las métricas.'); Object.assign(row,C.metricas({precio_final_venta:row.precio_final_venta,costo:row.costo,fecha_venta:row.fecha_venta,fecha_compra:row.fecha_compra})); }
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
  return {init,config,inventory,quote,feedback,availability,book,event,admin,save,importPrices,importStock,upload,login,logout,mode:()=>mode};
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
  query<HTMLImageElement>('.hero-image').src = 'assets/iphone-hero.png';
  query('.hero-copy h1').innerHTML = 'Tecnología premium.<br>Una nueva historia.';
  query('.hero-description').innerHTML = 'Compra iPhone, iPad y Mac de segunda mano. <br>Compara sus detalles y encuentra tu próximo equipo.';
  query('.hero-actions .primary').innerHTML = `Explorar equipos ${icon('arrow-right')}`;
  query('.hero-actions .secondary').textContent = 'Cotizar mi equipo';
  query('.hero-note').innerHTML = '<span><strong>Trade In:</strong> tomamos tu Mac o iPhone a cuenta.</span>';
  query('.section-heading h2').textContent = 'Encuentra tu próximo favorito.';
  equipment.querySelector<HTMLElement>('.section-heading p:not(.eyebrow)')!.textContent = 'Compara modelos, capacidad, condición y precio. Todos los datos de esta selección son ilustrativos.';
  equipment.querySelector<HTMLElement>('.section-heading')!.insertAdjacentHTML('afterend', `<form class="catalog-search equipment-search"><label>${icon('search')}<input type="search" placeholder="Busca iPhone, iPad, Mac o una marca..." aria-label="Buscar en el catálogo"></label><button class="primary" type="submit">Buscar ${icon('arrow-right')}</button></form>`);
  equipment.querySelector<HTMLElement>('.product-grid')!.insertAdjacentHTML('beforebegin', `<div class="catalog-status"><span id="result-count" role="status" aria-live="polite"></span><button type="button" id="clear-filters">${icon('rotate-ccw')} Limpiar filtros</button><span>Precios de ejemplo · MXN</span></div>`);
  query('.trust-strip').insertAdjacentHTML('afterend', `<section class="family-strip" aria-label="Comprar por familia">${[['iPhone',photos.iphone15,'Siempre contigo'],['iPad',photos.ipadBlue,'Ideas sin límites'],['Mac',photos.work,'Potencia para crear'],['Windows',photos.laptop,'Trabajo a tu ritmo']].map(([name,image,description])=>`<a href="#equipos" data-filter="${name}"><img src="${image}" alt="${name}, imagen de referencia"><span><strong>${name}</strong><small>${description}</small></span>${icon('arrow-right')}</a>`).join('')}</section>`);
  query('.process').insertAdjacentHTML('beforebegin', `<section class="condition-guide section-wrap" id="condicion"><div class="section-heading"><div><p class="eyebrow">LO QUE VES, LO QUE RECIBES</p><h2>Segunda vida.<br>Primera claridad.</h2><p>La condición de un equipo debe ser tan fácil de entender como su precio.</p></div><span class="guide-note">Guía de condición propuesta<br>para el catálogo de STACK.</span></div><div class="grade-grid">${[['sparkles','Excelente','Una apariencia casi impecable. Puede presentar marcas mínimas de uso.','Para quienes cuidan cada detalle.'],['badge-check','Muy buena','Marcas ligeras en la carcasa. Un equipo con uso visible, sin daños estéticos importantes.','El equilibrio entre condición y precio.'],['scan-eye','Buena','Rayones o desgaste visible, descritos en la ficha. Las fotos deben mostrar cada detalle.','Más valor para lo que necesitas.']].map(([symbol,title,description,note])=>`<article>${icon(symbol)}<h3>${title}</h3><p>${description}</p><small>${note}</small></article>`).join('')}</div><p class="condition-footnote">La condición estética y el estado de batería se indican por separado. Las fichas de este mock muestran datos de ejemplo.</p></section><section class="inspection-section section-wrap"><div class="inspection-editorial"><img src="${photos.ipadPro}" alt="iPad Pro, fotografía editorial de producto" loading="lazy"><span>Detalles que hacen la diferencia.</span></div><div class="inspection-copy"><p class="eyebrow">ANTES DE ELEGIR</p><h2>Todo lo importante,<br>a la vista.</h2><p>Este es el protocolo de revisión propuesto para cada equipo en STACK.</p><ul>${[['scan-line','Pantalla y respuesta táctil'],['battery-charging','Batería y carga'],['camera','Cámaras, audio y micrófono'],['wifi','Conectividad y puertos'],['fingerprint','Biometría y estado de bloqueo'],['package-check','Condición y accesorios incluidos']].map(([symbol,title])=>`<li>${icon(symbol)}${title}</li>`).join('')}</ul><a href="#equipos">Conocer los equipos ${icon('arrow-right')}</a></div></section>`);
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
  openModal(`<img class="detail-photo" src="${item.image}" alt="${item.name}"><p class="eyebrow">SELECCIÓN STACK · EQUIPO DE MUESTRA</p><h2>${item.name}</h2><p>${item.tag}</p><strong class="detail-price">${item.price} MXN</strong><dl class="detail-spec">${rows.map(([label,value])=>`<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl><p class="dialog-note">Fotografía de referencia, precio y estado ilustrativos. Accesorios como Pencil o teclados no están incluidos salvo indicación expresa. Disponibilidad y cobertura pendientes de confirmación.</p><button class="primary" data-trade-in>Dar mi Mac o iPhone a cuenta ${icon('arrow-right')}</button><a class="detail-process" href="#proceso" data-close>Conocer el proceso de compra ${icon('arrow-up-right')}</a>`);
};

document.addEventListener('click', event => {
  if (!controlTarget(event).closest<HTMLElement>('#clear-filters')) return;
  filter = 'Todos'; brandFilter = 'Todas';
  byId<HTMLSelectElement>('brand-filter').value = 'Todas';
  const input = query<HTMLInputElement>('.equipment-search input');
  if (input) input.value = '';
  updateProducts('');
});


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
  transparencia:{eyebrow:'CONOCE LO QUE COMPRAS',title:'Equipos reales.<br>Información clara.',description:'Una segunda vida empieza con confianza. Conoce el estado, las características y los detalles de tu próximo equipo.',cta:'Conocer los equipos',section:'Elige con toda la información.',subtitle:'La tecnología se disfruta más cuando sabes lo que recibes.',sell:'El siguiente capítulo<br>de tu equipo empieza aquí.',sellText:'Cuéntanos sobre tu equipo. Revisamos sus características para preparar una propuesta.'},
};
let current = new URLSearchParams(location.search).get('propuesta') || 'premium';
if (!themes[current]) current = 'premium';
let filter = 'Todos';
let brandFilter = 'Todas';
let searchQuery = '';
const icon = (name: string )=> `<i data-lucide="${name}" aria-hidden="true"></i>`;
function renderIcons(){window.lucide?.createIcons();}
let matchingProducts = function(){return products.filter(p=>(filter==='Todos'||p.category===filter)&&(brandFilter==='Todas'||p.brand===brandFilter)&&[p.name,p.brand,p.spec,p.category].join(' ').toLowerCase().includes(searchQuery));};
let cards = function(){return matchingProducts().map(p=>`<article class="product"><button class="product-image" data-product="${products.indexOf(p)}" aria-label="Ver ${p.name}"><img src="${p.image}" alt="${p.name}, fotografía ilustrativa" loading="lazy"><span class="product-badge">${p.condition}</span><span class="image-arrow">${icon('arrow-up-right')}</span></button><p class="product-tag">${p.brand} · ${p.tag}</p><div class="product-title"><h3>${p.name}</h3>${icon('arrow-up-right')}</div><p class="spec">${p.spec}</p><p class="product-condition">${icon(p.category==='iPhone'?'battery-medium':'badge-check')}${p.category==='iPhone'?`Batería ${p.battery}`:'Revisión de ejemplo'}<span>Segunda vida</span></p><div class="product-bottom"><strong>${p.price}<small> MXN</small></strong><button data-product="${products.indexOf(p)}">Ver equipo ${icon('arrow-right')}</button></div></article>`).join('');};
let render = function({ entrance = false } = {}){
  const t=themes[current];document.body.dataset.theme=current;
  const tabs = [...all('.proposal-tabs [data-theme]')];
  tabs.forEach(b=>{b.setAttribute('aria-selected',String(b.dataset.theme===current));b.tabIndex=b.dataset.theme===current?0:-1;});
  query('.proposal-tabs').style.setProperty('--selected-tab', String(tabs.findIndex(b=>b.dataset.theme===current)));
  byId('page').innerHTML=`
    ${current==='catalogo'?`<form class="catalog-search"><label>${icon('search')}<input type="search" placeholder="¿Qué equipo estás buscando?" aria-label="Buscar equipo"></label><button class="primary" type="submit">Buscar ${icon('arrow-right')}</button></form>`:''}
    <section class="hero"><img class="hero-image" src="${current==='circular'?photos.work:current==='transparencia'?photos.desk:photos.hero}" alt="Laptop premium sobre un escritorio"><div class="hero-overlay"></div><div class="hero-copy"><p class="eyebrow">${t.eyebrow}</p><h1>${t.title}</h1><p class="hero-description">${t.description}</p><div class="hero-actions"><a class="primary" href="#equipos">${t.cta} ${icon('arrow-right')}</a><button class="secondary" data-sell>Cotizar mi equipo ${icon('arrow-up-right')}</button></div><div class="hero-note">${icon('sparkles')} Tecnología con más futuro.</div></div>${current==='transparencia'?`<aside class="inspection"><div class="inspection-title">Conoce cada detalle ${icon('scan-line')}</div><img src="${photos.laptop}" alt="Equipo de ejemplo"><dl><div><dt>Condición</dt><dd>Muy buena</dd></div><div><dt>Memoria</dt><dd>16 GB RAM</dd></div><div><dt>Almacenamiento</dt><dd>512 GB SSD</dd></div><div><dt>Incluye</dt><dd>Cargador</dd></div></dl><span>Ficha ilustrativa</span></aside>`:''}${current==='circular'?`<div class="circular-stamp">BUENA TECNOLOGÍA<br>${icon('refresh-cw')}<br>OTRA OPORTUNIDAD</div>`:''}</section>
    <section class="trust-strip"><div>${icon('badge-check')}<span>Equipos seleccionados<small>Para seguir haciendo más</small></span></div><div>${icon('clipboard-check')}<span>Detalles a la vista<small>Elige con información clara</small></span></div><div>${icon('refresh-cw')}<span>Compra y vende<small>La tecnología sigue en movimiento</small></span></div></section>
    ${current==='catalogo'?`<section class="categories"><a href="#equipos" data-filter="Todos">${icon('laptop')}<span>Laptops<small>Trabajo, estudio y más</small></span>${icon('arrow-right')}</a><a href="#equipos" data-filter="Mac">${icon('command')}<span>Mac<small>Tu lado creativo</small></span>${icon('arrow-right')}</a><a href="#equipos" data-filter="Windows">${icon('monitor')}<span>Windows<small>Productividad a tu ritmo</small></span>${icon('arrow-right')}</a><button data-sell>${icon('refresh-cw')}<span>Vende tu equipo<small>Una nueva oportunidad</small></span>${icon('arrow-right')}</button></section>`:''}
    <section class="equipment section-wrap" id="equipos"><div class="section-heading"><div><p class="eyebrow">SELECCIÓN STACK</p><h2>${t.section}</h2><p>${t.subtitle}</p></div><a href="#equipos" id="show-all">Ver todos ${icon('arrow-right')}</a></div><div class="filters" aria-label="Filtrar equipos">${['Todos','Mac','Windows'].map(f=>`<button data-filter="${f}" aria-pressed="${f===filter}">${f==='Todos'?'Todos los equipos':f}</button>`).join('')}<span>Selección ilustrativa</span></div><div class="product-grid">${cards()}</div><p class="empty" hidden>No encontramos equipos con ese nombre.</p></section>
    <section class="process section-wrap" id="proceso"><div class="section-heading"><div><p class="eyebrow">${current==='transparencia'?'CADA DETALLE CUENTA':'ASÍ DE SIMPLE'}</p><h2>${current==='transparencia'?'La confianza está en los detalles.':'Tu próximo equipo, sin complicarte.'}</h2></div><span class="process-intro">Una mejor forma de darle<br>continuidad a la tecnología.</span></div><div class="process-grid">${(current==='transparencia'?[['keyboard','Funcionamiento','Teclado, pantalla y conexiones. Conoce los componentes de cada equipo.'],['scan-eye','Condición visible','Una descripción clara del estado estético y los detalles del equipo.'],['file-check-2','Información completa','Características y accesorios en una ficha fácil de comparar.']]:[['search','Encuentra el tuyo','Explora equipos y elige el que mejor se adapte a lo que haces.'],['list-checks','Conoce los detalles','Consulta las características y la condición antes de decidir.'],['laptop','Empieza lo que sigue','Un equipo con otra historia, listo para ser parte de la tuya.']]).map((s,i)=>`<article><span class="step-number">0${i+1}</span>${icon(s[0])}<h3>${s[1]}</h3><p>${s[2]}</p></article>`).join('')}</div></section>
    <section class="sell-band"><img src="${photos.laptop}" alt="Laptop con una nueva oportunidad" loading="lazy"><div class="sell-copy"><p class="eyebrow">VENDE TU EQUIPO</p><h2>${t.sell}</h2><p>${t.sellText}</p><button class="primary" data-sell>Cotizar mi equipo ${icon('arrow-up-right')}</button></div></section>
    <section class="faq section-wrap"><h2>Todo claro, desde el principio.</h2><div>${[['¿Qué significa un equipo de segunda vida?','Es un equipo que tuvo un dueño anterior y puede seguir siendo útil. Su condición y características se presentan en su ficha.'],['¿Puedo vender mi equipo a STACK?','Esta propuesta contempla un flujo de cotización. Puedes probarlo con el botón “Cotizar mi equipo”; en este mock no se envían datos.'],['¿Los equipos y precios están disponibles?','El inventario, los precios y las condiciones de esta propuesta son ilustrativos. La disponibilidad y las políticas finales se definirán con STACK.']].map(q=>`<details><summary>${q[0]}${icon('plus')}</summary><p>${q[1]}</p></details>`).join('')}</div></section>`;
  renderIcons();
  query('.sell-band').insertAdjacentHTML('beforebegin', `<section class="trade-in-band section-wrap" id="trade-in"><div class="trade-in-copy"><p class="eyebrow">STACK TRADE IN</p><h2>Tu Mac o iPhone.<br>A cuenta de lo que sigue.</h2><p>Tomamos tu Mac o iPhone a cuenta para que estrenes tu próximo equipo. Cotiza el tuyo, conoce su valor y paga la diferencia.</p><button class="primary" data-trade-in>Cotizar mi Trade In ${icon('arrow-right')}</button><small>El valor a cuenta se confirma después de revisar tu equipo.</small></div><div class="trade-in-media"><img src="${photos.work}" alt="MacBook Air, imagen de producto"><span>${icon('arrow-right-left')}</span><img src="${photos.iphone}" alt="iPhone Pro, imagen de producto"></div><ol class="trade-in-steps"><li><span>1</span>Cotiza tu Mac o iPhone</li><li><span>2</span>Elige tu próximo equipo</li><li><span>3</span>Entrega el tuyo y paga la diferencia</li></ol></section>`);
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
  motionUI.page({ entrance });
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
 if(controlTarget(e).closest<HTMLElement>('[data-trade-in]')){if(modal.open)modal.close();quoteFlow.start({tradeIn:true});}
 const f=controlTarget(e).closest<HTMLElement>('[data-filter]');if(f){filter=f.dataset.filter || 'Todos';updateProducts();}
 const p=controlTarget(e).closest<HTMLElement>('[data-product]');if(p){productDetails(products[Number(p.dataset.product)]);}
 if(controlTarget(e).closest<HTMLElement>('.close, [data-close]'))modal.close();
 if(controlTarget(e).closest<HTMLElement>('#show-all')){filter='Todos';brandFilter='Todas';byId<HTMLSelectElement>('brand-filter').value='Todas';updateProducts('');}
});
document.addEventListener('change',e=>{if(controlTarget(e).id==='brand-filter'){brandFilter=controlTarget(e).value;updateProducts();}});
document.addEventListener('submit',e=>{if(!controlTarget(e).matches('.catalog-search, .modal-search'))return;e.preventDefault();const q=controlTarget(e).querySelector<HTMLInputElement>('input')!.value.toLowerCase().trim();filter='Todos';updateProducts(q);if(modal.open)modal.close();if(location.hash.startsWith('#cotizar/'))location.hash='equipos';else byId('equipos').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});});
byId('search-toggle').onclick=()=>openModal(`<h2>Encuentra tu equipo.</h2><form class="modal-search"><label>Marca, modelo o característica<input autofocus type="search" placeholder="Mac, Core i5, 16 GB..." required></label><button class="primary">Buscar ${icon('search')}</button></form>`);
byId('menu-toggle').onclick=()=>{const header=query('.site-header');header.classList.toggle('menu-open');byId('menu-toggle').setAttribute('aria-expanded',String(header.classList.contains('menu-open')));};
query('nav').addEventListener('click',()=>{query('.site-header').classList.remove('menu-open');byId('menu-toggle').setAttribute('aria-expanded',String('false'));});
modal.addEventListener('click',e=>{if(e.target===modal){const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)modal.close();}});
query('.proposal-tabs').addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();const buttons=[...all('.proposal-tabs [data-theme]')];const index=buttons.findIndex(b=>b.dataset.theme===current);const next=buttons[(index+(e.key==='ArrowRight'?1:3))%4];next.click();next.focus();});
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
    return `<h1 id="quote-heading" tabindex="-1">${purchase?'Ven a conocer tu equipo.':'Elige cuándo nos vemos.'}</h1><p class="quote-intro">${esc(purchase?.modelo || draft.modelo)} · Cita de aproximadamente ${config.duracion_cita} minutos.</p><form id="quote-step"><div class="quote-fields"><label class="quote-field">Punto de entrega<select name="lugar" required>${config.lugares.map(v=>`<option ${lugar===v?'selected':''}>${esc(v)}</option>`).join('')}</select></label><label class="quote-field">Día<input type="date" name="fecha" value="${esc(fecha)}" min="${localDate()}" required></label><label class="quote-field">Horario disponible<select name="horario" required ${loading?'disabled':''}><option value="">${loading?'Consultando horarios…':slots.length?'Selecciona un horario':'No hay horarios disponibles'}</option>${slots.map(v=>`<option ${draft.horario===v?'selected':''}>${v}</option>`).join('')}</select></label>${purchase?'':select('preferencia','¿Cómo quieres recibir el valor?',['Efectivo','Transferencia','Trade-In'])}</div>${lugar==='Tienda STACK'?`<p class="fine-print">${esc(config.direccion || 'Dirección de tienda pendiente de confirmar.')}</p>`:`<p class="location-adjustment">${purchase?'Confirma el punto de encuentro con STACK.':`Si la compra se concreta aquí, recibirás ${C.money(adjustment)} menos. Oferta ajustada: ${C.money(total)}.`}</p>`}${purchase?`<div class="quote-fields">${input('nombre','Tu nombre','text','required maxlength="100"')}${input('whatsapp','WhatsApp','tel','required pattern="[+0-9&#32;\\(\\)\\-]{10,22}" maxlength="22"')}</div><label class="quote-check"><input type="checkbox" name="consentimiento" required ${draft.consentimiento?'checked':''}><span>Acepto el <a href="#privacidad" target="_blank">aviso de privacidad</a> y las condiciones de cita.${config.version_privacidad==='mock-local-v1'?' <strong>(ESTO ES UN MOCK)</strong>':''}</span></label>`:''}${draft.preferencia==='Trade-In'?`<section class="trade-picker"><h2>Elige tu próximo equipo</h2><p>Bonificación a cuenta: ${config.bonificacion_trade_in}%. También puedes elegir uno de menor valor.</p><label class="quote-field">Equipo disponible<select name="inventario_id" required><option value="">Selecciona un equipo</option>${inventory.filter(p=>p.estado==='Stock').map(p=>`<option value="${p.id}" ${draft.inventario_id===p.id?'selected':''}>${esc(p.modelo)} · ${esc(p.sku)} · ${C.money(p.precio_publicacion)}</option>`).join('')}</select></label>${item?`<div class="trade-balance"><span>Valor a cuenta ${C.money(total*(1+Number(config.bonificacion_trade_in)/100))}</span><strong>${balance>=0?'Diferencia a pagar':'Saldo estimado a tu favor'}: ${C.money(Math.abs(balance))}</strong></div>`:''}</section>`:''}<p class="fine-print">${purchase?'La disponibilidad se valida al reservar.':'El monto final se confirma en la revisión.'} ${StackService.mode()==='local'?'Horarios y reservas de prueba.':''}</p>${actions('Confirmar cita',!purchase)}</form>`;
  }
  function confirmation(){if(!completed)return ''; return `<div class="quote-complete"><div class="success-icon">${icon('check')}</div><h1 id="quote-heading" tabindex="-1">${StackService.mode()==='local'?'Cita de prueba guardada.':'Tu cita está agendada.'}</h1><p>${esc(draft.nombre)}, este es el resumen de tu visita.</p><div class="quote-complete-summary"><strong>${esc(purchase?.modelo || draft.modelo)}</strong><span>${new Date(completed.fecha_hora).toLocaleString('es-MX',{timeZone:'America/Mexico_City'})}</span><span>${esc(completed.lugar)} · ${StackService.config().duracion_cita} minutos</span><span>${esc(completed.tipo==='Compra'?'Compra de inventario':completed.preferencia_recepcion_valor)}</span><span>Folio: ${esc(completed.id.slice(0,8))}</span></div><p>${StackService.mode()==='local'?'Esta reserva permanece solo en este navegador; no se envió a STACK ni a Google Calendar.':'Conserva este folio para tu visita.'}</p><a class="primary" href="#equipos">Explorar equipos</a><button class="quote-edit" data-restart>Cotizar otro equipo</button></div>`;}
  function render(){root.innerHTML=`<div class="quote-wrap"><a href="#equipos" class="quote-exit">${icon('arrow-left')} Volver a STACK</a><div class="quote-topline"><p class="eyebrow">${purchase?'COMPRAR TECNOLOGÍA':tradeIn?'STACK TRADE-IN':'VENDER MI EQUIPO'}</p><span>${completed?'Confirmación':`Paso ${step} de 4`}</span></div>${!purchase?`<ol class="quote-progress">${['Tu equipo','Contacto','Oferta','Cita'].map((v,i)=>`<li class="${i+1<=step?'reached':''}" ${i+1===step?'aria-current="step"':''}><span>${i+1} · ${v}</span></li>`).join('')}</ol>`:''}<div class="quote-content">${completed?confirmation():step===1?equipment():step===2?contact():step===3?offer():agenda()}<p class="form-error" role="alert">${esc(error)}</p></div>${StackService.mode()==='local'?'<p class="mvp-notice">Vista de prueba · Datos guardados solo en este navegador. Ofertas y citas sin validez comercial.</p>':''}</div>`;renderIcons();root.querySelector<HTMLElement>('#quote-heading')!?.focus({preventScroll:true})!;motionUI.enter(root.querySelector<HTMLElement>('.quote-content')!,{distance:8,duration:200});}
  function localDate(){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const v=Object.fromEntries(parts.map(p=>[p.type,p.value]));return `${v.year}-${v.month}-${v.day}`;}
  function go(next: number){step=next;error='';if(location.hash===`#cotizar/${step}`)render();else location.hash=`cotizar/${step}`;}
  async function refreshSlots(){loading=true;error='';render();try{slots=await StackService.availability(fecha,lugar);}catch(e){slots=[];error=errorMessage(e);}loading=false;render();}
  function capture(form: HTMLFormElement){new FormData(form).forEach((value,key)=>draft[key]=value);if(form.elements.namedItem('consentimiento'))draft.consentimiento=(form.elements.namedItem('consentimiento') as HTMLInputElement).checked;}
  root.addEventListener('input',event=>{if(controlTarget(event).name)draft[controlTarget(event).name]=controlTarget(event).type==='checkbox'?controlTarget(event).checked:controlTarget(event).value;});
  root.addEventListener('change',event=>{const form=controlTarget(event).closest<HTMLFormElement>('form');if(!form)return;capture(form);if(controlTarget(event).name==='familia'){['marca','modelo','capacidad','ram','bateria','ciclos','accesorios'].forEach(k=>delete draft[k]);quote=null;render();}if(['fecha','lugar'].includes(controlTarget(event).name)){fecha=draft.fecha||fecha;lugar=draft.lugar||lugar;draft.horario='';refreshSlots();}if(controlTarget(event).name==='preferencia'){tradeIn=draft.preferencia==='Trade-In';StackAnalytics.track('forma_pago_preferida',{preferencia_pago:draft.preferencia});if(tradeIn)StackAnalytics.track('trade_in_seleccionado');else delete draft.inventario_id;render();}if(controlTarget(event).name==='inventario_id'){const item=inventory.find(r=>r.id===draft.inventario_id);StackAnalytics.track('producto_interes_trade_in',{producto_id:item?.id,sku:item?.sku});render();}});
  root.addEventListener('click',async event=>{if(controlTarget(event).closest<HTMLElement>('[data-back]'))go(Math.max(1,step-1));if(controlTarget(event).closest<HTMLElement>('[data-restart]'))start();if(controlTarget(event).closest<HTMLElement>('[data-reject]')&&quote){feedback=true;StackAnalytics.track('oferta_rechazada',{cotizacion_id:quote.id,monto_oferta:quote.monto_oferta_preliminar});try{await StackService.feedback(quote.id,{estado_cotizacion:'Rechazada'});}catch(e){error=errorMessage(e);}render();}if(controlTarget(event).closest<HTMLElement>('[data-accept]')&&quote){if(Date.parse(quote.vigencia_hasta)<Date.now()){render();return;}StackAnalytics.track('oferta_aceptada',{cotizacion_id:quote.id,monto_oferta:quote.monto_oferta_preliminar});StackAnalytics.track('cita_iniciada');draft.preferencia=tradeIn?'Trade-In':'Transferencia';if(tradeIn)StackAnalytics.track('trade_in_seleccionado');fecha=localDate();go(4);await refreshSlots();}});
  root.addEventListener('submit',async event=>{event.preventDefault();if(loading)return;const form=event.target as HTMLFormElement;if(!form.reportValidity())return;capture(form);error='';if(step===1){error=C.eligibilidad(equipmentData(draft),StackService.config());if(error){render();return;}go(2);return;}loading=true;render();try{if(step===2){quote=await StackService.quote(draft,{nombre:draft.nombre,whatsapp:draft.whatsapp},draft.consentimiento);StackAnalytics.track('cotizacion_terminada',{cotizacion_id:quote.id,familia:draft.familia,modelo:draft.modelo,capacidad:draft.capacidad,clasificacion:draft.clasificacion});if(quote.monto_oferta_preliminar)StackAnalytics.track('oferta_mostrada',{cotizacion_id:quote.id,monto_oferta:quote.monto_oferta_preliminar,familia:draft.familia,modelo:draft.modelo});step=3;history.replaceState(null,'','#cotizar/3');}else if(step===3&&feedback&&quote){await StackService.feedback(quote.id,{estado_cotizacion:'Rechazada',motivo_rechazo:draft.motivo_rechazo||null,monto_esperado:draft.monto_esperado?Number(draft.monto_esperado):null,tiene_oferta_externa:draft.tiene_oferta_externa==='Sí',fuente_oferta_externa:draft.tiene_oferta_externa==='Sí'?draft.fuente_oferta_externa||null:null});StackAnalytics.track('respuesta_rechazo_guardada',{monto_esperado:draft.monto_esperado?Number(draft.monto_esperado):undefined,motivo_categoria:draft.motivo_rechazo,tiene_oferta_externa:draft.tiene_oferta_externa==='Sí',fuente_oferta_externa:draft.fuente_oferta_externa});location.hash='equipos';}else if(step===4){completed=await StackService.book({cotizacion_id:purchase?null:quote!.id,inventario_id:purchase?.id||(draft.preferencia==='Trade-In'?draft.inventario_id:null),fecha_hora:`${fecha}T${draft.horario}:00-06:00`,lugar,preferencia_recepcion_valor:purchase?null:draft.preferencia,tipo:purchase?'Compra':'Venta a STACK',cliente_nombre:purchase?draft.nombre:null,cliente_whatsapp:purchase?draft.whatsapp:null,consentimiento:!!draft.consentimiento});StackAnalytics.track('cita_agendada',{cita_id:completed.id,cotizacion_id:completed.cotizacion_id,lugar,preferencia_pago:draft.preferencia,producto_id:completed.inventario_id});await StackMVP.refresh();}}catch(e){error=errorMessage(e);}finally{loading=false;render();}});
  function route(){const match=location.hash.match(/^#cotizar\/([1-4])$/);if(!match)return;const requested=Number(match[1]);if(requested>1&&!draft.modelo&&!purchase)step=1;else if(requested>2&&!quote&&!purchase)step=2;else step=requested;if(step!==requested)history.replaceState(null,'',`#cotizar/${step}`);root.hidden=false;['page','product-page','admin-page','legal-page'].forEach(id=>byId(id).hidden=true);render();window.scrollTo({top:0,behavior:'instant'});}
  async function start(options: QuoteOptions={}){await StackMVP.ready;draft={familia:Object.keys(StackService.config().familias)[0],clasificacion:'A',funcional:'Sí',bloqueo:'No',pantalla_rota:'No',piezas_cambiadas:'No'};tradeIn=!!options.tradeIn;purchase=options.product||null;quote=null;completed=null;feedback=false;error='';loading=false;inventory=await StackService.inventory();StackAnalytics.track(purchase?'cita_iniciada':'cotizacion_iniciada',{producto_id:purchase?.id});if(purchase){fecha=localDate();lugar=StackService.config().lugares[0];go(4);await refreshSlots();}else go(1);}
  window.addEventListener('hashchange',()=>{if(window.StackMVPInitialized)route();});
  return {start,route};
})();


// ---- Dashboard ----
const StackAdmin = (() => {
  const C=StackCore,e=C.escape,root=byId('admin-page');
  let data: LocalDatabase | null=null,error='',notice='',edit: string | null=null,parsed: CSVData | null=null,mapping: Record<string,string>={},busy=false,importMode='precios',lastTab='';
  const field=(name: string,label: string,value: unknown='',type='text',extra='')=>`<label class="quote-field">${label}<input name="${name}" type="${type}" value="${e(value)}" ${extra}></label>`;
  const select=(name: string,label: string,values: string[],current='')=>`<label class="quote-field">${label}<select name="${name}">${values.map(v=>`<option ${v===current?'selected':''}>${e(v)}</option>`).join('')}</select></label>`;
  const table=(headers: string[],rows: string[])=>rows.length?`<div class="admin-table-wrap"><table class="admin-table"><thead><tr>${headers.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`:'<div class="admin-empty">Todavía no hay registros en esta sección.</div>';
  const row=(values: unknown[])=>`<tr>${values.map(v=>`<td>${v}</td>`).join('')}</tr>`;
  const tabs=[['inventario','Inventario'],['precios','Precios CeX'],['cotizaciones','Cotizaciones'],['citas','Citas'],['configuracion','Configuración'],['eventos','Eventos']];
  function badge(raw: unknown){const value=String(raw || 'Pendiente');const style=['A','Vendido','Aceptada','Asistió','Compra concretada','Completada'].includes(value)?'good':['B','Agendada'].includes(value)?'blue':['C','Apartado','Pendiente'].includes(value)?'warn':['Rechazada','No asistió','Compra no concretada','Cancelada'].includes(value)?'bad':'';return `<span class="dash-badge ${style}">${e(value||'Pendiente')}</span>`;}
  const dateKey=(value: string | number | Date | null | undefined)=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value instanceof Date ? value.getTime() : value || Date.now()));
  function kpis(){const snapshot=data;if(!snapshot)return '';if(!data)return ''; const now=Date.now(),stock=snapshot.inventario.filter(i=>i.estado==='Stock'),sold=snapshot.inventario.filter(i=>i.estado==='Vendido'),recent=sold.filter(i=>Date.parse(i.fecha_venta)>=now-7*86400000&&Date.parse(i.fecha_venta)<=now),pending=snapshot.cotizaciones_leads.filter(q=>q.estado_cotizacion==='Pendiente'),today=snapshot.citas.filter(c=>c.fecha_hora&&dateKey(c.fecha_hora)===dateKey(now)&&c.estado_cita!=='Cancelada'),margins=sold.filter(i=>i.margen_calculado!=null&&Number.isFinite(Number(i.margen_calculado)));const rows=[['Equipos en stock',stock.length,`${snapshot.inventario.filter(i=>i.estado==='Apartado').length} apartados`],['Ventas últimos 7 días',C.money(recent.reduce((s,i)=>s+Number(i.precio_final_venta||0),0)),`${recent.length} equipos vendidos`],['Cotizaciones pendientes',pending.length,`${pending.filter(q=>q.vigencia_hasta&&Date.parse(q.vigencia_hasta)<now).length} con oferta vencida`],['Citas de hoy',today.length,'Hora de Ciudad de México'],['Margen promedio',margins.length?(margins.reduce((s,i)=>s+Number(i.margen_calculado),0)/margins.length).toFixed(1)+'%':'—',margins.length?`${margins.length} ventas con margen registrado`:'Sin ventas con margen registrado']];return `<dl class="dashboard-kpis" aria-label="Resumen operativo">${rows.map(([label,value,note])=>`<div class="dashboard-kpi"><dt>${label}</dt><dd>${value}</dd><p>${note}</p></div>`).join('')}</dl>`;}
  function inventory(){const snapshot=data;if(!snapshot)return '';if(!data)return '';
    if(parsed&&importMode==='stock')return stockImport();
    if(edit)return itemForm(edit==='new'?{}:snapshot.inventario.find(i=>i.id===edit)||{});
    return `<div class="admin-tools"><button class="primary" data-new>Dar de alta equipo</button><label class="upload-button">Importar stock CSV<input id="stock-csv" type="file" accept=".csv,text/csv"></label><input id="admin-search" type="search" placeholder="Buscar por SKU, marca o modelo" aria-label="Buscar inventario"></div>${table(['Equipo','Condición','Estado','Publicación','Resultado',''],snapshot.inventario.map(i=>row([`${e(i.sku)}<small>${e(i.marca)} ${e(i.modelo)}</small>`,e(i.clasificacion),e(i.estado),C.money(i.precio_publicacion),i.estado==='Vendido'?`${C.money(i.utilidad_calculada||0)} utilidad<small>${Number(i.margen_calculado||0).toFixed(1)}% margen · ${i.dias_en_inventario||0} días</small>`:'—',`<button data-edit="${i.id}">Editar</button> · <button data-copy="${i.id}">Reutilizar</button>`])))}<p class="fine-print">SKU automático. No publiques IMEI, serie, costo, proveedor, comprador ni margen.</p>`;
  }
  function stockImport(){const csvSnapshot=parsed;if(!csvSnapshot)return ''; return `<h2>Importar únicamente stock vigente</h2><p class="admin-intro">Relaciona las columnas de tu archivo. Si incluye una columna de estado, se importan solo las filas Stock. Los SKU se generan al dar de alta; no se migran ventas históricas.</p><form id="stock-import-form" class="admin-form"><div class="quote-fields">${['marca','familia','modelo','clasificacion','precio_publicacion','costo','fecha_compra'].map(k=>select(k,k.replaceAll('_',' '),csvSnapshot.headers,k)).join('')}${['estado','capacidad','imagen'].map(k=>select(k,k+' (opcional)',['',...csvSnapshot.headers],csvSnapshot.headers.includes(k)?k:'')).join('')}</div><p>${csvSnapshot.rows.length} filas detectadas. Las fotos pueden separarse por |.</p><div class="csv-preview">${table(csvSnapshot.headers,csvSnapshot.rows.slice(0,5).map(r=>row(csvSnapshot.headers.map(h=>e(r[h])))))}</div><div class="offer-actions"><button class="primary">Validar e importar stock</button><button type="button" class="secondary" data-cancel-import>Cancelar importación</button></div></form>`;}
  function itemForm(item: DataRecord){const snapshot=data;if(!snapshot)return '';const s=item.especificaciones||{};return `<form class="admin-form" id="inventory-form"><h2>${item.id?'Editar '+e(item.sku):'Alta rápida de equipo'}</h2><div class="quote-fields">${field('marca','Marca',item.marca,'text','required maxlength="100"')}${select('familia','Familia',Object.keys(snapshot.config.familias),item.familia)}${field('subfamilia','Subfamilia',item.subfamilia)}${field('modelo','Modelo',item.modelo,'text','required maxlength="100"')}${field('color','Color',s.color)}${field('capacidad','Capacidad',s.capacidad)}${field('ram','RAM',s.ram)}${field('procesador','Procesador',s.procesador)}${field('resumen','Resumen de características',s.resumen)}${select('clasificacion','Clasificación',['A','B','C'],item.clasificacion)}${field('estetica_score','Estética 1–100',item.estetica_score||100,'number','min="1" max="100" required')}${field('descripcion_estetica','Detalles estéticos',item.descripcion_estetica)}${field('bateria_porcentaje','Batería (%)',item.bateria_porcentaje,'number','min="0" max="100"')}${field('bateria_ciclos','Ciclos',item.bateria_ciclos,'number','min="0"')}${field('imei','IMEI interno',item.imei)}${field('numero_serie','Serie interna',item.numero_serie)}${field('fecha_compra','Fecha de compra',item.fecha_compra,'date','required')}${field('costo','Costo interno',item.costo,'number','required min="0" step="0.01"')}${field('proveedor_origen','Proveedor / persona de origen',item.proveedor_origen)}${select('forma_pago_compra','Pago de compra',['Efectivo','Transferencia','Trade-In'],item.forma_pago_compra)}${field('origen','Origen',item.origen)}${field('precio_publicacion','Precio de publicación',item.precio_publicacion,'number','required min="1" step="0.01"')}${field('precio_minimo','Precio mínimo interno',item.precio_minimo,'number','min="0" step="0.01"')}${select('estado','Estado',['Stock','Apartado','Vendido'],item.estado)}${field('garantia','Garantía pública',item.garantia)}${field('accesorios','Accesorios incluidos (separados por coma)',(item.accesorios_incluidos||[]).join(', '))}${field('etiqueta_comercial','Etiqueta comercial',item.etiqueta_comercial)}</div><label class="quote-field">URLs de fotografías reales (hasta 5, una por línea)<textarea name="imagenes">${e((item.imagenes||[]).join('\n'))}</textarea></label><label class="upload-button">Subir fotos<input id="inventory-photos" type="file" accept="image/jpeg,image/png,image/webp" multiple></label><p class="admin-status" id="upload-status" role="status"></p><p class="fine-print">Cuatro fotos del equipo y una quinta imagen promocional. Puedes usar rutas de assets locales para la prueba o URLs HTTPS de tu almacenamiento.</p><label class="quote-check"><input type="checkbox" name="destacado" ${item.destacado?'checked':''}>Destacar en home</label><label class="quote-check"><input type="checkbox" name="mostrar_vendido" ${item.mostrar_vendido?'checked':''}>Conservar visible al vender (prueba social)</label><fieldset><legend>Datos al marcar Vendido</legend><div class="quote-fields">${field('precio_final_venta','Precio final',item.precio_final_venta,'number','min="1" step="0.01"')}${field('comprador','Comprador',item.comprador)}${select('forma_pago_venta','Pago de venta',['Efectivo','Transferencia','Trade-In'],item.forma_pago_venta)}${field('fecha_venta','Fecha de venta',item.fecha_venta?.slice(0,10),'date')}</div></fieldset><div class="offer-actions"><button class="primary" ${busy?'disabled':''}>Guardar equipo</button><button type="button" class="secondary" data-cancel>Volver al inventario</button></div></form>`;}
  function prices(){const snapshot=data;if(!snapshot)return '';const csvSnapshot=parsed;if(!data)return ''; return `<h2>Precios de referencia CeX</h2><p class="admin-intro">Importa un CSV y relaciona sus columnas. Se actualiza por marca, modelo, capacidad y grado; un equipo sin referencia no recibe una oferta inventada.</p><label class="upload-button">Elegir archivo CSV<input id="prices-csv" type="file" accept=".csv,text/csv"></label>${csvSnapshot?`<form id="csv-form" class="admin-form"><div class="quote-fields">${['marca','modelo','capacidad','clasificacion','precio_referencia'].map(k=>select(k,k.replaceAll('_',' '),csvSnapshot.headers,mapping[k]||k)).join('')}</div><p>${csvSnapshot.rows.length} filas detectadas.</p><div class="csv-preview">${table(csvSnapshot.headers,csvSnapshot.rows.slice(0,6).map(r=>row(csvSnapshot.headers.map(h=>e(r[h])))))}</div><button class="primary" ${busy?'disabled':''}>Validar e importar ${csvSnapshot.rows.length} precios</button></form>`:''}<h3 class="admin-status">Referencias cargadas</h3>${table(['Marca','Modelo','Capacidad','Grado','Referencia'],snapshot.precios_referencia.map(r=>row([e(r.marca),e(r.modelo),e(r.capacidad),e(r.clasificacion),C.money(r.precio_referencia)])))}`;}
  function leads(){const snapshot=data;if(!snapshot)return '';if(!data)return ''; return `<p class="admin-intro">Consulta ofertas y valida la condición del equipo antes de cerrar la compra.</p><div class="admin-list">${snapshot.cotizaciones_leads.map(q=>`<article class="admin-record"><div class="dashboard-record-top"><strong>${e(q.cliente_nombre)} · ${e(q.equipo_modelo)}</strong>${badge(q.estado_cotizacion)}</div><p>${e(q.cliente_whatsapp)} · Grado declarado ${e(q.clasificacion_declarada)} · ${e(q.estado_cotizacion)}</p><p>Preliminar: ${q.monto_oferta_preliminar?C.money(q.monto_oferta_preliminar):'Sin referencia'} · Final: ${q.monto_oferta_final!=null?C.money(q.monto_oferta_final):'Pendiente'}</p>${q.motivo_rechazo?`<p>Rechazo: ${e(q.motivo_rechazo)} · Esperado ${C.money(q.monto_esperado||0)}</p>`:''}<details class="dashboard-review"><summary>Revisar equipo y oferta final</summary><form data-review="${q.id}" class="admin-form"><div class="quote-fields">${select('clasificacion_validada','Condición validada',['','A','B','C'],q.clasificacion_validada)}${select('resultado_operacion','Resultado',['Pendiente','Compra concretada','Compra no concretada'],q.resultado_operacion)}${field('contrato_url','Enlace al contrato',q.contrato_url,'url')}${field('notas_revision','Notas de revisión',q.notas_revision)}</div><p class="fine-print">La oferta final se recalcula desde las referencias vigentes y la condición validada. No se cierra compra si falta una referencia válida.</p><button class="secondary" ${busy?'disabled':''}>Guardar revisión y recalcular</button></form></details></article>`).join('')||'<div class="admin-empty">Las cotizaciones aparecerán aquí al terminar el flujo.</div>'}</div>`;}
  function appointments(){const snapshot=data;if(!snapshot)return '';if(!data)return ''; return `<div class="admin-list">${[...snapshot.citas].sort((a,b)=>Date.parse(a.fecha_hora)-Date.parse(b.fecha_hora)).map(c=>{const q=snapshot.cotizaciones_leads.find(q=>q.id===c.cotizacion_id),i=snapshot.inventario.find(i=>i.id===c.inventario_id),date=new Date(c.fecha_hora);return `<article class="admin-record dashboard-cita"><div class="dashboard-cita-time">${date.toLocaleTimeString('es-MX',{timeZone:'America/Mexico_City',hour:'2-digit',minute:'2-digit',hour12:false})}<small>${date.toLocaleDateString('es-MX',{timeZone:'America/Mexico_City',day:'numeric',month:'short',year:'numeric'})}</small></div><div><strong>${e(q?.cliente_nombre||c.cliente_nombre||'Cliente')}</strong><p>${e(q?.equipo_modelo||i?.modelo||'Cita en STACK')} ${e(i?.sku||'')}<br>${e(c.lugar)} · ${e(c.preferencia_recepcion_valor)}</p>${badge(c.estado_cita)}</div><form data-appointment="${c.id}">${select('estado_cita','Estado',['Agendada','Asistió','No asistió','Cancelada','Completada'],c.estado_cita)}<button class="quote-edit">Guardar</button></form></article>`;}).join('')||'<div class="admin-empty">Todavía no hay citas. Las reservas del sitio aparecerán aquí.</div>'}</div><p class="fine-print">Al cancelar, revisa y libera el apartado desde inventario si corresponde. El calendario externo aún requiere conexión.</p>`;}

  function settings(){const snapshot=data;if(!snapshot)return '';if(!data)return ''; const c=snapshot.config;const group=(title: string,body: string,wide=false)=>`<fieldset class="${wide?'dashboard-settings-wide':''}"><legend>${title}</legend><div class="quote-fields">${body}</div></fieldset>`;return `<form id="config-form" class="admin-form"><div class="dashboard-settings-grid">${group('Tienda y contacto',field('whatsapp','WhatsApp con código de país',c.whatsapp,'tel','required pattern="[0-9]{10,15}"')+field('direccion','Dirección de tienda',c.direccion)+field('garantia','Garantía pública',c.garantia))}${group('Precios y Trade-In',field('bonificacion_trade_in','Bonificación Trade-In (%)',c.bonificacion_trade_in,'number','min="0" max="100" step="0.1" required')+field('ajuste_plaza','Ajuste en plaza (MXN)',c.ajuste_plaza,'number','min="0" required')+field('diferencia_cex','Diferencia objetivo sobre CeX (MXN)',c.diferencia_cex,'number','min="0" required'))}${group('Límites de operación',field('margen_minimo','Margen mínimo con precio de reventa (%)',c.margen_minimo,'number','min="0" max="100"')+field('capital_maximo','Máximo por oferta (0 sin límite configurado)',c.capital_maximo,'number','min="0"')+field('duracion_cita','Duración de cita en minutos',c.duracion_cita,'number','min="10" max="120" required'))}${group('Medición y privacidad',field('ga4_id','ID de medición Google Analytics (G-...)',c.ga4_id)+field('version_privacidad','Versión del aviso de privacidad',c.version_privacidad))}${group('Texto legal',`<label class="quote-field">Aviso de privacidad aprobado<textarea name="privacidad">${e(c.privacidad)}</textarea></label><label class="quote-check"><input type="checkbox" name="legal_aprobado" ${c.legal_aprobado?'checked':''}>Texto legal final aprobado para lanzamiento</label>`,true)}</div><details class="dashboard-advanced"><summary>Catálogo, reglas y disponibilidad</summary><p class="fine-print">Configuración avanzada en JSON. Conserva el formato al editar.</p>${(['familias','reglas','accesorios','lugares','horarios','dias_abiertos'] as const).map(k=>`<label class="quote-field">${{familias:'Familias y catálogo maestro',reglas:'Reglas de elegibilidad por familia',accesorios:'Accesorios por familia',lugares:'Puntos de entrega',horarios:'Horarios de atención',dias_abiertos:'Días abiertos (0 domingo, 6 sábado)'}[k]}<textarea name="${k}">${e(JSON.stringify(c[k],null,2))}</textarea></label>`).join('')}</details><button class="primary" ${busy?'disabled':''}>Guardar configuración</button></form>`;}

  function events(){const snapshot=data;if(!snapshot)return '';if(!data)return ''; const counts=Object.fromEntries(Object.keys(C.eventos).map(k=>[k,snapshot.eventos_analitica.filter(r=>r.tipo_evento===k).length]));return `<p class="admin-intro">Acciones del recorrido y resultados registrados por operación. Un clic no confirma una compra.</p><section class="dashboard-event-feed" aria-label="Últimos eventos">${snapshot.eventos_analitica.slice(-30).reverse().map(r=>`<article class="dashboard-event"><div><strong>${e(C.eventos[r.tipo_evento as keyof typeof C.eventos]||r.tipo_evento)}</strong><p>${new Date(r.fecha_evento).toLocaleString('es-MX',{timeZone:'America/Mexico_City'})} · ${e(r.origen_dispositivo)} · ${e(r.tipo_evento)}</p><details><summary>Ver datos del evento</summary><code>${e(JSON.stringify(r.datos_evento,null,2))}</code></details></div></article>`).join('')||'<div class="admin-empty">Los eventos aparecerán aquí cuando se utilice el sitio.</div>'}</section><h2 class="dashboard-section-heading">Resumen por evento</h2>${table(['Nombre del evento','Qué registra','Total'],Object.entries(C.eventos).map(([k,v])=>row([`<code>${k}</code>`,v,counts[k]])))}<p class="fine-print">Errores de envío en esta visita: ${StackAnalytics.failures()}. ${StackService.mode()==='local'?'Registros locales de prueba.':'Registros guardados en Supabase.'} Google Analytics requiere ID de medición y consentimiento.</p>`;}

  async function render(){
    try{data=await StackService.admin();}catch(err){root.innerHTML=`<div class="dashboard-login"><div class="admin-login"><a href="#equipos" class="quote-exit">Volver a STACK</a><h1>Acceso de administración</h1><p class="admin-intro">Edgar y usuarios autorizados.</p><form id="login-form">${field('email','Correo','','email','required autocomplete="username"')}${field('password','Contraseña','','password','required autocomplete="current-password"')}<button class="primary">Entrar</button><p class="form-error" role="alert">${e(error||errorMessage(err))}</p></form></div></div>`;return;}
    const requested=location.hash.split('/')[1]||'inventario',tab=tabs.some(([k])=>k===requested)?requested:'inventario',title=tabs.find(([k])=>k===tab)?.[1] || 'Inventario';
    root.innerHTML=`<div class="dashboard-shell"><aside class="dashboard-sidebar"><a href="#admin/inventario" class="dashboard-brand" aria-label="STACK panel de operación"><strong>STACK</strong><span>Panel de operación</span></a><nav class="dashboard-nav" aria-label="Panel">${tabs.map(([k,v])=>`<a href="#admin/${k}" ${k===tab?'aria-current="page"':''}>${v}</a>`).join('')}</nav><div class="dashboard-account">${StackService.mode()==='local'?'Panel de prueba local<br>Datos de muestra · Sin autenticación':'Acceso de administración<br>Usuario autorizado<button data-logout>Cerrar sesión</button>'}</div></aside><div class="dashboard-main"><header class="dashboard-topbar"><div><a class="quote-exit" href="/#equipos" data-home>← Volver al sitio</a><h1>${title}</h1></div><div class="dashboard-actions"></div></header><div class="dashboard-content">${kpis()}<p class="form-error" role="alert">${e(error)}</p><p class="admin-status" role="status">${e(notice)}</p>${({inventario:inventory,precios:prices,cotizaciones:leads,citas:appointments,configuracion:settings,eventos:events} as Record<string, () => string>)[tab]()}</div></div></div>`;
    const tools=root.querySelector<HTMLElement>('.admin-tools')!;if(tools)root.querySelector<HTMLElement>('.dashboard-actions')!.append(tools);
    if(tab==='precios'){const upload=root.querySelector<HTMLElement>('.upload-button')!;if(upload)root.querySelector<HTMLElement>('.dashboard-actions')!.append(upload);}
    const inv=root.querySelector<HTMLElement>('.admin-table')!;if(tab==='inventario'&&inv){inv.classList.add('dashboard-inventory');inv.querySelectorAll<HTMLTableRowElement>('tbody tr').forEach(tr=>{const cells=tr.cells;if(cells.length<6)return;cells[0].innerHTML=`<span class="dash-sku">${cells[0].innerHTML}</span>`;[1,2].forEach(i=>cells[i].innerHTML=badge(cells[i].textContent.trim()));});inv.querySelector<HTMLElement>('thead th:last-child')!.textContent='Acciones';}
    document.title=`${title} | STACK Operación`;if(lastTab!==tab||location.hash==='#admin')window.scrollTo({top:0,behavior:'instant'});lastTab=tab;renderIcons();
  }

  root.addEventListener('click',event=>{const target=controlTarget(event).closest<HTMLElement>('[data-new],[data-edit],[data-copy],[data-cancel],[data-logout],[data-cancel-import]');if(!target)return;error='';notice='';if(target.hasAttribute('data-new'))edit='new';if(target.dataset.edit)edit=target.dataset.edit;if(target.dataset.copy){edit='new';render().then(()=>{const i=data?.inventario.find(i=>i.id===target.dataset.copy);if(!i)return;root.querySelector<HTMLElement>('#inventory-form')!.outerHTML=itemForm({marca:i.marca,familia:i.familia,subfamilia:i.subfamilia,modelo:i.modelo,especificaciones:i.especificaciones,clasificacion:'A',accesorios_incluidos:i.accesorios_incluidos});});return;}if(target.hasAttribute('data-cancel'))edit=null;if(target.hasAttribute('data-cancel-import'))parsed=null;if(target.hasAttribute('data-logout'))StackService.logout();render();});
  root.addEventListener('input',event=>{if(controlTarget(event).id==='admin-search'){const q=controlTarget(event).value.toLowerCase();let visible=0;root.querySelectorAll<HTMLElement>('.admin-table tbody tr').forEach(r=>{r.hidden=!r.textContent.toLowerCase().includes(q);if(!r.hidden)visible++;});let empty=root.querySelector<HTMLElement>('#admin-search-empty')!;if(!empty){empty=document.createElement('p');empty.id='admin-search-empty';empty.className='admin-empty';empty.setAttribute('role',String('status'));root.querySelector<HTMLElement>('.admin-table-wrap')!.after(empty);}empty.hidden=visible>0;empty.textContent=`No se encontraron equipos para “${controlTarget(event).value}”.`;}});
  root.addEventListener('change',async event=>{if(controlTarget(event).id==='inventory-photos'){const field=root.querySelector<HTMLTextAreaElement>('[name=imagenes]')!,files=[...(controlTarget(event).files || [])],current=field.value.split(/\r?\n/).filter(Boolean);if(current.length+files.length>5){root.querySelector<HTMLElement>('#upload-status')!.textContent='Máximo 5 fotografías.';return;}try{root.querySelector<HTMLElement>('#upload-status')!.textContent='Subiendo fotografías…';for(const file of files){const result=await StackService.upload(file);current.push(result.url);}field.value=current.join('\n');root.querySelector<HTMLElement>('#upload-status')!.textContent='Fotos listas. Guarda el equipo para conservarlas.';}catch(err){root.querySelector<HTMLElement>('#upload-status')!.textContent=errorMessage(err);}return;}if(!['prices-csv','stock-csv'].includes(controlTarget(event).id))return;importMode=controlTarget(event).id==='stock-csv'?'stock':'precios';try{const file=controlTarget(event).files?.[0];if(!file)return;parsed=C.csv(await file.text());mapping={};error='';notice='';await render();}catch(err){error=errorMessage(err);await render();}});
  root.addEventListener('submit',async event=>{
    event.preventDefault();if(busy)return;const form=event.target as HTMLFormElement;if(!form.reportValidity())return;const f: Record<string,string>=Object.fromEntries(Array.from(new FormData(form),([k,v])=>[k,typeof v==='string'?v:v.name]));error='';notice='';busy=true;
    try{
      if(form.id==='login-form'){await StackService.login(f.email,f.password);}else{const snapshot=data;if(!snapshot)throw new Error('Carga el panel antes de guardar.');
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
        for(const k of ['familias','reglas','accesorios','lugares','horarios','dias_abiertos']){try{config[k]=JSON.parse(f[k]);}catch{throw new Error(`Revisa el formato de ${k}.`);}}
        for(const k of ['bonificacion_trade_in','ajuste_plaza','diferencia_cex','margen_minimo','capital_maximo','duracion_cita'])config[k]=Number(f[k]);
        if(!Object.keys(config.familias).length||Object.values(config.familias as Record<string, DataRecord>).some(v=>!Array.isArray(v.marcas)||!Array.isArray(v.modelos))||!Array.isArray(config.lugares)||!config.lugares.length||config.horarios.some((h: string)=>!/^([01]\d|2[0-3]):[0-5]\d$/.test(h))||config.dias_abiertos.some((d: number)=>!Number.isInteger(d)||d<0||d>6))throw new Error('Revisa familias, lugares, horarios y días abiertos.');
        if(config.legal_aprobado&&(!config.privacidad.trim()||config.version_privacidad==='pendiente'))throw new Error('Completa texto y versión antes de marcar aprobado.');await StackService.save('config',config);notice='Configuración guardada.';
      }
      if(form.dataset.appointment){const row=snapshot.citas.find(c=>c.id===form.dataset.appointment);await StackService.save('citas',{...row,estado_cita:f.estado_cita});if(f.estado_cita==='Asistió'||f.estado_cita==='No asistió')StackAnalytics.track(f.estado_cita==='Asistió'?'asistencia_registrada':'inasistencia_registrada');notice='Estado de cita actualizado.';}
      if(form.dataset.review){const q=snapshot.cotizaciones_leads.find(q=>q.id===form.dataset.review);if(!q)throw new Error('Cotización no encontrada.');let monto=null;if(f.clasificacion_validada){const result=C.oferta({...q.especificaciones_declaradas,familia:q.equipo_familia,marca:q.equipo_marca,modelo:q.equipo_modelo,clasificacion:f.clasificacion_validada},snapshot.precios_referencia as Reference[],snapshot.config);if(result.error)throw new Error(result.error);monto=result.monto;}if(f.resultado_operacion==='Compra concretada'&&monto==null)throw new Error('Valida la condición y recalcula antes de cerrar la compra.');await StackService.save('cotizaciones_leads',{...q,...f,monto_oferta_final:monto});if(f.resultado_operacion!=='Pendiente')StackAnalytics.track(f.resultado_operacion==='Compra concretada'?'compra_concretada':'compra_no_concretada',{monto_oferta:monto});notice='Revisión guardada.';}
      }
      await StackMVP.refresh();
    }catch(err){error=errorMessage(err);}finally{busy=false;await render();}
  });
  window.addEventListener('hashchange',()=>{edit=null;error='';notice='';});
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
  cards=()=>matchingProducts().map(p=>`<article class="product"><a class="product-image" href="${url(p.record!)}" data-item-link="${p.id}" aria-label="Ver ${esc(p.name)}"><img src="${esc(p.image)}" alt="${esc(p.name)}${StackService.mode()==='local'?', imagen de referencia':''}" loading="lazy"><span class="product-badge">${esc(p.record!.estado)} · ${esc(p.record!.clasificacion)}</span><span class="image-arrow">${icon('arrow-up-right')}</span></a><p class="product-tag">${esc(p.brand)} · ${esc(p.record!.etiqueta_comercial || 'Selección STACK')}</p><div class="product-title"><h3>${esc(p.name)}</h3></div><p class="spec">${esc(p.spec)}</p><p class="product-condition">${icon('badge-check')}Grado ${esc(p.record!.clasificacion)} · ${esc(status(p.record!))}</p><div class="product-bottom"><strong>${p.price}<small> MXN</small></strong><a href="${url(p.record!)}" data-item-link="${p.id}">Ver equipo ${icon('arrow-right')}</a></div></article>`).join('');
  productDetails=(p: DisplayProduct)=>navigate(url(p.record || p));
  function map(item: DataRecord){const s=item.especificaciones||{};return {id:item.id,record:item,name:item.modelo,brand:item.marca,tag:item.etiqueta_comercial||'',spec:s.resumen||[s.capacidad,s.ram,s.procesador,s.color].filter(Boolean).join(' · '),price:C.money(item.precio_publicacion),category:item.familia==='MacBook'?'Mac':item.familia==='Computadoras'?'Windows':item.familia,image:imageURL(item.imagenes?.[0]||'assets/sin-fotografia.svg'),condition:item.clasificacion,battery:item.bateria_porcentaje?`${item.bateria_porcentaje}%`:'No aplica',included:(item.accesorios_incluidos||[]).join(', ')};}
  render=function(options: RenderOptions={}){
    originalRender(options);
    const actions=query('.hero-actions');
    actions.innerHTML=`<button class="primary" data-sell>Vender mi equipo ${icon('arrow-right')}</button><a class="secondary" href="#equipos">Comprar tecnología ${icon('arrow-right')}</a>`;
    query('.hero-description').innerHTML='Recibe una oferta por tu equipo y agenda tu visita.<br>O encuentra tecnología para tu siguiente historia.';
    query('.hero-note').textContent='Oferta preliminar · Revisión presencial · Trade-In';
    if(StackService.mode()!=='local'){query('.equipment .section-heading p:not(.eyebrow)').textContent='Compara modelos, capacidad, condición y precio. Consulta disponibilidad en cada ficha.';const statusCopy=query('.catalog-status > span:last-child');if(statusCopy)statusCopy.textContent='Precios en MXN';const guideNote=query('.guide-note');if(guideNote)guideNote.textContent='Clasificación A / B / C';const footnote=query('.condition-footnote');if(footnote)footnote.textContent='La condición estética y la salud de batería se muestran por separado en cada ficha.';query('footer small').textContent='STACK · Compra y venta de tecnología';}
    const faq=query('.faq > div');
    faq.innerHTML=[['¿Cómo se cotiza mi equipo?','Elige modelo, capacidad, condición y accesorios. Captura tu contacto para consultar una oferta preliminar basada en referencias cargadas.'],['¿Cuánto dura la oferta?','24 horas. Se confirma o ajusta después de revisar físicamente el equipo.'],['¿Puedo dejarlo a cuenta?','Sí. Selecciona Trade-In al agendar, elige un equipo disponible y consulta la diferencia estimada.'],['¿Cómo compro un equipo?','Consulta su ficha y contáctanos por WhatsApp o agenda una visita. Los apartados se confirman según disponibilidad.']].map(([h,p])=>`<details><summary>${h}${icon('plus')}</summary><p>${p}</p></details>`).join('');
    const trade=query('.trade-in-copy');trade.querySelector<HTMLElement>('h2')!.innerHTML='El que tienes.<br>A cuenta del que quieres.';trade.querySelector<HTMLElement>('p:not(.eyebrow)')!.textContent='Cotiza tu equipo y elige uno disponible. Conoce la diferencia a pagar o el saldo estimado a tu favor.';
    query('.trade-in-steps li').innerHTML='<span>1</span>Cotiza tu equipo';query('.trade-in-steps li:last-child').innerHTML='<span>3</span>Entrega el tuyo y recibe el valor';
    const categories=['Todos',...new Set(products.map(p=>p.category))];
    query('.filters').innerHTML=`${categories.map(f=>`<button data-filter="${esc(f)}" aria-pressed="${f===filter}">${esc(f==='Todos'?'Todos los equipos':f)}</button>`).join('')}<label class="brand-filter">Marca<select id="brand-filter"><option>Todas</option>${[...new Set(products.map(p=>p.brand))].map(b=>`<option ${brandFilter===b?'selected':''}>${esc(b)}</option>`).join('')}</select></label><label class="brand-filter">Disponibilidad<select id="stock-filter"><option value="Todos">Todos los estados</option>${['Stock','Apartado','Vendido'].map(v=>`<option ${stockFilter===v?'selected':''}>${v}</option>`).join('')}</select></label>`;
    const guide=query('.grade-grid');if(guide)guide.innerHTML=[['A','Excelente','Prácticamente impecable.'],['B','Buena','Funcionamiento completo y señales normales de uso.'],['C','Con desgaste','Funcional, con desgaste estético evidente.']].map(([g,h,p])=>`<article><span class="grade-letter">${g}</span><h3>${h}</h3><p>${p}</p></article>`).join('');
    all('.process-grid article').forEach((el,i)=>{const [h,p]=[['Cotiza tu equipo','Modelo, condición y accesorios para una oferta preliminar.'],['Agenda tu visita','Elige horario, lugar y forma de recibir el valor.'],['Confirma en persona','Revisamos el equipo y cerramos la operación.']][i];el.innerHTML=`<span class="step-number">0${i+1}</span><h3>${h}</h3><p>${p}</p>`;});
    const modeBar = StackService.mode()==='local'
      ? `<div class="mvp-notice site-mode">Vista de prueba · Inventario de muestra y operaciones locales. <a href="#admin">Abrir panel de prueba</a>${demo?' · <a href="/">Volver al catálogo real</a> · <a href="/#admin">Abrir panel administrativo</a>':''}</div>`
      : '<div class="mvp-notice site-mode"><a href="/demo">Ver inventario de muestra</a> · <a href="/#admin">Abrir panel administrativo</a></div>';
    query('.hero').insertAdjacentHTML('beforebegin',modeBar);
    const merch=items.filter(p=>p.destacado||p.estado==='Vendido'&&p.mostrar_vendido).slice(0,4);
    if(merch.length)query('.family-strip, .trust-strip').insertAdjacentHTML('afterend',`<section class="merch section-wrap"><div class="section-heading"><div><p class="eyebrow">SELECCIÓN STACK</p><h2>Lo más HOT y oportunidades.</h2></div></div><div class="merch-grid">${merch.map(p=>`<a href="${url(p)}" data-item-link="${p.id}"><span>${esc(p.estado==='Vendido'?status(p):p.etiqueta_comercial||'Destacado')}</span><strong>${esc(p.modelo)}</strong><small>${C.money(p.precio_publicacion)}</small></a>`).join('')}</div></section>`);
    renderIcons();
  };
  let stockFilter='Todos';
  const originalMatching=matchingProducts;
  matchingProducts=()=>originalMatching().filter(p=>stockFilter==='Todos'||p.record!.estado===stockFilter);
  async function refresh(){items=await StackService.inventory();products.splice(0,products.length,...items.filter(i=>i.estado!=='Vendido'||i.mostrar_vendido).map(map));render();return items;}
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
    page.innerHTML=`<div class="product-layout section-wrap"><a href="/#equipos" data-home class="quote-exit">${icon('arrow-left')} Volver al catálogo</a><div class="product-detail-grid"><div><div class="product-gallery"><img id="gallery-main" src="${esc(imgs[0]||imageURL('assets/sin-fotografia.svg'))}" alt="${esc(item.modelo)}"><div class="gallery-thumbs">${imgs.slice(0,5).map((src: string,i: number)=>`<button data-gallery="${esc(src)}" aria-label="Ver fotografía ${i+1}" aria-pressed="${i===0}"><img src="${esc(src)}" alt="Vista ${i+1} del equipo"></button>`).join('')}<button class="trade-gallery" data-trade-in>${icon('arrow-right-left')} Deja tu equipo a cuenta</button></div></div>${!live?'<p class="fine-print">Fotografías e inventario de muestra. No representan stock real.</p>':''}</div><div class="product-copy"><p class="eyebrow">${esc(item.sku)} · ${esc(status(item))}</p><h1>${esc(item.modelo)}</h1><strong class="detail-price">${C.money(item.precio_publicacion)} MXN</strong><dl class="detail-spec">${rows.map(([h,v])=>`<div><dt>${esc(h)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>${whatsappButton(item)}${item.estado==='Stock'?`<button class="secondary" data-book-product="${item.id}">Agendar cita para verlo</button><button class="quote-edit" data-trade-in>Dar mi equipo a cuenta</button>`:`<p class="stock-message">${item.estado==='Apartado'?'Este equipo está apartado y no se puede reservar de nuevo.':'Este equipo ya se vendió. Consulta opciones similares por WhatsApp.'}</p>`}</div></div></div>`;renderIcons();StackAnalytics.track('producto_visto',{producto_id:item.id,sku:item.sku,familia:item.familia,modelo:item.modelo});
  }
  function legal(){showOnly('legal-page');const config=StackService.config();byId('legal-page').innerHTML=`<article class="legal-copy section-wrap"><a class="quote-exit" href="/#equipos" data-home>Volver a STACK</a><h1>Aviso de privacidad y condiciones de cotización</h1><p class="mvp-notice">${config.version_privacidad==='mock-local-v1'?'(ESTO ES UN MOCK) · Prueba local conectada a Supabase':config.legal_aprobado?'Versión '+esc(config.version_privacidad):'Texto pendiente de aprobación. Esta vista no sustituye el aviso legal final.'}</p><div class="legal-text">${esc(config.privacidad || 'En la vista de prueba, los datos capturados se guardan solo en el navegador utilizado. No se envían a STACK. Para retirar los datos de prueba, borra los datos del sitio desde tu navegador.')}</div>${config.version_privacidad==='mock-local-v1'?'<p><strong>(ESTO ES UN MOCK)</strong></p>':''}<h2>Condiciones de la oferta</h2><p>La cotización es preliminar, válida durante 24 horas y sujeta a revisión física y funcional. Si la condición difiere de la declarada, se podrá reclasificar y recalcular antes de cerrar la compra. La entrega en plaza implica el ajuste mostrado al agendar. El contrato de compraventa se vinculará a la operación correspondiente.</p>${config.version_privacidad==='mock-local-v1'?'<p><strong>(ESTO ES UN MOCK)</strong></p>':''}<h2>Medición de uso</h2><p>Registramos acciones del recorrido para analizar búsquedas, productos, cotizaciones y citas. Puedes elegir si compartir medición adicional con Google Analytics.</p><div class="offer-actions"><button class="secondary" data-analytics="si">Permitir Google Analytics</button><button class="secondary" data-analytics="no">No compartir con Google</button></div><p id="analytics-choice" role="status">Preferencia: ${localStorage.getItem('stack_analytics_consent')==='si'?'permitida':'no permitida'}</p></article>`;}
  function route(){if(!window.StackMVPInitialized)return;if(location.hash.startsWith('#cotizar/')){quoteFlow.route();return;}if(location.hash.startsWith('#admin')){showOnly('admin-page');StackAdmin.render();return;}if(location.hash==='#privacidad'){legal();return;}if(location.pathname.startsWith('/equipos/')||location.hash.startsWith('#equipo/')){detail(productRoute());return;}showOnly('page');document.title='STACK | Compra y vende tecnología';query<HTMLMetaElement>('meta[name=description]').content='Cotiza tu equipo, agenda una visita y encuentra tecnología en STACK.';if(location.hash==='#equipos')byId('equipos')?.scrollIntoView();}
  document.addEventListener('click',e=>{const anchor=controlTarget(e).closest<HTMLAnchorElement>('a');if(anchor&&location.pathname.startsWith('/equipos/')&&['#','#equipos','#proceso','#trade-in','#page'].includes(anchor.getAttribute('href') || '')){e.preventDefault();history.pushState(null,'','/'+anchor.getAttribute('href'));route();return;}const link=controlTarget(e).closest<HTMLElement>('[data-item-link]');if(link){e.preventDefault();StackAnalytics.track('clic_ficha',{producto_id:link.dataset.itemLink});navigate(link.getAttribute('href') || '/#equipos');}if(controlTarget(e).closest<HTMLElement>('[data-home]')){e.preventDefault();if(location.protocol==='file:'||demo)location.hash='equipos';else history.pushState(null,'','/#equipos');route();}const w=controlTarget(e).closest<HTMLElement>('[data-whatsapp]');if(w)StackAnalytics.track('clic_whatsapp',{producto_id:w.dataset.whatsapp});const b=controlTarget(e).closest<HTMLElement>('[data-book-product]');if(b)quoteFlow.start({product:items.find(p=>p.id===b.dataset.bookProduct)});const thumb=controlTarget(e).closest<HTMLElement>('[data-gallery]');if(thumb){byId<HTMLImageElement>('gallery-main').src=thumb.dataset.gallery || '';all('[data-gallery]').forEach(t=>t.setAttribute('aria-pressed',String(t===thumb)));}const a=controlTarget(e).closest<HTMLElement>('[data-analytics]');if(a){StackAnalytics.consent(a.dataset.analytics || 'no');byId('analytics-choice').textContent=a.dataset.analytics==='si'?'Medición con Google permitida.':'Medición con Google desactivada.';}});
  document.addEventListener('change',e=>{if(controlTarget(e).id==='stock-filter'){stockFilter=controlTarget(e).value;updateProducts();}});
  document.addEventListener('click',e=>{if(controlTarget(e).closest<HTMLElement>('#clear-filters, #show-all')){stockFilter='Todos';const select=byId<HTMLSelectElement>('stock-filter');if(select)select.value=stockFilter;updateProducts();}});
  document.addEventListener('submit',e=>{if(controlTarget(e).matches('.catalog-search, .modal-search'))StackAnalytics.track('busqueda_realizada',{resultados:matchingProducts().length,termino_busqueda:controlTarget(e).querySelector<HTMLInputElement>('input')!.value});});
  window.addEventListener('popstate',route);window.addEventListener('hashchange',route);
  window.addEventListener('storage',e=>{if(e.key==='stack_mvp_v2')location.reload();});
  ready=StackService.init(products).then(refresh).then(()=>{window.StackMVPInitialized=true;StackAnalytics.configure();route();}).catch(e=>{byId('page').innerHTML=`<div class="quote-wrap"><h1>No pudimos cargar el catálogo.</h1><p>${esc(errorMessage(e))}</p><button class="primary" onclick="location.reload()">Reintentar</button></div>`;});
  return {ready,refresh,route,whatsappButton,items:()=>items};
})();


  await StackMVP.ready;
}
