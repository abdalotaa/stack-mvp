import test from 'node:test';
import assert from 'node:assert/strict';
import C from '../src/lib/core.ts';
import { appointmentNextStep, overdueAppointments, reservationContext, closeLocalQuote, customerWhatsApp, renderAdminAttention, renderReservationDecision } from '../src/lib/admin-follow-up.ts';
import { saveLocalAdminAppointment } from '../src/lib/admin-scheduling.ts';
import type { LocalDatabase } from '../src/types/runtime.ts';

const now = Date.parse('2030-10-15T18:00:00Z');
function fixture(): LocalDatabase {
  return { config: structuredClone(C.defaults), inventario: [{id:'i',estado:'Apartado',modelo:'iPhone'}], precios_referencia: [], eventos_analitica: [],
    cotizaciones_leads: [{id:'q',inventario_id:'i',tipo_operacion:'Trade-In',trade_in_aprobado_en:'2030-10-01',cliente_nombre:'Cliente',cliente_whatsapp:'5512345678'}],
    citas: [{id:'a',cotizacion_id:'q',inventario_id:'i',fecha_hora:'2030-10-01T10:00:00-06:00',duracion_minutos:30,estado_cita:'Agendada',cliente_nombre:'Cliente',cliente_whatsapp:'5512345678',lugar:'Tienda STACK'}] };
}
test('Pendientes abarcan semanas anteriores, vencen al terminar y nunca cambian la asistencia', () => {
  const db=fixture();
  db.citas.push({id:'ongoing',fecha_hora:'2030-10-15T11:45:00-06:00',duracion_minutos:30,estado_cita:'Agendada'},
    {id:'block',fecha_hora:'2030-10-01T10:00:00-06:00',es_bloqueo:true,estado_cita:'Agendada'},
    {id:'cancelled',fecha_hora:'2030-10-01T10:00:00-06:00',estado_cita:'Cancelada'});
  assert.deepEqual(overdueAppointments(db,now).map(c=>c.id),['a']);
  assert.equal(db.citas[0].estado_cita,'Agendada');
  assert.match(appointmentNextStep(db.citas[0],db,now),/ya pasó/);
  db.citas[0].estado_cita='Asistió';
  assert.match(appointmentNextStep(db.citas[0],db,now),/resultado/);
  assert.equal(overdueAppointments(db,now).length,1);
  db.cotizaciones_leads[0].resultado_operacion='Compra concretada';
  assert.equal(overdueAppointments(db,now).length,0);
});
test('Cancelar exige decisión y liberar rechaza otros compromisos sin guardar parcialmente', () => {
  const db=fixture(),before=structuredClone(db);
  assert.throws(()=>saveLocalAdminAppointment(db,{id:'a',estado_cita:'Cancelada'},now),/conservar o liberar/);
  assert.deepEqual(db,before);
  db.citas.push({...db.citas[0],id:'other',cotizacion_id:null,fecha_hora:'2030-10-20T10:00:00-06:00'});
  assert.equal(reservationContext(db,'i','a','q').conflicts.length,1);
  const competing=structuredClone(db);
  assert.throws(()=>saveLocalAdminAppointment(db,{id:'a',estado_cita:'Cancelada',decision_apartado:'liberar'},now),/otro compromiso/);
  assert.deepEqual(db,competing);
  saveLocalAdminAppointment(db,{id:'a',estado_cita:'Cancelada',decision_apartado:'conservar'},now);
  assert.equal(db.inventario[0].estado,'Apartado');
});
test('Cerrar con motivo conserva historial, resuelve citas y libera solo con elección explícita', () => {
  const db=fixture();
  assert.throws(()=>closeLocalQuote(db,'q',{motivo_cierre:'  ',decision_apartado:'liberar'},now),/motivo/);
  closeLocalQuote(db,'q',{motivo_cierre:'El cliente eligió otro equipo',decision_apartado:'liberar'},now);
  assert.equal(db.cotizaciones_leads[0].resultado_operacion,'Compra no concretada');
  assert.equal(db.cotizaciones_leads[0].motivo_cierre,'El cliente eligió otro equipo');
  assert.equal(db.citas[0].estado_cita,'Cancelada');
  assert.ok(db.citas[0].seguimiento_cerrado_en);
  assert.equal(db.inventario[0].estado,'Stock');
  assert.equal(overdueAppointments(db,now).length,0);
  assert.equal(db.citas.length,1);
});
test('Cierre de visita asistida conserva la asistencia y no reescribe compras concretadas', () => {
  const db=fixture();db.citas[0].estado_cita='Asistió';
  saveLocalAdminAppointment(db,{id:'a',cerrar_operacion:true,motivo_cierre:'No hubo acuerdo',decision_apartado:'conservar'},now);
  assert.equal(db.citas[0].estado_cita,'Completada');
  assert.equal(db.inventario[0].estado,'Apartado');
  const sold=fixture();sold.cotizaciones_leads[0].resultado_operacion='Compra concretada';
  assert.throws(()=>closeLocalQuote(sold,'q',{motivo_cierre:'Cambiar',decision_apartado:'conservar'},now),/concretada/);
});

