import test from 'node:test';
import assert from 'node:assert/strict';
import C from '../src/lib/core.ts';
import { saveLocalAdminAppointment, deleteLocalAppointment, availableAppointmentSlots, availableSlotsByDay, groupQuotes, quoteDisplayStatus, normalizeQuoteResult } from '../src/lib/admin-scheduling.ts';
import type { LocalDatabase } from '../src/types/runtime.ts';
const day='2030-10-15', now=Date.parse('2030-10-14T00:00:00Z');
function fixture(): LocalDatabase {return {config:structuredClone(C.defaults),inventario:[],precios_referencia:[],eventos_analitica:[],citas:[],cotizaciones_leads:[{id:'q',cliente_nombre:'Cliente',cliente_whatsapp:'5500000000',tipo_operacion:'Trade-In',inventario_id:'i',resultado_operacion:'Aceptado',vigencia_hasta:'2020-01-01'}]};}
const appointment={cotizacion_id:'q',fecha_hora:day+'T10:00:00-06:00',lugar:'Tienda STACK',estado_cita:'Agendada'};
test('Agenda administrativa precarga cotización en trato aunque su oferta venció; corrige contacto en ambos registros',()=>{
 const db=fixture(),row=saveLocalAdminAppointment(db,appointment,now);
 assert.equal(row.cliente_nombre,'Cliente');assert.equal(row.inventario_id,'i');assert.equal(row.preferencia_recepcion_valor,'Trade-In');
 saveLocalAdminAppointment(db,{...row,cliente_nombre:'Cliente corregido',cliente_whatsapp:'5511111111',fecha_hora:day+'T11:00:00-06:00'},now);
 assert.equal(db.citas.length,1);assert.equal(db.cotizaciones_leads[0].cliente_nombre,'Cliente corregido');assert.equal(db.cotizaciones_leads[0].cliente_whatsapp,'5511111111');
});
test('No duplica una cita vinculada y no cambia el contacto cuando falla por cruce',()=>{
 const db=fixture();saveLocalAdminAppointment(db,appointment,now);
 assert.throws(()=>saveLocalAdminAppointment(db,{...appointment,fecha_hora:day+'T11:00:00-06:00'},now),/ya tiene una cita/);
 saveLocalAdminAppointment(db,{es_bloqueo:true,fecha_hora:day+'T12:00:00-06:00',fin_bloqueo:day+'T14:00:00-06:00',motivo_bloqueo:'Sin atención'},now);
 const row=db.citas[0];assert.throws(()=>saveLocalAdminAppointment(db,{...row,fecha_hora:day+'T12:30:00-06:00',cliente_nombre:'Cambio fallido'},now),/horario ya está ocupado/);
 assert.equal(db.cotizaciones_leads[0].cliente_nombre,'Cliente');assert.equal(row.fecha_hora,day+'T16:00:00.000Z');
});
test('Bloques cubren todo el intervalo, admiten bordes contiguos y al cancelar liberan disponibilidad',()=>{
 const db=fixture();const row=saveLocalAdminAppointment(db,{es_bloqueo:true,fecha_hora:day+'T10:00:00-06:00',fin_bloqueo:day+'T12:00:00-06:00',motivo_bloqueo:'Interno'},now);
 const slots=availableAppointmentSlots(db.config,db.citas,day,undefined,30,now);
 assert.equal(slots.includes('10:30'),false);assert.equal(slots.includes('12:00'),true);
 saveLocalAdminAppointment(db,{...row,fin_bloqueo:day+'T12:00:00-06:00',estado_cita:'Cancelada'},now);
 assert.equal(availableAppointmentSlots(db.config,db.citas,day,undefined,30,now).includes('10:30'),true);
});
test('Reprogramar excluye la propia cita y rechaza horarios pasados, bloqueos invertidos y cotizaciones sin aceptar',()=>{
 const db=fixture(),row=saveLocalAdminAppointment(db,appointment,now);
 assert.ok(availableAppointmentSlots(db.config,db.citas,day,row.id,30,now).includes('10:00'));
 assert.throws(()=>saveLocalAdminAppointment(db,{es_bloqueo:true,fecha_hora:day+'T12:00:00-06:00',fin_bloqueo:day+'T10:00:00-06:00',motivo_bloqueo:'Interno'},now),/inicio y el fin/);
 assert.throws(()=>saveLocalAdminAppointment(db,{fecha_hora:'2020-01-01T10:00:00-06:00'},now),/futuro/);
 db.cotizaciones_leads[0].resultado_operacion='Pendiente';db.citas=[];
 assert.throws(()=>saveLocalAdminAppointment(db,appointment,now),/Acepta la recepción/);
});
test('Archivo agrupa cierres con conteos y En trato tiene prioridad sobre Pendiente',()=>{
 const quotes=[{estado_cotizacion:'Pendiente',resultado_operacion:'Aceptado'},{resultado_operacion:'Compra concretada'},{resultado_operacion:'Compra no concretada'}];
 const groups=groupQuotes(quotes);assert.equal(groups.active.length,1);assert.equal(groups.completed.length,1);assert.equal(groups.notCompleted.length,1);
 assert.equal(quoteDisplayStatus(quotes[0]),'En trato');
});

