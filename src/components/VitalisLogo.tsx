import React from 'react';

export function VitalisEmblem({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <svg
      className={className}
      fill="none"
      stroke="currentColor"
      viewBox="0 0 32 32"
      aria-hidden="true"
    >
      {/* Precision calibration ring */}
      <circle
        className="opacity-30"
        cx="16"
        cy="16"
        r="13"
        strokeDasharray="3 3"
        strokeWidth="1.8"
      />
      {/* Organic botanical-biometric leaf frame */}
      <path
        d="M16 4.5C21.5 7.5 25 11.8 25 16.8C25 22.1 20.9 26.5 16 27.5C11.1 26.5 7 22.1 7 16.8C7 11.8 10.5 7.5 16 4.5Z"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
      />
      {/* Vital telemetry pulse wave */}
      <path
        d="M9.5 16.5H12.8L14.6 12.2L17.4 20.4L19.4 16.5H22.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2.1"
      />
      <circle cx="16" cy="7.5" fill="currentColor" r="1.4" />
    </svg>
  );
}

export function VitalisWordmark() {
  return (
    <div className="flex items-center gap-3 shrink-0">
      <div className="w-10 h-10 rounded-2xl bg-surface-container-lowest text-primary flex items-center justify-center shadow-[0_2px_8px_rgba(0,110,28,0.08)] dark:shadow-[0_2px_8px_rgba(0,0,0,0.4)] dark:border dark:border-outline-variant/25">
        <VitalisEmblem className="w-6 h-6" />
      </div>
      <div className="flex flex-col leading-none">
        <span className="text-[11px] font-semibold tracking-wider uppercase text-on-surface-variant">
          PyIntel
        </span>
        <span className="text-[17px] font-bold tracking-tight text-on-surface mt-0.5">
          Vitalis
        </span>
      </div>
    </div>
  );
}
