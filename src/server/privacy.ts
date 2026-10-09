import type { IncomingMessage } from 'node:http';

type PrivacyConfig = { legal_aprobado: boolean; privacidad: string; version_privacidad: string };
const loopback = (host: string) => ['localhost', '127.0.0.1', '[::1]'].includes(host);

export function isLocalPrivacyMock(config: PrivacyConfig, req: IncomingMessage): boolean {
  if (process.env.NODE_ENV !== 'development' || process.env.STACK_ALLOW_LOCAL_PRIVACY_MOCK !== 'true') return false;
  try {
    const origin = new URL(process.env.PUBLIC_ORIGIN || '');
    const request = new URL(`http://${req.headers.host || ''}`);
    return loopback(origin.hostname) && loopback(request.hostname)
      && (!req.headers.origin || req.headers.origin === origin.origin)
      && config.version_privacidad === 'mock-local-v1'
      && config.privacidad.startsWith('(ESTO ES UN MOCK)')
      && config.privacidad.trimEnd().endsWith('(ESTO ES UN MOCK)');
  } catch { return false; }
}

export function canUsePrivacy(config: PrivacyConfig, req: IncomingMessage): boolean {
  if (config.version_privacidad.startsWith('mock-') || config.privacidad.includes('(ESTO ES UN MOCK)')) {
    return isLocalPrivacyMock(config, req);
  }
  return config.legal_aprobado === true && !!config.privacidad.trim()
    && !!config.version_privacidad && config.version_privacidad !== 'pendiente';
}
