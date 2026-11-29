import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { INITIAL_LEADS, INITIAL_SETTINGS, INITIAL_VEHICLES } from '../data/seedData';
import {
  dbMode,
  fetchCatalog,
  insertLeadRecord,
  insertMessageRecord,
  insertVehicleRecord,
  isSupabaseConfigured,
  leadFromRow,
  mergeLeads,
  mergeVehicles,
  messageFromRow,
  replaceDemoCatalog,
  sortByCreatedAtDesc,
  sortMessages,
  subscribeCatalog,
  updateLeadFields,
  updateVehicleRecord,
  updateVehicleStatusRecord,
  vehicleFromRow,
  type CatalogSnapshot,
  type DbMode,
  type LeadRow,
  type MessageRow,
  type RowChange,
  type VehicleRow,
} from '../lib/supabase';
import type {
  BotControlMode,
  ChatMessage,
  ExecutiveSummary,
  FunnelStage,
  Lead,
  ProductionSettings,
  Vehicle,
  VehicleStatus,
} from '../types';
import { formatVehicleWhatsAppCard } from '../utils/inventorySearch';
import { dispatchWhatsAppMessage } from '../lib/whatsappDispatch';

const STORAGE_KEY = 'apex_drive_state_v1';

interface PersistedState {
  vehicles: Vehicle[];
  leads: Lead[];
  settings: ProductionSettings;
}

interface AppContextValue {
  vehicles: Vehicle[];
  leads: Lead[];
  settings: ProductionSettings;
  dbMode: DbMode;
  catalogStatus: 'loading' | 'ready';
  selectedVehicleId: string;
  selectedLeadId: string;
  setSelectedVehicleId: (id: string) => void;
  setSelectedLeadId: (id: string) => void;
  addVehicle: (vehicle: Omit<Vehicle, 'id'>) => Vehicle;
  updateVehicle: (vehicle: Vehicle) => void;
  setVehicleStatus: (vehicleId: string, status: VehicleStatus) => void;
  sendVehicleToLead: (vehicleId: string, leadId: string) => Promise<void>;
  sendAdvisorMessage: (leadId: string, text: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  addMessageToLead: (
    leadId: string,
    msg: Omit<ChatMessage, 'id' | 'timestamp'> & { id?: string; timestamp?: string; persist?: boolean }
  ) => void;
  toggleLeadControlMode: (leadId: string, mode: BotControlMode) => void;
  updateLeadStage: (leadId: string, stage: FunnelStage) => void;
  updateLeadFromAI: (
    leadId: string,
    patch: {
      stage?: FunnelStage;
      controlMode?: BotControlMode;
      interestVehicleId?: string;
      interestLabel?: string;
      summary?: Partial<ExecutiveSummary>;
    }
  ) => void;
  triggerFollowUpTemplate: (leadId: string) => void;
  createLead: (name: string, phone: string, interestVehicleId?: string) => Lead;
  updateSettings: (next: ProductionSettings) => void;
  resetDemoData: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function loadSettings(): ProductionSettings {
  if (typeof window === 'undefined') return INITIAL_SETTINGS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return INITIAL_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    return parsed.settings ? { ...INITIAL_SETTINGS, ...parsed.settings } : INITIAL_SETTINGS;
  } catch {
    return INITIAL_SETTINGS;
  }
}

function loadInitialState(): PersistedState {
  const settings = loadSettings();
  if (isSupabaseConfigured || typeof window === 'undefined') {
    if (isSupabaseConfigured) {
      return { vehicles: [], leads: [], settings };
    }
    return { vehicles: INITIAL_VEHICLES, leads: INITIAL_LEADS, settings };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { vehicles: INITIAL_VEHICLES, leads: INITIAL_LEADS, settings };
    }
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    return {
      vehicles: Array.isArray(parsed.vehicles) && parsed.vehicles.length > 0 ? parsed.vehicles : INITIAL_VEHICLES,
      leads: Array.isArray(parsed.leads) && parsed.leads.length > 0 ? parsed.leads : INITIAL_LEADS,
      settings,
    };
  } catch {
    return { vehicles: INITIAL_VEHICLES, leads: INITIAL_LEADS, settings };
  }
}

