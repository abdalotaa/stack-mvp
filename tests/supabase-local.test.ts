import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';

test('Modo local explícito conserva la simulación aun con URL de Supabase', async () => {
  process.env.STACK_DATA_MODE = 'local';
  process.env.SUPABASE_URL = 'https://not-used.example';
  const { default: handler, isLive, publicProduct } = await import('../src/server/api.ts');
  assert.equal(isLive, false);
  assert.equal(await publicProduct('iphone-15-stk000123'), null);
  const server = http.createServer(handler);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const response = await fetch(base + '/api/config');
    assert.equal((await response.json()).mode, 'local');
    assert.equal((await fetch(base + '/api/inventario')).status, 503);
    assert.equal((await fetch(base + '/api/admin')).status, 503);
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});
