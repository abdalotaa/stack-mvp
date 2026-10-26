import test from 'node:test';
import assert from 'node:assert/strict';
import C from '../src/lib/core.ts';
import { appointmentPurpose, appointmentPurposeRows } from '../src/lib/appointment-purpose.ts';
import { calendarAppointments, renderAppointmentCalendar } from '../src/lib/appointment-calendar.ts';
import { customerRequestView } from '../src/lib/customer-request.ts';
import type { LocalDatabase } from '../src/types/runtime.ts';
const quote={id:'q',tipo_operacion:'Trade-In',equipo_modelo:'iPhone 12',especificaciones_declaradas:{capacidad:'128 GB'},inventario_id:'i'};
const item={id:'i',modelo:'iPhone 15',sku:'STK000123',especificaciones:{capacidad:'256 GB'}};
const appointment={id:'a',cotizacion_id:'q',inventario_id:'i',tipo:'Venta a STACK',preferencia_recepcion_valor:'Trade-In',fecha_hora:'2030-10-15T10:00:00-06:00',estado_cita:'Agendada'};
test('Trade-In separa ambos equipos y no asigna el código de STACK al equipo del cliente',()=>{
  const purpose=appointmentPurpose(appointment,quote,item);
  assert.equal(purpose.customerEquipment,'iPhone 12 · 128 GB');assert.equal(purpose.targetEquipment,'iPhone 15 · 256 GB');assert.equal(purpose.targetSku,'STK000123');
  const html=appointmentPurposeRows(purpose);assert.match(html,/Equipo que entrega el cliente/);assert.match(html,/Equipo que quiere de STACK/);assert.doesNotMatch(html,/Recepción del valor|Pago solicitado/);
  assert.doesNotMatch(html,/iPhone 12[^<]*STK/);
});
test('Compra muestra solo equipo de STACK y venta conserva el pago solicitado',()=>{
  const purchase=appointmentPurpose({tipo:'Compra'},undefined,item);assert.equal(purchase.kind,'purchase');assert.equal(purchase.customerEquipment,null);assert.equal(purchase.payment,null);
  assert.doesNotMatch(appointmentPurposeRows(purchase),/Pago solicitado/);
  const sale=appointmentPurpose({tipo:'Venta a STACK',preferencia_recepcion_valor:'Transferencia'},quote,item);assert.equal(sale.kind,'sale');assert.equal(sale.targetEquipment,null);assert.equal(sale.payment,'Transferencia');
});
test('Agenda identifica Trade-In y permite buscar por cualquiera de los equipos',()=>{
  const db:LocalDatabase={config:C.defaults,citas:[appointment],inventario:[item],cotizaciones_leads:[quote],precios_referencia:[],eventos_analitica:[]};
  assert.match(calendarAppointments(db,'Todas')[0].product,/iPhone 12.*iPhone 15/);
  const html=renderAppointmentCalendar(db,{month:'2030-10',day:'2030-10-15',status:'Todas',view:'list',appointmentId:'a',search:'iPhone 15'});
  assert.match(html,/Trade-In/);assert.match(html,/Equipo que quiere de STACK/);assert.match(html,/STK000123/);
});
test('La consulta privada incluye ambos equipos y omite costos, contacto y notas',()=>{
  const view=customerRequestView(appointment,{...quote,cliente_whatsapp:'privado',notas_revision:'nota interna'},{...item,costo:7777});
  assert.equal(view.equipo_cliente,'iPhone 12 · 128 GB');assert.equal(view.equipo_stack,'iPhone 15 · 256 GB');assert.equal(view.sku_stack,'STK000123');
  assert.doesNotMatch(JSON.stringify(view),/privado|nota interna|7777/);
});
