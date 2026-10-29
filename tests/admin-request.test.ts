import test from 'node:test';
import assert from 'node:assert/strict';
import C from '../src/lib/core.ts';
import {manageLocalRequest,requestDisplayStatus} from '../src/lib/admin-request.ts';
import type {LocalDatabase} from '../src/types/runtime.ts';
const now=Date.parse('2030-10-15T08:00:00-06:00');
const fixture=():LocalDatabase=>({config:structuredClone(C.defaults),inventario:[{id:'i',estado:'Stock'}],cotizaciones_leads:[{id:'q',tipo_operacion:'Trade-In',inventario_id:'i',cliente_nombre:'Prueba',cliente_whatsapp:'5500000000',estado_cotizacion:'Pendiente'}],citas:[{id:'a',cotizacion_id:'q',inventario_id:'i',fecha_hora:'2030-10-15T10:00:00-06:00',estado_cita:'Pendiente de confirmación',lugar:'Tienda STACK',cliente_nombre:'Prueba',cliente_whatsapp:'5500000000',duracion_minutos:30}],precios_referencia:[],eventos_analitica:[]});
test('One acceptance confirms the visit and reserves Trade-In, including edits',()=>{
 const db=fixture();const saved=manageLocalRequest(db,'q',{id:'a',estado_cita:'Agendada',fecha_hora:'2030-10-15T11:00:00-06:00',cliente_nombre:'Nombre corregido'},now);
 assert.equal(saved.cita.estado_cita,'Agendada');assert.equal(saved.cotizacion?.cliente_nombre,'Nombre corregido');assert.ok(saved.cotizacion?.trade_in_aprobado_en);assert.equal(db.inventario[0].estado,'Apartado');assert.equal(requestDisplayStatus(db.cotizaciones_leads[0],db.citas),'Visita confirmada');
 manageLocalRequest(db,'q',{id:'a',estado_cita:'Agendada'},now);assert.equal(db.citas.length,1);
});
test('A conflicting edit rolls back both acceptance and inventory reservation',()=>{
 const db=fixture();db.citas.push({id:'other',fecha_hora:'2030-10-15T11:00:00-06:00',duracion_minutos:30,estado_cita:'Agendada'});const before=structuredClone(db);
 assert.throws(()=>manageLocalRequest(db,'q',{id:'a',estado_cita:'Agendada',fecha_hora:'2030-10-15T11:00:00-06:00'},now),/ocupado/);assert.deepEqual(db,before);
});
test('Cancelling a visit permits an empty reason and still requires a reservation decision',()=>{
 const db=fixture();manageLocalRequest(db,'q',{id:'a',estado_cita:'Agendada'},now);
 manageLocalRequest(db,'q',{id:'a',estado_cita:'Cancelada',decision_apartado:'liberar',motivo_estado:''},now);
 assert.equal(db.citas[0].estado_cita,'Cancelada');assert.equal(db.inventario[0].estado,'Stock');
});

test('Recording arrival from a pending visit also accepts the request in the same action',()=>{
 const db=fixture();const saved=manageLocalRequest(db,'q',{id:'a',estado_cita:'Asistió'},Date.parse('2030-10-15T12:00:00-06:00'));
 assert.equal(saved.cita.estado_cita,'Asistió');assert.ok(saved.cotizacion?.trade_in_aprobado_en);assert.equal(db.inventario[0].estado,'Apartado');
});