for(const type of ['Venta a STACK','Trade-In'])test(`Cancelar / declinar ${type} se archiva y aumenta el conteo sin eliminar el registro`,()=>{
 const quotes=[{id:'old',resultado_operacion:'Compra no concretada'},{id:'cancelled',tipo_operacion:type,resultado_operacion:'Aceptado'}];
 assert.equal(groupQuotes(quotes).notCompleted.length,1);
 quotes[1].resultado_operacion=normalizeQuoteResult('Cancelar / declinar');
 const groups=groupQuotes(quotes);assert.equal(groups.active.length,0);assert.equal(groups.notCompleted.length,2);
 assert.equal(groups.notCompleted[1].id,'cancelled');assert.equal(quoteDisplayStatus(quotes[1]),'Compra no concretada');
});


test('Eliminar cita libera el horario y conserva la cotización y el equipo apartado',()=>{
 const db=fixture();db.inventario=[{id:'i',estado:'Apartado'}];const row=saveLocalAdminAppointment(db,appointment,now);
 const quote=structuredClone(db.cotizaciones_leads[0]);
 assert.equal(availableAppointmentSlots(db.config,db.citas,day,undefined,30,now).includes('10:00'),false);
 assert.deepEqual(deleteLocalAppointment(db,row.id),{id:row.id,es_bloqueo:false});
 assert.equal(db.citas.length,0);assert.equal(availableAppointmentSlots(db.config,db.citas,day,undefined,30,now).includes('10:00'),true);
 assert.deepEqual(db.cotizaciones_leads[0],quote);assert.equal(db.inventario[0].estado,'Apartado');
});
test('Eliminar bloqueo libera todo su intervalo y un id inexistente no altera la agenda',()=>{
 const db=fixture();const row=saveLocalAdminAppointment(db,{es_bloqueo:true,fecha_hora:day+'T12:00:00-06:00',fin_bloqueo:day+'T14:00:00-06:00',motivo_bloqueo:'Prueba'},now);
 assert.throws(()=>deleteLocalAppointment(db,'missing'),/No encontramos/);assert.equal(db.citas.length,1);
 assert.equal(deleteLocalAppointment(db,row.id).es_bloqueo,true);
 for(const time of ['12:00','12:30','13:00','13:30'])assert.equal(availableAppointmentSlots(db.config,db.citas,day,undefined,30,now).includes(time),true);
});
test('El calendario de visitas marca días libres, completos y sin atención en un solo rango',()=>{
 const config=structuredClone(C.defaults);
 const rows=config.horarios.map((time:string)=>({id:'r'+time,fecha_hora:`2030-10-16T${time}:00-06:00`,estado_cita:'Agendada',duracion_minutos:30}));
 const map=availableSlotsByDay(config,rows,'2030-10-13','2030-10-17',now);
 assert.deepEqual(Object.keys(map),['2030-10-13','2030-10-14','2030-10-15','2030-10-16','2030-10-17']);
 assert.deepEqual(map['2030-10-13'],[]); // domingo, sin atención
 assert.equal(map['2030-10-15'].length,config.horarios.length);
 assert.deepEqual(map['2030-10-16'],[]); // completo
 assert.equal(map['2030-10-17'].length,config.horarios.length);
});
