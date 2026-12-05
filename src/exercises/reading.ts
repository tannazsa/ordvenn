// Reading-text logic: unlock status, glossed-word segmentation and question
// results. Pure.

import type { Gloss, LevelId, Reading } from '../data-types';
import type { AppData } from '../data/load';
import { isWordDone } from '../core/progress';
import type { ReplayState } from '../core/replay';
import { normalizeAnswer, tokenize, wordsOf } from './text';
import { latestSummary, type QuestionResult, type SummaryPayload } from './work';

/** The learner is asked to aim for this many sentences in a summary. */
export const SUMMARY_SENTENCES_HINT = 'three to five sentences';

export interface ReadingInfo {
  reading: Reading;
  /** Words with order up to afterOrder that are not done yet. */
  remaining: number;
  unlocked: boolean;
  /** Latest saved summary, if any. */
  summary: SummaryPayload | null;
  summaryTs: number | null;
}

/** Number of words of the level with order <= afterOrder that are not done. */
export function remainingUpTo(state: ReplayState, data: AppData, level: LevelId, afterOrder: number): number {
  return data.levels[level].words.filter((w) => w.order <= afterOrder && !isWordDone(state, data, w.id)).length;
}

export function readingInfo(state: ReplayState, data: AppData, level: LevelId, reading: Reading): ReadingInfo {
  const remaining = remainingUpTo(state, data, level, reading.afterOrder);
  const latest = latestSummary(state, reading.id);
  return {
    reading,
    remaining,
    unlocked: remaining === 0 && data.levels[level].words.length > 0,
    summary: latest?.summary ?? null,
    summaryTs: latest?.event.ts ?? null,
  };
}

/** All reading texts of a level with their status, in afterOrder order. */
export function readingInfos(state: ReplayState, data: AppData, level: LevelId): ReadingInfo[] {
  return data.readings[level].map((r) => readingInfo(state, data, level, r));
}

export function findReading(data: AppData, level: LevelId, readingId: string): Reading | undefined {
  return data.readings[level].find((r) => r.id === readingId);
}

// ---------------------------------------------------------------------------
// Glosses
// ---------------------------------------------------------------------------

export type ReadingSegment = { text: string; gloss?: undefined } | { text: string; gloss: Gloss };

/**
 * Splits a text into plain segments and glossed segments. A gloss matches
 * whole words, ignoring case; a multi-word gloss matches the same words
 * separated only by spaces. Longer glosses win over shorter ones.
 */
export function segmentGlosses(text: string, glosses: Gloss[]): ReadingSegment[] {
  const tokens = tokenize(text);
  const patterns = (glosses ?? [])
    .filter((g) => g && typeof g.word === 'string')
    .map((g) => ({ gloss: g, words: wordsOf(g.word) }))
    .filter((p) => p.words.length > 0)
    .sort((a, b) => b.words.length - a.words.length);

  const out: ReadingSegment[] = [];
  let plain = '';
  let i = 0;
  while (i < tokens.length) {
    const t = tokens[i];
    let matched: { gloss: Gloss; end: number } | null = null;
    if (t.isWord) {
      for (const p of patterns) {
        const end = matchAt(tokens, i, p.words);
        if (end !== null) {
          matched = { gloss: p.gloss, end };
          break;
        }
      }
    }
    if (!matched) {
      plain += t.text;
      i++;
      continue;
    }
    if (plain) out.push({ text: plain });
    plain = '';
    out.push({ text: tokens.slice(i, matched.end).map((x) => x.text).join(''), gloss: matched.gloss });
    i = matched.end;
  }
  if (plain) out.push({ text: plain });
  return out;
}

/** If `words` match starting at token i (word tokens separated only by whitespace), returns the end index. */
function matchAt(tokens: ReturnType<typeof tokenize>, i: number, words: string[]): number | null {
  let k = i;
  for (let w = 0; w < words.length; w++) {
    if (w > 0) {
      if (!tokens[k] || tokens[k].isWord || tokens[k].text.trim() !== '') return null;
      k++;
    }
    if (!tokens[k] || !tokens[k].isWord || normalizeAnswer(tokens[k].text) !== words[w]) return null;
    k++;
  }
  return k;
}

// ---------------------------------------------------------------------------
// Questions
// ---------------------------------------------------------------------------

/** Results of the questions, from the chosen option per question (null = not answered). */
export function questionResults(reading: Reading, chosen: (number | null)[]): QuestionResult[] {
  return (reading.questions ?? []).map((q, i) => {
    const c = chosen[i] ?? null;
    return { chosen: c, correct: c === null ? null : c === q.answer };
  });
}
