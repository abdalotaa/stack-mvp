import test from 'node:test';
import assert from 'node:assert/strict';
import type { IncomingMessage } from 'node:http';
import { canUsePrivacy } from '../src/server/privacy.ts';

test('Aviso MOCK exige desarrollo y origen local; nunca habilita producción', () => {
  const old = { ...process.env };
  const config = { legal_aprobado: false, version_privacidad: 'mock-local-v1', privacidad: '(ESTO ES UN MOCK) Texto (ESTO ES UN MOCK)' };
  const request = (host = '127.0.0.1:4173', origin?: string) => ({ headers: { host, origin } }) as IncomingMessage;
  try {
    process.env = { ...process.env, NODE_ENV: 'development' };
    process.env.PUBLIC_ORIGIN = 'http://127.0.0.1:4173';
    process.env.STACK_ALLOW_LOCAL_PRIVACY_MOCK = 'true';
    assert.equal(canUsePrivacy(config, request()), true);
    assert.equal(canUsePrivacy(config, request('stack.example')), false);
    assert.equal(canUsePrivacy(config, request(undefined, 'https://other.example')), false);
    process.env = { ...process.env, NODE_ENV: 'production' };
    assert.equal(canUsePrivacy({ ...config, legal_aprobado: true }, request()), false);
    assert.equal(canUsePrivacy({ legal_aprobado: true, version_privacidad: 'v1', privacidad: 'Aviso definitivo' }, request()), true);
    assert.equal(canUsePrivacy({ legal_aprobado: false, version_privacidad: 'pendiente', privacidad: '' }, request()), false);
  } finally { process.env = old; }
});

test('El patrón HTML de WhatsApp acepta teléfonos con formato y rechaza letras', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../src/runtime/customer-flow.ts', import.meta.url), 'utf8');
  const patterns = [...source.matchAll(/pattern="(\[\+0-9[^\"]+)"/g)];
  assert.equal(patterns.length, 1);
  for (const [, encoded] of patterns) {
    const pattern = new RegExp(`^(?:${encoded.replaceAll('&#32;', ' ').replaceAll('\\\\', '\\')})$`, 'v');
    assert.equal(pattern.test('5500000000'), true);
    assert.equal(pattern.test('+52 (55) 0000-0000'), true);
    assert.equal(pattern.test('telefono falso'), false);
  }
});
