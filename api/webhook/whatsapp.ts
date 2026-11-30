// Webhook oficial de WhatsApp Cloud API para Apex Drive.
// GET/POST /api/webhook/whatsapp
// Los imports locales van con .js: en Vercel el archivo compilado es ESM
// y Node no resuelve rutas sin extensión. Gemini sigue en import() dentro
// del POST para que el GET de Meta no lo cargue.
import { readServerEnv } from '../_lib/env.js';
import { createSupabaseAdmin } from '../_lib/supabaseAdmin.js';

type ServerDeps = {
  readServerEnv: (name: string) => string;
  createSupabaseAdmin: () => any;
  GoogleGenAI: any;
  Type: any;
};

const MODEL = 'gemini-3-flash-preview';
const GEMINI_TIMEOUT_MS = 15_000;
const GEMINI_FALLBACK_REPLY =
  'Gracias por escribir a Apex Drive. Recibí tu mensaje y un asesor te responde en un momento.';
const MEDIA_BUCKET = 'whatsapp-media';

const DB_STAGES = ['Nuevo Lead', 'Cotizado', 'Prueba de Manejo', 'Escalado a Asesor'] as const;
type DbStage = (typeof DB_STAGES)[number];

type WaContact = { profile?: { name?: string }; wa_id?: string };
type WaMessage = {
  id?: string;
  from?: string;
  timestamp?: string;
  type?: string;
  text?: { body?: string };
  image?: { id?: string; caption?: string; mime_type?: string };
};
type WaValue = {
  messaging_product?: string;
  messages?: WaMessage[];
  contacts?: WaContact[];
  statuses?: Array<{ status?: string }>;
};

type LeadRow = {
  id: string;
  name: string;
  phone: string;
  control_mode: 'AI' | 'HUMAN';
  stage: string;
  interest_label: string;
  interest_vehicle_id: string | null;
  unread_count: number | string;
  searched_vehicle: string;
};

type StockVehicle = {
  id: string;
  brand: string;
  model: string;
  year: number;
  version: string;
  category: string;
  price_mxn: number;
  color: string;
  mileage_km: number;
  engine_label: string;
  horsepower: number;
};

type AdvisorJson = {
  reply: string;
  detected_stage: string;
  interest_vehicle_id: string | null;
  detected_budget_mxn: string | null;
  trade_in_vehicle: string | null;
  escalate_to_human: boolean;
  escalation_reason: string | null;
};

function digitsOnly(value: string): string {
  return value.replace(/\D/g, '');
}

function normalizeMexicanPhone(rawPhone: string): string {
  return rawPhone.replace(/\D/g, '').replace(/^521(\d{10})$/, '52$1');
}

function reportSupabaseError(error: unknown) {
  if (!error) return;
  console.error('[supabase] error:', JSON.stringify(error));
}

function phoneCandidates(from: string): string[] {
  const digits = digitsOnly(from);
  const values = new Set<string>([from, digits, digits ? `+${digits}` : ''].filter(Boolean));
  let national = digits.startsWith('52') ? digits.slice(2) : digits;
  if (national.startsWith('1') && national.length === 11) national = national.slice(1);
  if (national.length === 10) {
    const pretty = `+52 ${national.slice(0, 2)} ${national.slice(2, 6)} ${national.slice(6)}`;
    values.add(pretty);
    values.add(`+52${national}`);
    values.add(`52${national}`);
    values.add(`521${national}`);
    values.add(`+521${national}`);
  }
  return [...values];
}

function displayPhone(from: string): string {
  const candidates = phoneCandidates(from);
  return candidates.find((value) => value.startsWith('+52 ')) ?? (digitsOnly(from) ? `+${digitsOnly(from)}` : from);
}

function initialsFor(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = ((parts[0]?.[0] ?? 'W') + (parts[1]?.[0] ?? 'A')).toUpperCase();
  return letters.slice(0, 2);
}

function asText(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed || trimmed.toLowerCase() === 'null') return '';
  return trimmed;
}

