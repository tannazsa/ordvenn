// "My writing": saved summaries and sentence sets, newest first. Pure.

import { LEVELS, type LevelId } from '../data-types';
import type { AppData } from '../data/load';
import type { ReplayState } from '../core/replay';
import { asSentences, latestSummary, workOf } from './work';

export interface SummaryEntry {
  kind: 'summary';
  id: string;
  ts: number;
  readingId: string;
  title: string;
  level: LevelId | null;
  text: string;
  /** How many times this summary was saved (1 = never revised). */
  versions: number;
}

export interface SentencesEntry {
  kind: 'sentences';
  id: string;
  ts: number;
  wordId: string;
  /** Lemma of the word, or its id if the word is no longer in the data. */
  lemma: string;
  items: { situationId: string; situation: string | null; sentence: string }[];
}

export type WritingEntry = SummaryEntry | SentencesEntry;

/**
 * Saved written work, newest first. A summary appears once per reading text,
 * in its latest version (the latest save wins); every sentence set appears.
 */
export function writingEntries(state: ReplayState, data: AppData): WritingEntry[] {
  const out: WritingEntry[] = [];

  const readingIds = [...new Set(workOf(state, 'summary').map((w) => w.itemId))];
  for (const readingId of readingIds) {
    const latest = latestSummary(state, readingId);
    if (!latest) continue;
    let title = readingId;
    let level: LevelId | null = null;
    for (const l of LEVELS) {
      const r = data.readings[l].find((x) => x.id === readingId);
      if (r) {
        title = r.title;
        level = l;
        break;
      }
    }
    out.push({
      kind: 'summary',
      id: latest.event.id,
      ts: latest.event.ts,
      readingId,
      title,
      level,
      text: latest.summary.text,
      versions: workOf(state, 'summary', readingId).length,
    });
  }

  const situations = new Map(data.situations.map((s) => [s.id, s.no]));
  for (const w of workOf(state, 'sentences')) {
    const p = asSentences(w.payload);
    if (!p) continue;
    const wordId = w.itemId;
    out.push({
      kind: 'sentences',
      id: w.id,
      ts: w.ts,
      wordId,
      lemma: data.wordsById.get(wordId)?.lemma ?? wordId,
      items: p.sentences.map((sentence, i) => {
        const situationId = p.situationIds[i] ?? '';
        return { situationId, situation: situations.get(situationId) ?? null, sentence };
      }),
    });
  }

  return out.sort((a, b) => b.ts - a.ts || (a.id < b.id ? 1 : -1));
}

/** Plain text of an entry, for copying out. */
export function entryText(e: WritingEntry): string {
  if (e.kind === 'summary') return `${e.title}\n\n${e.text}`;
  return [e.lemma, '', ...e.items.map((it) => (it.situation ? `${it.situation}\n${it.sentence}` : it.sentence))].join('\n');
}
