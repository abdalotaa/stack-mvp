import type { IncomingMessage, ServerResponse } from 'node:http';
import { parseCookieHeader, serializeCookieHeader } from '@supabase/ssr';
import { createSupabaseSessionClient } from './server.ts';

// For API routes or getServerSideProps. Refresh cookies are written to the
// response; preserve any cookies already set by the caller.
export function createSupabasePagesClient(req: IncomingMessage, res: ServerResponse) {
  return createSupabaseSessionClient({
    getAll: () => parseCookieHeader(req.headers.cookie || '')
      .map(({ name, value }) => ({ name, value: value || '' })),
    setAll: cookies => {
      const previous = res.getHeader('Set-Cookie');
      const existing = previous === undefined ? [] : Array.isArray(previous) ? previous.map(String) : [String(previous)];
      res.setHeader('Set-Cookie', [...existing,
        ...cookies.map(({ name, value, options }) => serializeCookieHeader(name, value, options))]);
      res.setHeader('Cache-Control', 'private, no-store');
    },
  });
}
