import React from 'react';
import { Plus } from 'lucide-react';
import type { AppRoute } from '../types';

interface TopNavProps {
  currentRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  onOpenNewVehicle: () => void;
  dbMode: 'local' | 'live';
}

const NAV_ITEMS: Array<{ route: AppRoute; label: string }> = [
  { route: '/inventory', label: 'Inventario' },
  { route: '/crm', label: 'Centro CRM' },
  { route: '/settings', label: 'Arquitectura' },
];

export function TopNav({ currentRoute, onNavigate, onOpenNewVehicle, dbMode }: TopNavProps) {
  return (
    <header className="h-14 w-full border-b border-[#00F0FF]/25 bg-[#030712]/90 backdrop-blur-md px-4 md:px-6 flex items-center justify-between gap-8 sticky top-0 z-40">
      <span
        data-testid="db-status"
        className={`pointer-events-none absolute right-4 md:right-6 top-0.5 font-mono text-[9px] tracking-[0.14em] leading-none whitespace-nowrap select-none ${
          dbMode === 'live' ? 'text-[#00F0FF]' : 'text-slate-500'
        }`}
      >
        {dbMode === 'live' ? 'DB: SUPABASE LIVE' : 'DB: LOCAL DEMO'}
      </span>
      {/* Zone 1: Single text element Brand wordmark */}
      <a
        href="/inventory"
        onClick={(e) => {
          e.preventDefault();
          onNavigate('/inventory');
        }}
        className="font-display text-2xl font-extrabold tracking-wider text-white hover:text-[#00F0FF] transition-colors whitespace-nowrap shrink-0"
      >
        APEX DRIVE
      </a>

      {/* Zone 2: Concise single-line navigation links */}
      <nav aria-label="Navegación principal" className="flex items-center gap-6 overflow-x-auto">
        {NAV_ITEMS.map((item) => {
          const isActive = currentRoute === item.route;
          return (
            <a
              key={item.route}
              href={item.route}
              onClick={(e) => {
                e.preventDefault();
                onNavigate(item.route);
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`relative py-4 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                isActive
                  ? 'text-[#00F0FF]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {item.label}
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#00F0FF] shadow-[0_0_10px_#00F0FF]"
                />
              )}
            </a>
          );
        })}
      </nav>

      {/* Zone 3: Single primary action */}
      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onOpenNewVehicle}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold tracking-wide bg-[#00F0FF]/15 text-[#00F0FF] border border-[#00F0FF]/50 rounded-sm hover:bg-[#00F0FF]/25 hover:shadow-[0_0_16px_rgba(0,240,255,0.3)] transition-all whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#00F0FF]"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Nuevo Auto</span>
        </button>
      </div>
    </header>
  );
}
