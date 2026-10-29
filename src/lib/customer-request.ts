import { appointmentPurpose } from './appointment-purpose.ts';
import C, { type Config, type Reference } from './core.ts';
import { bookLocalAppointment } from './public-booking.ts';
import { equipmentData, type DataRecord, type LocalDatabase } from '../types/runtime.ts';
import {customerEquipmentReference} from './price-catalog.ts';

export function validateCustomerEquipment(eq: DataRecord, config: Config) {
  const family=config.familias[eq?.familia];
  if(!family)throw new Error('Selecciona el tipo de equipo.');
  if(!customerEquipmentReference(eq))throw new Error('Por ahora solo cotizamos equipos completos. Selecciona tu equipo para continuar.');
  if(!['A','B','C'].includes(eq.clasificacion))throw new Error('Selecciona la condición de tu equipo.');
  const catalog=typeof eq.box_id==='string'&&!!eq.box_id;
  const simple=['Juegos','Accesorios'].includes(eq.familia);
  for(const name of ['marca','modelo',...(!catalog&&!simple?['capacidad','clasificacion',...(family.ram?['ram']:[]),...(family.procesador?['procesador']:[])]:[])]) {
    if(typeof eq[name]!=='string'||!eq[name].trim()||eq[name].length>(name==='modelo'?200:100))throw new Error('Completa los datos del producto y su variante.');
  }
  if(!catalog&&(!family.marcas.includes(eq.marca)||(!simple&&!['A','B','C'].includes(eq.clasificacion))))throw new Error('Revisa la marca y condición seleccionadas.');
  if(catalog&&(eq.box_id.length>100||typeof eq.capacidad!=='string'||!['','A','B','C'].includes(eq.clasificacion)))throw new Error('Revisa la variante seleccionada.');
  if(eq.accesorios!=null&&!(config.accesorios[eq.familia]||['Solo equipo']).includes(eq.accesorios))throw new Error('Revisa los accesorios.');
  for(const name of ['funcional','bloqueo','pantalla_rota','piezas_cambiadas'])if(eq[name]!=null&&!['Sí','No'].includes(eq[name]))throw new Error('Revisa las respuestas de funcionamiento.');
  for(const [key,max] of [['bateria',100],['ciclos',10000]] as const) {
    if(eq[key]!=null&&(String(eq[key]).trim()===''||!Number.isFinite(Number(eq[key]))||Number(eq[key])<0||Number(eq[key])>max||!Number.isInteger(Number(eq[key]))))throw new Error(`Revisa ${key==='bateria'?'la salud de batería':'los ciclos de batería'}.`);
  }
  const error=C.eligibilidad(equipmentData(eq),config,true);if(error)throw new Error(error);
}

export function validateCustomerRequest(input: DataRecord, config: Config) {
  if(!['Compra','Venta a STACK'].includes(input.tipo))throw new Error('Selecciona el tipo de solicitud.');
  const name=input.contact?.nombre,phone=input.contact?.whatsapp;
  if(typeof name!=='string'||!name.trim()||name.length>100||typeof phone!=='string'||!/^\+?[\d\s()-]+$/.test(phone)||phone.replace(/\D/g,'').length<10||phone.replace(/\D/g,'').length>15)throw new Error('Completa tu nombre y un WhatsApp válido.');
  if(input.consentimiento!==true)throw new Error('Acepta el aviso de privacidad para enviar tu solicitud.');
  if(!config.lugares.includes(input.lugar)||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00-06:00$/.test(input.fecha_hora||'')||!Number.isFinite(Date.parse(input.fecha_hora)))throw new Error('Elige lugar, día y horario antes de enviar.');
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.solicitud_id||''))throw new Error('No pudimos identificar la solicitud. Vuelve a intentarlo.');
  if(input.tipo!=='Compra') {
    validateCustomerEquipment(input.equipo,config);
    if(!['Efectivo','Transferencia','Trade-In'].includes(input.preferencia_recepcion_valor))throw new Error('Elige cómo quieres recibir el valor.');
  }
  if((input.tipo==='Compra'||input.preferencia_recepcion_valor==='Trade-In')&&!input.inventario_id)throw new Error('Selecciona el equipo que te interesa.');
}

export function requestFingerprint(input: DataRecord) {
  const eq=input.equipo||{};
  return JSON.stringify({tipo:input.tipo,contact:{nombre:input.contact?.nombre?.trim(),whatsapp:input.contact?.whatsapp?.replace(/\D/g,'')},consentimiento:input.consentimiento,
    equipo:input.tipo==='Compra'?null:Object.fromEntries(['box_id','familia','marca','modelo','capacidad','clasificacion','color','ram','procesador','bateria','ciclos','accesorios','funcional','bloqueo','pantalla_rota','piezas_cambiadas'].map(k=>[k,eq[k]??null])),
    inventario_id:input.inventario_id||null,lugar:input.lugar,fecha_hora:input.fecha_hora,preferencia:input.tipo==='Compra'?null:input.preferencia_recepcion_valor});
}

export function publicAnalyticsLocation(value:string) {
  const url=new URL(value);if(url.hash.startsWith('#solicitud/'))url.hash='solicitud';return url.href;
}

