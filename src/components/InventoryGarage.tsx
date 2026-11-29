import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Edit3,
  MessageSquare,
  SlidersHorizontal,
} from 'lucide-react';
import type { Vehicle, VehicleStatus } from '../types';
import {
  calculateMonthlyPayment,
  computePerformanceMetrics,
  formatMXN,
} from '../utils/finance';
import { VehicleImage } from './VehicleImage';

interface InventoryGarageProps {
  vehicles: Vehicle[];
  selectedVehicleId: string;
  isModalOpen: boolean;
  onSelectVehicle: (id: string) => void;
  onChangeStatus: (id: string, status: VehicleStatus) => void;
  onOpenEditVehicle: (vehicle: Vehicle) => void;
  onOpenAddVehicle: () => void;
  onOpenSendToWhatsApp: (vehicle: Vehicle) => void;
}

const STATUS_BADGE_STYLES: Record<VehicleStatus, string> = {
  'EN STOCK':
    'text-[#00F0FF] bg-[#00F0FF]/12 border-[#00F0FF]/60 shadow-[0_0_14px_rgba(0,240,255,0.28)]',
  APARTADO:
    'text-[#F59E0B] bg-[#F59E0B]/12 border-[#F59E0B]/60 shadow-[0_0_14px_rgba(245,158,11,0.28)]',
  VENDIDO:
    'text-[#EF4444] bg-[#EF4444]/12 border-[#EF4444]/60 shadow-[0_0_14px_rgba(239,68,68,0.28)]',
};

const TERM_OPTIONS = [36, 48, 60] as const;