function readPayload(req: any): WaValue | null {
  const raw = req.body;
  const body = typeof raw === 'string' ? safeJson(raw) : raw;
  if (!body || typeof body !== 'object') return null;
  const entry = (body as { entry?: Array<{ changes?: Array<{ value?: WaValue }> }> }).entry?.[0];
  return entry?.changes?.[0]?.value ?? null;
}

function safeJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function mapStage(detected: string, hasVehicle: boolean, escalate: boolean): DbStage {
  if (escalate) return 'Escalado a Asesor';
  if (detected === 'Cotizado') return 'Cotizado';
  if (detected === 'Prueba de Manejo') return 'Prueba de Manejo';
  if (detected === 'Escalado a Asesor') return 'Escalado a Asesor';
  if (detected === 'Explorando Catálogo') return hasVehicle ? 'Cotizado' : 'Nuevo Lead';
  return 'Nuevo Lead';
}

function messageStamp(message: WaMessage): string {
  const seconds = Number(message.timestamp);
  if (Number.isFinite(seconds) && seconds > 0) return new Date(seconds * 1000).toISOString();
  return new Date().toISOString();
}

async function downloadWhatsAppImage(imageId: string) {
  const token = process.env.WHATSAPP_TOKEN ?? '';
  const metaResponse = await fetch(`https://graph.facebook.com/v21.0/${imageId}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const meta = (await metaResponse.json().catch(() => null)) as {
    url?: string;
    mime_type?: string;
    error?: { message?: string };
  } | null;
  if (!metaResponse.ok || !meta?.url) {
    throw new Error(meta?.error?.message || 'WhatsApp no devolvió la URL temporal de la imagen.');
  }
  const binary = await fetch(meta.url, { headers: { Authorization: `Bearer ${token}` } });
  if (!binary.ok) throw new Error(`No se pudo descargar la imagen de WhatsApp (${binary.status}).`);
  const bytes = Buffer.from(await binary.arrayBuffer());
  const mimeType = meta.mime_type || binary.headers.get('content-type') || 'image/jpeg';
  return { bytes, mimeType: mimeType.split(';')[0] || 'image/jpeg' };
}

async function storePublicImage(
  db: any,
  leadId: string,
  messageId: string,
  bytes: Buffer,
  mimeType: string
): Promise<string | null> {
  const extension = mimeType.includes('png') ? 'png' : mimeType.includes('webp') ? 'webp' : 'jpg';
  const objectPath = `${leadId}/${messageId}.${extension}`;
  const bucket = await db.storage.getBucket(MEDIA_BUCKET);
  if (bucket.error) {
    const created = await db.storage.createBucket(MEDIA_BUCKET, { public: true });
    if (created.error && !/already exists/i.test(created.error.message)) {
      console.warn(`[webhook/whatsapp] bucket: ${created.error.message}`);
      return null;
    }
  }
  const uploaded = await db.storage.from(MEDIA_BUCKET).upload(objectPath, bytes, {
    contentType: mimeType,
    upsert: true,
  });
  if (uploaded.error) {
    console.warn(`[webhook/whatsapp] storage: ${uploaded.error.message}`);
    return null;
  }
  const { data } = db.storage.from(MEDIA_BUCKET).getPublicUrl(objectPath);
  return data.publicUrl || null;
}

async function findLead(db: any, from: string): Promise<LeadRow | null> {
  const candidates = phoneCandidates(from);
  if (candidates.length === 0) return null;
  const { data, error } = await db
    .from('leads')
    .select('id, name, phone, control_mode, stage, interest_label, interest_vehicle_id, unread_count, searched_vehicle')
    .in('phone', candidates);
  if (error) {
    reportSupabaseError(error);
    throw new Error(`lectura de lead: ${error.message}`);
  }
  return ((data ?? [])[0] as LeadRow | undefined) ?? null;
}

async function ensureLead(
  db: any,
  from: string,
  profileName: string,
  at: string,
  preexistingMessage: boolean
): Promise<LeadRow> {
  const existing = await findLead(db, from);
  if (existing) {
    const unread = Number(existing.unread_count);
    const nextUnread = preexistingMessage ? unread : Number.isFinite(unread) ? unread + 1 : 1;
    const { error } = await db
      .from('leads')
      .update({
        last_customer_message_at: at,
        unread_count: Number.isFinite(nextUnread) ? nextUnread : 1,
        updated_at: at,
        ...(preexistingMessage ? {} : { followup_sent: false }),
      })
      .eq('id', existing.id);
    if (error) {
      reportSupabaseError(error);
      throw new Error(`actualización de lead: ${error.message}`);
    }
    return { ...existing, unread_count: Number.isFinite(nextUnread) ? nextUnread : 1 };
  }

  const name = profileName || 'Prospecto WhatsApp';
  const created: LeadRow = {
    id: `lead-wa-${digitsOnly(from).slice(-10) || Date.now().toString()}`,
    name,
    phone: displayPhone(from),
    control_mode: 'AI',
    stage: 'Nuevo Lead',
    interest_label: 'Por definir',
    interest_vehicle_id: null,
    unread_count: 1,
    searched_vehicle: '',
  };
  const { error } = await db.from('leads').upsert(
    {
      id: created.id,
      name: created.name,
      phone: created.phone,
      initials: initialsFor(name),
      stage: 'Nuevo Lead',
      interest_label: 'Por definir',
      control_mode: 'AI',
      last_customer_message_at: at,
      followup_sent: false,
      unread_count: 1,
      searched_vehicle: '',
      detected_budget_mxn: '',
      trade_in_vehicle: '',
      summary_updated_at: at,
    },
    { onConflict: 'id' }
  );
  if (error) {
    reportSupabaseError(error);
    throw new Error(`alta de lead: ${error.message}`);
  }
  return created;
}

async function sendText(rawPhone: string, body: string, token: string, phoneId: string) {
  const to = normalizeMexicanPhone(rawPhone);
  const response = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
      type: 'text',
      text: { preview_url: false, body },
    }),
  });
  const responseText = await response.text();
  console.log('[whatsapp/send] response:', response.status, responseText);
  const payload = safeJson(responseText) as { error?: { message?: string } } | null;
  if (!response.ok) {
    throw new Error(payload?.error?.message || `WhatsApp Cloud API respondió ${response.status}.`);
  }
}

function gemini(deps: ServerDeps, apiKey: string) {
  return new deps.GoogleGenAI({ apiKey });
}

function fallbackAdvice(): AdvisorJson {
  return {
    reply: GEMINI_FALLBACK_REPLY,
    detected_stage: 'Nuevo Lead',
    interest_vehicle_id: null,
    detected_budget_mxn: null,
    trade_in_vehicle: null,
    escalate_to_human: false,
    escalation_reason: null,
  };
}

async function generateWithTimeout(ai: any, params: { model: string; contents: unknown; config: Record<string, unknown> }) {
  const t0 = Date.now();
  console.log('[gemini] calling model:', params.model);
  const signal = AbortSignal.timeout(GEMINI_TIMEOUT_MS);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      ai.models.generateContent({
        ...params,
        config: {
          ...params.config,
          abortSignal: signal,
          thinkingConfig: { thinkingBudget: 0 },
        },
      }),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Gemini tardó más de 15 segundos.')), GEMINI_TIMEOUT_MS);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
    console.log('[gemini] done in ms:', Date.now() - t0);
  }
}

async function analyzeVehiclePhoto(deps: ServerDeps, apiKey: string, bytes: Buffer, mimeType: string, caption: string) {
  const ai = gemini(deps, apiKey);
  const { Type } = deps;
  const response = await generateWithTimeout(ai, {
    model: MODEL,
    contents: {
      parts: [
        { inlineData: { mimeType, data: bytes.toString('base64') } },
        {
          text: [
            'Analiza esta foto enviada por un prospecto de una agencia automotriz.',
            caption ? `Mensaje que acompaña la foto: "${caption}"` : '',
            'Identifica marca, modelo, generación o año aproximado, tipo de carrocería y daños estéticos visibles para una pre-valuación de toma a cuenta.',
            'No inventes detalles que no se vean. Responde solo JSON.',
          ]
            .filter(Boolean)
            .join('\n'),
        },
      ],
    },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          brand: { type: Type.STRING },
          model: { type: Type.STRING },
          approximateYear: { type: Type.STRING },
          bodyType: { type: Type.STRING },
          aestheticDamage: { type: Type.STRING },
        },
        required: ['brand', 'model', 'approximateYear', 'bodyType', 'aestheticDamage'],
      },
    },
  });
  const parsed = safeJson(response.text ?? '') as {
    brand?: string;
    model?: string;
    approximateYear?: string;
    bodyType?: string;
    aestheticDamage?: string;
  } | null;
  if (!parsed) return '';
  return [parsed.brand, parsed.model, `(${parsed.approximateYear})`, parsed.bodyType, parsed.aestheticDamage]
    .map((part) => asText(part))
    .filter(Boolean)
    .join(' · ');
}

async function advise(input: {
  deps: ServerDeps;
  apiKey: string;
  inventory: StockVehicle[];
  history: Array<{ sender: string; body: string }>;
  inbound: string;
  visionSummary: string;
}): Promise<AdvisorJson> {
  const ai = gemini(input.deps, input.apiKey);
  const { Type } = input.deps;
  let response: { text?: string };
  try {
    response = await generateWithTimeout(ai, {
      model: MODEL,
      contents: [
      `Inventario real EN STOCK (única fuente de autos, versiones y precios): ${JSON.stringify(input.inventory)}`,
      `Últimos mensajes del lead, del más antiguo al más reciente: ${JSON.stringify(input.history)}`,
      input.visionSummary ? `Análisis de la foto recibida: ${input.visionSummary}` : '',
      `Mensaje actual del prospecto: ${input.inbound}`,
    ]
      .filter(Boolean)
      .join('\n\n'),
      config: {
      responseMimeType: 'application/json',
      systemInstruction: [
        'Eres el asesor virtual de Apex Drive y respondes por WhatsApp en español, de forma breve y natural.',
        'Prohibido inventar autos, versiones, enganches, mensualidades o precios que no estén en el JSON de inventario EN STOCK.',
        'Si preguntan por un modelo que no está en ese inventario, dilo con amabilidad y ofrece solo alternativas reales de la lista.',
        'detected_stage debe ser exactamente uno de: Nuevo Lead, Explorando Catálogo, Cotizado, Prueba de Manejo, Escalado a Asesor.',
        'interest_vehicle_id debe ser un id de ese inventario, o null si no hay uno claro.',
        'Usa null en detected_budget_mxn, trade_in_vehicle y escalation_reason cuando no apliquen.',
        'escalate_to_human es true si piden hablar con una persona, agendar prueba de manejo, negociar enganche o financiamiento, o si la toma a cuenta necesita que un asesor la valúe.',
        'Si escalate_to_human es true, reply debe avisar que un asesor humano continúa la conversación.',
      ].join(' '),
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          reply: { type: Type.STRING },
          detected_stage: { type: Type.STRING },
          interest_vehicle_id: { type: Type.STRING },
          detected_budget_mxn: { type: Type.STRING },
          trade_in_vehicle: { type: Type.STRING },
          escalate_to_human: { type: Type.BOOLEAN },
          escalation_reason: { type: Type.STRING },
        },
        required: ['reply', 'detected_stage', 'escalate_to_human'],
      },
      },
    });
  } catch (err) {
    console.warn(`[gemini] fallback: ${err instanceof Error ? err.message : String(err)}`);
    return fallbackAdvice();
  }
  const parsed = safeJson(response.text ?? '') as Partial<AdvisorJson> | null;
  const reply = asText(parsed?.reply);
  if (!reply) return fallbackAdvice();
  return {
    reply,
    detected_stage: asText(parsed?.detected_stage) || 'Nuevo Lead',
    interest_vehicle_id: asText(parsed?.interest_vehicle_id) || null,
    detected_budget_mxn: asText(parsed?.detected_budget_mxn) || null,
    trade_in_vehicle: asText(parsed?.trade_in_vehicle) || null,
    escalate_to_human: Boolean(parsed?.escalate_to_human),
    escalation_reason: asText(parsed?.escalation_reason) || null,
  };
}

async function processIncoming(db: any, value: WaValue, deps: ServerDeps) {
  const message = value.messages?.[0];
  if (!message?.id || !message.from) return;
  const at = messageStamp(message);
  const profileName = asText(value.contacts?.[0]?.profile?.name);
  const caption = asText(message.image?.caption);
  const textBody = asText(message.text?.body);
  const inboundText = textBody || caption || (message.image?.id ? 'Foto de vehículo recibida para evaluación.' : '');
  if (!inboundText) return;

  const replyId = `reply-${message.id}`;
  const alreadyReplied = await db.from('messages').select('id').eq('id', replyId).maybeSingle();
  if (alreadyReplied.error) {
    reportSupabaseError(alreadyReplied.error);
    throw new Error(alreadyReplied.error.message);
  }
  if (alreadyReplied.data) return;

  const existing = await db.from('messages').select('id, vision_summary').eq('id', message.id).maybeSingle();
  if (existing.error) {
    reportSupabaseError(existing.error);
    throw new Error(existing.error.message);
  }
  const preexisting = Boolean(existing.data);

  const token = deps.readServerEnv('WHATSAPP_TOKEN');
  let imageUrl: string | null = null;
  let imageBytes: Buffer | null = null;
  let imageMime = 'image/jpeg';
  const lead = await ensureLead(db, message.from, profileName, at, preexisting);
  if (message.type === 'image' && message.image?.id) {
    try {
      const downloaded = await downloadWhatsAppImage(message.image.id);
      imageBytes = downloaded.bytes;
      imageMime = message.image.mime_type || downloaded.mimeType;
      imageUrl = await storePublicImage(db, lead.id, message.id, imageBytes, imageMime);
    } catch (err) {
      console.warn(`[webhook/whatsapp] imagen: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  if (!existing.data) {
    const inserted = await db.from('messages').upsert(
      {
        id: message.id,
        lead_id: lead.id,
        sender: 'customer',
        body: inboundText,
        created_at: at,
        attached_vehicle_id: null,
        attached_image_url: imageUrl,
        vision_summary: null,
      },
      { onConflict: 'id' }
    );
    if (inserted.error) {
      reportSupabaseError(inserted.error);
      throw new Error(`alta de mensaje: ${inserted.error.message}`);
    }
  }

  // Un reintento de Meta puede llegar después de pasar el lead a HUMAN.
  // Solo ahí se continúa, para no dejar al cliente sin la respuesta ya generada.
  if (lead.control_mode === 'HUMAN' && !preexisting) return;

  const apiKey = deps.readServerEnv('GEMINI_API_KEY');
  const phoneId = deps.readServerEnv('WHATSAPP_PHONE_ID');
  if (!apiKey || !token || !phoneId) {
    throw new Error('Faltan GEMINI_API_KEY, WHATSAPP_TOKEN o WHATSAPP_PHONE_ID en el servidor.');
  }

  let visionSummary = asText(existing.data?.vision_summary);
  if (imageBytes && !visionSummary) {
    try {
      visionSummary = await analyzeVehiclePhoto(deps, apiKey, imageBytes, imageMime, asText(message.image?.caption) || textBody);
      if (visionSummary) {
        const visionUpdate = await db
          .from('messages')
          .update({ vision_summary: visionSummary, attached_image_url: imageUrl })
          .eq('id', message.id);
        if (visionUpdate.error) reportSupabaseError(visionUpdate.error);
      }
    } catch (err) {
      console.warn(`[webhook/whatsapp] visión: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  const stock = await db
    .from('vehicles')
    .select('id, brand, model, year, version, category, price_mxn, color, mileage_km, engine_label, horsepower')
    .eq('status', 'EN STOCK');
  if (stock.error) {
    reportSupabaseError(stock.error);
    throw new Error(`inventario: ${stock.error.message}`);
  }
  const inventory = (stock.data ?? []) as StockVehicle[];

  const historyQuery = await db
    .from('messages')
    .select('sender, body, created_at')
    .eq('lead_id', lead.id)
    .order('created_at', { ascending: false })
    .limit(10);
  if (historyQuery.error) {
    reportSupabaseError(historyQuery.error);
    throw new Error(`historial: ${historyQuery.error.message}`);
  }
  const history = [...(historyQuery.data ?? [])].reverse().map((row) => ({
    sender: String(row.sender),
    body: String(row.body),
  }));

  const decision = await advise({
    deps,
    apiKey,
    inventory,
    history,
    inbound: inboundText,
    visionSummary,
  });
  const matched = inventory.find((vehicle) => vehicle.id === decision.interest_vehicle_id) ?? null;
  const stage = mapStage(decision.detected_stage, Boolean(matched), decision.escalate_to_human);
  const interestLabel = matched
    ? `${matched.brand} ${matched.model} ${matched.year}`
    : lead.interest_label || 'Por definir';

  await sendText(message.from, decision.reply, token, phoneId);
  const savedReply = await db.from('messages').upsert(
    {
      id: replyId,
      lead_id: lead.id,
      sender: 'ai',
      body: decision.reply,
      created_at: new Date().toISOString(),
      attached_vehicle_id: matched?.id ?? null,
      attached_image_url: null,
      vision_summary: null,
    },
    { onConflict: 'id' }
  );
  if (savedReply.error) {
    reportSupabaseError(savedReply.error);
    throw new Error(`alta de respuesta: ${savedReply.error.message}`);
  }

  const leadUpdate = await db
    .from('leads')
    .update({
      stage,
      interest_vehicle_id: matched?.id ?? null,
      interest_label: interestLabel,
      detected_budget_mxn: decision.detected_budget_mxn ?? '',
      trade_in_vehicle: decision.trade_in_vehicle ?? '',
      escalation_reason: decision.escalate_to_human ? decision.escalation_reason : null,
      searched_vehicle: matched ? `${interestLabel} (${matched.version})` : lead.searched_vehicle,
      summary_updated_at: new Date().toISOString(),
      control_mode: decision.escalate_to_human ? 'HUMAN' : 'AI',
    })
    .eq('id', lead.id);
  if (leadUpdate.error) {
    reportSupabaseError(leadUpdate.error);
    throw new Error(`cierre de lead: ${leadUpdate.error.message}`);
  }
}

export default async function handler(req: any, res: any) {
  if (req.method === 'GET') {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    if (mode === 'subscribe' && token === process.env.WHATSAPP_VERIFY_TOKEN) {
      return res.status(200).send(req.query['hub.challenge']);
    }
    return res.status(403).end();
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Método no permitido.' });
  }

  try {
    const value = readPayload(req);
    const messages = value?.messages ?? [];
    if (!value || messages.length === 0) return res.status(200).json({ ok: true });

    const genai = await import('@google/genai');
    const deps: ServerDeps = {
      readServerEnv,
      createSupabaseAdmin,
      GoogleGenAI: genai.GoogleGenAI,
      Type: genai.Type,
    };
    const db = deps.createSupabaseAdmin();
    if (!db) {
      return res.status(500).json({ error: 'Supabase no está configurado en el servidor.' });
    }
    await processIncoming(db, value, deps);
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('[webhook/whatsapp]', err instanceof Error ? err.message : err);
    return res.status(500).json({ error: 'No se pudo procesar el webhook de WhatsApp.' });
  }
}
