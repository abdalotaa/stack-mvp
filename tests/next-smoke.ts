import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import C from '../src/lib/core.ts';

async function listen(server: http.Server) {
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
async function nextServer(env: Partial<NodeJS.ProcessEnv>) {
  const reservation = http.createServer();
  await listen(reservation); const port = (reservation.address() as AddressInfo).port;
  await new Promise(resolve => reservation.close(resolve));
  const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', String(port)], {
    env: { ...process.env, STACK_DATA_MODE: 'local', SUPABASE_URL: '', ...env }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  const base = `http://127.0.0.1:${port}`;
  const done = once(child, 'exit'); let output = '';
  child.stdout.on('data', bytes => output += bytes.toString());
  child.stderr.on('data', bytes => output += bytes.toString());
  try {
    for (let attempt = 0; attempt < 100; attempt++) {
      if (child.exitCode !== null) throw new Error(output);
      try { if ((await fetch(base)).ok) return { base, child, done }; } catch {}
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error(`Next no inició: ${output}`);
  } catch (error) { child.kill(); await done; throw error; }
}

test('Next de producción entrega catálogo/assets y conserva privacidad de archivos', async () => {
  const { base, child, done } = await nextServer({});
  try {
    const html = await (await fetch(base)).text();
    assert.match(html, /__NEXT_DATA__/); assert.match(html, /Compra y vende tecnología/);
    assert.equal((await fetch(base + '/assets/favicon.svg')).status, 200);
    for (const path of ['/.env', '/server.js', '/docs/ARRANQUE_MVP.md', '/src/lib/core.ts'])
      assert.equal((await fetch(base + path)).status, 404);
    const missing=await fetch(base+'/pagina-inexistente');assert.equal(missing.status,404);
    const missingHtml=await missing.text();assert.match(missingHtml,/Esta página no está en el catálogo/);assert.match(missingHtml,/href="\/#equipos"/);
    assert.equal((await (await fetch(base + '/api/config')).json()).mode, 'local');
    assert.equal((await fetch(base + '/api/citas', { method: 'POST', body: '{}' })).status, 503);
    assert.equal((await fetch(base + '/equipos/iphone-15-stk000006')).status, 200);
  } finally { child.kill(); await done; }
});

test('Supabase sin clave privada informa configuración pendiente y no anuncia modo local', async () => {
  const { base, child, done } = await nextServer({ STACK_DATA_MODE: 'supabase', SUPABASE_URL: 'https://not-used.example', SUPABASE_PUBLISHABLE_KEY: 'public-test', SUPABASE_SERVICE_ROLE_KEY: '', SUPABASE_SECRET_KEY: '', BOOKING_SECRET: 'test', STACK_ADMIN_USER_IDS: 'admin-id' });
  try {
    const response = await fetch(base + '/api/config');
    assert.equal(response.status, 503);
    const result = await response.json();
    assert.match(result.error, /SUPABASE_SERVICE_ROLE_KEY/);
    assert.equal(result.mode, undefined);
    const demoResponse = await fetch(base + '/demo');
    assert.equal(demoResponse.status, 200);
    assert.match(await demoResponse.text(), /noindex, nofollow/);
  } finally { child.kill(); await done; }
});

test('Next conectado conserva SEO de ficha, JSON-LD escapado y API sin columnas privadas', async () => {
  const upstream = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    if ((req.url || '').startsWith('/rest/v1/configuracion_stack')) return res.end(JSON.stringify([{ valor: C.defaults }]));
    if ((req.url || '').startsWith('/rest/v1/inventario')) {
      const rows = (req.url || '').includes('sku=eq.STK999999') ? [] : [{ id: 'test', sku: 'STK000006', modelo: 'iPhone <script>test</script>', marca: 'Apple', clasificacion: 'A', estado: 'Stock', precio_publicacion: 9000, costo: 5000, imei: 'privado', comprador: 'privado', especificaciones: { resumen: '128 GB' }, imagenes: [] }];
      return res.end(JSON.stringify(rows));
    }
    res.statusCode = 404; res.end('[]');
  });
  const upstreamURL = await listen(upstream);
  let running: Awaited<ReturnType<typeof nextServer>> | undefined;
  try {
    running = await nextServer({ STACK_DATA_MODE: 'supabase', SUPABASE_URL: upstreamURL, SUPABASE_SERVICE_ROLE_KEY: '', SUPABASE_SECRET_KEY: 'fake-key', SUPABASE_PUBLISHABLE_KEY: 'fake-public', BOOKING_SECRET: 'fake-signing-key', STACK_ADMIN_USER_IDS: 'admin-id', PUBLIC_ORIGIN: 'https://stack.example' });
    const { base } = running;
    const response = await fetch(base + '/equipos/iphone-15-stk000006'); assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, /rel="canonical"/); assert.match(html, /application\/ld\+json/);
    assert.match(html, /\\u003cscript>/); assert.equal(html.includes('"costo"'), false);
    const inventory = await (await fetch(base + '/api/inventario')).json();
    for (const field of ['costo', 'imei', 'comprador']) assert.equal(inventory[0][field], undefined);
    assert.equal((await fetch(base + '/api/admin')).status, 401);
    assert.equal((await fetch(base + '/equipos/inexistente-stk999999')).status, 404);
  } finally {
    if (running) { running.child.kill(); await running.done; }
    upstream.closeAllConnections(); await new Promise<void>(resolve => upstream.close(() => resolve()));
  }
});
