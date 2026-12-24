import React, { useEffect, useRef, useState } from 'react';
import { ScanBarcode, Search, X } from 'lucide-react';
import {
  lookupBarcode,
  missingNutrients,
  NUTRIENT_LABEL,
  scaleNutrients,
  searchUsda,
  USDA_KEY_STORAGE,
  type FoodItem,
} from '../utils/foodLookup';
import type { FoodEntry } from '../utils/nutrition';

const INPUT = 'w-full rounded-xl bg-surface-container-low px-3 py-2 text-sm text-on-surface outline-none';

type Draft = Omit<FoodEntry, 'id' | 'date' | 'meal' | 'loggedAt'> & { meal?: string };

export function FoodLookup({
  onAdd,
  meals = ['Breakfast', 'Lunch', 'Dinner', 'Snacks'],
}: {
  onAdd: (d: Draft) => void;
  meals?: string[];
}) {
  const [barcode, setBarcode] = useState('');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<FoodItem[]>([]);
  const [selected, setSelected] = useState<FoodItem | null>(null);
  const [grams, setGrams] = useState('100');
  const [meal, setMeal] = useState(meals[0] ?? 'Breakfast');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [key, setKey] = useState(() => localStorage.getItem(USDA_KEY_STORAGE) ?? '');
  const videoRef = useRef<HTMLVideoElement>(null);

  function pick(item: FoodItem) {
    setSelected(item);
    setGrams(String(item.servingG ?? 100));
    setResults([]);
  }

  async function doBarcode(code: string) {
    setError(null);
    setBusy(true);
    try {
      const item = await lookupBarcode(code);
      if (!item) setError('Product not found in Open Food Facts. Try searching by name instead.');
      else pick(item);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function doSearch(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const r = await searchUsda(query, key);
      setResults(r);
      if (!r.length) setError('No matches. Try a simpler name (e.g. "banana").');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  // Camera barcode scanning via the BarcodeDetector API (Chrome / Android WebView).
  const scanSupported = typeof window !== 'undefined' && 'BarcodeDetector' in window;
  useEffect(() => {
    if (!scanning) return;
    let stream: MediaStream | undefined;
    let timer: number | undefined;
    let stopped = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (stopped || !videoRef.current) return;
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        const det = new (window as any).BarcodeDetector({
          formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'],
        });
        timer = window.setInterval(async () => {
          if (!videoRef.current) return;
          const found = await det.detect(videoRef.current).catch(() => []);
          if (found[0]?.rawValue) {
            setScanning(false);
            setBarcode(found[0].rawValue);
            doBarcode(found[0].rawValue);
          }
        }, 400);
      } catch {
        setScanning(false);
        setError('Camera unavailable. Allow camera access or type the barcode.');
      }
    })();
    return () => {
      stopped = true;
      if (timer) clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scanning]);

  const g = Number(grams);
  const scaled = selected && g > 0 ? scaleNutrients(selected, g) : {};
  const missing = selected ? missingNutrients(selected) : [];

  const activeMeal = meals.includes(meal) ? meal : meals[0] ?? 'Breakfast';

  function add() {
    if (!selected || !(g > 0)) return;
    onAdd({
      name: `${selected.name}${selected.brand ? ` (${selected.brand})` : ''} · ${Math.round(g)} g`,
      meal: activeMeal,
      calories: scaled.calories ?? 0,
      proteinG: scaled.proteinG ?? 0,
      carbsG: scaled.carbsG ?? 0,
      fatG: scaled.fatG ?? 0,
      fiberG: scaled.fiberG,
      missing: missing.length ? missing : undefined,
      source: selected.source,
    });
    setSelected(null);
    setBarcode('');
    setQuery('');
  }

  return (
    <section className="bg-surface-container-lowest p-6 rounded-[24px] shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/20 space-y-3">
      <h2 className="text-base font-bold text-on-surface flex items-center gap-2">
        <ScanBarcode className="w-4 h-4 text-secondary" /> Scan or search food
      </h2>

      <div className="flex gap-2">
        <input
          className={INPUT}
          inputMode="numeric"
          placeholder="Barcode (EAN/UPC)"
          value={barcode}
          onChange={(e) => setBarcode(e.target.value)}
        />
        <button
          onClick={() => doBarcode(barcode)}
          disabled={busy || barcode.length < 8}
          className="rounded-xl bg-primary text-on-primary px-3 text-sm font-semibold disabled:opacity-40"
        >
          Look up
        </button>
        {scanSupported && (
          <button
            onClick={() => setScanning((s) => !s)}
            aria-label="Scan barcode with camera"
            className="rounded-xl bg-secondary-container px-3"
          >
            {scanning ? <X className="w-4 h-4" /> : <ScanBarcode className="w-4 h-4" />}
          </button>
        )}
      </div>
      {scanning && <video ref={videoRef} muted playsInline className="w-full rounded-xl bg-black max-h-64 object-cover" />}

      <form onSubmit={doSearch} className="flex gap-2">
        <input className={INPUT} placeholder="Search unbranded food (e.g. banana)" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button disabled={busy || !query.trim()} className="rounded-xl bg-primary text-on-primary px-3 disabled:opacity-40" aria-label="Search">
          <Search className="w-4 h-4" />
        </button>
      </form>

      {error && <p className="text-sm text-error">{error}</p>}
      {busy && <p className="text-sm text-on-surface-variant">Loading…</p>}

      {results.map((r) => (
        <button key={r.id} onClick={() => pick(r)} className="block w-full text-left rounded-xl bg-surface-container-low px-3 py-2 text-sm">
          <span className="text-on-surface">{r.name}</span>
          <span className="font-data text-on-surface-variant"> · {r.per100g.calories ?? '?'} kcal/100 g</span>
        </button>
      ))}

      {selected && (
        <div className="rounded-xl bg-surface-container-low p-3 space-y-2">
          <p className="text-sm font-semibold text-on-surface">
            {selected.name}
            {selected.brand ? ` · ${selected.brand}` : ''}
          </p>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <input type="number" min="1" className={INPUT + ' !w-28'} value={grams} onChange={(e) => setGrams(e.target.value)} />
            <span className="text-on-surface-variant">
              g{selected.servingLabel ? ` (serving: ${selected.servingLabel})` : ''}
            </span>
            <select
              aria-label="Meal slot"
              className={INPUT + ' !w-auto ml-auto'}
              value={activeMeal}
              onChange={(e) => setMeal(e.target.value)}
            >
              {meals.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          <p className="font-data text-sm text-on-surface">
            {(['calories', 'proteinG', 'carbsG', 'fatG', 'fiberG'] as const)
              .map((k) =>
                scaled[k] === undefined ? `${NUTRIENT_LABEL[k]}: n/a` : `${NUTRIENT_LABEL[k]}: ${scaled[k]}${k === 'calories' ? ' kcal' : ' g'}`
              )
              .join(' · ')}
          </p>
          {missing.length > 0 && (
            <p className="text-xs text-error">
              Source has no data for: {missing.map((m) => NUTRIENT_LABEL[m]).join(', ')}. These are logged as 0 and flagged, not estimated.
            </p>
          )}
          <button onClick={add} className="w-full rounded-xl bg-primary text-on-primary py-2 text-sm font-semibold">
            Add to log
          </button>
        </div>
      )}

      <details className="text-xs text-on-surface-variant">
        <summary className="cursor-pointer">USDA API key &amp; data credits</summary>
        <input
          className={INPUT + ' mt-2'}
          placeholder="Optional USDA API key (default: shared DEMO_KEY, rate-limited)"
          value={key}
          onChange={(e) => {
            setKey(e.target.value);
            localStorage.setItem(USDA_KEY_STORAGE, e.target.value.trim());
          }}
        />
        <p className="mt-2">
          Packaged-food data © Open Food Facts contributors, licensed under the ODbL (openfoodfacts.org). Generic food data from USDA FoodData
          Central (public domain, CC0). Values are per 100 g as published by the sources and may be incomplete or inaccurate.
        </p>
      </details>
    </section>
  );
}
