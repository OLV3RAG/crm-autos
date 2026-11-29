import type { VercelRequest, VercelResponse } from '@vercel/node';
import { readServerEnv } from '../_lib/env';
import { createSupabaseAdmin } from '../_lib/supabaseAdmin';

type OutboundSender = 'agent' | 'ai';

type SendBody = {
  leadId?: unknown;
  phone?: unknown;
  text?: unknown;
  imageUrl?: unknown;
  vehicleId?: unknown;
  sender?: unknown;
};

function asText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function readBody(req: VercelRequest): SendBody | null {
  const raw = req.body;
  if (!raw) return null;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as SendBody;
    } catch {
      return null;
    }
  }
  if (typeof raw === 'object') return raw as SendBody;
  return null;
}

function phoneDigits(phone: string): string {
  return phone.replace(/\D/g, '');
}

async function deliverWhatsApp(to: string, text: string, imageUrl: string) {
  const token = readServerEnv('WHATSAPP_TOKEN');
  const phoneId = readServerEnv('WHATSAPP_PHONE_ID');
  if (!token || !phoneId) {
    return { delivered: false as const, imageSent: false };
  }

  const publicImage = /^https:\/\//i.test(imageUrl) ? imageUrl : '';
  const payload = publicImage
    ? {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to,
        type: 'image',
        image: { link: publicImage, caption: text.slice(0, 1024) },
      }
    : {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to,
        type: 'text',
        text: { preview_url: false, body: text },
      };

  const response = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const result = (await response.json().catch(() => null)) as {
    error?: { message?: string };
    messages?: Array<{ id?: string }>;
  } | null;

  if (!response.ok) {
    const message = result?.error?.message || `WhatsApp Cloud API respondió ${response.status}.`;
    throw new Error(message);
  }

  return {
    delivered: true as const,
    imageSent: Boolean(publicImage),
    whatsappMessageId: result?.messages?.[0]?.id ?? null,
  };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Método no permitido. Usa POST.', code: 'method_not_allowed' });
  }

  const body = readBody(req);
  const leadId = asText(body?.leadId);
  const text = asText(body?.text);
  const phone = asText(body?.phone);
  const imageUrl = asText(body?.imageUrl);
  const vehicleId = asText(body?.vehicleId);
  const sender: OutboundSender = body?.sender === 'ai' ? 'ai' : 'agent';

  if (!leadId || !text) {
    return res.status(400).json({
      error: 'leadId y text son obligatorios.',
      code: 'invalid_body',
    });
  }
  if (leadId.length > 80 || text.length > 4096) {
    return res.status(400).json({
      error: 'leadId o text exceden el tamaño permitido.',
      code: 'invalid_body',
    });
  }

  const db = createSupabaseAdmin();
  if (!db) {
    return res.status(503).json({
      error: 'Supabase no está configurado en el servidor. Agrega SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en .env.local.',
      code: 'supabase_unconfigured',
    });
  }

  const whatsappReady = Boolean(readServerEnv('WHATSAPP_TOKEN') && readServerEnv('WHATSAPP_PHONE_ID'));
  const to = phoneDigits(phone);
  if (whatsappReady && to.length < 8) {
    return res.status(400).json({
      error: 'El teléfono del lead no es válido para WhatsApp Cloud API.',
      code: 'invalid_phone',
    });
  }

  let delivery: { delivered: boolean; imageSent: boolean; whatsappMessageId?: string | null } = {
    delivered: false,
    imageSent: false,
  };

  if (whatsappReady) {
    try {
      delivery = await deliverWhatsApp(to, text, imageUrl);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No se pudo entregar el mensaje a WhatsApp.';
      return res.status(502).json({ error: message, code: 'whatsapp_failed' });
    }
  }

  const id = `msg-${crypto.randomUUID()}`;
  const row = {
    id,
    lead_id: leadId,
    sender,
    body: text,
    attached_vehicle_id: vehicleId || null,
    attached_image_url: imageUrl || null,
    vision_summary: null,
  };

  const inserted = await db
    .from('messages')
    .insert(row)
    .select('id, sender, body, created_at, attached_vehicle_id, attached_image_url')
    .single();

  if (inserted.error || !inserted.data) {
    return res.status(500).json({
      error: `No se pudo guardar el mensaje: ${inserted.error?.message ?? 'respuesta vacía'}`,
      code: 'supabase_write_failed',
    });
  }

  const stored = inserted.data;
  return res.status(200).json({
    ok: true,
    delivered: delivery.delivered,
    imageSent: delivery.imageSent,
    whatsappMessageId: delivery.whatsappMessageId ?? null,
    message: {
      id: stored.id,
      sender: stored.sender,
      text: stored.body,
      timestamp: stored.created_at,
      attachedVehicleId: stored.attached_vehicle_id ?? undefined,
      attachedImageUrl: stored.attached_image_url ?? undefined,
    },
  });
}
