import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardCopy,
  Download,
  Sparkles,
  Upload,
} from 'lucide-react';
import { triggerJsonDownload } from '../utils/planImport';

interface PlanAiImporterProps {
  title: string;
  subtitle: string;
  promptText: string;
  placeholder: string;
  exportFilename?: string;
  exportPayload?: unknown;
  defaultOpen?: boolean;
  onPreview: (rawText: string) => { ok: true; summary: string; onConfirm: () => void } | { ok: false; error: string };
}

export function PlanAiImporter({
  title,
  subtitle,
  promptText,
  placeholder,
  exportFilename,
  exportPayload,
  defaultOpen = true,
  onPreview,
}: PlanAiImporterProps) {
  const [open, setOpen] = useState(defaultOpen);
  const [copied, setCopied] = useState(false);
  const [showPrompt, setShowPrompt] = useState(false);
  const [rawText, setRawText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState<{ summary: string; onConfirm: () => void } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(promptText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setShowPrompt(true);
    }
  }

  function handleValidate(text = rawText) {
    setError(null);
    setNotice(null);
    const res = onPreview(text);
    if (!res.ok) {
      setPending(null);
      setError(res.error);
      return;
    }
    setPending({ summary: res.summary, onConfirm: res.onConfirm });
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      setRawText(content);
      handleValidate(content);
    } catch {
      setError('Could not read the selected JSON file.');
    } finally {
      e.target.value = '';
    }
  }

  function handleConfirm() {
    if (!pending) return;
    pending.onConfirm();
    setNotice(`Saved: ${pending.summary}`);
    setPending(null);
    setRawText('');
    setError(null);
  }

  return (
    <div className="rounded-[24px] bg-surface-container-low/70 border border-outline-variant/25 p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-xl bg-primary-container/60 text-on-primary-container flex items-center justify-center shrink-0 mt-0.5">
            <Sparkles className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-on-surface">{title}</h3>
            <p className="text-xs text-on-surface-variant mt-0.5">{subtitle}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {exportFilename && exportPayload !== undefined && (
            <button
              type="button"
              onClick={() => triggerJsonDownload(exportFilename, exportPayload)}
              className="inline-flex items-center gap-1.5 rounded-full bg-surface-container-lowest border border-outline-variant/40 px-3 py-1.5 text-xs font-semibold text-on-surface hover:bg-surface-container transition cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export JSON
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="inline-flex items-center gap-1 rounded-full bg-surface-container px-3 py-1.5 text-xs font-semibold text-on-surface hover:bg-surface-container-high transition cursor-pointer"
          >
            {open ? 'Hide' : 'Open AI Importer'}
            {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {open && (
        <div className="space-y-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-full bg-primary text-on-primary px-4 py-2 text-xs font-semibold hover:opacity-95 transition cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <ClipboardCopy className="w-3.5 h-3.5" />}
              {copied ? 'Prompt copied!' : 'Copy AI Prompt'}
            </button>
            <button
              type="button"
              onClick={() => setShowPrompt((v) => !v)}
              className="inline-flex items-center gap-1 rounded-full bg-surface-container-lowest border border-outline-variant/40 px-3.5 py-2 text-xs font-semibold text-on-surface hover:bg-surface-container transition cursor-pointer"
            >
              {showPrompt ? 'Hide Prompt' : 'View Prompt'}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json,text/plain"
              className="hidden"
              onChange={handleFileChange}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-full bg-secondary-container text-on-secondary-container px-3.5 py-2 text-xs font-semibold hover:opacity-95 transition cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload .json File
            </button>
          </div>

          <p className="text-[11px] text-on-surface-variant leading-relaxed">
            1. Copy the prompt into any AI chatbot (ChatGPT, Claude, Gemini, etc.). 2. Chat with it to decide your exact plan. 3. Paste the returned JSON below or upload the <code>.json</code> file.
          </p>

          {showPrompt && (
            <pre className="max-h-56 overflow-auto rounded-2xl bg-surface-container-lowest border border-outline-variant/30 p-3 text-[11px] text-on-surface-variant whitespace-pre-wrap font-mono">
              {promptText}
            </pre>
          )}

          <textarea
            value={rawText}
            onChange={(e) => {
              setRawText(e.target.value);
              setError(null);
              setPending(null);
              setNotice(null);
            }}
            rows={4}
            placeholder={placeholder}
            className="w-full rounded-2xl bg-surface-container-lowest border border-outline-variant/40 px-4 py-3 text-xs font-mono text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
          />

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleValidate()}
              disabled={!rawText.trim()}
              className="inline-flex items-center gap-1.5 rounded-full bg-surface-container-high px-4 py-2 text-xs font-semibold text-on-surface hover:bg-surface-container-highest disabled:opacity-45 transition cursor-pointer disabled:cursor-not-allowed"
            >
              Preview JSON
            </button>
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-2xl bg-error-container/50 border border-error/25 px-3.5 py-2.5 text-xs text-error">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {pending && (
            <div className="rounded-2xl bg-primary-container/35 border border-primary/25 p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-on-surface">
                <span className="font-bold">Ready to save:</span> {pending.summary}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPending(null)}
                  className="rounded-full bg-surface-container-lowest border border-outline-variant/40 px-3 py-1.5 text-xs font-semibold text-on-surface cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirm}
                  className="inline-flex items-center gap-1.5 rounded-full bg-primary text-on-primary px-4 py-1.5 text-xs font-semibold hover:opacity-95 transition cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  Save to Vitalis
                </button>
              </div>
            </div>
          )}

          {notice && (
            <div className="flex items-center gap-2 rounded-2xl bg-primary-container/30 border border-primary/20 px-3.5 py-2 text-xs font-semibold text-on-surface">
              <Check className="w-4 h-4 text-primary shrink-0" />
              <span>{notice}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
