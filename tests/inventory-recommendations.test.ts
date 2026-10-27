import test from 'node:test';
import assert from 'node:assert/strict';
import {inventoryAge,inventoryAgeLevel,recommendedProducts,validateRecommendations} from '../src/lib/inventory-recommendations.ts';
const now=Date.parse('2026-10-26T23:00:00Z');
const item=(id:string,date:string,family='iPhone')=>({id,fecha_compra:date,familia:family,estado:'Stock',marca:'Apple',precio_publicacion:9000});
const selected=item('selected','2026-10-26');
test('Semáforo usa fecha de entrada y los límites 10, 11, 17 y 18 en hora de México',()=>{
  for(const [date,days,level] of [['2026-10-26',0,'fresh'],['2026-10-16',10,'fresh'],['2026-10-15',11,'late'],['2026-10-09',17,'late'],['2026-10-08',18,'stale']] as const){assert.equal(inventoryAge(item('a',date),now),days);assert.equal(inventoryAgeLevel(days),level);}
  assert.equal(inventoryAge(item('a',''),now),null);assert.equal(inventoryAge(item('a','2026-10-27'),now),null);assert.equal(inventoryAge(item('a','2026-02-30'),now),null);
});
test('Selección manual respeta orden y espacios vacíos sin completar con otros productos',()=>{
  const rows=[selected,item('a','2026-10-01'),item('b','2026-10-02'),{...item('hidden','2026-10-01'),visible_catalogo:false}];
  assert.deepEqual(recommendedProducts(rows,selected,{mode:'manual',productIds:['b'],otherCategories:false},now).map(i=>i.id),['b']);
  assert.deepEqual(recommendedProducts(rows,selected,{mode:'manual',productIds:['hidden'],otherCategories:false},now),[]);
});
test('Promoción prioriza rojos y después amarillos; otras categorías requieren activación',()=>{
  const rows=[selected,item('yellow','2026-10-15'),item('red','2026-10-08'),item('other','2026-10-01','MacBook'),item('green','2026-10-16'),{...item('sold','2026-09-01'),estado:'Vendido'}];
  assert.deepEqual(recommendedProducts(rows,selected,{mode:'promotion',productIds:[],otherCategories:false},now).map(i=>i.id),['red','yellow']);
  assert.deepEqual(recommendedProducts(rows,selected,{mode:'promotion',productIds:[],otherCategories:true},now).map(i=>i.id),['other','red','yellow']);
  assert.deepEqual(recommendedProducts(rows,selected,{mode:'hidden',productIds:[],otherCategories:false},now),[]);
});
test('Sin configuración muestra relacionados y rechaza configuraciones ambiguas',()=>{
  assert.equal(recommendedProducts([selected,item('related','2026-10-26')],selected)[0].id,'related');
  assert.throws(()=>validateRecommendations({mode:'manual',productIds:['a','a'],otherCategories:false}));
});
