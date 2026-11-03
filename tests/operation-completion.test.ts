import test from 'node:test';
import assert from 'node:assert/strict';
import C from '../src/lib/core.ts';
import {completeLocalOperation,completeLocalSale,operationAmounts} from '../src/lib/operation-completion.ts';
import type {LocalDatabase} from '../src/types/runtime.ts';
function fixture(trade=false):LocalDatabase{return {config:structuredClone(C.defaults),inventario:trade?[{id:'target',sku:'STK000001',estado:'Apartado',modelo:'iPhone 16',precio_publicacion:10000,costo:7000,fecha_compra:'2026-10-01'}]:[],precios_referencia:[],eventos_analitica:[],cotizaciones_leads:[{id:'q',tipo_operacion:trade?'Trade-In':'Venta a STACK',inventario_id:trade?'target':null,trade_in_aprobado_en:trade?'2026-10-20':null,equipo_familia:'iPhone',equipo_marca:'Apple',equipo_modelo:'iPhone 15',clasificacion_validada:'B',monto_oferta_final:5000,cliente_nombre:'Prueba',especificaciones_declaradas:{capacidad:'128 GB',_revision_presencial:{bateria:90,funcional:'Sí',bloqueo:'No',pantalla_rota:'No',piezas_cambiadas:'No',accesorios:'Solo equipo'}}}],citas:[{id:'a',cotizacion_id:'q',estado_cita:'Asistió',fecha_hora:'2026-10-20T10:00:00-06:00',ajuste_plaza:100}]};}
test('Completing a purchase creates hidden inventory, closes the visit and is idempotent',()=>{
  const db=fixture();completeLocalOperation(db,'q',{precio_publicacion:8000,forma_pago:'Transferencia'});
  assert.equal(db.inventario.length,1);assert.equal(db.inventario[0].costo,4900);assert.equal(db.inventario[0].visible_catalogo,false);assert.equal(db.citas[0].estado_cita,'Completada');assert.equal(db.cotizaciones_leads[0].resultado_operacion,'Compra concretada');
  completeLocalOperation(db,'q',{precio_publicacion:8000,forma_pago:'Transferencia'});assert.equal(db.inventario.length,1);
});
test('Trade-In records both sides and preserves the current bonus formula',()=>{
  const db=fixture(true);db.config.bonificacion_trade_in=7;const amounts=operationAmounts(db.cotizaciones_leads[0],db.citas[0],db.inventario[0],db.config);
  assert.equal(amounts.credit,5243);assert.equal(amounts.difference,4757);
  completeLocalOperation(db,'q',{precio_publicacion:8000,forma_pago:'Efectivo'});
  assert.equal(db.inventario[0].estado,'Vendido');assert.equal(db.inventario[0].precio_final_venta,10000);assert.equal(db.inventario[1].costo,5243);assert.equal(db.inventario[1].sku,'STK000002');
});
test('Trade-In sin bonificación registra el mismo valor ofrecido, sin extras',()=>{
  const db=fixture(true),amounts=operationAmounts(db.cotizaciones_leads[0],db.citas[0],db.inventario[0],db.config);
  assert.equal(amounts.bonus,0);assert.equal(amounts.credit,4900);assert.equal(amounts.difference,5100);
  completeLocalOperation(db,'q',{precio_publicacion:8000,forma_pago:'Efectivo'});
  assert.equal(db.inventario[1].costo,4900);
});
test('La revisión incompleta se conserva como incompleta al registrar el importe acordado',()=>{
  const db=fixture();delete db.cotizaciones_leads[0].especificaciones_declaradas._revision_presencial.bateria;
  completeLocalOperation(db,'q',{monto_compra:5000,precio_publicacion:8000,forma_pago:'Transferencia'});
  assert.equal(db.inventario[0].especificaciones._revision_presencial.bateria,undefined);
  assert.equal(db.cotizaciones_leads[0].resultado_operacion,'Compra concretada');
});

