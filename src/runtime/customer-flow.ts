import { customerEquipmentView } from '../lib/customer-equipment.ts';
import { capacityOptions, configurationOptions, displayModelName, familyIcon, familyLabel, pickVariantForGrade, ramOptions, type ModelGroup } from '../lib/device-selector.ts';
import { availableProductChoices, productPreview, productReview, productPhotos } from '../lib/customer-products.ts';
import C, { type Config } from '../lib/core.ts';
import { validateCustomerEquipment, customerRequestStatus } from '../lib/customer-request.ts';
import { mexicoDate, shiftDay } from '../lib/appointment-calendar.ts';
import type { DataRecord, QuoteOptions } from '../types/runtime.ts';
import { errorMessage } from '../types/runtime.ts';
import { advisorMessage,customerEquipmentFamilies,customerEquipmentReference,customerModelName } from '../lib/price-catalog.ts';

interface Service {
  config():Config; mode():string; inventory():Promise<DataRecord[]>;
  estimate(equipment:DataRecord):Promise<DataRecord>; submitRequest(input:DataRecord):Promise<DataRecord>;
  availability(day:string,place:string):Promise<string[]>; availabilityRange(from:string,to:string,place:string):Promise<Record<string,string[]>>; requestStatus(id:string,access:string):Promise<DataRecord>;
  priceCatalog(q:string,page?:number,family?:string,admin?:boolean):Promise<{items:DataRecord[];hasMore:boolean}>;
  modelCatalog(q:string,family:string):Promise<{groups:ModelGroup[];more:boolean}>;
}
export function initializeCustomerFlow(service:Service, ready:()=>Promise<void>, refresh:()=>Promise<unknown>, track:(name:keyof typeof C.eventos,data?:DataRecord)=>void, signal:AbortSignal,
  motion:{quoteStep:(element:Element|null,direction:number)=>void;formEntrance:(root:HTMLElement)=>void}, protectPrivateView:(active:boolean)=>void) {
  const root=document.getElementById('quote-page')!, statusRoot=document.getElementById('request-page')!, e=C.escape;
  let step=1,draft:DataRecord={},tradeIn=false,purchase:DataRecord|null=null,estimate:DataRecord|null=null,inventory:DataRecord[]=[],slots:string[]=[];
  let date='',place='',error='',busy=false,availabilityBusy=false,slotsVersion=0,requestId=crypto.randomUUID(),feedback=false,restored=false,loaded=false,storageAvailable=true,statusVersion=0;
  let savedAt=Date.now(),flow:'sell'|'trade'='sell',statusTimer:ReturnType<typeof setInterval>|undefined,statusInventory:DataRecord[]=[];
  // Selector de equipo: búsqueda en vivo agrupada por modelo y desbloqueo progresivo de variantes.
  let selQuery='',selFamily='',selGroups:ModelGroup[]=[],selBusy=false,selError='',selMore=false,selection:ModelGroup|null=null,manual=false,searchVersion=0;
  let searchTimer:ReturnType<typeof setTimeout>|undefined;
  const storageKey=()=>`stack_customer_flow_v2_${service.mode()}`;
  function clearSaved(){try{sessionStorage.removeItem(storageKey());}catch{storageAvailable=false;}}
  function save(){try{sessionStorage.setItem(storageKey(),JSON.stringify({savedAt,step,draft,tradeIn,flow,purchaseId:purchase?.id,estimate,date,place,requestId,selection,manual}));}catch{storageAvailable=false;}}
  async function load(){
    if(loaded)return;loaded=true;inventory=await service.inventory();
    try{const saved=JSON.parse(sessionStorage.getItem(storageKey())||'null');
      if(saved&&Number.isFinite(saved.savedAt)&&Date.now()-saved.savedAt<86400000&&saved.savedAt<=Date.now()&&[1,2,3,4].includes(saved.step)&&typeof saved.draft==='object'&&saved.draft&&typeof saved.requestId==='string'){
        draft=saved.draft;draft.consentimiento=false;step=saved.step;tradeIn=!!saved.tradeIn;flow=saved.flow==='trade'||(!saved.flow&&saved.tradeIn)?'trade':'sell';purchase=inventory.find(i=>i.id===saved.purchaseId)||null;
        if(saved.purchaseId&&!purchase){clearSaved();draft={};step=1;return;}
        if(!customerEquipmentReference(draft)&&!saved.purchaseId){draft={nombre:draft.nombre,whatsapp:draft.whatsapp};saved.step=1;saved.estimate=null;}
        selection=saved.selection&&Array.isArray(saved.selection.variants)?saved.selection:null;manual=!!saved.manual;if(!selection&&!manual&&draft.modelo)selection=fallbackSelection();
        estimate=saved.estimate;date=saved.date||'';place=saved.place||service.config().lugares[0];requestId=saved.requestId;savedAt=saved.savedAt;restored=true;
        step=step===1||step===2?1:4;if(flow==='trade'&&!purchase)draft.preferencia='Trade-In';
      }else clearSaved();
    }catch{storageAvailable=false;clearSaved();}
  }
  const field=(name:string,label:string,type='text',extra='',hint='')=>`<label class="quote-field">${label}<input name="${name}" type="${type}" value="${e(draft[name])}" ${extra} ${busy?'disabled':''}>${hint?`<small class="quote-help">${hint}</small>`:''}</label>`;
  const select=(name:string,label:string,values:string[],required=true)=>`<label class="quote-field">${label}<select name="${name}" ${busy?'disabled':''} ${required?'required':''}><option value="">Selecciona una opción</option>${values.map(v=>`<option value="${e(v)}" ${draft[name]===v?'selected':''}>${e(name==='clasificacion'?({A:'A · Excelente',B:'B · Buen estado',C:'C · Desgaste visible'} as Record<string,string>)[v]||v:v)}</option>`).join('')}</select></label>`;
  const buttons=(label:string,back=true)=>`<div class="quote-actions">${back?'<button type="button" class="secondary" data-back>Atrás</button>':'<a class="quote-back" href="#equipos">Volver al catálogo</a>'}<button class="primary" ${busy?'disabled':''}>${busy?'Un momento…':label}</button></div>`;
  function pickerOptions(){
    const rows=availableProductChoices(inventory);
    const selected=inventory.find(i=>i.id===draft.inventario_id&&i.estado==='Stock');
    const options=selected&&!rows.includes(selected)?[selected,...rows]:rows;
    return `<option value="">${rows.length?'Elige un equipo disponible':'No hay coincidencias'}</option>${options.map(i=>`<option value="${e(i.id)}" ${draft.inventario_id===i.id?'selected':''}>${e([i.modelo,i.especificaciones?.capacidad||i.especificaciones?.resumen].filter(Boolean).join(' · '))} · ${C.money(i.precio_publicacion)}</option>`).join('')}`;
  }
  function picker(){
    const rows=availableProductChoices(inventory),selected=rows.find(i=>i.id===draft.inventario_id);
    return `<section class="customer-product-picker" aria-label="Equipo de STACK"><label class="quote-field">Equipo que quieres de STACK<select name="inventario_id" required ${busy?'disabled':''}>${pickerOptions()}</select></label><div data-picker-preview>${selected?productPreview(selected,service.config()):''}</div>${rows.length?'':'<p class="quote-notice">Por ahora no hay equipos disponibles para Trade-In. Puedes cotizar la venta de tu equipo.</p><button type="button" class="secondary" data-switch-sell>Vender mi equipo</button>'}</section>`;
  }
  const isTrade=()=>flow==='trade'&&!purchase;
  const conditionOptions:[string,string,string][]=[['A','Excelente','Casi impecable'],['B','Buena','Uso normal'],['C','Con desgaste','Desgaste visible']];
  const conditionPicker=()=>`<fieldset class="condition-picker"><legend>Estado de tu equipo</legend><div class="condition-options">${conditionOptions.map(([value,title,desc],index)=>`<label class="condition-option is-${value.toLowerCase()}"><input type="radio" name="clasificacion" value="${value}" ${draft.clasificacion===value?'checked':''} ${index===0?'required':''} ${busy?'disabled':''}><span class="condition-dot" aria-hidden="true">${value}</span><span class="condition-title">${title}</span><span class="condition-desc">${desc}</span></label>`).join('')}</div></fieldset>`;
  const genericCapacities=['32 GB','64 GB','128 GB','256 GB','512 GB','1 TB','2 TB'],genericRam=['4 GB','8 GB','16 GB','24 GB','32 GB','64 GB'];
  const stepLabel=(n:number,text:string)=>`<span class="device-step-label"><b aria-hidden="true">${n}</b>${text}</span>`;
  function fallbackSelection():ModelGroup{const row={...draft};return {key:`${draft.familia}|${displayModelName(row).toLowerCase()}|`,familia:String(draft.familia||''),marca:String(draft.marca||''),name:displayModelName(row),tag:'',variants:[row]};}
  function resultsHtml(){
    if(selBusy&&!selGroups.length)return `<div class="device-results is-loading" aria-hidden="true"><i></i><i></i><i></i></div>`;
    const list=selGroups.length?`<ul class="device-results" role="list">${selGroups.map((g,index)=>`<li><button type="button" class="device-result" data-device-model="${index}"><span class="device-icon"><i data-lucide="${familyIcon(g.familia)}"></i></span><span class="device-result-text"><strong>${e(g.name)}</strong><small>${e([g.marca,familyLabel(g.familia),g.tag].filter(Boolean).join(' · '))}</small></span><i data-lucide="chevron-right" class="device-result-go"></i></button></li>`).join('')}</ul>${selMore?'<p class="device-status">Hay más modelos: escribe un poco más para encontrar el tuyo.</p>':''}`:'';
    const idle=!selFamily&&selQuery.replace(/\s/g,'').length<2;
    const status=selError?e(selError):idle?'Escribe tu modelo o toca un tipo de equipo para ver la lista.':selBusy?'Buscando…':selGroups.length?`${selGroups.length} ${selGroups.length===1?'modelo encontrado':'modelos encontrados'}.`:'';
    const empty=!selBusy&&!selError&&!idle&&!selGroups.length;
    return `${list}<p class="device-status" id="device-status" role="status">${status}</p>${empty?'<p class="device-empty">No encontramos ese modelo. Prueba con otro nombre, por ejemplo “iPhone 13” o “MacBook Air M1”.</p>':''}<button type="button" class="device-manual-link" data-device-manual>¿No aparece tu equipo? Descríbelo y un asesor lo valora</button>`;
  }
  function modelSearch(families:string[]){
    return `<section class="device-search" aria-label="Busca tu equipo"><label class="device-search-field" for="device-q">${stepLabel(1,'¿Qué modelo tienes?')}<span class="device-search-box"><i data-lucide="search" aria-hidden="true"></i><input id="device-q" name="modelo_busqueda" type="search" enterkeyhint="search" autocomplete="off" spellcheck="false" maxlength="100" placeholder="Ej. iPhone 13, iPad Air, MacBook Air M2" value="${e(selQuery)}" aria-controls="device-results-region" aria-describedby="device-status" ${busy?'disabled':''}></span></label><div class="device-family-chips" role="group" aria-label="Filtrar por tipo de equipo">${['',...families].map(f=>`<button type="button" class="device-chip" data-device-family="${e(f)}" aria-pressed="${selFamily===f}">${f?`<i data-lucide="${familyIcon(f)}" aria-hidden="true"></i>`:''}${e(f?familyLabel(f):'Todos')}</button>`).join('')}</div><div id="device-results-region" data-device-results>${resultsHtml()}</div></section>`;
  }
  function selectedModel(){
    const g=selection!;
    return `<div class="device-picked">${stepLabel(1,'Tu modelo')}<div class="device-picked-card"><span class="device-icon"><i data-lucide="${familyIcon(g.familia)}"></i></span><span class="device-result-text"><strong>${e(g.name)}</strong><small>${e([g.marca,familyLabel(g.familia),g.tag].filter(Boolean).join(' · '))}</small></span><button type="button" class="device-change" data-device-reset ${busy?'disabled':''}>Cambiar</button></div></div>`;
  }
  /** Raya con bolitas: se arrastra (range nativo, accesible con teclado) o se toca cada opción. */
  function memorySlider(name:string,n:number,label:string,options:string[],note=''){
    const value=String(draft[name]||''),index=options.indexOf(value),only=options.length===1;
    if(only&&!value){draft[name]=options[0];}
    const current=only?0:index,set=current>=0;
    const pos=options.length>1&&set?current/(options.length-1)*100:0;
    return `<fieldset class="memory-slider ${set?'':'is-unset'} ${only?'is-single':''}" data-memory-field="${name}" style="--fill:${pos}%"><legend>${stepLabel(n,label)}<output data-memory-output>${e(set?options[current]:'Elige una opción')}</output></legend>${only?`<p class="memory-single"><i data-lucide="${name==='ram'?'memory-stick':'hard-drive'}" aria-hidden="true"></i>${name==='ram'?'Este modelo viene con':'Este modelo solo existe en'} <strong>${e(options[0])}</strong>.</p>`:`<div class="memory-track"><span class="memory-rail" aria-hidden="true"><span class="memory-rail-fill"></span></span><input type="range" class="memory-range" min="0" max="${options.length-1}" step="1" value="${set?current:0}" data-memory="${name}" data-options="${e(JSON.stringify(options))}" aria-label="${e(label)}" aria-valuetext="${e(set?options[current]:'Sin elegir')}" ${busy?'disabled':''}><div class="memory-stops">${options.map((o,k)=>`<button type="button" class="memory-stop ${set&&k<=current?'is-filled':''} ${k===current?'is-current':''}" data-memory-pick="${name}" data-value="${e(o)}" tabindex="-1" aria-hidden="true" style="--at:${options.length>1?k/(options.length-1)*100:0}%"><span class="memory-dot"></span><span class="memory-label">${e(o)}</span></button>`).join('')}</div></div>`}<input type="hidden" name="${name}" value="${e(only?options[0]:value)}">${note?`<p class="quote-help">${note}</p>`:''}</fieldset>`;
  }
  function variantFields(family:{ram?:boolean;procesador?:boolean}){
    // Con modelo del catálogo solo se pregunta lo que de verdad cambia entre sus versiones.
    const g=selection;let n=2,html='';
    const caps=g?capacityOptions(g):genericCapacities;
    if(caps.length)html+=memorySlider('capacidad',n++,'Almacenamiento',caps,g?'':'Lo encuentras en Ajustes → General → Información.');
    if(family.ram){const rams=g?ramOptions(g,String(draft.capacidad||'')):genericRam;if(rams.length)html+=memorySlider('ram',n++,'Memoria RAM',rams);}
    const configs=g&&draft.capacidad?configurationOptions(g,String(draft.capacidad),String(draft.ram||'')):[];
    if(configs.length>1)html+=`<fieldset class="device-config"><legend>${stepLabel(n++,'Configuración')}</legend><div class="device-config-options">${configs.map(c=>`<label class="device-config-option"><input type="radio" name="configuracion" value="${e(c)}" ${draft.configuracion===c?'checked':''} required><span>${e(c)}</span></label>`).join('')}</div></fieldset>`;
    if(family.procesador&&!g)html+=`<div class="device-processor">${field('procesador','Procesador','text','required maxlength="100"','Ejemplo: Intel Core i5 o AMD Ryzen 5.')}</div>`;
    return html+`<div class="device-condition">${stepLabel(n,'¿En qué estado está?')}${conditionPicker()}</div>`;
  }
  /** Lo que falta elegir antes de cotizar; con catálogo, solo cuando hay más de una opción. */
  function missingChoice(){
    const family=service.config().familias[draft.familia]||{};
    if(!manual&&!selection)return 'Busca y elige el modelo de tu equipo.';
    const caps=selection?capacityOptions(selection):genericCapacities;
    if(caps.length>1&&!draft.capacidad)return 'Elige el almacenamiento de tu equipo.';
    const rams=family.ram?(selection?ramOptions(selection,String(draft.capacidad||'')):genericRam):[];
    if(rams.length>1&&!draft.ram)return 'Elige la memoria RAM de tu equipo.';
    return '';
  }
  function manualFields(families:string[]){
    const c=service.config(),family=c.familias[draft.familia];
    return `<div class="device-manual"><div class="device-manual-head"><p>Cuéntanos qué equipo es y un asesor de STACK lo valora.</p><button type="button" class="device-change" data-device-search-again>Volver a buscar</button></div>${select('familia','Tipo de equipo',families)}${family?`${field('modelo','Modelo','text','required maxlength="200"',`Ejemplo: ${e(family.modelos[0]||'nombre de tu modelo')}`)}${family.marcas.length===1?`<input type="hidden" name="marca" value="${e(family.marcas[0])}">`:select('marca','Marca',family.marcas)}${variantFields(family)}`:''}</div>`;
  }
  function deviceFields(){
    const c=service.config(),families=Object.keys(c.familias).filter(f=>customerEquipmentFamilies.includes(f));
    if(manual)return manualFields(families);
    if(!selection)return modelSearch(families);
    return `${selectedModel()}<div class="device-unlocked">${variantFields(c.familias[selection.familia]||{})}</div>`;
  }
  function updateResults(){const host=root.querySelector('[data-device-results]');if(!host)return;host.innerHTML=resultsHtml();(window as unknown as { lucide?: { createIcons: () => void } }).lucide?.createIcons();}
  async function runSearch(){
    const query=selQuery.trim(),version=++searchVersion;
    if(!selFamily&&query.replace(/\s/g,'').length<2){selGroups=[];selMore=false;selError='';selBusy=false;updateResults();return;}
    selBusy=true;selError='';updateResults();
    try{const result=await service.modelCatalog(query,selFamily);if(version!==searchVersion)return;selGroups=result.groups;selMore=result.more;}
    catch(err){if(version===searchVersion){selGroups=[];selError=errorMessage(err);}}
    finally{if(version===searchVersion){selBusy=false;updateResults();}}
  }
  function applyVariant(){
    if(!selection)return;
    const family=service.config().familias[selection.familia]||{};
    const caps=capacityOptions(selection);if(draft.capacidad&&!caps.includes(draft.capacidad))delete draft.capacidad;
    if(caps.length===1)draft.capacidad=caps[0];
    const rams=family.ram?ramOptions(selection,String(draft.capacidad||'')):[];if(draft.ram&&!rams.includes(draft.ram))delete draft.ram;
    if(rams.length===1)draft.ram=rams[0];
    const v=pickVariantForGrade(selection,String(draft.capacidad||''),String(draft.ram||''),String(draft.configuracion||''),String(draft.clasificacion||''))||selection.variants[0];
    if(v){draft.modelo=customerModelName(v);draft.marca=v.marca;draft.familia=v.familia;draft.box_id=v.box_id;if(!caps.length)draft.capacidad='';}
    estimate=null;save();
  }
  function chooseModel(g:ModelGroup){
    selection={...g,variants:[...g.variants]};const first=g.variants[0];
    for(const k of ['box_id','capacidad','ram','procesador','configuracion'])delete draft[k];
    draft.familia=first.familia;draft.marca=first.marca;draft.modelo=customerModelName(first);
    applyVariant();render();
    const next=root.querySelector<HTMLElement>('.device-unlocked');
    next?.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
    (root.querySelector<HTMLElement>('.memory-range')||root.querySelector<HTMLElement>('.device-condition input'))?.focus({preventScroll:true});
  }
  function setMemory(name:string,value:string,full=true){
    draft[name]=value;if(name==='capacidad')delete draft.configuracion;applyVariant();
    if(full){const keep=(document.activeElement as HTMLElement|null)?.dataset?.memory===name;render();if(keep)root.querySelector<HTMLElement>(`[data-memory="${name}"]`)?.focus({preventScroll:true});return;}
    const fieldset=root.querySelector<HTMLElement>(`[data-memory-field="${name}"]`);if(!fieldset)return;
    const range=fieldset.querySelector<HTMLInputElement>('[data-memory]'),options:string[]=range?JSON.parse(range.dataset.options||'[]'):[],index=options.indexOf(value);
    fieldset.classList.remove('is-unset');fieldset.style.setProperty('--fill',`${options.length>1?index/(options.length-1)*100:0}%`);
    fieldset.querySelector('[data-memory-output]')!.textContent=value;(fieldset.querySelector(`input[type=hidden][name="${name}"]`) as HTMLInputElement).value=value;
    range?.setAttribute('aria-valuetext',value);
    fieldset.querySelectorAll<HTMLElement>('.memory-stop').forEach((b,k)=>{b.classList.toggle('is-filled',k<=index);b.classList.toggle('is-current',k===index);});
    updateOfferTeaser();
  }

  // Paso 1: la oferta se ve bloqueada y se "desbloquea" al completar los datos; la cifra real solo aparece en el paso 2.
  function offerChecklist():{label:string;done:boolean}[]{
    if(purchase)return [];
    const list:{label:string;done:boolean}[]=[];
    if(isTrade())list.push({label:'Equipo de STACK',done:!!draft.inventario_id});
    if(manual)return [...list,{label:'Tipo de equipo',done:!!draft.familia},{label:'Modelo',done:!!String(draft.modelo||'').trim()},{label:'Estado',done:!!draft.clasificacion}];
    list.push({label:'Modelo',done:!!selection});
    if(selection){
      const family=service.config().familias[selection.familia]||{};
      if(capacityOptions(selection).length>1)list.push({label:'Almacenamiento',done:!!draft.capacidad});
      if(family.ram&&ramOptions(selection,String(draft.capacidad||'')).length>1)list.push({label:'Memoria RAM',done:!!draft.ram});
      if(draft.capacidad&&configurationOptions(selection,String(draft.capacidad),String(draft.ram||'')).length>1)list.push({label:'Configuración',done:!!draft.configuracion});
    }else list.push({label:'Almacenamiento',done:false});
    list.push({label:'Estado',done:!!draft.clasificacion});
    return list;
  }
  const lockIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
  const unlockIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/></svg>';
  const checkIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
  function teaserState(){
    const list=offerChecklist(),missing=list.filter(i=>!i.done).length,ready=missing===0;
    const status=ready?(manual?'Listo. Un asesor valora tu equipo en la visita.':'Tu oferta está lista.'):`Te ${missing===1?'falta 1 dato':`faltan ${missing} datos`} para verla.`;
    return {list,missing,ready,status,label:manual?'Continuar':'Ver mi oferta',eyebrow:isTrade()?'TU EQUIPO A CUENTA':'TU OFERTA'};
  }
  let teaserWasReady=false;
  function offerTeaser(){
    const t=teaserState(),arrow='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>';
    const amount=manual?`<p class="offer-teaser-manual">Lo valora un asesor de STACK al revisar tu equipo.</p>`:`<div class="offer-teaser-amount" aria-hidden="true"><span class="offer-teaser-blur">$8,450</span><span class="offer-teaser-lock">${t.ready?unlockIcon:lockIcon}</span></div>`;
    return `<aside class="offer-teaser${t.ready?' is-ready':''}" aria-labelledby="offer-teaser-title" data-offer-teaser><p class="offer-teaser-eyebrow" id="offer-teaser-title">${t.eyebrow}</p>${amount}<p class="offer-teaser-status" role="status">${e(t.status)}</p><ol class="offer-teaser-meter" aria-hidden="true">${t.list.map(i=>`<li class="${i.done?'is-done':''}"></li>`).join('')}</ol><ul class="offer-teaser-list">${t.list.map(i=>`<li class="${i.done?'is-done':''}"><span class="offer-teaser-check">${i.done?checkIcon:''}</span>${e(i.label)}<span class="sr-only">${i.done?': listo':': pendiente'}</span></li>`).join('')}</ul>${error?`<p class="offer-teaser-error" role="alert">${e(error)}</p>`:''}<button class="primary offer-teaser-cta" form="customer-form" ${busy?'disabled':''}>${busy?'Un momento…':`${t.label}${arrow}`}</button><p class="offer-teaser-note">Sin compromiso. Todavía no envías tus datos.</p></aside>`;
  }
  function offerMini(){
    const t=teaserState();
    // En celular es la pieza más visible del paso: tocarla también envía, igual que el botón.
    const status=t.ready&&!manual?'¡Tu oferta está lista!':t.status,hint=t.ready?(manual?'Toca para continuar':'Toca para verla'):'Complétalos y la desbloqueas';
    return `<button type="submit" class="offer-mini${t.ready?' is-ready':''}" data-offer-mini tabindex="-1" aria-hidden="true" ${busy?'disabled':''}>${manual?'':`<span class="offer-mini-amount"><span class="offer-teaser-blur">$8,450</span><span class="offer-mini-lock">${t.ready?unlockIcon:lockIcon}</span></span>`}<span class="offer-mini-text"><small>${t.eyebrow}</small><strong>${e(status)}</strong><span class="offer-mini-meter">${t.list.map(i=>`<i class="${i.done?'is-done':''}"></i>`).join('')}</span><em>${hint}</em></span></button>`;
  }
  function updateOfferTeaser(){
    if(step!==1||purchase||feedback)return;
    const ready=teaserState().ready,teaser=root.querySelector('[data-offer-teaser]'),mini=root.querySelector('[data-offer-mini]');
    if(teaser)teaser.outerHTML=offerTeaser();if(mini)mini.outerHTML=offerMini();
    const primary=root.querySelector<HTMLButtonElement>('#customer-form .quote-actions .primary');if(primary&&!busy)primary.textContent=teaserState().label;
    if(ready&&!teaserWasReady&&!matchMedia('(prefers-reduced-motion: reduce)').matches)root.querySelectorAll('[data-offer-teaser],[data-offer-mini]').forEach(n=>n.classList.add('just-ready'));
    teaserWasReady=ready;
  }
  function exchangeBanner(){
    const item=inventory.find(i=>i.id===draft.inventario_id),mine=customerEquipmentView(draft).label;
    return `<div class="trade-exchange" role="group" aria-label="Resumen de tu intercambio"><div class="tx-side"><small>Entregas</small><strong>${mine?e(mine):'Tu equipo actual'}</strong></div><span class="tx-arrow" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8h17m-4-4 4 4-4 4M21 16H4m4-4-4 4 4 4"/></svg></span><div class="tx-side tx-next"><small>Recibes</small><strong>${item?e(item.modelo):'Tu próximo equipo'}</strong>${item?`<span>${C.money(item.precio_publicacion)} MXN</span>`:''}</div></div>`;
  }
  const conditionLabel=(g:string)=>({A:'A · Excelente',B:'B · Buena',C:'C · Con desgaste'} as Record<string,string>)[g]||g||'';
  function equipment(){
    if(purchase)return `<h1 id="quote-heading" tabindex="-1">Tu próximo equipo.</h1><p class="quote-intro">Revisa tu selección y elige cuándo te gustaría visitarnos.</p>${selectedEquipment()}<form id="customer-form">${buttons('Elegir mi visita',false)}</form>`;
    teaserWasReady=teaserState().ready;
    return `<h1 id="quote-heading" tabindex="-1">${isTrade()?'Tu próximo equipo empieza aquí.':'Cuéntanos qué equipo tienes.'}</h1><p class="quote-intro">${isTrade()?'Elige el que quieres y dinos cuál entregas a cuenta. Al terminar verás cuánto vale el tuyo.':'Tres datos y verás cuánto te ofrecemos por tu equipo.'}</p><div class="offer-layout"><form id="customer-form">${isTrade()?`<fieldset class="quote-group"><legend>Equipo de STACK</legend>${picker()}</fieldset>`:''}<fieldset class="quote-group"><legend>${isTrade()?'Equipo que entregas':'Equipo que quieres vender'}</legend>${deviceFields()}<p class="quote-help device-review-note">${['Juegos','Accesorios'].includes(draft.familia)?'El funcionamiento, la edición, la compatibilidad y los accesorios se revisan en persona.':'La batería, el funcionamiento y los accesorios se revisan en persona.'} El estimado está sujeto a esa revisión.</p></fieldset>${buttons(teaserState().label,false).replace('<div class="quote-actions">',`<div class="quote-actions">${offerMini()}`)}</form>${offerTeaser()}</div>`;
  }
  function selectedEquipment(){
    const item=purchase||inventory.find(i=>i.id===draft.inventario_id);
    return `${item?productPreview(item,service.config()):''}${!purchase?`<div class="visit-own-device"><span>${isTrade()?'Tu equipo a cuenta':'Tu equipo'}</span><strong>${e(customerEquipmentView(draft).label)}</strong><small>${e(conditionLabel(draft.clasificacion))}</small></div><button type="button" class="quote-edit" data-change-device>Cambiar equipo o condición</button>`:''}`;
  }
  function offerSummary(){return purchase?`<div class="quote-mini-summary"><strong>${e(purchase.modelo)}</strong><span>${C.money(purchase.precio_publicacion)} MXN</span></div>`:estimate?.monto_oferta_preliminar?`<div class="quote-estimate compact-estimate"><span>Oferta preliminar por tu equipo</span><strong>${C.money(estimate.monto_oferta_preliminar)} <small>MXN</small></strong><p>El monto final se confirma después de revisar el equipo. Todavía no has enviado una solicitud.</p></div>`:'<aside class="quote-mini-summary"><strong>Valor por confirmar en la revisión</strong><p>Un asesor de STACK te ayudará a valorar este producto.</p></aside>';}
  function feedbackForm(){
    return `<h1 id="quote-heading" tabindex="-1">Cuéntanos qué esperabas.</h1><p class="quote-intro">Tu opinión es opcional. Esto no envía una solicitud de cita ni tus datos de contacto.</p><form id="customer-feedback"><div class="quote-fields">${select('motivo_rechazo','¿Qué no te funcionó?',['Monto de oferta','Forma de pago','Lugar de entrega','Otro'],false)}${field('monto_esperado','¿Cuánto esperabas recibir?','number','min="0" max="1000000"')}${select('tiene_oferta_externa','¿Tienes otra oferta?',['Sí','No'],false)}${draft.tiene_oferta_externa==='Sí'?select('fuente_oferta_externa','¿Dónde la recibiste?',['Otra tienda','Casa de empeño','Venta entre particulares','Otra plataforma','Otro'],false):''}</div><div class="quote-actions"><button type="button" class="secondary" data-resume>Seguir con mi solicitud</button><button class="primary">Guardar opinión y salir</button></div></form>`;
  }
  function contactFields(){
    return `<div class="visit-contact"><h2>Tus datos</h2><div class="quote-fields">${field('nombre','Tu nombre','text','required maxlength="100" autocomplete="name"')}${field('whatsapp','WhatsApp','tel','required maxlength="22" autocomplete="tel" inputmode="tel" pattern="[+0-9&#32;\\(\\)\\-]{10,22}"')}</div><label class="quote-check"><input name="consentimiento" type="checkbox" required ${busy?'disabled':''} ${draft.consentimiento?'checked':''}><span>Acepto el <a href="#privacidad" target="_blank" rel="noopener">aviso de privacidad y las condiciones</a>.</span></label></div>`;
  }
  /** Cifras de la oferta con el ajuste del lugar elegido; null si no hay monto que mostrar. */
  function offerFigures(){
    if(purchase||!estimate?.monto_oferta_preliminar)return null;
    const c=service.config(),base=Number(estimate.monto_oferta_preliminar),adjustment=place==='Tienda STACK'?0:Number(c.ajuste_plaza),total=base-adjustment,item=inventory.find(i=>i.id===draft.inventario_id),trade=draft.preferencia==='Trade-In'&&item?item:null;
    return {c,base,adjustment,total,trade,difference:trade?C.diferencia(total,trade.precio_publicacion,c.bonificacion_trade_in):0};
  }
  function amounts(){
    const f=offerFigures();if(!f)return '';
    const {c,base,adjustment,total,trade,difference}=f;
    if(total<=0)return `<aside class="quote-mini-summary"><strong>Valor por confirmar</strong><p>${advisorMessage} Puedes elegir Tienda STACK para consultar el estimado sin ajuste por entrega.</p></aside>`;
    const row=(label:string,value:number)=>`<div><dt>${label}</dt><dd>${C.money(value)} MXN</dd></div>`;
    const note=`${adjustment?`Incluye ajuste por entrega en ${e(place)} · `:''}Montos preliminares: se confirman al revisar tu equipo.`;
    const hero=trade?tradeHero(trade,total,difference,note):`<div class="offer-hero"><p class="offer-hero-label">Te ofrecemos</p><p class="offer-hero-amount">${C.money(total)}<small>MXN</small></p><p class="offer-hero-note">${note}</p></div>`;
    return `${hero}<details class="visit-calculation"><summary>Ver cálculo de la oferta</summary><dl>${row('Oferta base',base)}${row('Ajuste por entrega',-adjustment)}${trade&&Number(c.bonificacion_trade_in)>0?row(`Bonificación Trade-In (${c.bonificacion_trade_in}%)`,total*Number(c.bonificacion_trade_in)/100):''}</dl></details>`;
  }
  /** Trade-In: el resultado (qué recibes y qué pagas) va primero; la cuenta que lo explica, debajo. */
  function tradeHero(item:DataRecord,credit:number,difference:number,note:string){
    const mine=customerEquipmentView(draft).label||'Tu equipo',price=Number(item.precio_publicacion),amount=Math.abs(difference),bonus=Math.round((price-difference-credit)*100)/100;
    const outcome=difference<0
      ?`<p class="trade-outcome-kicker">Recibes</p><p class="trade-outcome-item">${e(item.modelo)}</p><p class="trade-outcome-plus">y además</p><p class="offer-hero-amount">${C.money(amount)}<small>MXN</small></p><p class="trade-outcome-sub">a tu favor</p>`
      :difference===0
        ?`<p class="trade-outcome-kicker">Recibes</p><p class="trade-outcome-item">${e(item.modelo)}</p><p class="trade-outcome-sub">sin pagar diferencia</p>`
        :`<p class="trade-outcome-kicker">Te llevas</p><p class="trade-outcome-item">${e(item.modelo)}</p><p class="trade-outcome-plus">pagando solo</p><p class="offer-hero-amount">${C.money(amount)}<small>MXN</small></p>`;
    const line=(label:string,value:string,cls='')=>`<div${cls?` class="${cls}"`:''}><dt>${label}</dt><dd>${value}</dd></div>`;
    return `<div class="offer-hero is-trade ${difference<0?'is-favor':'is-pay'}"><p class="offer-hero-label">Tu intercambio</p>${outcome}<dl class="trade-equation">${line(`Tu ${e(mine)} vale`,C.money(credit))}${bonus>0?line('Bonificación Trade-In',`+${C.money(bonus)}`):''}${line(`${e(item.modelo)} cuesta`,`−${C.money(price)}`)}${line(difference<0?'Te damos':difference>0?'Pagas':'Diferencia',C.money(amount),'is-total')}</dl><p class="offer-hero-note">${note}</p></div>`;
  }
  /** Barra fija en celular: la oferta acompaña al cliente mientras elige día y deja sus datos. */
  function offerSticky(){
    const f=offerFigures();if(!f||f.total<=0)return '';
    if(f.trade){const favor=f.difference<0,amount=Math.abs(f.difference);return f.difference===0?`<p class="offer-sticky-label">Recibes<small>${e(f.trade.modelo)} · sin pagar diferencia</small></p>`:`<p class="offer-sticky-label">${favor?'Recibes':'Pagas solo'}<small>${favor?`${e(f.trade.modelo)} y además`:`y te llevas ${e(f.trade.modelo)}`}</small></p><p class="offer-sticky-amount">${favor?'+':''}${C.money(amount)}<small>MXN</small></p>`;}
    return `<p class="offer-sticky-label">Te ofrecemos<small>Oferta preliminar</small></p><p class="offer-sticky-amount">${C.money(f.total)}<small>MXN</small></p>`;
  }
  function purchaseAlternative(){
    if(purchase||draft.preferencia!=='Trade-In'||!draft.inventario_id)return '';
    const item=inventory.find(i=>i.id===draft.inventario_id);if(!item)return '';
    return `<div class="trade-purchase-alternative"><button type="button" class="secondary purchase-only-button" data-purchase-only>Solo comprar el dispositivo</button><small>Precio completo: ${C.money(item.precio_publicacion)} MXN, sin entregar tu equipo.</small></div>`;
  }
  function agenda(){
    const c=service.config();return `<h1 id="quote-heading" tabindex="-1">Tu visita, en un vistazo.</h1><p class="quote-intro">Elige un horario estimado. STACK te contactará para confirmarlo o acordar un cambio.</p><form id="customer-form" class="visit-layout"><div class="offer-sticky" data-offer-sticky aria-hidden="true">${offerSticky()}</div><section class="visit-schedule" aria-label="Fecha y horario"><div class="quote-fields"><label class="quote-field">Lugar<select name="lugar" required ${busy&&!availabilityBusy?'disabled':''}>${c.lugares.map(v=>`<option value="${e(v)}" ${place===v?'selected':''}>${e(v)}</option>`).join('')}</select></label>${purchase||isTrade()?'':select('preferencia','¿Cómo quieres recibir el valor?',['Efectivo','Transferencia','Trade-In'])}</div><div class="visit-select-target">${!purchase&&draft.preferencia==='Trade-In'&&!draft.inventario_id?picker():''}</div><div class="visit-calendar-layout">${calendar()}</div><p class="quote-help visit-address">${place==='Tienda STACK'?e(c.direccion||'STACK confirmará la dirección antes de tu visita.'):e(place)} · ${c.duracion_cita} minutos aproximadamente.</p></section><aside class="visit-summary" aria-label="Tu equipo y oferta"><div data-offer-calculation>${purchase?'':estimate?.monto_oferta_preliminar?amounts():offerSummary()}</div><div data-selected-equipment>${selectedEquipment()}</div><div data-trade-alternative>${purchaseAlternative()}</div>${contactFields()}<p class="visit-confirmation-note">Horario y disponibilidad sujetos a confirmación. ${purchase?'La compra se acuerda con STACK.':estimate?.monto_oferta_preliminar?'Oferta preliminar sujeta a revisión presencial, válida por 24 horas desde el envío.':'Un asesor de STACK confirmará la valoración después de revisar tu producto.'}</p>${buttons('Solicitar mi visita')} ${!purchase&&estimate?.monto_oferta_preliminar?'<button type="button" class="quote-edit" data-feedback>El estimado no me funciona</button>':''}</aside></form>`;
  }
  function updateAgenda(){
    if(step!==4||!root.querySelector('.visit-layout')){render();return;}
    const active=document.activeElement as HTMLElement|null;
    const focusAttribute=active&&root.querySelector('.visit-calendar-layout')?.contains(active)?['data-cal-day','data-cal-slot','data-first-slot','data-cal-month'].find(a=>active.hasAttribute(a)):undefined;
    const focusValue=focusAttribute?active?.getAttribute(focusAttribute):null;
    const replace=(selector:string,html:string)=>{const node=root.querySelector<HTMLElement>(selector);if(node)node.innerHTML=html;};
    replace('.visit-calendar-layout',calendar());
    replace('[data-selected-equipment]',selectedEquipment());
    replace('[data-offer-calculation]',purchase?'':estimate?.monto_oferta_preliminar?amounts():offerSummary());
    replace('[data-trade-alternative]',purchaseAlternative());
    replace('[data-offer-sticky]',offerSticky());
    replace('.visit-select-target',!purchase&&draft.preferencia==='Trade-In'&&!draft.inventario_id?picker():'');
    const address=root.querySelector<HTMLElement>('.visit-address');if(address)address.textContent=`${place==='Tienda STACK'?service.config().direccion||'STACK confirmará la dirección antes de tu visita.':place} · ${service.config().duracion_cita} minutos aproximadamente.`;
    if(focusAttribute)[...root.querySelectorAll<HTMLElement>(`[${focusAttribute}="${focusValue||''}"]:not(:disabled)`)].find(n=>n.offsetParent!==null)?.focus({preventScroll:true});
    centerDayStrip();watchOfferHero();
    const message=root.querySelector<HTMLElement>('.quote-content>.form-error');if(message)message.textContent=error;
    const submit=root.querySelector<HTMLButtonElement>('#customer-form .quote-actions .primary');if(submit)submit.disabled=busy;
  }
  type ViewTransitionDocument = Document & { startViewTransition?: (update: () => void) => { finished: Promise<void> } };
  function swap(update:()=>void,direction:number){
    const doc=document as ViewTransitionDocument;
    if(!doc.startViewTransition||matchMedia('(prefers-reduced-motion: reduce)').matches||document.body.dataset.input==='keyboard'||document.hidden)return false;
    root.classList.add('vt-active');document.documentElement.dataset.quoteDir=direction>0?'forward':'back';
    const transition=doc.startViewTransition(update);
    transition.finished.catch(()=>{}).finally(()=>{root.classList.remove('vt-active');delete document.documentElement.dataset.quoteDir;});
    return true;
  }
  function render(previous=step,entering=false,forced=0){
    if(signal.aborted)return;const phases=[['1','Tu equipo'],['4','Tu visita']];
    const html=()=>`<div class="quote-wrap customer-guided two-step ${step===4?'is-visit':''} ${step===1&&!purchase&&!feedback?'has-teaser':''} ${purchase?'is-purchase':isTrade()?'is-trade':''}"><a class="quote-exit" href="#equipos">← Volver al catálogo</a><div class="quote-topline"><p class="eyebrow">${purchase?'COMPRAR UN EQUIPO':isTrade()?'TRADE IN · INTERCAMBIO':'VENDER MI EQUIPO'}</p><span>Paso ${step===1?1:2} de 2</span></div><ol class="quote-progress">${phases.map(([value,label])=>`<li class="${Number(value)<=step?'reached':''}" ${Number(value)===step?'aria-current="step"':''}><span>${label}</span></li>`).join('')}</ol>${restored?'<p class="quote-resume" role="status">Recuperamos tu avance en esta pestaña. Revisa tus datos y vuelve a aceptar el aviso antes de enviar. <button type="button" data-restart>Empezar de nuevo</button></p>':''}<div class="quote-content">${feedback?feedbackForm():step===1?equipment():agenda()}<p class="form-error" role="alert">${e(error)}</p></div><p class="quote-session-note">${storageAvailable?'Tu avance se conserva en esta pestaña durante 24 horas.':'Tu avance se conserva mientras mantengas esta página abierta.'} La solicitud se envía al completar el último paso.${service.mode()==='local'?' Vista de prueba: no se envía a STACK.':service.config().version_privacidad.startsWith('mock-')?' (ESTO ES UN MOCK) · Entorno de prueba sin validez comercial.':''}</p></div>`;
    const direction=forced||(previous!==step?(step>previous?1:-1):0);
    const apply=()=>{
      const focused=document.activeElement as HTMLInputElement|null,name=!direction&&focused&&root.contains(focused)?focused.name:null;
      const caret=name&&focused?.tagName==='INPUT'?{start:focused.selectionStart,end:focused.selectionEnd}:null;
      root.innerHTML=html();
      if(name){const next=[...root.querySelectorAll<HTMLInputElement>('[name]')].find(input=>input.name===name);next?.focus({preventScroll:true});if(next&&caret?.start!=null&&caret.end!=null&&next.tagName==='INPUT')try{next.setSelectionRange(caret.start,caret.end);}catch{/* Non-text controls do not have a caret. */}}
      (window as unknown as { lucide?: { createIcons: () => void } }).lucide?.createIcons();
      if(direction){root.querySelector<HTMLElement>('#quote-heading')?.focus({preventScroll:true});window.scrollTo({top:0,behavior:'instant'});}
    };
    if(direction&&!entering&&!root.hidden&&swap(apply,direction))return;
    apply();
    if(previous!==step)motion.quoteStep(root.querySelector('.quote-content'),step>previous?1:-1);
  }
  function showQuote(){document.body.classList.remove('dashboard-mode');for(const id of ['page','product-page','admin-page','legal-page','request-page'])document.getElementById(id)!.hidden=true;root.hidden=false;}
  function go(next:number){const entering=root.hidden;const previous=step;step=next;error='';save();showQuote();render(previous,entering);if(location.hash!==`#cotizar/${step}`)history.pushState(null,'',`#cotizar/${step}`);protectPrivateView(false);root.querySelector<HTMLElement>('#quote-heading')?.focus({preventScroll:true});window.scrollTo({top:0,behavior:'instant'});if(entering)motion.formEntrance(root);}
  function capture(form:HTMLFormElement){new FormData(form).forEach((value,key)=>{if(typeof value==='string'&&key!=='modelo_busqueda')draft[key]=value;});if(form.elements.namedItem('consentimiento'))draft.consentimiento=(form.elements.namedItem('consentimiento') as HTMLInputElement).checked;}
  const monthKey=(m:string)=>`${place}|${m}`;
  const monthCache=new Map<string,Record<string,string[]>>();
  let month='',picked=false;
  const shiftMonth=(m:string,delta:number)=>{const [y,mo]=m.split('-').map(Number),d=new Date(Date.UTC(y,mo-1+delta,1));return `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,'0')}`;};
  const monthDays=(m:string)=>{const [y,mo]=m.split('-').map(Number);return new Date(Date.UTC(y,mo,0)).getUTCDate();};
  const MAX_MONTHS_AHEAD=3;
  async function fetchMonth(m:string){
    const cached=monthCache.get(monthKey(m));if(cached)return cached;
    const first=`${m}-01`,last=`${m}-${String(monthDays(m)).padStart(2,'0')}`,today=mexicoDate(),from=first>today?first:today;
    const map=from>last?{}:await service.availabilityRange(from,last,place);
    monthCache.set(monthKey(m),map);return map;
  }
  function calendar(){
    const c=service.config(),today=mexicoDate(),current=today.slice(0,7),m=month||(date||today).slice(0,7),map=monthCache.get(monthKey(m))||{};
    const [y,mo]=m.split('-').map(Number),offset=(new Date(Date.UTC(y,mo-1,1)).getUTCDay()+6)%7,total=monthDays(m);
    const label=new Intl.DateTimeFormat('es-MX',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(Date.UTC(y,mo-1,1)));
    const canPrev=m>current,canNext=m<shiftMonth(current,MAX_MONTHS_AHEAD);
    const cells=[...Array(offset).fill('<span class="cal-day is-empty" aria-hidden="true"></span>'),...Array.from({length:total},(_,i)=>{
      const day=`${m}-${String(i+1).padStart(2,'0')}`,dow=new Date(`${day}T12:00:00-06:00`).getUTCDay(),open=c.dias_abiertos.includes(dow),free=map[day]||[];
      const state=day<today?'past':!open?'closed':free.length?'free':'full',selected=day===date;
      const text=state==='free'?`${free.length} horario${free.length===1?'':'s'} libre${free.length===1?'':'s'}`:state==='full'?'sin horarios libres':state==='closed'?'sin atención':'fecha pasada';
      return `<button type="button" class="cal-day is-${state}${selected?' is-selected':''}" data-cal-day="${day}" ${state==='free'?'':'disabled'} aria-pressed="${selected}" aria-label="${i+1} de ${label}, ${text}"><span>${i+1}</span>${state==='free'?`<i aria-hidden="true">${free.length}</i>`:''}</button>`;
    })].join('');
    // Celular: tira horizontal con los días que quedan del mes (sin los días sin atención).
    const weekday=new Intl.DateTimeFormat('es-MX',{weekday:'short',timeZone:'UTC'});
    const chips=Array.from({length:total},(_,i)=>`${m}-${String(i+1).padStart(2,'0')}`).filter(day=>day>=today&&c.dias_abiertos.includes(new Date(`${day}T12:00:00-06:00`).getUTCDay())).map(day=>{
      const free=map[day]||[],state=free.length?'free':'full',selected=day===date,n=Number(day.slice(8)),wd=weekday.format(new Date(`${day}T12:00:00Z`)).replace('.','');
      return `<button type="button" class="cal-chip is-${state}${selected?' is-selected':''}" data-cal-day="${day}" ${state==='free'?'':'disabled'} aria-pressed="${selected}" aria-label="${wd} ${n} de ${label}, ${state==='free'?`${free.length} horario${free.length===1?'':'s'} libre${free.length===1?'':'s'}`:'sin horarios libres'}"><small>${e(wd)}</small><strong>${n}</strong><i>${state==='free'?`${free.length} libre${free.length===1?'':'s'}`:'Lleno'}</i></button>`;
    }).join('');
    const strip=`<div class="cal-strip" role="group" aria-label="Días de ${e(label)}">${chips||'<p class="quote-help">No quedan días con atención este mes. Usa la flecha para ver el siguiente.</p>'}</div>`;
    const slotsFor=date&&date.startsWith(m)?(map[date]||[]):null;
    const heading=date?new Intl.DateTimeFormat('es-MX',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'}).format(new Date(`${date}T12:00:00Z`)):'';
    const times=slotsFor===null?(date&&!busy?'':''):c.horarios.map((t:string)=>slotsFor.includes(t)
      ?`<button type="button" class="cal-slot${draft.horario===t?' is-selected':''}" data-cal-slot="${t}" aria-pressed="${draft.horario===t}">${t}</button>`
      :`<button type="button" class="cal-slot is-blocked" disabled title="No disponible"><span>${t}</span></button>`).join('');
    const slotsPanel=date&&slotsFor!==null?`<div class="cal-slots" aria-live="polite"><h3>Horario estimado · <span>${e(heading)}</span></h3><div class="cal-slot-grid">${times}</div>${draft.horario&&slotsFor.includes(draft.horario)?`<p class="cal-picked" role="status">Horario solicitado: <strong>${e(heading)} · ${e(draft.horario)}</strong></p>`:''}${slotsFor.length?'':'<p class="quote-help">Este día ya no tiene horarios libres.</p><button type="button" class="secondary" data-next-date>Buscar el siguiente día disponible</button>'}</div>`:`<div class="cal-slots is-idle"><p class="quote-help">${busy?'Consultando disponibilidad…':'Elige un día con horarios libres para ver las horas.'}</p>${!busy&&!Object.values(map).some(v=>v.length)?'<button type="button" class="secondary" data-next-date>Buscar el siguiente día disponible</button>':''}</div>`;
    return `<button type="button" class="secondary cal-first" data-first-slot ${busy?'disabled':''}>Elegir el primer horario libre</button><div class="visit-calendar${busy?' is-busy':''}"><div class="cal-head"><button type="button" class="cal-nav" data-cal-month="-1" aria-label="Mes anterior" ${canPrev&&!busy?'':'disabled'}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg></button><strong class="cal-title">${e(label)}</strong><button type="button" class="cal-nav" data-cal-month="1" aria-label="Mes siguiente" ${canNext&&!busy?'':'disabled'}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button></div>${strip}<div class="cal-grid" role="group" aria-label="Días del mes">${['L','M','M','J','V','S','D'].map(d=>`<span class="cal-dow" aria-hidden="true">${d}</span>`).join('')}${cells}</div><ul class="cal-legend" aria-label="Leyenda"><li><i class="lg-free"></i>Con horarios libres</li><li><i class="lg-full"></i>Completo</li><li><i class="lg-closed"></i>Sin atención</li></ul></div>${slotsPanel}<input type="hidden" name="fecha" value="${e(date)}"><input type="hidden" name="horario" value="${e(draft.horario||'')}">`;
  }
  // La barra fija se retira cuando la tarjeta grande de la oferta ya está a la vista.
  let heroObserver:IntersectionObserver|undefined;
  function watchOfferHero(){
    heroObserver?.disconnect();
    const hero=root.querySelector('.offer-hero'),bar=root.querySelector<HTMLElement>('[data-offer-sticky]');
    if(!hero||!bar||typeof IntersectionObserver==='undefined')return;
    heroObserver=new IntersectionObserver(([entry])=>bar.classList.toggle('is-covered',entry.isIntersecting),{rootMargin:'-120px 0px 0px 0px'});
    heroObserver.observe(hero);
  }
  signal.addEventListener('abort',()=>heroObserver?.disconnect(),{once:true});
  function centerDayStrip(){
    const strip=root.querySelector<HTMLElement>('.cal-strip'),chip=strip?.querySelector<HTMLElement>('.cal-chip.is-selected');
    if(strip&&chip&&strip.offsetParent!==null)strip.scrollLeft=chip.offsetLeft-strip.offsetLeft-(strip.clientWidth-chip.clientWidth)/2;
  }
  async function pickFirst(){
    const version=++slotsVersion;busy=true;availabilityBusy=true;updateAgenda();
    try{
      const today=mexicoDate();let m=today.slice(0,7),found='';
      for(let i=0;i<=MAX_MONTHS_AHEAD&&!found;i++){const map=await fetchMonth(m);if(version!==slotsVersion||signal.aborted)return;found=Object.keys(map).sort().find(d=>d>=today&&map[d].length)||'';if(!found)m=shiftMonth(m,1);}
      if(found){picked=true;month=found.slice(0,7);date=found;slots=(monthCache.get(monthKey(month))||{})[found]||[];draft.horario=slots[0]||'';save();}
      else error='No encontramos horarios en los próximos meses. Contáctanos por WhatsApp para ayudarte.';
    }catch(err){error=errorMessage(err);}
    finally{if(version===slotsVersion&&!signal.aborted){busy=false;availabilityBusy=false;updateAgenda();}}
  }
  function pickDay(day:string){picked=true;date=day;draft.horario='';slots=(monthCache.get(monthKey(day.slice(0,7)))||{})[day]||[];save();updateAgenda();root.querySelector<HTMLElement>('.cal-slots')?.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});}
  async function showMonth(delta:number){
    const next=shiftMonth(month||(date||mexicoDate()).slice(0,7),delta),version=++slotsVersion;month=next;busy=true;availabilityBusy=true;updateAgenda();
    try{await fetchMonth(next);}catch(err){error=errorMessage(err);}
    finally{if(version===slotsVersion&&!signal.aborted){busy=false;availabilityBusy=false;updateAgenda();}}
  }
  async function refreshSlots(nextAvailable=false){
    const version=++slotsVersion;busy=true;availabilityBusy=true;updateAgenda();
    try{
      let selected=date||mexicoDate();month=month||selected.slice(0,7);
      monthCache.delete(monthKey(month));let map=await fetchMonth(month);if(version!==slotsVersion||signal.aborted)return;
      const search=nextAvailable||(!picked&&!(map[selected]||[]).length);
      if(search){
        let found='',m=month;
        for(let i=0;i<=MAX_MONTHS_AHEAD&&!found;i++){
          found=Object.keys(map).sort().find(d=>(nextAvailable?d>selected:d>=selected)&&map[d].length)||'';
          if(!found){m=shiftMonth(m,1);map=await fetchMonth(m);if(version!==slotsVersion||signal.aborted)return;}
        }
        if(found){selected=found;month=found.slice(0,7);}else if(nextAvailable)error='No encontramos horarios en los próximos meses. Contáctanos por WhatsApp para ayudarte.';
      }
      date=selected;slots=(monthCache.get(monthKey(month))||{})[date]||[];if(!slots.includes(draft.horario))draft.horario='';save();
    }catch(err){if(version===slotsVersion){slots=[];error=errorMessage(err);}}
    finally{if(version===slotsVersion&&!signal.aborted){busy=false;availabilityBusy=false;updateAgenda();}}
  }
  const formatPhone=(v:string)=>{const d=v.replace(/\D/g,'');if(d.length>10)return v;return d.length<=2?d:d.length<=6?`${d.slice(0,2)} ${d.slice(2)}`:`${d.slice(0,2)} ${d.slice(2,6)} ${d.slice(6)}`;};
  function showFieldError(el:HTMLInputElement){const host=el.closest('label,.quote-field')||el.parentElement;if(!host)return;host.querySelector('.field-error')?.remove();if(el.checkValidity()){el.removeAttribute('aria-invalid');return;}el.setAttribute('aria-invalid','true');const message=document.createElement('small');message.className='field-error';message.setAttribute('role','alert');message.textContent=el.validationMessage;host.append(message);}
  root.addEventListener('focusout',event=>{const el=event.target as HTMLInputElement;if(!el.form||el.form.id!=='customer-form'||!el.name||el.type==='hidden'||el.type==='radio'||el.type==='checkbox')return;showFieldError(el);},{signal});
  root.addEventListener('input',event=>{const target=event.target as HTMLInputElement;if(target.name==='whatsapp'&&target.type==='tel'&&!target.value.trim().startsWith('+')&&target.selectionStart===target.value.length)target.value=formatPhone(target.value);if(target.getAttribute&&target.getAttribute('aria-invalid')==='true')showFieldError(target);if(target.name==='modelo_busqueda'){selQuery=target.value;clearTimeout(searchTimer);searchTimer=setTimeout(()=>{void runSearch();},250);return;}if(target.dataset?.memory){setMemory(target.dataset.memory,JSON.parse(target.dataset.options||'[]')[Number(target.value)]||'',false);return;}if(target.name){draft[target.name]=target.type==='checkbox'?target.checked:target.value;save();if(target.name==='modelo')updateOfferTeaser();}},{signal});
  root.addEventListener('change',async event=>{
    const target=event.target as HTMLInputElement;const form=target.closest('form');if(!form||(busy&&!(availabilityBusy&&['fecha','lugar'].includes(target.name))))return;capture(form);
    if(target.dataset.memory){setMemory(target.dataset.memory,JSON.parse(target.dataset.options||'[]')[Number(target.value)]||'',true);return;}
    if(target.name==='configuracion'||target.name==='clasificacion'){applyVariant();}
    if(target.name==='familia'){for(const k of ['box_id','marca','modelo','capacidad','ram','procesador','bateria','ciclos','accesorios','clasificacion','funcional','bloqueo','pantalla_rota','piezas_cambiadas'])delete draft[k];const brands=service.config().familias[draft.familia]?.marcas;if(brands?.length===1)draft.marca=brands[0];estimate=null;render();}
    if(['fecha','lugar'].includes(target.name)){date=draft.fecha||date;place=draft.lugar||place;draft.horario='';await refreshSlots();}
    if(target.name==='preferencia'){track('forma_pago_preferida',{preferencia_pago:draft.preferencia});tradeIn=draft.preferencia==='Trade-In';if(tradeIn)track('trade_in_seleccionado');if(!tradeIn)delete draft.inventario_id;updateAgenda();}
    if(target.name==='inventario_id'){if(step===4)updateAgenda();else{const preview=root.querySelector('[data-picker-preview]'),item=inventory.find(i=>i.id===draft.inventario_id);if(preview)preview.innerHTML=item?productPreview(item,service.config()):'';}}
    if(target.name==='tiene_oferta_externa')render();save();updateOfferTeaser();
  },{signal});
  root.addEventListener('click',async event=>{
    const target=(event.target as Element).closest<HTMLElement>('button');if(!target)return;
    if(target.dataset.reviewProduct){
      const item=inventory.find(i=>i.id===target.dataset.reviewProduct)||purchase;if(!item)return;
      const dialog=document.createElement('dialog');dialog.className='customer-product-dialog';dialog.setAttribute('aria-labelledby','customer-product-heading');dialog.innerHTML=productReview(item,service.config());root.append(dialog);
      const dismiss=()=>{dialog.close();},removeDialog=()=>dialog.remove();
      dialog.addEventListener('click',event=>{const button=(event.target as Element).closest<HTMLElement>('button');if(button?.hasAttribute('data-close-product'))dismiss();if(button?.dataset.productPhoto!==undefined){const index=Number(button.dataset.productPhoto),url=productPhotos(item)[index];if(!url)return;const image=dialog.querySelector<HTMLImageElement>('.customer-product-main-photo')!;image.src=url;image.alt=`${item.modelo} · Foto ${index+1}`;dialog.querySelectorAll('[data-product-photo]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));}});
      dialog.addEventListener('close',()=>{signal.removeEventListener('abort',removeDialog);dialog.remove();target.focus({preventScroll:true});},{once:true});
      signal.addEventListener('abort',removeDialog,{once:true});dialog.showModal();return;
    }
    if(busy)return;
    if(target.dataset.deviceFamily!==undefined){selFamily=target.dataset.deviceFamily;root.querySelectorAll('[data-device-family]').forEach(x=>x.setAttribute('aria-pressed',String(x===target)));await runSearch();return;}
    if(target.dataset.deviceModel!==undefined){const g=selGroups[Number(target.dataset.deviceModel)];if(!g)return;error='';chooseModel(g);return;}
    if(target.hasAttribute('data-device-reset')){selection=null;for(const k of ['box_id','familia','marca','modelo','capacidad','ram','procesador','configuracion'])delete draft[k];estimate=null;save();render();root.querySelector<HTMLInputElement>('#device-q')?.focus();return;}
    if(target.hasAttribute('data-device-manual')){manual=true;selection=null;for(const k of ['box_id','familia','marca','modelo','capacidad','ram','procesador','configuracion'])delete draft[k];estimate=null;save();render();return;}
    if(target.hasAttribute('data-device-search-again')){manual=false;for(const k of ['box_id','familia','marca','modelo','capacidad','ram','procesador','configuracion'])delete draft[k];estimate=null;save();render();root.querySelector<HTMLInputElement>('#device-q')?.focus();return;}
    if(target.dataset.memoryPick){setMemory(target.dataset.memoryPick,target.dataset.value||'',true);return;}
    if(target.hasAttribute('data-purchase-only')){
      const item=inventory.find(i=>i.id===draft.inventario_id&&i.estado==='Stock');
      if(!item){error='Este equipo ya no está disponible. Elige otra opción del catálogo.';render();return;}
      purchase=item;tradeIn=false;flow='sell';estimate=null;feedback=false;error='';
      draft={nombre:draft.nombre,whatsapp:draft.whatsapp,consentimiento:draft.consentimiento,horario:draft.horario};
      requestId=crypto.randomUUID();save();render();root.querySelector<HTMLElement>('#quote-heading')?.focus({preventScroll:true});return;
    }
    if(target.hasAttribute('data-back')||target.hasAttribute('data-change-device')){go(1);return;}

    if(target.hasAttribute('data-restart'))await start({product:purchase||undefined,tradeIn:flow==='trade'},true);
    if(target.hasAttribute('data-switch-sell'))await start({},true);
    if(target.hasAttribute('data-next-date'))await refreshSlots(true);
    if(target.hasAttribute('data-first-slot')){await pickFirst();return;}
    if(target.dataset.calDay){pickDay(target.dataset.calDay);return;}
    if(target.dataset.calSlot){draft.horario=target.dataset.calSlot;save();updateAgenda();root.querySelector<HTMLElement>(`[data-cal-slot="${draft.horario}"]`)?.focus({preventScroll:true});return;}
    if(target.dataset.calMonth){await showMonth(Number(target.dataset.calMonth));return;}
    if(target.hasAttribute('data-feedback')){feedback=true;render(step,false,1);}
    if(target.hasAttribute('data-resume')){feedback=false;render(step,false,-1);}
  },{signal});
  root.addEventListener('submit',async event=>{
    event.preventDefault();if(busy)return;const form=event.target as HTMLFormElement;if(!form.reportValidity())return;capture(form);error='';
    if(form.id==='customer-feedback'){track('oferta_rechazada',{monto_oferta:estimate?.monto_oferta_preliminar});track('respuesta_rechazo_guardada',{motivo_categoria:draft.motivo_rechazo,monto_esperado:draft.monto_esperado?Number(draft.monto_esperado):undefined,tiene_oferta_externa:draft.tiene_oferta_externa==='Sí',fuente_oferta_externa:draft.fuente_oferta_externa});location.hash='equipos';return;}
    try{
      if(step===1){
        if(!purchase){if(selection)applyVariant();const missing=missingChoice();if(missing)throw new Error(missing);validateCustomerEquipment(draft,service.config());if(isTrade()&&!draft.inventario_id)throw new Error('Elige el equipo que quieres de STACK.');busy=true;render();estimate=await service.estimate(draft);if(estimate.monto_oferta_preliminar)track('oferta_mostrada',{monto_oferta:estimate.monto_oferta_preliminar,familia:draft.familia,modelo:draft.modelo});}
        busy=false;restored=false;date=date||mexicoDate();place=place||service.config().lugares[0];if(!purchase)track('cita_iniciada');go(4);await refreshSlots();return;
      }
      if(!String(draft.nombre||'').trim()||String(draft.whatsapp||'').replace(/\D/g,'').length<10||String(draft.whatsapp||'').replace(/\D/g,'').length>15)throw new Error('Revisa tu nombre y WhatsApp.');
      if(!draft.horario){error='Elige un día y un horario para tu visita.';render();return;}
      if(!purchase){validateCustomerEquipment(draft,service.config());if(!draft.nombre||!draft.whatsapp||!draft.consentimiento)throw new Error('Completa tu contacto y acepta el aviso de privacidad.');}
      const payload={solicitud_id:requestId,tipo:purchase?'Compra':'Venta a STACK',equipo:purchase?null:draft,contact:{nombre:draft.nombre,whatsapp:draft.whatsapp},consentimiento:!!draft.consentimiento,
        inventario_id:purchase?.id||(draft.preferencia==='Trade-In'?draft.inventario_id:null),fecha_hora:`${date}T${draft.horario}:00-06:00`,lugar:place,preferencia_recepcion_valor:purchase?null:draft.preferencia,monto_visto:estimate?.monto_oferta_preliminar??null};
      busy=true;render();const saved=await service.submitRequest(payload);
      if(!purchase){track('oferta_aceptada',{cotizacion_id:saved.cotizacion_id,monto_oferta:estimate?.monto_oferta_preliminar});track('cotizacion_terminada',{cotizacion_id:saved.cotizacion_id,familia:draft.familia,modelo:draft.modelo});}
      track('cita_agendada',{cita_id:saved.id,cotizacion_id:saved.cotizacion_id,lugar:place});clearSaved();
      draft={};restored=false;estimate=null;purchase=null;try{await refresh();}catch{/* The saved request remains accessible even if the catalogue refresh fails. */}protectPrivateView(true);location.hash=`solicitud/${saved.id}/${saved.seguimiento_access}`;
    }catch(err){error=errorMessage(err);if(step===4&&!purchase&&/oferta se actualiz/.test(error)){try{estimate=await service.estimate(draft);}catch{ /* Keep the submitted estimate until the connection recovers. */ }}if(step===4&&/horario/i.test(error))await refreshSlots();save();}
    finally{busy=false;if(!signal.aborted&&location.hash.startsWith('#cotizar/'))render();}
  },{signal});
  async function start(options:QuoteOptions={},force=false){
    await ready();await load();
    if(!force&&(restored||draft.modelo||draft.nombre)&&!options.product&&!options.requestedProduct&&!purchase&&flow===(options.tradeIn?'trade':'sell')){go(step);if(step===4)await refreshSlots();return;}
    slotsVersion++;monthCache.clear();month='';picked=false;busy=false;availabilityBusy=false;savedAt=Date.now();restored=false;draft={};tradeIn=!!options.tradeIn;flow=options.tradeIn?'trade':'sell';purchase=options.product||null;estimate=null;feedback=false;error='';slots=[];date='';place=service.config().lugares[0];requestId=crypto.randomUUID();selection=null;manual=false;selQuery='';selFamily='';selGroups=[];selMore=false;selError='';
    if(options.requestedProduct)draft.inventario_id=options.requestedProduct.id;if(tradeIn)draft.preferencia='Trade-In';
    inventory=await service.inventory();track(purchase?'cita_iniciada':'cotizacion_iniciada',{producto_id:purchase?.id});go(purchase?4:1);if(purchase)await refreshSlots();
  }
  async function route(){
    await ready();await load();const match=location.hash.match(/^#cotizar\/([1-4])$/);if(!match)return;
    let requested=Number(match[1])===1||Number(match[1])===2?1:4;
    if(!purchase&&requested===4){try{validateCustomerEquipment(draft,service.config());}catch{requested=1;}}
    const entering=root.hidden;go(requested);if(entering)motion.formEntrance(root);if(requested===4)await refreshSlots();
  }
  async function requestRoute(){
    protectPrivateView(true);await ready();const match=location.hash.match(/^#solicitud\/([^/]+)\/([^/]+)$/);if(!match)return;
    const version=++statusVersion;document.body.classList.remove('dashboard-mode');for(const id of ['page','quote-page','product-page','admin-page','legal-page'])document.getElementById(id)!.hidden=true;statusRoot.hidden=false;
    statusRoot.innerHTML='<div class="quote-wrap"><p role="status">Consultando tu solicitud…</p></div>';
    try{const row=await service.requestStatus(match[1],match[2]);if(signal.aborted||version!==statusVersion||!location.hash.startsWith('#solicitud/'))return;
      const status=customerRequestStatus(row),phone=service.config().whatsapp.replace(/\D/g,''),contact=`https://wa.me/${phone}?text=${encodeURIComponent(`Hola STACK, quiero consultar o solicitar un cambio en mi visita. Folio ${row.id.slice(0,8)}.`)}`;
      const badge=(row.cerrada||['Asistió','Completada'].includes(row.estado_cita)?['check','success']:['Cancelada'].includes(row.estado_cita)?['x','danger']:['No asistió','No_Show'].includes(row.estado_cita)?['user-x','danger']:['Agendada','Programada'].includes(row.estado_cita)?['calendar-check','success']:['inbox','pending']) as [string,string];
      const acquisition=row.tipo==='Compra'||!!row.trade_in;
      const title=acquisition&&['Recibimos tu solicitud','Tu visita está confirmada'].includes(status.title)?'Ya casi es tuyo':status.title;
      const activeCountdown=!row.cerrada&&!['Cancelada','No_Show','No asistió','Asistió','Completada'].includes(row.estado_cita)&&Number.isFinite(Date.parse(row.fecha_hora));
      try{statusInventory=await service.inventory();}catch{statusInventory=[];}
      const stackItem=(row.sku_stack?statusInventory.find(i=>i.sku===row.sku_stack):undefined)||(row.equipo_stack?statusInventory.find(i=>i.modelo===row.equipo_stack):undefined);
      const deviceVisual=stackItem?`<article class="request-device-card"><img src="${e(productPhotos(stackItem)[0])}" alt="${e(stackItem.modelo)}"><div class="request-device-info"><small>Equipo que te interesa</small><strong>${e(stackItem.modelo)}</strong><span class="request-device-price">${C.money(stackItem.precio_publicacion)} MXN</span><span class="request-device-condition">${e(conditionLabel(stackItem.clasificacion))}</span><button type="button" class="secondary" data-review-product="${e(stackItem.id)}">Ver fotos y detalles</button></div></article>`:row.equipo_stack?`<p class="request-status-device">${e(row.equipo_stack)}${row.sku_stack?` · ${e(row.sku_stack)}`:''}</p>`:'';
      statusRoot.innerHTML=`<article class="quote-wrap customer-request-status"><a class="quote-exit" href="#equipos">← Volver al catálogo</a><div class="request-status-top"><div class="request-status-main"><header class="request-status-hero"><span class="request-status-badge is-${badge[1]}"><i data-lucide="${badge[0]}" aria-hidden="true"></i></span><p class="eyebrow">MI SOLICITUD · SIN CREAR UNA CUENTA</p><h1 tabindex="-1">${e(title)}</h1><p class="quote-intro">${e(status.description)}</p></header>${activeCountdown?`<div class="request-countdown" role="timer" aria-label="Cuenta regresiva para tu cita"><span class="request-countdown-label">${acquisition?'Tiempo para que sea tuyo':'Tiempo para tu cita'}</span><strong class="request-countdown-time" data-countdown="${e(row.fecha_hora)}">—</strong><small class="request-countdown-hint">${acquisition?'Este es el tiempo que te falta para que sea tuyo.':'Te esperamos en el lugar y horario indicados.'}</small></div>`:''}</div>${deviceVisual}</div><dl class="request-status-card" aria-label="Resumen de tu solicitud"><div class="request-status-lead"><dt>Tu visita</dt><dd>${e(row.motivo_visita||row.modelo)}</dd></div>${row.equipo_cliente?`<div><dt>${row.trade_in?'Tu equipo a cuenta':'Tu equipo'}</dt><dd>${e(row.equipo_cliente)}</dd></div>`:''}${row.equipo_stack?`<div><dt>Equipo que te interesa</dt><dd>${e(row.equipo_stack)}${row.sku_stack?` · ${e(row.sku_stack)}`:''}</dd></div>`:''}${row.pago_solicitado?`<div><dt>Pago solicitado</dt><dd>${e(row.pago_solicitado)}</dd></div>`:''}<div><dt>${row.estado_cita==='Pendiente de confirmación'?'Horario solicitado':'Horario de la visita'}</dt><dd>${e(new Date(row.fecha_hora).toLocaleString('es-MX',{timeZone:'America/Mexico_City'}))}</dd></div><div><dt>Lugar</dt><dd>${e(row.lugar)} · ${e(row.duracion_minutos)} minutos</dd></div><div><dt>Folio</dt><dd>${e(row.id.slice(0,8))}</dd></div></dl><button type="button" class="request-link-copy" data-copy-request><i data-lucide="link-2" aria-hidden="true"></i><span data-copy-label>Copia tu enlace privado</span><small data-copy-status>Tócalo y guárdalo: podrás consultar tu solicitud durante 30 días.${service.mode()==='local'?' En esta prueba solo funciona en este navegador.':''}</small></button><div class="offer-actions"><a class="primary" href="${e(contact)}" target="_blank" rel="noopener noreferrer">Contactar o pedir un cambio por WhatsApp</a></div><p class="fine-print">Solicitar un cambio por WhatsApp no modifica la cita automáticamente. STACK acordará contigo los detalles.${service.mode()==='local'?' Vista de prueba: esta solicitud no se envió a STACK.':''}</p></article>`;
      (window as unknown as { lucide?: { createIcons: () => void } }).lucide?.createIcons();
      if(statusTimer){clearInterval(statusTimer);statusTimer=undefined;}
      const countdownEl=statusRoot.querySelector<HTMLElement>('[data-countdown]');
      if(countdownEl){const target=Date.parse(countdownEl.dataset.countdown||''),wrap=countdownEl.closest('.request-countdown'),labelEl=wrap?.querySelector<HTMLElement>('.request-countdown-label'),hintEl=wrap?.querySelector<HTMLElement>('.request-countdown-hint');const tick=()=>{const diff=target-Date.now();if(diff<=0){countdownEl.textContent='Es el momento de tu cita';if(labelEl)labelEl.textContent='Llegó tu momento';if(hintEl)hintEl.textContent=acquisition?'Ve por lo que ya casi es tuyo.':'Te esperamos en el lugar indicado.';if(statusTimer){clearInterval(statusTimer);statusTimer=undefined;}return;}const s=Math.round(diff/1000),d=Math.floor(s/86400),h=Math.floor(s%86400/3600),m=Math.floor(s%3600/60);
        if(d<1){if(labelEl)labelEl.textContent='Estás a menos de';const parts:string[]=[];if(h)parts.push(h===1?'1 hora':`${h} horas`);if(m&&parts.length<2)parts.push(m===1?'1 minuto':`${m} minutos`);countdownEl.textContent=parts.length?parts.join(' y '):'unos segundos';if(hintEl)hintEl.textContent=acquisition?'Menos de un día para que sea tuyo. Confirma los detalles por WhatsApp.':'Menos de un día para tu visita. ¡Te esperamos!';return;}
        if(labelEl)labelEl.textContent=acquisition?'Tiempo para que sea tuyo':'Tiempo para tu cita';const parts:string[]=[];if(d)parts.push(d===1?'1 día':`${d} días`);if(h)parts.push(h===1?'1 hora':`${h} horas`);if(m&&parts.length<2)parts.push(m===1?'1 minuto':`${m} minutos`);countdownEl.textContent=parts.length?`Faltan ${parts.join(' y ')}`:'Falta menos de un minuto';if(hintEl)hintEl.textContent=acquisition?'Este es el tiempo que te falta para que sea tuyo.':'Te esperamos en el lugar y horario indicados.';};tick();statusTimer=setInterval(()=>{if(version!==statusVersion){if(statusTimer)clearInterval(statusTimer);return;}tick();},1000);}
      document.title='Mi solicitud | STACK';statusRoot.querySelector<HTMLElement>('h1')?.focus({preventScroll:true});window.scrollTo({top:0,behavior:'instant'});
    }catch(err){if(version!==statusVersion||signal.aborted)return;statusRoot.innerHTML=`<div class="quote-wrap"><h1>No pudimos abrir tu solicitud.</h1><p role="alert">${e(errorMessage(err))}</p><a class="secondary" href="#equipos">Volver al catálogo</a></div>`;}
  }
  statusRoot.addEventListener('click',async event=>{
    const target=(event.target as Element).closest('button');if(!target)return;
    if(target.dataset.reviewProduct!==undefined){
      const item=statusInventory.find(i=>i.id===target.dataset.reviewProduct);if(!item)return;
      const dialog=document.createElement('dialog');dialog.className='customer-product-dialog';dialog.setAttribute('aria-labelledby','customer-product-heading');dialog.innerHTML=productReview(item,service.config());statusRoot.append(dialog);
      dialog.addEventListener('click',event=>{const button=(event.target as Element).closest('button');if(!button)return;
        if(button.hasAttribute('data-close-product'))dialog.close();
        if(button.dataset.productPhoto!==undefined){const index=Number(button.dataset.productPhoto),photos=productPhotos(item),url=photos[index];if(!url)return;const image=dialog.querySelector<HTMLImageElement>('.customer-product-main-photo');if(image){image.src=url;image.alt=`${item.modelo} · Foto ${index+1}`;}dialog.querySelectorAll('[data-product-photo]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));}});
      dialog.addEventListener('close',()=>dialog.remove(),{once:true});
      dialog.showModal();return;
    }
    if(target.hasAttribute('data-copy-request')){const label=statusRoot.querySelector<HTMLElement>('[data-copy-label]'),hint=statusRoot.querySelector<HTMLElement>('[data-copy-status]');try{await navigator.clipboard.writeText(location.href);if(label)label.textContent='Enlace copiado';if(hint)hint.textContent='Guárdalo para consultar tu solicitud cuando quieras.';}catch{if(hint)hint.textContent='No pudimos copiarlo solo. Mantén presionado el enlace de la barra de direcciones para copiarlo.';}}
  },{signal});
  signal.addEventListener('abort',()=>{if(statusTimer){clearInterval(statusTimer);statusTimer=undefined;}},{once:true});
  return {start,route,requestRoute};
}
