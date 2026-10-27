import test from 'node:test';
import assert from 'node:assert/strict';
import C from '../src/lib/core.ts';
import {validateCustomerEquipment,submitLocalCustomerRequest} from '../src/lib/customer-request.ts';
import {reviewQuoteAmount,physicalReview} from '../src/lib/quote-review.ts';
import type {LocalDatabase} from '../src/types/runtime.ts';
const eq={familia:'iPhone',marca:'Apple',modelo:'iPhone 15',capacidad:'128 GB',clasificacion:'B'};
const refs=[{marca:'Apple',modelo:'iPhone 15',capacidad:'128 GB',clasificacion:'B',precio_referencia:5000}];
const now=Date.parse('2030-10-14T00:00:00Z');
test('Oferta preliminar usa grado A/B/C sin inventar batería ni respuestas de funcionamiento',()=>{
  validateCustomerEquipment(eq,C.defaults);assert.equal(C.oferta(eq,refs,C.defaults,true).monto,5001);
  assert.equal('bateria' in eq,false);assert.ok(C.oferta(eq,refs,C.defaults).error);
  assert.throws(()=>validateCustomerEquipment({...eq,clasificacion:''},C.defaults));
  assert.throws(()=>validateCustomerEquipment({...eq,bateria:70},C.defaults),/batería/);
  assert.throws(()=>validateCustomerEquipment({...eq,bloqueo:'Sí'},C.defaults),/bloqueos/);
});
test('Solicitud simplificada conserva el estimado y guarda revisión pendiente sin datos inventados',()=>{
  const db:LocalDatabase={config:structuredClone(C.defaults),citas:[],cotizaciones_leads:[],inventario:[],precios_referencia:refs,eventos_analitica:[]};
  submitLocalCustomerRequest(db,{solicitud_id:crypto.randomUUID(),tipo:'Venta a STACK',equipo:eq,contact:{nombre:'Prueba',whatsapp:'5500000000'},consentimiento:true,fecha_hora:'2030-10-15T10:00:00-06:00',lugar:'Tienda STACK',preferencia_recepcion_valor:'Transferencia',monto_visto:5001},now);
  assert.equal(db.citas[0].estado_cita,'Pendiente de confirmación');assert.equal(db.cotizaciones_leads[0].monto_oferta_preliminar,5001);
  assert.equal(db.cotizaciones_leads[0].especificaciones_declaradas.bateria,undefined);
  assert.equal(db.cotizaciones_leads[0].especificaciones_declaradas.funcional,undefined);
});
test('Cerrar la compra exige revisión física real y conserva la declaración original',()=>{
  const q={equipo_familia:eq.familia,equipo_marca:eq.marca,equipo_modelo:eq.modelo,especificaciones_declaradas:eq};
  const revision={resultado_operacion:'Compra concretada',clasificacion_validada:'B'};
  assert.throws(()=>reviewQuoteAmount(q,revision,refs,C.defaults));
  const checked=physicalReview({revision_bateria:'90',revision_funcional:'Sí',revision_bloqueo:'No',revision_pantalla_rota:'No',revision_piezas_cambiadas:'No',revision_accesorios:'Solo equipo'});
  assert.equal(reviewQuoteAmount(q,{...revision,revision_equipo:checked},refs,C.defaults),5001);
  assert.equal(q.especificaciones_declaradas,eq);assert.equal('bateria' in eq,false);
  assert.throws(()=>physicalReview({revision_bateria:'101'}));
});
