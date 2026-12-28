import React, { useMemo, useState } from 'react';
import { FoodLookup } from '../components/FoodLookup';
import { PlanAiImporter } from '../components/PlanAiImporter';
import {
  AlertTriangle,
  Check,
  ClipboardCopy,
  Plus,
  ShieldCheck,
  Trash2,
  Utensils,
} from 'lucide-react';
import { useHealth } from '../context/HealthContext';
import type { MealTemplate } from '../types/health';
import {
  buildOnboardingPrompt,
  DEFAULT_MEALS,
  parseNutritionConfig,
  todayIso,
} from '../utils/nutrition';
import {
  getDailySodiumSummary,
  getIronDairyTimingWarnings,
} from '../utils/planHelpers';
import {
  buildMealTemplatesPrompt,
  parseMealTemplatesJson,
} from '../utils/planImport';

const CARD =
  'bg-surface-container-lowest p-6 rounded-[24px] shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/20';
const INPUT =
  'w-full rounded-xl bg-surface-container-low px-3 py-2 text-sm text-on-surface outline-none';

function Bar({
  label,
  value,
  target,
  unit,
  tone = 'primary',
}: {
  label: string;
  value: number;
  target?: number;
  unit: string;
  tone?: 'primary' | 'caution' | 'over';
}) {
  const pct = target ? Math.min(100, (value / target) * 100) : 0;
  const fillClass =
    tone === 'over' ? 'bg-error' : tone === 'caution' ? 'bg-tertiary' : 'bg-primary';
  const valueClass =
    tone === 'over' ? 'text-error font-bold' : tone === 'caution' ? 'text-tertiary font-bold' : '';
  return (
    <div>
      <div className="flex justify-between text-xs font-semibold text-on-surface-variant">
        <span>{label}</span>
        <span className={`font-data ${valueClass}`}>
          {Math.round(value).toLocaleString()}
          {target ? ` / ${Math.round(target).toLocaleString()}` : ''} {unit}
        </span>
      </div>
      {target ? (
        <div className="h-2 rounded-full bg-surface-container-low mt-1 overflow-hidden">
          <div className={`h-full transition-all ${fillClass}`} style={{ width: `${pct}%` }} />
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
  const { profile, updateNutritionConfig, updateMealTemplates, addFoodEntry, deleteFoodEntry } = useHealth();
  const [date, setDate] = useState(todayIso);
  const [time, setTime] = useState(nowTimeHHMM);
  const [pasted, setPasted] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [f, setF] = useState({
    name: '',
    meal: '',
    calories: '',
    proteinG: '',
    carbsG: '',
    fatG: '',
    sodiumMg: '',
    dairyTagged: false,
  });

  const config = profile.nutrition?.config ?? null;
  const entries = profile.nutrition?.entries ?? [];
  const templates = profile.nutrition?.templates ?? [];
  const meals = config?.meals?.length ? config.meals : DEFAULT_MEALS;
  const day = useMemo(() => entries.filter((e) => e.date === date), [entries, date]);
  const sum = (k: 'calories' | 'proteinG' | 'carbsG' | 'fatG') => day.reduce((a, e) => a + e[k], 0);
  const fiberSum = useMemo(() => day.reduce((a, e) => a + (e.fiberG ?? 0), 0), [day]);
  const t = config?.targets;

  const sodiumCapMg = useMemo(() => {
    const customCap = config?.targets?.custom?.sodiumMg;
    if (typeof customCap === 'number' && Number.isFinite(customCap) && customCap > 0) {
      return customCap;
    }
    if (
      typeof profile.cyclePlan?.sodiumCapMg === 'number' &&
      Number.isFinite(profile.cyclePlan.sodiumCapMg) &&
      profile.cyclePlan.sodiumCapMg > 0
    ) {
      return profile.cyclePlan.sodiumCapMg;
    }
    return 2000;
  }, [config?.targets?.custom?.sodiumMg, profile.cyclePlan?.sodiumCapMg]);

  const sodiumSummary = useMemo(
    () => getDailySodiumSummary(entries, date, sodiumCapMg),
    [entries, date, sodiumCapMg]
  );

  const ironWarnings = useMemo(
    () => getIronDairyTimingWarnings(entries, profile.carePlans ?? [], date),
    [entries, profile.carePlans, date]
  );

  const mealTemplatesPrompt = useMemo(() => {
    const dietNotes = (profile.carePlans ?? [])
      .map((p) => p.dietNotes?.trim())
      .filter((n): n is string => Boolean(n));
    return buildMealTemplatesPrompt({
      config,
      dietNotes,
      existingTemplates: templates.length > 0 ? templates : undefined,
    });
  }, [config, profile.carePlans, templates]);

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

  function handlePreviewMealTemplates(raw: string) {
    const res = parseMealTemplatesJson(raw);
    if (!res.ok) return res;
    const totalKcal = res.data.templates.reduce((a, t) => a + t.calories, 0);
    const totalP = Math.round(res.data.templates.reduce((a, t) => a + t.proteinG, 0));
    const totalNa = Math.round(res.data.templates.reduce((a, t) => a + t.sodiumMg, 0));
    return {
      ok: true as const,
      summary: `${res.data.templates.length} meal template${res.data.templates.length === 1 ? '' : 's'} (~${totalKcal} kcal, ${totalP}g P, ${totalNa}mg Na)${res.data.config ? ' + nutrition targets' : ''}`,
      onConfirm: () => {
        updateMealTemplates(res.data.templates);
        if (res.data.config) updateNutritionConfig(res.data.config);
      },
    };
  }

  function logTemplate(tpl: MealTemplate) {
    const mealName = meals.includes(tpl.slot) ? tpl.slot : meals[0];
    addFoodEntry({
      date,
      meal: mealName,
      name: tpl.name,
      calories: tpl.calories,
      proteinG: tpl.proteinG,
      carbsG: tpl.carbsG,
      fatG: tpl.fatG,
      fiberG: tpl.fiberG,
      sodiumMg: tpl.sodiumMg,
      dairyTagged: Boolean(tpl.dairyTagged),
      templateId: tpl.id,
      loggedAt: time ? `${date}T${time}` : undefined,
      source: 'template',
    });
  }

  function addEntry(e: React.FormEvent) {
    e.preventDefault();
    const calories = Number(f.calories);
    if (!f.name.trim() || !Number.isFinite(calories) || calories < 0) return;
    const sodiumVal = f.sodiumMg.trim() !== '' ? Number(f.sodiumMg) : undefined;
    addFoodEntry({
      date,
      meal: f.meal && meals.includes(f.meal) ? f.meal : meals[0],
      name: f.name.trim(),
      calories,
      proteinG: Number(f.proteinG) || 0,
      carbsG: Number(f.carbsG) || 0,
      fatG: Number(f.fatG) || 0,
      sodiumMg: sodiumVal !== undefined && Number.isFinite(sodiumVal) && sodiumVal >= 0 ? sodiumVal : undefined,
      dairyTagged: f.dairyTagged ? true : undefined,
      loggedAt: time ? `${date}T${time}` : undefined,
    });
    setF({
      ...f,
      name: '',
      calories: '',
      proteinG: '',
      carbsG: '',
      fatG: '',
      sodiumMg: '',
      dairyTagged: false,
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-end justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-3xl font-bold text-on-surface tracking-tight">Nutrition</h1>
          <p className="text-sm text-on-surface-variant mt-1">
            {config
              ? `Goal: ${config.goal.replace(/_/g, ' ')}${config.dietStyle ? ` · ${config.dietStyle}` : ''}`
              : 'Set up your profile with any AI agent.'}
          </p>
        </div>
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className={INPUT + ' !w-auto'}
        />
      </div>

      {/* Iron / Dairy Timing Warning Banner */}
      {ironWarnings.length > 0 && (
        <section
          role="alert"
          className="rounded-[24px] bg-tertiary-container/75 text-on-tertiary-container p-4 sm:p-5 border border-tertiary/30 space-y-2"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="text-sm font-bold">Iron / Dairy Timing Reminder</h2>
              <p className="text-xs leading-relaxed">
                Dairy can blunt Ferrous Sulfate absorption — space dairy foods, tea, and coffee
                1–2 hours before or after your daily iron dose.
              </p>
            </div>
          </div>
          <ul className="pl-7 space-y-1 text-xs">
            {ironWarnings.map((w) => (
              <li key={w.entryId} className="list-disc">
                <span className="font-semibold">{w.entryName}:</span> {w.message}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Today's Intake + Sodium Tracking */}
      <section className={CARD + ' space-y-4'}>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="text-base font-bold text-on-surface">Today&apos;s intake</h2>
          <span className="font-data text-xs text-on-surface-variant">
            Sodium cap: {sodiumCapMg.toLocaleString()} mg/day
          </span>
        </div>
        <Bar label="Calories" value={sum('calories')} target={t?.calories} unit="kcal" />
        <Bar label="Protein" value={sum('proteinG')} target={t?.proteinG} unit="g" />
        <Bar label="Carbs" value={sum('carbsG')} target={t?.carbsG} unit="g" />
        <Bar label="Fat" value={sum('fatG')} target={t?.fatG} unit="g" />
        {t?.fiberG ? <Bar label="Fiber" value={fiberSum} target={t.fiberG} unit="g" /> : null}
        <Bar
          label="Sodium"
          value={sodiumSummary.totalMg}
          target={sodiumSummary.capMg}
          unit="mg"
          tone={
            sodiumSummary.status === 'over'
              ? 'over'
              : sodiumSummary.status === 'approaching'
                ? 'caution'
                : 'primary'
          }
        />
        {sodiumSummary.status === 'over' && (
          <p className="text-xs font-semibold text-error bg-error-container/60 rounded-xl px-3.5 py-2 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Over daily sodium cap by {sodiumSummary.overageMg.toLocaleString()} mg (
              {sodiumSummary.totalMg.toLocaleString()} / {sodiumSummary.capMg.toLocaleString()} mg).
            </span>
          </p>
        )}
        {sodiumSummary.status === 'approaching' && (
          <p className="text-xs font-medium text-on-tertiary-container bg-tertiary-container/65 rounded-xl px-3.5 py-2">
            Approaching sodium cap — {sodiumSummary.remainingMg.toLocaleString()} mg remaining today.
          </p>
        )}
      </section>

      {/* Universal AI Meal Template Designer & JSON Importer */}
      <PlanAiImporter
        title="Meal Templates — Design with AI & Import JSON"
        subtitle="Copy the prompt into any AI chatbot, decide your meals together, then paste or upload the .json file."
        promptText={mealTemplatesPrompt}
        placeholder='Paste JSON returned by your AI chatbot (e.g. { "schemaVersion": 1, "type": "vitalis_meal_templates", "templates": [...] })'
        exportFilename={templates.length > 0 ? 'vitalis-meal-templates.json' : undefined}
        exportPayload={
          templates.length > 0
            ? { schemaVersion: 1, type: 'vitalis_meal_templates', templates }
            : undefined
        }
        defaultOpen={templates.length === 0}
        onPreview={handlePreviewMealTemplates}
      />

      {/* Reusable Meal Templates Panel */}
      {templates.length > 0 && (
        <section className={CARD + ' space-y-4'}>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h2 className="text-base font-bold text-on-surface">Meal Templates</h2>
              <p className="text-xs text-on-surface-variant mt-0.5">
                Quick-log reusable meals with full macro, fiber, sodium, and dairy tags.
              </p>
            </div>
            <span className="font-data text-xs text-on-surface-variant">
              {templates.length} template{templates.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {templates.map((tpl) => (
              <div
                key={tpl.id}
                className="rounded-2xl bg-surface-container-low/75 border border-outline-variant/25 p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold uppercase tracking-widest text-primary font-data">
                        {tpl.slot}
                      </span>
                      <h3 className="text-sm font-bold text-on-surface mt-0.5">{tpl.name}</h3>
                    </div>
                    <span className="font-data text-sm font-bold text-on-surface shrink-0">
                      {Math.round(tpl.calories)} kcal
                    </span>
                  </div>

                  {/* Badges */}
                  <div className="flex flex-wrap gap-1.5">
                    {tpl.ironFriendly && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-[10px] font-bold">
                        <ShieldCheck className="w-3 h-3" />
                        Iron-friendly
                      </span>
                    )}
                    {tpl.dairyTagged === false && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-surface-container-lowest border border-outline-variant/30 text-on-surface-variant text-[10px] font-bold">
                        Dairy-free
                      </span>
                    )}
                    {tpl.dairyTagged === true && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-tertiary-container text-on-tertiary-container text-[10px] font-bold">
                        Contains dairy
                      </span>
                    )}
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-full font-data text-[10px] font-bold ${
                        tpl.sodiumMg > 600
                          ? 'bg-tertiary-container/75 text-on-tertiary-container'
                          : 'bg-surface-container-lowest border border-outline-variant/30 text-on-surface-variant'
                      }`}
                    >
                      {tpl.sodiumMg} mg Na
                    </span>
                  </div>

                  {/* Macro Breakdown Grid */}
                  <div className="grid grid-cols-5 gap-1.5 text-center rounded-xl bg-surface-container-lowest/80 p-2 border border-outline-variant/20">
                    <div>
                      <span className="block text-[10px] text-on-surface-variant">P</span>
                      <span className="font-data text-xs font-bold text-on-surface">{tpl.proteinG}g</span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-on-surface-variant">C</span>
                      <span className="font-data text-xs font-bold text-on-surface">{tpl.carbsG}g</span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-on-surface-variant">F</span>
                      <span className="font-data text-xs font-bold text-on-surface">{tpl.fatG}g</span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-on-surface-variant">Fiber</span>
                      <span className="font-data text-xs font-bold text-on-surface">{tpl.fiberG}g</span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-on-surface-variant">Na</span>
                      <span className="font-data text-xs font-bold text-on-surface">{tpl.sodiumMg}</span>
                    </div>
                  </div>

                  {/* Item breakdown */}
                  {tpl.items.length > 0 && (
                    <ul className="space-y-0.5 text-xs text-on-surface-variant pl-3.5">
                      {tpl.items.map((item) => (
                        <li key={item} className="list-disc">
                          {item}
                        </li>
                      ))}
                    </ul>
                  )}

                  {tpl.notes && (
                    <p className="text-[11px] text-on-surface-variant leading-relaxed">
                      {tpl.notes}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => logTemplate(tpl)}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-primary hover:bg-secondary text-on-primary py-2 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Log Template</span>
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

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
          <input
            className={INPUT}
            placeholder="Food name"
            value={f.name}
            onChange={(e) => setF({ ...f, name: e.target.value })}
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              className={INPUT}
              value={f.meal || meals[0]}
              onChange={(e) => setF({ ...f, meal: e.target.value })}
            >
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
          <div className="grid grid-cols-2 gap-2 items-center">
            <input
              type="number"
              min="0"
              className={INPUT}
              placeholder="Sodium (mg)"
              value={f.sodiumMg}
              onChange={(e) => setF({ ...f, sodiumMg: e.target.value })}
            />
            <label className="flex items-center gap-2 text-xs text-on-surface-variant px-2 py-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={f.dairyTagged}
                onChange={(e) => setF({ ...f, dairyTagged: e.target.checked })}
                className="accent-primary"
              />
              <span>Contains dairy</span>
            </label>
          </div>
          <button className="w-full rounded-xl bg-primary text-on-primary py-2 text-sm font-semibold">
            Add
          </button>
        </form>

        <section className={CARD + ' space-y-3'}>
          <h2 className="text-base font-bold text-on-surface">Log for {date}</h2>
          {day.length === 0 && <p className="text-sm text-on-surface-variant">Nothing logged.</p>}
          {meals.map((m) => {
            const items = day.filter((e) => e.meal === m);
            if (!items.length) return null;
            return (
              <div key={m}>
                <p className="text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant">
                  {m}
                </p>
                {items.map((e) => {
                  const timeLabel = formatLoggedTime(e.loggedAt);
                  return (
                    <div key={e.id} className="flex items-center justify-between text-sm py-1 gap-2">
                      <span className="text-on-surface min-w-0">
                        {e.name}
                        {timeLabel ? (
                          <span className="text-xs text-on-surface-variant"> · {timeLabel}</span>
                        ) : null}
                        {typeof e.sodiumMg === 'number' && e.sodiumMg > 0 ? (
                          <span className="text-[11px] font-data text-on-surface-variant">
                            {' '}
                            · {e.sodiumMg} mg Na
                          </span>
                        ) : null}
                        {e.dairyTagged ? (
                          <span className="ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded-full bg-tertiary-container text-on-tertiary-container text-[10px] font-bold">
                            dairy
                          </span>
                        ) : null}
                        {e.missing ? <em className="text-error text-xs"> (incomplete)</em> : null}
                      </span>
                      <span className="flex items-center gap-3 font-data text-on-surface-variant shrink-0">
                        {Math.round(e.calories)} kcal
                        <button aria-label="Delete" onClick={() => deleteFoodEntry(e.id)}>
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
          1. Copy the prompt into your AI agent and answer its questions. 2. Paste the JSON it
          returns below.
        </p>
        <button
          onClick={copyPrompt}
          className="rounded-xl bg-secondary-container px-4 py-2 text-sm font-semibold flex items-center gap-2"
        >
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
