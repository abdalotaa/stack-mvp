import test from 'node:test';
import assert from 'node:assert/strict';
import C from '../src/lib/core.ts';
import {availableAppointmentSlots} from '../src/lib/admin-scheduling.ts';
import {deleteLocalInventory,inventoryDeletionSummary} from '../src/lib/inventory-deletion.ts';
import {isInventoryPublished,setLocalInventoryVisibility} from '../src/lib/inventory-visibility.ts';
import type {LocalDatabase} from '../src/types/runtime.ts';
function fixture():LocalDatabase{return {config:structuredClone(C.defaults),inventario:[{id:'i',sku:'STK001',modelo:'iPhone 17',estado:'Vendido',precio_final_venta:9000},{id:'other',estado:'Stock'}],cotizaciones_leads:[{id:'q',inventario_id:'i'},{id:'other-q',inventario_id:'other'}],citas:[{id:'c',cotizacion_id:'q',fecha_hora:'2030-01-08T10:00:00-06:00',duracion_minutos:30,estado_cita:'Agendada'},{id:'direct',inventario_id:'i'},{id:'other-c',inventario_id:'other'}],precios_referencia:[],eventos_analitica:[]};}
test('Solo el producto conserva los vínculos, SKU y venta, y deja de poder publicarse',()=>{
 const db=fixture(),before=structuredClone(db);deleteLocalInventory(db,'i',false,{cotizaciones:1,citas:2});
 assert.deepEqual(db.citas,before.citas);assert.deepEqual(db.cotizaciones_leads,before.cotizaciones_leads);
 assert.equal(db.inventario[0].precio_final_venta,9000);assert.equal(db.inventario[0].sku,'STK001');assert.equal(isInventoryPublished(db.inventario[0]),false);
 assert.throws(()=>setLocalInventoryVisibility(db,'i',true),/no encontrado/);
});
test('Eliminar vinculados borra solo citas y cotizaciones del producto, libera horarios y conserva ventas',()=>{
 const db=fixture();assert.equal(inventoryDeletionSummary(db,'i').citas,2);
 assert.equal(availableAppointmentSlots(db.config,db.citas,'2030-01-08',undefined,30,0).includes('10:00'),false);
 deleteLocalInventory(db,'i',true,{cotizaciones:1,citas:2});
 assert.deepEqual(db.citas.map(c=>c.id),['other-c']);assert.deepEqual(db.cotizaciones_leads.map(q=>q.id),['other-q']);
 assert.equal(db.inventario[0].estado,'Vendido');assert.equal(db.inventario[0].precio_final_venta,9000);
 assert.equal(availableAppointmentSlots(db.config,db.citas,'2030-01-08',undefined,30,0).includes('10:00'),true);
});
test('Una confirmación desactualizada o repetida no elimina ningún registro',()=>{
 const db=fixture(),before=structuredClone(db);
 assert.throws(()=>deleteLocalInventory(db,'i',true,{cotizaciones:1,citas:1}),/cambiaron/);assert.deepEqual(db,before);
 deleteLocalInventory(db,'i',false,{cotizaciones:1,citas:2});const after=structuredClone(db);
 assert.throws(()=>deleteLocalInventory(db,'i',true,{cotizaciones:1,citas:2}),/ya eliminado/);assert.deepEqual(db,after);
});
