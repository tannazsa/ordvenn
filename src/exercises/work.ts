// Payloads of the exercises' "work" events, and queries over saved work. Pure.
//
// Payloads may come from an imported log written by another (older or newer)
// version of the app, so they are read defensively: a malformed payload is
// treated as absent rather than crashing a screen.

import type { WorkEvent, WorkKind } from '../data-types';
import type { ReplayState } from '../core/replay';

export interface GapfillPayload {
  paragraphId: string;
  /** Blanked word ids, in text order. */
  wordIds: string[];
  /** What the learner typed, one per gap. */
  answers: string[];
  /** Whether each gap was right. */
  correct: boolean[];
  /** Number of right gaps. */
  score: number;
  /** Number of gaps. */
  total: number;
}

export interface QuestionResult {
  /** Index of the chosen option, or null if the question was not answered. */
  chosen: number | null;
  correct: boolean | null;
}

export interface SummaryPayload {
  readingId: string;
  text: string;
  questions: QuestionResult[];
}

export interface SentencesPayload {
  wordId: string;
  situationIds: string[];
  sentences: string[];
  /** The word's lapse count (both cards) when the task was saved. Absent in old events. */
  lapses?: number;
}

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object';
const isStrArr = (x: unknown): x is string[] => Array.isArray(x) && x.every((s) => typeof s === 'string');

export function asGapfill(p: unknown): GapfillPayload | null {
  if (!isObj(p) || !isStrArr(p.wordIds) || typeof p.score !== 'number') return null;
  return p as unknown as GapfillPayload;
}

export function asSummary(p: unknown): SummaryPayload | null {
  if (!isObj(p) || typeof p.text !== 'string') return null;
  const questions = Array.isArray(p.questions) ? (p.questions as QuestionResult[]).filter(isObj) : [];
  return { readingId: typeof p.readingId === 'string' ? p.readingId : '', text: p.text, questions };
}

export function asSentences(p: unknown): SentencesPayload | null {
  if (!isObj(p) || !isStrArr(p.sentences)) return null;
  return {
    wordId: typeof p.wordId === 'string' ? p.wordId : '',
    situationIds: isStrArr(p.situationIds) ? p.situationIds : [],
    sentences: p.sentences,
    lapses: typeof p.lapses === 'number' && Number.isFinite(p.lapses) ? p.lapses : undefined,
  };
}

/** Work events of one kind (optionally for one item), in replay order (oldest first). */
export function workOf(state: ReplayState, kind: WorkKind, itemId?: string): WorkEvent[] {
  return state.work.filter((w) => w.kind === kind && (itemId === undefined || w.itemId === itemId));
}

/** The latest saved summary for a reading (the latest event wins), or null. */
export function latestSummary(state: ReplayState, readingId: string): { event: WorkEvent; summary: SummaryPayload } | null {
  const events = workOf(state, 'summary', readingId);
  for (let i = events.length - 1; i >= 0; i--) {
    const summary = asSummary(events[i].payload);
    if (summary) return { event: events[i], summary };
  }
  return null;
}
