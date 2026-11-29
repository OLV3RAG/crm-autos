import type { VercelRequest, VercelResponse } from '@vercel/node';
import { serverEnvPresence } from './_lib/env';
import { createSupabaseAdmin } from './_lib/supabaseAdmin';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Método no permitido. Usa GET.' });
  }

  const env = serverEnvPresence();
  const supabase = createSupabaseAdmin();
  if (!supabase) {
    return res.status(200).json({
      ok: false,
      hasGeminiKey: env.GEMINI_API_KEY,
      env,
      supabase: { connected: false, error: 'Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en el servidor.' },
    });
  }

  const { error } = await supabase.from('vehicles').select('id').limit(1);
  const connected = !error;
  const envReady = Object.values(env).every(Boolean);
  return res.status(200).json({
    ok: envReady && connected,
    hasGeminiKey: env.GEMINI_API_KEY,
    env,
    supabase: connected
      ? { connected: true }
      : { connected: false, error: error?.message ?? 'No se pudo consultar Supabase.' },
  });
}
