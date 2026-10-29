import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import C from '../src/lib/core.ts';
import { signRequestAccess } from '../src/server/request-access.ts';
const listen=(server:http.Server)=>new Promise<string>(resolve=>server.listen(0,'127.0.0.1',()=>resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)));
test('Cliente: estimación sin guardar, envío completo y seguimiento privado sin contacto ni notas internas',async()=>{
  const writes:unknown[]=[],reads:string[]=[];let legacyTrade=false;
  const cita='12345678-1234-1234-1234-123456789088',quote='12345678-1234-1234-1234-123456789012';
  const upstream=http.createServer(async(req,res)=>{
    let text='';for await(const chunk of req)text+=chunk;const value=text?JSON.parse(text):null;
    res.setHeader('Content-Type','application/json');const send=(v:unknown)=>res.end(JSON.stringify(v));
    if(req.url?.startsWith('/rest/v1/configuracion_stack'))return send([{valor:{...C.defaults,legal_aprobado:true,privacidad:'Aviso de prueba',version_privacidad:'prueba'}}]);
    if(req.url?.startsWith('/rest/v1/precios_referencia'))return send([]);
    if(req.url?.startsWith('/rest/v1/catalogo_precios'))return send([]);
    if(req.url==='/rest/v1/rpc/enviar_solicitud_cliente_stack'){writes.push(value);return send({id:cita,cotizacion_id:quote,fecha_hora:value.p_datos.fecha_hora,lugar:value.p_datos.lugar,estado_cita:'Pendiente de confirmación',duracion_minutos:30,motivo_cierre:'Solo uso interno',cliente_whatsapp:'5500000000',solicitud_publica_hash:'privado'});}
    if(req.url?.startsWith('/rest/v1/citas?')){reads.push(req.url);return send([{id:cita,cotizacion_id:quote,preferencia_recepcion_valor:legacyTrade?'Trade-In':null,fecha_hora:'2030-10-15T10:00:00-06:00',lugar:'Tienda STACK',estado_cita:'Pendiente de confirmación',duracion_minutos:30,cliente_nombre:'Privado',cliente_whatsapp:'5500000000',motivo_cierre:'Solo uso interno'}]);}
    if(req.url?.startsWith('/rest/v1/cotizaciones_leads?'))return send([{equipo_modelo:'iPhone 15',inventario_id:legacyTrade?'12345678-1234-1234-1234-123456789099':null,notas_revision:'Privado',monto_oferta_final:999}]);
    if(req.url?.startsWith('/rest/v1/inventario?'))return send([{modelo:'iPhone 16',sku:'STK000123',costo:8888}]);
    res.statusCode=404;return send({message:'Ruta de prueba no configurada'});
  });
  const upstreamURL=await listen(upstream);process.env.SUPABASE_URL=upstreamURL;process.env.SUPABASE_SECRET_KEY='server-test';process.env.SUPABASE_PUBLISHABLE_KEY='public-test';process.env.BOOKING_SECRET='customer-test-secret';process.env.STACK_ADMIN_USER_IDS='test-admin';
  const {default:handler}=await import('../src/server/api.ts');const server=http.createServer(handler),base=await listen(server);
  const post=(path:string,value:unknown)=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(value)});
  const equipo={familia:'iPhone',marca:'Apple',modelo:'iPhone 15',capacidad:'128 GB',clasificacion:'B',bateria:90,accesorios:'Solo equipo',funcional:'Sí',bloqueo:'No',pantalla_rota:'No',piezas_cambiadas:'No'};
  const input={solicitud_id:crypto.randomUUID(),tipo:'Venta a STACK',equipo,contact:{nombre:'Prueba',whatsapp:'5500000000'},consentimiento:true,fecha_hora:'2030-10-15T10:00:00-06:00',lugar:'Tienda STACK',preferencia_recepcion_valor:'Transferencia',monto_visto:null};
  try{
    assert.equal((await post('/api/estimacion',{equipo})).status,200);assert.equal(writes.length,0);
    for(const patch of [{fecha_hora:''},{equipo:{...equipo,bateria:''}},{consentimiento:false},{tipo:'Compra',inventario_id:null}])assert.equal((await post('/api/solicitudes',{...input,...patch})).status,400);
    assert.equal(writes.length,0);
    const response=await post('/api/solicitudes',input);assert.equal(response.status,200);const result=await response.json();assert.ok(result.seguimiento_access);assert.equal(writes.length,1);
    assert.doesNotMatch(JSON.stringify(result),/5500000000|Solo uso interno|solicitud_publica_hash/);
    assert.equal((await post('/api/seguimiento',{id:cita,access:'invalid'})).status,403);assert.equal(reads.length,0);
    assert.equal((await post('/api/seguimiento',{id:quote,access:result.seguimiento_access})).status,403);
    const privateResponse=await post('/api/seguimiento',{id:cita,access:result.seguimiento_access});assert.equal(privateResponse.status,200);
    const view=await privateResponse.json();assert.equal(view.modelo,'iPhone 15');assert.equal(view.estado_cita,'Pendiente de confirmación');assert.doesNotMatch(JSON.stringify(view),/Privado|5500000000|Solo uso interno|999/);
    legacyTrade=true;const trade=await (await post('/api/seguimiento',{id:cita,access:result.seguimiento_access})).json();
    assert.equal(trade.equipo_cliente,'iPhone 15');assert.equal(trade.equipo_stack,'iPhone 16');assert.equal(trade.sku_stack,'STK000123');assert.doesNotMatch(JSON.stringify(trade),/8888/);
    assert.equal((await post('/api/seguimiento',{id:cita,access:signRequestAccess(cita,'customer-test-secret',Date.now()-31*86400000)})).status,403);
  }finally{for(const s of [server,upstream]){s.closeAllConnections();await new Promise<void>(resolve=>s.close(()=>resolve()));}}
});
