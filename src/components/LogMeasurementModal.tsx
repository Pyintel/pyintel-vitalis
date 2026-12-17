import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useHealth } from '../context/HealthContext';
import { cmToFeetInches, feetInchesToCm, kgToLbs, lbsToKg } from '../utils/bmiMath';

interface LogMeasurementModalProps {
  open: boolean;
  onClose: () => void;
}

export function LogMeasurementModal({ open, onClose }: LogMeasurementModalProps) {
  const { profile, latestMeasurement, addMeasurement } = useHealth();
  const isImperial = profile.unitSystem === 'imperial';

  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [weightInput, setWeightInput] = useState('');
  const [feetInput, setFeetInput] = useState('');
  const [inchesInput, setInchesInput] = useState('');
  const [cmInput, setCmInput] = useState('');
  const [hrInput, setHrInput] = useState('');
  const [waistInput, setWaistInput] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (profile.heightCm) {
      if (isImperial) {
        const fi = cmToFeetInches(profile.heightCm);
        setFeetInput(String(fi.feet));
        setInchesInput(String(fi.inches));
      } else {
        setCmInput(String(Math.round(profile.heightCm * 10) / 10));
      }
    }
    if (latestMeasurement) {
      setWeightInput(
        isImperial
          ? kgToLbs(latestMeasurement.weightKg).toFixed(1)
          : latestMeasurement.weightKg.toFixed(1)
      );
    }
  }, [open, profile.heightCm, isImperial, latestMeasurement]);

  if (!open) return null;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const parsedWeight = Number(weightInput);
    if (!Number.isFinite(parsedWeight) || parsedWeight <= 0) {
      setError('Enter a valid positive weight.');
      return;
    }

    let heightCm = 0;
    if (isImperial) {
      const feet = Number(feetInput || '0');
      const inches = Number(inchesInput || '0');
      heightCm = feetInchesToCm(feet, inches);
    } else {
      heightCm = Number(cmInput);
    }

    if (!Number.isFinite(heightCm) || heightCm <= 0) {
      setError('Enter a valid positive height.');
      return;
    }

    const weightKg = isImperial ? lbsToKg(parsedWeight) : parsedWeight;
    const hr = hrInput.trim() ? Number(hrInput) : undefined;
    const waist = waistInput.trim()
      ? isImperial
        ? Number(waistInput) * 2.54
        : Number(waistInput)
      : undefined;

    addMeasurement({
      recordedAt: date,
      weightKg,
      heightCm,
      restingHrBpm: hr && Number.isFinite(hr) ? Math.round(hr) : undefined,
      waistCm: waist && Number.isFinite(waist) ? Math.round(waist * 10) / 10 : undefined,
    });
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full sm:max-w-md rounded-t-[28px] sm:rounded-[28px] bg-surface-container-lowest p-6 shadow-2xl dark:border dark:border-outline-variant/25">
        <div className="flex items-center justify-between mb-5">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-on-surface-variant block">
              New Telemetry Entry
            </span>
            <h2 className="text-lg font-bold text-on-surface">Log Body Stats</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-on-surface-variant hover:bg-surface-container cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-xl bg-error-container px-3.5 py-2.5 text-xs font-medium text-on-error-container">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
              Date
            </label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-xl bg-surface-container-low border border-outline-variant px-3.5 py-2.5 text-sm font-data text-on-surface"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
              Weight ({isImperial ? 'lb' : 'kg'})
            </label>
            <input
              type="number"
              step="0.1"
              value={weightInput}
              onChange={(e) => setWeightInput(e.target.value)}
              placeholder={isImperial ? 'e.g. 162.5' : 'e.g. 73.7'}
              required
              className="w-full rounded-xl bg-surface-container-low border border-outline-variant px-3.5 py-2.5 text-sm font-data text-on-surface"
            />
          </div>

          {isImperial ? (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                  Height (ft)
                </label>
                <input
                  type="number"
                  min="1"
                  max="8"
                  value={feetInput}
                  onChange={(e) => setFeetInput(e.target.value)}
                  placeholder="5"
                  required
                  className="w-full rounded-xl bg-surface-container-low border border-outline-variant px-3.5 py-2.5 text-sm font-data text-on-surface"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                  Height (in)
                </label>
                <input
                  type="number"
                  min="0"
                  max="11"
                  value={inchesInput}
                  onChange={(e) => setInchesInput(e.target.value)}
                  placeholder="10"
                  required
                  className="w-full rounded-xl bg-surface-container-low border border-outline-variant px-3.5 py-2.5 text-sm font-data text-on-surface"
                />
              </div>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                Height (cm)
              </label>
              <input
                type="number"
                step="0.5"
                value={cmInput}
                onChange={(e) => setCmInput(e.target.value)}
                placeholder="178"
                required
                className="w-full rounded-xl bg-surface-container-low border border-outline-variant px-3.5 py-2.5 text-sm font-data text-on-surface"
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                Resting HR (bpm, optional)
              </label>
              <input
                type="number"
                value={hrInput}
                onChange={(e) => setHrInput(e.target.value)}
                placeholder="62"
                className="w-full rounded-xl bg-surface-container-low border border-outline-variant px-3.5 py-2.5 text-sm font-data text-on-surface"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                Waist ({isImperial ? 'in' : 'cm'}, optional)
              </label>
              <input
                type="number"
                step="0.1"
                value={waistInput}
                onChange={(e) => setWaistInput(e.target.value)}
                placeholder={isImperial ? '31.5' : '80'}
                className="w-full rounded-xl bg-surface-container-low border border-outline-variant px-3.5 py-2.5 text-sm font-data text-on-surface"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full rounded-2xl bg-primary py-3 text-sm font-semibold text-on-primary shadow-[var(--shadow-cta)] hover:opacity-95 transition-opacity cursor-pointer"
          >
            Save Measurement
          </button>
        </form>
      </div>
    </div>
  );
}
