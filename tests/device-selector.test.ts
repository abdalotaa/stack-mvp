import test from 'node:test';
import assert from 'node:assert/strict';
import { capacityOptions, configurationOptions, displayModelName, groupModels, pickVariant, ramOptions } from '../src/lib/device-selector.ts';
import { customerModelName } from '../src/lib/price-catalog.ts';

const mac=(ram:string,ssd:string,color='Plata',cores='8-CPU 8-GPU')=>({familia:'MacBook',marca:'Apple',box_id:`${ram}${ssd}${color}${cores}`,modelo:`MacBook Air 14,2/M2 (${cores})/${ram} Ram/${ssd} SSD/13"/${color}`,capacidad:ssd});

test('Los nombres se ven limpios: sin códigos de modelo, colores, operador ni grado',()=>{
  assert.equal(displayModelName({familia:'iPad',marca:'Apple',modelo:'Apple iPad Air 5 A2588 Wi-Fi 64GB Azul, A',capacidad:'64GB'}),'iPad Air 5');
  assert.equal(displayModelName({familia:'Android',marca:'Samsung',modelo:'Samsung Galaxy S24 SM-S921B 128GB Negro, Telcel A',capacidad:'128GB'}),'Galaxy S24');
  assert.equal(displayModelName({familia:'iPhone',marca:'Apple',modelo:'iPhone 15 Pro',capacidad:'256GB'}),'iPhone 15 Pro');
  assert.equal(displayModelName(mac('8GB','256GB')),'MacBook Air M2 13″');
});

test('Cada modelo aparece una sola vez y conserva todas sus variantes',()=>{
  const rows=[
    {familia:'iPhone',marca:'Apple',box_id:'1',modelo:'iPhone 15',capacidad:'128GB'},
    {familia:'iPhone',marca:'Apple',box_id:'2',modelo:'iPhone 15',capacidad:'256GB'},
    {familia:'iPhone',marca:'Apple',box_id:'3',modelo:'iPhone 15 Pro',capacidad:'256GB'},
  ];
  const groups=groupModels(rows);
  assert.deepEqual(groups.map(g=>g.name),['iPhone 15','iPhone 15 Pro']);
  assert.deepEqual(capacityOptions(groups[0]),['128 GB','256 GB']);
});

test('iPad con Wi‑Fi y con Cellular se distinguen porque cambian el precio',()=>{
  const groups=groupModels([
    {familia:'iPad',marca:'Apple',box_id:'a',modelo:'Apple iPad Air 5 Wi-Fi 64GB Gris, A',capacidad:'64GB'},
    {familia:'iPad',marca:'Apple',box_id:'b',modelo:'Apple iPad Air 5 Wi-Fi + Cellular 64GB Gris, A',capacidad:'64GB'},
  ]);
  assert.equal(groups.length,2);
  assert.deepEqual(groups.map(g=>g.tag),['Wi‑Fi','Wi‑Fi + Cellular']);
});

test('El almacenamiento solo ofrece lo que existe para ese modelo, ordenado de menor a mayor',()=>{
  const [group]=groupModels([mac('16GB','1TB'),mac('8GB','512GB'),mac('8GB','256GB'),mac('8GB','256GB','Gris espacial')]);
  assert.deepEqual(capacityOptions(group),['256 GB','512 GB','1 TB']);
  assert.deepEqual(ramOptions(group,'1 TB'),['16 GB']);
  assert.deepEqual(ramOptions(group),['8 GB','16 GB']);
});

test('La variante elegida conserva el nombre de origen para el cálculo de la oferta',()=>{
  const rows=[mac('8GB','256GB'),mac('16GB','512GB'),mac('16GB','512GB','Plata','10-CPU 10-GPU')];
  const [group]=groupModels(rows);
  assert.deepEqual(configurationOptions(group,'512 GB','16 GB'),['8-CPU 8-GPU','10-CPU 10-GPU']);
  const picked=pickVariant(group,'512 GB','16 GB','10-CPU 10-GPU');
  assert.equal(customerModelName(picked!),customerModelName(rows[2]));
});

test('Entre variantes iguales se prefiere el equipo libre',()=>{
  const [group]=groupModels([
    {familia:'Android',marca:'Samsung',box_id:'t',modelo:'Samsung Galaxy S24 128GB Negro, Telcel A',capacidad:'128GB'},
    {familia:'Android',marca:'Samsung',box_id:'l',modelo:'Samsung Galaxy S24 128GB Negro, Libre A',capacidad:'128GB'},
  ]);
  assert.equal(pickVariant(group,'128 GB')?.box_id,'l');
});
