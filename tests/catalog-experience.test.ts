import test from 'node:test';
import assert from 'node:assert/strict';
import { catalogCapacity,selectCatalogProducts,similarAvailableProducts,restoreCatalogFilters,productFacts,storefrontFaq } from '../src/lib/catalog-experience.ts';
import C from '../src/lib/core.ts';
import type { DisplayProduct } from '../src/types/runtime.ts';
const product=(id:string,price:number,capacity:string,condition:string):DisplayProduct=>({id,name:`Teléfono ${id}`,brand:'Apple',tag:'',category:'iPhone',spec:capacity,price:`$${price}`,image:'',record:{id,precio_publicacion:price,clasificacion:condition,estado:'Stock',sku:`STK${id}`,especificaciones:{capacidad:capacity}}});
test('Filtros combinan presupuesto, capacidad, condición, marca, disponibilidad y búsqueda sin acentos',()=>{
  const rows=[product('1',5000,'128 GB','A'),product('2',8000,'256 GB','B'),product('3',9000,'256 GB','A')];
  assert.deepEqual(selectCatalogProducts(rows,{query:'telefono',minimum:6000,maximum:8500,capacity:'256 GB',condition:'B',brand:'Apple',availability:'Stock'}).map(p=>p.id),['2']);
  assert.equal(selectCatalogProducts(rows,{maximum:1000}).length,0);
  assert.deepEqual(selectCatalogProducts(rows,{query:'STK3'}).map(p=>p.id),['3']);
});
test('Orden de precio no altera el inventario y capacidades de memoria no se confunden con almacenamiento',()=>{
  const rows=[product('1',9000,'128 GB','A'),product('2',5000,'256 GB','B')];
  assert.deepEqual(selectCatalogProducts(rows,{sort:'price-asc'}).map(p=>p.id),['2','1']);assert.deepEqual(rows.map(p=>p.id),['1','2']);
  assert.equal(catalogCapacity({...rows[0],record:{especificaciones:{resumen:'M1 · 8 GB · 256 GB SSD'}}}),'256 GB');
  assert.equal(catalogCapacity({...rows[0],record:{},spec:'Sin datos'}),null);
});
test('Alternativas solo incluyen equipos disponibles y priorizan misma familia',()=>{
  const current={id:'a',familia:'iPhone',marca:'Apple',precio_publicacion:8000};
  const rows=[current,{id:'b',estado:'Apartado'},{id:'c',estado:'Stock',visible_catalogo:false},{id:'d',estado:'Stock',eliminado_en:'hoy'},{id:'e',estado:'Stock',familia:'MacBook',precio_publicacion:8000},{id:'f',estado:'Stock',familia:'iPhone',marca:'Apple',precio_publicacion:9000}];
  assert.deepEqual(similarAvailableProducts(rows,current).map(p=>p.id),['f','e']);
});
test('Recuperar filtros conserva valores válidos y descarta precios y opciones inválidas',()=>{
  const state=restoreCatalogFilters({query:'Mac',maximum:10000,minimum:-5,condition:'inventado',sort:'price-asc'});
  assert.equal(state.maximum,10000);assert.equal(state.minimum,null);assert.equal(state.condition,'');assert.equal(state.query,'Mac');assert.equal(state.sort,'price-asc');
});
test('La ficha diferencia datos faltantes de cero y no inventa garantía ni accesorios',()=>{
  const facts=productFacts({familia:'iPhone',clasificacion:'A',bateria_porcentaje:0,bateria_ciclos:0},C.defaults);
  assert.ok(facts.some(([name,value])=>name==='Batería'&&value==='0% de salud'));
  assert.ok(facts.some(([name,value])=>name==='Ciclos de batería'&&value===0));
  assert.ok(facts.some(([name,value])=>name==='Accesorios incluidos'&&String(value).includes('Confirma')));
  assert.doesNotMatch(JSON.stringify(facts),/90 días|Cable|cargador/);
  assert.match(JSON.stringify(productFacts({familia:'iPhone'},C.defaults)),/Dato no informado/);
  assert.doesNotMatch(JSON.stringify(storefrontFaq(C.defaults)),/90 días|envío gratis/);
});
