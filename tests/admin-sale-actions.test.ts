import test from 'node:test';
import assert from 'node:assert/strict';
import {quoteSaleAction,appointmentSaleAction} from '../src/lib/admin-sale-actions.ts';
import {renderAppointmentCalendar} from '../src/lib/appointment-calendar.ts';
import C from '../src/lib/core.ts';
import type {LocalDatabase} from '../src/types/runtime.ts';

test('Cotizaciones de venta y Trade-In tienen acceso a registrar aunque la revisión esté pendiente',()=>{
  const purchase={id:'purchase',tipo_operacion:'Venta a STACK',resultado_operacion:'Pendiente'};
  const trade={...purchase,id:'trade',tipo_operacion:'Trade-In',inventario_id:'stock'};
  assert.match(quoteSaleAction(purchase),/data-finish-quote="purchase"/);
  assert.match(quoteSaleAction(trade),/data-quick-sale="stock"/);
  assert.match(quoteSaleAction(trade),/data-sale-quote="trade"/);
  assert.match(quoteSaleAction(trade),/>Registrar Trade-In<\/button>/);
  assert.match(quoteSaleAction(purchase),/>Registrar compra<\/button>/);
  assert.doesNotMatch(quoteSaleAction(purchase),/disabled/);
});
test('Solicitudes cerradas, bloqueos y visitas canceladas no ofrecen registrar por segunda vez',()=>{
  for(const resultado_operacion of ['Compra concretada','Compra no concretada'])assert.equal(quoteSaleAction({id:'q',resultado_operacion}),'');
  assert.equal(quoteSaleAction({id:'q',seguimiento_cerrado_en:'2026-10-29'}),'');
  for(const estado_cita of ['Cancelada','No asistió','Completada'])assert.equal(appointmentSaleAction({id:'a',tipo:'Compra',inventario_id:'i',estado_cita},[]),'');
  assert.equal(appointmentSaleAction({id:'b',es_bloqueo:true},[]),'');
});
test('La agenda dirige la venta al producto y a la solicitud correctos, sin exigir abrir la ficha primero',()=>{
  const q={id:'q',tipo_operacion:'Venta a STACK'};
  assert.match(appointmentSaleAction({id:'a',cotizacion_id:'q',estado_cita:'Agendada'},[q]),/data-finish-quote="q"/);
  const direct=appointmentSaleAction({id:'direct',tipo:'Compra',inventario_id:'i',estado_cita:'Pendiente de confirmación'},[]);
  assert.match(direct,/data-quick-sale="i"/);assert.match(direct,/data-sale-appointment="direct"/);
  assert.match(quoteSaleAction(q,true),/disabled/);
});
test('La lista de citas presenta la operación correspondiente junto a la fila, sin anidar botones',()=>{
  const db:LocalDatabase={config:C.defaults,inventario:[],precios_referencia:[],eventos_analitica:[],cotizaciones_leads:[{id:'q',tipo_operacion:'Venta a STACK'}],citas:[{id:'a',cotizacion_id:'q',cliente_nombre:'Cliente',tipo:'Venta a STACK',fecha_hora:'2030-10-15T10:00:00-06:00',estado_cita:'Agendada'}]};
  const html=renderAppointmentCalendar(db,{day:'2030-10-15',month:'2030-10',view:'list',status:'Todas'});
  assert.match(html,/week-list-entry/);assert.match(html,/data-finish-quote="q"/);
  const entry=html.slice(html.indexOf('class="week-list-entry"'));
  assert.ok(entry.indexOf('</button>')<entry.indexOf('data-finish-quote="q"'));
});
