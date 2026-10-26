import C from './core.ts';
import type { DataRecord } from '../types/runtime.ts';

export function appointmentPurpose(appointment:DataRecord,quote?:DataRecord,item?:DataRecord) {
  const kind=appointment.tipo==='Compra'?'purchase':appointment.preferencia_recepcion_valor==='Trade-In'||(!appointment.preferencia_recepcion_valor&&quote?.tipo_operacion==='Trade-In')?'trade':quote||appointment.tipo==='Venta a STACK'?'sale':'visit';
  const equipment=(model:unknown,capacity:unknown,fallback:string)=>[model,capacity].filter(Boolean).map(String).join(' · ')||fallback;
  return {kind,reason:{purchase:'Comprar un equipo de STACK',sale:'Vender su equipo',trade:'Dar su equipo a cuenta',visit:'Consultar en STACK'}[kind],
    customerEquipment:kind==='sale'||kind==='trade'?equipment(quote?.equipo_modelo,quote?.especificaciones_declaradas?.capacidad,'Equipo del cliente por confirmar'):null,
    targetEquipment:kind==='purchase'||kind==='trade'?equipment(item?.modelo,item?.especificaciones?.capacidad,'Equipo de STACK por confirmar'):null,
    targetSku:kind==='purchase'||kind==='trade'?String(item?.sku||''):null,
    payment:kind==='sale'&&['Efectivo','Transferencia'].includes(appointment.preferencia_recepcion_valor)?String(appointment.preferencia_recepcion_valor):null};
}

export function appointmentPurposeRows(purpose:ReturnType<typeof appointmentPurpose>,customer=false) {
  const e=C.escape;
  return `<div><dt>Motivo de la visita</dt><dd>${e(purpose.reason)}</dd></div>${purpose.customerEquipment?`<div class="appointment-equipment-source"><dt>${purpose.kind==='trade'?(customer?'Tu equipo a cuenta':'Equipo que entrega el cliente'):(customer?'Tu equipo':'Equipo del cliente')}</dt><dd>${e(purpose.customerEquipment)}</dd></div>`:''}${purpose.targetEquipment?`<div class="appointment-equipment-target"><dt>${purpose.kind==='trade'?(customer?'Equipo que te interesa de STACK':'Equipo que quiere de STACK'):'Equipo que le interesa'}</dt><dd>${e(purpose.targetEquipment)}${purpose.targetSku?` <span class="appointment-equipment-sku">${e(purpose.targetSku)}</span>`:''}</dd></div>`:''}${purpose.kind==='sale'?`<div><dt>Pago solicitado</dt><dd>${e(purpose.payment||'Por confirmar')}</dd></div>`:''}`;
}
