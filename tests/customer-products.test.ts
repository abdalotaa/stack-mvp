import test from 'node:test';
import assert from 'node:assert/strict';
import C from '../src/lib/core.ts';
import { availableProductChoices,productPhotos,productPreview,productReview } from '../src/lib/customer-products.ts';
import { customerOpinions,renderCustomerOpinions } from '../src/lib/customer-opinions.ts';
const phone={id:'phone',modelo:'iPhone 15',marca:'Apple',familia:'iPhone',estado:'Stock',clasificacion:'B',precio_publicacion:13000,especificaciones:{capacidad:'256 GB',color:'Rosa'},imagenes:['/assets/phone.jpg','https://example.com/back.jpg']};
test('el selector busca todas las palabras entre modelo, marca y especificaciones y respeta disponibilidad y categoría',()=>{
  const rows=[phone,{...phone,id:'sold',estado:'Vendido'},{...phone,id:'mac',familia:'Mac',modelo:'MacBook Air',especificaciones:{capacidad:'512 GB'}}];
  assert.deepEqual(availableProductChoices(rows,'APPLE 256 iphone').map(i=>i.id),['phone']);
  assert.deepEqual(availableProductChoices(rows,'','Mac').map(i=>i.id),['mac']);
  assert.equal(availableProductChoices(rows,'inexistente').length,0);
  assert.equal(availableProductChoices(rows,'','Android').length,0);
});
test('la ficha mantiene precio, capacidad, condición y acceso a todas las fotos y especificaciones',()=>{
  const card=productPreview(phone,C.defaults),review=productReview(phone,C.defaults);
  for(const value of ['iPhone 15','256 GB','Rosa','B · Buena','Revisar mi equipo','/assets/phone.jpg'])assert.ok(card.includes(value));
  assert.match(review,/https:\/\/example.com\/back.jpg/);assert.match(review,/data-product-photo="1"/);assert.match(review,/Accesorios incluidos/);
});
test('fotos vacías o protocolos ajenos usan la imagen de respaldo y los textos se escapan',()=>{
  assert.deepEqual(productPhotos({...phone,imagenes:['data:image/png;base64,AAAA']}),['data:image/png;base64,AAAA']);
  assert.deepEqual(productPhotos({...phone,imagenes:['javascript:alert(1)','//example.com/tracker']}),['/assets/sin-fotografia.svg']);
  const html=productPreview({...phone,modelo:'<script>alert(1)</script>'},C.defaults);
  assert.ok(!html.includes('<script>'));assert.ok(html.includes('&lt;script&gt;'));
});
test('Inicio separa opiniones de la analítica, ordena por fecha y no muestra identificadores ni contactos',()=>{
  const events=[{tipo_evento:'producto_visto',fecha_evento:'2026-10-29T10:00:00Z'},
    {tipo_evento:'respuesta_rechazo_guardada',fecha_evento:'2026-10-28T10:00:00Z',datos_evento:{motivo_categoria:'Lugar de entrega'}},
    {tipo_evento:'respuesta_rechazo_guardada',fecha_evento:'2026-10-29T10:00:00Z',datos_evento:{motivo_categoria:'Monto de oferta',monto_esperado:20000,tiene_oferta_externa:true,fuente_oferta_externa:'Otra tienda',nombre:'PRIVATE_NAME',sesion_id:'PRIVATE_SESSION',whatsapp:'PRIVATE_PHONE'}}];
  assert.equal(customerOpinions(events).length,2);
  const html=renderCustomerOpinions(events);
  assert.ok(html.indexOf('Monto de oferta')<html.indexOf('Lugar de entrega'));
  for(const value of ['Opiniones de clientes','$20,000','Otra tienda'])assert.ok(html.includes(value));
  for(const value of ['PRIVATE_NAME','PRIVATE_SESSION','PRIVATE_PHONE','producto_visto','textarea'])assert.ok(!html.includes(value));
  assert.match(renderCustomerOpinions([]),/Todavía no hay opiniones/);
});
