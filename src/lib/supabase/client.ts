'use client';

import { createBrowserClient } from '@supabase/ssr';
import type { Database } from '../../types/database.types';

// Only public credentials may appear here. The current MVP does not import this
// utility: its localStorage and sessionStorage behavior remains unchanged.
export function createSupabaseBrowserClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error('Configura las variables públicas de Supabase.');
  return createBrowserClient<Database>(url, key);
}
