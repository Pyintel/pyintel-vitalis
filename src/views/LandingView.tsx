import React, { useState } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  Calculator,
  Dumbbell,
  FileCode2,
  LineChart,
  ShieldCheck,
} from 'lucide-react';
import { HealthToolsPanel } from '../components/HealthToolsPanel';
import { IllustrativeBodyMap } from '../components/IllustrativeBodyMap';
import { ThemeSwitcher } from '../components/ThemeSwitcher';
import { VitalisEmblem } from '../components/VitalisLogo';
import type { BodyViewSelection } from '../types/health';

interface LandingViewProps {
  onOpenSignIn: () => void;
}

const CAPABILITIES = [
  {
    number: '01.',
    title: 'Interactive Full-Body Telemetry',
    description:
      'Inspect regional insights across head, chest, core, arms, and legs on a calm botanical-clinical canvas. Track BMI, healthy weight bounds, resting heart rate, and waist ratios.',
    icon: Activity,
  },
  {
    number: '02.',
    title: 'Strength & Muscle-Zone Logging',
    description:
      'Log sets, loads, reps, and RPE mapped directly to anatomical zones. Monitor weekly training volume and estimated 1-rep maxes without clutter.',
    icon: Dumbbell,
  },
  {
    number: '03.',
    title: 'HL7 FHIR R4 Interoperability',
    description:
      'Export and import clinical-grade FHIR R4 Observation Bundles using standard LOINC codes (29463-7 Weight, 39156-5 BMI, 8867-4 Heart Rate, 8280-0 Waist).',
    icon: FileCode2,
  },
  {
    number: '04.',
    title: 'Progression Charts & Dual Units',
    description:
      'Chart BMI, body weight, and training volume with dashed CDC/WHO healthy thresholds (18.5–24.9) and instant Imperial / Metric conversion.',
    icon: LineChart,
  },
] as const;

