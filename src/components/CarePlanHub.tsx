import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  ClipboardCopy,
  HeartPulse,
  MessageSquareText,
  Pill,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useHealth } from '../context/HealthContext';
import type { CareFollowUp, CarePlanRecord } from '../types/health';
import {
  buildCarePlanPrompt,
  carePlanToLabReport,
  formatFrequencyBadge,
  isMedicationTakenForPeriod,
  parseCarePlanJson,
} from '../utils/carePlan';
import { getCheckpointCountdowns } from '../utils/planHelpers';
import { todayIso } from '../utils/nutrition';

const CARD =
  'rounded-[28px] bg-surface-container-lowest p-5 sm:p-6 shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/20';
const INPUT =
  'w-full rounded-2xl bg-surface-container-low border border-outline-variant/40 px-4 py-3 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary';

function followUpBadgeClasses(category: CareFollowUp['category']): string {
  switch (category) {
    case 'appointment':
      return 'bg-secondary-container text-on-secondary-container';
    case 'lab':
      return 'bg-tertiary-container text-on-tertiary-container';
    default:
      return 'bg-surface-container text-on-surface-variant';
  }
}

export function CarePlanHub() {
  const {
    profile,
    importCarePlan,
    deleteCarePlan,
    toggleCareMedicationDose,
    toggleCareFollowUp,
    importLabReports,
    updateNutritionConfig,
  } = useHealth();

  const [doctorMessage, setDoctorMessage] = useState('');
  const [pastedJson, setPastedJson] = useState('');
  const [copiedMode, setCopiedMode] = useState<'with-msg' | 'prompt-only' | null>(null);
  const [showPrompt, setShowPrompt] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [pendingPlan, setPendingPlan] = useState<CarePlanRecord | null>(null);
  const [alsoImportLabs, setAlsoImportLabs] = useState(true);
  const [alsoAppendDietNotes, setAlsoAppendDietNotes] = useState(true);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [expandedPlanIds, setExpandedPlanIds] = useState<Set<string>>(new Set());

  const today = todayIso();
  const carePlans = useMemo(
    () => [...(profile.carePlans ?? [])].reverse(),
    [profile.carePlans]
  );

  const activeMeds = useMemo(() => {
    const out: Array<{ planId: string; provider?: string; med: CarePlanRecord['medications'][number] }> = [];
    for (const p of carePlans) {
      for (const med of p.medications ?? []) {
        out.push({ planId: p.id, provider: p.provider, med });
      }
    }
    return out;
  }, [carePlans]);

  const allFollowUps = useMemo(() => {
    const out: Array<{ planId: string; provider?: string; item: CareFollowUp }> = [];
    for (const p of carePlans) {
      for (const item of p.followUps ?? []) {
        out.push({ planId: p.id, provider: p.provider, item });
      }
    }
    return out.sort((a, b) => Number(Boolean(a.item.completed)) - Number(Boolean(b.item.completed)));
  }, [carePlans]);

  const pendingFollowUpCount = allFollowUps.filter((f) => !f.item.completed).length;

  const checkpoints = useMemo(
    () => getCheckpointCountdowns(profile.carePlans ?? [], profile.cyclePlan ?? null, today),
    [profile.carePlans, profile.cyclePlan, today]
  );

  const uniqueGuidance = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const p of carePlans) {
      for (const g of p.lifestyleGuidance ?? []) {
        const key = g.toLowerCase().trim();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        out.push(g);
      }
    }
    return out;
  }, [carePlans]);

  const previewPrompt = useMemo(() => buildCarePlanPrompt(doctorMessage), [doctorMessage]);

  async function handleCopy(mode: 'with-msg' | 'prompt-only') {
    const text = mode === 'with-msg' ? buildCarePlanPrompt(doctorMessage) : buildCarePlanPrompt();
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMode(mode);
      window.setTimeout(() => setCopiedMode(null), 2000);
    } catch {
      // Clipboard blocked in some embedded webviews
      setShowPrompt(true);
    }
  }

  function handlePreview() {
    setParseError(null);
    setSavedNotice(null);
    const res = parseCarePlanJson(pastedJson);
    if (!res.ok) {
      setParseError(res.error);
      return;
    }
    setPendingPlan(res.plan);
    setAlsoImportLabs(Boolean(res.plan.labMentions && res.plan.labMentions.length > 0));
    setAlsoAppendDietNotes(Boolean(res.plan.dietNotes && profile.nutrition?.config));
  }

  function handleConfirmImport() {
    if (!pendingPlan) return;
    importCarePlan(pendingPlan);
    const parts: string[] = ['care plan'];

    if (alsoImportLabs && pendingPlan.labMentions && pendingPlan.labMentions.length > 0) {
      const report = carePlanToLabReport(pendingPlan);
      if (report) {
        importLabReports([report]);
        parts.push(`${report.markers.length} mentioned lab(s)`);
      }
    }

    if (alsoAppendDietNotes && pendingPlan.dietNotes && profile.nutrition?.config) {
      const cur = profile.nutrition.config;
      const existingNotes = (cur.notes ?? '').trim();
      const noteToAdd = pendingPlan.dietNotes.trim();
      if (noteToAdd && !existingNotes.includes(noteToAdd)) {
        updateNutritionConfig({
          ...cur,
          notes: existingNotes ? `${existingNotes}\n${noteToAdd}` : noteToAdd,
        });
        parts.push('nutrition notes');
      }
    }

    setSavedNotice(`Imported: ${parts.join(', ')}.`);
    setPendingPlan(null);
    setPastedJson('');
    setDoctorMessage('');
  }

  function toggleExpanded(id: string) {
    setExpandedPlanIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div className="space-y-6">
      {/* Compact Summary Strip when plans exist */}
      {carePlans.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
          <div className="rounded-[24px] bg-surface-container-lowest p-4 sm:p-5 shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/20">
            <span className="text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant block">
              Active Meds
            </span>
            <span className="font-data text-2xl font-bold text-on-surface mt-1 block">
              {activeMeds.length}
            </span>
          </div>
          <div className="rounded-[24px] bg-surface-container-lowest p-4 sm:p-5 shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/20">
            <span className="text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant block">
              Pending Follow-Ups
            </span>
            <span className="font-data text-2xl font-bold text-on-surface mt-1 block">
              {pendingFollowUpCount}
            </span>
          </div>
          <div className="col-span-2 sm:col-span-1 rounded-[24px] bg-surface-container-lowest p-4 sm:p-5 shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/20">
            <span className="text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant block">
              Saved Messages
            </span>
            <span className="font-data text-2xl font-bold text-on-surface mt-1 block">
              {carePlans.length}
            </span>
          </div>
        </div>
      )}

      {/* Checkpoint Countdowns */}
      {checkpoints.length > 0 && (
        <section className={CARD + ' space-y-4'}>
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-2xl bg-secondary-container text-on-secondary-container flex items-center justify-center shrink-0">
              <CalendarClock className="w-[18px] h-[18px]" />
            </span>
            <div>
              <h2 className="text-base font-bold text-on-surface">Checkpoint Countdowns</h2>
              <p className="text-xs text-on-surface-variant">
                Upcoming clinical rechecks and medication phase transitions
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {checkpoints.map((cp) => {
              const countdownLabel =
                cp.status === 'today'
                  ? 'Due today'
                  : cp.status === 'overdue'
                    ? `${Math.abs(cp.daysUntil)}d overdue`
                    : `${cp.daysUntil}d left`;
              const badgeCls =
                cp.status === 'overdue'
                  ? 'bg-error-container/70 text-error'
                  : cp.status === 'today'
                    ? 'bg-tertiary-container text-on-tertiary-container'
                    : 'bg-secondary-container text-on-secondary-container';
              return (
                <div
                  key={cp.id}
                  className="rounded-2xl bg-surface-container-low/75 border border-outline-variant/25 p-4 flex flex-col justify-between gap-2.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant">
                        {cp.category}
                      </p>
                      <h3 className="text-sm font-bold text-on-surface mt-0.5">{cp.title}</h3>
                      {cp.provider && (
                        <p className="text-xs text-on-surface-variant mt-0.5">{cp.provider}</p>
                      )}
                    </div>
                    <span className={`px-2.5 py-1 rounded-full font-data text-[11px] font-bold shrink-0 ${badgeCls}`}>
                      {countdownLabel}
                    </span>
                  </div>
                  <div className="space-y-1">
                    <p className="font-data text-xs font-semibold text-primary">
                      Target date: {cp.dueDate}
                    </p>
                    {cp.notes && (
                      <p className="text-xs text-on-surface-variant leading-relaxed">{cp.notes}</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Active Medications & Supplements */}
      {activeMeds.length > 0 && (
        <section className={CARD + ' space-y-4'}>
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-2xl bg-secondary-container text-on-secondary-container flex items-center justify-center shrink-0">
                <Pill className="w-[18px] h-[18px]" />
              </span>
              <div>
                <h2 className="text-base font-bold text-on-surface">
                  Medications &amp; Supplements
                </h2>
                <p className="text-xs text-on-surface-variant">
                  Tap to check off doses. Weekly items stay checked for the full week.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {activeMeds.map(({ planId, provider, med }) => {
              const taken = isMedicationTakenForPeriod(med, today);
              const takenCount = med.takenDates?.length ?? 0;
              const nameLower = med.name.toLowerCase();
              const isIronMed = nameLower.includes('ferrous') || nameLower.includes('iron');
              const isVitD50k = nameLower.includes('vitamin d') && med.dose.toLowerCase().includes('50,000');
              return (
                <div
                  key={`${planId}-${med.id}`}
                  className={`rounded-2xl p-4 border transition-colors flex flex-col justify-between gap-3 ${
                    taken
                      ? 'bg-secondary-container/30 border-primary/35'
                      : 'bg-surface-container-low/70 border-outline-variant/30'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-on-surface">{med.name}</h3>
                        <p className="font-data text-xs font-semibold text-primary mt-0.5">
                          {med.dose}
                        </p>
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-surface-container-lowest text-on-surface-variant font-data text-[10px] font-semibold uppercase shrink-0 border border-outline-variant/30">
                        {formatFrequencyBadge(med)}
                      </span>
                    </div>

                    {(med.durationText || med.endDate || provider) && (
                      <p className="text-[11px] text-on-surface-variant">
                        {[
                          med.durationText ? `For ${med.durationText}` : null,
                          med.endDate ? `through ${med.endDate}` : null,
                          provider ? provider : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    )}

                    {med.interactions && (
                      <div className="flex items-start gap-2 rounded-xl bg-tertiary-container/65 text-on-tertiary-container px-3 py-2 text-xs font-medium">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{med.interactions}</span>
                      </div>
                    )}

                    {med.instructions && (
                      <p className="text-xs text-on-surface-variant leading-relaxed">
                        {med.instructions}
                      </p>
                    )}

                    {med.stepDownPlan && (
                      <p className="text-xs text-secondary font-medium">
                        Next phase: {med.stepDownPlan}
                      </p>
                    )}

                    {isIronMed && (
                      <div className="rounded-xl bg-secondary-container/40 text-on-surface px-3 py-2 text-[11px] leading-relaxed">
                        <span className="font-bold text-primary">Absorption tip:</span> Pair with Vitamin C (citrus/fruit). Space dairy, tea, and coffee 1–2 hrs before or after.
                      </div>
                    )}

                    {isVitD50k && (
                      <div className="rounded-xl bg-surface-container-lowest border border-outline-variant/30 px-3 py-2 text-[11px] text-on-surface-variant leading-relaxed">
                        <span className="font-bold text-on-surface">Schedule:</span> Weekly Sunday dose with a meal. Auto step-down reminder to <span className="font-data font-semibold text-primary">1,000 IU daily</span> after {med.endDate ?? '2027-04-27'}.
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="font-data text-[11px] text-on-surface-variant">
                      {takenCount > 0 ? `${takenCount} dose(s) logged` : 'Not logged yet'}
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleCareMedicationDose(planId, med.id, today)}
                      className={`inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                        taken
                          ? 'bg-primary text-on-primary shadow-[var(--shadow-cta)]'
                          : 'bg-surface-container-lowest text-on-surface hover:bg-secondary-container hover:text-on-secondary-container border border-outline-variant/40'
                      }`}
                    >
                      {taken ? <Check className="w-3.5 h-3.5" /> : <Circle className="w-3.5 h-3.5" />}
                      <span>
                        {taken
                          ? med.frequency === 'weekly'
                            ? 'Taken this week'
                            : 'Taken today'
                          : med.frequency === 'weekly'
                            ? 'Mark weekly dose'
                            : 'Mark taken'}
                      </span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Follow-Ups + Lifestyle Guidance */}
      {(allFollowUps.length > 0 || uniqueGuidance.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {allFollowUps.length > 0 && (
            <section
              className={`${
                uniqueGuidance.length > 0 ? 'lg:col-span-7' : 'lg:col-span-12'
              } ${CARD} space-y-4`}
            >
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center shrink-0">
                  <CalendarClock className="w-[18px] h-[18px]" />
                </span>
                <div>
                  <h2 className="text-base font-bold text-on-surface">
                    Follow-Ups &amp; Action Items
                  </h2>
                  <p className="text-xs text-on-surface-variant">
                    {pendingFollowUpCount} remaining
                  </p>
                </div>
              </div>

              <div className="space-y-2.5">
                {allFollowUps.map(({ planId, item }) => (
                  <button
                    key={`${planId}-${item.id}`}
                    type="button"
                    onClick={() => toggleCareFollowUp(planId, item.id)}
                    className={`w-full text-left rounded-2xl p-3.5 flex items-start gap-3 transition-colors cursor-pointer min-h-[48px] ${
                      item.completed
                        ? 'bg-surface-container-low/45 opacity-70'
                        : 'bg-surface-container-low/80 hover:bg-surface-container'
                    }`}
                  >
                    <span className="mt-0.5 text-primary shrink-0">
                      {item.completed ? (
                        <CheckCircle2 className="w-5 h-5" />
                      ) : (
                        <Circle className="w-5 h-5 text-on-surface-variant" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`text-sm font-semibold ${
                            item.completed ? 'line-through text-on-surface-variant' : 'text-on-surface'
                          }`}
                        >
                          {item.title}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase shrink-0 ${followUpBadgeClasses(
                            item.category
                          )}`}
                        >
                          {item.category}
                        </span>
                      </div>
                      {(item.dueDate || item.timeframeText || item.notes) && (
                        <p className="text-xs text-on-surface-variant">
                          {[
                            item.dueDate ? `Target: ${item.dueDate}` : null,
                            item.timeframeText ? item.timeframeText : null,
                            item.notes ? item.notes : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {uniqueGuidance.length > 0 && (
            <section
              className={`${
                allFollowUps.length > 0 ? 'lg:col-span-5' : 'lg:col-span-12'
              } ${CARD} space-y-4`}
            >
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center shrink-0">
                  <HeartPulse className="w-[18px] h-[18px]" />
                </span>
                <div>
                  <h2 className="text-base font-bold text-on-surface">
                    Lifestyle &amp; Diet Guidance
                  </h2>
                  <p className="text-xs text-on-surface-variant">
                    Recommendations from your provider messages
                  </p>
                </div>
              </div>

              <ul className="space-y-2">
                {uniqueGuidance.map((line) => (
                  <li
                    key={line}
                    className="rounded-2xl bg-surface-container-low/75 px-3.5 py-2.5 text-xs text-on-surface leading-relaxed flex items-start gap-2"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {/* Built-in Prompt + Doctor Message Import Workflow */}
      <section className={CARD + ' space-y-5 border border-outline-variant/25'}>
        <div className="flex items-start gap-3">
          <span className="w-10 h-10 rounded-2xl bg-secondary-container text-on-secondary-container flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5" />
          </span>
          <div className="space-y-1">
            <h2 className="text-base font-bold text-on-surface">
              Import a Doctor Message or Email Thread
            </h2>
            <p className="text-xs text-on-surface-variant max-w-2xl leading-relaxed">
              Paste any MyChart / FollowMyHealth message thread below, copy the built-in AI prompt,
              send it to your preferred AI agent, and paste the JSON response back here. Vitalis
              turns it into trackable medications, warnings, follow-ups, and optional lab entries —
              all synced across web &amp; mobile.
            </p>
          </div>
        </div>

        {/* Step 1: Paste message & copy prompt */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="vitalis-doctor-message"
              className="text-xs font-bold uppercase tracking-wider text-on-surface-variant"
            >
              1. Paste Doctor Message (Optional)
            </label>
            <button
              type="button"
              onClick={() => setShowPrompt((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:text-secondary cursor-pointer"
            >
              <span>{showPrompt ? 'Hide prompt' : 'View built-in prompt'}</span>
              {showPrompt ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>

          <textarea
            id="vitalis-doctor-message"
            rows={5}
            value={doctorMessage}
            onChange={(e) => setDoctorMessage(e.target.value)}
            placeholder="Paste an email thread from your doctor (e.g. blood test results, iron/vitamin D dosing, dairy spacing rules, 3-month follow-up instructions)…"
            className={INPUT}
          />

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleCopy('with-msg')}
              className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2.5 rounded-full bg-primary hover:bg-secondary text-on-primary text-xs font-semibold shadow-[var(--shadow-cta)] transition-all cursor-pointer"
            >
              {copiedMode === 'with-msg' ? (
                <Check className="w-4 h-4" />
              ) : (
                <ClipboardCopy className="w-4 h-4" />
              )}
              <span>
                {copiedMode === 'with-msg'
                  ? 'Copied Prompt + Message'
                  : doctorMessage.trim()
                    ? 'Copy Built-In Prompt + Message'
                    : 'Copy Built-In AI Prompt'}
              </span>
            </button>

            {doctorMessage.trim() && (
              <button
                type="button"
                onClick={() => void handleCopy('prompt-only')}
                className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2.5 rounded-full bg-surface-container-low hover:bg-surface-container text-xs font-semibold text-on-surface cursor-pointer"
              >
                {copiedMode === 'prompt-only' ? (
                  <Check className="w-4 h-4 text-primary" />
                ) : (
                  <ClipboardCopy className="w-4 h-4 text-on-surface-variant" />
                )}
                <span>{copiedMode === 'prompt-only' ? 'Copied Prompt Only' : 'Copy Prompt Only'}</span>
              </button>
            )}
          </div>

          {showPrompt && (
            <pre className="rounded-2xl bg-surface-container-low p-4 text-[11px] font-data text-on-surface overflow-x-auto max-h-64 leading-relaxed border border-outline-variant/30 whitespace-pre-wrap">
              {previewPrompt}
            </pre>
          )}
        </div>

        <div className="h-px bg-outline-variant/25" aria-hidden="true" />

        {/* Step 2: Paste JSON returned by AI */}
        <div className="space-y-2.5">
          <label
            htmlFor="vitalis-careplan-json"
            className="text-xs font-bold uppercase tracking-wider text-on-surface-variant block"
          >
            2. Paste AI JSON Output
          </label>
          <textarea
            id="vitalis-careplan-json"
            rows={5}
            value={pastedJson}
            onChange={(e) => {
              setPastedJson(e.target.value);
              if (parseError) setParseError(null);
            }}
            placeholder='{"schemaVersion": 1, "sourceTitle": "Blood Test Results", "medications": [...], "followUps": [...]}'
            className={INPUT + ' font-data text-xs'}
          />

          {parseError && (
            <p className="text-xs font-semibold text-error bg-error-container/60 rounded-2xl px-4 py-2.5">
              {parseError}
            </p>
          )}

          {savedNotice && (
            <p className="text-xs font-semibold text-primary bg-secondary-container/50 rounded-2xl px-4 py-2.5">
              {savedNotice}
            </p>
          )}

          <button
            type="button"
            disabled={!pastedJson.trim()}
            onClick={handlePreview}
            className="inline-flex items-center justify-center gap-2 min-h-[42px] px-5 py-2.5 rounded-full bg-secondary hover:bg-primary text-on-secondary text-xs font-semibold shadow-[var(--shadow-cta)] transition-all cursor-pointer disabled:opacity-45"
          >
            <MessageSquareText className="w-4 h-4" />
            <span>Preview &amp; Import Care Plan</span>
          </button>
        </div>
      </section>

      {/* Review Extracted Care Plan Card */}
      {pendingPlan && (
        <section className={CARD + ' border border-primary/35 space-y-4'}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="font-data text-[10px] font-bold uppercase tracking-widest text-primary">
                Review Before Saving
              </span>
              <h3 className="text-base font-bold text-on-surface mt-0.5">
                {pendingPlan.sourceTitle}
              </h3>
              <p className="text-xs text-on-surface-variant">
                {[pendingPlan.provider, pendingPlan.messageDate].filter(Boolean).join(' · ')}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPendingPlan(null)}
                className="min-h-[40px] px-4 py-2 rounded-full bg-surface-container-low text-xs font-semibold text-on-surface-variant hover:text-on-surface cursor-pointer"
              >
                Discard
              </button>
              <button
                type="button"
                onClick={handleConfirmImport}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-5 py-2 rounded-full bg-primary hover:bg-secondary text-on-primary text-xs font-semibold shadow-[var(--shadow-cta)] cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Save Care Plan</span>
              </button>
            </div>
          </div>

          {pendingPlan.summary && (
            <p className="text-xs text-on-surface-variant leading-relaxed bg-surface-container-low/70 rounded-2xl p-3.5">
              {pendingPlan.summary}
            </p>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {pendingPlan.medications.length > 0 && (
              <div className="rounded-2xl bg-surface-container-low/70 p-4 space-y-2">
                <p className="font-bold text-on-surface">
                  Medications &amp; Supplements ({pendingPlan.medications.length})
                </p>
                {pendingPlan.medications.map((m) => (
                  <div key={m.id} className="space-y-0.5">
                    <p className="font-semibold text-on-surface">
                      {m.name} — <span className="font-data text-primary">{m.dose}</span> (
                      {formatFrequencyBadge(m)})
                    </p>
                    {m.interactions && (
                      <p className="text-on-tertiary-container text-[11px]">{m.interactions}</p>
                    )}
                    {m.stepDownPlan && (
                      <p className="text-secondary text-[11px]">Next: {m.stepDownPlan}</p>
                    )}
                  </div>
                ))}
              </div>
            )}

            {pendingPlan.followUps.length > 0 && (
              <div className="rounded-2xl bg-surface-container-low/70 p-4 space-y-2">
                <p className="font-bold text-on-surface">
                  Follow-Ups ({pendingPlan.followUps.length})
                </p>
                {pendingPlan.followUps.map((f) => (
                  <div key={f.id} className="space-y-0.5">
                    <p className="font-semibold text-on-surface">{f.title}</p>
                    <p className="text-on-surface-variant text-[11px]">
                      {[f.dueDate, f.timeframeText, f.category].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {pendingPlan.lifestyleGuidance.length > 0 && (
            <div className="rounded-2xl bg-surface-container-low/70 p-4 space-y-1.5 text-xs">
              <p className="font-bold text-on-surface">
                Lifestyle Guidance ({pendingPlan.lifestyleGuidance.length})
              </p>
              <ul className="list-disc list-inside text-on-surface-variant space-y-0.5">
                {pendingPlan.lifestyleGuidance.map((g) => (
                  <li key={g}>{g}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Optional cross-module sync checkboxes */}
          {(pendingPlan.labMentions?.length || (pendingPlan.dietNotes && profile.nutrition?.config)) && (
            <div className="flex flex-col sm:flex-row gap-3 pt-1">
              {pendingPlan.labMentions && pendingPlan.labMentions.length > 0 && (
                <label className="flex-1 rounded-2xl p-3.5 flex items-start gap-3 cursor-pointer border bg-secondary-container/30 border-primary/35 text-xs">
                  <input
                    type="checkbox"
                    checked={alsoImportLabs}
                    onChange={(e) => setAlsoImportLabs(e.target.checked)}
                    className="mt-0.5 accent-primary"
                  />
                  <span>
                    <strong className="text-on-surface block">
                      Also add {pendingPlan.labMentions.length} mentioned lab value(s) to Lab Results
                    </strong>
                    <span className="text-on-surface-variant">
                      {pendingPlan.labMentions.map((l) => l.name).join(', ')}
                    </span>
                  </span>
                </label>
              )}

              {pendingPlan.dietNotes && profile.nutrition?.config && (
                <label className="flex-1 rounded-2xl p-3.5 flex items-start gap-3 cursor-pointer border bg-secondary-container/30 border-primary/35 text-xs">
                  <input
                    type="checkbox"
                    checked={alsoAppendDietNotes}
                    onChange={(e) => setAlsoAppendDietNotes(e.target.checked)}
                    className="mt-0.5 accent-primary"
                  />
                  <span>
                    <strong className="text-on-surface block">
                      Append dietary notes to Nutrition profile
                    </strong>
                    <span className="text-on-surface-variant">{pendingPlan.dietNotes}</span>
                  </span>
                </label>
              )}
            </div>
          )}
        </section>
      )}

      {/* Saved Doctor Messages History */}
      {carePlans.length > 0 && (
        <section className={CARD + ' space-y-3'}>
          <h2 className="text-base font-bold text-on-surface">
            Saved Doctor Messages ({carePlans.length})
          </h2>
          <div className="divide-y divide-outline-variant/25">
            {carePlans.map((plan) => {
              const expanded = expandedPlanIds.has(plan.id);
              return (
                <div key={plan.id} className="py-3 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => toggleExpanded(plan.id)}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <span className="w-9 h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center shrink-0">
                        <MessageSquareText className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-on-surface truncate">
                          {plan.sourceTitle}
                        </p>
                        <p className="font-data text-[11px] text-on-surface-variant truncate">
                          {plan.messageDate}
                          {plan.provider ? ` · ${plan.provider}` : ''}
                          {` · ${plan.medications.length} med(s) · ${plan.followUps.length} follow-up(s)`}
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteCarePlan(plan.id)}
                      aria-label={`Delete ${plan.sourceTitle}`}
                      className="p-2 rounded-full text-on-surface-variant hover:text-error hover:bg-error-container/40 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  {expanded && plan.summary && (
                    <p className="text-xs text-on-surface-variant leading-relaxed pl-12 pr-2">
                      {plan.summary}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
