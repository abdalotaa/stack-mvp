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
  const upstream = http.createServer(async (req, res) => {
    let text = ''; for await (const chunk of req) text += chunk;
    const value = text ? JSON.parse(text) : null;
    res.setHeader('Content-Type', 'application/json');
    const send = (result: unknown) => res.end(JSON.stringify(result));
    if (req.url === '/auth/v1/user') return send({ id: req.headers.authorization === 'Bearer admin-test' ? 'admin-id' : 'other-id' });
    if ((req.url || '').startsWith('/rest/v1/configuracion_stack')) return send([{ valor: { ...C.defaults, legal_aprobado: true, privacidad: 'Texto de prueba', version_privacidad: 'prueba' } }]);
    if ((req.url || '').startsWith('/rest/v1/inventario')) return send([{ id: 'item', sku: 'STK000123', modelo: 'iPhone 15', estado: 'Stock', precio_publicacion: 9000, costo: 5000, imei: 'privado', comprador: 'privado', numero_serie: 'privado' }]);
    if ((req.url || '').startsWith('/rest/v1/precios_referencia')) return send([{ id: 'ref', marca: 'Apple', modelo: 'iPhone 15', capacidad: '128 GB', clasificacion: 'A', precio_referencia: 5000 }]);
    if (req.url === '/rest/v1/cotizaciones_leads' && req.method === 'POST') {
      writes.push(value); return send([{ ...value, id: '12345678-1234-1234-1234-123456789012' }]);
    }
    if ((req.url || '').startsWith('/rest/v1/cotizaciones_leads') && req.method === 'PATCH') { writes.push(value); return send([value]); }
    if (req.url === '/rest/v1/eventos_analitica') { writes.push(value); return send([value]); }
    if ((req.url || '').startsWith('/rest/v1/citas')) return send([]);
    res.statusCode = 404; send({ error: 'No mock' });
  });
  const upstreamURL = await listen(upstream);
  process.env.SUPABASE_URL = upstreamURL;
  process.env.SUPABASE_SECRET_KEY = 'fake-server-key';
  process.env.SUPABASE_PUBLISHABLE_KEY = 'fake-public-key';
  process.env.BOOKING_SECRET = 'fake-booking-key-for-tests';
  process.env.STACK_ADMIN_USER_IDS = 'admin-id';
  const { default: handler } = await import('../src/server/api.ts');
  const server = http.createServer(handler), base = await listen(server);
  const post = (route: string, data: unknown, token?: string) => fetch(base + route, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(data) });
  try {
    const cfg = await (await fetch(base + '/api/config')).json();
    assert.equal(cfg.mode, 'supabase'); assert.equal(cfg.config.capital_maximo, undefined); assert.equal(JSON.stringify(cfg).includes('fake-server-key'), false);
    const inventory = await (await fetch(base + '/api/inventario')).json();
    for (const field of ['costo', 'imei', 'numero_serie', 'comprador']) assert.equal(inventory[0][field], undefined);
    assert.equal((await fetch(base + '/api/admin')).status, 401);
    assert.equal((await fetch(base + '/api/admin', { headers: { Authorization: 'Bearer unauthorized-test' } })).status, 403);
    const equipo = { familia: 'iPhone', marca: 'Apple', modelo: 'iPhone 15', capacidad: '128 GB', clasificacion: 'A', bateria: 90, funcional: 'Sí', bloqueo: 'No', pantalla_rota: 'No', piezas_cambiadas: 'No', accesorios: 'Solo equipo' };
    assert.equal((await post('/api/cotizaciones', { equipo, contact: { nombre: 'Prueba', whatsapp: '5500000000' }, consentimiento: false })).status, 400);
    const quoteResponse = await post('/api/cotizaciones', { equipo, contact: { nombre: 'Prueba', whatsapp: '5500000000' }, consentimiento: true });
    assert.equal(quoteResponse.status, 200);
    const quote = await quoteResponse.json(); assert.equal(quote.monto_oferta_preliminar, 5001); assert.ok(quote.access);
    assert.equal((await post(`/api/cotizaciones/${quote.id}/respuesta`, { estado_cotizacion: 'Rechazada', access: 'x'.repeat(64) })).status, 403);
    assert.equal((await post(`/api/cotizaciones/${quote.id}/respuesta`, { estado_cotizacion: 'Rechazada', access: quote.access })).status, 200);
    await post('/api/eventos', { tipo_evento: 'producto_visto', datos_evento: { sku: 'STK000123', cliente_nombre: 'No registrar', cliente_whatsapp: '5500000000' }, origen_dispositivo: 'Móvil' });
    const event = writes.find(w => w.tipo_evento === 'producto_visto'); assert.ok(event); assert.deepEqual(event.datos_evento, { sku: 'STK000123' });
    assert.equal((await post('/api/eventos', { tipo_evento: 'evento_inventado' })).status, 400);
    assert.equal((await post('/api/eventos', { tipo_evento: 'venta_registrada', datos_evento: { sku: 'STK000123' } })).status, 401);
  } finally {
    server.closeAllConnections(); upstream.closeAllConnections();
    await Promise.all([new Promise(r => server.close(r)), new Promise(r => upstream.close(r))]);
  }
});
