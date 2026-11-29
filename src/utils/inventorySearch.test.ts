import test from 'node:test';
import assert from 'node:assert/strict';
import { formatVehicleWhatsAppCard, searchAvailableVehicles } from './inventorySearch';
import type { Vehicle } from '../types';

const mockVehicles: Vehicle[] = [
  {
    id: '1',
    brand: 'Porsche',
    model: '911 Carrera GTS',
    year: 2024,
    version: 'PDK',
    vin: 'VIN001',
    category: 'Deportivo',
    status: 'VENDIDO',
    priceMXN: 2980000,
    horsepower: 473,
    torqueNm: 570,
    engineLabel: '3.0L Biturbo',
    mileageKm: 4200,
    fuelEconomyKmL: 9.2,
    transmission: 'PDK',
    drivetrain: 'RWD',
    color: 'Gris',
    imageUrl: '/car1.jpg',
  },
  {
    id: '2',
    brand: 'CUPRA',
    model: 'Formentor VZ',
    year: 2024,
    version: '2.0 TSI 310HP',
    vin: 'VIN002',
    category: 'SUV',
    status: 'EN STOCK',
    priceMXN: 949000,
    horsepower: 310,
    torqueNm: 400,
    engineLabel: '2.0L Turbo',
    mileageKm: 6800,
    fuelEconomyKmL: 12.8,
    transmission: 'DSG 7',
    drivetrain: '4Drive',
    color: 'Azul Petróleo',
    imageUrl: '/car2.jpg',
  },
  {
    id: '3',
    brand: 'Ford',
    model: 'F-150 Raptor',
    year: 2024,
    version: 'High Output',
    vin: 'VIN003',
    category: 'Pickup',
    status: 'APARTADO',
    priceMXN: 2150000,
    horsepower: 450,
    torqueNm: 691,
    engineLabel: '3.5L EcoBoost V6',
    mileageKm: 3100,
    fuelEconomyKmL: 7.5,
    transmission: 'Auto 10 vel.',
    drivetrain: '4x4',
    color: 'Gris Avalancha',
    imageUrl: '/car3.jpg',
  },
  {
    id: '4',
    brand: 'Toyota',
    model: 'Tacoma TRD Pro',
    year: 2024,
    version: 'i-FORCE MAX',
    vin: 'VIN004',
    category: 'Pickup',
    status: 'EN STOCK',
    priceMXN: 1280000,
    horsepower: 326,
    torqueNm: 630,
    engineLabel: '2.4L Híbrido Turbo',
    mileageKm: 1900,
    fuelEconomyKmL: 11.4,
    transmission: 'Auto 8 vel.',
    drivetrain: '4WD',
    color: 'Gris Oscuro',
    imageUrl: '/car4.jpg',
  },
];

test('searchAvailableVehicles strictly excludes VENDIDO units even with matching query', () => {
  const results = searchAvailableVehicles(mockVehicles, { query: 'Porsche', includeReserved: true });
  assert.equal(results.length, 0);
});

test('searchAvailableVehicles excludes APARTADO by default unless includeReserved is true', () => {
  const stockOnly = searchAvailableVehicles(mockVehicles, { category: 'Pickup' });
  assert.equal(stockOnly.length, 1);
  assert.equal(stockOnly[0].model, 'Tacoma TRD Pro');

  const withReserved = searchAvailableVehicles(mockVehicles, {
    category: 'Pickup',
    includeReserved: true,
  });
  assert.equal(withReserved.length, 2);
});

test('searchAvailableVehicles filters by maxPriceMXN and sorts ascending', () => {
  const results = searchAvailableVehicles(mockVehicles, { maxPriceMXN: 1300000 });
  assert.equal(results.length, 2);
  assert.equal(results[0].model, 'Formentor VZ');
  assert.equal(results[1].model, 'Tacoma TRD Pro');
});

test('formatVehicleWhatsAppCard includes price, VIN, and status', () => {
  const card = formatVehicleWhatsAppCard(mockVehicles[1]);
  assert.match(card, /CUPRA Formentor VZ 2024/);
  assert.match(card, /VIN002/);
  assert.match(card, /EN STOCK/);
});
