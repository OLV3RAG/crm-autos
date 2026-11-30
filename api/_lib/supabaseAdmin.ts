import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { readServerEnv } from './env.js';

export function createSupabaseAdmin(): SupabaseClient | null {
  const url = readServerEnv('SUPABASE_URL');
  const serviceRoleKey = readServerEnv('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceRoleKey) return null;
  return createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
