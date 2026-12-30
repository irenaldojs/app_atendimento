import React, { useMemo, useState } from 'react';
import {
  CarFront,
  Check,
  Plus,
  Search,
  ShieldCheck,
  Snowflake,
  X,
} from 'lucide-react';
import {
  CarCatalogEntry,
  searchCarCatalog,
  STEERING_LABEL,
  TRANSMISSION_LABEL,
} from '../data/vehicleCatalog';
import type {
  Vehicle,
  VehicleDoors,
  VehicleSteering,
  VehicleTransmission,
} from '../types/chat';

export interface VehicleFormProps {
  onSubmit: (vehicle: Omit<Vehicle, 'id'>) => void | Promise<void>;
  onCancel?: () => void;
  title?: string;
  submitLabel?: string;
  submitting?: boolean;
  className?: string;
}

const STEERING_OPTIONS: VehicleSteering[] = [
  'mecanica',
  'hidraulica',
  'eletrica',
];

const TRANSMISSION_OPTIONS: VehicleTransmission[] = [
  'manual',
  'automatico',
  'cvt',
];

const DOOR_OPTIONS: VehicleDoors[] = [2, 4];

export const VehicleForm: React.FC<VehicleFormProps> = ({
  onSubmit,
  onCancel,
  title = 'Adicionar veículo',
  submitLabel = 'Salvar veículo',
  submitting = false,
  className = '',
}) => {
  const [plate, setPlate] = useState('');
  const [modelInput, setModelInput] = useState('');
  const [selectedCar, setSelectedCar] = useState<CarCatalogEntry | null>(null);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [year, setYear] = useState('');
  const [engine, setEngine] = useState('');
  const [notes, setNotes] = useState('');

  // Feature toggles
  const [hasAirConditioning, setHasAirConditioning] = useState(false);
  const [hasAbs, setHasAbs] = useState(false);
  const [steering, setSteering] = useState<VehicleSteering | undefined>(
    undefined
  );
  const [transmission, setTransmission] = useState<
    VehicleTransmission | undefined
  >(undefined);
  const [doors, setDoors] = useState<VehicleDoors | undefined>(undefined);

  const [error, setError] = useState('');

  const suggestions = useMemo(
    () => searchCarCatalog(modelInput, 6),
    [modelInput]
  );

  const handleSelectSuggestion = (entry: CarCatalogEntry) => {
    setSelectedCar(entry);
    setModelInput(`${entry.brand} ${entry.model}`);
    setShowSuggestions(false);
    setError('');
  };

  const handleModelInputChange = (value: string) => {
    setModelInput(value);
    setSelectedCar(null);
    setShowSuggestions(true);
    if (error) setError('');
  };

  const handlePlateChange = (value: string) => {
    const cleaned = value
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, '')
      .slice(0, 8);
    setPlate(cleaned);
  };

  const handleYearChange = (value: string) => {
    const digits = value.replace(/\D/g, '').slice(0, 4);
    setYear(digits);
    if (error) setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawModel = modelInput.trim();
    if (!rawModel) {
      setError('Informe ou selecione o modelo do veículo.');
      return;
    }
    if (!/^\d{4}$/.test(year)) {
      setError('Informe o ano do veículo com 4 dígitos numéricos (ex.: 2021).');
      return;
    }
    const yearNum = Number(year);
    if (yearNum < 1950 || yearNum > new Date().getFullYear() + 2) {
      setError('Informe um ano válido (ex.: 2018).');
      return;
    }

    let brand = selectedCar?.brand ?? '';
    let model = selectedCar?.model ?? '';

    if (!selectedCar) {
      // Check exact match from catalog first
      const exact = searchCarCatalog(rawModel, 1)[0];
      const normRaw = rawModel.toLowerCase();
      if (
        exact &&
        (`${exact.brand} ${exact.model}`.toLowerCase() === normRaw ||
          exact.model.toLowerCase() === normRaw)
      ) {
        brand = exact.brand;
        model = exact.model;
      } else {
        const parts = rawModel.split(/\s+/).filter(Boolean);
        if (parts.length >= 2) {
          brand = parts[0];
          model = parts.slice(1).join(' ');
        } else {
          brand = 'Veículo';
          model = rawModel;
        }
      }
    }

    setError('');

    await onSubmit({
      plate: plate.trim() ? plate.trim().replace(/-/g, '').toUpperCase() : undefined,
      brand,
      model,
      year,
      engine: engine.trim() || undefined,
      notes: notes.trim() || undefined,
      hasAirConditioning: hasAirConditioning || undefined,
      steering,
      transmission,
      hasAbs: hasAbs || undefined,
      doors,
    });

    // Reset form fields after successful submit
    setPlate('');
    setModelInput('');
    setSelectedCar(null);
    setShowSuggestions(false);
    setYear('');
    setEngine('');
    setNotes('');
    setHasAirConditioning(false);
    setHasAbs(false);
    setSteering(undefined);
    setTransmission(undefined);
    setDoors(undefined);
  };

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className={`p-3.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-300 dark:border-slate-600 rounded-xl space-y-3 text-slate-900 dark:text-slate-100 ${className}`}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
          <Plus className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
          <span>{title}</span>
        </div>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            aria-label="Fechar formulário de veículo"
            className="h-6 w-6 rounded-md text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center cursor-pointer transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Row 1: Placa + Ano (4 numeric digits) */}
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Placa <span className="font-normal text-slate-500">(opcional)</span>
          </label>
          <input
            type="text"
            value={plate}
            onChange={(e) => handlePlateChange(e.target.value)}
            placeholder="ABC1D23"
            maxLength={8}
            className="w-full h-9 px-2.5 text-xs bg-white dark:bg-slate-950 border-2 border-slate-300 dark:border-slate-600 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 font-mono uppercase tracking-wider focus:outline-none focus:border-slate-900 dark:focus:border-amber-400 focus:ring-2 focus:ring-amber-500/20"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Ano <span className="text-rose-600 dark:text-rose-400">*</span>
          </label>
          <input
            type="text"
            inputMode="numeric"
            pattern="\d{4}"
            maxLength={4}
            value={year}
            onChange={(e) => handleYearChange(e.target.value)}
            placeholder="Ex.: 2021"
            className="w-full h-9 px-2.5 text-xs bg-white dark:bg-slate-950 border-2 border-slate-300 dark:border-slate-600 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 font-mono tabular-nums focus:outline-none focus:border-slate-900 dark:focus:border-amber-400 focus:ring-2 focus:ring-amber-500/20"
            required
          />
        </div>
      </div>

      {/* Row 2: Modelo do carro + Lista de sugestões (Marca + Modelo juntos) */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
            Modelo do carro{' '}
            <span className="text-rose-600 dark:text-rose-400">*</span>
          </label>
          {selectedCar && (
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
              <Check className="w-3 h-3" />
              <span>
                {selectedCar.brand} · {selectedCar.model}
              </span>
            </span>
          )}
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={modelInput}
            onFocus={() => setShowSuggestions(true)}
            onChange={(e) => handleModelInputChange(e.target.value)}
            placeholder="Digite o modelo (ex.: Gol, Onix, Argo, Corolla...)"
            className="w-full h-9 pl-8 pr-8 text-xs bg-white dark:bg-slate-950 border-2 border-slate-300 dark:border-slate-600 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-slate-900 dark:focus:border-amber-400 focus:ring-2 focus:ring-amber-500/20"
            required
          />
          {modelInput && (
            <button
              type="button"
              onClick={() => {
                setModelInput('');
                setSelectedCar(null);
                setShowSuggestions(true);
              }}
              aria-label="Limpar modelo"
              className="absolute right-2 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 flex items-center justify-center cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        {/* Suggestions list rendered directly underneath showing Marca + Modelo together */}
        {showSuggestions && !selectedCar && suggestions.length > 0 && (
          <div
            role="listbox"
            aria-label="Sugestões de marca e modelo"
            className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg divide-y divide-slate-200 dark:divide-slate-800 max-h-40 overflow-y-auto shadow-sm"
          >
            {suggestions.map((entry) => (
              <button
                key={`${entry.brand}-${entry.model}`}
                type="button"
                role="option"
                aria-selected={false}
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleSelectSuggestion(entry);
                }}
                className="w-full px-3 py-2 text-left text-xs hover:bg-amber-50 dark:hover:bg-slate-800 flex items-center justify-between gap-2 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-1.5 min-w-0 truncate">
                  <CarFront className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {entry.brand}
                  </span>
                  <span className="text-slate-400 dark:text-slate-500">·</span>
                  <span className="text-slate-700 dark:text-slate-200 truncate">
                    {entry.model}
                  </span>
                </span>
                <span className="text-[10px] font-medium text-slate-400 dark:text-slate-500 shrink-0">
                  Selecionar
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Row 3: Motor */}
      <div>
        <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
          Motor <span className="font-normal text-slate-500">(opcional)</span>
        </label>
        <input
          type="text"
          value={engine}
          onChange={(e) => setEngine(e.target.value)}
          placeholder="Ex.: 1.0 8v EA111"
          className="w-full h-9 px-2.5 text-xs bg-white dark:bg-slate-950 border-2 border-slate-300 dark:border-slate-600 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-slate-900 dark:focus:border-amber-400 focus:ring-2 focus:ring-amber-500/20"
        />
      </div>

      {/* Adicionais: Ar-condicionado & ABS toggles */}
      <div className="space-y-2.5 pt-1 border-t border-slate-200 dark:border-slate-700">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
          Adicionais do veículo
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            role="switch"
            aria-checked={hasAirConditioning}
            onClick={() => setHasAirConditioning((v) => !v)}
            className={`min-h-[36px] px-2.5 py-1.5 rounded-lg border text-xs font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer ${
              hasAirConditioning
                ? 'bg-slate-900 dark:bg-amber-400 border-slate-900 dark:border-amber-400 text-white dark:text-slate-950 font-semibold'
                : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <span className="flex items-center gap-1.5 truncate">
              <Snowflake className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Ar-cond.</span>
            </span>
            <span
              className={`w-7 h-4 rounded-full p-0.5 flex items-center transition-colors shrink-0 ${
                hasAirConditioning
                  ? 'bg-amber-400 dark:bg-slate-950 justify-end'
                  : 'bg-slate-300 dark:bg-slate-700 justify-start'
              }`}
            >
              <span
                className={`w-3 h-3 rounded-full ${
                  hasAirConditioning
                    ? 'bg-slate-950 dark:bg-amber-400'
                    : 'bg-white dark:bg-slate-300'
                }`}
              />
            </span>
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={hasAbs}
            onClick={() => setHasAbs((v) => !v)}
            className={`min-h-[36px] px-2.5 py-1.5 rounded-lg border text-xs font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer ${
              hasAbs
                ? 'bg-slate-900 dark:bg-amber-400 border-slate-900 dark:border-amber-400 text-white dark:text-slate-950 font-semibold'
                : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>ABS</span>
            </span>
            <span
              className={`w-7 h-4 rounded-full p-0.5 flex items-center transition-colors shrink-0 ${
                hasAbs
                  ? 'bg-amber-400 dark:bg-slate-950 justify-end'
                  : 'bg-slate-300 dark:bg-slate-700 justify-start'
              }`}
            >
              <span
                className={`w-3 h-3 rounded-full ${
                  hasAbs
                    ? 'bg-slate-950 dark:bg-amber-400'
                    : 'bg-white dark:bg-slate-300'
                }`}
              />
            </span>
          </button>
        </div>

        {/* Direção: Mecânica | Hidráulica | Elétrica */}
        <div>
          <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Direção
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {STEERING_OPTIONS.map((opt) => {
              const active = steering === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSteering(active ? undefined : opt)}
                  className={`h-8 px-2 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-slate-900 dark:bg-amber-400 border-slate-900 dark:border-amber-400 text-white dark:text-slate-950'
                      : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {STEERING_LABEL[opt]}
                </button>
              );
            })}
          </div>
        </div>

        {/* Câmbio: Manual | Automático | CVT */}
        <div>
          <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Câmbio
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {TRANSMISSION_OPTIONS.map((opt) => {
              const active = transmission === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTransmission(active ? undefined : opt)}
                  className={`h-8 px-2 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-slate-900 dark:bg-amber-400 border-slate-900 dark:border-amber-400 text-white dark:text-slate-950'
                      : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {TRANSMISSION_LABEL[opt]}
                </button>
              );
            })}
          </div>
        </div>

        {/* Portas: 2 portas | 4 portas */}
        <div>
          <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Portas
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {DOOR_OPTIONS.map((opt) => {
              const active = doors === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setDoors(active ? undefined : opt)}
                  className={`h-8 px-2 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-slate-900 dark:bg-amber-400 border-slate-900 dark:border-amber-400 text-white dark:text-slate-950'
                      : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {opt} portas
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Caixa de texto para detalhes do veículo */}
      <div>
        <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
          Detalhes do veículo{' '}
          <span className="font-normal text-slate-500">(opcional)</span>
        </label>
        <textarea
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Ex.: Motor 1.6 Flex, versão Highline, chassi, 8V/16V..."
          className="w-full p-2.5 text-xs bg-white dark:bg-slate-950 border-2 border-slate-300 dark:border-slate-600 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 resize-none focus:outline-none focus:border-slate-900 dark:focus:border-amber-400 focus:ring-2 focus:ring-amber-500/20"
        />
      </div>

      {error && (
        <div
          role="alert"
          className="text-[11px] font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-lg px-2.5 py-1.5"
        >
          {error}
        </div>
      )}

      <div className="flex items-center gap-2 pt-0.5">
        <button
          type="submit"
          disabled={submitting}
          className="flex-1 h-9 px-3 bg-[#0F172A] hover:bg-slate-800 dark:bg-amber-400 dark:hover:bg-amber-300 disabled:opacity-50 text-white dark:text-slate-950 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
        >
          {submitting ? 'Salvando...' : submitLabel}
        </button>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="h-9 px-3 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
          >
            Cancelar
          </button>
        )}
      </div>
    </form>
  );
};
