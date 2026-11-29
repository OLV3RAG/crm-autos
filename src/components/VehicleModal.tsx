import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { INITIAL_VEHICLES } from '../data/seedData';
import type { Vehicle, VehicleCategory, VehicleStatus } from '../types';

interface VehicleModalProps {
  isOpen: boolean;
  editingVehicle: Vehicle | null;
  onClose: () => void;
  onSave: (vehicleData: Omit<Vehicle, 'id'> | Vehicle) => void;
}

const CATEGORIES: VehicleCategory[] = ['Deportivo', 'Sedán', 'SUV', 'Pickup'];
const STATUSES: VehicleStatus[] = ['EN STOCK', 'APARTADO', 'VENDIDO'];

export function VehicleModal({
  isOpen,
  editingVehicle,
  onClose,
  onSave,
}: VehicleModalProps) {
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [year, setYear] = useState('2024');
  const [version, setVersion] = useState('');
  const [vin, setVin] = useState('');
  const [category, setCategory] = useState<VehicleCategory>('Sedán');
  const [status, setStatus] = useState<VehicleStatus>('EN STOCK');
  const [priceMXN, setPriceMXN] = useState('');
  const [horsepower, setHorsepower] = useState('320');
  const [torqueNm, setTorqueNm] = useState('450');
  const [engineLabel, setEngineLabel] = useState('2.0L Turbo');
  const [mileageKm, setMileageKm] = useState('0');
  const [fuelEconomyKmL, setFuelEconomyKmL] = useState('12.0');
  const [transmission, setTransmission] = useState('Automática 8 vel.');
  const [drivetrain, setDrivetrain] = useState('AWD');
  const [color, setColor] = useState('Gris Titanio');
  const [imageUrl, setImageUrl] = useState(INITIAL_VEHICLES[0].imageUrl);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg('');
    if (editingVehicle) {
      setBrand(editingVehicle.brand);
      setModel(editingVehicle.model);
      setYear(String(editingVehicle.year));
      setVersion(editingVehicle.version);
      setVin(editingVehicle.vin);
      setCategory(editingVehicle.category);
      setStatus(editingVehicle.status);
      setPriceMXN(String(editingVehicle.priceMXN));
      setHorsepower(String(editingVehicle.horsepower));
      setTorqueNm(String(editingVehicle.torqueNm));
      setEngineLabel(editingVehicle.engineLabel);
      setMileageKm(String(editingVehicle.mileageKm));
      setFuelEconomyKmL(String(editingVehicle.fuelEconomyKmL));
      setTransmission(editingVehicle.transmission);
      setDrivetrain(editingVehicle.drivetrain);
      setColor(editingVehicle.color);
      setImageUrl(editingVehicle.imageUrl);
    } else {
      setBrand('');
      setModel('');
      setYear('2024');
      setVersion('');
      setVin('');
      setCategory('Sedán');
      setStatus('EN STOCK');
      setPriceMXN('');
      setHorsepower('340');
      setTorqueNm('480');
      setEngineLabel('2.0L Turbo');
      setMileageKm('5000');
      setFuelEconomyKmL('11.5');
      setTransmission('Automática 8 vel.');
      setDrivetrain('AWD');
      setColor('Negro Zafiro');
      setImageUrl(INITIAL_VEHICLES[1].imageUrl);
    }
  }, [isOpen, editingVehicle]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numericPrice = Number(priceMXN);
    const numericYear = Number(year);
    const numericHp = Number(horsepower);
    const numericTorque = Number(torqueNm);
    const numericKm = Number(mileageKm);
    const numericFuel = Number(fuelEconomyKmL);

    if (!brand.trim() || !model.trim() || !version.trim() || !vin.trim()) {
      setErrorMsg('Completa Marca, Modelo, Versión y VIN para guardar el vehículo.');
      return;
    }
    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
      setErrorMsg('Ingresa un precio válido en MXN mayor a 0.');
      return;
    }
    if (!Number.isFinite(numericYear) || numericYear < 1990 || numericYear > 2027) {
      setErrorMsg('Ingresa un año válido entre 1990 y 2027.');
      return;
    }

    const payload: Omit<Vehicle, 'id'> = {
      brand: brand.trim(),
      model: model.trim(),
      year: numericYear,
      version: version.trim(),
      vin: vin.trim().toUpperCase(),
      category,
      status,
      priceMXN: numericPrice,
      horsepower: Number.isFinite(numericHp) && numericHp > 0 ? numericHp : 250,
      torqueNm: Number.isFinite(numericTorque) && numericTorque > 0 ? numericTorque : 350,
      engineLabel: engineLabel.trim() || '2.0L Turbo',
      mileageKm: Number.isFinite(numericKm) && numericKm >= 0 ? numericKm : 0,
      fuelEconomyKmL: Number.isFinite(numericFuel) && numericFuel > 0 ? numericFuel : 10,
      transmission: transmission.trim() || 'Automática',
      drivetrain: drivetrain.trim() || 'AWD',
      color: color.trim() || 'Gris',
      imageUrl: imageUrl.trim() || INITIAL_VEHICLES[0].imageUrl,
    };

    if (editingVehicle) {
      onSave({ ...payload, id: editingVehicle.id });
    } else {
      onSave(payload);
    }
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="vehicle-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
    >
      <div className="tron-panel tron-panel-glow w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-sm p-6 text-slate-100">
        <div className="flex items-center justify-between border-b border-[#00F0FF]/20 pb-4 mb-5">
          <div>
            <h2 id="vehicle-modal-title" className="font-display text-2xl font-bold tracking-wide text-white">
              {editingVehicle ? `Editar ${editingVehicle.brand} ${editingVehicle.model}` : 'Registrar Nuevo Vehículo'}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Los cambios se sincronizan de inmediato con el garaje y el agente de WhatsApp IA.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar modal de vehículo"
            className="p-2 text-slate-400 hover:text-[#00F0FF] transition-colors rounded-sm"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {errorMsg && (
            <div className="px-3 py-2 text-xs text-red-300 bg-red-500/15 border border-red-500/40 rounded-sm">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="block">
              <span className="text-xs font-medium text-slate-300">Marca</span>
              <input
                type="text"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="Ej. Porsche"
                className="mt-1 w-full bg-[#030712] border border-[#00F0FF]/30 rounded-sm px-3 py-2 text-sm text-white focus:outline-none focus:border-[#00F0FF]"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-300">Modelo</span>
              <input
                type="text"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="Ej. Cayenne S"
                className="mt-1 w-full bg-[#030712] border border-[#00F0FF]/30 rounded-sm px-3 py-2 text-sm text-white focus:outline-none focus:border-[#00F0FF]"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-300">Año</span>
              <input
                type="number"
                value={year}
                onChange={(e) => setYear(e.target.value)}
                className="mt-1 w-full font-mono bg-[#030712] border border-[#00F0FF]/30 rounded-sm px-3 py-2 text-sm text-white focus:outline-none focus:border-[#00F0FF]"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="block">
              <span className="text-xs font-medium text-slate-300">Versión</span>
              <input
                type="text"
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                placeholder="Ej. Sport Chrono"
                className="mt-1 w-full bg-[#030712] border border-[#00F0FF]/30 rounded-sm px-3 py-2 text-sm text-white focus:outline-none focus:border-[#00F0FF]"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-300">Código VIN</span>
              <input
                type="text"
                value={vin}
                onChange={(e) => setVin(e.target.value)}
                placeholder="WP0AB2A9XRS..."
                className="mt-1 w-full font-mono uppercase bg-[#030712] border border-[#00F0FF]/30 rounded-sm px-3 py-2 text-sm text-white focus:outline-none focus:border-[#00F0FF]"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-300">Precio Contado (MXN)</span>
              <input
                type="number"
                value={priceMXN}
                onChange={(e) => setPriceMXN(e.target.value)}
                placeholder="1450000"
                className="mt-1 w-full font-mono bg-[#030712] border border-[#00F0FF]/30 rounded-sm px-3 py-2 text-sm text-white focus:outline-none focus:border-[#00F0FF]"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block">
              <span className="text-xs font-medium text-slate-300">Categoría</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as VehicleCategory)}
                className="mt-1 w-full bg-[#030712] border border-[#00F0FF]/30 rounded-sm px-3 py-2 text-sm text-white focus:outline-none focus:border-[#00F0FF]"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-300">Estado de Disponibilidad</span>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as VehicleStatus)}
                className="mt-1 w-full font-mono bg-[#030712] border border-[#00F0FF]/30 rounded-sm px-3 py-2 text-sm text-white focus:outline-none focus:border-[#00F0FF]"
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <label className="block">
              <span className="text-xs font-medium text-slate-300">Potencia (HP)</span>
              <input
                type="number"
                value={horsepower}
                onChange={(e) => setHorsepower(e.target.value)}
                className="mt-1 w-full font-mono bg-[#030712] border border-[#00F0FF]/30 rounded-sm px-3 py-2 text-sm text-white focus:outline-none focus:border-[#00F0FF]"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-300">Torque (Nm)</span>
              <input
                type="number"
                value={torqueNm}
                onChange={(e) => setTorqueNm(e.target.value)}
                className="mt-1 w-full font-mono bg-[#030712] border border-[#00F0FF]/30 rounded-sm px-3 py-2 text-sm text-white focus:outline-none focus:border-[#00F0FF]"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-300">Kilometraje (km)</span>
              <input
                type="number"
                value={mileageKm}
                onChange={(e) => setMileageKm(e.target.value)}
                className="mt-1 w-full font-mono bg-[#030712] border border-[#00F0FF]/30 rounded-sm px-3 py-2 text-sm text-white focus:outline-none focus:border-[#00F0FF]"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-300">Rendimiento (km/l)</span>
              <input
                type="number"
                step="0.1"
                value={fuelEconomyKmL}
                onChange={(e) => setFuelEconomyKmL(e.target.value)}
                className="mt-1 w-full font-mono bg-[#030712] border border-[#00F0FF]/30 rounded-sm px-3 py-2 text-sm text-white focus:outline-none focus:border-[#00F0FF]"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="block">
              <span className="text-xs font-medium text-slate-300">Motor</span>
              <input
                type="text"
                value={engineLabel}
                onChange={(e) => setEngineLabel(e.target.value)}
                className="mt-1 w-full bg-[#030712] border border-[#00F0FF]/30 rounded-sm px-3 py-2 text-sm text-white focus:outline-none focus:border-[#00F0FF]"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-300">Transmisión</span>
              <input
                type="text"
                value={transmission}
                onChange={(e) => setTransmission(e.target.value)}
                className="mt-1 w-full bg-[#030712] border border-[#00F0FF]/30 rounded-sm px-3 py-2 text-sm text-white focus:outline-none focus:border-[#00F0FF]"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-300">Imagen de Estudio</span>
              <select
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                className="mt-1 w-full bg-[#030712] border border-[#00F0FF]/30 rounded-sm px-3 py-2 text-sm text-white focus:outline-none focus:border-[#00F0FF]"
              >
                {INITIAL_VEHICLES.map((v) => (
                  <option key={v.id} value={v.imageUrl}>
                    Estudio: {v.brand} {v.model}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#00F0FF]/20">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-300 hover:text-white border border-slate-700 rounded-sm transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-xs font-semibold bg-[#00F0FF] text-[#030712] rounded-sm hover:bg-[#5df5ff] transition-colors shadow-[0_0_20px_rgba(0,240,255,0.35)]"
            >
              {editingVehicle ? 'Guardar Cambios' : 'Agregar al Inventario'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
