import C, { type Config } from '../lib/core.ts';
import { validateCustomerEquipment, customerRequestStatus } from '../lib/customer-request.ts';
import { mexicoDate, shiftDay } from '../lib/appointment-calendar.ts';
import type { DataRecord, QuoteOptions } from '../types/runtime.ts';
import { errorMessage } from '../types/runtime.ts';

interface Service {
  config():Config; mode():string; inventory():Promise<DataRecord[]>;
  estimate(equipment:DataRecord):Promise<DataRecord>; submitRequest(input:DataRecord):Promise<DataRecord>;
  availability(day:string,place:string):Promise<string[]>; availabilityRange(from:string,to:string,place:string):Promise<Record<string,string[]>>; requestStatus(id:string,access:string):Promise<DataRecord>;
}
export function initializeCustomerFlow(service:Service, ready:()=>Promise<void>, refresh:()=>Promise<unknown>, track:(name:keyof typeof C.eventos,data?:DataRecord)=>void, signal:AbortSignal,
  motion:{quoteStep:(element:Element|null,direction:number)=>void;formEntrance:(root:HTMLElement)=>void}, protectPrivateView:(active:boolean)=>void) {
  const root=document.getElementById('quote-page')!, statusRoot=document.getElementById('request-page')!, e=C.escape;
  let step=1,draft:DataRecord={},tradeIn=false,purchase:DataRecord|null=null,estimate:DataRecord|null=null,inventory:DataRecord[]=[],slots:string[]=[];
  let date='',place='',error='',busy=false,availabilityBusy=false,slotsVersion=0,requestId=crypto.randomUUID(),feedback=false,restored=false,loaded=false,storageAvailable=true,statusVersion=0;
  let savedAt=Date.now(),flow:'sell'|'trade'='sell';
  const storageKey=()=>`stack_customer_flow_v1_${service.mode()}`;
  function clearSaved(){try{sessionStorage.removeItem(storageKey());}catch{storageAvailable=false;}}
  function save(){try{sessionStorage.setItem(storageKey(),JSON.stringify({savedAt,step,draft,tradeIn,flow,purchaseId:purchase?.id,estimate,date,place,requestId}));}catch{storageAvailable=false;}}
  async function load(){
    if(loaded)return;loaded=true;inventory=await service.inventory();
    try{const saved=JSON.parse(sessionStorage.getItem(storageKey())||'null');
      if(saved&&Number.isFinite(saved.savedAt)&&Date.now()-saved.savedAt<86400000&&saved.savedAt<=Date.now()&&[1,2,3,4].includes(saved.step)&&typeof saved.draft==='object'&&saved.draft&&typeof saved.requestId==='string'){
        draft=saved.draft;draft.consentimiento=false;step=saved.step;tradeIn=!!saved.tradeIn;flow=saved.flow==='trade'||(!saved.flow&&saved.tradeIn)?'trade':'sell';purchase=inventory.find(i=>i.id===saved.purchaseId)||null;
        if(saved.purchaseId&&!purchase){clearSaved();draft={};step=1;return;}
        estimate=saved.estimate;date=saved.date||'';place=saved.place||service.config().lugares[0];requestId=saved.requestId;savedAt=saved.savedAt;restored=true;
        if(step===4)step=3;
      }else clearSaved();
    }catch{storageAvailable=false;clearSaved();}
  }
  const field=(name:string,label:string,type='text',extra='',hint='')=>`<label class="quote-field">${label}<input name="${name}" type="${type}" value="${e(draft[name])}" ${extra} ${busy?'disabled':''}>${hint?`<small class="quote-help">${hint}</small>`:''}</label>`;
  const select=(name:string,label:string,values:string[],required=true)=>`<label class="quote-field">${label}<select name="${name}" ${busy?'disabled':''} ${required?'required':''}><option value="">Selecciona una opción</option>${values.map(v=>`<option value="${e(v)}" ${draft[name]===v?'selected':''}>${e(v)}</option>`).join('')}</select></label>`;
  const buttons=(label:string,back=true)=>`<div class="quote-actions">${back?'<button type="button" class="secondary" data-back>Atrás</button>':'<a class="quote-back" href="#equipos">Volver al catálogo</a>'}<button class="primary" ${busy?'disabled':''}>${busy?'Un momento…':label}</button></div>`;
  function picker(){const rows=inventory.filter(i=>i.estado==='Stock');return `<fieldset class="quote-group"><legend><span>01</span>El equipo que quieres</legend><p class="quote-help">Elige el equipo de STACK al que quieres llevar tu equipo actual a cuenta. Lo revisamos antes de confirmar el valor.</p><label class="quote-field">Equipo de STACK<select name="inventario_id" required ${busy?'disabled':''}><option value="">Elige un equipo disponible</option>${rows.map(i=>`<option value="${e(i.id)}" ${draft.inventario_id===i.id?'selected':''}>${e(i.modelo)} · ${C.money(i.precio_publicacion)}</option>`).join('')}</select></label>${rows.length?'':'<p class="quote-notice" role="status">Por ahora no hay equipos disponibles para Trade-In. Puedes volver al catálogo o cotizar una venta.</p>'}</fieldset>`;}
  const isTrade=()=>flow==='trade'&&!purchase;
  const photo=(i:DataRecord)=>{const p=String(i.imagenes?.[0]||'');return !p?'/assets/sin-fotografia.svg':/^(https?:|data:|\/)/.test(p)?p:'/'+p;};
  const familyIcon: Record<string,string> = { iPhone: 'smartphone', iPad: 'tablet', Android: 'smartphone', MacBook: 'laptop', Tablets: 'tablet', Consolas: 'gamepad-2', Computadoras: 'monitor' };
  const familyCards = (values: string[]) => `<div class="quote-field family-field" role="radiogroup" aria-label="Tipo de equipo"><span>Tipo de equipo</span><div class="family-cards">${values.map(v => `<label class="family-card"><input type="radio" name="familia" value="${e(v)}" required ${busy ? 'disabled' : ''} ${draft.familia === v ? 'checked' : ''}><span><i data-lucide="${familyIcon[v] || 'package'}" aria-hidden="true"></i>${e(v)}</span></label>`).join('')}</div></div>`;
  function deviceFields(){
    const c=service.config(),family=c.familias[draft.familia];
    return `<div class="quote-fields">${familyCards(Object.keys(c.familias))}${family?`${select('marca','Marca',family.marcas)}<label class="quote-field">Modelo<input name="modelo" list="customer-models" value="${e(draft.modelo)}" required maxlength="100" placeholder="Escribe o elige tu modelo"><datalist id="customer-models">${family.modelos.map(m=>`<option value="${e(m)}">`).join('')}</datalist><small class="quote-help">Si no aparece, escribe el nombre completo de tu modelo.</small></label>${select('capacidad','Capacidad / almacenamiento',['32 GB','64 GB','128 GB','256 GB','512 GB','1 TB','2 TB'])}${family.ram?select('ram','Memoria RAM',['4 GB','8 GB','16 GB','24 GB','32 GB','64 GB']):''}${family.procesador?field('procesador','Procesador','text','required maxlength="100"','Ejemplo: Intel Core i5 o AMD Ryzen 5.') :''}${field('color','Color (opcional)','text','maxlength="60"')}`:''}</div>`;
  }
  function exchangeBanner(){
    const item=inventory.find(i=>i.id===draft.inventario_id),mine=[draft.marca,draft.modelo,draft.capacidad].filter(Boolean).join(' ');
    return `<div class="trade-exchange" role="group" aria-label="Resumen de tu intercambio"><div class="tx-side"><small>Entregas</small><strong>${mine?e(mine):'Tu equipo actual'}</strong></div><span class="tx-arrow" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8h17m-4-4 4 4-4 4M21 16H4m4-4-4 4 4 4"/></svg></span><div class="tx-side tx-next"><small>Recibes</small><strong>${item?e(item.modelo):'Tu próximo equipo'}</strong>${item?`<span>${C.money(item.precio_publicacion)} MXN</span>`:''}</div></div>`;
  }
  function tradeCards(){
    const rows=inventory.filter(i=>i.estado==='Stock');
    if(!rows.length)return `<p class="quote-notice" role="status">Por ahora no hay equipos disponibles para Trade-In.</p><div class="trade-empty-actions"><a class="quote-back" href="#equipos">Volver al catálogo</a><button type="button" class="secondary" data-switch-sell>Cotizar una venta</button></div>`;
    return `<div class="trade-cards" role="radiogroup" aria-label="Equipos disponibles">${rows.map(i=>`<label class="trade-card"><input type="radio" name="inventario_id" value="${e(i.id)}" required ${busy?'disabled':''} ${draft.inventario_id===i.id?'checked':''}><span class="trade-card-body"><span class="trade-card-photo"><img src="${e(photo(i))}" alt="" loading="lazy"></span><strong>${e(i.modelo)}</strong><small>${e(conditionLabel(i.clasificacion))}</small><b>${C.money(i.precio_publicacion)} <i>MXN</i></b></span></label>`).join('')}</div>`;
  }
  const conditionLabel=(g:string)=>({A:'A · Excelente',B:'B · Buena',C:'C · Con desgaste'} as Record<string,string>)[g]||g||'';
  function equipment(){
    if(isTrade())return `<h1 id="quote-heading" tabindex="-1">Elige tu próximo equipo.</h1><p class="quote-intro">Escoge el equipo de STACK que quieres y dinos cuál entregas a cuenta.</p>${exchangeBanner()}<form id="customer-form"><fieldset class="quote-group"><legend><span>01</span>El que quieres</legend>${tradeCards()}</fieldset><fieldset class="quote-group"><legend><span>02</span>El que entregas</legend>${deviceFields()}</fieldset>${buttons('Continuar con la condición',false)}</form>`;
    return `<h1 id="quote-heading" tabindex="-1">Cuéntanos qué equipo tienes.</h1><p class="quote-intro">Primero lo identificamos. Después revisamos su condición.</p><form id="customer-form"><fieldset class="quote-group"><legend>Datos de tu equipo</legend>${deviceFields()}</fieldset>${buttons('Continuar con la condición',false)}</form>`;
  }
  function condition(){
    const c=service.config(),family=c.familias[draft.familia],rules=c.reglas[draft.familia];
    return `<h1 id="quote-heading" tabindex="-1">Ahora, su condición.</h1><p class="quote-intro">${e(draft.marca)} ${e(draft.modelo)} · ${e(draft.capacidad)}. Estos datos nos ayudan a estimar su valor.</p><form id="customer-form"><fieldset class="quote-group"><legend>¿Cómo se ve tu equipo?</legend><div class="quote-choices">${[['A','Excelente','Prácticamente impecable'],['B','Buena','Señales normales de uso'],['C','Con desgaste','Desgaste estético evidente']].map(([value,title,description])=>`<label class="quote-choice"><input type="radio" name="clasificacion" value="${value}" required ${busy?'disabled':''} ${draft.clasificacion===value?'checked':''}><span><strong>${title}</strong><small>${description}</small></span></label>`).join('')}</div></fieldset>
      ${family?.bateria||family?.ciclos?`<fieldset class="quote-group"><legend>Batería</legend><div class="quote-fields">${family.bateria?field('bateria','Salud de batería (%)','number','required min="0" max="100" step="1" inputmode="numeric"','Es el porcentaje de capacidad máxima, no el nivel de carga actual.') :''}${family.ciclos?field('ciclos','Ciclos de batería','number','required min="0" max="10000" step="1" inputmode="numeric"'):''}</div><details class="quote-field-help"><summary>¿Dónde encuentro estos datos?</summary><p>${draft.familia==='MacBook'?'En tu Mac, abre Información del Sistema → Alimentación para consultar los ciclos. La salud de batería se consulta en los ajustes de Batería.':draft.familia==='iPhone'?'Abre Configuración → Batería y busca Condición de la batería o Condición y recarga de la batería. Consulta el porcentaje de capacidad máxima.':'Consulta Batería en los ajustes del equipo. Si tu modelo no muestra el dato, escríbenos por WhatsApp antes de continuar.'}</p>${draft.familia==='iPhone'||draft.familia==='MacBook'?`<a href="https://support.apple.com/es-mx/${draft.familia==='iPhone'?'106348':'102888'}" target="_blank" rel="noopener noreferrer">Ver la guía de Apple</a>`:''}</details></fieldset>`:''}
      <fieldset class="quote-group"><legend>Accesorios y funcionamiento</legend><div class="quote-fields">${select('accesorios','¿Qué entregas con el equipo?',c.accesorios[draft.familia]||['Solo equipo'])}${select('funcional','¿Funciona correctamente?',['Sí','No'])}${select('bloqueo','¿Tiene bloqueos de cuenta o de uso?',['No','Sí'])}${select('pantalla_rota','¿La pantalla está rota?',['No','Sí'])}${rules?.sin_piezas_cambiadas?select('piezas_cambiadas','¿Tiene piezas cambiadas?',['No','Sí']):''}</div><p class="quote-help">Los bloqueos incluyen cuentas como iCloud o Google que impidan usar el equipo.</p></fieldset><aside class="eligibility"><strong>Lo revisaremos contigo</strong><p>El equipo debe funcionar${rules?.sin_bloqueo?', estar libre de bloqueos':''}${rules?.sin_pantalla_rota?' y tener la pantalla sin roturas':''}.${rules?.bateria_minima?` Salud de batería mínima: ${rules.bateria_minima}%.`:''}</p></aside>${buttons('Continuar con mi contacto')}</form>`;
  }
  function offerSummary(){return purchase?`<div class="quote-mini-summary"><strong>${e(purchase.modelo)}</strong><span>${C.money(purchase.precio_publicacion)} MXN</span></div>`:estimate?.monto_oferta_preliminar?`<div class="quote-estimate compact-estimate"><span>Oferta preliminar por tu equipo</span><strong>${C.money(estimate.monto_oferta_preliminar)} <small>MXN</small></strong><p>El monto final se confirma después de revisar el equipo. Todavía no has enviado una solicitud.</p></div>`:'<aside class="quote-mini-summary"><strong>Valor por confirmar en la revisión</strong><p>Podemos recibir tu solicitud con todos los datos. STACK revisará el equipo y te confirmará si puede continuar.</p></aside>';}
  function contact(){
    if(feedback)return `<h1 id="quote-heading" tabindex="-1">Cuéntanos qué esperabas.</h1><p class="quote-intro">Tu opinión es opcional. Esto no envía una solicitud de cita ni tus datos de contacto.</p><form id="customer-feedback"><div class="quote-fields">${select('motivo_rechazo','¿Qué no te funcionó?',['Monto de oferta','Forma de pago','Lugar de entrega','Otro'],false)}${field('monto_esperado','¿Cuánto esperabas recibir?','number','min="0" max="1000000"')}${select('tiene_oferta_externa','¿Tienes otra oferta?',['Sí','No'],false)}${draft.tiene_oferta_externa==='Sí'?select('fuente_oferta_externa','¿Dónde la recibiste?',['Otra tienda','Casa de empeño','Venta entre particulares','Otra plataforma','Otro'],false):''}</div><div class="quote-actions"><button type="button" class="secondary" data-resume>Seguir con mi solicitud</button><button class="primary">Guardar opinión y salir</button></div></form>`;
    return `<h1 id="quote-heading" tabindex="-1">¿Cómo te contactamos?</h1><p class="quote-intro">Solo necesitamos tu nombre y WhatsApp. En el siguiente paso eliges tu visita.</p>${offerSummary()}<form id="customer-form"><div class="quote-fields">${field('nombre','Tu nombre','text','required maxlength="100" autocomplete="name"')}${field('whatsapp','WhatsApp','tel','required maxlength="22" autocomplete="tel" inputmode="tel" pattern="[+0-9&#32;\\(\\)\\-]{10,22}"','Aquí te contactaremos para confirmar la visita.')}</div><label class="quote-check"><input name="consentimiento" type="checkbox" required ${busy?'disabled':''} ${draft.consentimiento?'checked':''}><span>He leído y acepto el <a href="#privacidad" target="_blank" rel="noopener">aviso de privacidad y las condiciones</a>.</span></label><p class="fine-print">${purchase?'La visita y disponibilidad quedan sujetas a confirmación de STACK.':estimate?.monto_oferta_preliminar?'La oferta es preliminar, válida por 24 horas desde el envío de la solicitud y sujeta a revisión física y funcional.':'El valor de tu equipo se determinará después de revisarlo. Enviar la solicitud no confirma el intercambio.'}</p>${buttons('Elegir día y horario',!purchase)}</form>${!purchase&&estimate?.monto_oferta_preliminar?'<button type="button" class="quote-edit" data-feedback>El estimado no me funciona</button>':''}`;
  }
  function amounts(){
    if(purchase||!estimate?.monto_oferta_preliminar)return '';
    const c=service.config(),base=Number(estimate.monto_oferta_preliminar),adjustment=place==='Tienda STACK'?0:Number(c.ajuste_plaza),total=base-adjustment,item=inventory.find(i=>i.id===draft.inventario_id);
    return `<dl class="quote-money-breakdown"><div><dt>Oferta preliminar</dt><dd>${C.money(base)}</dd></div><div><dt>Ajuste por lugar de entrega</dt><dd>${adjustment?'- ':''}${C.money(adjustment)}</dd></div><div><dt>Estimado por tu equipo</dt><dd>${C.money(total)} MXN</dd></div>${draft.preferencia==='Trade-In'&&item?`<div><dt>Bonificación Trade-In (${c.bonificacion_trade_in}%)</dt><dd>${C.money(total*Number(c.bonificacion_trade_in)/100)}</dd></div><div><dt>Precio del equipo de STACK</dt><dd>${C.money(item.precio_publicacion)}</dd></div><div><dt>${C.diferencia(total,item.precio_publicacion,c.bonificacion_trade_in)>=0?'Diferencia estimada a pagar':'Saldo estimado a tu favor'}</dt><dd>${C.money(Math.abs(C.diferencia(total,item.precio_publicacion,c.bonificacion_trade_in)))}</dd></div>`:''}</dl><p class="fine-print">Montos estimados sujetos a revisión presencial. No se realiza ningún cobro en este formulario.</p>`;
  }
  function agenda(){
    const c=service.config();return `<h1 id="quote-heading" tabindex="-1">Elige tu visita y revisa tus datos.</h1><p class="quote-intro">Último paso. Se enviarán juntos tus datos y el horario solicitado.</p><form id="customer-form"><fieldset class="quote-group"><legend>Tu visita · ${c.duracion_cita} minutos aproximadamente</legend><div class="quote-fields"><label class="quote-field">Lugar<select name="lugar" required ${busy&&!availabilityBusy?'disabled':''}>${c.lugares.map(v=>`<option value="${e(v)}" ${place===v?'selected':''}>${e(v)}</option>`).join('')}</select></label>${purchase?'':select('preferencia','¿Cómo quieres recibir el valor?',['Efectivo','Transferencia','Trade-In'])}</div>${calendar()}${place==='Tienda STACK'?`<p class="quote-help">${e(c.direccion||'STACK te confirmará la dirección antes de tu visita.')}</p>`:''}</fieldset>${!purchase&&draft.preferencia==='Trade-In'?picker():''}${amounts()}<section class="quote-review-summary" aria-label="Resumen antes de enviar"><h2>Revisa antes de enviar</h2><dl><div><dt>${purchase?'Equipo que te interesa':'Tu equipo'}</dt><dd>${e(purchase?.modelo||`${draft.marca} ${draft.modelo} · ${draft.capacidad}`)}</dd></div><div><dt>Contacto</dt><dd>${e(draft.nombre)} · ${e(draft.whatsapp)}</dd></div>${!purchase?`<div><dt>Condición y accesorios</dt><dd>${e({A:'Excelente',B:'Buena',C:'Con desgaste'}[draft.clasificacion as 'A'|'B'|'C'])} · ${e(draft.accesorios)}</dd></div>`:''}</dl><button type="button" class="quote-edit" data-edit-contact>Corregir contacto</button></section><aside class="quote-request-note"><strong>Solicitar no significa que la visita esté confirmada.</strong><p>STACK te contactará por WhatsApp para confirmar los detalles. Si hace falta cambiar el horario, lo acordaremos contigo.${draft.preferencia==='Trade-In'?' Tu equipo y el intercambio están sujetos a revisión; el equipo elegido seguirá disponible hasta que STACK autorice el apartado.':''}</p></aside>${buttons('Enviar solicitud con horario')}</form>`;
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
    if(signal.aborted)return;const phases=purchase?[['3','Contacto'],['4','Visita y envío']]:[['1',isTrade()?'Tu intercambio':'Tu equipo'],['2','Condición'],['3','Contacto'],['4','Visita y envío']];
    const html=()=>`<div class="quote-wrap customer-guided ${purchase?'is-purchase':isTrade()?'is-trade':''}"><a class="quote-exit" href="#equipos">← Volver al catálogo</a><div class="quote-topline"><p class="eyebrow">${purchase?'COMPRAR UN EQUIPO':isTrade()?'TRADE IN · INTERCAMBIO':'VENDER MI EQUIPO'}</p><span>Paso ${purchase?step-2:step} de ${phases.length}</span></div><ol class="quote-progress">${phases.map(([value,label])=>`<li class="${Number(value)<=step?'reached':''}" ${Number(value)===step?'aria-current="step"':''}><span>${label}</span></li>`).join('')}</ol>${isTrade()&&step>1?exchangeBanner():''}${restored?'<p class="quote-resume" role="status">Recuperamos tu avance en esta pestaña. Revisa tus datos y vuelve a aceptar el aviso antes de enviar. <button type="button" data-restart>Empezar de nuevo</button></p>':''}<div class="quote-content">${step===1?equipment():step===2?condition():step===3?contact():agenda()}<p class="form-error" role="alert">${e(error)}</p></div><p class="quote-session-note">${storageAvailable?'Tu avance se conserva en esta pestaña durante 24 horas.':'Tu avance se conserva mientras mantengas esta página abierta.'} La solicitud se envía al completar el último paso.${service.mode()==='local'?' Vista de prueba: no se envía a STACK.':service.config().version_privacidad.startsWith('mock-')?' (ESTO ES UN MOCK) · Entorno de prueba sin validez comercial.':''}</p></div>`;
    const direction=forced||(previous!==step?(step>previous?1:-1):0);
    const apply=()=>{
      root.innerHTML=html();
      (window as unknown as { lucide?: { createIcons: () => void } }).lucide?.createIcons();
      if(direction){root.querySelector<HTMLElement>('#quote-heading')?.focus({preventScroll:true});window.scrollTo({top:0,behavior:'instant'});}
    };
    if(direction&&!entering&&!root.hidden&&swap(apply,direction))return;
    apply();
    if(previous!==step)motion.quoteStep(root.querySelector('.quote-content'),step>previous?1:-1);
  }
  function showQuote(){document.body.classList.remove('dashboard-mode');for(const id of ['page','product-page','admin-page','legal-page','request-page'])document.getElementById(id)!.hidden=true;root.hidden=false;}
  function go(next:number){const entering=root.hidden;const previous=step;step=next;error='';save();showQuote();render(previous,entering);if(location.hash!==`#cotizar/${step}`)history.pushState(null,'',`#cotizar/${step}`);protectPrivateView(false);root.querySelector<HTMLElement>('#quote-heading')?.focus({preventScroll:true});window.scrollTo({top:0,behavior:'instant'});if(entering)motion.formEntrance(root);}
  function capture(form:HTMLFormElement){new FormData(form).forEach((value,key)=>{if(typeof value==='string')draft[key]=value;});if(form.elements.namedItem('consentimiento'))draft.consentimiento=(form.elements.namedItem('consentimiento') as HTMLInputElement).checked;}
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
    const slotsFor=date&&date.startsWith(m)?(map[date]||[]):null;
    const heading=date?new Intl.DateTimeFormat('es-MX',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'}).format(new Date(`${date}T12:00:00Z`)):'';
    const times=slotsFor===null?(date&&!busy?'':''):c.horarios.map((t:string)=>slotsFor.includes(t)
      ?`<button type="button" class="cal-slot${draft.horario===t?' is-selected':''}" data-cal-slot="${t}" aria-pressed="${draft.horario===t}">${t}</button>`
      :`<button type="button" class="cal-slot is-blocked" disabled title="No disponible"><span>${t}</span></button>`).join('');
    const slotsPanel=date&&slotsFor!==null?`<div class="cal-slots" aria-live="polite"><h3>Horarios · <span>${e(heading)}</span></h3><div class="cal-slot-grid">${times}</div>${draft.horario&&slotsFor.includes(draft.horario)?`<p class="cal-picked" role="status">Tu visita: <strong>${e(heading)} · ${e(draft.horario)}</strong></p>`:''}${slotsFor.length?'':'<p class="quote-help">Este día ya no tiene horarios libres.</p><button type="button" class="secondary" data-next-date>Buscar el siguiente día disponible</button>'}</div>`:`<div class="cal-slots is-idle"><p class="quote-help">${busy?'Consultando disponibilidad…':'Elige un día con horarios libres para ver las horas.'}</p>${!busy&&!Object.values(map).some(v=>v.length)?'<button type="button" class="secondary" data-next-date>Buscar el siguiente día disponible</button>':''}</div>`;
    return `<button type="button" class="secondary cal-first" data-first-slot ${busy?'disabled':''}>Elegir el primer horario libre</button><div class="visit-calendar${busy?' is-busy':''}"><div class="cal-head"><button type="button" class="cal-nav" data-cal-month="-1" aria-label="Mes anterior" ${canPrev&&!busy?'':'disabled'}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg></button><strong class="cal-title">${e(label)}</strong><button type="button" class="cal-nav" data-cal-month="1" aria-label="Mes siguiente" ${canNext&&!busy?'':'disabled'}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button></div><div class="cal-grid" role="group" aria-label="Días del mes">${['L','M','M','J','V','S','D'].map(d=>`<span class="cal-dow" aria-hidden="true">${d}</span>`).join('')}${cells}</div><ul class="cal-legend" aria-label="Leyenda"><li><i class="lg-free"></i>Con horarios libres</li><li><i class="lg-full"></i>Completo</li><li><i class="lg-closed"></i>Sin atención</li></ul></div>${slotsPanel}<input type="hidden" name="fecha" value="${e(date)}"><input type="hidden" name="horario" value="${e(draft.horario||'')}">`;
  }
  async function pickFirst(){
    const version=++slotsVersion;busy=true;availabilityBusy=true;render();
    try{
      const today=mexicoDate();let m=today.slice(0,7),found='';
      for(let i=0;i<=MAX_MONTHS_AHEAD&&!found;i++){const map=await fetchMonth(m);if(version!==slotsVersion||signal.aborted)return;found=Object.keys(map).sort().find(d=>d>=today&&map[d].length)||'';if(!found)m=shiftMonth(m,1);}
      if(found){picked=true;month=found.slice(0,7);date=found;slots=(monthCache.get(monthKey(month))||{})[found]||[];draft.horario=slots[0]||'';save();}
      else error='No encontramos horarios en los próximos meses. Contáctanos por WhatsApp para ayudarte.';
    }catch(err){error=errorMessage(err);}
    finally{if(version===slotsVersion&&!signal.aborted){busy=false;availabilityBusy=false;render();}}
  }
  function pickDay(day:string){picked=true;date=day;draft.horario='';slots=(monthCache.get(monthKey(day.slice(0,7)))||{})[day]||[];save();render();root.querySelector<HTMLElement>('.cal-slots')?.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});}
  async function showMonth(delta:number){
    const next=shiftMonth(month||(date||mexicoDate()).slice(0,7),delta),version=++slotsVersion;month=next;busy=true;availabilityBusy=true;render();
    try{await fetchMonth(next);}catch(err){error=errorMessage(err);}
    finally{if(version===slotsVersion&&!signal.aborted){busy=false;availabilityBusy=false;render();}}
  }
  async function refreshSlots(nextAvailable=false){
    const version=++slotsVersion;busy=true;availabilityBusy=true;render();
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
    finally{if(version===slotsVersion&&!signal.aborted){busy=false;availabilityBusy=false;render();}}
  }
  const formatPhone=(v:string)=>{const d=v.replace(/\D/g,'');if(d.length>10)return v;return d.length<=2?d:d.length<=6?`${d.slice(0,2)} ${d.slice(2)}`:`${d.slice(0,2)} ${d.slice(2,6)} ${d.slice(6)}`;};
  function showFieldError(el:HTMLInputElement){const host=el.closest('label,.quote-field')||el.parentElement;if(!host)return;host.querySelector('.field-error')?.remove();if(el.checkValidity()){el.removeAttribute('aria-invalid');return;}el.setAttribute('aria-invalid','true');const message=document.createElement('small');message.className='field-error';message.setAttribute('role','alert');message.textContent=el.validationMessage;host.append(message);}
  root.addEventListener('focusout',event=>{const el=event.target as HTMLInputElement;if(!el.form||el.form.id!=='customer-form'||!el.name||el.type==='hidden'||el.type==='radio'||el.type==='checkbox')return;showFieldError(el);},{signal});
  root.addEventListener('input',event=>{const target=event.target as HTMLInputElement;if(target.name==='whatsapp'&&target.type==='tel'&&!target.value.trim().startsWith('+')&&target.selectionStart===target.value.length)target.value=formatPhone(target.value);if(target.getAttribute&&target.getAttribute('aria-invalid')==='true')showFieldError(target);if(target.name){draft[target.name]=target.type==='checkbox'?target.checked:target.value;save();}},{signal});
  root.addEventListener('change',async event=>{
    const target=event.target as HTMLInputElement,form=target.closest('form');if(!form||(busy&&!(availabilityBusy&&['fecha','lugar'].includes(target.name))))return;capture(form);
    if(target.name==='familia'){for(const k of ['marca','modelo','capacidad','ram','procesador','bateria','ciclos','accesorios','clasificacion','funcional','bloqueo','pantalla_rota','piezas_cambiadas'])delete draft[k];const brands=service.config().familias[draft.familia]?.marcas;if(brands?.length===1)draft.marca=brands[0];estimate=null;render();}
    if(['fecha','lugar'].includes(target.name)){date=draft.fecha||date;place=draft.lugar||place;draft.horario='';await refreshSlots();}
    if(target.name==='preferencia'){track('forma_pago_preferida',{preferencia_pago:draft.preferencia});tradeIn=draft.preferencia==='Trade-In';if(tradeIn)track('trade_in_seleccionado');if(!tradeIn)delete draft.inventario_id;render();}
    if(['inventario_id','tiene_oferta_externa'].includes(target.name))render();save();
  },{signal});
  root.addEventListener('click',async event=>{
    const target=(event.target as Element).closest<HTMLElement>('button');if(!target||busy)return;
    if(target.hasAttribute('data-back'))go(Math.max(purchase?3:1,step-1));
    if(target.hasAttribute('data-edit-contact'))go(3);
    if(target.hasAttribute('data-restart'))await start({product:purchase||undefined,tradeIn:flow==='trade'},true);
    if(target.hasAttribute('data-switch-sell'))await start({},true);
    if(target.hasAttribute('data-next-date'))await refreshSlots(true);
    if(target.hasAttribute('data-first-slot')){await pickFirst();return;}
    if(target.dataset.calDay){pickDay(target.dataset.calDay);return;}
    if(target.dataset.calSlot){draft.horario=target.dataset.calSlot;save();render();return;}
    if(target.dataset.calMonth){await showMonth(Number(target.dataset.calMonth));return;}
    if(target.hasAttribute('data-feedback')){feedback=true;render(step,false,1);}
    if(target.hasAttribute('data-resume')){feedback=false;render(step,false,-1);}
  },{signal});
  root.addEventListener('submit',async event=>{
    event.preventDefault();if(busy)return;const form=event.target as HTMLFormElement;if(!form.reportValidity())return;capture(form);error='';
    if(form.id==='customer-feedback'){track('oferta_rechazada',{monto_oferta:estimate?.monto_oferta_preliminar});track('respuesta_rechazo_guardada',{motivo_categoria:draft.motivo_rechazo,monto_esperado:draft.monto_esperado?Number(draft.monto_esperado):undefined,tiene_oferta_externa:draft.tiene_oferta_externa==='Sí',fuente_oferta_externa:draft.fuente_oferta_externa});location.hash='equipos';return;}
    try{
      if(step===1){go(2);return;}
      if(step===2){validateCustomerEquipment(draft,service.config());busy=true;render();estimate=await service.estimate(draft);if(estimate.monto_oferta_preliminar)track('oferta_mostrada',{monto_oferta:estimate.monto_oferta_preliminar,familia:draft.familia,modelo:draft.modelo});busy=false;go(3);return;}
      if(step===3){if(!String(draft.nombre||'').trim()||String(draft.whatsapp||'').replace(/\D/g,'').length<10||String(draft.whatsapp||'').replace(/\D/g,'').length>15)throw new Error('Revisa tu nombre y WhatsApp antes de continuar.');restored=false;date=date||mexicoDate();place=place||service.config().lugares[0];if(!purchase)track('cita_iniciada');go(4);await refreshSlots();return;}
      if(!draft.horario){error='Elige un día y un horario para tu visita.';render();return;}
      if(!purchase){validateCustomerEquipment(draft,service.config());if(!draft.nombre||!draft.whatsapp||!draft.consentimiento){go(3);return;}}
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
    slotsVersion++;monthCache.clear();month='';picked=false;busy=false;availabilityBusy=false;savedAt=Date.now();restored=false;draft={};tradeIn=!!options.tradeIn;flow=options.tradeIn?'trade':'sell';purchase=options.product||null;estimate=null;feedback=false;error='';slots=[];date='';place=service.config().lugares[0];requestId=crypto.randomUUID();
    if(options.requestedProduct)draft.inventario_id=options.requestedProduct.id;if(tradeIn)draft.preferencia='Trade-In';
    inventory=await service.inventory();track(purchase?'cita_iniciada':'cotizacion_iniciada',{producto_id:purchase?.id});go(purchase?3:1);
  }
  async function route(){
    await ready();await load();const match=location.hash.match(/^#cotizar\/([1-4])$/);if(!match)return;
    let requested=Number(match[1]);if(!purchase&&requested>1&&(!draft.familia||!draft.modelo))requested=1;
    if(!purchase&&requested>2){try{validateCustomerEquipment(draft,service.config());}catch{requested=2;}}
    if(requested===4&&(!draft.nombre||!draft.whatsapp||!draft.consentimiento))requested=3;
    const entering=root.hidden;go(requested);if(entering)motion.formEntrance(root);if(requested===4)await refreshSlots();
  }
  async function requestRoute(){
    protectPrivateView(true);await ready();const match=location.hash.match(/^#solicitud\/([^/]+)\/([^/]+)$/);if(!match)return;
    const version=++statusVersion;document.body.classList.remove('dashboard-mode');for(const id of ['page','quote-page','product-page','admin-page','legal-page'])document.getElementById(id)!.hidden=true;statusRoot.hidden=false;
    statusRoot.innerHTML='<div class="quote-wrap"><p role="status">Consultando tu solicitud…</p></div>';
    try{const row=await service.requestStatus(match[1],match[2]);if(signal.aborted||version!==statusVersion||!location.hash.startsWith('#solicitud/'))return;
      const status=customerRequestStatus(row),url=location.href,phone=service.config().whatsapp.replace(/\D/g,''),contact=`https://wa.me/${phone}?text=${encodeURIComponent(`Hola STACK, quiero consultar o solicitar un cambio en mi visita. Folio ${row.id.slice(0,8)}.`)}`;
      statusRoot.innerHTML=`<article class="quote-wrap customer-request-status"><a class="quote-exit" href="#equipos">← Volver al catálogo</a><p class="eyebrow">MI SOLICITUD · SIN CREAR UNA CUENTA</p><h1 tabindex="-1">${e(status.title)}</h1><p class="quote-intro">${e(status.description)}</p><div class="quote-complete-summary"><strong>${e(row.motivo_visita||row.modelo)}</strong>${row.equipo_cliente?`<span>${row.trade_in?'Tu equipo a cuenta':'Tu equipo'}: ${e(row.equipo_cliente)}</span>`:''}${row.equipo_stack?`<span>${row.trade_in?'Equipo que te interesa de STACK':'Equipo que te interesa'}: ${e(row.equipo_stack)}${row.sku_stack?` · ${e(row.sku_stack)}`:''}</span>`:''}${row.pago_solicitado?`<span>Pago solicitado: ${e(row.pago_solicitado)}</span>`:''}<span>${row.estado_cita==='Pendiente de confirmación'?'Horario solicitado':'Horario de la visita'}: ${e(new Date(row.fecha_hora).toLocaleString('es-MX',{timeZone:'America/Mexico_City'}))}</span><span>${e(row.lugar)} · ${e(row.duracion_minutos)} minutos</span><span>Folio: ${e(row.id.slice(0,8))}</span></div><section class="quote-private-link"><h2>Guarda tu enlace privado</h2><p>Te permite volver a consultar el estado durante 30 días. Guárdalo para ti: quien tenga este enlace podrá ver los datos de esta visita.${service.mode()==='local'?' En esta prueba solo funciona en este navegador.':''}</p><label class="quote-field">Enlace de consulta<input type="text" readonly value="${e(url)}" aria-label="Enlace privado de mi solicitud"></label><button type="button" class="primary" data-copy-request>Copiar enlace privado</button><p role="status" data-copy-status></p></section><div class="offer-actions"><a class="secondary" href="${e(contact)}" target="_blank" rel="noopener noreferrer">Contactar o pedir un cambio por WhatsApp</a><button type="button" class="secondary" data-refresh-request>Actualizar estado</button></div><p class="fine-print">Solicitar un cambio por WhatsApp no modifica la cita automáticamente. STACK acordará contigo los detalles.${service.mode()==='local'?' Vista de prueba: esta solicitud no se envió a STACK.':''}</p></article>`;
      document.title='Mi solicitud | STACK';statusRoot.querySelector<HTMLElement>('h1')?.focus({preventScroll:true});window.scrollTo({top:0,behavior:'instant'});
    }catch(err){if(version!==statusVersion||signal.aborted)return;statusRoot.innerHTML=`<div class="quote-wrap"><h1>No pudimos abrir tu solicitud.</h1><p role="alert">${e(errorMessage(err))}</p><a class="secondary" href="#equipos">Volver al catálogo</a></div>`;}
  }
  statusRoot.addEventListener('click',async event=>{
    const target=(event.target as Element).closest('button');if(!target)return;
    if(target.hasAttribute('data-refresh-request'))await requestRoute();
    if(target.hasAttribute('data-copy-request')){const status=statusRoot.querySelector<HTMLElement>('[data-copy-status]')!;try{await navigator.clipboard.writeText(location.href);status.textContent='Enlace copiado. Guárdalo para consultar tu solicitud.';}catch{statusRoot.querySelector<HTMLInputElement>('[readonly]')?.select();status.textContent='Seleccionamos el enlace para que puedas copiarlo.';}}
  },{signal});
  return {start,route,requestRoute};
}
