import { isAllowedRequestOrigin } from './origins.ts';
import { recommendedProducts, validateRecommendations } from '../lib/inventory-recommendations.ts';
import { reviewQuoteAmount, physicalReview } from '../lib/quote-review.ts';
import { validateCustomerEquipment, validateCustomerRequest, requestFingerprint, customerRequestView } from '../lib/customer-request.ts';
import { signRequestAccess, verifyRequestAccess } from './request-access.ts';
import { availableAppointmentSlots, availableSlotsByDay, normalizeQuoteResult } from '../lib/admin-scheduling.ts';
// STACK API rules, called by Next.js. Secrets stay in the server environment.
import crypto from 'node:crypto';
import { describeSupabaseError } from './supabase-errors.ts';
import { allowsPrivacyMock, canUsePrivacy } from './privacy.ts';
import type { IncomingMessage, ServerResponse } from 'node:http';
import C, { type Config, type Reference } from '../lib/core.ts';
import type { DataRecord, HttpError } from '../types/runtime.ts';
import { equipmentData, errorMessage } from '../types/runtime.ts';
import { fetchPublicCatalog, PUBLIC_INVENTORY_COLUMNS } from './catalog.ts';
import { isAuthorizedAdmin } from '../lib/supabase/server.ts';
import { validateCatalogRows, publicReference,customerEquipmentReference,customerEquipmentFamilies,customerModelName,sourceEquipmentReference } from '../lib/price-catalog.ts';
import { completionPlan } from '../lib/operation-completion.ts';
import { comparableModel } from '../lib/reference-matching.ts';
import { searchModels } from '../lib/device-selector.ts';
import { publicPromotion, sortPromotions, validatePromotion, validatePromotionOrder, visiblePromotions, type Promotion } from '../lib/promotions.ts';
// Explicit local mode wins over credentials; absent mode preserves existing deployments.
const DATA_MODE=process.env.STACK_DATA_MODE;
if(DATA_MODE&&!['local','supabase'].includes(DATA_MODE))throw new Error('STACK_DATA_MODE debe ser local o supabase.');
if(DATA_MODE==='supabase'&&!process.env.SUPABASE_URL)throw new Error('Configura SUPABASE_URL para activar Supabase.');
const LIVE=DATA_MODE!=='local'&&!!process.env.SUPABASE_URL;
const URL_BASE=(process.env.SUPABASE_URL||'').replace(/\/$/,'');
const SECRET=process.env.SUPABASE_SERVICE_ROLE_KEY||process.env.SUPABASE_SECRET_KEY || '';
const PUBLIC_KEY=process.env.SUPABASE_PUBLISHABLE_KEY||process.env.SUPABASE_ANON_KEY || '';
const BOOKING_SECRET=process.env.BOOKING_SECRET || '';
const ADMIN_IDS=(process.env.STACK_ADMIN_USER_IDS||'').split(',').map(v=>v.trim()).filter(Boolean);
function requireLiveConfiguration(){
  if(!SECRET||!PUBLIC_KEY||!BOOKING_SECRET||!ADMIN_IDS.length)throw Object.assign(new Error('Completa SUPABASE_SERVICE_ROLE_KEY en .env.local, las claves públicas, BOOKING_SECRET y STACK_ADMIN_USER_IDS; después reinicia Next.js.'),{status:503});
}
const publicFields=PUBLIC_INVENTORY_COLUMNS;
const publicConfig=['whatsapp','direccion','garantia','privacidad','version_privacidad','legal_aprobado','bonificacion_trade_in','ajuste_plaza','duracion_cita','horarios','dias_abiertos','lugares','familias','accesorios','reglas','ga4_id'];
const pick=(obj: DataRecord,fields: readonly string[])=>Object.fromEntries(fields.filter(k=>obj[k]!==undefined).map(k=>[k,obj[k]]));
const id=(v: string)=>{if(!/^[0-9a-f-]{36}$/i.test(v||''))throw new Error('Identificador inválido.');return v;};
const timestamp=(v: string)=>{if(!v||!Number.isFinite(Date.parse(v)))throw new Error('Fecha inválida.');return v;};
const contact=(name: unknown,phone: unknown)=>{if(typeof name!=='string'||!name.trim()||name.length>100||typeof phone!=='string'||!/^\+?[\d\s()-]+$/.test(phone)||phone.replace(/\D/g,'').length<10||phone.replace(/\D/g,'').length>15)throw new Error('Revisa nombre y WhatsApp.');};
async function rest<T = DataRecord[]>(route: string,body?: unknown,method='GET'): Promise<T>{
  const response=await fetch(`${URL_BASE}/rest/v1/${route}`,{method,signal:AbortSignal.timeout(15000),headers:{apikey:SECRET,Authorization:`Bearer ${SECRET}`,'Content-Type':'application/json',Prefer:'return=representation'},...(body===undefined?{}:{body:JSON.stringify(body)})});
  if(!response.ok){const result=describeSupabaseError(await response.json().catch(()=>null),false);console.error('Supabase:',{status:response.status,code:result.code,constraint:result.constraint});throw new Error(result.message);}
  return response.status===204?null as T:response.json();
}
async function restAll(route:string) {
  const rows:DataRecord[]=[];
  for(let offset=0;;){const page=await rest(`${route}&order=${route.startsWith("catalogo_precios?")?"box_id":"id"}.asc&limit=500&offset=${offset}`);rows.push(...page);if(page.length<500)break;offset+=page.length;}
  return rows;
}
async function referenceRows(eq:DataRecord) {
  const model=comparableModel(String(eq.modelo||''),String(eq.familia||''));
  if(eq.box_id){if(typeof eq.box_id!=='string'||eq.box_id.length>100)throw new Error('Referencia inválida.');return model?restAll(`catalogo_precios?modelo_base=eq.${encodeURIComponent(model)}&select=*`):rest(`catalogo_precios?box_id=eq.${encodeURIComponent(eq.box_id)}&select=*`);}
  const legacy=await restAll('precios_referencia?select=*');
  if(!model)return legacy;
  const rows=await restAll(`catalogo_precios?modelo_base=eq.${encodeURIComponent(model)}&select=*`);
  return [...legacy,...rows];
}
async function config(): Promise<Config>{const rows=await rest('configuracion_stack?clave=eq.principal&select=valor');const c={...structuredClone(C.defaults),...rows[0]?.valor};c.familias={...C.defaults.familias,...c.familias};c.reglas={...C.defaults.reglas,...c.reglas};c.accesorios={...C.defaults.accesorios,...c.accesorios};return c;}
async function auth(req: IncomingMessage){
  const bearer=req.headers.authorization;if(!bearer?.startsWith('Bearer '))throw Object.assign(new Error('Inicia sesión para administrar.'),{status:401});
  const r=await fetch(`${URL_BASE}/auth/v1/user`,{headers:{apikey:PUBLIC_KEY,Authorization:bearer},signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw Object.assign(new Error('Tu sesión venció. Inicia sesión de nuevo.'),{status:401});
  const user=await r.json();if(typeof user.id!=='string'||!isAuthorizedAdmin(user.id))throw Object.assign(new Error('Este usuario no está autorizado.'),{status:403});return user;
}
const capability=(qid: string)=>crypto.createHmac('sha256',BOOKING_SECRET).update(qid).digest('hex');
function verifyCapability(qid: string,access: unknown){id(qid);if(typeof access!=='string'||access.length!==64||!crypto.timingSafeEqual(Buffer.from(access),Buffer.from(capability(qid))))throw Object.assign(new Error('Esta cotización no pertenece a tu sesión.'),{status:403});}
const rates=new Map<string, {time:number;count:number}>(); // Per-instance throttle; use a shared rate limiter before production at scale.
// En Cloudflare Workers (OpenNext) la petición no trae socket: la IP llega en cabeceras.
function clientAddress(req: IncomingMessage){const header=(name:string)=>{const value=req.headers?.[name];return (Array.isArray(value)?value[0]:value)||'';};return header('cf-connecting-ip')||header('x-forwarded-for').split(',')[0].trim()||header('x-real-ip')||req.socket?.remoteAddress||'unknown';}
function rate(req: IncomingMessage,limit: number){const now=Date.now(),ip=clientAddress(req)+(req.url==='/api/eventos'?':eventos':':operacion');let entry=rates.get(ip);if(!entry||now-entry.time>60000){entry={time:now,count:0};rates.set(ip,entry);}if(++entry.count>limit)throw Object.assign(new Error('Demasiadas solicitudes. Intenta en un minuto.'),{status:429});if(rates.size>10000)for(const [k,v]of rates)if(now-v.time>60000)rates.delete(k);}
async function body(req: IncomingMessage): Promise<DataRecord>{let bytes=0,chunks: Buffer[]=[];for await(const chunk of req){bytes+=chunk.length;if(bytes>8*1024*1024)throw Object.assign(new Error('La solicitud supera el límite de 8 MB.'),{status:413});chunks.push(chunk);}try{return JSON.parse(Buffer.concat(chunks).toString()||'{}');}catch{throw new Error('Solicitud inválida.');}}
async function availability(fecha: string | null,lugar: string | null,c: Config,excludeId?: string){
  if(!fecha||!lugar||!/^\d{4}-\d{2}-\d{2}$/.test(fecha)||!c.lugares.includes(lugar))throw new Error('Fecha o lugar inválidos.');
  if(!c.dias_abiertos.includes(new Date(`${fecha}T12:00:00-06:00`).getUTCDay()))return [];
  const rows=await rest(`citas?fecha_hora=gte.${encodeURIComponent(new Date(Date.parse(`${fecha}T00:00:00-06:00`)-86400000).toISOString())}&fecha_hora=lt.${encodeURIComponent(new Date(Date.parse(`${fecha}T00:00:00-06:00`)+86400000).toISOString())}&select=id,fecha_hora,estado_cita,duracion_minutos`);
  const old=excludeId?rows.find(r=>r.id===excludeId):null;
  return availableAppointmentSlots(c,rows,fecha,excludeId,Number(old?.duracion_minutos||c.duracion_cita));
}
async function availabilityRange(desde: string | null,hasta: string | null,lugar: string | null,c: Config){
  const valid=(v: string | null)=>!!v&&/^\d{4}-\d{2}-\d{2}$/.test(v);
  if(!valid(desde)||!valid(hasta)||!lugar||!c.lugares.includes(lugar)||desde!>hasta!)throw new Error('Rango o lugar inválidos.');
  const start=Date.parse(`${desde}T00:00:00-06:00`),end=Date.parse(`${hasta}T00:00:00-06:00`);
  if(!Number.isFinite(start)||!Number.isFinite(end)||end-start>93*86400000)throw new Error('El rango máximo es de 93 días.');
  const rows=await rest(`citas?fecha_hora=gte.${encodeURIComponent(new Date(start-86400000).toISOString())}&fecha_hora=lt.${encodeURIComponent(new Date(end+2*86400000).toISOString())}&select=id,fecha_hora,estado_cita,duracion_minutos`);
  return availableSlotsByDay(c,rows,desde!,hasta!);
}
function validateConfig(c: DataRecord){
  if(c.ga4_id&&!/^G-[A-Z0-9]+$/.test(c.ga4_id))throw new Error('ID de Google Analytics inválido.');
  if(!/^\d{10,15}$/.test(c.whatsapp)||!Object.keys(c.familias||{}).length||Object.values(c.familias as Record<string,DataRecord>).some(v=>!Array.isArray(v.marcas)||!Array.isArray(v.modelos))||!Array.isArray(c.lugares)||!c.lugares.length||!Array.isArray(c.horarios)||c.horarios.some(h=>!/^([01]\d|2[0-3]):[0-5]\d$/.test(h))||!Array.isArray(c.dias_abiertos)||c.dias_abiertos.some(d=>!Number.isInteger(d)||d<0||d>6))throw new Error('Configuración inválida.');
  for(const k of ['bonificacion_trade_in','ajuste_plaza','diferencia_cex','margen_minimo','capital_maximo','duracion_cita'])if(!Number.isFinite(Number(c[k]))||Number(c[k])<0)throw new Error('Parámetro numérico inválido.');
  if(c.bonificacion_trade_in>100||c.margen_minimo>100||c.duracion_cita<10||c.duracion_cita>120)throw new Error('Parámetros fuera de rango.');
  if(c.legal_aprobado&&(!c.privacidad?.trim()||c.version_privacidad==='pendiente'))throw new Error('Completa el aviso de privacidad.');
}
async function api(req: IncomingMessage,u: URL){
  const route=u.pathname.slice(5), method=req.method;
  if(LIVE)requireLiveConfiguration();
  if(route==='config'&&method==='GET')return {mode:LIVE?'supabase':'local',config:LIVE?pick(await config(),publicConfig):C.defaults};
  if(!LIVE)throw Object.assign(new Error('Esta vista utiliza almacenamiento local de prueba.'),{status:503});
  if(route==='modelos'&&method==='GET'){
    // Buscador de "Vender mi equipo": modelos agrupados con todas sus variantes.
    const q=(u.searchParams.get('q')||'').slice(0,60).replace(/[%*_,()\\.:"]/g,' ').trim(),family=u.searchParams.get('familia')||'';
    if(family&&!customerEquipmentFamilies.includes(family))return {groups:[],more:false};
    if(!family&&q.replace(/\s/g,'').length<2)return {groups:[],more:false};
    const filter=q.split(/\s+/).filter(Boolean).slice(0,5).map(w=>'&modelo=ilike.'+encodeURIComponent('*'+w+'*')).join('');
    const route=`catalogo_precios?select=box_id,marca,modelo,familia,capacidad,clasificacion,categoria,requiere_revision${filter}&or=(capacidad.neq.,familia.eq.Consolas)&familia=${family?'eq.'+encodeURIComponent(family):'in.('+customerEquipmentFamilies.join(',')+')'}&order=box_id.asc`;
    const rows:DataRecord[]=[];for(let offset=0;offset<3000;){const page=await rest<DataRecord[]>(`${route}&limit=500&offset=${offset}`);rows.push(...page);if(page.length<500)break;offset+=page.length;}
    return searchModels(rows.filter(sourceEquipmentReference).filter(customerEquipmentReference).map(r=>({...publicReference(r),modelo:customerModelName(r)})),q,family);
  }
  if(route==='referencias'&&method==='GET'){
    const q=(u.searchParams.get('q')||'').slice(0,100).replace(/[%*_,()\\]/g,' ').trim(),family=u.searchParams.get('familia')||'',page=Math.max(0,Math.min(2000,Number(u.searchParams.get('page'))||0));
    const admin=u.searchParams.get('admin')==='1';if(admin)await auth(req);
    if(!admin&&q.length<2)return {items:[],hasMore:false};
    const equipmentOnly=!admin||u.searchParams.get('solo_equipos')==='1';
    if(equipmentOnly&&family&&!customerEquipmentFamilies.includes(family))return {items:[],hasMore:false};
    const rows=await rest(`catalogo_precios?select=*&order=box_id.asc&limit=31&offset=${page*30}${q?'&modelo=ilike.'+encodeURIComponent('*'+q.split(/\s+/).join('*')+'*'):''}${equipmentOnly?'&or=(capacidad.neq.,familia.eq.Consolas)':''}${family?'&familia=eq.'+encodeURIComponent(family):equipmentOnly?'&familia=in.('+customerEquipmentFamilies.join(',')+')':''}`);
    const items=equipmentOnly?rows.slice(0,30).filter(sourceEquipmentReference):rows.slice(0,30);
    return {items:items.map(r=>admin?r:{...publicReference(r),modelo:customerModelName(r)}),hasMore:rows.length>30};
  }
  if(route==='promociones'&&method==='GET'){
    // Promociones del inicio: solo las activas y vigentes, y solo si la sección está encendida.
    const c=await config();if(c.promociones_visibles===false)return {items:[]};
    const rows=await rest<Promotion[]>('promociones?activa=eq.true&select=*&order=orden.asc,created_at.asc&limit=50');
    return {items:visiblePromotions(rows,true).map(publicPromotion)};
  }
  if(method!=='GET'){if(!isAllowedRequestOrigin(req))throw Object.assign(new Error('Origen no permitido.'),{status:403});rate(req,route==='eventos'?120:30);}
  if(route==='login'&&method==='POST'){
    const b=await body(req);const r=await fetch(`${URL_BASE}/auth/v1/token?grant_type=password`,{method:'POST',headers:{apikey:PUBLIC_KEY,'Content-Type':'application/json'},body:JSON.stringify(pick(b,['email','password'])),signal:AbortSignal.timeout(10000)});
    const result=await r.json();if(!r.ok||!ADMIN_IDS.includes(result.user?.id))throw Object.assign(new Error('Revisa tus credenciales y autorización.'),{status:401});return {access_token:result.access_token};
  }
  if(route==='inventario'&&method==='GET'){
    const rows=await fetchPublicCatalog(),settings=(await config()).recomendaciones;
    const ages=Object.values(settings).some(v=>v.mode==='promotion')?await rest('inventario?visible_catalogo=eq.true&select=id,fecha_compra'):[];
    const candidates=rows.map(i=>({...i,fecha_compra:ages.find(a=>a.id===i.id)?.fecha_compra}));
    return rows.map(i=>({...i,recomendaciones_ids:recommendedProducts(candidates,i,settings[i.id]).map(p=>p.id)}));
  }
  if(route==='disponibilidad'&&method==='GET'&&u.searchParams.get('desde'))return availabilityRange(u.searchParams.get('desde'),u.searchParams.get('hasta'),u.searchParams.get('lugar'),await config());
  if(route==='disponibilidad'&&method==='GET')return availability(u.searchParams.get('fecha'),u.searchParams.get('lugar'),await config());
  if(route==='estimacion'&&method==='POST'){
    const b=await body(req),c=await config();validateCustomerEquipment(b.equipo,c);
    const result=C.oferta(equipmentData(b.equipo),await referenceRows(b.equipo) as Reference[],c,true);
    return {...result,monto_oferta_preliminar:result.monto??null};
  }
  if(route==='solicitudes'&&method==='POST'){
    const b=await body(req),c=await config();validateCustomerRequest(b,c);
    if(!canUsePrivacy(c,req))throw new Error('STACK todavía no ha configurado un aviso de privacidad habilitado para este entorno.');
    const purchase=b.tipo==='Compra';if(b.inventario_id)id(b.inventario_id);
    const eq=pick(b.equipo||{},['box_id','familia','marca','modelo','capacidad','color','ram','procesador','bateria','ciclos','clasificacion','funcional','bloqueo','pantalla_rota','piezas_cambiadas','accesorios']);
    const fingerprint=crypto.createHash('sha256').update(requestFingerprint({...b,equipo:eq})).digest('hex');
    let quote=null;
    if(!purchase){
      const result=C.oferta(equipmentData(eq),await referenceRows(eq) as Reference[],c,true);
      if(b.monto_visto!=null&&(typeof b.monto_visto!=='number'||!Number.isFinite(b.monto_visto)))throw new Error('Estimado inválido.');
      quote={cliente_nombre:b.contact.nombre.trim(),cliente_whatsapp:b.contact.whatsapp,equipo_marca:eq.marca,equipo_familia:eq.familia,equipo_modelo:eq.modelo,
        clasificacion_declarada:eq.clasificacion,especificaciones_declaradas:eq,accesorios_declarados:eq.accesorios,monto_oferta_preliminar:result.monto??null,
        tipo_operacion:b.preferencia_recepcion_valor==='Trade-In'?'Trade-In':'Venta a STACK',consentimiento_version:c.version_privacidad};
    }
    const payload={...pick(b,['tipo','inventario_id','fecha_hora','lugar','preferencia_recepcion_valor']),cliente_nombre:b.contact.nombre.trim(),cliente_whatsapp:b.contact.whatsapp,
      consentimiento_version:c.version_privacidad,mock_local:allowsPrivacyMock(c,req),solicitud_publica_id:b.solicitud_id,solicitud_publica_hash:fingerprint,monto_visto:b.monto_visto??null};
    const saved=await rest<DataRecord>('rpc/enviar_solicitud_cliente_stack',{p_datos:payload,p_cotizacion:quote},'POST');
    return {...pick(saved,['id','cotizacion_id','fecha_hora','lugar','duracion_minutos','estado_cita','tipo','preferencia_recepcion_valor','inventario_id']),seguimiento_access:signRequestAccess(id(saved.id),BOOKING_SECRET)};
  }
  if(route==='seguimiento'&&method==='POST'){
    const b=await body(req);id(b.id);
    if(!verifyRequestAccess(b.id,b.access,BOOKING_SECRET))throw Object.assign(new Error('Este enlace no es válido o ya venció. Contacta a STACK para consultar tu solicitud.'),{status:403});
    const [appointment]=await rest(`citas?id=eq.${b.id}&select=*`);
    if(!appointment)throw Object.assign(new Error('No encontramos esta solicitud. Contacta a STACK con tu folio.'),{status:404});
    const [quote]=appointment.cotizacion_id?await rest(`cotizaciones_leads?id=eq.${id(appointment.cotizacion_id)}&select=equipo_modelo,especificaciones_declaradas,tipo_operacion,inventario_id,trade_in_aprobado_en,resultado_operacion`):[];
    const itemId=appointment.inventario_id||quote?.inventario_id;
    const [item]=itemId?await rest(`inventario?id=eq.${id(itemId)}&select=modelo,sku,especificaciones`):[];
    return customerRequestView(appointment,quote,item);
  }
  if(route==='cotizaciones'&&method==='POST'){
    const b=await body(req),c=await config(),eq=b.equipo;
    contact(b.contact?.nombre,b.contact?.whatsapp);if(b.consentimiento!==true)throw new Error('Acepta el aviso de privacidad para continuar.');
    if(!canUsePrivacy(c,req))throw new Error('STACK todavía no ha configurado un aviso de privacidad habilitado para este entorno.');
    if(!eq||!c.familias[eq.familia]||!['A','B','C'].includes(eq.clasificacion)||!eq.modelo||!eq.capacidad||!eq.marca)throw new Error('Completa los datos del equipo.');
    for(const k of ['modelo','marca','capacidad','color','ram','procesador'])if(eq[k]&&String(eq[k]).length>100)throw new Error('Dato de equipo demasiado largo.');
    const references=await rest('precios_referencia?select=*');const result=C.oferta(equipmentData(eq),references as Reference[],c),now=new Date();
    const clean=pick(eq,['familia','marca','modelo','capacidad','color','ram','procesador','bateria','ciclos','clasificacion','funcional','bloqueo','pantalla_rota','piezas_cambiadas','accesorios']);
    if(!['Venta a STACK','Trade-In'].includes(b.tipo_operacion))throw new Error('Tipo de cotización inválido.');
    let requested=null;
    if(b.tipo_operacion==='Trade-In' && b.inventario_id){const [item]=await rest(`inventario?id=eq.${id(b.inventario_id)}&select=id,estado,visible_catalogo`);if(!item||item.estado!=='Stock'||item.visible_catalogo===false)throw new Error('Este equipo ya no está disponible.');requested=item.id;}
    const row={inventario_id:requested,tipo_operacion:b.tipo_operacion,cliente_nombre:b.contact.nombre.trim(),cliente_whatsapp:b.contact.whatsapp,equipo_marca:eq.marca,equipo_familia:eq.familia,equipo_modelo:eq.modelo,clasificacion_declarada:eq.clasificacion,especificaciones_declaradas:clean,accesorios_declarados:eq.accesorios,monto_oferta_preliminar:result.monto??null,fecha_creacion:now.toISOString(),vigencia_hasta:new Date(+now+86400000).toISOString(),estado_cotizacion:'Pendiente',consentimiento_fecha:now.toISOString(),consentimiento_version:c.version_privacidad};
    const [saved]=await rest('cotizaciones_leads',row,'POST');return {id:saved.id,monto_oferta_preliminar:saved.monto_oferta_preliminar,vigencia_hasta:saved.vigencia_hasta,access:capability(saved.id),...result};
  }
  if(/^cotizaciones\/[^/]+\/intencion$/.test(route)&&method==='POST'){
    const b=await body(req),qid=route.split('/')[1];verifyCapability(qid,b.access);
    if(!['Venta a STACK','Trade-In'].includes(b.tipo_operacion))throw new Error('Tipo de cotización inválido.');
    return rest<DataRecord>('rpc/actualizar_intencion_cotizacion_stack',{p_id:qid,p_tipo:b.tipo_operacion,p_inventario_id:b.tipo_operacion==='Trade-In'&&b.inventario_id?id(b.inventario_id):null},'POST');
  }
  if(/^cotizaciones\/[^/]+\/respuesta$/.test(route)&&method==='POST'){
    const b=await body(req),qid=route.split('/')[1];verifyCapability(qid,b.access);
    const clean=pick(b,['estado_cotizacion','motivo_rechazo','monto_esperado','tiene_oferta_externa','fuente_oferta_externa']);if(clean.estado_cotizacion!=='Rechazada')throw new Error('Estado inválido.');
    if(clean.monto_esperado!=null&&(!Number.isFinite(Number(clean.monto_esperado))||Number(clean.monto_esperado)<0))throw new Error('Monto inválido.');
    await rest(`cotizaciones_leads?id=eq.${id(qid)}`,clean,'PATCH');return {ok:true};
  }
  if(route==='citas'&&method==='POST'){
    const b=await body(req),c=await config();timestamp(b.fecha_hora);
    if(b.consentimiento!==true)throw new Error('Acepta el aviso de privacidad para confirmar la cita.');
    if(!canUsePrivacy(c,req))throw new Error('STACK todavía no ha configurado un aviso de privacidad habilitado para este entorno.');
    if(!c.lugares.includes(b.lugar))throw new Error('Selecciona un punto de entrega disponible.');
    if(b.tipo==='Compra'){contact(b.cliente_nombre,b.cliente_whatsapp);id(b.inventario_id);b.preferencia_recepcion_valor=null;b.cotizacion_id=null;}else verifyCapability(b.cotizacion_id,b.access);
    if(!(await availability(b.fecha_hora.slice(0,10),b.lugar,c)).includes(b.fecha_hora.slice(11,16)))throw new Error('Horario no disponible.');
    if(b.tipo!=='Compra'&&!['Efectivo','Transferencia','Trade-In'].includes(b.preferencia_recepcion_valor))throw new Error('Selecciona forma de pago.');
    if(b.preferencia_recepcion_valor==='Trade-In')id(b.inventario_id);
    const payload=pick(b,['cotizacion_id','inventario_id','fecha_hora','lugar','preferencia_recepcion_valor','tipo','cliente_nombre','cliente_whatsapp']);payload.ajuste_plaza=b.lugar==='Tienda STACK'?0:Number(c.ajuste_plaza);payload.duracion_minutos=Number(c.duracion_cita);payload.consentimiento_version=c.version_privacidad;payload.mock_local=allowsPrivacyMock(c,req);
    const result=await rest<DataRecord>('rpc/reservar_cita_stack',{p_datos:payload},'POST');return result;
  }
  if(route==='eventos'&&method==='POST'){
    const b=await body(req);if(!C.eventos[b.tipo_evento as keyof typeof C.eventos])throw new Error('Evento no reconocido.');
    if(['asistencia_registrada','inasistencia_registrada','compra_concretada','compra_no_concretada','venta_registrada'].includes(b.tipo_evento))await auth(req);
    const allowed=['producto_id','cotizacion_id','cita_id','termino_busqueda','sku','familia','modelo','capacidad','clasificacion','monto_oferta','monto_esperado','motivo_categoria','tiene_oferta_externa','fuente_oferta_externa','lugar','preferencia_pago','estado','resultados','bonificacion','diferencia','paso','sesion_id','pagina'];
    const clean=pick(b.datos_evento||{},allowed);if(clean.termino_busqueda&&/@|\d[\d\s()-]{8,}\d/.test(String(clean.termino_busqueda)))delete clean.termino_busqueda;if(JSON.stringify(clean).length>2500)throw new Error('Evento demasiado grande.');
    await rest('eventos_analitica',{tipo_evento:b.tipo_evento,datos_evento:clean,origen_dispositivo:['Móvil','Escritorio'].includes(b.origen_dispositivo)?b.origen_dispositivo:'Otro',fecha_evento:new Date().toISOString()},'POST');return {ok:true};
  }
  if(route==='admin'||route.startsWith('admin/')){
    await auth(req);
    if(route==='admin/disponibilidad'&&method==='GET')return availability(u.searchParams.get('fecha'),u.searchParams.get('lugar'),await config(),u.searchParams.get('excluir')?id(u.searchParams.get('excluir')!):undefined);
    if(route==='admin'&&method==='GET'){const names=['inventario','precios_referencia','cotizaciones_leads','citas','eventos_analitica'];const [values,c]=await Promise.all([Promise.all(names.map(n=>restAll(`${n}?select=*`))),config()]);return {...Object.fromEntries(names.map((n,i)=>[n,values[i]])),config:c};}
    if(route==='admin/promociones'&&method==='GET'){const [rows,c]=await Promise.all([rest<Promotion[]>('promociones?select=*&order=orden.asc,created_at.asc&limit=200'),config()]);return {visible:c.promociones_visibles!==false,items:sortPromotions(rows)};}
    if(method!=='POST')throw new Error('Método no permitido.');const b=await body(req),table=route.split('/')[1];
    if(table==='gestionar-solicitud'){
      const clean=pick(b,['id','fecha_hora','lugar','cliente_nombre','cliente_whatsapp','estado_cita','decision_apartado','motivo_estado']);
      if(clean.id)id(clean.id);timestamp(clean.fecha_hora);contact(clean.cliente_nombre,clean.cliente_whatsapp);
      if(!['Agendada','Pendiente de confirmación','Asistió','No asistió','Cancelada'].includes(clean.estado_cita))throw new Error('Estado de visita inválido.');
      if(clean.motivo_estado!==undefined&&(typeof clean.motivo_estado!=='string'||clean.motivo_estado.length>500))throw new Error('Revisa la nota de la visita.');
      return rest('rpc/gestionar_solicitud_admin_stack',{p_id:id(b.cotizacion_id),p_datos:clean},'POST');
    }
    if(table==='importar-catalogo'){
      const rows=validateCatalogRows(b.rows);return rest('rpc/importar_catalogo_stack',{p_rows:rows},'POST');
    }
    if(table==='resumen-catalogo'){
      if(!Array.isArray(b.ids)||b.ids.length>100000||b.ids.some(v=>typeof v!=='string'||v.length>100))throw new Error('Identificadores inválidos.');
      return rest('rpc/resumen_catalogo_stack',{p_ids:b.ids},'POST');
    }
    if(table==='anular-venta'){
      if(typeof b.motivo!=='string'||!b.motivo.trim()||b.motivo.length>500)throw new Error('Escribe el motivo de la anulación.');
      return rest('rpc/anular_venta_stack',{p_id:id(b.id),p_motivo:b.motivo.trim()},'POST');
    }
    if(table==='registrar-venta'){
      if(!(Number(b.precio_final_venta)>0)||!Number.isFinite(Number(b.precio_final_venta))||typeof b.comprador!=='string'||!b.comprador.trim()||b.comprador.length>100||!['Efectivo','Transferencia','Trade-In'].includes(b.forma_pago_venta))throw new Error('Completa los datos de venta.');
      timestamp(b.fecha_venta);if(b.cita_id)id(b.cita_id);
      return rest('rpc/registrar_venta_stack',{p_id:id(b.id),p_datos:pick(b,['cita_id','precio_final_venta','comprador','forma_pago_venta','fecha_venta'])},'POST');
    }
    if(table==='concretar-operacion'){
      const qid=id(b.id),[quotes,appointments,inventory,c]=await Promise.all([rest(`cotizaciones_leads?id=eq.${qid}&select=*`),rest(`citas?cotizacion_id=eq.${qid}&select=*`),restAll('inventario?select=*'),config()]);
      const plan=completionPlan({cotizaciones_leads:quotes,citas:appointments,inventario:inventory,config:c,precios_referencia:[],eventos_analitica:[]},qid,b);
      if(plan.existing)return plan.quote;
      return rest('rpc/concretar_operacion_stack',{p_id:qid,p_datos:{...plan.amounts,precio_publicacion:plan.price,forma_pago:plan.payment,monto_compra:plan.amounts?.base,revision_esperada:plan.quote.especificaciones_declaradas,monto_esperado:plan.quote.monto_oferta_final,bono_esperado:c.bonificacion_trade_in,precio_final_venta:b.precio_final_venta==null?null:plan.amounts?.price,comprador:plan.buyer,fecha_venta:plan.saleDate}},'POST');
    }
    if(table==='recomendaciones'){
      const productId=id(b.id),settings=validateRecommendations(b.settings);
      if(settings.productIds.includes(productId))throw new Error('Un equipo no puede recomendarse a sí mismo.');
      const current=await config();current.recomendaciones={...current.recomendaciones,[productId]:settings};
      const rows=await rest('configuracion_stack?clave=eq.principal',{valor:current},'PATCH');
      if(!rows.length)throw new Error('No encontramos la configuración de STACK.');
      return settings;
    }
    if(table==='eliminar-inventario'){
      if(typeof b.eliminar_vinculados!=='boolean'||!b.esperado||!Number.isInteger(b.esperado.cotizaciones)||b.esperado.cotizaciones<0||!Number.isInteger(b.esperado.citas)||b.esperado.citas<0)throw new Error('Confirmación de eliminación inválida.');
      return rest<DataRecord>('rpc/eliminar_inventario_admin_stack',{p_id:id(b.id),p_vinculados:b.eliminar_vinculados,p_cotizaciones:b.esperado.cotizaciones,p_citas:b.esperado.citas},'POST');
    }
    if(table==='visibilidad-inventario'){
      if(typeof b.visible_catalogo!=='boolean')throw new Error('Visibilidad inválida.');
      const [saved]=await rest(`inventario?id=eq.${id(b.id)}`,{visible_catalogo:b.visible_catalogo},'PATCH');
      if(!saved)throw new Error('Equipo no encontrado.');return {id:saved.id,visible_catalogo:saved.visible_catalogo};
    }
    if(table==='eliminar-cita')return rest<DataRecord>('rpc/eliminar_cita_admin_stack',{p_id:id(b.id)},'POST');
    if(table==='agendar-cita'){
      const clean=pick(b,['id','cotizacion_id','es_bloqueo','fecha_hora','fin_bloqueo','lugar','cliente_nombre','cliente_whatsapp','estado_cita','motivo_bloqueo','decision_apartado']);
      if(clean.id)id(clean.id);if(clean.cotizacion_id)id(clean.cotizacion_id);
      timestamp(clean.fecha_hora);if(clean.fin_bloqueo)timestamp(clean.fin_bloqueo);
      if(clean.es_bloqueo!==undefined && typeof clean.es_bloqueo!=='boolean')throw new Error('Tipo de agenda inválido.');
      return rest<DataRecord>('rpc/atender_cita_admin_stack',{p_datos:clean},'POST');
    }
    if(table==='aprobar-trade-in')return rest<DataRecord>('rpc/aprobar_trade_in_stack',{p_cotizacion_id:id(b.cotizacion_id)},'POST');
    if(table==='subir-foto'){
      const match=String(b.base64||'').match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
      if(!match)throw new Error('Formato de imagen inválido.');const bytes=Buffer.from(match[2],'base64');
      if(bytes.length>5*1024*1024)throw new Error('La foto supera 5 MB.');
      const format=match[1];const valid=format==='jpeg'?bytes[0]===255&&bytes[1]===216&&bytes[2]===255:format==='png'?bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP';
      if(!valid)throw new Error('El contenido no corresponde a una imagen permitida.');
      const bucket=process.env.STACK_STORAGE_BUCKET;if(!bucket||!/^[a-zA-Z0-9_-]+$/.test(bucket))throw new Error('Configura el bucket público de fotos de inventario.');
      const file=`${crypto.randomUUID()}.${format==='jpeg'?'jpg':format}`;
      const response=await fetch(`${URL_BASE}/storage/v1/object/${bucket}/${file}`,{method:'POST',headers:{apikey:SECRET,Authorization:`Bearer ${SECRET}`,'Content-Type':`image/${format}`,'x-upsert':'false'},body:bytes,signal:AbortSignal.timeout(30000)});
      if(!response.ok){const details=await response.json().catch(()=>null);if(details?.message==='Bucket not found')throw new Error('No existe el bucket de fotos configurado en Supabase.');throw new Error('No pudimos subir la foto. Revisa el bucket y sus permisos.');}
      return {url:`${URL_BASE}/storage/v1/object/public/${bucket}/${file}`};
    }
    if(table==='importar-stock'){
      if(!Array.isArray(b.rows)||!b.rows.length||b.rows.length>2000)throw new Error('Importa entre 1 y 2000 equipos.');
      const fields=['marca','familia','modelo','clasificacion','precio_publicacion','costo','fecha_compra'];
      const map=Object.fromEntries(fields.map(k=>[k,k]));const checked=C.stockCSV({rows:b.rows.map(r=>({...r,precio_publicacion:String(r.precio_publicacion),costo:String(r.costo)}))},map);
      const configNow=await config();if(checked.some(r=>!configNow.familias[r.familia]))throw new Error('Hay familias no configuradas.');
      const rows=checked.map((r,i)=>({...r,especificaciones:b.rows[i].especificaciones||{},imagenes:(b.rows[i].imagenes||[]).filter((src: string)=>/^https:\/\//.test(src)).slice(0,5)}));
      await rest('inventario',rows,'POST');return {count:rows.length};
    }
    if(table==='promociones'){
      const clean=validatePromotion(b),{id:promoId,...fields}=clean;
      if(promoId){const [saved]=await rest<Promotion[]>(`promociones?id=eq.${id(promoId)}`,{...fields,updated_at:new Date().toISOString()},'PATCH');if(!saved)throw new Error('Promoción no encontrada.');return saved;}
      const [saved]=await rest<Promotion[]>('promociones',fields,'POST');return saved;
    }
    if(table==='eliminar-promocion'){await rest(`promociones?id=eq.${id(b.id)}`,undefined,'DELETE');return {id:b.id};}
    if(table==='ordenar-promociones'){
      const ids=validatePromotionOrder(b.ids),now=new Date().toISOString();
      await Promise.all(ids.map((promoId,orden)=>rest(`promociones?id=eq.${promoId}`,{orden,updated_at:now},'PATCH')));return {ids};
    }
    if(table==='promociones-visibles'){
      if(typeof b.visible!=='boolean')throw new Error('Indica si la sección se muestra.');
      const current=await config();current.promociones_visibles=b.visible;
      const rows=await rest('configuracion_stack?clave=eq.principal',{valor:current},'PATCH');
      if(!rows.length)throw new Error('No encontramos la configuración de STACK.');return {visible:b.visible};
    }
    if(table==='config'){validateConfig(b);const rows=await rest('configuracion_stack?clave=eq.principal',{valor:b},'PATCH');if(!rows.length)throw new Error('No existe configuración principal.');return b;}
    if(table==='importar-precios'){
      if(!Array.isArray(b.rows)||!b.rows.length||b.rows.length>5000)throw new Error('Importa entre 1 y 5000 referencias.');
      const parsed={rows:b.rows.map(r=>({...r,precio_referencia:String(r.precio_referencia)}))};const rows=C.referenciasCSV(parsed,Object.fromEntries(['marca','modelo','capacidad','clasificacion','precio_referencia'].map(k=>[k,k])));
      const unique=new Map(rows.map(r=>[[r.marca,r.modelo,r.capacidad,r.clasificacion].join('|'),{...r,ultima_actualizacion:new Date().toISOString()}]));
      const r=await fetch(`${URL_BASE}/rest/v1/precios_referencia?on_conflict=marca,modelo,capacidad,clasificacion`,{method:'POST',headers:{apikey:SECRET,Authorization:`Bearer ${SECRET}`,'Content-Type':'application/json',Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify([...unique.values()])});if(!r.ok)throw new Error('No pudimos importar. Revisa duplicados y la migración.');return {count:unique.size};
    }
    if(!['inventario','citas','cotizaciones_leads'].includes(table))throw new Error('Tabla no permitida.');
    let clean;
    if(table==='inventario'){
      clean=pick(b,[...publicFields.filter(k=>!['id','sku','dias_en_inventario'].includes(k)),'estetica_score','imei','numero_serie','fecha_compra','costo','proveedor_origen','forma_pago_compra','origen','precio_minimo','precio_final_venta','comprador','forma_pago_venta','fecha_venta']);
      if(!clean.marca||!clean.modelo||!['Stock','Apartado','Vendido'].includes(clean.estado)||!['A','B','C'].includes(clean.clasificacion)||!(Number(clean.precio_publicacion)>0)||!Number.isFinite(Number(clean.costo))||Number(clean.costo)<0||!clean.fecha_compra)throw new Error('Completa los datos de inventario.');
      if(clean.estado==='Vendido'){if(!(Number(clean.precio_final_venta)>0)||!clean.comprador||!clean.forma_pago_venta)throw new Error('Completa los datos de venta.');timestamp(clean.fecha_venta);}
    }else if(table==='citas'){
      if(b.cerrar_operacion!==undefined && typeof b.cerrar_operacion!=='boolean')throw new Error('Cierre inválido.');
      if(!b.cerrar_operacion && !['Pendiente de confirmación','Agendada','Asistió','No asistió','Cancelada','Completada'].includes(b.estado_cita))throw new Error('Estado inválido.');
      if(b.motivo_estado!==undefined&&(typeof b.motivo_estado!=='string'||b.motivo_estado.length>500))throw new Error('Revisa el motivo del cambio de estado.');
      return rest<DataRecord>('rpc/atender_cita_admin_stack',{p_datos:{id:id(b.id),...pick(b,['estado_cita','cerrar_operacion','motivo_cierre','decision_apartado','motivo_estado'])}},'POST');
    }
    else{
      const [q]=await rest(`cotizaciones_leads?id=eq.${id(b.id)}&select=*`);if(!q)throw new Error('Cotización no encontrada.');clean=pick(b,['clasificacion_validada','resultado_operacion','contrato_url','notas_revision']);if(clean.resultado_operacion!==undefined)clean.resultado_operacion=normalizeQuoteResult(clean.resultado_operacion);
      if(['Compra concretada','Compra no concretada'].includes(q.resultado_operacion))throw new Error('La operación ya está cerrada. Consulta su historial.');
      if(clean.resultado_operacion==='Compra no concretada'){
        if(typeof b.motivo_cierre!=='string'||!b.motivo_cierre.trim()||b.motivo_cierre.trim().length>500)throw new Error('Escribe un motivo de cierre de hasta 500 caracteres.');
        return rest<DataRecord>('rpc/cerrar_cotizacion_admin_stack',{p_id:b.id,p_datos:pick(b,['motivo_cierre','decision_apartado'])},'POST');
      }
      const inspected=physicalReview(b);if(Object.keys(inspected).length)clean.revision_equipo=inspected;
      if(b.recalcular===true||b.recalcular==='true')clean.recalcular=true;
      if(b.monto_manual){clean.monto_manual=b.monto_manual;clean.motivo_manual=b.motivo_manual;clean.revision_equipo={...clean.revision_equipo,valoracion_manual:{monto:Number(b.monto_manual),motivo:b.motivo_manual}};}
      if(clean.clasificacion_validada&&!['A','B','C'].includes(clean.clasificacion_validada))throw new Error('Condición validada inválida.');
      if(clean.resultado_operacion==='Compra concretada')throw new Error('Usa el cierre guiado para concretar la operación y registrar inventario.');
      if(!['Aceptado','Compra no concretada'].includes(clean.resultado_operacion)||clean.recalcular)clean.monto_oferta_final=reviewQuoteAmount(q,clean,await referenceRows(q.especificaciones_declaradas||{}) as Reference[],await config());
      if(clean.resultado_operacion && !['Pendiente','Aceptado','Compra concretada','Compra no concretada'].includes(clean.resultado_operacion))throw new Error('Resultado inválido.');
      if(clean.resultado_operacion==='Compra concretada'&&!clean.monto_oferta_final)throw new Error('Valida condición y oferta final.');
      return rest<DataRecord>('rpc/guardar_revision_cotizacion_stack',{p_id:b.id,p_revision:clean},'POST');
    }
    const [saved]=await rest(b.id?`${table}?id=eq.${id(b.id)}`:table,clean,b.id?'PATCH':'POST');return saved;
  }
  throw Object.assign(new Error('Ruta no encontrada.'),{status:404});
}
async function handler(req: IncomingMessage,res: ServerResponse){
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');res.setHeader('Cache-Control','no-store');
  try {
    const u=new URL(req.url || '/', 'http://localhost');
    if(!u.pathname.startsWith('/api/'))throw Object.assign(new Error('No encontrado.'),{status:404});
    const result=await api(req,u);res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(result));
  } catch(error) {const err=error as HttpError;res.statusCode=err.status||400;res.setHeader('Content-Type','application/json');res.end(JSON.stringify({error:err.message}));}
}
async function publicProduct(slug: string){
  if(!LIVE)return null;
  requireLiveConfiguration();
  const sku=(slug.split('-').pop() || '').toUpperCase();
  if(!/^STK[0-9]+$/.test(sku))return null;
  const rows=await fetchPublicCatalog(sku);
  return rows[0]||null;
}
export default handler;
export { publicProduct };
export const isLive=LIVE;