test('Cerrar una cita sin cotización guarda el motivo en el registro persistido y evita reabrirla por accidente',()=>{
  const db=fixture();db.citas[0].cotizacion_id=null;db.citas[0].inventario_id=null;
  saveLocalAdminAppointment(db,{id:'a',cerrar_operacion:true,motivo_cierre:'Visita informativa'},now);
  assert.equal(db.citas[0].motivo_cierre,'Visita informativa');
  assert.ok(db.citas[0].seguimiento_cerrado_en);
  assert.match(appointmentNextStep(db.citas[0],db,now),/Seguimiento cerrado/);
  assert.throws(()=>saveLocalAdminAppointment(db,{id:'a',estado_cita:'Agendada'},now),/ya está cerrada/);
});
test('WhatsApp valida teléfono, añade país mexicano y codifica contexto sin enviar mensajes', () => {
  assert.match(customerWhatsApp('55 1234 5678','Folio <a>')!,/^https:\/\/wa.me\/525512345678\?text=Folio%20%3Ca%3E$/);
  assert.equal(customerWhatsApp('sin número','hola'),null);
});

test('La bandeja muestra pendientes antiguos, escapa texto y la decisión no elige por el operador', () => {
  const db=fixture();db.citas[0].cliente_nombre='<script>prueba</script>';
  const queue=renderAdminAttention(db,true,false,now);
  assert.match(queue,/Citas pasadas sin resolver \(1\)/);
  assert.match(queue,/&lt;script&gt;prueba&lt;\/script&gt;/);
  assert.doesNotMatch(queue,/<script>/);
  assert.match(renderReservationDecision(db,'i','a','q'),/name="decision_apartado"/);
  assert.doesNotMatch(renderReservationDecision(db,'i','a','q'),/checked/);
  assert.equal(renderAdminAttention({...db,citas:[]},false,false,now),'');
});

test('Una cita pendiente vencida aparece una sola vez en la bandeja',()=>{
 const db=fixture();db.citas[0].estado_cita='Pendiente de confirmación';
 const html=renderAdminAttention(db,true,false,now);
 assert.equal((html.match(/data-follow-up-open="a"/g)||[]).length,1);
 assert.doesNotMatch(html,/Solicitudes por confirmar \(1\)/);
});

test('Cerrar una cotización no confunde sus propias citas con reservas de otra operación',()=>{
  const db=fixture();
  assert.deepEqual(reservationContext(db,'i',undefined,'q').conflicts,[]);
  const html=renderReservationDecision(db,'i',undefined,'q');
  assert.doesNotMatch(html,/value="liberar" disabled/);
  db.citas.push({...db.citas[0],id:'other',cotizacion_id:'another'});
  assert.equal(reservationContext(db,'i',undefined,'q').conflicts.length,1);
  assert.match(renderReservationDecision(db,'i',undefined,'q'),/value="liberar" disabled/);
});
test('Cancelar una sola cita sí protege otra cita activa de la misma cotización',()=>{
  const db=fixture();db.citas.push({...db.citas[0],id:'second'});
  assert.equal(reservationContext(db,'i','a','q').conflicts.length,1);
});
