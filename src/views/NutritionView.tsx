import React, { useMemo, useState } from 'react';
import { FoodLookup } from '../components/FoodLookup';
import { Check, ClipboardCopy, Trash2, Utensils } from 'lucide-react';
import { useHealth } from '../context/HealthContext';
import {
  buildOnboardingPrompt,
  DEFAULT_MEALS,
  parseNutritionConfig,
  todayIso,
} from '../utils/nutrition';

const CARD =
  'bg-surface-container-lowest p-6 rounded-[24px] shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/20';
const INPUT =
  'w-full rounded-xl bg-surface-container-low px-3 py-2 text-sm text-on-surface outline-none';

function Bar({ label, value, target, unit }: { label: string; value: number; target?: number; unit: string }) {
  const pct = target ? Math.min(100, (value / target) * 100) : 0;
  return (
    <div>
      <div className="flex justify-between text-xs font-semibold text-on-surface-variant">
        <span>{label}</span>
        <span className="font-data">
          {Math.round(value)}
          {target ? ` / ${Math.round(target)}` : ''} {unit}
        </span>
      </div>
      {target ? (
        <div className="h-2 rounded-full bg-surface-container-low mt-1 overflow-hidden">
          <div className="h-full bg-primary" style={{ width: `${pct}%` }} />
        </div>
      ) : null}
    </div>
  );
}