test('A change to the shown closing amounts requires another review without partial writes',()=>{
  const db=fixture(),before=structuredClone(db);assert.throws(()=>completeLocalOperation(db,'q',{precio_publicacion:8000,forma_pago:'Transferencia',expected_credit:5000,expected_difference:0}),/cambiaron/);assert.deepEqual(db,before);
});
test('A missing final valuation remains unknown instead of appearing as a zero offer',()=>{
  const db=fixture();db.cotizaciones_leads[0].monto_oferta_final=null;const amounts=operationAmounts(db.cotizaciones_leads[0],db.citas[0],undefined,db.config);assert.equal(Number.isNaN(amounts.base),true);assert.equal(Number.isNaN(amounts.credit),true);
});
test('Registering a sale completes only its selected attended purchase visit and preserves the original inventory record',()=>{
  const db=fixture(true);db.cotizaciones_leads=[];db.citas=[{id:'purchase',tipo:'Compra',inventario_id:'target',estado_cita:'Asistió'},{id:'other',tipo:'Compra',inventario_id:'target',estado_cita:'Pendiente de confirmación'}];
  completeLocalSale(db,'target',{cita_id:'purchase',precio_final_venta:10000,comprador:'Prueba',forma_pago_venta:'Transferencia',fecha_venta:'2026-10-29T12:00:00-06:00'});
  assert.equal(db.inventario[0].estado,'Vendido');assert.equal(db.inventario[0].historial_ventas[0].antes.estado,'Apartado');assert.equal(db.citas[0].estado_cita,'Completada');assert.equal(db.citas[1].estado_cita,'Pendiente de confirmación');
});

test('La venta desde solicitud respeta precio, comprador y fecha acordados y registra ambos equipos una sola vez',()=>{
  const db=fixture(true),now=Date.parse('2026-10-29T20:00:00-06:00');db.config.bonificacion_trade_in=7;
  completeLocalOperation(db,'q',{precio_publicacion:8000,forma_pago:'Transferencia',precio_final_venta:9500,comprador:'Comprador corregido',fecha_venta:'2026-10-28T12:00:00-06:00',expected_credit:5243,expected_difference:4257},now);
  assert.equal(db.inventario[0].precio_final_venta,9500);assert.equal(db.inventario[0].comprador,'Comprador corregido');assert.equal(db.inventario[0].fecha_venta,'2026-10-28T12:00:00-06:00');
  assert.equal(db.inventario[1].costo,5243);assert.equal(db.cotizaciones_leads[0].cierre_operacion.difference,4257);assert.equal(db.citas[0].estado_cita,'Completada');
});
test('Precio inválido o fecha futura en la venta vinculada no guardan parcialmente',()=>{
  for(const bad of [{precio_final_venta:0},{precio_final_venta:Infinity},{comprador:''},{fecha_venta:'2030-01-01T12:00:00-06:00'}]){
    const db=fixture(true),before=structuredClone(db);
    assert.throws(()=>completeLocalOperation(db,'q',{precio_publicacion:8000,forma_pago:'Transferencia',...bad},Date.parse('2026-10-29T20:00:00-06:00')));assert.deepEqual(db,before);
  }
});

test('Compra y Trade-In pueden cerrarse con cita pendiente o confirmada sin registrar asistencia',()=>{
  for(const trade of [false,true])for(const state of ['Pendiente de confirmación','Agendada']){
    const db=fixture(trade);db.citas[0].estado_cita=state;
    completeLocalOperation(db,'q',{precio_publicacion:8000,forma_pago:'Transferencia'});
    assert.equal(db.cotizaciones_leads[0].resultado_operacion,'Compra concretada');
    assert.equal(db.citas[0].estado_cita,'Completada');
    assert.equal(db.eventos_analitica.some(e=>e.tipo_evento==='asistencia_registrada'),false);
    assert.equal(db.inventario.at(-1)?.visible_catalogo,false);
  }
});
test('Una venta puede completar su cita pendiente sin falsear asistencia ni completar otras citas',()=>{
  const db=fixture(true);db.cotizaciones_leads=[];
  db.citas=[{id:'purchase',tipo:'Compra',inventario_id:'target',estado_cita:'Pendiente de confirmación'}, {id:'other',tipo:'Compra',inventario_id:'target',estado_cita:'Agendada'}];
  completeLocalSale(db,'target',{cita_id:'purchase',precio_final_venta:10000,comprador:'Prueba',forma_pago_venta:'Efectivo',fecha_venta:'2026-10-29T12:00:00-06:00'});
  assert.equal(db.citas[0].estado_cita,'Completada');assert.equal(db.citas[1].estado_cita,'Agendada');
  assert.equal(db.eventos_analitica.some(e=>e.tipo_evento==='asistencia_registrada'),false);
});

