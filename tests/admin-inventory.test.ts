import test from 'node:test';
import assert from 'node:assert/strict';
import {selectAdminInventory} from '../src/lib/admin-inventory.ts';
const now=Date.parse('2026-10-29T19:00:00-06:00');
const rows=[
 {id:'green',sku:'G',modelo:'iPhone verde',estado:'Stock',fecha_compra:'2026-10-25',precio_publicacion:10000},
 {id:'red',sku:'R',modelo:'Mac rojo',estado:'Apartado',fecha_compra:'2026-10-01',precio_publicacion:20000},
 {id:'yellow',sku:'Y',modelo:'iPad amarillo',estado:'Stock',fecha_compra:'2026-10-15',precio_publicacion:5000},
 {id:'older',sku:'O',modelo:'Mac viejo',estado:'Stock',fecha_compra:'2026-09-01',precio_publicacion:15000},
 {id:'unknown',sku:'U',estado:'Stock',precio_publicacion:null},
 {id:'sold',estado:'Vendido'}, {id:'deleted',estado:'Stock',eliminado_en:'2026-10-28'}];
const ids=(r:Record<string,unknown>[])=>r.map(i=>i.id);
test('Inventario prioriza rojos por antigüedad, después amarillos y verdes; fechas desconocidas al final',()=>{
 assert.deepEqual(ids(selectAdminInventory(rows,'','priority','',now)),['older','red','yellow','green','unknown']);
 assert.deepEqual(ids(rows).slice(0,2),['green','red']);
});
test('Órdenes por color y precio se combinan con estado y búsqueda',()=>{
 assert.deepEqual(ids(selectAdminInventory(rows,'','green','',now)),['green','yellow','red','older','unknown']);
 assert.deepEqual(ids(selectAdminInventory(rows,'','yellow','',now)),['yellow','older','red','green','unknown']);
 assert.deepEqual(ids(selectAdminInventory(rows,'','price-desc','',now)),['red','older','green','yellow','unknown']);
 assert.deepEqual(ids(selectAdminInventory(rows,'','price-asc','',now)),['yellow','green','older','red','unknown']);
 assert.deepEqual(ids(selectAdminInventory(rows,'Apartado','priority','MAC',now)),['red']);
 assert.equal(selectAdminInventory(rows,'Stock','priority','inexistente',now).length,0);
});
