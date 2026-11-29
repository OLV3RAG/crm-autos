import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Camera,
  Clock,
  ImagePlus,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import { VISION_SAMPLE_PHOTOS } from '../data/seedData';
import type {
  BotControlMode,
  FunnelStage,
  Lead,
  Vehicle,
  VisionAnalysisResult,
} from '../types';
import { formatMXN, getWhatsAppWindowStatus } from '../utils/finance';
import { VehicleImage } from './VehicleImage';

interface CrmCommandCenterProps {
  leads: Lead[];
  vehicles: Vehicle[];
  selectedLeadId: string;
  onSelectLead: (id: string) => void;
  onAddMessage: (
    leadId: string,
    msg: {
      sender: 'customer' | 'ai' | 'agent' | 'system';
      text: string;
      attachedVehicleId?: string;
      attachedImageUrl?: string;
      visionSummary?: string;
    }
  ) => void;
  onSendAdvisorMessage: (leadId: string, text: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  onToggleControlMode: (leadId: string, mode: BotControlMode) => void;
  onUpdateLeadStage: (leadId: string, stage: FunnelStage) => void;
  onUpdateLeadFromAI: (
    leadId: string,
    patch: {
      stage?: FunnelStage;
      controlMode?: BotControlMode;
      interestVehicleId?: string;
      interestLabel?: string;
      summary?: {
        searchedVehicle?: string;
        detectedBudgetMXN?: string;
        tradeInVehicle?: string;
        escalationReason?: string;
      };
    }
  ) => void;
  onTriggerFollowUpTemplate: (leadId: string) => void;
  onInspectVehicleInGarage: (vehicleId: string) => void;
}

const STAGE_STYLES: Record<FunnelStage, string> = {
  'Nuevo Lead': 'text-[#00F0FF] bg-[#00F0FF]/12 border-[#00F0FF]/45',
  Cotizado: 'text-sky-300 bg-sky-500/15 border-sky-400/45',
  'Prueba de Manejo': 'text-[#F59E0B] bg-[#F59E0B]/15 border-[#F59E0B]/50',
  'Escalado a Asesor': 'text-[#EF4444] bg-[#EF4444]/15 border-[#EF4444]/55',
};

const ALL_STAGES: FunnelStage[] = [
  'Nuevo Lead',
  'Cotizado',
  'Prueba de Manejo',
  'Escalado a Asesor',
];

function fileToBase64(file: File): Promise<{ base64: string; mimeType: string; dataUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '');
      const commaIdx = dataUrl.indexOf(',');
      const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
      resolve({ base64, mimeType: file.type || 'image/jpeg', dataUrl });
    };
    reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
    reader.readAsDataURL(file);
  });
}

async function urlToBase64(url: string): Promise<{ base64: string; mimeType: string }> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error('No se pudo cargar la imagen de muestra.');
  }
  const blob = await res.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '');
      const commaIdx = dataUrl.indexOf(',');
      const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
      resolve({ base64, mimeType: blob.type || 'image/jpeg' });
    };
    reader.onerror = () => reject(new Error('Error al codificar imagen.'));
    reader.readAsDataURL(blob);
  });
}

