// Seguimiento de WhatsApp fuera de la ventana de 24 horas.
// GET /api/cron/followup
// Vercel Cron lo llama con Authorization: Bearer CRON_SECRET.
import { timingSafeEqual } from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { readServerEnv } from '../_lib/env';
import { createSupabaseAdmin } from '../_lib/supabaseAdmin';

const GRAPH = 'https://graph.facebook.com/v21.0';
const DEFAULT_TEMPLATE = 'seguimiento_cotizacion_auto';
const FOLLOWUP_AFTER_MS = 23 * 60 * 60 * 1000;
const OPEN_STAGES = ['Nuevo Lead', 'Cotizado'] as const;
const NO_VEHICLE = new Set(['', 'por definir', 'en exploración', 'en exploracion']);

type DueLead = {
  id: string;
  name: string;
  phone: string;
  interest_label: string | null;
};

function headerValue(req: VercelRequest, name: string): string {
  const value = req.headers[name];
  if (Array.isArray(value)) return value[0] ?? '';
  return typeof value === 'string' ? value : '';
}

function authorized(req: VercelRequest): boolean {
  const secret = process.env.CRON_SECRET?.trim() ?? '';
  const received = headerValue(req, 'authorization');
  if (!secret || !received) return false;
  const actual = Buffer.from(received);
  const expected = Buffer.from(`Bearer ${secret}`);
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

function templateText(value: string, fallback: string): string {
  const clean = value.replace(/[\n\r\t]+/g, ' ').replace(/ {2,}/g, ' ').trim();
  return clean || fallback;
}

function interestText(label: string | null): string {
  const text = templateText(label ?? '', '');
  if (NO_VEHICLE.has(text.toLowerCase())) return 'nuestro inventario disponible';
  return text;
}

function digitsOnly(value: string): string {
  return value.replace(/\D/g, '');
}

async function sendTemplate(input: {
  token: string;
  phoneId: string;
  to: string;
  templateName: string;
  name: string;
  vehicle: string;
}) {
  const response = await fetch(`${GRAPH}/${input.phoneId}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${input.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: digitsOnly(input.to),
      type: 'template',
      template: {
        name: input.templateName,
        language: { code: 'es_MX' },
        components: [
          {
            type: 'body',
            parameters: [
              { type: 'text', text: input.name },
              { type: 'text', text: input.vehicle },
            ],
          },
        ],
      },
    }),
  });
  const payload = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
  if (!response.ok) {
    throw new Error(payload?.error?.message || `WhatsApp Cloud API respondió ${response.status}.`);
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Método no permitido.' });
  }
  if (!authorized(req)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const db = createSupabaseAdmin();
  if (!db) {
    return res.status(500).json({ processed: 0, sent: 0, errors: 1 });
  }

  const cutoff = new Date(Date.now() - FOLLOWUP_AFTER_MS).toISOString();
  const due = await db
    .from('leads')
    .select('id, name, phone, interest_label')
    .eq('control_mode', 'AI')
    .eq('followup_sent', false)
    .in('stage', [...OPEN_STAGES])
    .lt('last_customer_message_at', cutoff);

  if (due.error) {
    console.error('[cron/followup]', due.error.message);
    return res.status(500).json({ processed: 0, sent: 0, errors: 1 });
  }

  const leads = (due.data ?? []) as DueLead[];
  const token = readServerEnv('WHATSAPP_TOKEN');
  const phoneId = readServerEnv('WHATSAPP_PHONE_ID');
  const templateName = readServerEnv('WHATSAPP_FOLLOWUP_TEMPLATE') || DEFAULT_TEMPLATE;
  if (leads.length > 0 && (!token || !phoneId)) {
    console.error('[cron/followup] Faltan WHATSAPP_TOKEN o WHATSAPP_PHONE_ID.');
    return res.status(500).json({ processed: leads.length, sent: 0, errors: leads.length });
  }

  let sent = 0;
  let errors = 0;
  for (const lead of leads) {
    const name = templateText(lead.name, 'cliente');
    const vehicle = interestText(lead.interest_label);
    try {
      await sendTemplate({ token, phoneId, to: lead.phone, templateName, name, vehicle });
      const marked = await db.from('leads').update({ followup_sent: true }).eq('id', lead.id).eq('followup_sent', false);
      if (marked.error) throw new Error(marked.error.message);
      const saved = await db.from('messages').insert({
        id: `followup-${lead.id}-${Date.now()}`,
        lead_id: lead.id,
        sender: 'ai',
        body: `Seguimiento 24h · plantilla ${templateName} (es_MX): Hola ${name}, damos seguimiento a tu interés en ${vehicle}.`,
        attached_vehicle_id: null,
        attached_image_url: null,
        vision_summary: null,
      });
      if (saved.error) {
        console.error(`[cron/followup] mensaje ${lead.id}: ${saved.error.message}`);
      }
      sent += 1;
    } catch (err) {
      errors += 1;
      console.error(`[cron/followup] ${lead.id}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return res.status(200).json({ processed: leads.length, sent, errors });
}
