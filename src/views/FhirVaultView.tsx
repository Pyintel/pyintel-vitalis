import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2, FlaskConical, MessageSquareText, Upload } from 'lucide-react';
import { CarePlanHub } from '../components/CarePlanHub';
import { LabResultsHub } from '../components/LabResultsHub';
import { useAuth } from '../context/AuthContext';
import { useHealth } from '../context/HealthContext';
import {
  LOINC_OBSERVATION_CODES,
  measurementsToFhirBundle,
  parseFhirBundleJson,
} from '../utils/fhirMapper';

export function FhirVaultView() {
  const { user } = useAuth();
  const { profile, latestMeasurement, importMeasurements } = useHealth();

  const [tab, setTab] = useState<'labs' | 'care-plan' | 'fhir'>('labs');
  const pendingCareCount = useMemo(
    () =>
      (profile.carePlans ?? []).reduce(
        (acc, p) => acc + (p.followUps ?? []).filter((f) => !f.completed).length,
        0
      ),
    [profile.carePlans]
  );
  const [copied, setCopied] = useState(false);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);

  const bundle = useMemo(
    () =>
      measurementsToFhirBundle(
        profile.measurements,
        user?.sub || 'vitalis-user',
        profile.labReports ?? [],
        profile.regional,
        profile.regionalHistory
      ),
    [profile.measurements, profile.labReports, profile.regional, profile.regionalHistory, user?.sub]
  );

  const bundleJson = useMemo(() => JSON.stringify(bundle, null, 2), [bundle]);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(bundleJson);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked
    }
  }

  function handleDownload() {
    const blob = new Blob([bundleJson], { type: 'application/fhir+json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vitalis-fhir-r4-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleImport() {
    setImportError(null);
    setImportSuccess(null);
    const res = parseFhirBundleJson(importText, profile.heightCm);
    if (res.error) {
      setImportError(res.error);
      return;
    }
    const count = importMeasurements(res.items);
    setImportSuccess(`Imported ${count} measurement check-in(s) into Vitalis.`);
    setImportText('');
  }

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImportText(reader.result);
      }
    };
    reader.readAsText(file);
  }

  const observationCards = [
    {
      loinc: LOINC_OBSERVATION_CODES.weight.code,
      label: 'Body Weight',
      value: latestMeasurement ? `${latestMeasurement.weightKg.toFixed(1)} kg` : '--',
    },
    {
      loinc: LOINC_OBSERVATION_CODES.height.code,
      label: 'Body Height',
      value: latestMeasurement ? `${latestMeasurement.heightCm.toFixed(1)} cm` : '--',
    },
    {
      loinc: LOINC_OBSERVATION_CODES.bmi.code,
      label: 'BMI Index',
      value: latestMeasurement ? `${latestMeasurement.bmi.toFixed(1)} kg/m²` : '--',
    },
    {
      loinc: LOINC_OBSERVATION_CODES.heartRate.code,
      label: 'Heart Rate',
      value: latestMeasurement?.restingHrBpm ? `${latestMeasurement.restingHrBpm} bpm` : '--',
    },
    {
      loinc: LOINC_OBSERVATION_CODES.waist.code,
      label: 'Waist Circumference',
      value: latestMeasurement?.waistCm ? `${latestMeasurement.waistCm.toFixed(1)} cm` : '--',
    },
  ];

  return (
    <div className="flex flex-col gap-7">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant">
            Bloodwork Intelligence · HL7 FHIR 4.0.1
          </p>
          <h1 className="text-3xl font-bold text-on-surface tracking-tight mt-1">
            Labs &amp; FHIR Vault
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Extract biomarkers from MyChart lab PDFs, turn doctor messages into trackable care
            plans, and export LOINC-coded FHIR R4 bundles.
          </p>
        </div>

        <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-secondary-container text-on-secondary-container font-data text-xs font-semibold self-start md:self-auto">
          <FileCode2 className="w-3.5 h-3.5" />
          <span>{bundle.entry.length} FHIR Observations</span>
        </span>
      </div>

      {/* Mode Switcher */}
      <div
        role="tablist"
        aria-label="Labs and FHIR views"
        className="flex flex-wrap items-center gap-1 p-1 rounded-full bg-surface-container-lowest shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/25 self-start max-w-full"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'labs'}
          onClick={() => setTab('labs')}
          className={`inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-full text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
            tab === 'labs'
              ? 'bg-primary text-on-primary shadow-xs'
              : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low'
          }`}
        >
          <FlaskConical className="w-3.5 h-3.5 shrink-0" />
          <span className="sm:hidden">Labs</span>
          <span className="hidden sm:inline">Lab Results &amp; PDF Upload</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'care-plan'}
          onClick={() => setTab('care-plan')}
          className={`inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-full text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
            tab === 'care-plan'
              ? 'bg-primary text-on-primary shadow-xs'
              : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low'
          }`}
        >
          <MessageSquareText className="w-3.5 h-3.5 shrink-0" />
          <span className="sm:hidden">Care Plan</span>
          <span className="hidden sm:inline">Care Plan &amp; Messages</span>
          {pendingCareCount > 0 && (
            <span
              className={`font-data text-[10px] font-bold px-1.5 py-0.5 rounded-full leading-none ${
                tab === 'care-plan'
                  ? 'bg-on-primary/20 text-on-primary'
                  : 'bg-secondary-container text-on-secondary-container'
              }`}
            >
              {pendingCareCount}
            </span>
          )}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'fhir'}
          onClick={() => setTab('fhir')}
          className={`inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-full text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
            tab === 'fhir'
              ? 'bg-primary text-on-primary shadow-xs'
              : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low'
          }`}
        >
          <FileCode2 className="w-3.5 h-3.5 shrink-0" />
          <span className="sm:hidden">FHIR</span>
          <span className="hidden sm:inline">FHIR R4 Vault</span>
        </button>
      </div>

      {tab === 'labs' ? (
        <LabResultsHub />
      ) : tab === 'care-plan' ? (
        <CarePlanHub />
      ) : (
        <>
          {/* LOINC Observation Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        {observationCards.map((card) => (
          <div
            key={card.loinc}
            className="bg-surface-container-lowest p-5 rounded-[24px] shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/20 flex flex-col justify-between gap-2"
          >
            <span className="font-data text-[11px] font-semibold text-primary">
              LOINC {card.loinc}
            </span>
            <span className="text-xs font-semibold text-on-surface-variant">{card.label}</span>
            <span className="font-data text-lg font-bold text-on-surface mt-1">{card.value}</span>
          </div>
        ))}
      </div>

      {/* Export + Import 12-Col Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Live FHIR R4 Bundle Preview */}
        <div className="lg:col-span-7 bg-surface-container-lowest p-6 rounded-[24px] shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/20 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-on-surface">Generated FHIR R4 Bundle</h2>
              <p className="text-xs text-on-surface-variant">
                Standardized JSON built live from your logged telemetry.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-surface-container-low hover:bg-surface-container text-xs font-semibold text-primary transition-colors cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy JSON'}</span>
              </button>
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-secondary hover:bg-primary text-xs font-semibold text-on-secondary shadow-[var(--shadow-cta)] transition-all cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download</span>
              </button>
            </div>
          </div>

          <pre className="rounded-2xl bg-surface-container-low p-4 text-[11px] font-data text-on-surface overflow-x-auto max-h-[380px] leading-relaxed border border-outline-variant/30">
            {bundleJson}
          </pre>
        </div>

        {/* Import FHIR R4 Bundle */}
        <div className="lg:col-span-5 bg-surface-container-lowest p-6 rounded-[24px] shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/20 space-y-4">
          <div>
            <h2 className="text-base font-bold text-on-surface">Import FHIR R4 JSON</h2>
            <p className="text-xs text-on-surface-variant mt-0.5">
              Paste or upload a FHIR R4 <span className="font-data">Bundle</span> or{' '}
              <span className="font-data">Observation</span> containing LOINC{' '}
              <span className="font-data">29463-7</span> (weight) and{' '}
              <span className="font-data">8302-2</span> (height).
            </p>
          </div>

          <label className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-surface-container-low hover:bg-surface-container text-xs font-semibold text-primary cursor-pointer transition-colors">
            <Upload className="w-3.5 h-3.5" />
            <span>Choose .json file</span>
            <input
              type="file"
              accept=".json,application/json"
              onChange={handleFileUpload}
              className="hidden"
            />
          </label>

          <textarea
            rows={10}
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder='{"resourceType": "Bundle", "type": "collection", "entry": [...]}'
            className="w-full rounded-2xl bg-surface-container-low border border-outline-variant/50 p-4 text-xs font-data text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary"
          />

          {importError && (
            <div className="rounded-2xl bg-error-container px-4 py-2.5 text-xs font-medium text-on-error-container">
              {importError}
            </div>
          )}

          {importSuccess && (
            <div className="rounded-2xl bg-secondary-container px-4 py-2.5 text-xs font-medium text-on-secondary-container">
              {importSuccess}
            </div>
          )}

          <button
            type="button"
            onClick={handleImport}
            disabled={!importText.trim()}
            className="w-full py-3 rounded-full bg-secondary hover:bg-primary text-on-secondary text-xs font-semibold shadow-[var(--shadow-cta)] transition-all cursor-pointer disabled:opacity-50"
          >
            Parse &amp; Import Observations
          </button>
        </div>
      </div>
        </>
      )}
    </div>
  );
}
