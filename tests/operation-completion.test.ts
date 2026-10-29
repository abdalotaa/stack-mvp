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
  const db=fixture(true),amounts=operationAmounts(db.cotizaciones_leads[0],db.citas[0],db.inventario[0],db.config);
  assert.equal(amounts.credit,5243);assert.equal(amounts.difference,4757);
  completeLocalOperation(db,'q',{precio_publicacion:8000,forma_pago:'Efectivo'});
  assert.equal(db.inventario[0].estado,'Vendido');assert.equal(db.inventario[0].precio_final_venta,10000);assert.equal(db.inventario[1].costo,5243);assert.equal(db.inventario[1].sku,'STK000002');
});
test('Incomplete review or attendance leaves the operation and inventory unchanged',()=>{
  for(const change of [(db:LocalDatabase)=>{db.citas[0].estado_cita='Agendada';},(db:LocalDatabase)=>{delete db.cotizaciones_leads[0].especificaciones_declaradas._revision_presencial.bateria;}]){
    const db=fixture();change(db);const before=structuredClone(db);assert.throws(()=>completeLocalOperation(db,'q',{precio_publicacion:8000,forma_pago:'Transferencia'}));assert.deepEqual(db,before);
  }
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