export function LandingView({ onOpenSignIn }: LandingViewProps) {
  const [previewRegion, setPreviewRegion] = useState<BodyViewSelection>('chest');

  return (
    <div id="overview" className="min-h-screen bg-surface text-on-surface flex flex-col overflow-x-clip scroll-mt-24">
      {/* 3-Zone Top Bar (Matched to PyIntel Meridian) */}
      <header className="sticky top-0 z-40 h-20 bg-surface/88 backdrop-blur-xl border-b border-outline-variant/20">
        <div className="max-w-[1280px] mx-auto h-full px-4 sm:px-6 lg:px-10 flex items-center justify-between gap-2 sm:gap-6">
          <a
            href="#overview"
            className="inline-flex items-center gap-2 sm:gap-2.5 text-on-surface whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary rounded-xl"
          >
            <VitalisEmblem className="w-6 h-6 text-primary shrink-0" />
            <span className="text-[15px] sm:text-[17px] font-bold tracking-tight whitespace-nowrap">
              <span className="hidden sm:inline">PyIntel </span>Vitalis
            </span>
          </a>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-8 text-sm font-semibold text-on-surface-variant"
          >
            <a href="#overview" className="hover:text-primary transition-colors whitespace-nowrap">
              Overview
            </a>
            <a
              href="#capabilities"
              className="hover:text-primary transition-colors whitespace-nowrap"
            >
              Platform
            </a>
            <a href="#tools" className="hover:text-primary transition-colors whitespace-nowrap">
              Common Tools
            </a>
            <a href="#security" className="hover:text-primary transition-colors whitespace-nowrap">
              Security
            </a>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            <ThemeSwitcher />
            <button
              type="button"
              onClick={onOpenSignIn}
              className="inline-flex items-center gap-1.5 sm:gap-2 px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-full bg-secondary text-on-secondary hover:bg-primary text-xs sm:text-sm font-semibold transition-all shadow-[var(--shadow-cta)] hover:scale-[1.01] active:scale-[0.99] whitespace-nowrap cursor-pointer"
            >
              <span>Sign In</span>
              <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Split Band */}
        <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-10 pt-14 pb-20 lg:pt-20 lg:pb-28">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            {/* Left Copy Column */}
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs font-semibold text-secondary mb-4">
                Personal Body Intelligence &amp; Training
              </p>

              <h1
                className="font-bold text-on-surface tracking-[-0.025em] leading-[1.08]"
                style={{ fontSize: 'clamp(2.25rem, 4.1vw, 3.5rem)' }}
              >
                One calm view of your body telemetry, training, and clinical vitals.
              </h1>

              <p className="mt-6 text-base text-on-surface-variant leading-relaxed max-w-xl">
                Track BMI, healthy weight bounds, resting heart rate, gym set volume, and HL7 FHIR
                R4 observations in one organic workspace—starting clean with zero fake sample data.
              </p>

              <div className="mt-9 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={onOpenSignIn}
                  className="inline-flex items-center gap-2.5 px-7 py-3.5 rounded-full bg-secondary text-on-secondary hover:bg-primary text-sm font-semibold transition-all shadow-[var(--shadow-cta)] hover:scale-[1.01] active:scale-[0.99] cursor-pointer whitespace-nowrap"
                >
                  <span>Sign in with PyIntel</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <a
                  href="#tools"
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:text-secondary transition-colors whitespace-nowrap px-2"
                >
                  <span>Calculators</span>
                  <ArrowDownRight className="w-4 h-4" />
                </a>
              </div>

              <div className="mt-10 pt-6 border-t border-outline-variant/25 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs font-medium text-on-surface-variant">
                <span>Body Telemetry</span>
                <span aria-hidden="true">·</span>
                <span>Workout Volume</span>
                <span aria-hidden="true">·</span>
                <span>FHIR R4 LOINC Export</span>
              </div>
            </div>

            {/* Right Interactive Anatomical Preview */}
            <div className="lg:col-span-6">
              <IllustrativeBodyMap
                latest={null}
                workouts={[]}
                unitSystem="imperial"
                selectedRegion={previewRegion}
                onSelectRegion={setPreviewRegion}
                variant="card"
              />
            </div>
          </div>
        </section>

        {/* Platform Capabilities — Asymmetric 2-Column Editorial Section */}
        <section
          id="capabilities"
          className="scroll-mt-24 border-t border-outline-variant/20 bg-surface-container-low/55 py-20 lg:py-24"
        >
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-10">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-14 items-start">
              <div className="lg:col-span-4 lg:sticky lg:top-28">
                <p className="text-xs font-semibold text-secondary">Platform Overview</p>
                <h2 className="mt-2 text-3xl font-bold text-on-surface tracking-tight leading-tight">
                  Built for calm, accurate personal health telemetry.
                </h2>
                <p className="mt-4 text-sm text-on-surface-variant leading-relaxed">
                  Combine anthropometric tracking, strength training volume, and standardized HL7
                  FHIR R4 records without cluttered dark-grid noise or fabricated demo numbers.
                </p>

                <div
                  id="security"
                  className="scroll-mt-24 mt-8 pt-6 border-t border-outline-variant/25 space-y-2.5"
                >
                  <div className="inline-flex items-center gap-2 text-xs font-semibold text-primary">
                    <ShieldCheck className="w-4 h-4 text-secondary shrink-0" />
                    <span>Security &amp; Data Ownership</span>
                  </div>
                  <p className="text-xs text-on-surface-variant leading-relaxed">
                    Accounts authenticate through{' '}
                    <span className="font-data text-on-surface">auth.pyintel.cc</span> or run
                    privately in browser-isolated local storage with full FHIR R4 JSON portability.
                  </p>
                </div>
              </div>

              <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-10">
                {CAPABILITIES.map((item) => {
                  const Icon = item.icon;
                  return (
                    <article
                      key={item.number}
                      className="pt-6 border-t border-outline-variant/30 flex flex-col gap-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-data text-xs font-semibold text-secondary">
                          {item.number}
                        </span>
                        <Icon className="w-4 h-4 text-primary/80" />
                      </div>
                      <h3 className="text-lg font-bold text-on-surface tracking-tight">
                        {item.title}
                      </h3>
                      <p className="text-sm text-on-surface-variant leading-relaxed">
                        {item.description}
                      </p>
                    </article>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Public Interactive Common Tools Section */}
        <section id="tools" className="scroll-mt-24 py-20 lg:py-24">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-10">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
              <div className="max-w-2xl">
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-secondary">
                  <Calculator className="w-3.5 h-3.5" />
                  <span>Body &amp; Training Calculators · Available Without Sign-In</span>
                </div>
                <h2 className="mt-2 text-3xl font-bold text-on-surface tracking-tight">
                  Common Tools
                </h2>
                <p className="mt-2 text-sm text-on-surface-variant leading-relaxed">
                  Everyday biometric utilities in one place—BMI &amp; healthy weight range,
                  waist-to-height ratio, Ponderal index, 1-rep max training loads, and Mifflin-St
                  Jeor energy expenditure.
                </p>
              </div>
            </div>

            <HealthToolsPanel />
          </div>
        </section>

        {/* Quiet Launch Strip */}
        <section className="border-t border-outline-variant/20 bg-surface-container-low/65 py-16">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div>
              <h2 className="text-2xl font-bold text-on-surface tracking-tight">
                Access your Vitalis workspace.
              </h2>
              <p className="mt-1.5 text-sm text-on-surface-variant">
                Sign in with your PyIntel account to unlock your private workspace and sync across Web &amp; Android.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onOpenSignIn}
                className="inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-full bg-secondary text-on-secondary hover:bg-primary text-sm font-semibold transition-all shadow-[var(--shadow-cta)] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Sign in with PyIntel</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Single-Row Footer */}
      <footer className="border-t border-outline-variant/20 py-8">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-on-surface-variant">
          <div className="inline-flex items-center gap-2 font-semibold text-on-surface">
            <VitalisEmblem className="w-4 h-4 text-primary" />
            <span>PyIntel Vitalis</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <a href="#capabilities" className="hover:text-primary transition-colors">
              Platform
            </a>
            <a href="#tools" className="hover:text-primary transition-colors">
              Common Tools
            </a>
            <a href="#security" className="hover:text-primary transition-colors">
              Security
            </a>
            <span className="font-data text-on-surface-variant/80">vitalis.pyintel.cc</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
