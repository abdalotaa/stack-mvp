import test from 'node:test';
import assert from 'node:assert/strict';
import C from '../src/lib/core.ts';
import { updateLocalQuoteIntent } from '../src/lib/trade-in.ts';
import { bookLocalAppointment } from '../src/lib/public-booking.ts';
import { reviewQuoteAmount } from '../src/lib/quote-review.ts';
import { saveLocalAdminAppointment, availableAppointmentSlots } from '../src/lib/admin-scheduling.ts';
import type { LocalDatabase } from '../src/types/runtime.ts';
const now=Date.parse('2030-10-14T00:00:00Z');
const body={cotizacion_id:'q',inventario_id:'i',fecha_hora:'2030-10-15T10:00:00-06:00',lugar:'Tienda STACK',tipo:'Venta a STACK',preferencia_recepcion_valor:'Trade-In'};
const fixture=():LocalDatabase=>({config:structuredClone(C.defaults),inventario:[{id:'i',estado:'Stock',visible_catalogo:true}],precios_referencia:[],eventos_analitica:[],citas:[],cotizaciones_leads:[{id:'q',cliente_nombre:'Cliente de prueba',cliente_whatsapp:'5500000000',estado_cotizacion:'Pendiente',tipo_operacion:'Trade-In',vigencia_hasta:'2030-10-15T23:00:00Z',equipo_familia:'iPhone',equipo_marca:'Apple',equipo_modelo:'Sin referencia',especificaciones_declaradas:{capacidad:'128 GB',funcional:'Sí',bloqueo:'No',pantalla_rota:'No',piezas_cambiadas:'No',bateria:90},clasificacion_declarada:'A',monto_oferta_preliminar:null}]});
test('Trade-In sin precio guarda equipo, contacto y horario pendientes, bloquea duplicados y permite confirmar sin cambiar la fecha',()=>{
 const db=fixture(),row=bookLocalAppointment(db,body,now);
 assert.equal(row.estado_cita,'Pendiente de confirmación');assert.equal(row.inventario_id,'i');assert.equal(row.cliente_whatsapp,'5500000000');
 assert.equal(Date.parse(row.fecha_hora),Date.parse(body.fecha_hora));assert.equal(db.inventario[0].estado,'Stock');
 assert.equal(db.cotizaciones_leads[0].inventario_id,'i');assert.equal(db.cotizaciones_leads[0].estado_cotizacion,'Pendiente');
 assert.throws(()=>updateLocalQuoteIntent(db,'q','Venta a STACK',null),/no se puede cambiar/);
 assert.equal(availableAppointmentSlots(db.config,db.citas,'2030-10-15',undefined,30,now).includes('10:00'),false);
 assert.throws(()=>bookLocalAppointment(db,{...body,fecha_hora:'2030-10-15T11:00:00-06:00'},now),/ya tiene una cita/);
 const confirmed=saveLocalAdminAppointment(db,{id:row.id,estado_cita:'Agendada'},now);
 assert.equal(confirmed.estado_cita,'Agendada');assert.equal(Date.parse(confirmed.fecha_hora),Date.parse(body.fecha_hora));assert.equal(db.citas.length,1);
});
test('No se solicita Trade-In sin equipo ni con un equipo no disponible; no guarda parcialmente',()=>{
 for(const patch of [{inventario_id:null},{inventario_id:'missing'}]){const db=fixture();assert.throws(()=>bookLocalAppointment(db,{...body,...patch},now));assert.equal(db.citas.length,0);assert.equal(db.cotizaciones_leads[0].estado_cotizacion,'Pendiente');}
 const db=fixture();db.inventario[0].estado='Apartado';assert.throws(()=>bookLocalAppointment(db,body,now),/disponible/);
});
test('Aceptar revisión con clasificación no exige referencia ni borra el precio final anterior; cerrar sí exige referencia válida',()=>{
 const db=fixture(),q=db.cotizaciones_leads[0];q.monto_oferta_final=123;
 assert.equal(reviewQuoteAmount(q,{resultado_operacion:'Aceptado',clasificacion_validada:'A'},[],db.config),123);
 assert.throws(()=>reviewQuoteAmount(q,{resultado_operacion:'Compra concretada',clasificacion_validada:'A'},[],db.config),/referencia/);
});