export function InventoryGarage({
  vehicles,
  selectedVehicleId,
  isModalOpen,
  onSelectVehicle,
  onChangeStatus,
  onOpenEditVehicle,
  onOpenAddVehicle,
  onOpenSendToWhatsApp,
}: InventoryGarageProps) {
  const [termMonths, setTermMonths] = useState<number>(48);
  const dragStartXRef = useRef<number | null>(null);
  const filmstripRef = useRef<HTMLDivElement | null>(null);

  const activeIndex = useMemo(() => {
    const idx = vehicles.findIndex((v) => v.id === selectedVehicleId);
    return idx >= 0 ? idx : 0;
  }, [vehicles, selectedVehicleId]);

  const activeVehicle = vehicles[activeIndex] ?? vehicles[0];

  const goPrev = useCallback(() => {
    if (vehicles.length <= 1) return;
    const prevIdx = (activeIndex - 1 + vehicles.length) % vehicles.length;
    onSelectVehicle(vehicles[prevIdx].id);
  }, [activeIndex, vehicles, onSelectVehicle]);

  const goNext = useCallback(() => {
    if (vehicles.length <= 1) return;
    const nextIdx = (activeIndex + 1) % vehicles.length;
    onSelectVehicle(vehicles[nextIdx].id);
  }, [activeIndex, vehicles, onSelectVehicle]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isModalOpen) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNext();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [goPrev, goNext, isModalOpen]);

  useEffect(() => {
    if (!filmstripRef.current || !activeVehicle) return;
    const el = filmstripRef.current.querySelector<HTMLElement>(
      `[data-thumb-id="${activeVehicle.id}"]`
    );
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [activeVehicle]);

  if (!activeVehicle) {
    return (
      <div className="min-h-[calc(100vh-3.5rem)] flex flex-col items-center justify-center p-8 text-center">
        <p className="text-slate-300 mb-4">No hay vehículos cargados en el inventario.</p>
        <button
          type="button"
          onClick={onOpenAddVehicle}
          className="px-4 py-2 text-xs font-semibold bg-[#00F0FF] text-[#030712] rounded-sm"
        >
          Agregar Primer Vehículo
        </button>
      </div>
    );
  }

  const monthlyPayment = calculateMonthlyPayment(
    activeVehicle.priceMXN,
    0.2,
    0.129,
    termMonths
  );
  const perfMetrics = computePerformanceMetrics(activeVehicle);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragStartXRef.current = e.clientX;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartXRef.current === null) return;
    const delta = e.clientX - dragStartXRef.current;
    dragStartXRef.current = null;
    if (Math.abs(delta) > 45) {
      if (delta > 0) goPrev();
      else goNext();
    }
  };

  return (
    <main
      data-testid="inventory-garage"
      className="min-h-[calc(100vh-3.5rem)] lg:h-[calc(100vh-3.5rem)] w-full flex flex-col justify-between overflow-x-hidden lg:overflow-hidden relative px-4 md:px-8 py-4 select-none"
    >
      {/* Top HUD Row: Left Identity + Right Pricing */}
      <div className="relative z-20 grid grid-cols-1 lg:grid-cols-2 gap-4 items-start pointer-events-none">
        {/* Top-Left HUD */}
        <section
          aria-label="Identidad del vehículo seleccionado"
          className="tron-panel tron-panel-glow rounded-sm p-4 max-w-xl pointer-events-auto"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 mb-1.5">
            <div className="flex items-center gap-2 text-xs font-mono text-[#00F0FF]">
              <span>{activeVehicle.brand.toUpperCase()}</span>
              <span aria-hidden="true">/</span>
              <span>{activeVehicle.year}</span>
              <span aria-hidden="true">/</span>
              <span>{activeVehicle.category}</span>
            </div>
            <span
              data-testid="active-vehicle-status"
              className={`font-mono text-[11px] font-bold tracking-wider px-2.5 py-0.5 rounded-sm border ${
                STATUS_BADGE_STYLES[activeVehicle.status]
              }`}
            >
              {activeVehicle.status}
            </span>
          </div>

          <h1
            data-testid="active-vehicle-title"
            className="font-display text-3xl md:text-4xl font-extrabold tracking-wide text-white leading-none text-balance"
          >
            {activeVehicle.brand} {activeVehicle.model}
          </h1>

          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-300">
            <span>{activeVehicle.version}</span>
            <span aria-hidden="true" className="text-[#00F0FF]/50">
              ·
            </span>
            <span className="font-mono text-slate-400">VIN {activeVehicle.vin}</span>
            <span aria-hidden="true" className="text-[#00F0FF]/50">
              ·
            </span>
            <span>{activeVehicle.color}</span>
          </div>

          {/* Quick Live Status Switcher */}
          <div className="mt-3 pt-2.5 border-t border-[#00F0FF]/15 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-slate-400">
              Disponibilidad en tiempo real:
            </span>
            <div
              role="group"
              aria-label="Cambiar estado de disponibilidad"
              className="inline-flex items-center gap-1 bg-[#030712] p-0.5 border border-slate-800 rounded-sm"
            >
              {(['EN STOCK', 'APARTADO', 'VENDIDO'] as VehicleStatus[]).map((st) => {
                const isCurrent = activeVehicle.status === st;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => onChangeStatus(activeVehicle.id, st)}
                    className={`px-2 py-0.5 font-mono text-[10px] font-semibold rounded-sm transition-colors ${
                      isCurrent
                        ? st === 'EN STOCK'
                          ? 'bg-[#00F0FF]/20 text-[#00F0FF]'
                          : st === 'APARTADO'
                            ? 'bg-[#F59E0B]/20 text-[#F59E0B]'
                            : 'bg-[#EF4444]/20 text-[#EF4444]'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {st}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Top-Right HUD: Price & Financing */}
        <section
          aria-label="Precio y financiamiento estimado"
          className="tron-panel tron-panel-glow rounded-sm p-4 lg:ml-auto w-full max-w-sm pointer-events-auto"
        >
          <div className="flex items-center justify-between gap-4">
            <span className="text-xs text-slate-400">Precio de contado</span>
            <span className="font-mono text-[11px] text-[#00F0FF]">
              Unidad {activeIndex + 1} / {vehicles.length}
            </span>
          </div>
          <div
            data-testid="active-vehicle-price"
            className="font-mono text-2xl md:text-3xl font-bold text-white tabular-nums mt-0.5"
          >
            {formatMXN(activeVehicle.priceMXN)}{' '}
            <span className="text-xs font-medium text-[#00F0FF]">MXN</span>
          </div>

          <div className="mt-2.5 pt-2.5 border-t border-[#00F0FF]/15 flex items-center justify-between gap-3">
            <div>
              <div className="text-[11px] text-slate-400">
                Mensualidad est. (20% eng.)
              </div>
              <div className="font-mono text-base font-semibold text-[#00F0FF] tabular-nums">
                {formatMXN(monthlyPayment)}/mes
              </div>
            </div>
            <div
              role="group"
              aria-label="Plazo de financiamiento"
              className="inline-flex bg-[#030712] border border-slate-800 p-0.5 rounded-sm"
            >
              {TERM_OPTIONS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setTermMonths(m)}
                  className={`px-2 py-1 font-mono text-[11px] rounded-sm transition-colors ${
                    termMonths === m
                      ? 'bg-[#00F0FF]/20 text-[#00F0FF] font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {m}m
                </button>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* Center 3D Coverflow Carousel + Holographic Turntable */}
      <div
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        className="relative flex-1 min-h-[270px] md:min-h-[320px] flex items-center justify-center my-2 cursor-grab active:cursor-grabbing"
        style={{ perspective: '1400px' }}
      >
        {/* Holographic Cyan Neon Circular Platform */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-3 md:bottom-5 left-1/2 -translate-x-1/2 w-[340px] sm:w-[540px] md:w-[680px] h-[92px] md:h-[120px] flex items-center justify-center"
        >
          <div className="w-full h-full rounded-[100%] border border-[#00F0FF]/55 bg-[radial-gradient(ellipse_at_center,rgba(0,240,255,0.22)_0%,rgba(2,132,199,0.08)_48%,transparent_72%)] shadow-[0_0_50px_rgba(0,240,255,0.24),inset_0_0_24px_rgba(0,240,255,0.22)]" />
          <div className="absolute inset-3 rounded-[100%] border border-dashed border-[#00F0FF]/40" />
          <div className="absolute inset-x-16 inset-y-6 rounded-[100%] border border-[#00F0FF]/30" />
        </div>

        {/* Left Carousel Button */}
        <button
          type="button"
          onClick={goPrev}
          aria-label="Vehículo anterior"
          className="absolute left-1 md:left-4 z-30 w-11 h-11 flex items-center justify-center tron-panel rounded-sm text-[#00F0FF] hover:bg-[#00F0FF]/20 hover:shadow-[0_0_18px_rgba(0,240,255,0.35)] transition-all focus-visible:outline-2 focus-visible:outline-[#00F0FF]"
        >
          <ChevronLeft className="w-6 h-6" />
        </button>

        {/* 3D Coverflow Items */}
        <div className="relative w-full h-full flex items-center justify-center overflow-visible">
          {vehicles.map((vehicle, index) => {
            let offset = index - activeIndex;
            const half = Math.floor(vehicles.length / 2);
            if (offset > half) offset -= vehicles.length;
            if (offset < -half) offset += vehicles.length;

            if (Math.abs(offset) > 2) return null;

            const isCenter = offset === 0;
            const translateX = offset * 340;
            const translateZ = isCenter ? 0 : Math.abs(offset) === 1 ? -190 : -340;
            const rotateY = offset === 0 ? 0 : offset < 0 ? 22 : -22;
            const scale = isCenter ? 1 : Math.abs(offset) === 1 ? 0.72 : 0.52;
            const opacity = isCenter ? 1 : Math.abs(offset) === 1 ? 0.42 : 0.14;
            const zIndex = isCenter ? 20 : Math.abs(offset) === 1 ? 10 : 5;

            return (
              <div
                key={vehicle.id}
                onClick={() => {
                  if (!isCenter) onSelectVehicle(vehicle.id);
                }}
                style={{
                  transform: `translate3d(${translateX}px, 0px, ${translateZ}px) rotateY(${rotateY}deg) scale(${scale})`,
                  opacity,
                  zIndex,
                  transition:
                    'transform 420ms cubic-bezier(0.16, 1, 0.3, 1), opacity 380ms ease',
                }}
                className={`absolute w-[82vw] max-w-[540px] aspect-[16/9] ${
                  isCenter ? 'pointer-events-none' : 'cursor-pointer hidden sm:block'
                }`}
              >
                  <div
                  className={`w-full h-full rounded-sm overflow-hidden border transition-colors relative ${
                    isCenter
                      ? 'border-[#00F0FF]/55 shadow-[0_28px_65px_rgba(0,0,0,0.9),0_0_36px_rgba(0,240,255,0.22)]'
                      : 'border-[#00F0FF]/20'
                  }`}
                >
                  <VehicleImage
                    src={vehicle.imageUrl}
                    alt={`${vehicle.brand} ${vehicle.model} ${vehicle.year}`}
                    className="w-full h-full object-cover"
                    fallbackLabel={`${vehicle.brand} ${vehicle.model}`}
                  />
                  {isCenter && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-[#00F0FF]/15 to-transparent"
                    />
                  )}
                  {!isCenter && (
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#030712]/90 to-transparent p-3">
                      <div className="font-display text-lg font-bold text-white">
                        {vehicle.brand} {vehicle.model}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Right Carousel Button */}
        <button
          type="button"
          onClick={goNext}
          aria-label="Siguiente vehículo"
          className="absolute right-1 md:right-4 z-30 w-11 h-11 flex items-center justify-center tron-panel rounded-sm text-[#00F0FF] hover:bg-[#00F0FF]/20 hover:shadow-[0_0_18px_rgba(0,240,255,0.35)] transition-all focus-visible:outline-2 focus-visible:outline-[#00F0FF]"
        >
          <ChevronRight className="w-6 h-6" />
        </button>
      </div>

      {/* Bottom HUD Row + Filmstrip */}
      <div className="relative z-20 space-y-3">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
          {/* Bottom-Left HUD: Animated Performance Bars */}
          <section
            aria-label="Barras de performance del vehículo"
            className="lg:col-span-6 tron-panel tron-panel-glow rounded-sm p-3.5"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2.5">
              {perfMetrics.map((metric) => (
                <div key={metric.key}>
                  <div className="flex items-center justify-between gap-2 text-xs mb-1">
                    <span className="text-slate-300 font-medium shrink-0">{metric.label}</span>
                    <span className="font-mono text-[11px] text-[#00F0FF] tabular-nums truncate max-w-[220px]">
                      {metric.displayValue}
                    </span>
                  </div>
                  <div className="h-2 w-full bg-[#030712] border border-[#00F0FF]/25 rounded-xs overflow-hidden">
                    <div
                      className="h-full w-full bg-gradient-to-r from-[#0284C7] to-[#00F0FF] shadow-[0_0_10px_rgba(0,240,255,0.55)] origin-left transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]"
                      style={{ transform: `scaleX(${metric.percentage / 100})` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Bottom-Right HUD: Primary Actions */}
          <section
            aria-label="Acciones del vehículo"
            className="lg:col-span-6 flex flex-wrap items-center justify-start lg:justify-end gap-3"
          >
            <button
              type="button"
              onClick={() => onOpenEditVehicle(activeVehicle)}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold tron-panel text-slate-100 rounded-sm hover:border-[#00F0FF] hover:text-[#00F0FF] transition-all whitespace-nowrap shrink-0"
            >
              <Edit3 className="w-4 h-4" aria-hidden="true" />
              <span>Editar Auto</span>
            </button>

            <button
              type="button"
              onClick={onOpenAddVehicle}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold tron-panel text-slate-100 rounded-sm hover:border-[#00F0FF] hover:text-[#00F0FF] transition-all whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
              <span>Agregar Auto</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenSendToWhatsApp(activeVehicle)}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold bg-[#00F0FF] text-[#030712] rounded-sm hover:bg-[#66f6ff] shadow-[0_0_24px_rgba(0,240,255,0.4)] transition-all whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-white"
            >
              <MessageSquare className="w-4 h-4" aria-hidden="true" />
              <span>Enviar Ficha a WhatsApp</span>
            </button>
          </section>
        </div>

        {/* Bottom Filmstrip Thumbnails */}
        <div
          ref={filmstripRef}
          aria-label="Selector rápido de vehículos"
          className="flex items-center gap-2.5 overflow-x-auto pb-1 pt-0.5"
        >
          {vehicles.map((v) => {
            const isSelected = v.id === activeVehicle.id;
            return (
              <button
                key={v.id}
                type="button"
                data-thumb-id={v.id}
                onClick={() => onSelectVehicle(v.id)}
                className={`group shrink-0 w-40 p-1.5 rounded-sm border text-left transition-all flex items-center gap-2.5 ${
                  isSelected
                    ? 'bg-[#090F1E] border-[#00F0FF] shadow-[0_0_14px_rgba(0,240,255,0.28)]'
                    : 'bg-[#090F1E]/60 border-slate-800/90 hover:border-[#00F0FF]/45 opacity-75 hover:opacity-100'
                }`}
              >
                <div className="w-14 h-9 rounded-xs overflow-hidden shrink-0 bg-[#030712]">
                  <VehicleImage
                    src={v.imageUrl}
                    alt={`${v.brand} ${v.model}`}
                    className="w-full h-full object-cover"
                    fallbackLabel={v.brand}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-semibold text-white truncate">
                    {v.model}
                  </div>
                  <div className="font-mono text-[10px] text-[#00F0FF] tabular-nums truncate">
                    {formatMXN(v.priceMXN)}
                  </div>
                  <div
                    className={`font-mono text-[9px] truncate ${
                      v.status === 'EN STOCK'
                        ? 'text-slate-400'
                        : v.status === 'APARTADO'
                          ? 'text-[#F59E0B]'
                          : 'text-[#EF4444]'
                    }`}
                  >
                    {v.status}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </main>
  );
}