export function submitLocalCustomerRequest(db: LocalDatabase,input: DataRecord,now=Date.now()) {
  validateCustomerRequest(input,db.config);
  const fingerprint=requestFingerprint(input),existing=db.citas.find(c=>c.solicitud_publica_id===input.solicitud_id);
  if(existing) {
    if(existing.solicitud_publica_hash!==fingerprint)throw new Error('La solicitud ya fue enviada. Consulta su enlace privado.');
    return existing;
  }
  const next=structuredClone(db),purchase=input.tipo==='Compra';
  let quote:DataRecord|undefined;
  if(!purchase) {
    const offer=C.oferta(equipmentData(input.equipo),[...next.precios_referencia,...next.catalogo_precios||[]] as Reference[],next.config,true);
    if((offer.monto??null)!==(input.monto_visto??null))throw new Error('La oferta se actualizó. Revisa el estimado antes de enviar.');
    quote={id:crypto.randomUUID(),tipo_operacion:input.preferencia_recepcion_valor==='Trade-In'?'Trade-In':'Venta a STACK',inventario_id:input.inventario_id||null,
      cliente_nombre:input.contact.nombre.trim(),cliente_whatsapp:input.contact.whatsapp,equipo_familia:input.equipo.familia,equipo_marca:input.equipo.marca,equipo_modelo:input.equipo.modelo,
      clasificacion_declarada:input.equipo.clasificacion,especificaciones_declaradas:Object.fromEntries(['box_id','familia','marca','modelo','capacidad','color','ram','procesador','bateria','ciclos','clasificacion','funcional','bloqueo','pantalla_rota','piezas_cambiadas','accesorios'].filter(key=>input.equipo[key]!==undefined).map(key=>[key,input.equipo[key]])),accesorios_declarados:input.equipo.accesorios,monto_oferta_preliminar:offer.monto??null,
      fecha_creacion:new Date(now).toISOString(),vigencia_hasta:new Date(now+86400000).toISOString(),estado_cotizacion:'Pendiente',consentimiento_fecha:new Date(now).toISOString(),consentimiento_version:db.config.version_privacidad};
    next.cotizaciones_leads.push(quote);
  }
  const row=bookLocalAppointment(next,{tipo:input.tipo,cotizacion_id:quote?.id||null,inventario_id:input.inventario_id||null,fecha_hora:input.fecha_hora,lugar:input.lugar,
    preferencia_recepcion_valor:purchase?null:input.preferencia_recepcion_valor,cliente_nombre:input.contact.nombre.trim(),cliente_whatsapp:input.contact.whatsapp,consentimiento:true},now);
  Object.assign(row,{solicitud_publica_id:input.solicitud_id,solicitud_publica_hash:fingerprint,seguimiento_access:crypto.randomUUID(),seguimiento_hasta:now+30*86400000});
  Object.assign(db,next);return row;
}

export function customerRequestView(appointment:DataRecord,quote?:DataRecord,item?:DataRecord) {
  const purpose=appointmentPurpose(appointment,quote,item);
  return {id:appointment.id,fecha_hora:appointment.fecha_hora,lugar:appointment.lugar,duracion_minutos:appointment.duracion_minutos,estado_cita:appointment.estado_cita,
    tipo:appointment.tipo,trade_in:purpose.kind==='trade',motivo_visita:purpose.reason.replace('su equipo','mi equipo'),equipo_cliente:purpose.customerEquipment,equipo_stack:purpose.targetEquipment,sku_stack:purpose.targetSku,pago_solicitado:purpose.payment,revision_autorizada:!!quote?.trade_in_aprobado_en,
    cerrada:!!appointment.seguimiento_cerrado_en||['Compra concretada','Compra no concretada'].includes(quote?.resultado_operacion),
    modelo:quote?.equipo_modelo||item?.modelo||'Visita a STACK'};
}

export function customerRequestStatus(row:DataRecord,now=Date.now()) {
  if(row.cerrada)return {title:'Solicitud cerrada',description:'STACK registró el resultado de tu visita. Puedes contactarnos si quieres continuar con una nueva solicitud.'};
  if(['Cancelada','No asistió','No_Show'].includes(row.estado_cita))return {title:row.estado_cita==='Cancelada'?'Visita cancelada':'Visita sin asistencia registrada',description:'Contáctanos por WhatsApp si quieres acordar otra fecha.'};
  if(['Asistió','Completada'].includes(row.estado_cita))return {title:'Visita atendida',description:'Gracias por visitarnos. Consulta con STACK los detalles de tu operación.'};
  const end=Date.parse(row.fecha_hora)+Number(row.duracion_minutos||30)*60000;
  if(Number.isFinite(end)&&end<=now)return {title:row.estado_cita==='Pendiente de confirmación'?'Tu solicitud sigue pendiente':'El seguimiento de tu visita está pendiente',description:'El horario indicado ya pasó. Si todavía necesitas atención, contáctanos por WhatsApp para revisar lo ocurrido o acordar otra fecha.'};
  if(['Agendada','Programada'].includes(row.estado_cita))return {title:'Tu visita está confirmada',description:'Te esperamos en el lugar y horario indicados. Si necesitas un cambio, contáctanos por WhatsApp.'};
  return {title:'Recibimos tu solicitud',description:row.trade_in&&!row.revision_autorizada?'Revisaremos tu Trade-In y te contactaremos por WhatsApp para confirmar si puede continuar y acordar la visita.':'STACK te contactará por WhatsApp para confirmar la visita. El horario solicitado puede cambiar de común acuerdo.'};
}
