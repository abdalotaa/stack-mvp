import test from 'node:test';
import assert from 'node:assert/strict';
import C from '../src/lib/core.ts';
import { submitLocalCustomerRequest, customerRequestView, customerRequestStatus, publicAnalyticsLocation } from '../src/lib/customer-request.ts';
import { signRequestAccess, verifyRequestAccess } from '../src/server/request-access.ts';
import type { LocalDatabase } from '../src/types/runtime.ts';
const now=Date.parse('2030-10-14T00:00:00Z');
const eq={familia:'iPhone',marca:'Apple',modelo:'iPhone 15',capacidad:'128 GB',clasificacion:'B',bateria:90,accesorios:'Solo equipo',funcional:'Sí',bloqueo:'No',pantalla_rota:'No',piezas_cambiadas:'No'};
const input=()=>({solicitud_id:crypto.randomUUID(),tipo:'Venta a STACK',equipo:{...eq},contact:{nombre:'Prueba',whatsapp:'5500000000'},consentimiento:true,fecha_hora:'2030-10-15T10:00:00-06:00',lugar:'Tienda STACK',preferencia_recepcion_valor:'Transferencia',monto_visto:null});
const fixture=():LocalDatabase=>({config:structuredClone(C.defaults),citas:[],cotizaciones_leads:[],inventario:[{id:'i',estado:'Stock',modelo:'iPhone 15',visible_catalogo:true}],precios_referencia:[],eventos_analitica:[]});
test('La solicitud solo se guarda con equipo, contacto y horario completos; un fallo no deja cotizaciones huérfanas',()=>{
  for(const patch of [{fecha_hora:''},{contact:{nombre:'',whatsapp:'5500000000'}},{equipo:{...eq,bateria:''}},{equipo:{...eq,accesorios:''}},{consentimiento:false}]) {
    const db=fixture();assert.throws(()=>submitLocalCustomerRequest(db,{...input(),...patch},now));assert.equal(db.citas.length,0);assert.equal(db.cotizaciones_leads.length,0);
  }
  const db=fixture();db.citas.push({id:'occupied',fecha_hora:input().fecha_hora,duracion_minutos:30,estado_cita:'Agendada'});
  assert.throws(()=>submitLocalCustomerRequest(db,input(),now),/horario/);assert.equal(db.cotizaciones_leads.length,0);
});
test('Venta, Trade-In y compra requieren envío completo; reintentar no duplica ni permite cambiar una solicitud enviada',()=>{
  for(const patch of [{},{preferencia_recepcion_valor:'Trade-In',inventario_id:'i'},{tipo:'Compra',inventario_id:'i',equipo:null}]) {
    const db=fixture(),payload={...input(),...patch},row=submitLocalCustomerRequest(db,payload,now);
    assert.equal(row.estado_cita,'Pendiente de confirmación');assert.ok(row.seguimiento_access);
    assert.equal(submitLocalCustomerRequest(db,payload,now).id,row.id);assert.equal(db.citas.length,1);
    assert.equal(db.cotizaciones_leads.length,payload.tipo==='Compra'?0:1);
    assert.throws(()=>submitLocalCustomerRequest(db,{...payload,lugar:'Solesta'},now),/ya fue enviada/);
  }
});
test('Un cambio de oferta exige revisar el nuevo estimado antes de guardar',()=>{
  const db=fixture();db.precios_referencia.push({marca:'Apple',modelo:'iPhone 15',capacidad:'128 GB',clasificacion:'B',precio_referencia:5000});
  assert.throws(()=>submitLocalCustomerRequest(db,input(),now),/oferta se actualizó/);
  assert.equal(db.cotizaciones_leads.length,0);
});
test('El enlace privado tiene propósito y vencimiento; no sirve para otra cita ni admite alteraciones',()=>{
  const token=signRequestAccess('a','test-secret',now);
  assert.equal(verifyRequestAccess('a',token,'test-secret',now),true);
  assert.equal(verifyRequestAccess('b',token,'test-secret',now),false);
  assert.equal(verifyRequestAccess('a',token+'0','test-secret',now),false);
  assert.equal(verifyRequestAccess('a',token,'test-secret',now+31*86400000),false);
  assert.equal(verifyRequestAccess('a',token,'other-secret',now),false);
});
test('La consulta privada omite contacto, claves, notas y motivos internos; pendiente no se presenta como confirmada',()=>{
  const row=customerRequestView({id:'a',cliente_nombre:'Privado',cliente_whatsapp:'5500000000',estado_cita:'Pendiente de confirmación',seguimiento_access:'secret',motivo_cierre:'Nota interna'}, {notas_revision:'Interno',equipo_modelo:'iPhone'});
  assert.doesNotMatch(JSON.stringify(row),/Privado|5500000000|secret|Nota interna|Interno/);
  assert.equal(customerRequestStatus(row).title,'Recibimos tu solicitud');
  assert.equal(customerRequestStatus({...row,estado_cita:'Agendada'}).title,'Tu visita está confirmada');
});

test('La analítica omite la clave del enlace y una visita pasada no se transforma en inasistencia',()=>{
  assert.equal(publicAnalyticsLocation('https://stack.example/#solicitud/id/secreto'),'https://stack.example/#solicitud');
  assert.equal(customerRequestStatus({estado_cita:'Pendiente de confirmación',fecha_hora:'2030-10-01T10:00:00-06:00'},now).title,'Tu solicitud sigue pendiente');
});
