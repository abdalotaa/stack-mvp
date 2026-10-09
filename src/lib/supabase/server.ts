import { createServerClient, type CookieMethodsServer } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '../../types/database.types.ts';

function serverEnvironment() {
  if (typeof window !== 'undefined') throw new Error('Este cliente solo puede ejecutarse en servidor.');
  const url = process.env.SUPABASE_URL;
  const publicKey = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY;
  if (!url || !publicKey) throw new Error('Configura URL y clave pública de Supabase en servidor.');
  return { url, publicKey };
}

const options = {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  global: { fetch: (input: RequestInfo | URL, init?: RequestInit) =>
    fetch(input, { ...init, cache: 'no-store', signal: init?.signal ?? AbortSignal.timeout(15000) }) },
};

// Anonymous per-request client, even if an administrator visits the catalog.
export function createSupabasePublicClient() {
  const { url, publicKey } = serverEnvironment();
  return createClient<Database>(url, publicKey, options);
}

// The caller supplies cookies from its framework boundary. Compatible with
// Pages Router today and Server Components if App Router is adopted later.
export function createSupabaseSessionClient(cookies: CookieMethodsServer) {
  const { url, publicKey } = serverEnvironment();
  return createServerClient<Database>(url, publicKey, { cookies, global: options.global });
}

export function isAuthorizedAdmin(userId: string): boolean {
  return (process.env.STACK_ADMIN_USER_IDS || '').split(',').map(value => value.trim())
    .filter(Boolean).includes(userId);
}

// Privileged client is deliberately unavailable without checking a real session.
// Never use it for a public catalog query.
export async function createSupabaseAdminClient(accessToken: string) {
  const { url } = serverEnvironment();
  if (!accessToken) throw Object.assign(new Error('Inicia sesión para administrar.'), { status: 401 });
  const { data, error } = await createSupabasePublicClient().auth.getUser(accessToken);
  if (error || !data.user) throw Object.assign(new Error('Tu sesión venció.'), { status: 401 });
  if (!isAuthorizedAdmin(data.user.id)) throw Object.assign(new Error('Este usuario no está autorizado.'), { status: 403 });
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  if (!secret) throw new Error('Configura la clave privada de Supabase en servidor.');
  return createClient<Database>(url, secret, options);
}