export function CrmCommandCenter({
  leads,
  vehicles,
  selectedLeadId,
  onSelectLead,
  onAddMessage,
  onSendAdvisorMessage,
  onToggleControlMode,
  onUpdateLeadStage,
  onUpdateLeadFromAI,
  onTriggerFollowUpTemplate,
  onInspectVehicleInGarage,
}: CrmCommandCenterProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [stageFilter, setStageFilter] = useState<'Todos' | FunnelStage>('Todos');
  const [simulatorInput, setSimulatorInput] = useState('');
  const [senderRole, setSenderRole] = useState<'customer' | 'agent'>('customer');
  const [isSending, setIsSending] = useState(false);
  const [chatError, setChatError] = useState('');
  const [showVisionPanel, setShowVisionPanel] = useState(false);
  const [visionNote, setVisionNote] = useState('');
  const [isAnalyzingVision, setIsAnalyzingVision] = useState(false);
  const [lastVisionResult, setLastVisionResult] = useState<VisionAnalysisResult | null>(null);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeLead = useMemo(
    () => leads.find((l) => l.id === selectedLeadId) ?? leads[0],
    [leads, selectedLeadId]
  );

  const filteredLeads = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return leads.filter((l) => {
      if (stageFilter !== 'Todos' && l.stage !== stageFilter) return false;
      if (!q) return true;
      return (
        l.name.toLowerCase().includes(q) ||
        l.phone.toLowerCase().includes(q) ||
        l.interestLabel.toLowerCase().includes(q)
      );
    });
  }, [leads, searchTerm, stageFilter]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeLead?.id, activeLead?.messages.length]);

  useEffect(() => {
    setChatError('');
    setLastVisionResult(null);
  }, [activeLead?.id]);

  if (!activeLead) {
    return (
      <div className="p-8 text-center text-slate-300">
        No hay leads registrados en el CRM.
      </div>
    );
  }

  const windowStatus = getWhatsAppWindowStatus(activeLead.lastCustomerMessageAt);

  const handleSendMessage = async (customText?: string) => {
    const text = (customText ?? simulatorInput).trim();
    if (!text || isSending) return;

    setChatError('');
    if (!customText) setSimulatorInput('');

    if (senderRole === 'agent') {
      if (activeLead.controlMode !== 'HUMAN') {
        onAddMessage(activeLead.id, { sender: 'agent', text });
        return;
      }
      setIsSending(true);
      try {
        const result = await onSendAdvisorMessage(activeLead.id, text);
        if (!result.ok) setChatError(result.error);
      } catch (err) {
        setChatError(err instanceof Error ? err.message : 'No se pudo enviar el mensaje.');
      } finally {
        setIsSending(false);
      }
      return;
    }

    // Prospect writes in WhatsApp Simulator
    onAddMessage(activeLead.id, { sender: 'customer', text });

    if (activeLead.controlMode === 'HUMAN') {
      onAddMessage(activeLead.id, {
        sender: 'system',
        text: 'Mensaje recibido en modo CONTROL HUMANO. El bot IA permanece en silencio esperando respuesta del asesor.',
      });
      return;
    }

    setIsSending(true);
    try {
      const res = await fetch('/api/crm/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lead: activeLead,
          messageText: text,
          vehicles,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Error en la respuesta del asistente Gemini.');
      }

      if (data.reply) {
        onAddMessage(activeLead.id, {
          sender: 'ai',
          text: data.reply,
          attachedVehicleId: data.attachedVehicleId,
        });
      }

      if (data.escalated) {
        onAddMessage(activeLead.id, {
          sender: 'system',
          text: `Pase automático a CONTROL HUMANO: ${
            data.summaryUpdate?.escalationReason ??
            'Prospecto solicitó asesoría especializada o prueba de manejo.'
          }`,
        });
      }

      onUpdateLeadFromAI(activeLead.id, {
        controlMode: data.newControlMode,
        stage: data.newStage,
        interestVehicleId: data.attachedVehicleId,
        interestLabel: data.matchedVehicleLabel,
        summary: data.summaryUpdate,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error de conexión con Gemini API.';
      setChatError(msg);
    } finally {
      setIsSending(false);
    }
  };

  const runVisionAnalysis = async (
    imageBase64: string,
    mimeType: string,
    previewUrl: string,
    noteText: string
  ) => {
    setIsAnalyzingVision(true);
    setChatError('');
    try {
      onAddMessage(activeLead.id, {
        sender: 'customer',
        text: noteText || 'Envío esta foto de vehículo para revisión.',
        attachedImageUrl: previewUrl,
      });

      const res = await fetch('/api/crm/analyze-vision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64,
          mimeType,
          userNote: noteText,
          vehicles,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'No se pudo analizar la fotografía.');
      }

      const result = data as VisionAnalysisResult;
      setLastVisionResult(result);

      const visionDigest = `${result.identifiedBrand} ${result.identifiedModel} (${result.estimatedYear}) · ${result.aestheticCondition} · ${result.tradeInViability}`;
      const matchedFirst = result.matchedVehicles?.[0];

      onAddMessage(activeLead.id, {
        sender: 'ai',
        text: result.whatsappReply,
        attachedVehicleId: matchedFirst?.id,
        visionSummary: visionDigest,
      });

      onUpdateLeadFromAI(activeLead.id, {
        stage: 'Cotizado',
        interestVehicleId: matchedFirst?.id,
        interestLabel: matchedFirst?.label,
        summary: {
          searchedVehicle: matchedFirst?.label ?? `${result.identifiedBrand} ${result.identifiedModel}`,
          tradeInVehicle: `${result.identifiedBrand} ${result.identifiedModel} (${result.aestheticCondition})`,
        },
      });
      setShowVisionPanel(false);
      setVisionNote('');
    } catch (err) {
      setChatError(
        err instanceof Error ? err.message : 'Error analizando la fotografía con Gemini Vision.'
      );
    } finally {
      setIsAnalyzingVision(false);
    }
  };

  const handleSamplePhoto = async (sample: (typeof VISION_SAMPLE_PHOTOS)[number]) => {
    try {
      setIsAnalyzingVision(true);
      const { base64, mimeType } = await urlToBase64(sample.imageUrl);
      await runVisionAnalysis(
        base64,
        mimeType,
        sample.imageUrl,
        visionNote.trim() || sample.defaultPrompt
      );
    } catch (err) {
      setIsAnalyzingVision(false);
      setChatError(err instanceof Error ? err.message : 'Error cargando foto de muestra.');
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { base64, mimeType, dataUrl } = await fileToBase64(file);
      await runVisionAnalysis(
        base64,
        mimeType,
        dataUrl,
        visionNote.trim() || '¿Pueden identificar este vehículo y buscar opciones en su inventario?'
      );
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Error leyendo archivo de imagen.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <main
      data-testid="crm-command-center"
      className="min-h-[calc(100vh-3.5rem)] lg:h-[calc(100vh-3.5rem)] w-full grid grid-cols-1 lg:grid-cols-[300px_minmax(0,1fr)_340px] gap-4 p-4 lg:overflow-hidden"
    >
      {/* COLUMN 1: Leads List */}
      <aside
        aria-label="Lista de leads del CRM"
        className="tron-panel rounded-sm flex flex-col min-h-[340px] lg:min-h-0 overflow-hidden"
      >
        <div className="p-3.5 border-b border-[#00F0FF]/20 space-y-2.5">
          <div className="flex items-center justify-between">
            <h1 className="font-display text-lg font-bold tracking-wide text-white">
              Leads WhatsApp
            </h1>
            <span className="font-mono text-xs text-[#00F0FF] tabular-nums">
              {filteredLeads.length} activos
            </span>
          </div>

          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar nombre, teléfono o auto..."
              aria-label="Buscar leads"
              className="w-full bg-[#030712] border border-[#00F0FF]/25 rounded-sm pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#00F0FF]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 pb-0.5">
            {(['Todos', ...ALL_STAGES] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStageFilter(st)}
                className={`px-2 py-1 text-[10px] font-medium rounded-sm whitespace-nowrap shrink-0 transition-colors ${
                  stageFilter === st
                    ? 'bg-[#00F0FF]/20 text-[#00F0FF] border border-[#00F0FF]/40'
                    : 'bg-[#030712]/60 text-slate-400 hover:text-white border border-slate-800'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[#00F0FF]/10">
          {filteredLeads.map((lead) => {
            const isSelected = lead.id === activeLead.id;
            return (
              <button
                key={lead.id}
                type="button"
                onClick={() => onSelectLead(lead.id)}
                className={`w-full text-left p-3.5 transition-colors flex items-start gap-3 ${
                  isSelected
                    ? 'bg-[#00F0FF]/10'
                    : 'hover:bg-slate-900/60'
                }`}
              >
                <div
                  className={`w-10 h-10 rounded-sm shrink-0 flex items-center justify-center font-display font-bold text-sm border ${
                    isSelected
                      ? 'bg-[#00F0FF]/20 text-[#00F0FF] border-[#00F0FF]/60'
                      : 'bg-[#030712] text-slate-300 border-slate-700'
                  }`}
                >
                  {lead.initials}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-white truncate">
                      {lead.name}
                    </span>
                    <span className="font-mono text-[10px] text-slate-400 shrink-0">
                      {lead.controlMode === 'AI' ? 'IA' : 'HUMANO'}
                    </span>
                  </div>
                  <div className="font-mono text-[11px] text-slate-400 truncate mt-0.5">
                    {lead.phone}
                  </div>
                  <div className="text-xs text-slate-300 truncate mt-1">
                    {lead.interestLabel}
                  </div>
                  <div className="mt-2">
                    <span
                      className={`inline-block font-mono text-[10px] font-semibold px-2 py-0.5 rounded-sm border ${
                        STAGE_STYLES[lead.stage]
                      }`}
                    >
                      {lead.stage}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
          {filteredLeads.length === 0 && (
            <div className="p-6 text-center text-xs text-slate-400">
              No se encontraron leads con ese filtro.
            </div>
          )}
        </div>
      </aside>

      {/* COLUMN 2: WhatsApp Dark/Tron Chat + Prospect Simulator */}
      <section
        aria-label="Conversación WhatsApp y Simulador de Cliente"
        className="tron-panel rounded-sm flex flex-col min-h-[520px] lg:min-h-0 overflow-hidden"
      >
        {/* Chat Header */}
        <header className="px-4 py-3 border-b border-[#00F0FF]/20 flex flex-wrap items-center justify-between gap-3 bg-[#030712]/60">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-sm bg-[#00F0FF]/15 border border-[#00F0FF]/50 flex items-center justify-center font-display font-bold text-[#00F0FF] shrink-0">
              {activeLead.initials}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-white truncate">
                  {activeLead.name}
                </h2>
                <span className="font-mono text-[11px] text-slate-400">
                  {activeLead.phone}
                </span>
              </div>
              <div className="text-xs text-slate-400 truncate">
                Interés: {activeLead.interestLabel}
              </div>
            </div>
          </div>

          <div
            data-testid="chat-control-status"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm border font-mono text-[11px] font-semibold ${
              activeLead.controlMode === 'AI'
                ? 'text-[#00F0FF] bg-[#00F0FF]/12 border-[#00F0FF]/50'
                : 'text-[#F59E0B] bg-[#F59E0B]/12 border-[#F59E0B]/50'
            }`}
          >
            {activeLead.controlMode === 'AI' ? (
              <>
                <Bot className="w-3.5 h-3.5" aria-hidden="true" />
                <span>PILOTO AUTOMÁTICO (IA)</span>
              </>
            ) : (
              <>
                <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>CONTROL HUMANO ACTIVO</span>
              </>
            )}
          </div>
        </header>

        {/* Messages Thread */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[radial-gradient(circle_at_top,rgba(2,132,199,0.06),transparent_60%)]">
          {activeLead.messages.map((msg) => {
            if (msg.sender === 'system') {
              return (
                <div
                  key={msg.id}
                  className="mx-auto max-w-lg text-center px-3 py-2 rounded-sm bg-[#F59E0B]/10 border border-[#F59E0B]/35 text-xs text-amber-200"
                >
                  {msg.text}
                </div>
              );
            }

            const isCustomer = msg.sender === 'customer';
            const attachedVehicle = msg.attachedVehicleId
              ? vehicles.find((v) => v.id === msg.attachedVehicleId)
              : undefined;

            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isCustomer ? 'items-start' : 'items-end'}`}
              >
                <div
                  className={`max-w-[85%] sm:max-w-[76%] rounded-sm p-3 border ${
                    isCustomer
                      ? 'bg-[#090F1E] border-[#00F0FF]/20 text-slate-100'
                      : msg.sender === 'ai'
                        ? 'bg-[#0284C7]/20 border-[#00F0FF]/45 text-slate-50 shadow-[0_0_16px_rgba(0,240,255,0.08)]'
                        : 'bg-slate-800/80 border-amber-400/40 text-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3 mb-1">
                    <span className="font-mono text-[10px] font-semibold text-[#00F0FF]">
                      {isCustomer
                        ? activeLead.name
                        : msg.sender === 'ai'
                          ? 'Concierge IA · WhatsApp'
                          : 'Asesor Humano'}
                    </span>
                    <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                      {new Date(msg.timestamp).toLocaleTimeString('es-MX', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>

                  {msg.attachedImageUrl && (
                    <div className="mb-2 rounded-sm overflow-hidden border border-[#00F0FF]/30 max-w-xs">
                      <img
                        src={msg.attachedImageUrl}
                        alt="Fotografía enviada por prospecto"
                        referrerPolicy="no-referrer"
                        className="w-full h-40 object-cover"
                      />
                    </div>
                  )}

                  {msg.visionSummary && (
                    <div className="mb-2 px-2.5 py-1.5 rounded-sm bg-[#030712]/80 border border-[#00F0FF]/35 text-[11px] font-mono text-[#00F0FF]">
                      Diagnóstico Gemini Vision: {msg.visionSummary}
                    </div>
                  )}

                  <p className="text-sm leading-relaxed whitespace-pre-wrap">{msg.text}</p>

                  {attachedVehicle && (
                    <div className="mt-2.5 p-2 rounded-sm bg-[#030712]/90 border border-[#00F0FF]/30 flex items-center gap-3">
                      <div className="w-20 h-12 rounded-xs overflow-hidden shrink-0">
                        <VehicleImage
                          src={attachedVehicle.imageUrl}
                          alt={`${attachedVehicle.brand} ${attachedVehicle.model}`}
                          className="w-full h-full object-cover"
                          fallbackLabel={attachedVehicle.brand}
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-white truncate">
                          {attachedVehicle.brand} {attachedVehicle.model} {attachedVehicle.year}
                        </div>
                        <div className="font-mono text-[11px] text-[#00F0FF] tabular-nums">
                          {formatMXN(attachedVehicle.priceMXN)} MXN · {attachedVehicle.status}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onInspectVehicleInGarage(attachedVehicle.id)}
                        className="px-2 py-1 text-[10px] font-semibold border border-[#00F0FF]/40 text-[#00F0FF] rounded-sm hover:bg-[#00F0FF]/15 shrink-0"
                      >
                        Ver Auto
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {isSending && (
            <div className="flex items-end justify-end">
              <div className="px-3.5 py-2 rounded-sm bg-[#0284C7]/15 border border-[#00F0FF]/35 text-xs font-mono text-[#00F0FF]">
                Gemini consultando inventario en tiempo real...
              </div>
            </div>
          )}

          {isAnalyzingVision && (
            <div className="flex items-end justify-end">
              <div className="px-3.5 py-2 rounded-sm bg-[#0284C7]/15 border border-[#00F0FF]/35 text-xs font-mono text-[#00F0FF]">
                Gemini Vision analizando fotografía del vehículo...
              </div>
            </div>
          )}

          <div ref={chatEndRef} />
        </div>

        {/* Vision Simulator Drawer */}
        {showVisionPanel && (
          <div className="border-t border-[#00F0FF]/30 bg-[#030712]/95 p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#00F0FF]">
                <Camera className="w-4 h-4" aria-hidden="true" />
                <span>Simulador de Visión Multimodal (Gemini IA)</span>
              </div>
              <button
                type="button"
                onClick={() => setShowVisionPanel(false)}
                aria-label="Cerrar panel de visión"
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <input
              type="text"
              value={visionNote}
              onChange={(e) => setVisionNote(e.target.value)}
              placeholder="Nota opcional del prospecto (ej. ¿aceptan este auto a cuenta?)"
              className="w-full bg-[#090F1E] border border-[#00F0FF]/25 rounded-sm px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#00F0FF]"
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {VISION_SAMPLE_PHOTOS.map((sample) => (
                <button
                  key={sample.id}
                  type="button"
                  disabled={isAnalyzingVision}
                  onClick={() => handleSamplePhoto(sample)}
                  className="text-left p-2 rounded-sm bg-[#090F1E] border border-[#00F0FF]/25 hover:border-[#00F0FF] transition-colors flex items-center gap-2.5 disabled:opacity-50"
                >
                  <img
                    src={sample.imageUrl}
                    alt={sample.label}
                    referrerPolicy="no-referrer"
                    className="w-12 h-10 object-cover rounded-xs shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-white truncate">
                      {sample.label}
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {sample.description}
                    </div>
                  </div>
                </button>
              ))}

              <label className="cursor-pointer p-2 rounded-sm bg-[#00F0FF]/10 border border-dashed border-[#00F0FF]/50 hover:bg-[#00F0FF]/20 transition-colors flex items-center justify-center gap-2 text-xs font-semibold text-[#00F0FF]">
                <ImagePlus className="w-4 h-4" aria-hidden="true" />
                <span>Subir Foto Propia</span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileUpload}
                  className="sr-only"
                />
              </label>
            </div>
          </div>
        )}

        {/* Bottom Prospect Simulator Panel */}
        <div className="border-t border-[#00F0FF]/25 bg-[#030712]/90 p-3 space-y-2.5">
          {chatError && (
            <div className="px-3 py-2 text-xs text-red-300 bg-red-500/15 border border-red-500/40 rounded-sm flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{chatError}</span>
            </div>
          )}

          {/* Quick Scenario Chips + Role Selector */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() =>
                  handleSendMessage('¿Qué SUVs o pickups tienen disponibles hoy y a qué precio?')
                }
                disabled={isSending || senderRole === 'agent'}
                className="px-2.5 py-1 text-[11px] bg-[#090F1E] border border-[#00F0FF]/25 text-slate-300 hover:text-[#00F0FF] hover:border-[#00F0FF]/60 rounded-sm transition-colors disabled:opacity-40"
              >
                Consultar inventario real
              </button>
              <button
                type="button"
                onClick={() =>
                  handleSendMessage(
                    'Quiero agendar una prueba de manejo y revisar financiamiento personalizado con un asesor.'
                  )
                }
                disabled={isSending || senderRole === 'agent'}
                className="px-2.5 py-1 text-[11px] bg-[#090F1E] border border-[#F59E0B]/30 text-amber-200 hover:border-[#F59E0B] rounded-sm transition-colors disabled:opacity-40"
              >
                Simular escalamiento a asesor
              </button>
            </div>

            <div
              role="group"
              aria-label="Rol del simulador de chat"
              className="inline-flex bg-[#090F1E] border border-slate-800 p-0.5 rounded-sm"
            >
              <button
                type="button"
                onClick={() => setSenderRole('customer')}
                className={`px-2 py-0.5 text-[10px] font-semibold rounded-sm transition-colors ${
                  senderRole === 'customer'
                    ? 'bg-[#00F0FF]/20 text-[#00F0FF]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Simular Prospecto
              </button>
              <button
                type="button"
                onClick={() => setSenderRole('agent')}
                className={`px-2 py-0.5 text-[10px] font-semibold rounded-sm transition-colors ${
                  senderRole === 'agent'
                    ? 'bg-[#F59E0B]/20 text-[#F59E0B]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Responder Asesor
              </button>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage();
            }}
            className="flex items-center gap-2"
          >
            <button
              type="button"
              onClick={() => setShowVisionPanel((v) => !v)}
              aria-label="Abrir simulador de visión por foto"
              title="Subir o seleccionar foto de auto (Gemini Vision)"
              className={`p-2.5 rounded-sm border transition-colors shrink-0 ${
                showVisionPanel
                  ? 'bg-[#00F0FF]/20 border-[#00F0FF] text-[#00F0FF]'
                  : 'bg-[#090F1E] border-[#00F0FF]/30 text-slate-300 hover:text-[#00F0FF]'
              }`}
            >
              <Camera className="w-4 h-4" />
            </button>

            <input
              type="text"
              value={simulatorInput}
              onChange={(e) => setSimulatorInput(e.target.value)}
              placeholder={
                senderRole === 'customer'
                  ? 'Escribe como cliente en WhatsApp (ej. ¿Tienen el Porsche 911 disponible?)...'
                  : 'Escribe respuesta manual como asesor comercial...'
              }
              aria-label="Mensaje de simulador WhatsApp"
              className="flex-1 bg-[#090F1E] border border-[#00F0FF]/30 rounded-sm px-3.5 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#00F0FF]"
            />

            <button
              type="submit"
              disabled={isSending || !simulatorInput.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-[#00F0FF] text-[#030712] rounded-sm hover:bg-[#5ef4ff] disabled:opacity-40 transition-colors shrink-0"
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Enviar</span>
            </button>
          </form>
        </div>
      </section>

      {/* COLUMN 3: Lead Dossier, Neon Master Switch & 24h Window */}
      <aside
        aria-label="Ficha del lead y control de bot"
        className="tron-panel rounded-sm p-4 flex flex-col gap-4 overflow-y-auto"
      >
        {/* Master Neon Switch */}
        <div className="p-3.5 rounded-sm bg-[#030712] border border-[#00F0FF]/30">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <span className="text-xs font-semibold text-white">
              Modo de Operación del Bot
            </span>
            <span
              className={`font-mono text-[10px] font-bold ${
                activeLead.controlMode === 'AI' ? 'text-[#00F0FF]' : 'text-[#F59E0B]'
              }`}
            >
              {activeLead.controlMode === 'AI' ? 'ACTIVO' : 'PAUSADO'}
            </span>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={activeLead.controlMode === 'AI'}
            aria-label="Alternar entre Piloto Automático IA y Control Humano"
            onClick={() =>
              onToggleControlMode(
                activeLead.id,
                activeLead.controlMode === 'AI' ? 'HUMAN' : 'AI'
              )
            }
            className={`w-full p-1 rounded-sm border flex items-center justify-between transition-all ${
              activeLead.controlMode === 'AI'
                ? 'border-[#00F0FF]/70 bg-[#00F0FF]/10 shadow-[0_0_20px_rgba(0,240,255,0.2)]'
                : 'border-[#F59E0B]/70 bg-[#F59E0B]/10 shadow-[0_0_20px_rgba(245,158,11,0.2)]'
            }`}
          >
            <span
              className={`flex-1 py-2 text-[11px] font-bold rounded-xs text-center transition-colors ${
                activeLead.controlMode === 'AI'
                  ? 'bg-[#00F0FF] text-[#030712]'
                  : 'text-slate-400'
              }`}
            >
              Piloto Automático (IA)
            </span>
            <span
              className={`flex-1 py-2 text-[11px] font-bold rounded-xs text-center transition-colors ${
                activeLead.controlMode === 'HUMAN'
                  ? 'bg-[#F59E0B] text-[#030712]'
                  : 'text-slate-400'
              }`}
            >
              Control Humano
            </span>
          </button>
        </div>

        {/* Funnel Stage Selector */}
        <div>
          <label className="block">
            <span className="text-xs font-semibold text-slate-300">
              Etapa del Embudo
            </span>
            <select
              value={activeLead.stage}
              onChange={(e) =>
                onUpdateLeadStage(activeLead.id, e.target.value as FunnelStage)
              }
              className="mt-1.5 w-full font-mono text-xs bg-[#030712] border border-[#00F0FF]/30 rounded-sm px-3 py-2 text-white focus:outline-none focus:border-[#00F0FF]"
            >
              {ALL_STAGES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Executive Summary generated by AI */}
        <div className="p-3.5 rounded-sm bg-[#030712]/90 border border-[#00F0FF]/25 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#00F0FF]">
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Resumen Ejecutivo (IA)</span>
          </div>

          <dl className="space-y-2.5 text-xs">
            <div>
              <dt className="text-slate-400">Vehículo buscado</dt>
              <dd className="text-white font-medium mt-0.5">
                {activeLead.summary.searchedVehicle}
              </dd>
            </div>
            <div>
              <dt className="text-slate-400">Presupuesto detectado</dt>
              <dd className="font-mono text-[#00F0FF] tabular-nums mt-0.5">
                {activeLead.summary.detectedBudgetMXN}
              </dd>
            </div>
            <div>
              <dt className="text-slate-400">Auto a cuenta</dt>
              <dd className="text-slate-200 mt-0.5">
                {activeLead.summary.tradeInVehicle}
              </dd>
            </div>
            {activeLead.summary.escalationReason && (
              <div className="pt-2 border-t border-[#F59E0B]/25">
                <dt className="text-[#F59E0B] font-semibold">Motivo de escalamiento</dt>
                <dd className="text-amber-100 mt-0.5">
                  {activeLead.summary.escalationReason}
                </dd>
              </div>
            )}
          </dl>
        </div>

        {lastVisionResult && (
          <div className="p-3.5 rounded-sm bg-[#030712]/90 border border-[#00F0FF]/35 space-y-2 text-xs">
            <div className="flex items-center gap-2 font-semibold text-[#00F0FF]">
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              <span>Último Análisis Visual</span>
            </div>
            <div className="text-white font-semibold">
              {lastVisionResult.identifiedBrand} {lastVisionResult.identifiedModel} (
              {lastVisionResult.estimatedYear})
            </div>
            <div className="text-slate-300">
              Estado: {lastVisionResult.aestheticCondition}
            </div>
            <div className="text-slate-400">
              Daños: {lastVisionResult.detectedDamage}
            </div>
            <div className="font-mono text-[11px] text-[#00F0FF]">
              Toma a cuenta: {lastVisionResult.tradeInViability}
            </div>
          </div>
        )}

        {/* 24-Hour WhatsApp Follow-Up Window */}
        <div className="p-3.5 rounded-sm bg-[#030712]/90 border border-[#00F0FF]/25 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
              <Clock className="w-3.5 h-3.5 text-[#00F0FF]" aria-hidden="true" />
              <span>Ventana WhatsApp 24h</span>
            </div>
            <span
              className={`font-mono text-[10px] font-bold ${
                windowStatus.isOpen ? 'text-[#00F0FF]' : 'text-[#EF4444]'
              }`}
            >
              {windowStatus.isOpen ? 'ABIERTA' : 'CERRADA'}
            </span>
          </div>

          <p className="font-mono text-[11px] text-slate-300 tabular-nums">
            {windowStatus.label}
          </p>

          <button
            type="button"
            onClick={() => onTriggerFollowUpTemplate(activeLead.id)}
            className="w-full py-2 px-3 text-xs font-semibold bg-[#00F0FF]/12 text-[#00F0FF] border border-[#00F0FF]/45 rounded-sm hover:bg-[#00F0FF]/22 transition-colors"
          >
            Disparar Plantilla de Seguimiento
          </button>
        </div>
      </aside>
    </main>
  );
}
