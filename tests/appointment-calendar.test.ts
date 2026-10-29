import test from 'node:test';
import assert from 'node:assert/strict';
import { monthDays, shiftMonth, mexicoDate, calendarAppointments, renderAppointmentCalendar, weekDays, shiftDay, appointmentLanes } from '../src/lib/appointment-calendar.ts';
import C from '../src/lib/core.ts';
import type { LocalDatabase } from '../src/types/runtime';

test('Calendario empieza en lunes, incluye año bisiesto y cruza años', () => {
  const days = monthDays('2028-02');
  assert.equal(days.length, 42);
  assert.equal(days[0], '2028-01-31');
  assert.ok(days.includes('2028-02-29'));
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
  assert.equal(mexicoDate('2026-10-09T02:00:00Z'), '2026-10-08');
});

test('Agenda agrupa en hora de México, filtra estados y escapa contactos', () => {
  const data: LocalDatabase = { config: C.defaults, inventario: [], cotizaciones_leads: [], precios_referencia: [], eventos_analitica: [], citas: [
    { id: 'a', fecha_hora: '2026-10-09T02:00:00Z', cliente_nombre: '<script>alert(1)</script>', estado_cita: 'Agendada', tipo: 'Compra' },
    { id: 'b', fecha_hora: '2026-10-08T10:00:00-06:00', estado_cita: 'Cancelada' },
    { id: 'c', fecha_hora: 'invalid', estado_cita: 'Agendada' },
  ] };
  const appointments = calendarAppointments(data, 'Todas');
  assert.deepEqual(appointments.map(c => c.id), ['b', 'a']);
  assert.equal(appointments[1].day, '2026-10-08');
  assert.equal(appointments[1].time, '20:00');
  assert.equal(appointments[1].payment, 'Compra de inventario');
  assert.deepEqual(calendarAppointments(data, 'Agendada').map(c => c.id), ['a']);
  const html = renderAppointmentCalendar(data, { month: '2026-10', day: '2026-10-08', status: 'Agendada', appointmentId: 'a' });
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('data-appointment="a"'));
  assert.ok(!html.includes('data-appointment="b"'));
});

test('Semana conserva lunes a domingo al cruzar meses y años', () => {
  assert.deepEqual(weekDays('2027-01-01'), ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
  assert.equal(shiftDay('2028-02-28', 1), '2028-02-29');
});

test('Citas simultáneas se distribuyen en columnas y reconoce estados del diccionario', () => {
  const data: LocalDatabase = { config: C.defaults, inventario: [], cotizaciones_leads: [], precios_referencia: [], eventos_analitica: [], citas: [
    { id: 'a', fecha_hora: '2026-10-08T10:00:00-06:00', estado_cita: 'Programada' },
    { id: 'b', fecha_hora: '2026-10-08T10:15:00-06:00', estado_cita: 'Agendada' },
    { id: 'c', fecha_hora: '2026-10-08T11:00:00-06:00', estado_cita: 'No_Show' },
  ] };
  assert.equal(calendarAppointments(data, 'Agendada').length, 2);
  assert.equal(calendarAppointments(data, 'No asistió').length, 1);
  const lanes = appointmentLanes(calendarAppointments(data, 'Todas'), 30);
  assert.deepEqual(lanes.map(c => [c.lane, c.columns]), [[0, 2], [1, 2], [0, 1]]);
});


test('Bloque interno ocupa su duración real y el detalle permite editar sin exponerlo en el catálogo',()=>{
 const data: LocalDatabase={config:C.defaults,inventario:[],cotizaciones_leads:[],precios_referencia:[],eventos_analitica:[],citas:[{id:'block',es_bloqueo:true,motivo_bloqueo:'Pausa interna',fecha_hora:'2030-10-15T12:00:00-06:00',duracion_minutos:120,estado_cita:'Agendada'}]};
 const entries=calendarAppointments(data,'Todas');assert.equal(entries[0].duration,120);assert.equal(entries[0].client,'Bloqueo interno');
 const html=renderAppointmentCalendar(data,{month:'2030-10',day:'2030-10-15',status:'Todas',appointmentId:'block'});
 const agenda=renderAppointmentCalendar(data,{month:'2030-10',day:'2030-10-15',status:'Todas'});
 assert.match(agenda,/12:00 – 14:00/);assert.match(agenda,/internal-block/);assert.match(html,/Cambiar horario del bloqueo/);assert.match(html,/Eliminar bloqueo/);assert.match(html,/Volver a la agenda/);assert.doesNotMatch(html,/week-grid-body/);
});


test('WhatsApp de la cita o de la cotización solo aparece al abrir el detalle',()=>{
 const data:LocalDatabase={config:C.defaults,inventario:[],precios_referencia:[],eventos_analitica:[],cotizaciones_leads:[{id:'q',cliente_whatsapp:'5512345678'}],citas:[{id:'a',cotizacion_id:'q',fecha_hora:'2030-10-15T10:00:00-06:00',estado_cita:'Pendiente de confirmación'}]};
 const state={month:'2030-10',day:'2030-10-15',status:'Todas'};
 assert.doesNotMatch(renderAppointmentCalendar(data,state),/5512345678/);
 assert.match(renderAppointmentCalendar(data,{...state,appointmentId:'a'}),/<dt>WhatsApp<\/dt><dd>5512345678<\/dd>/);
 data.citas[0].cliente_whatsapp='5500000000';
 assert.match(renderAppointmentCalendar(data,{...state,appointmentId:'a'}),/5500000000/);
});
