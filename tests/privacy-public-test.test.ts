import test from 'node:test';
import assert from 'node:assert/strict';
import type { IncomingMessage } from 'node:http';
import { allowsPrivacyMock, canUsePrivacy } from '../src/server/privacy.ts';

const mock = { legal_aprobado: false, version_privacidad: 'mock-local-v1', privacidad: '(ESTO ES UN MOCK) Aviso de prueba (ESTO ES UN MOCK)' };
const req = { headers: { host: 'stack-tecnologia.netlify.app', origin: 'https://stack-tecnologia.netlify.app' } } as unknown as IncomingMessage;

test('El aviso de prueba solo se acepta en público con el interruptor explícito', () => {
  delete process.env.STACK_ALLOW_PUBLIC_PRIVACY_MOCK;
  assert.equal(canUsePrivacy(mock, req), false);
  process.env.STACK_ALLOW_PUBLIC_PRIVACY_MOCK = 'true';
  assert.equal(canUsePrivacy(mock, req), true);
  // La base de datos recibe mock_local=true para aceptar la reserva con el aviso de prueba.
  assert.equal(allowsPrivacyMock(mock, req), true);
  assert.equal(canUsePrivacy({ ...mock, privacidad: 'Texto cualquiera (ESTO ES UN MOCK)' }, req), false);
  delete process.env.STACK_ALLOW_PUBLIC_PRIVACY_MOCK;
});
