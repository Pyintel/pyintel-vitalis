import React, { useEffect, useRef, useState } from 'react';
import { Info } from 'lucide-react';

interface InfoTipProps {
  label: string;
  children: React.ReactNode;
  align?: 'left' | 'right';
}

/**
 * Quiet inline info button (`i`) that reveals supporting context on click
 * so primary views stay calm and scannable.
 */
export function InfoTip({ label, children, align = 'left' }: InfoTipProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (!open) return;
    function onDocClick(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <span ref={rootRef} className="relative inline-flex items-center align-middle">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={label}
        aria-expanded={open}
        title={label}
        className={`inline-flex items-center justify-center w-5 h-5 rounded-full transition-colors cursor-pointer ${
          open
            ? 'text-primary bg-secondary-container/70'
            : 'text-on-surface-variant/75 hover:text-on-surface hover:bg-surface-container-low'
        }`}
      >
        <Info className="w-3.5 h-3.5" />
      </button>
      {open && (
        <div
          role="dialog"
          aria-label={label}
          className={`absolute top-full mt-2 z-40 w-72 max-w-[calc(100vw-2rem)] rounded-xl bg-surface-container-lowest border border-outline-variant/80 shadow-lg p-3.5 text-xs font-normal leading-relaxed text-on-surface-variant ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {children}
        </div>
      )}
    </span>
  );
}
