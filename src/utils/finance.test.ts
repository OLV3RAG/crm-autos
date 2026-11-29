import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateMonthlyPayment,
  computePerformanceMetrics,
  formatMXN,
  getWhatsAppWindowStatus,
} from './finance';
import type { Vehicle } from '../types';

const sampleVehicle: Vehicle = {
  id: 'veh-1',
  brand: 'Porsche',
  model: '911 Carrera GTS',
  year: 2024,
  version: 'PDK Coupe',
  vin: 'WP0AB2A9XRS224109',
  category: 'Deportivo',
  status: 'EN STOCK',
  priceMXN: 2980000,
  horsepower: 473,
  torqueNm: 570,
  engineLabel: '3.0L Boxer Biturbo',
  mileageKm: 4200,
  fuelEconomyKmL: 9.2,
  transmission: 'PDK 8 vel.',
  drivetrain: 'RWD',
  color: 'Gris Crayón',
  imageUrl: '/src/assets/images/car_porsche_911_1795647438593.jpg',
};

test('formatMXN formats Mexican pesos without decimals', () => {
  const formatted = formatMXN(2980000);
  assert.match(formatted, /2,980,000/);
});

test('calculateMonthlyPayment computes realistic amortized payment', () => {
  const monthly = calculateMonthlyPayment(1000000, 0.2, 0.12, 48);
  // 800,000 at 1%/month over 48 months ≈ 21,067 MXN
  assert.ok(monthly > 20500 && monthly < 21500, `Unexpected monthly: ${monthly}`);
  assert.equal(calculateMonthlyPayment(0), 0);
});

test('computePerformanceMetrics returns 4 bounded bars and inverts mileage', () => {
  const lowKmMetrics = computePerformanceMetrics({ ...sampleVehicle, mileageKm: 2000 });
  const highKmMetrics = computePerformanceMetrics({ ...sampleVehicle, mileageKm: 65000 });

  assert.equal(lowKmMetrics.length, 4);
  const lowKmBar = lowKmMetrics.find((m) => m.key === 'mileage')!;
  const highKmBar = highKmMetrics.find((m) => m.key === 'mileage')!;
  assert.ok(lowKmBar.percentage > highKmBar.percentage);
  for (const m of lowKmMetrics) {
    assert.ok(m.percentage >= 0 && m.percentage <= 100);
  }
});

test('getWhatsAppWindowStatus detects open vs expired 24h window', () => {
  const now = Date.parse('2026-11-25T15:00:00Z');
  const openStatus = getWhatsAppWindowStatus('2026-11-25T10:30:00Z', now);
  assert.equal(openStatus.isOpen, true);
  assert.equal(openStatus.remainingHours, 19);
  assert.equal(openStatus.remainingMinutes, 30);

  const expiredStatus = getWhatsAppWindowStatus('2026-11-24T14:00:00Z', now);
  assert.equal(expiredStatus.isOpen, false);
  assert.equal(expiredStatus.remainingHours, 0);
});
