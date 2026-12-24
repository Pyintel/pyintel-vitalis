import * as pdfjsLib from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { LabReportRecord } from '../types/health';
import { parseLabReportText } from './labParser';
import { parseClinicalSummaryText, type ParsedClinicalSummary } from './clinicalSummaryParser';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

interface PositionedItem {
  str: string;
  x: number;
  y: number;
}

function groupIntoLines(items: PositionedItem[], yTolerance = 4): string[] {
  if (items.length === 0) return [];
  const sorted = [...items].sort((a, b) => {
    if (Math.abs(a.y - b.y) > yTolerance) return b.y - a.y; // PDF Y goes bottom -> top
    return a.x - b.x;
  });

  const rows: PositionedItem[][] = [];
  for (const item of sorted) {
    const lastRow = rows[rows.length - 1];
    if (lastRow && Math.abs(lastRow[0].y - item.y) <= yTolerance) {
      lastRow.push(item);
    } else {
      rows.push([item]);
    }
  }

  return rows
    .map((row) =>
      row
        .sort((a, b) => a.x - b.x)
        .map((i) => i.str)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter(Boolean);
}

/**
 * Reorders Epic MyChart 2-column card pages spatially so left-column and right-column
 * cards never interleave before parsing.
 */
function reconstructPageText(items: PositionedItem[], pageWidth: number): string {
  const midX = pageWidth * 0.48;
  const leftLabels = items.filter((i) => i.x < midX && /normal range:|value$/i.test(i.str)).length;
  const rightLabels = items.filter((i) => i.x >= midX && /normal range:|value$/i.test(i.str)).length;

  const isTwoColumn = leftLabels >= 2 && rightLabels >= 2;
  if (!isTwoColumn) {
    return groupIntoLines(items).join('\n');
  }

  // Separate top header / bottom metadata bands from the 2-column card zone
  const cardMarkers = items.filter((i) => /normal range:|value$/i.test(i.str));
  const topCardY = Math.max(...cardMarkers.map((i) => i.y)) + 28;
  const bottomCardY = Math.min(...cardMarkers.map((i) => i.y)) - 58;

  const headerItems = items.filter((i) => i.y > topCardY);
  const footerItems = items.filter((i) => i.y < bottomCardY);
  const bodyItems = items.filter((i) => i.y <= topCardY && i.y >= bottomCardY);

  const leftItems = bodyItems.filter((i) => i.x < midX);
  const rightItems = bodyItems.filter((i) => i.x >= midX);

  return [
    ...groupIntoLines(headerItems),
    ...groupIntoLines(leftItems),
    ...groupIntoLines(rightItems),
    ...groupIntoLines(footerItems),
  ].join('\n');
}

/**
 * Extracts text spatially from a PDF or plain-text file entirely client-side
 * (raw file never leaves the user's device).
 */
export async function extractTextFromFile(file: File): Promise<string> {
  if (file.name.toLowerCase().endsWith('.txt') || file.type === 'text/plain') {
    return file.text();
  }

  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });

  const pageTexts: string[] = [];
  try {
    const pdf = await loadingTask.promise;
    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
      const page = await pdf.getPage(pageNum);
      try {
        const viewport = page.getViewport({ scale: 1 });
        const content = await page.getTextContent();

        const items: PositionedItem[] = [];
        for (const raw of content.items) {
          if (!('str' in raw) || typeof raw.str !== 'string') continue;
          const trimmed = raw.str.trim();
          if (!trimmed) continue;
          const tx = raw.transform;
          items.push({
            str: trimmed,
            x: Array.isArray(tx) ? Number(tx[4]) || 0 : 0,
            y: Array.isArray(tx) ? Number(tx[5]) || 0 : 0,
          });
        }

        pageTexts.push(reconstructPageText(items, viewport.width));
      } finally {
        page.cleanup();
      }
    }
  } finally {
    await loadingTask.destroy();
  }

  return pageTexts.join('\n');
}

/**
 * Extracts text spatially from a PDF or plain-text lab report entirely client-side
 * (raw file never leaves the user's device) and parses it into a LabReportRecord.
 */
export async function extractLabReportFromFile(file: File): Promise<LabReportRecord> {
  const text = await extractTextFromFile(file);
  return parseLabReportText(text, file.name);
}

/**
 * Parses either a FollowMyHealth / Veradigm Clinical Summary (demographics, vitals, BP, labs)
 * or falls back cleanly to standard lab report parsing.
 */
export async function extractDocumentFromFile(file: File): Promise<{
  labReport: LabReportRecord | null;
  clinicalSummary: ParsedClinicalSummary | null;
}> {
  const text = await extractTextFromFile(file);
  const summary = parseClinicalSummaryText(text, file.name);
  if (summary.isClinicalSummary) {
    return {
      labReport: summary.labReport,
      clinicalSummary: summary,
    };
  }
  return {
    labReport: parseLabReportText(text, file.name),
    clinicalSummary: null,
  };
}
