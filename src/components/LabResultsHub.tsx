import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  FileText,
  Loader2,
  Search,
  Trash2,
  TrendingDown,
  TrendingUp,
  Upload,
  X,
} from 'lucide-react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useHealth } from '../context/HealthContext';
import { useTheme } from '../context/ThemeContext';
import type { LabCategory, LabMarkerResult, LabReportRecord } from '../types/health';
import type { ParsedClinicalSummary } from '../utils/clinicalSummaryParser';
import {
  buildBiomarkerSeries,
  computeLabGauge,
  getLabDeltaTone,
  type BiomarkerSeries,
} from '../utils/labParser';
import { getChartPalette } from './chartTheme';
import { Modal } from './Modal';

type FilterTab = 'all' | 'flagged' | LabCategory;

const FILTER_TABS: Array<{ id: FilterTab; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'flagged', label: 'Flagged' },
  { id: 'metabolic', label: 'Metabolic' },
  { id: 'lipids', label: 'Lipids' },
  { id: 'cbc', label: 'CBC' },
  { id: 'vitamins_iron', label: 'Vitamins & Iron' },
  { id: 'thyroid', label: 'Thyroid' },
];

function flagBadgeClasses(flag: LabMarkerResult['flag']): string {
  if (flag === 'low' || flag === 'high') {
    return 'bg-tertiary-container text-on-tertiary-container';
  }
  if (flag === 'normal') {
    return 'bg-secondary-container text-on-secondary-container';
  }
  return 'bg-surface-container text-on-surface-variant';
}

function formatRangeShort(marker: LabMarkerResult): string {
  if (marker.refLow !== undefined && marker.refHigh !== undefined) {
    return `${marker.refLow}–${marker.refHigh}${marker.unit ? ` ${marker.unit}` : ''}`;
  }
  if (marker.refHigh !== undefined) {
    return `≤${marker.refHigh}${marker.unit ? ` ${marker.unit}` : ''}`;
  }
  if (marker.refLow !== undefined) {
    return `≥${marker.refLow}${marker.unit ? ` ${marker.unit}` : ''}`;
  }
  return marker.refText || 'No ref range';
}

function formatMarkerReading(marker: LabMarkerResult): string {
  if (marker.valueText && marker.valueText.trim()) return marker.valueText.trim();
  if (marker.value !== null && marker.value !== undefined) {
    return `${marker.qualifier ?? ''}${marker.value}`;
  }
  return '--';
}

