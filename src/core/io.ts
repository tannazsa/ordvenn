// Export and import of the event log as a JSON file.

import type { LogEvent, ExportFile } from '../data-types';
import { isLogEvent } from './events';

export function buildExportFile(events: LogEvent[], now: number = Date.now()): ExportFile {
  return { app: 'norwegian-vocabulary-trainer', exportedAt: now, events };
}

export interface ParsedImport {
  events: LogEvent[];
  /** Entries that were not valid events and were skipped. */
  skipped: number;
}

/** Parses an exported file (or a bare array of events). Throws on non-JSON or a wrong shape. */
export function parseImportFile(text: string): ParsedImport {
  const json: unknown = JSON.parse(text);
  const list = Array.isArray(json)
    ? json
    : json && typeof json === 'object' && Array.isArray((json as ExportFile).events)
      ? (json as ExportFile).events
      : null;
  if (!list) throw new Error('This file does not look like an export from this site.');
  const events = list.filter(isLogEvent);
  return { events, skipped: list.length - events.length };
}

export function exportFileName(now: number = Date.now()): string {
  const d = new Date(now);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `norsk-progress-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`;
}
