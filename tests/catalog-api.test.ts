import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import type {AddressInfo} from 'node:net';
import C from '../src/lib/core.ts';

test('El catálogo público oculta precios de origen, el estimado promedia Efectivo y la importación exige administración',async()=>{
  const baseRow={marca:'Apple',familia:'iPhone',modelo_base:'iphone 15',capacidad:'128GB',clasificacion:'A',requiere_revision:false,categoria:'iPhone',precio_vale:7000,precio_venta_estimado:10000,fecha_extraccion:'2026-10-19 00:00:00'};
  const catalog=[{...baseRow,box_id:'black',modelo:'Apple iPhone 15 128GB Negro, Libre A',precio_referencia:5000},{...baseRow,box_id:'pink',modelo:'Apple iPhone 15 128GB Rosa, Libre A',precio_referencia:6000}];
  const writes:unknown[]=[];
  const upstream=http.createServer(async(req,res)=>{
    res.setHeader('Content-Type','application/json');let raw='';for await(const chunk of req)raw+=chunk;
    const send=(value:unknown)=>res.end(JSON.stringify(value));
    if(req.url==='/auth/v1/user'){if(req.headers.authorization==='Bearer test-admin')return send({id:'admin'});res.statusCode=401;return send({});}
    if(req.url?.startsWith('/rest/v1/configuracion_stack'))return send([{valor:C.defaults}]);
    if(req.url?.startsWith('/rest/v1/precios_referencia'))return send([]);
    if(req.url?.startsWith('/rest/v1/catalogo_precios'))return send([...catalog,{...catalog[0],box_id:'case',modelo:'Apple iPhone 15 Pro FineWoven Case with MagSafe - Black',familia:'Accesorios',requiere_revision:true}]);
    if(req.url==='/rest/v1/rpc/gestionar_solicitud_admin_stack'){writes.push(JSON.parse(raw));return send({cita:{estado_cita:'Agendada'},cotizacion:{resultado_operacion:'Aceptado'}});}
    if(req.url==='/rest/v1/rpc/importar_catalogo_stack'){writes.push(JSON.parse(raw));return send({count:1,nuevos:1,actualizados:0});}
    res.statusCode=404;return send({});
  });
  upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
  process.env.SUPABASE_URL=`http://127.0.0.1:${(upstream.address() as AddressInfo).port}`;
  process.env.SUPABASE_SECRET_KEY='fake-secret';process.env.SUPABASE_PUBLISHABLE_KEY='fake-public';process.env.BOOKING_SECRET='test-booking';process.env.STACK_ADMIN_USER_IDS='admin';
  const {default:handler}=await import('../src/server/api.ts');const server=http.createServer(handler);server.listen(0,'127.0.0.1');await once(server,'listening');
  const base=`http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const post=(path:string,data:unknown,admin=false)=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json',...(admin?{Authorization:'Bearer test-admin'}:{})},body:JSON.stringify(data)});
  try{
    const publicRows=await (await fetch(base+'/api/referencias?q=iPhone')).json();assert.equal(publicRows.items.length,2);assert.equal(publicRows.items[0].box_id,'black');for(const k of ['precio_referencia','precio_vale','precio_venta_estimado'])assert.equal(publicRows.items[0][k],undefined);
    assert.equal((await fetch(base+'/api/referencias?q=iPhone&admin=1')).status,401);
    assert.deepEqual((await (await fetch(base+'/api/referencias?q=Gran&familia=Juegos')).json()).items,[]);
    const rejected=await post('/api/estimacion',{equipo:{box_id:'case',familia:'iPhone',marca:'Apple',modelo:'iPhone 15',capacidad:'128 GB',clasificacion:''}});assert.equal(rejected.status,400);assert.match((await rejected.json()).error,/condición/);
    const estimate=await (await post('/api/estimacion',{equipo:{familia:'iPhone',marca:'Apple',modelo:'iPhone 15',capacidad:'256 GB',clasificacion:'A'}})).json();assert.equal(estimate.monto_oferta_preliminar,5501);assert.equal(estimate.por_similares,true);assert.equal(estimate.referencias_usadas,2);
    assert.equal((await post('/api/admin/importar-catalogo',{rows:[catalog[0]]})).status,401);assert.equal(writes.length,0);
    assert.equal((await post('/api/admin/importar-catalogo',{rows:[{...catalog[0],precio_referencia:0}]},true)).status,400);assert.equal(writes.length,0);
    assert.equal((await post('/api/admin/importar-catalogo',{rows:[catalog[0]]},true)).status,200);assert.equal(writes.length,1);
    const request={cotizacion_id:'12345678-1234-1234-1234-123456789012',id:'abcdefab-1234-1234-1234-123456789012',estado_cita:'Agendada',fecha_hora:'2030-10-15T10:00:00-06:00',cliente_nombre:'QA',cliente_whatsapp:'5500000000',lugar:'Tienda STACK',motivo_estado:''};
    assert.equal((await post('/api/admin/gestionar-solicitud',request)).status,401);
    const managed=await post('/api/admin/gestionar-solicitud',request,true);assert.equal(managed.status,200);assert.equal((await managed.json()).cita.estado_cita,'Agendada');assert.equal((writes[1] as any).p_datos.motivo_estado,'');
  }finally{for(const s of [server,upstream]){s.closeAllConnections();await new Promise<void>(resolve=>s.close(()=>resolve()));}}
});
