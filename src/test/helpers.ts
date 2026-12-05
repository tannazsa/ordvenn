// Test helpers: synthetic data and event builders with fixed ids and times.
import type { AppEvent, Direction, LogEvent, LevelFile, LevelId, ReviewRating, Word } from '../data-types';
import { buildAppData, type AppData } from '../data/load';
import { cardKey, replay, type ReplayState } from '../core/replay';
import { makeKnown, makeReview, makeSetting, makeUnknown } from '../core/events';

/** 9:00 local time on 5 January 2026. */
export const T0 = new Date(2026, 0, 5, 9, 0, 0).getTime();
export const MIN = 60_000;
export const DAY = 24 * 60 * MIN;

export function makeWords(level: LevelId, n: number): Word[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `${level}-${String(i + 1).padStart(4, '0')}`,
    order: i + 1,
    lemma: `${level}ord${i + 1}`,
    pos: 'noun',
    sense: null,
    gender: 'en',
    forms: {},
    en: `word ${i + 1}`,
    example: null,
    isExpression: false,
  }));
}

export function makeData(sizes: Partial<Record<LevelId, number>> = { a1: 10, a2: 45 }): AppData {
  const real: Record<string, unknown> = {};
  for (const [level, n] of Object.entries(sizes) as [LevelId, number][]) {
    const file: LevelFile = { level, version: 1, words: makeWords(level, n) };
    real[`levels/${level}.json`] = file;
  }
  return buildAppData(real, {});
}

let seq = 0;
const nextId = () => `ev-${String(++seq).padStart(6, '0')}`;

export const ev = {
  review: (wordId: string, direction: Direction, rating: ReviewRating, ts: number, source: 'card' | 'gap' = 'card', deviceId = 'dev-a') =>
    makeReview(wordId, direction, rating, source, { id: nextId(), ts, deviceId }),
  known: (wordId: string, ts: number) => makeKnown(wordId, { id: nextId(), ts, deviceId: 'dev-a' }),
  unknown: (wordId: string, ts: number) => makeUnknown(wordId, { id: nextId(), ts, deviceId: 'dev-a' }),
  setting: (key: string, value: unknown, ts: number) => makeSetting(key, value, { id: nextId(), ts, deviceId: 'dev-a' }),
};

/**
 * Appends a review of the card at its due time (or at `minTs` if later)
 * and returns the new time. Creates the card if it does not exist.
 */
export function reviewAtDue(
  log: AppEvent[],
  wordId: string,
  direction: Direction,
  rating: ReviewRating,
  minTs: number,
): number {
  const cs = replay(log).cards.get(cardKey(wordId, direction));
  const ts = Math.max(minTs, cs ? cs.card.due.getTime() : minTs);
  log.push(ev.review(wordId, direction, rating, ts));
  return ts;
}

/** Deterministic shuffle (mulberry32). */
export function shuffled<T>(arr: T[], seed: number): T[] {
  let a = seed >>> 0;
  const rnd = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** A comparable snapshot of replayed state. */
export function snapshot(events: LogEvent[]) {
  return snapshotState(replay(events));
}

export function snapshotState(s: ReplayState) {
  return {
    cards: [...s.cards.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, c]) => [k, JSON.stringify(c)]),
    known: [...s.knownMarks.entries()].sort(),
    settings: [...s.settings.entries()].sort(),
    work: s.work.map((w) => w.id),
    reviews: s.reviews.map((r) => r.event.id),
  };
}
