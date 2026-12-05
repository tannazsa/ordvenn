// Situation-sentence logic: which words qualify, the daily limit, situation
// choice and the "does the sentence use the word" check. Pure.
//
// Rule: a word qualifies when its lapses (summed over both cards) reach
// LAPSES_PER_TASK and no "sentences" work was saved for it since. After a
// task is saved, it qualifies again only after LAPSES_PER_TASK further
// lapses. In general: lapses now >= (lapses when the last task was saved) + 3.
// "Lapses when saved" is the larger of the count stored in the payload at
// save time and the count replayed up to the event, so a device whose clock
// was behind (event sorted before lapses it already knew) cannot re-offer early.
// A lapse is an "Again" on a card that was in FSRS state Review (as in replay).

import { State } from 'ts-fsrs';
import type { Situation, Word } from '../data-types';
import type { AppData } from '../data/load';
import { isKnown } from '../core/progress';
import type { ReplayState } from '../core/replay';
import { startOfDay } from '../core/scheduler';
import { sample, type Rng } from './random';
import { containsPhrase, wordsOf } from './text';
import { asSentences, workOf, type SentencesPayload } from './work';

export const LAPSES_PER_TASK = 3;
export const TASKS_PER_DAY = 2;

export interface HardWord {
  wordId: string;
  /** Current lapse count over both cards. */
  lapses: number;
  /** Lapse count when the last task for this word was saved (0 if never). */
  lapsesAtLastTask: number;
}

/**
 * For every word that has lapsed, its current lapse count and the lapse count
 * at the moment its latest "sentences" work was saved (replay order).
 */
export function lapseHistory(state: ReplayState): Map<string, HardWord> {
  const lapseEventIds = new Set<string>();
  for (const r of state.reviews) if (r.prevState === State.Review && r.event.rating === 1) lapseEventIds.add(r.event.id);
  const out = new Map<string, HardWord>();
  const get = (wordId: string) => {
    let h = out.get(wordId);
    if (!h) out.set(wordId, (h = { wordId, lapses: 0, lapsesAtLastTask: 0 }));
    return h;
  };
  for (const e of state.events) {
    if (e.type === 'review' && lapseEventIds.has(e.id)) get((e as { wordId: string }).wordId).lapses++;
    else if (e.type === 'work' && (e as { kind?: unknown }).kind === 'sentences') {
      const h = get((e as { itemId: string }).itemId);
      const stored = asSentences((e as { payload?: unknown }).payload)?.lapses ?? 0;
      h.lapsesAtLastTask = Math.max(h.lapses, stored);
    }
  }
  return out;
}

/**
 * Words that qualify for a situation task now, most lapses first. Words not in
 * the data and words marked known are left out.
 */
export function qualifyingWords(state: ReplayState, data: AppData): HardWord[] {
  const out: HardWord[] = [];
  for (const h of lapseHistory(state).values()) {
    if (!data.wordsById.has(h.wordId) || isKnown(state, data, h.wordId)) continue;
    if (h.lapses >= h.lapsesAtLastTask + LAPSES_PER_TASK) out.push(h);
  }
  return out.sort((a, b) => b.lapses - a.lapses || (a.wordId < b.wordId ? -1 : a.wordId > b.wordId ? 1 : 0));
}

/** Situation tasks saved today (since local midnight). */
export function tasksDoneToday(state: ReplayState, now: number): number {
  const start = startOfDay(now);
  return workOf(state, 'sentences').filter((w) => w.ts >= start).length;
}

export interface SentenceTasks {
  /** Words offered now (at most the tasks left today). */
  offered: HardWord[];
  /** Qualifying words beyond today's limit. */
  waiting: number;
  doneToday: number;
  leftToday: number;
}

export function sentenceTasks(state: ReplayState, data: AppData, now: number): SentenceTasks {
  const all = qualifyingWords(state, data);
  const doneToday = tasksDoneToday(state, now);
  const leftToday = Math.max(0, TASKS_PER_DAY - doneToday);
  const offered = all.slice(0, leftToday);
  return { offered, waiting: all.length - offered.length, doneToday, leftToday };
}

/** Situations for one task, picked at random from the pool (all of them if the pool is smaller). */
export function pickSituations(pool: Situation[], count: number, rng: Rng): Situation[] {
  return sample(pool, count, rng);
}

/**
 * Forms that count as "using the word": the lemma, every listed form, and for
 * forms with an auxiliary ("har skrevet") also the last word alone. Values
 * written with "/" or "," alternatives are split.
 */
export function acceptedForms(word: Word): string[] {
  const raw = [word.lemma, ...Object.values(word.forms ?? {})].filter((f): f is string => typeof f === 'string');
  const out = new Set<string>();
  for (const f of raw) {
    for (const alt of f.split(/[/,]/)) {
      const words = wordsOf(alt);
      if (!words.length) continue;
      out.add(words.join(' '));
      if (word.pos === 'verb' && words.length > 1) out.add(words[words.length - 1]);
    }
  }
  return [...out];
}

/** True when the sentence contains the lemma or one of the word's forms as whole words (case ignored). */
export function sentenceUsesWord(sentence: string, word: Word): boolean {
  const words = wordsOf(sentence);
  return acceptedForms(word).some((f) => containsPhrase(words, f));
}

/** Payload of the "sentences" work event; lapses is the word's lapse count when saved. */
export function sentencesPayload(wordId: string, situations: Situation[], sentences: string[], lapses: number): SentencesPayload {
  return { wordId, situationIds: situations.map((s) => s.id), sentences: sentences.map((s) => s.trim()), lapses };
}
