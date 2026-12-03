import type { IncomingMessage } from 'node:http';
import { allowedOrigins, isAllowedRequestOrigin, originList, requestOrigin } from './origins.ts';

type PrivacyConfig = { legal_aprobado: boolean; privacidad: string; version_privacidad: string };
const loopback = (host: string) => ['localhost', '127.0.0.1', '[::1]'].includes(host);

export function isLocalPrivacyMock(config: PrivacyConfig, req: IncomingMessage): boolean {
  if (process.env.NODE_ENV !== 'development' || process.env.STACK_ALLOW_LOCAL_PRIVACY_MOCK !== 'true') return false;
  try {
    const request = new URL(`http://${req.headers.host || ''}`);
    const origin = requestOrigin(req);
    const local = loopback(request.hostname) && (!origin || allowedOrigins(req).some(value=>value===origin&&loopback(new URL(value).hostname)));
    const demo = !!origin && isAllowedRequestOrigin(req) && originList(process.env.STACK_DEMO_ORIGINS).includes(origin)
      && (loopback(request.hostname) || request.host===new URL(origin).host);
    return (local || demo)
      && config.version_privacidad === 'mock-local-v1'
      && config.privacidad.startsWith('(ESTO ES UN MOCK)')
      && config.privacidad.trimEnd().endsWith('(ESTO ES UN MOCK)');
  } catch { return false; }
}

const isExactMock = (config: PrivacyConfig) => config.version_privacidad === 'mock-local-v1'
  && config.privacidad.startsWith('(ESTO ES UN MOCK)') && config.privacidad.trimEnd().endsWith('(ESTO ES UN MOCK)');

/** Aviso de prueba permitido: en local, o en la prueba pública con el interruptor explícito. */
export function allowsPrivacyMock(config: PrivacyConfig, req: IncomingMessage): boolean {
  if (process.env.STACK_ALLOW_PUBLIC_PRIVACY_MOCK === 'true' && isExactMock(config)) return true;
  return isLocalPrivacyMock(config, req);
}

export function canUsePrivacy(config: PrivacyConfig, req: IncomingMessage): boolean {
  if (config.version_privacidad.startsWith('mock-') || config.privacidad.includes('(ESTO ES UN MOCK)')) {
    // Prueba pública con usuarios: solo con el interruptor explícito del despliegue y el aviso de prueba exacto.
    return allowsPrivacyMock(config, req);
  }
  return config.legal_aprobado === true && !!config.privacidad.trim()
    && !!config.version_privacidad && config.version_privacidad !== 'pendiente';
}