test('El cierre usa la visita activa más reciente y conserva el ajuste aunque no haya asistencia',()=>{
  const db=fixture();db.citas.push({...db.citas[0],id:'new',estado_cita:'Pendiente de confirmación',fecha_hora:'2026-10-25T10:00:00-06:00',ajuste_plaza:150}, {...db.citas[0],id:'cancelled',estado_cita:'Cancelada',fecha_hora:'2026-10-26T10:00:00-06:00',ajuste_plaza:5000});
  completeLocalOperation(db,'q',{precio_publicacion:8000,forma_pago:'Efectivo'});
  assert.equal(db.inventario[0].costo,4850);assert.equal(db.citas[2].estado_cita,'Cancelada');
});
test('Quitar la asistencia obligatoria no permite vender desde una cita cancelada ni ya cerrada',()=>{
  for(const state of ['Cancelada','No asistió','Completada']){
    const db=fixture(true);db.cotizaciones_leads=[];db.citas=[{id:'c',tipo:'Compra',inventario_id:'target',estado_cita:state}];const before=structuredClone(db);
    assert.throws(()=>completeLocalSale(db,'target',{cita_id:'c',precio_final_venta:10000,comprador:'Prueba',forma_pago_venta:'Efectivo',fecha_venta:'2026-10-29T12:00:00-06:00'}));assert.deepEqual(db,before);
  }
});

test('La compra directa captura el importe al confirmar sin exigir ni inventar revisión',()=>{
  const db=fixture();delete db.cotizaciones_leads[0].clasificacion_validada;db.cotizaciones_leads[0].clasificacion_declarada='B';db.cotizaciones_leads[0].monto_oferta_final=null;delete db.cotizaciones_leads[0].especificaciones_declaradas._revision_presencial;db.citas[0].estado_cita='Agendada';
  completeLocalOperation(db,'q',{monto_compra:6000,precio_publicacion:8000,forma_pago:'Efectivo'});
  assert.equal(db.inventario[0].costo,5900);assert.equal(db.cotizaciones_leads[0].monto_oferta_final,6000);assert.equal(db.inventario[0].clasificacion,'B');
  assert.equal(db.cotizaciones_leads[0].clasificacion_validada,undefined);assert.equal(db.inventario[0].especificaciones._revision_presencial,undefined);assert.deepEqual(db.inventario[0].accesorios_incluidos,[]);assert.equal(db.inventario[0].visible_catalogo,false);
});


test('Trade-In captura el importe sin revisión previa y conserva ambas partes sin validar datos físicos',()=>{
  const db=fixture(true),q=db.cotizaciones_leads[0];q.monto_oferta_final=null;delete q.clasificacion_validada;q.especificaciones_declaradas={capacidad:'128 GB'};db.citas[0].estado_cita='Agendada';
  completeLocalOperation(db,'q',{monto_compra:6000,precio_publicacion:8000,forma_pago:'Transferencia'});
  assert.equal(db.inventario[0].estado,'Vendido');assert.equal(db.inventario[1].costo,5900);assert.equal(q.clasificacion_validada,undefined);
  assert.equal(db.inventario[1].especificaciones._revision_presencial,undefined);assert.equal(db.cotizaciones_leads[0].monto_oferta_final,6000);
});
test('Sin revisión sigue siendo obligatorio un importe acordado positivo y finito, sin guardados parciales',()=>{
  for(const monto of [0,-1,Infinity,NaN]){
    const db=fixture();db.cotizaciones_leads[0].monto_oferta_final=null;const before=structuredClone(db);
    assert.throws(()=>completeLocalOperation(db,'q',{monto_compra:monto,precio_publicacion:8000,forma_pago:'Efectivo'}),/importe acordado/);assert.deepEqual(db,before);
  }
});
