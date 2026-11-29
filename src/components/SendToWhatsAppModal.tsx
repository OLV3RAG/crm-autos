import React, { useState } from 'react';
import { Send, UserPlus, X } from 'lucide-react';
import type { Lead, Vehicle } from '../types';
import { formatMXN } from '../utils/finance';

interface SendToWhatsAppModalProps {
  isOpen: boolean;
  vehicle: Vehicle | null;
  leads: Lead[];
  onClose: () => void;
  onDispatch: (leadId: string) => void | Promise<void>;
  onCreateAndDispatch: (name: string, phone: string) => void | Promise<void>;
}

export function SendToWhatsAppModal({
  isOpen,
  vehicle,
  leads,
  onClose,
  onDispatch,
  onCreateAndDispatch,
}: SendToWhatsAppModalProps) {
  const [selectedLeadId, setSelectedLeadId] = useState(leads[0]?.id ?? '');
  const [creatingNew, setCreatingNew] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('+52 ');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen || !vehicle) return null;

  const activeLeadId = leads.some((l) => l.id === selectedLeadId)
    ? selectedLeadId
    : leads[0]?.id ?? '';

  const handleConfirm = async () => {
    if (submitting) return;
    setError('');
    if (creatingNew) {
      if (!newName.trim() || newPhone.trim().length < 8) {
        setError('Ingresa nombre completo y teléfono WhatsApp válido.');
        return;
      }
    } else if (!activeLeadId) {
      return;
    }

    setSubmitting(true);
    try {
      if (creatingNew) {
        await onCreateAndDispatch(newName, newPhone);
      } else {
        await onDispatch(activeLeadId);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo enviar la ficha a WhatsApp.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="whatsapp-dispatch-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
    >
      <div className="tron-panel tron-panel-glow w-full max-w-md rounded-sm p-6 text-slate-100">
        <div className="flex items-center justify-between border-b border-[#00F0FF]/20 pb-3 mb-4">
          <h2 id="whatsapp-dispatch-title" className="font-display text-xl font-bold text-white">
            Enviar Ficha a WhatsApp
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar envío a WhatsApp"
            className="p-1.5 text-slate-400 hover:text-[#00F0FF] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="bg-[#030712] border border-[#00F0FF]/25 p-3 rounded-sm mb-4">
          <div className="text-xs text-[#00F0FF] font-mono">
            {vehicle.year} · {vehicle.category} · {vehicle.status}
          </div>
          <div className="font-display text-lg font-bold text-white">
            {vehicle.brand} {vehicle.model}
          </div>
          <div className="font-mono text-sm text-slate-300 tabular-nums">
            {formatMXN(vehicle.priceMXN)} MXN · VIN {vehicle.vin}
          </div>
        </div>

        <div className="flex items-center gap-2 mb-4">
          <button
            type="button"
            onClick={() => {
              setCreatingNew(false);
              setError('');
            }}
            className={`flex-1 py-1.5 text-xs font-semibold rounded-sm border transition-colors ${
              !creatingNew
                ? 'bg-[#00F0FF]/15 text-[#00F0FF] border-[#00F0FF]/60'
                : 'bg-[#030712] text-slate-400 border-slate-700 hover:text-white'
            }`}
          >
            Lead Existente
          </button>
          <button
            type="button"
            onClick={() => {
              setCreatingNew(true);
              setError('');
            }}
            className={`flex-1 py-1.5 text-xs font-semibold rounded-sm border transition-colors inline-flex items-center justify-center gap-1.5 ${
              creatingNew
                ? 'bg-[#00F0FF]/15 text-[#00F0FF] border-[#00F0FF]/60'
                : 'bg-[#030712] text-slate-400 border-slate-700 hover:text-white'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Nuevo Lead</span>
          </button>
        </div>

        {error && (
          <div className="mb-3 px-3 py-2 text-xs text-red-300 bg-red-500/15 border border-red-500/40 rounded-sm">
            {error}
          </div>
        )}

        {!creatingNew ? (
          <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
            {leads.map((lead) => {
              const selected = lead.id === activeLeadId;
              return (
                <button
                  key={lead.id}
                  type="button"
                  onClick={() => setSelectedLeadId(lead.id)}
                  className={`w-full text-left p-3 rounded-sm border transition-all flex items-center justify-between gap-3 ${
                    selected
                      ? 'bg-[#00F0FF]/12 border-[#00F0FF] text-white'
                      : 'bg-[#030712]/80 border-slate-800 text-slate-300 hover:border-[#00F0FF]/40'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate">{lead.name}</div>
                    <div className="font-mono text-xs text-slate-400 truncate">
                      {lead.phone} · {lead.stage}
                    </div>
                  </div>
                  <span className="font-mono text-[11px] text-[#00F0FF] shrink-0">
                    {lead.controlMode === 'AI' ? 'IA' : 'HUMANO'}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="space-y-3">
            <label className="block">
              <span className="text-xs font-medium text-slate-300">Nombre del prospecto</span>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Ej. Sofía Hernández"
                className="mt-1 w-full bg-[#030712] border border-[#00F0FF]/30 rounded-sm px-3 py-2 text-sm text-white focus:outline-none focus:border-[#00F0FF]"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-300">Teléfono WhatsApp</span>
              <input
                type="text"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                placeholder="+52 55 1234 5678"
                className="mt-1 w-full font-mono bg-[#030712] border border-[#00F0FF]/30 rounded-sm px-3 py-2 text-sm text-white focus:outline-none focus:border-[#00F0FF]"
              />
            </label>
          </div>
        )}

        <div className="flex items-center justify-end gap-3 mt-6 pt-4 border-t border-[#00F0FF]/20">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-300 hover:text-white border border-slate-700 rounded-sm"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={submitting}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#00F0FF] text-[#030712] rounded-sm hover:bg-[#5df5ff] transition-colors shadow-[0_0_20px_rgba(0,240,255,0.35)] disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{submitting ? 'Enviando…' : 'Enviar y Abrir CRM'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
