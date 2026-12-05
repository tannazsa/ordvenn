// Derives all learner state from the event log. Pure and deterministic:
// the same set of events (in any insertion order, with duplicates) always
// gives the same state, because events are de-duplicated by id and replayed
// in (ts, id) order. That makes merging two logs a plain union by id.
//
// applyNewEvent() adds one event incrementally when it sorts after every
// event already applied; otherwise it falls back to a full replay. Both
// paths give the same state (tested).

import { createEmptyCard, fsrs, State, type Card, type Grade } from 'ts-fsrs';
import type { Direction, LogEvent, ReviewEvent, ReviewRating, WorkEvent } from '../data-types';
import { compareEvents, isKnownType, unionById } from './events';

/** Reverse card is unlocked when the recognition card is in Review with at least this stability (days). */
export const REVERSE_MIN_STABILITY = 7;

const scheduler = fsrs({ enable_fuzz: true, enable_short_term: true });

export interface CardState {
  wordId: string;
  direction: Direction;
  card: Card;
  /** Number of reviews rated Good or Easy (any source). */
  goodCount: number;
  /** "Again" on a card that was in FSRS state Review. */
  lapses: number;
  /**
   * When the card was created: the first review for a recognition card, or
   * the moment a reverse card was unlocked. An unlocked reverse card stays
   * in FSRS state New (not yet introduced) until its first review.
   */
  createdAt: number;
}

/** One entry per replayed review, with what the card looked like before it. */
export interface ReviewRecord {
  event: ReviewEvent;
  /** FSRS state of the card before this review (New for a first review). */
  prevState: State;
  /** True if this review created the card (a new word introduced). */
  wasNew: boolean;
}

export interface ReplayState {
  /** Cards keyed by cardKey(wordId, direction). */
  cards: Map<string, CardState>;
  /** Explicit known/unknown marks; last event wins. Absent = no explicit mark. */
  knownMarks: Map<string, boolean>;
  /** Latest value per setting key. */
  settings: Map<string, unknown>;
  /** All work events in replay order. */
  work: WorkEvent[];
  /** All reviews in replay order. */
  reviews: ReviewRecord[];
  /** The de-duplicated, ordered log (including events of unknown types). */
  events: LogEvent[];
}

export function cardKey(wordId: string, direction: Direction): string {
  return `${wordId}|${direction}`;
}

function newCardState(wordId: string, direction: Direction, ts: number): CardState {
  return { wordId, direction, card: createEmptyCard(new Date(ts)), goodCount: 0, lapses: 0, createdAt: ts };
}

/** Whether a recognition card is learned well enough to unlock the reverse card. */
export function qualifiesForReverse(card: Card): boolean {
  return card.state === State.Review && card.stability >= REVERSE_MIN_STABILITY;
}

function emptyState(): ReplayState {
  return { cards: new Map(), knownMarks: new Map(), settings: new Map(), work: [], reviews: [], events: [] };
}

/**
 * Applies one event to a state. Mutates the state's maps and arrays, but
 * never a CardState object (those are replaced), so a shallow copy of the
 * maps is enough to keep a previous state intact.
 */
function applyEvent(state: ReplayState, ev: LogEvent): void {
  if (!isKnownType(ev)) return; // events of unknown types are kept but ignored
  const e = ev;
  switch (e.type) {
    case 'review': {
      const key = cardKey(e.wordId, e.direction);
      const existing = state.cards.get(key);
      const wasNew = !existing;
      const cs: CardState = existing ? { ...existing } : newCardState(e.wordId, e.direction, e.ts);
      const prevState = cs.card.state;
      if (prevState === State.Review && e.rating === 1) cs.lapses += 1;
      if (e.rating >= 3) cs.goodCount += 1;
      cs.card = scheduler.next(cs.card, new Date(e.ts), e.rating as Grade).card;
      state.cards.set(key, cs);
      state.reviews.push({ event: e, prevState, wasNew });

      if (e.direction === 'no-en' && qualifiesForReverse(cs.card)) {
        const rKey = cardKey(e.wordId, 'en-no');
        if (!state.cards.has(rKey)) state.cards.set(rKey, newCardState(e.wordId, 'en-no', e.ts));
      }
      break;
    }
    case 'known':
      state.knownMarks.set(e.wordId, true);
      break;
    case 'unknown':
      state.knownMarks.set(e.wordId, false);
      break;
    case 'work':
      state.work.push(e);
      break;
    case 'setting':
      state.settings.set(e.key, e.value);
      break;
  }
}

/** Full replay of a log. */
export function replay(events: LogEvent[]): ReplayState {
  const state = emptyState();
  state.events = unionById(events).sort(compareEvents);
  for (const e of state.events) applyEvent(state, e);
  return state;
}

/**
 * Returns the state with one more event. Incremental when the event sorts
 * after the last applied event; a full replay otherwise. A duplicate id
 * returns the previous state unchanged. The previous state is not modified.
 */
export function applyNewEvent(prev: ReplayState, e: LogEvent): ReplayState {
  const last = prev.events[prev.events.length - 1];
  if (last && compareEvents(e, last) <= 0) {
    if (prev.events.some((x) => x.id === e.id)) return prev;
    return replay([...prev.events, e]);
  }
  const next: ReplayState = {
    cards: new Map(prev.cards),
    knownMarks: new Map(prev.knownMarks),
    settings: new Map(prev.settings),
    work: prev.work.slice(),
    reviews: prev.reviews.slice(),
    events: [...prev.events, e],
  };
  applyEvent(next, e);
  return next;
}

/**
 * When a card would next be due for each rating if graded at `now`, using
 * the same scheduler as replay (so the preview matches what recording that
 * rating produces). A word with no card yet is previewed as a new card.
 */
export function previewDue(
  state: ReplayState,
  wordId: string,
  direction: Direction,
  now: number,
): Record<ReviewRating, number> {
  const existing = state.cards.get(cardKey(wordId, direction));
  const card: Card = existing ? existing.card : createEmptyCard(new Date(now));
  const at = new Date(now);
  const out = {} as Record<ReviewRating, number>;
  for (const r of [1, 2, 3, 4] as ReviewRating[]) {
    out[r] = scheduler.next(card, at, r as Grade).card.due.getTime();
  }
  return out;
}

/**
 * Timestamp to use for a review that is previewed now and recorded later:
 * `now`, or one millisecond after the last event in the log if `now` is not
 * later (so the review still sorts last and is applied incrementally). The
 * flashcard screen captures this once when the answer is revealed, previews
 * with it, and records the review with the same value, so the "comes back"
 * labels always match what is stored (FSRS fuzz is seeded from this time).
 */
export function reviewTimestamp(state: ReplayState, now: number): number {
  const last = state.events[state.events.length - 1];
  return last && now <= last.ts ? last.ts + 1 : now;
}