export function LabResultsHub() {
  const {
    profile,
    importLabReports,
    deleteLabReport,
    importMeasurements,
    setBiometricProfile,
    updateRegionalBiometrics,
  } = useHealth();
  const { resolvedTheme } = useTheme();
  const palette = getChartPalette(resolvedTheme);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [dragging, setDragging] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [pendingReports, setPendingReports] = useState<LabReportRecord[]>([]);
  const [selectedPendingIds, setSelectedPendingIds] = useState<Set<string>>(new Set());
  const [pendingSummary, setPendingSummary] = useState<ParsedClinicalSummary | null>(null);
  const [importProfileFields, setImportProfileFields] = useState(true);
  const [importVitalsFields, setImportVitalsFields] = useState(true);
  const [importBpFields, setImportBpFields] = useState(true);
  const [summarySavedNotice, setSummarySavedNotice] = useState<string | null>(null);

  const [filter, setFilter] = useState<FilterTab>('all');
  const [search, setSearch] = useState('');
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [showAllFlagged, setShowAllFlagged] = useState(false);
  const [showUploader, setShowUploader] = useState(false);

  const labReports = profile.labReports ?? [];
  const allSeries = useMemo(() => buildBiomarkerSeries(labReports), [labReports]);
  const flaggedSeries = useMemo(
    () => allSeries.filter((s) => s.latest.flag === 'low' || s.latest.flag === 'high'),
    [allSeries]
  );

  const filteredSeries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allSeries.filter((s) => {
      if (filter === 'flagged' && s.latest.flag !== 'low' && s.latest.flag !== 'high') return false;
      if (filter !== 'all' && filter !== 'flagged' && s.category !== filter) return false;
      if (q && !s.name.toLowerCase().includes(q) && !(s.loincCode || '').includes(q)) return false;
      return true;
    });
  }, [allSeries, filter, search]);

  const activeSeries: BiomarkerSeries | null = useMemo(() => {
    if (!activeKey) return null;
    return allSeries.find((s) => s.canonicalKey === activeKey) ?? null;
  }, [allSeries, activeKey]);

  async function processFiles(files: FileList | File[]) {
    const list = Array.from(files).filter(
      (f) => f.name.toLowerCase().endsWith('.pdf') || f.name.toLowerCase().endsWith('.txt')
    );
    if (list.length === 0) {
      setExtractError('Select one or more PDF or TXT lab report files.');
      return;
    }
    setExtractError(null);
    setSummarySavedNotice(null);
    setExtracting(true);
    try {
      const { extractDocumentFromFile } = await import('../utils/labPdfExtractor');
      const parsed: LabReportRecord[] = [];
      let detectedSummary: ParsedClinicalSummary | null = null;
      for (const file of list) {
        const { labReport, clinicalSummary } = await extractDocumentFromFile(file);
        if (labReport && labReport.markers.length > 0) {
          parsed.push(labReport);
        }
        if (clinicalSummary) {
          detectedSummary = clinicalSummary;
        }
      }
      setPendingReports(parsed);
      setSelectedPendingIds(new Set(parsed.filter((r) => r.markers.length > 0).map((r) => r.id)));
      setPendingSummary(detectedSummary);
      if (detectedSummary) {
        setImportProfileFields(true);
        setImportVitalsFields(true);
        setImportBpFields(true);
      }
    } catch (err) {
      setExtractError(
        err instanceof Error
          ? `Could not extract PDF: ${err.message}`
          : 'Could not extract text from one of the selected PDFs.'
      );
    } finally {
      setExtracting(false);
    }
  }

  function handleSavePending() {
    const toSave = pendingReports.filter((r) => selectedPendingIds.has(r.id));
    if (toSave.length > 0) {
      importLabReports(toSave);
    }

    const parts: string[] = [];
    if (toSave.length > 0) parts.push(`${toSave.length} lab report(s)`);

    if (pendingSummary) {
      if (
        importProfileFields &&
        (pendingSummary.demographics.ageYears !== undefined ||
          pendingSummary.demographics.biologicalSex !== undefined)
      ) {
        setBiometricProfile({
          ...(pendingSummary.demographics.ageYears !== undefined
            ? { ageYears: pendingSummary.demographics.ageYears }
            : {}),
          ...(pendingSummary.demographics.biologicalSex !== undefined
            ? { biologicalSex: pendingSummary.demographics.biologicalSex }
            : {}),
        });
        parts.push('demographics');
      }

      if (importVitalsFields && pendingSummary.measurements.length > 0) {
        const existingDates = new Set(profile.measurements.map((m) => m.recordedAt.slice(0, 10)));
        const fresh = pendingSummary.measurements.filter((m) => !existingDates.has(m.recordedAt));
        if (fresh.length > 0) {
          importMeasurements(fresh);
          parts.push(`${fresh.length} check-in(s)`);
        }
      }

      if (importBpFields && pendingSummary.bpEntries.length > 0) {
        const existingBpDates = new Set(
          (profile.regionalHistory ?? [])
            .filter((e) => e.values.systolicBp !== undefined && e.values.diastolicBp !== undefined)
            .map((e) => e.recordedAt.slice(0, 10))
        );
        const freshBp = pendingSummary.bpEntries.filter(
          (e) => !existingBpDates.has(e.recordedAt)
        );
        for (const bp of freshBp) {
          updateRegionalBiometrics(
            { systolicBp: bp.systolicBp, diastolicBp: bp.diastolicBp },
            bp.source,
            bp.recordedAt
          );
        }
        if (freshBp.length > 0) parts.push(`${freshBp.length} BP reading(s)`);
      }
    }

    if (parts.length > 0) {
      setSummarySavedNotice(`Imported: ${parts.join(', ')}.`);
    }
    setPendingReports([]);
    setSelectedPendingIds(new Set());
    setPendingSummary(null);
  }

  const chartData = useMemo(() => {
    if (!activeSeries) return [];
    return activeSeries.history
      .filter((m) => typeof m.value === 'number' && Number.isFinite(m.value))
      .map((m) => {
        const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(m.collectedAt);
        const label = match
          ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).toLocaleDateString(
              undefined,
              { month: 'short', day: 'numeric', year: '2-digit' }
            )
          : m.collectedAt;
        return { date: label, value: m.value, panel: m.panelName };
      });
  }, [activeSeries]);

  return (
    <div className="space-y-5">
      {/* Compact Upload Toolbar when reports already exist */}
      {labReports.length > 0 && !showUploader && pendingReports.length === 0 && !pendingSummary ? (
        <div className="rounded-xl bg-surface-container-lowest border border-outline-variant/60 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-on-surface-variant">
            <FileText className="w-4 h-4 text-secondary shrink-0" />
            <span>
              <strong className="text-on-surface font-semibold">{labReports.length}</strong> lab
              reports ·{' '}
              <strong className="text-on-surface font-semibold">{allSeries.length}</strong>{' '}
              biomarkers
            </span>
          </div>
          <button
            type="button"
            disabled={extracting}
            onClick={() => setShowUploader(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-primary hover:bg-secondary text-on-primary text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import Lab PDF</span>
          </button>
        </div>
      ) : (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (e.dataTransfer.files.length > 0) void processFiles(e.dataTransfer.files);
          }}
          className={`relative rounded-xl p-6 border border-dashed transition-colors text-center space-y-3 ${
            dragging
              ? 'border-primary bg-secondary-container/40'
              : 'border-outline-variant/70 bg-surface-container-lowest'
          }`}
        >
          {labReports.length > 0 && (
            <button
              type="button"
              onClick={() => setShowUploader(false)}
              aria-label="Close uploader"
              className="absolute top-3 right-3 p-1.5 rounded-md text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <span className="mx-auto w-10 h-10 rounded-lg bg-surface-container-low text-secondary flex items-center justify-center">
            {extracting ? <Loader2 className="w-5 h-5 animate-spin" /> : <Upload className="w-5 h-5" />}
          </span>
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-on-surface">
              Upload Bloodwork / MyChart Lab PDFs
            </h2>
            <p className="text-xs text-on-surface-variant max-w-lg mx-auto">
              Parsed 100% locally in your browser—raw PDFs never leave your device.
            </p>
          </div>
          <div className="pt-1">
            <button
              type="button"
              disabled={extracting}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary hover:bg-secondary text-on-primary text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{extracting ? 'Extracting Biomarkers…' : 'Choose Lab PDF(s)'}</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,application/pdf,.txt,text/plain"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) void processFiles(e.target.files);
                e.target.value = '';
              }}
              className="hidden"
            />
          </div>
          {extractError && (
            <p className="text-xs font-semibold text-error bg-error-container/60 rounded-lg px-3 py-1.5 inline-block">
              {extractError}
            </p>
          )}
        </div>
      )}

      {/* Extraction Review Card */}
      {summarySavedNotice && (
        <p className="text-xs font-semibold text-primary bg-secondary-container/45 rounded-2xl px-4 py-2.5">
          {summarySavedNotice}
        </p>
      )}

      {(pendingReports.length > 0 || pendingSummary) && (
        <section className="rounded-[28px] bg-surface-container-lowest p-5 sm:p-6 shadow-[var(--shadow-card)] border border-primary/25 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-on-surface">
                {pendingSummary
                  ? 'Review Extracted Clinical Summary'
                  : `Review Extracted Reports (${pendingReports.length})`}
              </h3>
              <p className="text-xs text-on-surface-variant">
                Verify parsed data before saving. Already-logged dates are skipped automatically.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setPendingReports([]);
                  setSelectedPendingIds(new Set());
                  setPendingSummary(null);
                }}
                className="px-3.5 py-2 rounded-full bg-surface-container-low text-xs font-semibold text-on-surface-variant hover:text-on-surface cursor-pointer"
              >
                Discard
              </button>
              <button
                type="button"
                disabled={
                  selectedPendingIds.size === 0 &&
                  !(
                    pendingSummary &&
                    ((importProfileFields &&
                      (pendingSummary.demographics.ageYears !== undefined ||
                        pendingSummary.demographics.biologicalSex !== undefined)) ||
                      (importVitalsFields && pendingSummary.measurements.length > 0) ||
                      (importBpFields && pendingSummary.bpEntries.length > 0))
                  )
                }
                onClick={handleSavePending}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-primary hover:bg-secondary text-on-primary text-xs font-semibold shadow-[var(--shadow-cta)] cursor-pointer disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Import Selected</span>
              </button>
            </div>
          </div>

          {pendingSummary && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {(pendingSummary.demographics.ageYears !== undefined ||
                pendingSummary.demographics.biologicalSex !== undefined ||
                pendingSummary.demographics.heightCm !== undefined) && (
                <label className="rounded-2xl p-4 flex items-start gap-3 cursor-pointer border bg-secondary-container/35 border-primary/40">
                  <input
                    type="checkbox"
                    checked={importProfileFields}
                    onChange={(e) => setImportProfileFields(e.target.checked)}
                    className="mt-0.5 accent-primary"
                  />
                  <div className="text-xs space-y-1">
                    <p className="font-bold text-on-surface">Profile Demographics</p>
                    <p className="text-on-surface-variant">
                      {[
                        pendingSummary.demographics.ageYears !== undefined
                          ? `Age ${pendingSummary.demographics.ageYears}`
                          : null,
                        pendingSummary.demographics.biologicalSex
                          ? `Sex: ${pendingSummary.demographics.biologicalSex}`
                          : null,
                        pendingSummary.demographics.heightCm !== undefined
                          ? `Height: ${pendingSummary.demographics.heightCm} cm`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                </label>
              )}

              {pendingSummary.measurements.length > 0 && (
                <label className="rounded-2xl p-4 flex items-start gap-3 cursor-pointer border bg-secondary-container/35 border-primary/40">
                  <input
                    type="checkbox"
                    checked={importVitalsFields}
                    onChange={(e) => setImportVitalsFields(e.target.checked)}
                    className="mt-0.5 accent-primary"
                  />
                  <div className="text-xs space-y-1">
                    <p className="font-bold text-on-surface">
                      Weight &amp; HR History ({pendingSummary.measurements.length})
                    </p>
                    <p className="text-on-surface-variant">
                      {pendingSummary.measurements[0].recordedAt} →{' '}
                      {pendingSummary.measurements[pendingSummary.measurements.length - 1].recordedAt}
                    </p>
                  </div>
                </label>
              )}

              {pendingSummary.bpEntries.length > 0 && (
                <label className="rounded-2xl p-4 flex items-start gap-3 cursor-pointer border bg-secondary-container/35 border-primary/40">
                  <input
                    type="checkbox"
                    checked={importBpFields}
                    onChange={(e) => setImportBpFields(e.target.checked)}
                    className="mt-0.5 accent-primary"
                  />
                  <div className="text-xs space-y-1">
                    <p className="font-bold text-on-surface">
                      Blood Pressure History ({pendingSummary.bpEntries.length})
                    </p>
                    <p className="text-on-surface-variant">
                      Latest:{' '}
                      {pendingSummary.bpEntries[pendingSummary.bpEntries.length - 1].systolicBp}/
                      {pendingSummary.bpEntries[pendingSummary.bpEntries.length - 1].diastolicBp}{' '}
                      mmHg
                    </p>
                  </div>
                </label>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {pendingReports.map((r) => {
              const checked = selectedPendingIds.has(r.id);
              const flaggedCount = r.markers.filter(
                (m) => m.flag === 'low' || m.flag === 'high'
              ).length;
              return (
                <label
                  key={r.id}
                  className={`rounded-2xl p-4 flex items-start gap-3 cursor-pointer border transition-colors ${
                    checked
                      ? 'bg-secondary-container/35 border-primary/40'
                      : 'bg-surface-container-low/65 border-outline-variant/30'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => {
                      const next = new Set(selectedPendingIds);
                      if (next.has(r.id)) next.delete(r.id);
                      else next.add(r.id);
                      setSelectedPendingIds(next);
                    }}
                    className="mt-1 rounded border-outline-variant text-primary focus:ring-primary"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-bold text-on-surface truncate">
                        {r.panelName}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {r.dateEstimated && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200 text-[10px] font-semibold">
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            Date estimated
                          </span>
                        )}
                        <span className="font-data text-[11px] text-on-surface-variant">
                          {r.collectedAt}
                        </span>
                      </div>
                    </div>
                    <p className="text-[11px] text-on-surface-variant truncate">
                      {r.sourceFileName} · {r.markers.length} biomarkers
                      {flaggedCount > 0 ? ` · ${flaggedCount} flagged` : ''}
                    </p>
                    {flaggedCount > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {r.markers
                          .filter((m) => m.flag === 'low' || m.flag === 'high')
                          .map((m) => (
                            <span
                              key={m.id}
                              className="px-2 py-0.5 rounded-full bg-tertiary-container text-on-tertiary-container font-data text-[10px] font-semibold"
                            >
                              {m.name}: {formatMarkerReading(m)} {m.flag === 'low' ? 'Low' : 'High'}
                            </span>
                          ))}
                      </div>
                    )}
                  </div>
                </label>
              );
            })}
          </div>
        </section>
      )}

      {/* Flagged Biomarkers Watchlist */}
      {flaggedSeries.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-tertiary" />
              <h3 className="text-sm font-semibold text-on-surface">
                Out-of-Range Watchlist ({flaggedSeries.length})
              </h3>
            </div>
            {flaggedSeries.length > 6 && (
              <button
                type="button"
                onClick={() => setShowAllFlagged((prev) => !prev)}
                className="text-xs font-medium text-primary hover:underline cursor-pointer"
              >
                {showAllFlagged ? 'Show top 6' : `Show all ${flaggedSeries.length}`}
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {flaggedSeries.slice(0, showAllFlagged ? undefined : 6).map((s) => {
              const gauge = computeLabGauge(s.latest);
              const deltaTone = s.delta !== null ? getLabDeltaTone(s.latest.flag, s.delta) : 'neutral';
              const deltaColor =
                deltaTone === 'improving'
                  ? 'text-secondary'
                  : deltaTone === 'worsening'
                    ? 'text-tertiary'
                    : 'text-on-surface-variant';
              return (
                <button
                  key={s.canonicalKey}
                  type="button"
                  onClick={() => setActiveKey(s.canonicalKey)}
                  className="text-left rounded-xl bg-surface-container-lowest p-4 border border-outline-variant/60 hover:border-primary/50 transition-colors space-y-2.5 cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-xs font-semibold text-on-surface block truncate">
                        {s.name}
                      </span>
                      <span className="font-data text-[10px] text-on-surface-variant">
                        {s.latest.collectedAt} · Ref {formatRangeShort(s.latest)}
                      </span>
                    </div>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase shrink-0 ${flagBadgeClasses(
                        s.latest.flag
                      )}`}
                    >
                      {s.latest.flag}
                    </span>
                  </div>

                  <div className="flex items-baseline justify-between gap-2">
                    <div className="flex items-baseline gap-1">
                      <span className="font-data text-xl font-bold text-tertiary">
                        {formatMarkerReading(s.latest)}
                      </span>
                      {s.unit && <span className="text-xs text-on-surface-variant">{s.unit}</span>}
                    </div>
                    {s.delta !== null && (
                      <span className={`inline-flex items-center gap-0.5 font-data text-[11px] font-semibold ${deltaColor}`}>
                        {s.delta < 0 ? (
                          <TrendingDown className="w-3.5 h-3.5" />
                        ) : (
                          <TrendingUp className="w-3.5 h-3.5" />
                        )}
                        {s.delta > 0 ? `+${s.delta}` : s.delta}
                      </span>
                    )}
                  </div>

                  {gauge && (
                    <div className="space-y-1">
                      <div className="relative h-1.5 w-full rounded-full overflow-hidden flex bg-surface-container">
                        {gauge.segments.map((seg, idx) => (
                          <div
                            key={`${s.canonicalKey}-${seg.tone}-${idx}`}
                            style={{ width: `${seg.widthPct}%` }}
                            className={seg.tone === 'normal' ? 'bg-emerald-500/75' : 'bg-amber-400/75'}
                          />
                        ))}
                        <span
                          style={{ left: `${gauge.markerPct}%` }}
                          className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-on-surface ring-2 ring-surface-container-lowest"
                        />
                      </div>
                      <div className="relative h-3 w-full">
                        {gauge.thresholds.map((t) => (
                          <span
                            key={`${s.canonicalKey}-t-${t.pct}`}
                            style={{ left: `${t.pct}%` }}
                            className="absolute top-0 -translate-x-1/2 font-data text-[9px] text-on-surface-variant whitespace-nowrap"
                          >
                            {t.label}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Biomarker Directory + Filters */}
      {allSeries.length > 0 && (
        <section className="rounded-xl bg-surface-container-lowest p-5 border border-outline-variant/60 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-on-surface">
                Tracked Biomarkers ({allSeries.length})
              </h3>
              <p className="text-xs text-on-surface-variant">
                Click any biomarker to inspect its longitudinal trend chart across lab draws.
              </p>
            </div>
            <div className="relative w-full md:w-64">
              <Search className="w-3.5 h-3.5 text-on-surface-variant absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search marker or LOINC…"
                className="w-full rounded-full bg-surface-container-low border border-outline-variant/40 pl-9 pr-4 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {FILTER_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setFilter(t.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-all ${
                  filter === t.id
                    ? 'bg-primary text-on-primary shadow-xs'
                    : 'bg-surface-container-low text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredSeries.map((s) => (
              <button
                key={s.canonicalKey}
                type="button"
                onClick={() => setActiveKey(s.canonicalKey)}
                className="text-left rounded-2xl bg-surface-container-low/70 hover:bg-surface-container p-4 transition-colors flex items-center justify-between gap-3 cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold text-on-surface truncate">{s.name}</span>
                  </div>
                  <span className="font-data text-[10px] text-on-surface-variant block mt-0.5">
                    Ref {formatRangeShort(s.latest)} · {s.history.length} draw
                    {s.history.length === 1 ? '' : 's'}
                  </span>
                </div>
                <div className="text-right shrink-0">
                  <span className="font-data text-sm font-bold text-on-surface block">
                    {formatMarkerReading(s.latest)}{s.unit ? ` ${s.unit}` : ''}
                  </span>
                  <span
                    className={`inline-block mt-0.5 px-2 py-0.5 rounded-full text-[9px] font-bold uppercase ${flagBadgeClasses(
                      s.latest.flag
                    )}`}
                  >
                    {s.latest.flag}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Saved Lab Reports History */}
      {labReports.length > 0 && (
        <section className="rounded-[28px] bg-surface-container-lowest p-5 sm:p-6 shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/20 space-y-3">
          <h3 className="text-base font-bold text-on-surface">
            Saved Lab Reports ({labReports.length})
          </h3>
          <div className="divide-y divide-outline-variant/25">
            {[...labReports].reverse().map((r) => (
              <div key={r.id} className="py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center shrink-0">
                    <FileText className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold text-on-surface truncate">{r.panelName}</p>
                      {r.dateEstimated && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200 text-[10px] font-semibold shrink-0">
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          Verify date
                        </span>
                      )}
                    </div>
                    <p className="font-data text-[11px] text-on-surface-variant truncate">
                      {r.collectedAt} · {r.markers.length} biomarkers
                      {r.labName ? ` · ${r.labName}` : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => deleteLabReport(r.id)}
                  aria-label={`Delete ${r.panelName}`}
                  className="p-2 rounded-full text-on-surface-variant hover:text-error hover:bg-error-container/40 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Biomarker Trend Detail Modal */}
      <Modal
        open={Boolean(activeSeries)}
        onClose={() => setActiveKey(null)}
        ariaLabel={activeSeries ? `${activeSeries.name} trend` : 'Biomarker trend'}
        contentClassName="w-full max-w-xl max-h-[88vh] overflow-y-auto"
      >
        {activeSeries && (
          <div className="w-full rounded-[28px] bg-surface-container-lowest p-6 shadow-2xl space-y-5 relative">
            <button
              type="button"
              onClick={() => setActiveKey(null)}
              aria-label="Close biomarker trend"
              className="absolute top-4 right-4 p-2 rounded-full text-on-surface-variant hover:bg-surface-container-low cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="space-y-1 pr-8">
              <span className="font-data text-[11px] font-semibold text-secondary uppercase">
                {activeSeries.loincCode ? `LOINC ${activeSeries.loincCode}` : activeSeries.category}
              </span>
              <h3 className="text-xl font-bold text-on-surface">{activeSeries.name}</h3>
              <div className="flex flex-wrap items-center gap-2 text-xs font-data">
                <span className="font-bold text-primary">
                  Latest: {formatMarkerReading(activeSeries.latest)}
                  {activeSeries.unit ? ` ${activeSeries.unit}` : ''}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${flagBadgeClasses(
                    activeSeries.latest.flag
                  )}`}
                >
                  {activeSeries.latest.flag}
                </span>
                <span className="text-on-surface-variant">
                  Ref {formatRangeShort(activeSeries.latest)}
                </span>
              </div>
            </div>

            {chartData.length > 0 ? (() => {
              const vals = chartData.map((d) => d.value).filter((v): v is number => typeof v === 'number');
              if (activeSeries.latest.refLow !== undefined) vals.push(activeSeries.latest.refLow);
              if (activeSeries.latest.refHigh !== undefined) vals.push(activeSeries.latest.refHigh);
              const rawMin = vals.length > 0 ? Math.min(...vals) : 0;
              const rawMax = vals.length > 0 ? Math.max(...vals) : 100;
              const pad = Math.max((rawMax - rawMin) * 0.12, 1);
              const yMin = Math.floor(Math.max(0, rawMin - pad));
              const yMax = Math.ceil(rawMax + pad);
              return (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={chartData} margin={{ top: 12, right: 36, left: -8, bottom: 4 }}>
                    <defs>
                      <linearGradient id="labTrendFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={palette.primary} stopOpacity={0.28} />
                        <stop offset="95%" stopColor={palette.primary} stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke={palette.grid} vertical={false} />
                    <XAxis
                      dataKey="date"
                      padding={{ left: 12, right: 18 }}
                      tick={{ fill: palette.tick, fontSize: 11, fontFamily: 'JetBrains Mono' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      domain={[yMin, yMax]}
                      tick={{ fill: palette.tick, fontSize: 11, fontFamily: 'JetBrains Mono' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: palette.tooltipBg,
                        borderColor: palette.tooltipBorder,
                        borderRadius: '14px',
                        color: palette.tooltipText,
                        fontSize: '12px',
                        fontFamily: 'JetBrains Mono',
                      }}
                    />
                    {activeSeries.latest.refLow !== undefined && (
                      <ReferenceLine
                        y={activeSeries.latest.refLow}
                        stroke={palette.refLine}
                        strokeDasharray="4 4"
                        label={{ value: `Low ${activeSeries.latest.refLow}`, position: 'insideBottomRight', fill: palette.tick, fontSize: 10 }}
                      />
                    )}
                    {activeSeries.latest.refHigh !== undefined && (
                      <ReferenceLine
                        y={activeSeries.latest.refHigh}
                        stroke={palette.refLine}
                        strokeDasharray="4 4"
                        label={{ value: `High ${activeSeries.latest.refHigh}`, position: 'insideTopRight', fill: palette.tick, fontSize: 10 }}
                      />
                    )}
                    <Area
                      type="monotone"
                      dataKey="value"
                      name={activeSeries.name}
                      stroke={palette.primary}
                      strokeWidth={2.5}
                      fill="url(#labTrendFill)"
                      dot={{ r: 4.5, fill: palette.primary, stroke: palette.dotStroke, strokeWidth: 2 }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
              );
            })() : (
              <div className="rounded-2xl bg-surface-container-low/70 p-4 text-center text-xs text-on-surface-variant">
                Qualitative or threshold-bounded marker — no exact numeric trend curve available.
              </div>
            )}

            <div className="divide-y divide-outline-variant/25 max-h-40 overflow-y-auto">
              {[...activeSeries.history].reverse().map((h) => (
                <div key={h.id} className="py-2 flex items-center justify-between text-xs font-data">
                  <span className="text-on-surface-variant">{h.collectedAt}</span>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-on-surface">
                      {formatMarkerReading(h)}{h.unit ? ` ${h.unit}` : ''}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase ${flagBadgeClasses(
                        h.flag
                      )}`}
                    >
                      {h.flag}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
