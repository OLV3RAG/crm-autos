import React, { useState } from 'react';
import { Check, Copy, Database, RotateCcw, Server, Smartphone } from 'lucide-react';
import setupSql from '../../supabase/setup.sql?raw';
import whatsappWebhookSource from '../../api/webhook/whatsapp.ts?raw';
import type { ProductionSettings } from '../types';

interface SettingsArchitectureProps {
  settings: ProductionSettings;
  onSaveSettings: (next: ProductionSettings) => void;
  onResetDemoData: () => void;
}

export function SettingsArchitecture({
  settings,
  onSaveSettings,
  onResetDemoData,
}: SettingsArchitectureProps) {
  const [supabaseUrl, setSupabaseUrl] = useState(settings.supabaseUrl);
  const [supabaseAnonKey, setSupabaseAnonKey] = useState(settings.supabaseAnonKey);
  const [whatsappPhoneId, setWhatsappPhoneId] = useState(settings.whatsappPhoneId);
  const [autoSyncEnabled, setAutoSyncEnabled] = useState(settings.autoSyncEnabled);
  const [activeTab, setActiveTab] = useState<'sql' | 'webhook'>('sql');
  const [copied, setCopied] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');
  const [formError, setFormError] = useState('');

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (supabaseUrl.trim() && !supabaseUrl.trim().startsWith('https://')) {
      setFormError('SUPABASE_URL debe iniciar con https://');
      return;
    }
    onSaveSettings({
      supabaseUrl: supabaseUrl.trim(),
      supabaseAnonKey: supabaseAnonKey.trim(),
      whatsappPhoneId: whatsappPhoneId.trim(),
      autoSyncEnabled,
    });
    setSavedNotice('Configuración guardada localmente para tu entorno de producción.');
    setTimeout(() => setSavedNotice(''), 3500);
  };

  const handleCopy = async () => {
    const content = activeTab === 'sql' ? setupSql : whatsappWebhookSource;
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <main
      data-testid="settings-architecture"
      className="max-w-7xl mx-auto px-4 md:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6"
    >
      {/* Left: Production Credentials & Persistence */}
      <section className="lg:col-span-5 tron-panel rounded-sm p-5 space-y-5 h-fit">
        <div className="border-b border-[#00F0FF]/20 pb-3">
          <h1 className="font-display text-2xl font-bold tracking-wide text-white">
            Arquitectura y Producción
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Conecta opcionalmente tu proyecto de Supabase y Meta WhatsApp Cloud API para persistir fuera de la sesión local.
          </p>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          {formError && (
            <div className="px-3 py-2 text-xs text-red-300 bg-red-500/15 border border-red-500/40 rounded-sm">
              {formError}
            </div>
          )}
          {savedNotice && (
            <div className="px-3 py-2 text-xs text-[#00F0FF] bg-[#00F0FF]/12 border border-[#00F0FF]/45 rounded-sm">
              {savedNotice}
            </div>
          )}

          <label className="block">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300">
              <Database className="w-3.5 h-3.5 text-[#00F0FF]" aria-hidden="true" />
              <span>SUPABASE_URL</span>
            </span>
            <input
              type="url"
              value={supabaseUrl}
              onChange={(e) => setSupabaseUrl(e.target.value)}
              placeholder="https://tu-proyecto.supabase.co"
              className="mt-1.5 w-full font-mono text-xs bg-[#030712] border border-[#00F0FF]/30 rounded-sm px-3 py-2 text-white placeholder:text-slate-600 focus:outline-none focus:border-[#00F0FF]"
            />
          </label>

          <label className="block">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300">
              <Server className="w-3.5 h-3.5 text-[#00F0FF]" aria-hidden="true" />
              <span>SUPABASE_ANON_KEY</span>
            </span>
            <input
              type="password"
              value={supabaseAnonKey}
              onChange={(e) => setSupabaseAnonKey(e.target.value)}
              placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6..."
              className="mt-1.5 w-full font-mono text-xs bg-[#030712] border border-[#00F0FF]/30 rounded-sm px-3 py-2 text-white placeholder:text-slate-600 focus:outline-none focus:border-[#00F0FF]"
            />
          </label>

          <label className="block">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300">
              <Smartphone className="w-3.5 h-3.5 text-[#00F0FF]" aria-hidden="true" />
              <span>WHATSAPP_PHONE_ID</span>
            </span>
            <input
              type="text"
              value={whatsappPhoneId}
              onChange={(e) => setWhatsappPhoneId(e.target.value)}
              placeholder="104928174920183"
              className="mt-1.5 w-full font-mono text-xs bg-[#030712] border border-[#00F0FF]/30 rounded-sm px-3 py-2 text-white placeholder:text-slate-600 focus:outline-none focus:border-[#00F0FF]"
            />
          </label>

          <label className="flex items-center gap-2.5 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={autoSyncEnabled}
              onChange={(e) => setAutoSyncEnabled(e.target.checked)}
              className="w-4 h-4 accent-[#00F0FF]"
            />
            <span className="text-xs text-slate-300">
              Habilitar sincronización automática al detectar credenciales válidas
            </span>
          </label>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#00F0FF]/20">
            <button
              type="button"
              onClick={onResetDemoData}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-300 border border-slate-700 rounded-sm hover:border-[#F59E0B] hover:text-[#F59E0B] transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Restaurar Catálogo Demo</span>
            </button>

            <button
              type="submit"
              className="px-4 py-2 text-xs font-bold bg-[#00F0FF] text-[#030712] rounded-sm hover:bg-[#5df4ff] shadow-[0_0_18px_rgba(0,240,255,0.3)] transition-colors"
            >
              Guardar Credenciales
            </button>
          </div>
        </form>
      </section>

      {/* Right: SQL Schema & Webhook Ready to Deploy */}
      <section className="lg:col-span-7 tron-panel rounded-sm flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#00F0FF]/20 flex flex-wrap items-center justify-between gap-3">
          <div role="tablist" aria-label="Código de arquitectura" className="flex items-center gap-2">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'sql'}
              onClick={() => setActiveTab('sql')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-sm transition-colors ${
                activeTab === 'sql'
                  ? 'bg-[#00F0FF]/20 text-[#00F0FF] border border-[#00F0FF]/50'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              Esquema SQL (Supabase)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'webhook'}
              onClick={() => setActiveTab('webhook')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-sm transition-colors ${
                activeTab === 'webhook'
                  ? 'bg-[#00F0FF]/20 text-[#00F0FF] border border-[#00F0FF]/50'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              Webhook WhatsApp Cloud API
            </button>
          </div>

          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#030712] border border-[#00F0FF]/40 text-[#00F0FF] rounded-sm hover:bg-[#00F0FF]/15 transition-colors"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Copiado</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Copiar Código</span>
              </>
            )}
          </button>
        </div>

        <div className="p-4 bg-[#030712]/90 overflow-x-auto flex-1 max-h-[600px]">
          <pre className="font-mono text-xs leading-relaxed text-slate-200 whitespace-pre">
            <code>{activeTab === 'sql' ? setupSql : whatsappWebhookSource}</code>
          </pre>
        </div>
      </section>
    </main>
  );
}
