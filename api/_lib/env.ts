const PLACEHOLDER = /MY_|YOUR_|REEMPLAZA|TU_PROYECTO|CHANGEME|XXXX/i;

export const SERVER_ENV_KEYS = [
  'SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'WHATSAPP_TOKEN',
  'WHATSAPP_PHONE_ID',
  'WHATSAPP_VERIFY_TOKEN',
  'GEMINI_API_KEY',
] as const;

export type ServerEnvKey = (typeof SERVER_ENV_KEYS)[number];

export function readServerEnv(name: string): string {
  const value = process.env[name]?.trim() ?? '';
  if (!value || PLACEHOLDER.test(value)) return '';
  return value;
}

export function serverEnvPresence(): Record<ServerEnvKey, boolean> {
  return Object.fromEntries(SERVER_ENV_KEYS.map((name) => [name, Boolean(readServerEnv(name))])) as Record<
    ServerEnvKey,
    boolean
  >;
}
