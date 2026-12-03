import test from 'node:test';
import assert from 'node:assert/strict';
import { searchModels, pickVariantForGrade, groupModels } from '../src/lib/device-selector.ts';

const rows=[
  {familia:'MacBook',marca:'Apple',box_id:'m1',modelo:'MacBook Air 10,1/M1 (8-CPU 7-GPU)/8GB Ram/256GB SSD/13"/Oro',capacidad:'256GB',clasificacion:'A'},
  {familia:'MacBook',marca:'Apple',box_id:'m2',modelo:'MacBook Air 14,2/M2 (8-CPU 8-GPU)/8GB Ram/256GB SSD/13"/Plata',capacidad:'256GB',clasificacion:'B'},
  {familia:'iPhone',marca:'Apple',box_id:'i15p',modelo:'iPhone 15 Pro',capacidad:'256GB',clasificacion:'A'},
];
test('Con Mac elegido, una letra (o nada) ya lista sus modelos',()=>{
  assert.deepEqual(searchModels(rows,'m','MacBook').groups.map(g=>g.name),['MacBook Air M2 13″','MacBook Air M1 13″']);
  assert.equal(searchModels(rows,'','MacBook').groups.length,2);
  assert.equal(searchModels(rows,'m2','MacBook').groups.length,1);
});
test('Sin tipo de equipo se piden 2 letras y las palabras van en cualquier orden',()=>{
  assert.equal(searchModels(rows,'i','').groups.length,0);
  assert.deepEqual(searchModels(rows,'pro 15','').groups.map(g=>g.name),['iPhone 15 Pro']);
});
test('La referencia elegida respeta la condición cuando existe en el catálogo',()=>{
  const [g]=groupModels([{familia:'iPhone',marca:'Apple',box_id:'a',modelo:'iPhone 15',capacidad:'128GB',clasificacion:'A'},{familia:'iPhone',marca:'Apple',box_id:'b',modelo:'iPhone 15',capacidad:'128GB',clasificacion:'B'}]);
  assert.equal(pickVariantForGrade(g,'128 GB','','','B')?.box_id,'b');
});
test('La ruta del servidor filtra con la misma búsqueda (sin tipo de equipo también)',()=>{
  const rows=[{familia:'iPhone',marca:'Apple',box_id:'x',modelo:'iPhone 15',capacidad:'128GB'}];
  assert.equal(searchModels(rows,'iphone','').groups.length,1);
});
