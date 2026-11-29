import type { Vehicle } from '../types';

export function formatMXN(amount: number): string {
  const safeAmount = Number.isFinite(amount) ? Math.round(amount) : 0;
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    maximumFractionDigits: 0,
  }).format(safeAmount);
}

/**
 * Computes estimated monthly financing payment in MXN.
 * Defaults: 20% down payment, 12.9% annual interest rate, 48 months.
 */
export function calculateMonthlyPayment(
  priceMXN: number,
  downPaymentRatio = 0.2,
  annualRate = 0.129,
  termMonths = 48
): number {
  if (priceMXN <= 0 || termMonths <= 0) {
    return 0;
  }
  const principal = priceMXN * (1 - downPaymentRatio);
  const monthlyRate = annualRate / 12;
  if (monthlyRate === 0) {
    return Math.round(principal / termMonths);
  }
  const factor = Math.pow(1 + monthlyRate, termMonths);
  const payment = (principal * (monthlyRate * factor)) / (factor - 1);
  return Math.round(payment);
}

export interface PerformanceBarMetric {
  key: 'horsepower' | 'torque' | 'mileage' | 'efficiency';
  label: string;
  displayValue: string;
  percentage: number;
}

export function computePerformanceMetrics(vehicle: Vehicle): PerformanceBarMetric[] {
  // Normalize against high-performance automotive upper bounds
  const hpPct = Math.min(100, Math.max(12, Math.round((vehicle.horsepower / 700) * 100)));
  const torquePct = Math.min(100, Math.max(15, Math.round((vehicle.torqueNm / 950) * 100)));

  // Inverted mileage: 0 km => 100%, 80,000+ km => 15%
  const clampedKm = Math.min(80000, Math.max(0, vehicle.mileageKm));
  const mileagePct = Math.round(100 - (clampedKm / 80000) * 85);

  // Fuel economy / efficiency: up to 24 km/l equivalent => 100%
  const efficiencyPct = Math.min(
    100,
    Math.max(14, Math.round((vehicle.fuelEconomyKmL / 22) * 100))
  );

  return [
    {
      key: 'horsepower',
      label: 'Potencia',
      displayValue: `${vehicle.horsepower} HP`,
      percentage: hpPct,
    },
    {
      key: 'torque',
      label: 'Torque / Motor',
      displayValue: `${vehicle.torqueNm} Nm · ${vehicle.engineLabel}`,
      percentage: torquePct,
    },
    {
      key: 'mileage',
      label: 'Kilometraje',
      displayValue: `${new Intl.NumberFormat('es-MX').format(vehicle.mileageKm)} km`,
      percentage: mileagePct,
    },
    {
      key: 'efficiency',
      label: 'Rendimiento',
      displayValue: `${vehicle.fuelEconomyKmL.toFixed(1)} km/l eq.`,
      percentage: efficiencyPct,
    },
  ];
}

export interface WhatsAppWindowStatus {
  isOpen: boolean;
  remainingHours: number;
  remainingMinutes: number;
  label: string;
}

export function getWhatsAppWindowStatus(
  lastCustomerMessageAt: string,
  nowMs = Date.now()
): WhatsAppWindowStatus {
  const lastMs = Date.parse(lastCustomerMessageAt);
  if (Number.isNaN(lastMs)) {
    return {
      isOpen: false,
      remainingHours: 0,
      remainingMinutes: 0,
      label: 'Ventana expirada · Requiere plantilla',
    };
  }
  const windowDurationMs = 24 * 60 * 60 * 1000;
  const elapsedMs = Math.max(0, nowMs - lastMs);
  const remainingMs = windowDurationMs - elapsedMs;

  if (remainingMs <= 0) {
    return {
      isOpen: false,
      remainingHours: 0,
      remainingMinutes: 0,
      label: 'Ventana cerrada (24h+) · Requiere plantilla Meta',
    };
  }

  const totalMinutes = Math.floor(remainingMs / 60000);
  const remainingHours = Math.floor(totalMinutes / 60);
  const remainingMinutes = totalMinutes % 60;

  return {
    isOpen: true,
    remainingHours,
    remainingMinutes,
    label: `Activa · ${remainingHours}h ${String(remainingMinutes).padStart(2, '0')}m restantes`,
  };
}