function createWriteQueue() {
  let epoch = 0;
  const chains = new Map<string, Promise<void>>();
  return {
    run(key: string, task: () => Promise<void>) {
      if (!isSupabaseConfigured) return;
      const ticket = epoch;
      const prev = chains.get(key) ?? Promise.resolve();
      const next = prev
        .catch(() => undefined)
        .then(async () => {
          if (ticket !== epoch) return;
          await task();
        })
        .catch((err: unknown) => {
          const message = err instanceof Error ? err.message : String(err);
          console.warn(`[apex-drive] ${message}`);
        });
      chains.set(key, next);
      return next;
    },
    tail(key: string) {
      return chains.get(key) ?? Promise.resolve();
    },
    invalidate() {
      epoch += 1;
      chains.clear();
    },
  };
}

function rememberStamps(target: Map<string, number>, source: Record<string, number>) {
  for (const [id, stamp] of Object.entries(source)) {
    target.set(id, stamp);
  }
}

export function AppStoreProvider({ children }: { children: React.ReactNode }) {
  const initial = useMemo(() => loadInitialState(), []);
  const [vehicles, setVehicles] = useState<Vehicle[]>(initial.vehicles);
  const [leads, setLeads] = useState<Lead[]>(initial.leads);
  const [settings, setSettings] = useState<ProductionSettings>(initial.settings);
  const [catalogStatus, setCatalogStatus] = useState<'loading' | 'ready'>(
    isSupabaseConfigured ? 'loading' : 'ready'
  );
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>(
    isSupabaseConfigured ? '' : (initial.vehicles[0]?.id ?? '')
  );
  const [selectedLeadId, setSelectedLeadId] = useState<string>(
    isSupabaseConfigured ? '' : (initial.leads[0]?.id ?? '')
  );

  const vehiclesMirror = useRef<Vehicle[]>(initial.vehicles);
  const leadsMirror = useRef<Lead[]>(initial.leads);
  const vehicleCreatedAt = useRef(new Map<string, number>());
  const leadCreatedAt = useRef(new Map<string, number>());
  const dirtyVehicleIds = useRef(new Set<string>());
  const dirtyLeadIds = useRef(new Set<string>());
  const orphanMessages = useRef(new Map<string, ChatMessage[]>());
  const hydrated = useRef(!isSupabaseConfigured);
  const ignoreRealtime = useRef(false);
  const queueRef = useRef<ReturnType<typeof createWriteQueue> | null>(null);
  if (!queueRef.current) queueRef.current = createWriteQueue();
  const enqueue = queueRef.current;

  const commitVehicles = (updater: (prev: Vehicle[]) => Vehicle[]) => {
    const next = updater(vehiclesMirror.current);
    vehiclesMirror.current = next;
    setVehicles(next);
    return next;
  };

  const commitLeads = (updater: (prev: Lead[]) => Lead[]) => {
    const next = updater(leadsMirror.current);
    leadsMirror.current = next;
    setLeads(next);
    return next;
  };

  const touchVehicle = (id: string) => {
    if (!hydrated.current) dirtyVehicleIds.current.add(id);
  };

  const touchLead = (id: string) => {
    if (!hydrated.current) dirtyLeadIds.current.add(id);
  };

  const takeOrphans = (leadId: string) => {
    const extra = orphanMessages.current.get(leadId) ?? [];
    orphanMessages.current.delete(leadId);
    return extra;
  };

  const applySnapshot = (snapshot: CatalogSnapshot, mode: 'merge' | 'replace') => {
    if (mode === 'replace') {
      vehicleCreatedAt.current = new Map(Object.entries(snapshot.vehicleCreatedAt));
      leadCreatedAt.current = new Map(Object.entries(snapshot.leadCreatedAt));
      commitVehicles(() => snapshot.vehicles);
      commitLeads(() => snapshot.leads);
    } else {
      rememberStamps(vehicleCreatedAt.current, snapshot.vehicleCreatedAt);
      rememberStamps(leadCreatedAt.current, snapshot.leadCreatedAt);
      const mergedVehicles = sortByCreatedAtDesc(
        mergeVehicles(snapshot.vehicles, vehiclesMirror.current, dirtyVehicleIds.current),
        vehicleCreatedAt.current
      );
      let mergedLeads = mergeLeads(snapshot.leads, leadsMirror.current, dirtyLeadIds.current).map((lead) => {
        const extra = takeOrphans(lead.id);
        if (extra.length === 0) return lead;
        const byId = new Map(lead.messages.map((message) => [message.id, message]));
        for (const message of extra) {
          if (!byId.has(message.id)) byId.set(message.id, message);
        }
        return { ...lead, messages: sortMessages([...byId.values()]) };
      });
      mergedLeads = sortByCreatedAtDesc(mergedLeads, leadCreatedAt.current);
      commitVehicles(() => mergedVehicles);
      commitLeads(() => mergedLeads);
      dirtyVehicleIds.current.clear();
      dirtyLeadIds.current.clear();
    }

    setSelectedVehicleId((current) => {
      const list = vehiclesMirror.current;
      if (current && list.some((vehicle) => vehicle.id === current)) return current;
      return list[0]?.id ?? '';
    });
    setSelectedLeadId((current) => {
      const list = leadsMirror.current;
      if (current && list.some((lead) => lead.id === current)) return current;
      return list[0]?.id ?? '';
    });
  };

  const applyVehicle = (change: RowChange<VehicleRow>) => {
    if (ignoreRealtime.current) return;
    if (change.eventType === 'DELETE') {
      const id = change.old.id;
      if (!id) return;
      vehicleCreatedAt.current.delete(id);
      const next = commitVehicles((prev) => prev.filter((vehicle) => vehicle.id !== id));
      setSelectedVehicleId((current) => (current === id ? (next[0]?.id ?? '') : current));
      return;
    }
    if (change.eventType !== 'INSERT' && change.eventType !== 'UPDATE') return;
    const vehicle = vehicleFromRow(change.new);
    if (!vehicle) return;
    const stamp = Date.parse(change.new.created_at ?? '');
    if (!Number.isNaN(stamp) && stamp > 0) vehicleCreatedAt.current.set(vehicle.id, stamp);
    commitVehicles((prev) => {
      const index = prev.findIndex((item) => item.id === vehicle.id);
      if (index >= 0) {
        if (change.eventType === 'INSERT') return prev;
        const next = prev.slice();
        next[index] = vehicle;
        return next;
      }
      return sortByCreatedAtDesc([vehicle, ...prev], vehicleCreatedAt.current);
    });
  };

  const applyLead = (change: RowChange<LeadRow>) => {
    if (ignoreRealtime.current) return;
    if (change.eventType === 'DELETE') {
      const id = change.old.id;
      if (!id) return;
      leadCreatedAt.current.delete(id);
      const next = commitLeads((prev) => prev.filter((lead) => lead.id !== id));
      setSelectedLeadId((current) => (current === id ? (next[0]?.id ?? '') : current));
      return;
    }
    if (change.eventType !== 'INSERT' && change.eventType !== 'UPDATE') return;
    const incoming = leadFromRow(change.new, []);
    if (!incoming) return;
    const stamp = Date.parse(change.new.created_at ?? '');
    if (!Number.isNaN(stamp) && stamp > 0) leadCreatedAt.current.set(incoming.id, stamp);
    commitLeads((prev) => {
      const index = prev.findIndex((lead) => lead.id === incoming.id);
      if (index >= 0) {
        if (change.eventType === 'INSERT') return prev;
        const next = prev.slice();
        next[index] = { ...prev[index], ...incoming, messages: prev[index].messages };
        return next;
      }
      const created = { ...incoming, messages: sortMessages(takeOrphans(incoming.id)) };
      return sortByCreatedAtDesc([created, ...prev], leadCreatedAt.current);
    });
  };

  const applyMessage = (change: RowChange<MessageRow>) => {
    if (ignoreRealtime.current) return;
    if (change.eventType === 'DELETE') {
      const id = change.old.id;
      if (!id) return;
      commitLeads((prev) =>
        prev.map((lead) => ({
          ...lead,
          messages: lead.messages.filter((message) => message.id !== id),
        }))
      );
      return;
    }
    if (change.eventType !== 'INSERT' && change.eventType !== 'UPDATE') return;
    const message = messageFromRow(change.new);
    const leadId = change.new.lead_id;
    if (!message || !leadId) return;
    if (!leadsMirror.current.some((lead) => lead.id === leadId)) {
      const bucket = orphanMessages.current.get(leadId) ?? [];
      orphanMessages.current.set(
        leadId,
        sortMessages([...bucket.filter((item) => item.id !== message.id), message])
      );
      return;
    }
    commitLeads((prev) =>
      prev.map((lead) => {
        if (lead.id !== leadId) return lead;
        const exists = lead.messages.some((item) => item.id === message.id);
        if (exists && change.eventType === 'INSERT') return lead;
        const messages = exists
          ? lead.messages.map((item) => (item.id === message.id ? message : item))
          : sortMessages([...lead.messages, message]);
        return { ...lead, messages };
      })
    );
  };

  const handlersRef = useRef({ applySnapshot, applyVehicle, applyLead, applyMessage });
  handlersRef.current = { applySnapshot, applyVehicle, applyLead, applyMessage };

  useEffect(() => {
    try {
      if (isSupabaseConfigured) {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        let preservedVehicles: Vehicle[] = INITIAL_VEHICLES;
        let preservedLeads: Lead[] = INITIAL_LEADS;
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<PersistedState>;
          if (Array.isArray(parsed.vehicles) && parsed.vehicles.length > 0) preservedVehicles = parsed.vehicles;
          if (Array.isArray(parsed.leads) && parsed.leads.length > 0) preservedLeads = parsed.leads;
        }
        window.localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({ vehicles: preservedVehicles, leads: preservedLeads, settings })
        );
        return;
      }
      const payload: PersistedState = { vehicles, leads, settings };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [vehicles, leads, settings]);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let cancelled = false;
    const unsubscribe = subscribeCatalog({
      onVehicle: (change) => {
        if (!cancelled) handlersRef.current.applyVehicle(change);
      },
      onLead: (change) => {
        if (!cancelled) handlersRef.current.applyLead(change);
      },
      onMessage: (change) => {
        if (!cancelled) handlersRef.current.applyMessage(change);
      },
    });

    void (async () => {
      try {
        let snapshot = await fetchCatalog();
        if (!snapshot && !cancelled) {
          await new Promise((resolve) => setTimeout(resolve, 900));
          if (!cancelled) snapshot = await fetchCatalog();
        }
        if (cancelled || !snapshot) return;
        handlersRef.current.applySnapshot(snapshot, 'merge');
      } finally {
        if (!cancelled) {
          hydrated.current = true;
          setCatalogStatus('ready');
        }
      }
    })();

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  const addVehicle = (vehicleInput: Omit<Vehicle, 'id'>): Vehicle => {
    const newVehicle: Vehicle = {
      ...vehicleInput,
      id: `veh-${Date.now()}`,
    };
    if (isSupabaseConfigured) {
      const createdAtMs = Date.now();
      vehicleCreatedAt.current.set(newVehicle.id, createdAtMs);
      touchVehicle(newVehicle.id);
      commitVehicles((prev) => [newVehicle, ...prev.filter((vehicle) => vehicle.id !== newVehicle.id)]);
      enqueue.run(`vehicle:${newVehicle.id}`, () => insertVehicleRecord(newVehicle, createdAtMs));
    } else {
      commitVehicles((prev) => [newVehicle, ...prev]);
    }
    setSelectedVehicleId(newVehicle.id);
    return newVehicle;
  };

  const updateVehicle = (updated: Vehicle) => {
    touchVehicle(updated.id);
    commitVehicles((prev) => prev.map((vehicle) => (vehicle.id === updated.id ? updated : vehicle)));
    enqueue.run(`vehicle:${updated.id}`, () => updateVehicleRecord(updated));
  };

  const setVehicleStatus = (vehicleId: string, status: VehicleStatus) => {
    touchVehicle(vehicleId);
    commitVehicles((prev) => prev.map((vehicle) => (vehicle.id === vehicleId ? { ...vehicle, status } : vehicle)));
    enqueue.run(`vehicle:${vehicleId}`, () => updateVehicleStatusRecord(vehicleId, status));
  };

  const addMessageToLead = (
    leadId: string,
    msgInput: Omit<ChatMessage, 'id' | 'timestamp'> & { id?: string; timestamp?: string; persist?: boolean }
  ) => {
    const now = msgInput.timestamp ?? new Date().toISOString();
    const newMsg: ChatMessage = {
      id: msgInput.id ?? `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      sender: msgInput.sender,
      text: msgInput.text,
      timestamp: now,
      ...(msgInput.attachedVehicleId ? { attachedVehicleId: msgInput.attachedVehicleId } : {}),
      ...(msgInput.attachedImageUrl ? { attachedImageUrl: msgInput.attachedImageUrl } : {}),
      ...(msgInput.visionSummary ? { visionSummary: msgInput.visionSummary } : {}),
    };
    const alreadyThere = leadsMirror.current.some(
      (lead) => lead.id === leadId && lead.messages.some((message) => message.id === newMsg.id)
    );
    if (alreadyThere) return;

    touchLead(leadId);
    commitLeads((prev) =>
      prev.map((lead) => {
        if (lead.id !== leadId) return lead;
        return {
          ...lead,
          lastCustomerMessageAt: msgInput.sender === 'customer' ? now : lead.lastCustomerMessageAt,
          unreadCount: 0,
          messages: [...lead.messages, newMsg],
        };
      })
    );
    if (msgInput.persist === false) return;
    enqueue.run(`lead:${leadId}`, async () => {
      await insertMessageRecord(leadId, newMsg);
      await updateLeadFields(leadId, {
        unread_count: 0,
        ...(msgInput.sender === 'customer' ? { last_customer_message_at: now } : {}),
      });
    });
  };

  const sendVehicleToLead = async (vehicleId: string, leadId: string) => {
    const vehicle = vehiclesMirror.current.find((item) => item.id === vehicleId);
    const lead = leadsMirror.current.find((item) => item.id === leadId);
    if (!vehicle || !lead) return;
    const cardText = formatVehicleWhatsAppCard(vehicle);
    const now = new Date().toISOString();
    const text = `Te comparto la ficha técnica de este vehículo desde nuestro inventario:\n\n${cardText}`;
    const sender: 'ai' | 'agent' = lead.controlMode === 'AI' ? 'ai' : 'agent';
    const interestLabel = `${vehicle.brand} ${vehicle.model} ${vehicle.year}`;

    const patchLead = (item: Lead): Lead => ({
      ...item,
      interestVehicleId: vehicle.id,
      interestLabel,
      stage: item.stage === 'Nuevo Lead' ? 'Cotizado' : item.stage,
      summary: {
        ...item.summary,
        searchedVehicle: `${vehicle.brand} ${vehicle.model} ${vehicle.year} (${vehicle.version})`,
        updatedAt: now,
      },
    });

    if (!isSupabaseConfigured) {
      const msg: ChatMessage = {
        id: `msg-${Date.now()}`,
        sender,
        text,
        timestamp: now,
        attachedVehicleId: vehicle.id,
      };
      commitLeads((prev) =>
        prev.map((item) => (item.id === leadId ? { ...patchLead(item), messages: [...item.messages, msg] } : item))
      );
      setSelectedLeadId(leadId);
      return;
    }

    const next = commitLeads((prev) => prev.map((item) => (item.id === leadId ? patchLead(item) : item)));
    const updated = next.find((item) => item.id === leadId);
    if (updated) {
      touchLead(leadId);
      enqueue.run(`lead:${leadId}`, () =>
        updateLeadFields(leadId, {
          interest_vehicle_id: updated.interestVehicleId ?? null,
          interest_label: updated.interestLabel,
          stage: updated.stage,
          searched_vehicle: updated.summary.searchedVehicle,
          summary_updated_at: updated.summary.updatedAt,
        })
      );
    }
    setSelectedLeadId(leadId);
    await enqueue.tail(`lead:${leadId}`);

    const result = await dispatchWhatsAppMessage({
      leadId,
      phone: lead.phone,
      text,
      imageUrl: vehicle.imageUrl,
      vehicleId: vehicle.id,
      sender,
    });

    if (result.ok) {
      addMessageToLead(leadId, {
        id: result.message.id,
        sender: result.message.sender,
        text: result.message.text,
        timestamp: result.message.timestamp,
        attachedVehicleId: result.message.attachedVehicleId,
        attachedImageUrl: result.message.attachedImageUrl,
        persist: false,
      });
      return;
    }

    if (result.code === 'supabase_unconfigured') {
      addMessageToLead(leadId, {
        sender,
        text,
        timestamp: now,
        attachedVehicleId: vehicle.id,
      });
      return;
    }

    throw new Error(result.error);
  };

  const sendAdvisorMessage = async (leadId: string, text: string) => {
    const lead = leadsMirror.current.find((item) => item.id === leadId);
    const trimmed = text.trim();
    if (!lead) return { ok: false as const, error: 'No se encontró el lead.' };
    if (!trimmed) return { ok: false as const, error: 'Escribe un mensaje.' };

    if (!isSupabaseConfigured) {
      addMessageToLead(leadId, { sender: 'agent', text: trimmed });
      return { ok: true as const };
    }

    const result = await dispatchWhatsAppMessage({
      leadId,
      phone: lead.phone,
      text: trimmed,
      sender: 'agent',
    });

    if (result.ok) {
      addMessageToLead(leadId, {
        id: result.message.id,
        sender: 'agent',
        text: result.message.text,
        timestamp: result.message.timestamp,
        persist: false,
      });
      return { ok: true as const };
    }

    if (result.code === 'supabase_unconfigured') {
      addMessageToLead(leadId, { sender: 'agent', text: trimmed });
      return { ok: true as const };
    }

    return { ok: false as const, error: result.error };
  };

  const toggleLeadControlMode = (leadId: string, mode: BotControlMode) => {
    const now = new Date().toISOString();
    const systemMsg: ChatMessage = {
      id: `msg-sys-${Date.now()}`,
      sender: 'system',
      text:
        mode === 'HUMAN'
          ? 'Control Humano activado manualmente: el piloto automático IA ha sido pausado.'
          : 'Piloto Automático (IA) reactivado: Gemini responderá al prospecto usando el inventario en vivo.',
      timestamp: now,
    };
    let changed = false;
    commitLeads((prev) =>
      prev.map((lead) => {
        if (lead.id !== leadId || lead.controlMode === mode) return lead;
        changed = true;
        return {
          ...lead,
          controlMode: mode,
          messages: [...lead.messages, systemMsg],
        };
      })
    );
    if (!changed) return;
    touchLead(leadId);
    enqueue.run(`lead:${leadId}`, async () => {
      await updateLeadFields(leadId, { control_mode: mode });
      await insertMessageRecord(leadId, systemMsg);
    });
  };

  const updateLeadStage = (leadId: string, stage: FunnelStage) => {
    touchLead(leadId);
    commitLeads((prev) => prev.map((lead) => (lead.id === leadId ? { ...lead, stage } : lead)));
    enqueue.run(`lead:${leadId}`, () => updateLeadFields(leadId, { stage }));
  };

  const updateLeadFromAI: AppContextValue['updateLeadFromAI'] = (leadId, patch) => {
    const now = new Date().toISOString();
    touchLead(leadId);
    commitLeads((prev) =>
      prev.map((lead) => {
        if (lead.id !== leadId) return lead;
        return {
          ...lead,
          stage: patch.stage ?? lead.stage,
          controlMode: patch.controlMode ?? lead.controlMode,
          interestVehicleId: patch.interestVehicleId ?? lead.interestVehicleId,
          interestLabel: patch.interestLabel ?? lead.interestLabel,
          summary: patch.summary ? { ...lead.summary, ...patch.summary, updatedAt: now } : lead.summary,
        };
      })
    );

    const fields: Partial<LeadRow> = {};
    if (patch.stage) fields.stage = patch.stage;
    if (patch.controlMode) fields.control_mode = patch.controlMode;
    if (patch.interestVehicleId) fields.interest_vehicle_id = patch.interestVehicleId;
    if (patch.interestLabel) fields.interest_label = patch.interestLabel;
    if (patch.summary) {
      if (patch.summary.searchedVehicle !== undefined) fields.searched_vehicle = patch.summary.searchedVehicle;
      if (patch.summary.detectedBudgetMXN !== undefined) fields.detected_budget_mxn = patch.summary.detectedBudgetMXN;
      if (patch.summary.tradeInVehicle !== undefined) fields.trade_in_vehicle = patch.summary.tradeInVehicle;
      if (patch.summary.escalationReason !== undefined) fields.escalation_reason = patch.summary.escalationReason;
      fields.summary_updated_at = now;
    }
    if (Object.keys(fields).length > 0) {
      enqueue.run(`lead:${leadId}`, () => updateLeadFields(leadId, fields));
    }
  };

  const triggerFollowUpTemplate = (leadId: string) => {
    const now = new Date().toISOString();
    const lead = leadsMirror.current.find((item) => item.id === leadId);
    if (!lead) return;
    const firstName = lead.name.split(' ')[0];
    const msg: ChatMessage = {
      id: `msg-tpl-${Date.now()}`,
      sender: 'system',
      text: `Plantilla Meta aprobada enviada: "Hola ${firstName}, seguimos atentos a tu interés en ${lead.interestLabel}. ¿Te gustaría agendar una visita esta semana o revisar opciones de financiamiento?"`,
      timestamp: now,
    };
    touchLead(leadId);
    commitLeads((prev) =>
      prev.map((item) => (item.id === leadId ? { ...item, messages: [...item.messages, msg] } : item))
    );
    enqueue.run(`lead:${leadId}`, () => insertMessageRecord(leadId, msg));
  };

  const createLead = (name: string, phone: string, interestVehicleId?: string): Lead => {
    const vehicle = vehiclesMirror.current.find((item) => item.id === interestVehicleId);
    const parts = name.trim().split(/\s+/);
    const initials = ((parts[0]?.[0] ?? 'L') + (parts[1]?.[0] ?? '')).toUpperCase();
    const now = new Date().toISOString();
    const createdAtMs = Date.now();
    const initMsg: ChatMessage = {
      id: `msg-init-${Date.now()}`,
      sender: 'system',
      text: 'Lead creado en CRM Apex Drive · Listo para conversación WhatsApp.',
      timestamp: now,
    };
    const newLead: Lead = {
      id: `lead-${Date.now()}`,
      name: name.trim(),
      phone: phone.trim(),
      initials,
      stage: 'Nuevo Lead',
      interestVehicleId: vehicle?.id,
      interestLabel: vehicle ? `${vehicle.brand} ${vehicle.model} ${vehicle.year}` : 'Por definir',
      controlMode: 'AI',
      lastCustomerMessageAt: now,
      unreadCount: 0,
      summary: {
        searchedVehicle: vehicle ? `${vehicle.brand} ${vehicle.model} ${vehicle.year}` : 'En exploración',
        detectedBudgetMXN: 'Por detectar',
        tradeInVehicle: 'No especificado',
        updatedAt: now,
      },
      messages: [initMsg],
    };
    if (isSupabaseConfigured) {
      leadCreatedAt.current.set(newLead.id, createdAtMs);
      touchLead(newLead.id);
    }
    commitLeads((prev) => [newLead, ...prev]);
    enqueue.run(`lead:${newLead.id}`, async () => {
      await insertLeadRecord(newLead, createdAtMs);
      await insertMessageRecord(newLead.id, initMsg);
    });
    setSelectedLeadId(newLead.id);
    return newLead;
  };

  const updateSettings = (next: ProductionSettings) => {
    setSettings({ ...next, lastSavedAt: new Date().toISOString() });
  };

  const resetDemoData = () => {
    setSettings(INITIAL_SETTINGS);
    setSelectedVehicleId(INITIAL_VEHICLES[0].id);
    setSelectedLeadId(INITIAL_LEADS[0].id);

    if (!isSupabaseConfigured) {
      vehiclesMirror.current = INITIAL_VEHICLES;
      leadsMirror.current = INITIAL_LEADS;
      setVehicles(INITIAL_VEHICLES);
      setLeads(INITIAL_LEADS);
      window.localStorage.removeItem(STORAGE_KEY);
      return;
    }

    enqueue.invalidate();
    ignoreRealtime.current = true;
    const stampedVehicles = INITIAL_VEHICLES.map((vehicle, index) => ({
      vehicle,
      createdAtMs: Date.now() - index * 60_000,
    }));
    const stampedLeads = INITIAL_LEADS.map((lead, index) => ({
      lead,
      createdAtMs: Date.now() - index * 60_000,
    }));
    vehicleCreatedAt.current = new Map(stampedVehicles.map((item) => [item.vehicle.id, item.createdAtMs]));
    leadCreatedAt.current = new Map(stampedLeads.map((item) => [item.lead.id, item.createdAtMs]));
    commitVehicles(() => stampedVehicles.map((item) => item.vehicle));
    commitLeads(() => stampedLeads.map((item) => item.lead));

    void (async () => {
      try {
        await replaceDemoCatalog({ vehicles: stampedVehicles, leads: stampedLeads });
        const fresh = await fetchCatalog();
        if (fresh) handlersRef.current.applySnapshot(fresh, 'replace');
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.warn(`[apex-drive] ${message}`);
      } finally {
        window.setTimeout(() => {
          ignoreRealtime.current = false;
        }, 600);
      }
    })();
  };

  return (
    <AppContext.Provider
      value={{
        vehicles,
        leads,
        settings,
        dbMode,
        catalogStatus,
        selectedVehicleId,
        selectedLeadId,
        setSelectedVehicleId,
        setSelectedLeadId,
        addVehicle,
        updateVehicle,
        setVehicleStatus,
        sendVehicleToLead,
        sendAdvisorMessage,
        addMessageToLead,
        toggleLeadControlMode,
        updateLeadStage,
        updateLeadFromAI,
        triggerFollowUpTemplate,
        createLead,
        updateSettings,
        resetDemoData,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useAppStore() {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useAppStore must be used inside AppStoreProvider');
  }
  return ctx;
}
