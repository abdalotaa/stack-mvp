import test from 'node:test';
import assert from 'node:assert/strict';
import C from '../src/lib/core.ts';
import {prepareMasterCSV,publicReference,validateCatalogRows,filterPriceCatalog,customerEquipmentReference,sourceEquipmentReference} from '../src/lib/price-catalog.ts';
import {validateCustomerEquipment} from '../src/lib/customer-request.ts';
const headers=['Categoria','Marca','Modelo','BoxID','Efectivo','Vale','Venta','FechaExtraccion'];
const source={Categoria:'MacBook',Marca:'Apple',Modelo:'MacBook Air/M2/16GB Ram/256GB SSD/Plata/A',BoxID:'MAC-16',Efectivo:'5000',Vale:'6000',Venta:'9000',FechaExtraccion:'2026-10-19 00:06:35'};
test('Customer quoting excludes games and accessories even when the source labels them as phones',()=>{
  for(const modelo of ['Apple iPhone 15 Pro FineWoven Case with MagSafe - Black','Cartera de FineWoven con MagSafe para el iPhone - Negro','Protector de pantalla iPhone 15']){
    assert.equal(customerEquipmentReference({familia:'iPhone',categoria:'iPhone',modelo,box_id:'bad-source'}),false);
  }
  assert.equal(customerEquipmentReference({familia:'Juegos',modelo:'Gran Turismo 7'}),false);
  assert.equal(customerEquipmentReference({familia:'iPhone',modelo:'Apple iPhone 15 128GB Rosa, Libre A'}),true);
});
test('Selecting a source never bypasses condition validation or enables games and accessories',()=>{
  const eq={box_id:'source',familia:'iPhone',marca:'Apple',modelo:'iPhone 15',capacidad:'128 GB',clasificacion:''};
  assert.throws(()=>validateCustomerEquipment(eq,C.defaults),/condición/);
  for(const familia of ['Juegos','Accesorios'])assert.throws(()=>validateCustomerEquipment({...eq,familia,clasificacion:'A'},C.defaults),/equipos completos/);
});
test('Master preserves identity and distinguishes RAM from storage; zero prices are excluded',()=>{
  const p=prepareMasterCSV({headers,rows:[source,{...source,BoxID:'zero',Efectivo:'0'},{...source,BoxID:'MAC-8',Modelo:source.Modelo.replace('16GB','8GB')}]});
  assert.equal(p.rows.length,2);assert.equal(p.excluded.length,1);assert.equal(p.rows[0].capacidad,'256GB');
  assert.notEqual(p.rows[0].box_id,p.rows[1].box_id);assert.equal(p.rows[0].precio_vale,6000);
  assert.equal(validateCatalogRows(p.rows).length,2);
});
test('Games with ambiguous platform and unclassified accessories require advisor valuation',()=>{
  const p=prepareMasterCSV({headers,rows:[{...source,Categoria:'PlayStation',Modelo:'Gran Turismo 7 (Sin DLC)',BoxID:'123'},{...source,Categoria:'iPhone',Modelo:'Apple 20W USB-C Power Adapter (A2305)',BoxID:'SACCAPPA2305A'}]});
  assert.equal(p.rows[0].familia,'Juegos');assert.equal(p.rows[1].familia,'Accesorios');
  for(const r of p.rows){assert.equal(r.requiere_revision,true);assert.equal(C.oferta({...r,familia:r.familia} as any,[r as any],C.defaults,true).monto,undefined);}
});
test('A source variant must be selected explicitly and cannot borrow another variant price',()=>{
  const r=prepareMasterCSV({headers,rows:[source]}).rows[0];
  const eq={...r} as any;
  assert.equal(C.oferta(eq,[r as any],C.defaults,true).monto,5001);
  assert.equal(C.oferta({...eq,box_id:undefined},[r as any],C.defaults,true).monto,undefined);
  assert.equal(C.oferta({...eq,modelo:'MacBook Air M2'},[r as any],C.defaults,true).monto,undefined);
  assert.equal(C.oferta({...eq,box_id:'unknown'},[r as any],C.defaults,true).monto,undefined);
  assert.equal('precio_referencia' in publicReference(r),false);assert.equal('precio_vale' in publicReference(r),false);
});
test('Search paginates without dropping source identities',()=>{
  const rows=Array.from({length:65},(_,i)=>({...source,box_id:String(i),modelo:'iPhone 15',familia:'iPhone'}));
  assert.equal(filterPriceCatalog(rows,'iphone','iPhone',0).items.length,30);assert.equal(filterPriceCatalog(rows,'iphone','iPhone',2).items.length,5);
  assert.equal(filterPriceCatalog(rows,'iphone','iPhone',2).hasMore,false);
});
test('Averages cash ignoring color, preferring storage and keeping grade and Pro models separate',()=>{
  const make=(box:string,model:string,cash:string)=>({...source,Categoria:'iPhone',Modelo:model,BoxID:box,Efectivo:cash});
  const rows=prepareMasterCSV({headers,rows:[make('black','Apple iPhone 15 128GB Negro, Libre A','5000'),make('pink','Apple iPhone 15 128GB Rosa, Libre A','6000'),make('large','Apple iPhone 15 512GB Rosa, Libre A','9000'),make('pro','Apple iPhone 15 Pro 128GB Negro, Libre A','15000'),make('gradeC','Apple iPhone 15 128GB Negro, Libre C','2000'),make('zero','Apple iPhone 15 128GB Rosa, Libre A','0')]}).rows;
  const eq={familia:'iPhone',marca:'Apple',modelo:'iPhone 15',clasificacion:'A',capacidad:'128 GB'};
  const same=C.oferta(eq,rows as any,C.defaults,true);assert.equal(same.monto,5501);assert.equal(same.referencias_usadas,2);assert.equal(same.por_similares,false);
  const fallback=C.oferta({...eq,capacidad:'256 GB'},rows as any,C.defaults,true);assert.equal(fallback.monto,Math.round((20000/3+1)*100)/100);assert.equal(fallback.referencias_usadas,3);assert.equal(fallback.por_similares,true);
  const only=C.oferta({...eq,capacidad:'256 GB'},[rows[0]] as any,C.defaults,true);assert.equal(only.monto,5001);assert.equal(only.por_similares,true);
  assert.equal(C.oferta({...eq,modelo:'iPhone 16'},rows as any,C.defaults,true).monto,undefined);
});
test('Mac comparisons preserve screen size as well as RAM and chip configuration',()=>{
  const model='MacBook Air 14,2/M2 (8-CPU 8-GPU)/16GB Ram/256GB SSD/13"/Plata/A';
  const rows=prepareMasterCSV({headers,rows:[{...source,Modelo:model,BoxID:'mac13',Efectivo:'5000'},{...source,Modelo:model.replace('/13"/','/15"/'),BoxID:'mac15',Efectivo:'9000'}]}).rows;
  const result=C.oferta({...rows[0]} as any,rows as any,C.defaults,true);assert.equal(result.monto,5001);assert.equal(result.referencias_usadas,1);
});

test('Source search excludes games and accessories that the CSV mislabeled as devices',()=>{
 for(const modelo of ['Marvel Vs Capcom Infinite','Winnie the Pooh Adventure','Medal Of Honor Vanguard'])assert.equal(sourceEquipmentReference({familia:'Android',categoria:'Android',modelo,capacidad:''}),false);
 for(const modelo of ['Microsoft Surface Pro 3 Type Cover - Morada, B','Microsoft Surface Mobile Bluetooth Mouse - Rojo, A'])assert.equal(sourceEquipmentReference({familia:'Tablets',modelo,capacidad:''}),false);
 for(const modelo of ['Nintendo Wii/Wii U Remote Rapid Charging Set','Wii U GamePad Blanco, A','Wii U Fit Meter','Wii U Gamepad Cradle & Stand'])assert.equal(sourceEquipmentReference({familia:'Consolas',modelo}),false);
 assert.equal(sourceEquipmentReference({familia:'Consolas',modelo:'Playstation 2, Sin Caja'}),true);
 assert.equal(sourceEquipmentReference({familia:'iPhone',modelo:'Apple iPhone 15 128GB Rosa, Libre A',capacidad:'128GB'}),true);
});
