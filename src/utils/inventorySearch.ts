import type { Vehicle, VehicleCategory } from '../types';
import { calculateMonthlyPayment, formatMXN } from './finance';

export interface InventorySearchCriteria {
  query?: string;
  category?: VehicleCategory | string;
  maxPriceMXN?: number;
  minYear?: number;
  includeReserved?: boolean;
}

/**
 * Searches vehicles strictly excluding SOLD ('VENDIDO') units.
 * If includeReserved is false (default for direct sale recommendations),
 * prioritizes 'EN STOCK' vehicles first and optionally includes 'APARTADO' flagged clearly.
 */
export function searchAvailableVehicles(
  vehicles: Vehicle[],
  criteria: InventorySearchCriteria = {}
): Vehicle[] {
  const normalizedQuery = (criteria.query ?? '').trim().toLowerCase();
  const normalizedCategory = (criteria.category ?? '').trim().toLowerCase();
  const includeReserved = criteria.includeReserved ?? false;

  return vehicles
    .filter((v) => {
      // Sold vehicles must NEVER be returned as available stock
      if (v.status === 'VENDIDO') {
        return false;
      }
      if (!includeReserved && v.status === 'APARTADO') {
        return false;
      }
      if (normalizedCategory && normalizedCategory !== 'todos') {
        const cat = v.category.toLowerCase();
        if (!cat.includes(normalizedCategory) && !normalizedCategory.includes(cat)) {
          return false;
        }
      }
      if (typeof criteria.maxPriceMXN === 'number' && criteria.maxPriceMXN > 0) {
        if (v.priceMXN > criteria.maxPriceMXN) {
          return false;
        }
      }
      if (typeof criteria.minYear === 'number' && criteria.minYear > 0) {
        if (v.year < criteria.minYear) {
          return false;
        }
      }
      if (normalizedQuery) {
        const haystack = [
          v.brand,
          v.model,
          v.version,
          v.category,
          v.color,
          v.engineLabel,
          String(v.year),
        ]
          .join(' ')
          .toLowerCase();
        const terms = normalizedQuery.split(/\s+/).filter(Boolean);
        const matchesAll = terms.every((term) => haystack.includes(term));
        if (!matchesAll) {
          return false;
        }
      }
      return true;
    })
    .sort((a, b) => a.priceMXN - b.priceMXN);
}

export function formatVehicleWhatsAppCard(vehicle: Vehicle): string {
  const monthly = calculateMonthlyPayment(vehicle.priceMXN);
  const kmText = new Intl.NumberFormat('es-MX').format(vehicle.mileageKm);
  return [
    `*${vehicle.brand} ${vehicle.model} ${vehicle.year}* (${vehicle.version})`,
    `• Precio de contado: *${formatMXN(vehicle.priceMXN)} MXN*`,
    `• Mensualidad est.: *${formatMXN(monthly)}/mes* (20% enganche, 48m)`,
    `• Motorización: ${vehicle.engineLabel} · ${vehicle.horsepower} HP · ${vehicle.torqueNm} Nm`,
    `• Kilometraje: ${kmText} km · Rendimiento: ${vehicle.fuelEconomyKmL.toFixed(1)} km/l`,
    `• Estado actual: ${vehicle.status} · VIN: ${vehicle.vin}`,
  ].join('\n');
}
