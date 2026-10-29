// A local fake Supabase validates server contracts without touching the real project.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { DataRecord } from '../src/types/runtime.ts';
import C from '../src/lib/core.ts';
const listen = (server: http.Server) => new Promise<string>(resolve => server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)));

test('API filtra inventario, verifica administradores y protege cotizaciones', async () => {
  const writes: DataRecord[] = [];
  let agendaRows: DataRecord[] = [];
  let bookingResponseFailure = true;
  const bookingCalls: DataRecord[] = [];
  const upstream = http.createServer(async (req, res) => {
    let text = ''; for await (const chunk of req) text += chunk;
    const value = text && !(req.url||'').startsWith('/storage/') ? JSON.parse(text) : null;
    res.setHeader('Content-Type', 'application/json');
    const send = (result: unknown) => res.end(JSON.stringify(result));
    if (req.url === '/auth/v1/user') {
      assert.equal(req.headers.apikey, 'fake-public-key');
      if (req.headers.authorization === 'Bearer expired-test') { res.statusCode = 401; return send({ message: 'Expired session' }); }
      return send({ id: req.headers.authorization === 'Bearer admin-test' ? 'admin-id' : 'other-id' });
    }
    if (req.url === '/rest/v1/cotizaciones_leads' && req.method === 'POST') {
      assert.ok(['Pendiente','Aceptada_Cita','Rechazada','Expirada'].includes(value.estado_cotizacion), 'La solicitud debe usar un estado permitido por el diccionario');
    }
    if ((req.url || '').startsWith('/rest/v1/configuracion_stack')) return send([{ valor: { ...C.defaults, legal_aprobado: true, privacidad: 'Texto de prueba', version_privacidad: 'prueba' } }]);
    if ((req.url || '').startsWith('/rest/v1/inventario') && (req.url || '').includes('select=id,estado'))return send([{id:'12345678-1234-1234-1234-123456789017',estado:'Stock'}]);
    if ((req.url || '').startsWith('/rest/v1/inventario') && req.method==='PATCH'){writes.push(value);return send([{id:'12345678-1234-1234-1234-123456789017',...value}]);}
    if ((req.url || '').startsWith('/rest/v1/inventario')) {
      assert.equal(req.headers.apikey, 'fake-public-key');
      assert.equal(req.headers.authorization, 'Bearer fake-public-key');
      const select = new URL(req.url || '', 'http://localhost').searchParams.get('select') || '';
      assert.ok(select.includes('precio_publicacion'));
      for (const field of ['*', 'costo', 'fecha_compra', 'proveedor_origen', 'utilidad_calculada', 'imei', 'numero_serie']) {
        assert.equal(select.split(',').includes(field), false);
      }
      return send([{ id: 'item', sku: 'STK000123', modelo: 'iPhone 15', estado: 'Stock', precio_publicacion: 9000, costo: 5000, imei: 'privado', comprador: 'privado', numero_serie: 'privado', fecha_compra: 'privado', proveedor_origen: 'privado', utilidad_calculada: 4000 },
        { id: 'hidden', estado: 'Vendido', mostrar_vendido: false },
        { id: 'visible', estado: 'Vendido', mostrar_vendido: true },{id:'oculto',sku:'STK000124',modelo:'iPhone 17',estado:'Stock',visible_catalogo:false}]);
    }
    if ((req.url || '').startsWith('/rest/v1/precios_referencia')) return send([{ id: 'ref', marca: 'Apple', modelo: 'iPhone 15', capacidad: '128 GB', clasificacion: 'A', precio_referencia: 5000 }]);
    if (req.url === '/rest/v1/cotizaciones_leads' && req.method === 'POST') {
      writes.push(value); return send([{ ...value, id: '12345678-1234-1234-1234-123456789012' }]);
    }
    if ((req.url || '').startsWith('/rest/v1/cotizaciones_leads') && req.method === 'PATCH') { writes.push(value); return send([value]); }
    if (req.url === '/rest/v1/eventos_analitica') { writes.push(value); return send([value]); }
    if ((req.url || '').startsWith('/rest/v1/cotizaciones_leads?') && req.method==='GET')return send([{id:'12345678-1234-1234-1234-123456789012',tipo_operacion:'Trade-In'}]);
    if (req.url === '/rest/v1/rpc/eliminar_inventario_admin_stack'){writes.push(value);return send({id:value.p_id,cotizaciones:value.p_cotizaciones,citas:value.p_citas});}
    if (req.url === '/rest/v1/rpc/eliminar_cita_admin_stack'){writes.push(value);return send({id:value.p_id,es_bloqueo:false});}
    if (req.url === '/rest/v1/rpc/atender_cita_admin_stack'){writes.push(value);return send({...value.p_datos,id:value.p_datos.id||'12345678-1234-1234-1234-123456789088'});}
    if (req.url === '/rest/v1/rpc/cerrar_cotizacion_admin_stack'){writes.push(value);return send({id:value.p_id,resultado_operacion:'Compra no concretada',...value.p_datos});}
    if (req.url === '/rest/v1/rpc/guardar_revision_cotizacion_stack' || req.url === '/rest/v1/rpc/actualizar_intencion_cotizacion_stack') {
      writes.push(value);return send({id:value.p_id,...value.p_revision,inventario_id:value.p_inventario_id});
    }
    if ((req.url || '').startsWith('/storage/v1/object/')) {
      assert.equal(req.headers.authorization,'Bearer fake-server-key');assert.equal(req.headers['content-type'],'image/png');
      return send({Key:'inventario/test.png'});
    }
    if (req.url === '/rest/v1/rpc/aprobar_trade_in_stack') {
      writes.push(value);return send({id:value.p_cotizacion_id,trade_in_aprobado_en:new Date().toISOString()});
    }
    if (req.url === '/rest/v1/rpc/reservar_cita_stack') {
      bookingCalls.push(value.p_datos);
      if(!bookingResponseFailure) return send({ ...value.p_datos, id: '12345678-1234-1234-1234-123456789099', estado_cita: 'Agendada' });
      res.statusCode = 400;
      return send({ code: '23514', message: 'new row for relation "citas" violates check constraint "citas_preferencia_recepcion_valor_check"', details: 'Failing row contains private contact data' });
    }
    if ((req.url || '').startsWith('/rest/v1/citas')) return send(agendaRows);
    res.statusCode = 404; send({ error: 'No mock' });
  });
  const upstreamURL = await listen(upstream);
  process.env.SUPABASE_URL = upstreamURL;
  process.env.SUPABASE_SECRET_KEY = 'fake-server-key';
  process.env.SUPABASE_PUBLISHABLE_KEY = 'fake-public-key';
  process.env.STACK_STORAGE_BUCKET='inventario';
  process.env.BOOKING_SECRET = 'fake-booking-key-for-tests';
  process.env.STACK_ADMIN_USER_IDS = 'admin-id';
  const { default: handler } = await import('../src/server/api.ts');
  const server = http.createServer(handler), base = await listen(server);
  const deletionServer=http.createServer(handler);
  const deletionBase=await new Promise<string>(resolve=>deletionServer.listen(0,'::1',()=>resolve(`http://[::1]:${(deletionServer.address() as AddressInfo).port}`)));
  const post = (route: string, data: unknown, token?: string) => fetch(base + route, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(data) });
  try {
    const cfg = await (await fetch(base + '/api/config')).json();
    assert.equal(cfg.mode, 'supabase'); assert.equal(cfg.config.capital_maximo, undefined); assert.equal(JSON.stringify(cfg).includes('fake-server-key'), false);
    const inventory = await (await fetch(base + '/api/inventario')).json();
    for (const field of ['costo', 'imei', 'numero_serie', 'comprador', 'fecha_compra', 'proveedor_origen', 'utilidad_calculada']) assert.equal(inventory[0][field], undefined);
    assert.deepEqual(inventory.map((row: DataRecord) => row.id), ['item', 'visible']);
    assert.equal((await fetch(base + '/api/inventario', { headers: { Authorization: 'Bearer admin-test' } })).status, 200);
    const { publicProduct } = await import('../src/server/api.ts');
    const product = await publicProduct('iphone-15-stk000123');
    assert.equal(product?.sku, 'STK000123');
    assert.equal(await publicProduct('iphone-17-stk000124'),null);
    assert.equal('costo' in (product || {}), false);
    assert.equal((await fetch(base + '/api/admin')).status, 401);
    assert.equal((await fetch(base + '/api/admin', { headers: { Authorization: 'Bearer unauthorized-test' } })).status, 403);
    assert.equal((await fetch(base + '/api/admin', { headers: { Authorization: 'Bearer expired-test' } })).status, 401);
    const { createSupabaseAdminClient } = await import('../src/lib/supabase/server.ts');
    await assert.rejects(createSupabaseAdminClient(''), { status: 401 });
    await assert.rejects(createSupabaseAdminClient('expired-test'), { status: 401 });
    await assert.rejects(createSupabaseAdminClient('unauthorized-test'), { status: 403 });
    assert.ok(await createSupabaseAdminClient('admin-test'));
    assert.equal((await post('/api/admin/inventario', { costo: 1 })).status, 401);
    assert.equal((await post('/api/admin/inventario', { costo: 1 }, 'unauthorized-test')).status, 403);
    assert.equal(writes.length, 0);
    const hiddenPayload={id:'12345678-1234-1234-1234-123456789017',visible_catalogo:false};
    assert.equal((await post('/api/admin/visibilidad-inventario',hiddenPayload)).status,401);
    assert.equal((await post('/api/admin/visibilidad-inventario',hiddenPayload,'unauthorized-test')).status,403);
    assert.equal((await post('/api/admin/visibilidad-inventario',hiddenPayload,'admin-test')).status,200);
    assert.deepEqual(writes.at(-1),{visible_catalogo:false});
    // A second loopback client keeps these requests separate from the existing throttle coverage.
    const inventoryDeletePost=(data:unknown,token?:string)=>fetch(deletionBase+'/api/admin/eliminar-inventario',{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body:JSON.stringify(data)});
    const deleteInventoryPayload={id:hiddenPayload.id,eliminar_vinculados:true,esperado:{cotizaciones:2,citas:3}};
    assert.equal((await inventoryDeletePost(deleteInventoryPayload)).status,401);
    assert.equal((await inventoryDeletePost(deleteInventoryPayload,'unauthorized-test')).status,403);
    assert.equal((await inventoryDeletePost({...deleteInventoryPayload,eliminar_vinculados:'true'},'admin-test')).status,400);
    assert.equal((await inventoryDeletePost(deleteInventoryPayload,'admin-test')).status,200);
    assert.deepEqual(writes.at(-1),{p_id:hiddenPayload.id,p_vinculados:true,p_cotizaciones:2,p_citas:3});


    const day = new Date(Date.now() + 86400000);
    while (day.getUTCDay() === 0) day.setUTCDate(day.getUTCDate() + 1);
    const oldEnvironment = process.env.NODE_ENV;
    process.env = { ...process.env, NODE_ENV: 'development' };
    const bookingFailure = await post('/api/citas', {
      consentimiento: true, tipo: 'Compra', inventario_id: '12345678-1234-1234-1234-123456789012',
      fecha_hora: day.toISOString().slice(0, 10) + 'T10:00:00-06:00', lugar: 'Tienda STACK',
      preferencia_recepcion_valor: 'Compra de inventario', cliente_nombre: 'Prueba', cliente_whatsapp: '5500000000',
    });
    process.env = { ...process.env, NODE_ENV: oldEnvironment };
    assert.equal(bookingFailure.status, 400);
    const bookingError = await bookingFailure.json();
    assert.match(bookingError.error,/La base de datos rechazó/);
    assert.doesNotMatch(bookingError.error,/23514|_check|Diagnóstico/);
    assert.equal(JSON.stringify(bookingError).includes('private contact'), false);
    assert.equal(bookingCalls[0].preferencia_recepcion_valor, null);
    bookingResponseFailure = false;
    const successfulBooking = await post('/api/citas', {
      consentimiento: true, tipo: 'Compra', inventario_id: '12345678-1234-1234-1234-123456789012',
      cotizacion_id: 'old-browser-value',
      fecha_hora: day.toISOString().slice(0, 10) + 'T10:00:00-06:00', lugar: 'Tienda STACK',
      preferencia_recepcion_valor: 'Compra de inventario', cliente_nombre: 'Prueba', cliente_whatsapp: '5500000000',
    });
    assert.equal(successfulBooking.status, 200);
    assert.equal(bookingCalls[1].preferencia_recepcion_valor, null);
    assert.equal(bookingCalls[1].cotizacion_id, null);
    assert.equal((await successfulBooking.json()).tipo, 'Compra');

    const equipo = { familia: 'iPhone', marca: 'Apple', modelo: 'iPhone 15', capacidad: '128 GB', clasificacion: 'A', bateria: 90, funcional: 'Sí', bloqueo: 'No', pantalla_rota: 'No', piezas_cambiadas: 'No', accesorios: 'Solo equipo' };
    assert.equal((await post('/api/cotizaciones', { equipo, contact: { nombre: 'Prueba', whatsapp: '5500000000' }, consentimiento: false })).status, 400);
    const quoteResponse = await post('/api/cotizaciones', { equipo, contact: { nombre: 'Prueba', whatsapp: '5500000000' }, consentimiento: true, tipo_operacion: 'Venta a STACK' });
    assert.equal(quoteResponse.status, 200);
    const quote = await quoteResponse.json(); assert.equal(quote.monto_oferta_preliminar, 5001); assert.ok(quote.access);
    assert.equal(writes.at(-1)?.tipo_operacion,'Venta a STACK');
    const tradeResponse=await post('/api/cotizaciones',{equipo,contact:{nombre:'Prueba',whatsapp:'5500000000'},consentimiento:true,tipo_operacion:'Trade-In',inventario_id:'12345678-1234-1234-1234-123456789017'});
    assert.equal(tradeResponse.status,200);assert.equal(writes.at(-1)?.tipo_operacion,'Trade-In');
    assert.equal((await post('/api/admin/aprobar-trade-in',{cotizacion_id:quote.id})).status,401);
    assert.equal((await post('/api/admin/aprobar-trade-in',{cotizacion_id:quote.id},'unauthorized-test')).status,403);
    assert.equal((await post('/api/admin/aprobar-trade-in',{cotizacion_id:quote.id},'admin-test')).status,200);
    assert.deepEqual(writes.at(-1),{p_cotizacion_id:quote.id});
    assert.equal((await post('/api/admin/cotizaciones_leads',{id:quote.id,resultado_operacion:'Aceptado'},'admin-test')).status,200);
    assert.deepEqual(writes.at(-1),{p_id:quote.id,p_revision:{resultado_operacion:'Aceptado'}});
    assert.equal((await post('/api/admin/cotizaciones_leads',{id:quote.id,resultado_operacion:'Cancelar / declinar',motivo_cierre:'El cliente no desea continuar',decision_apartado:'conservar'},'admin-test')).status,200);
    assert.deepEqual(writes.at(-1),{p_id:quote.id,p_datos:{motivo_cierre:'El cliente no desea continuar',decision_apartado:'conservar'}});
    assert.equal((await post(`/api/cotizaciones/${quote.id}/intencion`,{access:'x'.repeat(64),tipo_operacion:'Trade-In',inventario_id:'12345678-1234-1234-1234-123456789017'})).status,403);
    assert.equal((await post(`/api/cotizaciones/${quote.id}/intencion`,{access:quote.access,tipo_operacion:'Trade-In',inventario_id:'12345678-1234-1234-1234-123456789017'})).status,200);
    assert.equal(writes.at(-1)?.p_inventario_id,'12345678-1234-1234-1234-123456789017');
    const photo=await post('/api/admin/subir-foto',{base64:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j5ZkAAAAASUVORK5CYII='},'admin-test');
    assert.equal(photo.status,200);assert.match((await photo.json()).url,/storage\/v1\/object\/public\/inventario\/.*\.png$/);

    const appointmentPayload={cotizacion_id:quote.id,fecha_hora:day.toISOString().slice(0,10)+'T10:00:00-06:00',lugar:'Tienda STACK',cliente_nombre:'Cliente',cliente_whatsapp:'5500000000'};
    assert.equal((await post('/api/admin/agendar-cita',appointmentPayload)).status,401);
    assert.equal((await post('/api/admin/agendar-cita',appointmentPayload,'unauthorized-test')).status,403);
    assert.equal((await post('/api/admin/agendar-cita',appointmentPayload,'admin-test')).status,200);
    assert.deepEqual(writes.at(-1),{p_datos:appointmentPayload});
    assert.equal((await post('/api/admin/citas',{id:'12345678-1234-1234-1234-123456789088',estado_cita:'Cancelada'},'admin-test')).status,200);
    assert.deepEqual(writes.at(-1),{p_datos:{id:'12345678-1234-1234-1234-123456789088',estado_cita:'Cancelada'}});
    const deletePayload={id:'12345678-1234-1234-1234-123456789088'};
    assert.equal((await post('/api/admin/eliminar-cita',deletePayload)).status,401);
    assert.equal((await post('/api/admin/eliminar-cita',deletePayload,'unauthorized-test')).status,403);
    assert.equal((await post('/api/admin/eliminar-cita',deletePayload,'admin-test')).status,200);
    assert.deepEqual(writes.at(-1),{p_id:deletePayload.id});
    agendaRows=[{id:'12345678-1234-1234-1234-123456789088',fecha_hora:appointmentPayload.fecha_hora,estado_cita:'Agendada',duracion_minutos:120,motivo_bloqueo:'Información interna'}];
    const query='?fecha='+day.toISOString().slice(0,10)+'&lugar=Tienda%20STACK';
    const publicSlots=await (await fetch(base+'/api/disponibilidad'+query)).json();
    assert.equal(publicSlots.includes('10:30'),false);assert.equal(publicSlots.includes('12:00'),true);assert.equal(JSON.stringify(publicSlots).includes('Información interna'),false);
    assert.equal((await fetch(base+'/api/admin/disponibilidad'+query)).status,401);
    const adminSlots=await (await fetch(base+'/api/admin/disponibilidad'+query+'&excluir=12345678-1234-1234-1234-123456789088',{headers:{Authorization:'Bearer admin-test'}})).json();
    assert.equal(adminSlots.includes('10:30'),true);agendaRows=[];

    const noReferenceResponse = await post('/api/cotizaciones', { equipo: { ...equipo, modelo: 'Modelo sin referencia' }, contact: { nombre: 'Prueba', whatsapp: '5500000000' }, consentimiento: true, tipo_operacion: 'Venta a STACK' });
    assert.equal(noReferenceResponse.status, 200);
    const noReference = await noReferenceResponse.json();
    assert.equal(noReference.monto_oferta_preliminar, null);
    assert.ok(noReference.sin_precio);
    assert.equal(writes.find(row => row.equipo_modelo === 'Modelo sin referencia')?.estado_cotizacion, 'Pendiente');
    assert.equal((await post(`/api/cotizaciones/${quote.id}/respuesta`, { estado_cotizacion: 'Rechazada', access: 'x'.repeat(64) })).status, 403);
    assert.equal((await post(`/api/cotizaciones/${quote.id}/respuesta`, { estado_cotizacion: 'Rechazada', access: quote.access })).status, 200);
    await post('/api/eventos', { tipo_evento: 'producto_visto', datos_evento: { sku: 'STK000123', cliente_nombre: 'No registrar', cliente_whatsapp: '5500000000' }, origen_dispositivo: 'Móvil' });
    const event = writes.find(w => w.tipo_evento === 'producto_visto'); assert.ok(event); assert.deepEqual(event.datos_evento, { sku: 'STK000123' });
    assert.equal((await post('/api/eventos', { tipo_evento: 'evento_inventado' })).status, 400);
    assert.equal((await post('/api/eventos', { tipo_evento: 'venta_registrada', datos_evento: { sku: 'STK000123' } })).status, 401);
  } finally {
    server.closeAllConnections(); upstream.closeAllConnections(); deletionServer.closeAllConnections();
    await Promise.all([new Promise(r => server.close(r)), new Promise(r => upstream.close(r)),new Promise(r=>deletionServer.close(r))]);
  }
});
