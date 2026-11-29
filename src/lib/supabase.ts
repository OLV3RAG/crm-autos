import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  BotControlMode,
  ChatMessage,
  FunnelStage,
  Lead,
  Vehicle,
  VehicleCategory,
  VehicleStatus,
} from '../types';

const PLACEHOLDER_MARKERS = ['MY_SUPABASE', 'YOUR_SUPABASE', 'TU_PROYECTO', 'REEMPLAZA', 'YOUR-PROJECT'];

function readEnv(name: 'VITE_SUPABASE_URL' | 'VITE_SUPABASE_ANON_KEY'): string {
  const value = import.meta.env[name];
  return typeof value === 'string' ? value.trim() : '';
}

function looksConfigured(url: string, anonKey: string): boolean {
  if (!url.startsWith('https://') || anonKey.length < 20) return false;
  const haystack = `${url} ${anonKey}`.toUpperCase();
  return !PLACEHOLDER_MARKERS.some((marker) => haystack.includes(marker));
}

export const supabaseUrl = readEnv('VITE_SUPABASE_URL');
export const supabaseAnonKey = readEnv('VITE_SUPABASE_ANON_KEY');

/** False when the Vite env vars are missing or still placeholders. The UI then stays on the in-memory demo. */
export const isSupabaseConfigured = looksConfigured(supabaseUrl, supabaseAnonKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    })
  : null;

export type DbMode = 'local' | 'live';

export const dbMode: DbMode = isSupabaseConfigured ? 'live' : 'local';

export type VehicleRow = {
  id: string;
  brand: string;
  model: string;
  year: number;
  version: string;
  vin: string;
  category: string;
  status: string;
  price_mxn: number | string;
  horsepower: number | string;
  torque_nm: number | string;
  engine_label: string;
  mileage_km: number | string;
  fuel_economy_kml: number | string;
  transmission: string;
  drivetrain: string;
  color: string;
  image_url: string;
  created_at?: string;
  updated_at?: string;
};

export type LeadRow = {
  id: string;
  name: string;
  phone: string;
  initials: string;
  stage: string;
  interest_vehicle_id: string | null;
  interest_label: string;
  control_mode: string;
  last_customer_message_at: string;
  unread_count: number | string;
  searched_vehicle: string;
  detected_budget_mxn: string;
  trade_in_vehicle: string;
  escalation_reason: string | null;
  summary_updated_at: string;
  created_at?: string;
  updated_at?: string;
};

export type MessageRow = {
  id: string;
  lead_id: string;
  sender: string;
  body: string;
  created_at: string;
  attached_vehicle_id: string | null;
  attached_image_url: string | null;
  vision_summary: string | null;
};

export type RowChange<T> = {
  eventType: 'INSERT' | 'UPDATE' | 'DELETE' | string;
  new: T;
  old: Partial<T>;
};

export type CatalogSnapshot = {
  vehicles: Vehicle[];
  leads: Lead[];
  vehicleCreatedAt: Record<string, number>;
  leadCreatedAt: Record<string, number>;
};

const VEHICLE_CATEGORIES = new Set<VehicleCategory>(['Deportivo', 'Sedán', 'SUV', 'Pickup']);
const VEHICLE_STATUSES = new Set<VehicleStatus>(['EN STOCK', 'APARTADO', 'VENDIDO']);
const FUNNEL_STAGES = new Set<FunnelStage>([
  'Nuevo Lead',
  'Cotizado',
  'Prueba de Manejo',
  'Escalado a Asesor',
]);
const CONTROL_MODES = new Set<BotControlMode>(['AI', 'HUMAN']);
const SENDERS = new Set<ChatMessage['sender']>(['customer', 'ai', 'agent', 'system']);

function asNumber(value: unknown, fallback = 0): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function parseTimestamp(value: string | null | undefined): number {
  if (!value) return 0;
  const n = Date.parse(value);
  return Number.isNaN(n) ? 0 : n;
}