function nowTimeHHMM(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function formatLoggedTime(iso?: string): string | null {
  if (!iso) return null;
  const dt = new Date(iso);
  if (!Number.isFinite(dt.getTime())) return null;
  return dt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export function NutritionView() {
  const { profile, updateNutritionConfig, addFoodEntry, deleteFoodEntry } = useHealth();
  const [date, setDate] = useState(todayIso);
  const [time, setTime] = useState(nowTimeHHMM);
  const [pasted, setPasted] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [f, setF] = useState({ name: '', meal: '', calories: '', proteinG: '', carbsG: '', fatG: '' });

  const config = profile.nutrition?.config ?? null;
  const entries = profile.nutrition?.entries ?? [];
  const meals = config?.meals?.length ? config.meals : DEFAULT_MEALS;
  const day = useMemo(() => entries.filter((e) => e.date === date), [entries, date]);
  const sum = (k: 'calories' | 'proteinG' | 'carbsG' | 'fatG') => day.reduce((a, e) => a + e[k], 0);
  const t = config?.targets;

  async function copyPrompt() {
    await navigator.clipboard.writeText(buildOnboardingPrompt(config));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function importConfig() {
    const r = parseNutritionConfig(pasted);
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    updateNutritionConfig(r.config);
    setPasted('');
    setMsg({ ok: true, text: 'Nutrition profile imported.' });
  }

  function addEntry(e: React.FormEvent) {
    e.preventDefault();
    const calories = Number(f.calories);
    if (!f.name.trim() || !Number.isFinite(calories) || calories < 0) return;
    addFoodEntry({
      date,
      meal: f.meal && meals.includes(f.meal) ? f.meal : meals[0],
      name: f.name.trim(),
      calories,
      proteinG: Number(f.proteinG) || 0,
      carbsG: Number(f.carbsG) || 0,
      fatG: Number(f.fatG) || 0,
      loggedAt: time ? `${date}T${time}` : undefined,
    });
    setF({ ...f, name: '', calories: '', proteinG: '', carbsG: '', fatG: '' });
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-end justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-3xl font-bold text-on-surface tracking-tight">Nutrition</h1>
          <p className="text-sm text-on-surface-variant mt-1">
            {config ? `Goal: ${config.goal.replace(/_/g, ' ')}${config.dietStyle ? ` · ${config.dietStyle}` : ''}` : 'Set up your profile with any AI agent.'}
          </p>
        </div>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={INPUT + ' !w-auto'} />
      </div>

      <section className={CARD + ' space-y-4'}>
        <h2 className="text-base font-bold text-on-surface">Today&apos;s intake</h2>
        <Bar label="Calories" value={sum('calories')} target={t?.calories} unit="kcal" />
        <Bar label="Protein" value={sum('proteinG')} target={t?.proteinG} unit="g" />
        <Bar label="Carbs" value={sum('carbsG')} target={t?.carbsG} unit="g" />
        <Bar label="Fat" value={sum('fatG')} target={t?.fatG} unit="g" />
      </section>

      <FoodLookup
        meals={meals}
        onAdd={(d) =>
          addFoodEntry({
            ...d,
            date,
            meal: d.meal && meals.includes(d.meal) ? d.meal : meals[0],
            loggedAt: time ? `${date}T${time}` : undefined,
          })
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <form onSubmit={addEntry} className={CARD + ' space-y-3'}>
          <h2 className="text-base font-bold text-on-surface flex items-center gap-2">
            <Utensils className="w-4 h-4 text-secondary" /> Log food
          </h2>
          <input className={INPUT} placeholder="Food name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          <div className="grid grid-cols-2 gap-2">
            <select className={INPUT} value={f.meal || meals[0]} onChange={(e) => setF({ ...f, meal: e.target.value })}>
              {meals.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
            <input
              type="time"
              aria-label="Time logged"
              className={INPUT}
              value={time}
              onChange={(e) => setTime(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-4 gap-2">
            {(['calories', 'proteinG', 'carbsG', 'fatG'] as const).map((k) => (
              <input
                key={k}
                type="number"
                min="0"
                className={INPUT}
                placeholder={k === 'calories' ? 'kcal' : k.replace('G', ' g')}
                value={f[k]}
                onChange={(e) => setF({ ...f, [k]: e.target.value })}
              />
            ))}
          </div>
          <button className="w-full rounded-xl bg-primary text-on-primary py-2 text-sm font-semibold">Add</button>
        </form>

        <section className={CARD + ' space-y-3'}>
          <h2 className="text-base font-bold text-on-surface">Log for {date}</h2>
          {day.length === 0 && <p className="text-sm text-on-surface-variant">Nothing logged.</p>}
          {meals.map((m) => {
            const items = day.filter((e) => e.meal === m);
            if (!items.length) return null;
            return (
              <div key={m}>
                <p className="text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant">{m}</p>
                {items.map((e) => {
                  const timeLabel = formatLoggedTime(e.loggedAt);
                  return (
                    <div key={e.id} className="flex items-center justify-between text-sm py-1">
                      <span className="text-on-surface">
                        {e.name}
                        {timeLabel ? <span className="text-xs text-on-surface-variant"> · {timeLabel}</span> : null}
                        {e.missing ? <em className="text-error text-xs"> (incomplete)</em> : null}
                      </span>
                      <span className="flex items-center gap-3 font-data text-on-surface-variant">
                        {Math.round(e.calories)} kcal
                        <button
                          aria-label="Delete"
                          onClick={() => deleteFoodEntry(e.id)}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </span>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </section>
      </div>

      <section className={CARD + ' space-y-3'}>
        <h2 className="text-base font-bold text-on-surface">AI profile setup</h2>
        <p className="text-sm text-on-surface-variant">
          1. Copy the prompt into your AI agent and answer its questions. 2. Paste the JSON it returns below.
        </p>
        <button onClick={copyPrompt} className="rounded-xl bg-secondary-container px-4 py-2 text-sm font-semibold flex items-center gap-2">
          {copied ? <Check className="w-4 h-4" /> : <ClipboardCopy className="w-4 h-4" />}
          {copied ? 'Copied' : config ? 'Copy update prompt' : 'Copy AI prompt'}
        </button>
        <textarea
          className={INPUT + ' h-32 font-mono'}
          placeholder="Paste the JSON here"
          value={pasted}
          onChange={(e) => setPasted(e.target.value)}
        />
        <button
          onClick={importConfig}
          disabled={!pasted.trim()}
          className="rounded-xl bg-primary text-on-primary px-4 py-2 text-sm font-semibold disabled:opacity-40"
        >
          Import
        </button>
        {msg && <p className={`text-sm ${msg.ok ? 'text-primary' : 'text-error'}`}>{msg.text}</p>}
      </section>
    </div>
  );
}
