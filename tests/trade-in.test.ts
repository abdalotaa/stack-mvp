import test from 'node:test';
import assert from 'node:assert/strict';
import { approveLocalTradeIn, acceptLocalQuote, updateLocalQuoteIntent } from '../src/lib/trade-in.ts';
import C from '../src/lib/core.ts';
import { quoteReadyForAppointment, quoteDisplayStatus, saveLocalAdminAppointment } from '../src/lib/admin-scheduling.ts';
import type { LocalDatabase } from '../src/types/runtime.ts';

function fixture(): LocalDatabase {
  return {config:structuredClone(C.defaults),precios_referencia:[],eventos_analitica:[],
    inventario:[{id:'item',estado:'Stock'}],
    cotizaciones_leads:[{id:'quote',tipo_operacion:'Trade-In',inventario_id:'item',estado_cotizacion:'Pendiente'}],
    citas:[{id:'appointment',cotizacion_id:'quote',inventario_id:'item',preferencia_recepcion_valor:'Trade-In',estado_cita:'Agendada'}]};
}
test('Aprobación local aparta solo el equipo solicitado y no cambia la cita; repetir no vuelve a apartar',()=>{
  const db=fixture();approveLocalTradeIn(db,'quote');
  assert.equal(db.inventario[0].estado,'Apartado');
  assert.ok(db.cotizaciones_leads[0].trade_in_aprobado_en);
  assert.equal(db.cotizaciones_leads[0].resultado_operacion,'Pendiente');
  assert.equal(db.citas[0].estado_cita,'Agendada');
  db.inventario[0].estado='Vendido';approveLocalTradeIn(db,'quote');
  assert.equal(db.inventario[0].estado,'Vendido');
});
for(const status of ['Cancelada','No asistió'])test(`No aprueba cita ${status}`,()=>{
  const db=fixture();db.citas[0].estado_cita=status;
  assert.throws(()=>approveLocalTradeIn(db,'quote'),/cita cancelada/);
  assert.equal(db.inventario[0].estado,'Stock');assert.equal(db.cotizaciones_leads[0].trade_in_aprobado_en,undefined);
});
for(const status of ['Apartado','Vendido'])test(`No aprueba equipo ${status}`,()=>{
  const db=fixture();db.inventario[0].estado=status;
  assert.throws(()=>approveLocalTradeIn(db,'quote'),/no está disponible/);
  assert.equal(db.cotizaciones_leads[0].trade_in_aprobado_en,undefined);
});
test('Dos solicitudes pendientes no pueden apartar el mismo equipo',()=>{
  const db=fixture();db.cotizaciones_leads.push({...db.cotizaciones_leads[0],id:'other'});
  db.citas.push({...db.citas[0],id:'other-appointment',cotizacion_id:'other'});
  approveLocalTradeIn(db,'quote');assert.throws(()=>approveLocalTradeIn(db,'other'),/no está disponible/);
});
test('El botón de Trade-In rechaza ventas; aceptar permite revisión sin cita',()=>{
  const db=fixture();db.cotizaciones_leads[0].tipo_operacion='Venta a STACK';
  assert.throws(()=>approveLocalTradeIn(db,'quote'),/No encontramos/);
  db.cotizaciones_leads[0].tipo_operacion='Trade-In';db.citas=[];
  assert.equal(approveLocalTradeIn(db,'quote').resultado_operacion,'Pendiente');
});

test('Aceptado en venta confirma revisión sin afectar inventario ni cerrar compra',()=>{
 const db=fixture();db.citas=[];db.cotizaciones_leads[0].tipo_operacion='Venta a STACK';
 acceptLocalQuote(db,'quote');assert.equal(db.cotizaciones_leads[0].resultado_operacion,'Aceptado');
 assert.equal(db.inventario[0].estado,'Stock');assert.equal(db.cotizaciones_leads[0].monto_oferta_final,undefined);
});
test('Selección se guarda antes de agendar y no permite cambiar un apartado aceptado',()=>{
 const db=fixture();db.citas=[];db.inventario.push({id:'iphone17',modelo:'iPhone 17',estado:'Stock'});
 updateLocalQuoteIntent(db,'quote','Trade-In','iphone17');assert.equal(db.cotizaciones_leads[0].inventario_id,'iphone17');
 assert.equal(db.inventario[1].estado,'Stock');acceptLocalQuote(db,'quote');
 assert.equal(db.inventario[1].estado,'Apartado');assert.equal(db.inventario[0].estado,'Stock');
 assert.throws(()=>updateLocalQuoteIntent(db,'quote','Trade-In','item'),/no se puede cambiar/);
});
test('Pasar a venta limpia el equipo solicitado sin apartarlo',()=>{
 const db=fixture();db.citas=[];updateLocalQuoteIntent(db,'quote','Venta a STACK',null);
 assert.equal(db.cotizaciones_leads[0].inventario_id,null);assert.equal(db.inventario[0].estado,'Stock');
});


test('Autorizar revisar el Trade-In conserva Pendiente, aparta el equipo y habilita agendar con el contacto',()=>{
 const db=fixture();db.citas=[];const q=db.cotizaciones_leads[0];q.cliente_nombre='Prueba';q.cliente_whatsapp='5500000000';
 assert.equal(quoteReadyForAppointment(q),false);assert.equal(quoteDisplayStatus(q),'Pendiente');
 approveLocalTradeIn(db,'quote');
 assert.equal(q.resultado_operacion,'Pendiente');assert.equal(quoteDisplayStatus(q),'Revisión autorizada');assert.equal(quoteReadyForAppointment(q),true);
 const appointment=saveLocalAdminAppointment(db,{cotizacion_id:q.id,fecha_hora:'2030-10-15T10:00:00-06:00',lugar:'Tienda STACK',estado_cita:'Pendiente de confirmación'},Date.parse('2030-10-14T00:00:00Z'));
 assert.equal(appointment.cliente_whatsapp,q.cliente_whatsapp);assert.equal(appointment.inventario_id,'item');assert.equal(db.inventario[0].estado,'Apartado');assert.equal(q.resultado_operacion,'Pendiente');
});