export function sortByCreatedAtDesc<T extends { id: string }>(
  items: T[],
  createdAt: ReadonlyMap<string, number> | Record<string, number>
): T[] {
  const stamp = (id: string) => {
    if (createdAt instanceof Map) return createdAt.get(id) ?? 0;
    return (createdAt as Record<string, number>)[id] ?? 0;
  };
  return [...items].sort((a, b) => {
    const delta = stamp(b.id) - stamp(a.id);
    if (delta !== 0) return delta;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

export function sortMessages(messages: ChatMessage[]): ChatMessage[] {
  return [...messages].sort((a, b) => parseTimestamp(a.timestamp) - parseTimestamp(b.timestamp));
}

export function vehicleFromRow(row: Partial<VehicleRow> | null | undefined): Vehicle | null {
  if (!row?.id || !row.brand || !row.model || !row.vin || !row.image_url) return null;
  if (!VEHICLE_CATEGORIES.has(row.category as VehicleCategory)) return null;
  if (!VEHICLE_STATUSES.has(row.status as VehicleStatus)) return null;
  return {
    id: row.id,
    brand: row.brand,
    model: row.model,
    year: asNumber(row.year),
    version: row.version ?? '',
    vin: row.vin,
    category: row.category as VehicleCategory,
    status: row.status as VehicleStatus,
    priceMXN: asNumber(row.price_mxn),
    horsepower: asNumber(row.horsepower),
    torqueNm: asNumber(row.torque_nm),
    engineLabel: row.engine_label ?? '',
    mileageKm: asNumber(row.mileage_km),
    fuelEconomyKmL: asNumber(row.fuel_economy_kml),
    transmission: row.transmission ?? '',
    drivetrain: row.drivetrain ?? '',
    color: row.color ?? '',
    imageUrl: row.image_url,
  };
}

export function vehicleToColumns(vehicle: Vehicle) {
  return {
    brand: vehicle.brand,
    model: vehicle.model,
    year: vehicle.year,
    version: vehicle.version,
    vin: vehicle.vin,
    category: vehicle.category,
    status: vehicle.status,
    price_mxn: vehicle.priceMXN,
    horsepower: vehicle.horsepower,
    torque_nm: vehicle.torqueNm,
    engine_label: vehicle.engineLabel,
    mileage_km: vehicle.mileageKm,
    fuel_economy_kml: vehicle.fuelEconomyKmL,
    transmission: vehicle.transmission,
    drivetrain: vehicle.drivetrain,
    color: vehicle.color,
    image_url: vehicle.imageUrl,
  };
}

export function messageFromRow(row: Partial<MessageRow> | null | undefined): ChatMessage | null {
  if (!row?.id || !row.lead_id || !row.body || !row.created_at) return null;
  if (!SENDERS.has(row.sender as ChatMessage['sender'])) return null;
  const message: ChatMessage = {
    id: row.id,
    sender: row.sender as ChatMessage['sender'],
    text: row.body,
    timestamp: row.created_at,
  };
  if (row.attached_vehicle_id) message.attachedVehicleId = row.attached_vehicle_id;
  if (row.attached_image_url) message.attachedImageUrl = row.attached_image_url;
  if (row.vision_summary) message.visionSummary = row.vision_summary;
  return message;
}

export function messageToRow(leadId: string, message: ChatMessage): MessageRow {
  return {
    id: message.id,
    lead_id: leadId,
    sender: message.sender,
    body: message.text,
    created_at: message.timestamp,
    attached_vehicle_id: message.attachedVehicleId ?? null,
    attached_image_url: message.attachedImageUrl ?? null,
    vision_summary: message.visionSummary ?? null,
  };
}

export function leadFromRow(row: Partial<LeadRow> | null | undefined, messages: ChatMessage[]): Lead | null {
  if (!row?.id || !row.name || !row.phone) return null;
  if (!FUNNEL_STAGES.has(row.stage as FunnelStage)) return null;
  if (!CONTROL_MODES.has(row.control_mode as BotControlMode)) return null;
  const lastCustomerMessageAt = row.last_customer_message_at ?? new Date(0).toISOString();
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    initials: row.initials ?? '',
    stage: row.stage as FunnelStage,
    interestVehicleId: row.interest_vehicle_id ?? undefined,
    interestLabel: row.interest_label ?? '',
    controlMode: row.control_mode as BotControlMode,
    lastCustomerMessageAt,
    unreadCount: asNumber(row.unread_count),
    summary: {
      searchedVehicle: row.searched_vehicle ?? '',
      detectedBudgetMXN: row.detected_budget_mxn ?? '',
      tradeInVehicle: row.trade_in_vehicle ?? '',
      escalationReason: row.escalation_reason ?? undefined,
      updatedAt: row.summary_updated_at ?? lastCustomerMessageAt,
    },
    messages,
  };
}

export function leadToColumns(lead: Lead) {
  return {
    name: lead.name,
    phone: lead.phone,
    initials: lead.initials,
    stage: lead.stage,
    interest_vehicle_id: lead.interestVehicleId ?? null,
    interest_label: lead.interestLabel,
    control_mode: lead.controlMode,
    last_customer_message_at: lead.lastCustomerMessageAt,
    unread_count: lead.unreadCount,
    searched_vehicle: lead.summary.searchedVehicle,
    detected_budget_mxn: lead.summary.detectedBudgetMXN,
    trade_in_vehicle: lead.summary.tradeInVehicle,
    escalation_reason: lead.summary.escalationReason ?? null,
    summary_updated_at: lead.summary.updatedAt,
  };
}

export function mergeVehicles(server: Vehicle[], local: Vehicle[], dirtyIds: ReadonlySet<string>): Vehicle[] {
  const map = new Map(server.map((vehicle) => [vehicle.id, vehicle]));
  for (const vehicle of local) {
    if (!map.has(vehicle.id) || dirtyIds.has(vehicle.id)) {
      map.set(vehicle.id, vehicle);
    }
  }
  return [...map.values()];
}

export function mergeLeads(server: Lead[], local: Lead[], dirtyIds: ReadonlySet<string>): Lead[] {
  const map = new Map(server.map((lead) => [lead.id, lead]));
  for (const lead of local) {
    const previous = map.get(lead.id);
    if (!previous) {
      map.set(lead.id, lead);
      continue;
    }
    const dirty = dirtyIds.has(lead.id);
    const messages = new Map<string, ChatMessage>();
    for (const message of previous.messages) messages.set(message.id, message);
    for (const message of lead.messages) {
      if (dirty || !messages.has(message.id)) messages.set(message.id, message);
    }
    map.set(lead.id, {
      ...(dirty ? { ...previous, ...lead } : previous),
      messages: sortMessages([...messages.values()]),
    });
  }
  return [...map.values()];
}

export function assembleCatalog(
  vehicleRows: VehicleRow[],
  leadRows: LeadRow[],
  messageRows: MessageRow[]
): CatalogSnapshot {
  const messagesByLead = new Map<string, ChatMessage[]>();
  for (const row of messageRows) {
    const message = messageFromRow(row);
    if (!message) continue;
    const bucket = messagesByLead.get(row.lead_id) ?? [];
    bucket.push(message);
    messagesByLead.set(row.lead_id, bucket);
  }

  const vehicleCreatedAt: Record<string, number> = {};
  const vehicles: Vehicle[] = [];
  for (const row of vehicleRows) {
    const vehicle = vehicleFromRow(row);
    if (!vehicle) continue;
    vehicles.push(vehicle);
    vehicleCreatedAt[vehicle.id] = parseTimestamp(row.created_at);
  }

  const leadCreatedAt: Record<string, number> = {};
  const leads: Lead[] = [];
  for (const row of leadRows) {
    const lead = leadFromRow(row, sortMessages(messagesByLead.get(row.id) ?? []));
    if (!lead) continue;
    leads.push(lead);
    leadCreatedAt[lead.id] = parseTimestamp(row.created_at);
  }

  return {
    vehicles: sortByCreatedAtDesc(vehicles, vehicleCreatedAt),
    leads: sortByCreatedAtDesc(leads, leadCreatedAt),
    vehicleCreatedAt,
    leadCreatedAt,
  };
}

function requireClient(): SupabaseClient {
  if (!supabase) {
    throw new Error('Supabase no está configurado');
  }
  return supabase;
}

function unwrap(error: { message: string } | null, action: string) {
  if (error) throw new Error(`${action}: ${error.message}`);
}

export async function fetchCatalog(): Promise<CatalogSnapshot | null> {
  if (!supabase) return null;
  const [vehiclesRes, leadsRes, messagesRes] = await Promise.all([
    supabase.from('vehicles').select('*'),
    supabase.from('leads').select('*'),
    supabase.from('messages').select('*'),
  ]);
  const error = vehiclesRes.error ?? leadsRes.error ?? messagesRes.error;
  if (error) {
    console.warn(`[apex-drive] lectura: ${error.message}`);
    return null;
  }
  return assembleCatalog(
    (vehiclesRes.data ?? []) as VehicleRow[],
    (leadsRes.data ?? []) as LeadRow[],
    (messagesRes.data ?? []) as MessageRow[]
  );
}

export async function insertVehicleRecord(vehicle: Vehicle, createdAtMs: number): Promise<void> {
  const db = requireClient();
  const stamp = new Date(createdAtMs).toISOString();
  const { error } = await db.from('vehicles').insert({
    id: vehicle.id,
    ...vehicleToColumns(vehicle),
    created_at: stamp,
    updated_at: stamp,
  });
  unwrap(error, `alta ${vehicle.id}`);
}

export async function updateVehicleRecord(vehicle: Vehicle): Promise<void> {
  const db = requireClient();
  const { error } = await db
    .from('vehicles')
    .update({ ...vehicleToColumns(vehicle), updated_at: new Date().toISOString() })
    .eq('id', vehicle.id);
  unwrap(error, `vehículo ${vehicle.id}`);
}

export async function updateVehicleStatusRecord(id: string, status: VehicleStatus): Promise<void> {
  const db = requireClient();
  const { error } = await db
    .from('vehicles')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', id);
  unwrap(error, `estatus ${id}`);
}

export async function insertLeadRecord(lead: Lead, createdAtMs: number): Promise<void> {
  const db = requireClient();
  const stamp = new Date(createdAtMs).toISOString();
  const { error } = await db.from('leads').insert({
    id: lead.id,
    ...leadToColumns(lead),
    created_at: stamp,
    updated_at: stamp,
  });
  unwrap(error, `alta lead ${lead.id}`);
}

export async function updateLeadFields(id: string, fields: Partial<LeadRow>): Promise<void> {
  const db = requireClient();
  const { error } = await db
    .from('leads')
    .update({ ...fields, updated_at: new Date().toISOString() })
    .eq('id', id);
  unwrap(error, `lead ${id}`);
}

export async function insertMessageRecord(leadId: string, message: ChatMessage): Promise<void> {
  const db = requireClient();
  const { error } = await db.from('messages').insert(messageToRow(leadId, message));
  unwrap(error, `mensaje ${message.id}`);
}

export async function replaceDemoCatalog(input: {
  vehicles: Array<{ vehicle: Vehicle; createdAtMs: number }>;
  leads: Array<{ lead: Lead; createdAtMs: number }>;
}): Promise<void> {
  const db = requireClient();
  const deletedMessages = await db.from('messages').delete().neq('id', '');
  unwrap(deletedMessages.error, 'limpiar mensajes');
  const deletedLeads = await db.from('leads').delete().neq('id', '');
  unwrap(deletedLeads.error, 'limpiar leads');
  const deletedVehicles = await db.from('vehicles').delete().neq('id', '');
  unwrap(deletedVehicles.error, 'limpiar inventario');

  const vehicleRows = input.vehicles.map(({ vehicle, createdAtMs }) => {
    const stamp = new Date(createdAtMs).toISOString();
    return { id: vehicle.id, ...vehicleToColumns(vehicle), created_at: stamp, updated_at: stamp };
  });
  const insertedVehicles = await db.from('vehicles').insert(vehicleRows);
  unwrap(insertedVehicles.error, 'restaurar inventario');

  const leadRows = input.leads.map(({ lead, createdAtMs }) => {
    const stamp = new Date(createdAtMs).toISOString();
    return { id: lead.id, ...leadToColumns(lead), created_at: stamp, updated_at: stamp };
  });
  const insertedLeads = await db.from('leads').insert(leadRows);
  unwrap(insertedLeads.error, 'restaurar leads');

  const messageRows = input.leads.flatMap(({ lead }) => lead.messages.map((message) => messageToRow(lead.id, message)));
  if (messageRows.length > 0) {
    const insertedMessages = await db.from('messages').insert(messageRows);
    unwrap(insertedMessages.error, 'restaurar mensajes');
  }
}

export function subscribeCatalog(handlers: {
  onVehicle: (change: RowChange<VehicleRow>) => void;
  onLead: (change: RowChange<LeadRow>) => void;
  onMessage: (change: RowChange<MessageRow>) => void;
}): () => void {
  const db = requireClient();
  const channel = db
    .channel(`apex-drive-db-${Math.random().toString(36).slice(2, 8)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'vehicles' }, (payload) => {
      handlers.onVehicle({
        eventType: payload.eventType,
        new: payload.new as VehicleRow,
        old: payload.old as Partial<VehicleRow>,
      });
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'leads' }, (payload) => {
      handlers.onLead({
        eventType: payload.eventType,
        new: payload.new as LeadRow,
        old: payload.old as Partial<LeadRow>,
      });
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, (payload) => {
      handlers.onMessage({
        eventType: payload.eventType,
        new: payload.new as MessageRow,
        old: payload.old as Partial<MessageRow>,
      });
    })
    .subscribe((status) => {
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        console.warn(`[apex-drive] realtime ${status}`);
      }
    });

  return () => {
    void db.removeChannel(channel);
  };
}
