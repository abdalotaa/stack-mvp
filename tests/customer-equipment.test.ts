import test from 'node:test';
import assert from 'node:assert/strict';
import {customerEquipmentView,distinctCustomerEquipment} from '../src/lib/customer-equipment.ts';
test('El cliente ve modelo, capacidad y RAM en Mac sin códigos, núcleos ni color; la referencia queda intacta',()=>{
 const row={familia:'MacBook',modelo:'MacBook Air 10,1/M1 (8-CPU 7-GPU)/8GB Ram/256GB SSD/13"/Oro',capacidad:'256GB'};
 const before=structuredClone(row),view=customerEquipmentView(row);
 assert.equal(view.model,'MacBook Air M1');assert.equal(view.label,'MacBook Air M1 · 256 GB · 8 GB RAM');assert.deepEqual(row,before);
 assert.equal(distinctCustomerEquipment([row,{...row,modelo:row.modelo.replace('Oro','Plata')}]).length,1);
 assert.equal(distinctCustomerEquipment([row,{...row,modelo:row.modelo.replace('8GB Ram','16GB Ram')}]).length,2);
 assert.equal(distinctCustomerEquipment([row,{...row,modelo:row.modelo.replace('/13"/','/15"/')}]).length,2);
});
test('iPhone muestra capacidad sin repetir colores y conserva distintos modelos y almacenamientos',()=>{
 const row={familia:'iPhone',modelo:'Apple iPhone 15 128GB Rosa, Libre A',capacidad:'128GB'};
 assert.equal(customerEquipmentView(row).label,'iPhone 15 · 128 GB');
 assert.equal(distinctCustomerEquipment([row,{...row,modelo:row.modelo.replace('Rosa','Negro')}]).length,1);
 assert.equal(distinctCustomerEquipment([row,{...row,modelo:'Apple iPhone 15 Pro 128GB Negro, Libre A'}]).length,2);
 assert.equal(distinctCustomerEquipment([row,{...row,capacidad:'256GB'}]).length,2);
});
