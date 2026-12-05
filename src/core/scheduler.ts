// Daily load: what to study now. Pure; "now" is always passed in.
//
// Rules (brief, "Daily load", plus project-manager decisions):
// - New words per day: setting (default 10). Counted as first recognition
//   reviews from flashcards.
// - Reviews per day: cap (default 60). Counted as flashcard reviews of cards
//   that were in FSRS state Review; short learning/relearning steps are not capped.
// - Catch-up mode: when due reviews exceed the cap, no new words (and no new
//   reverse cards) are introduced until the backlog is under the cap.
// - Reverse cards that have been unlocked but not yet introduced (FSRS state
//   New) are a separate queue, available from the local day after they were
//   unlocked: they come after capped due reviews, are not
//   introduced in catch-up mode, at most newPerDay of them are introduced per
//   day, and they do not count as due until introduced. After their first
//   review they are ordinary cards.
// - Known words are never shown as cards.

import { State } from 'ts-fsrs';
import type { Direction, LevelId, Word } from '../data-types';
import type { AppData } from '../data/load';
import { isKnown } from './progress';
import { cardKey, type CardState, type ReplayState } from './replay';
import { getSettings } from './settings';

/** Learning/relearning cards due within this window may be shown early at the end of a session. */
export const LEARN_AHEAD_MS = 20 * 60 * 1000;

/** Local midnight at the start of the day containing `now`. */
export function startOfDay(now: number): number {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

const today = (ts: number, now: number) => ts >= startOfDay(now) && ts <= now;

/** New words introduced today: first recognition reviews from flashcards (not gap-fill). */
export function newWordsIntroducedToday(state: ReplayState, now: number): number {
  return state.reviews.filter(
    (r) => r.wasNew && r.event.direction === 'no-en' && r.event.source === 'card' && today(r.event.ts, now),
  ).length;
}

/** Reverse cards introduced today: first reviews of an unlocked en-no card. */
export function reverseCardsIntroducedToday(state: ReplayState, now: number): number {
  return state.reviews.filter(
    (r) => r.event.direction === 'en-no' && r.prevState === State.New && today(r.event.ts, now),
  ).length;
}

/** Capped reviews done today (flashcard reviews of cards in state Review). */
export function reviewsDoneToday(state: ReplayState, now: number): number {
  return state.reviews.filter(
    (r) => r.event.source === 'card' && r.prevState === State.Review && today(r.event.ts, now),
  ).length;
}

function studiable(state: ReplayState, data: AppData, cs: CardState): boolean {
  return data.wordsById.has(cs.wordId) && !isKnown(state, data, cs.wordId);
}

/**
 * Introduced cards due at `now` (word in the data, not known), earliest
 * first. Unlocked reverse cards that were never reviewed are not included;
 * see pendingReverseCards().
 */
export function dueCards(state: ReplayState, data: AppData, now: number): CardState[] {
  const out: CardState[] = [];
  for (const cs of state.cards.values()) {
    if (cs.card.state === State.New) continue;
    if (cs.card.due.getTime() > now || !studiable(state, data, cs)) continue;
    out.push(cs);
  }
  return out.sort((a, b) => a.card.due.getTime() - b.card.due.getTime() || (a.wordId < b.wordId ? -1 : 1));
}

/**
 * Unlocked reverse cards not yet introduced that may be introduced at `now`,
 * oldest unlock first. A reverse card is introduced no earlier than the local
 * day after its recognition card qualified.
 */
export function pendingReverseCards(state: ReplayState, data: AppData, now: number): CardState[] {
  const today0 = startOfDay(now);
  const out: CardState[] = [];
  for (const cs of state.cards.values()) {
    if (cs.direction !== 'en-no' || cs.card.state !== State.New || cs.createdAt >= today0) continue;
    if (studiable(state, data, cs)) out.push(cs);
  }
  return out.sort((a, b) => a.createdAt - b.createdAt || (a.wordId < b.wordId ? -1 : 1));
}

/** Words of a level not yet started and not known, in order. */
export function newWordCandidates(state: ReplayState, data: AppData, level: LevelId): Word[] {
  return data.levels[level].words.filter(
    (w) => !state.cards.has(cardKey(w.id, 'no-en')) && !isKnown(state, data, w.id),
  );
}

export interface DailyStatus {
  /** Introduced cards due now (this is what triggers catch-up). */
  dueCount: number;
  reviewCap: number;
  reviewsDoneToday: number;
  /** Capped reviews still allowed today. */
  reviewsLeftToday: number;
  /**
   * Due cards Study will actually show now: all due learning/relearning
   * cards plus due review cards up to today's remaining cap.
   */
  reviewsAvailableNow: number;
  /** Due review cards held back by today's cap (they wait for tomorrow). */
  reviewsOverCap: number;
  catchUp: boolean;
  newPerDay: number;
  newIntroducedToday: number;
  /** New words that can still be introduced today (0 in catch-up mode). */
  newAvailableToday: number;
  /** Reverse cards that can still be introduced today (0 in catch-up mode). */
  reverseAvailableToday: number;
  newWordsLevel: LevelId | null;
}

export function dailyStatus(state: ReplayState, data: AppData, now: number): DailyStatus {
  const settings = getSettings(state);
  const due = dueCards(state, data, now);
  const dueCount = due.length;
  const done = reviewsDoneToday(state, now);
  const reviewsLeft = Math.max(0, settings.reviewCap - done);
  const dueReview = due.filter((cs) => cs.card.state === State.Review).length;
  const shownReview = Math.min(dueReview, reviewsLeft);
  const introduced = newWordsIntroducedToday(state, now);
  const catchUp = dueCount > settings.reviewCap;
  const level = settings.newWordsLevel;
  const candidates = level && data.levels[level].available ? newWordCandidates(state, data, level).length : 0;
  const pendingReverse = pendingReverseCards(state, data, now).length;
  const reverseLeft = Math.max(0, settings.newPerDay - reverseCardsIntroducedToday(state, now));
  return {
    dueCount,
    reviewCap: settings.reviewCap,
    reviewsDoneToday: done,
    reviewsLeftToday: reviewsLeft,
    reviewsAvailableNow: dueCount - dueReview + shownReview,
    reviewsOverCap: dueReview - shownReview,
    catchUp,
    newPerDay: settings.newPerDay,
    newIntroducedToday: introduced,
    newAvailableToday: catchUp ? 0 : Math.min(candidates, Math.max(0, settings.newPerDay - introduced)),
    reverseAvailableToday: catchUp ? 0 : Math.min(pendingReverse, reverseLeft),
    newWordsLevel: level,
  };
}

export interface NextCard {
  wordId: string;
  direction: Direction;
  /** True when this is a word's first card (a new word). */
  isNew: boolean;
  /** True when this is a reverse card's first showing. */
  isNewReverse: boolean;
}

/**
 * The next card to show, or null when there is nothing more for now. Order:
 * 1. due learning/relearning cards,
 * 2. due review cards (within today's cap),
 * 3. new reverse cards (within today's limit, not in catch-up),
 * 4. new words (within today's limit, not in catch-up),
 * 5. learning cards due within LEARN_AHEAD_MS.
 */
export function nextCard(state: ReplayState, data: AppData, now: number): NextCard | null {
  const due = dueCards(state, data, now);
  const status = dailyStatus(state, data, now);
  const toNext = (cs: CardState): NextCard => ({
    wordId: cs.wordId,
    direction: cs.direction,
    isNew: false,
    isNewReverse: false,
  });

  const learning = due.find((cs) => cs.card.state !== State.Review);
  if (learning) return toNext(learning);

  if (status.reviewsLeftToday > 0) {
    const review = due.find((cs) => cs.card.state === State.Review);
    if (review) return toNext(review);
  }

  if (status.reverseAvailableToday > 0) {
    const rev = pendingReverseCards(state, data, now)[0];
    if (rev) return { ...toNext(rev), isNewReverse: true };
  }

  if (status.newAvailableToday > 0 && status.newWordsLevel) {
    const w = newWordCandidates(state, data, status.newWordsLevel)[0];
    if (w) return { wordId: w.id, direction: 'no-en', isNew: true, isNewReverse: false };
  }

  let soonest: CardState | null = null;
  for (const cs of state.cards.values()) {
    if (cs.card.state !== State.Learning && cs.card.state !== State.Relearning) continue;
    const t = cs.card.due.getTime();
    if (t > now + LEARN_AHEAD_MS || !studiable(state, data, cs)) continue;
    if (!soonest || t < soonest.card.due.getTime()) soonest = cs;
  }
  return soonest ? toNext(soonest) : null;
}

const reviews = (n: number) => `${n} review${n === 1 ? '' : 's'}`;

/** Plain-English note for the home screen when due reviews exceed today's cap, else null. */
export function reviewLimitNotice(status: DailyStatus): string | null {
  const over = status.reviewsOverCap;
  if (over <= 0) return null;
  if (status.reviewsLeftToday === 0) {
    return `Today's review limit of ${status.reviewCap} is reached. ${reviews(over)} will wait for tomorrow.`;
  }
  if (status.reviewsDoneToday === 0) {
    return `${reviews(status.reviewsLeftToday)} today (your daily limit). ${over} more will wait for tomorrow.`;
  }
  return `${reviews(status.reviewsLeftToday)} left today (daily limit ${status.reviewCap}). ${over} more will wait for tomorrow.`;
}

/** The grading prompt above the grade buttons is shown until this many flashcards have been graded. */
export const GRADING_PROMPT_UNTIL = 20;

/** Number of flashcards graded so far (derived from the log; gap-fill answers not counted). */
export function gradedCardCount(state: ReplayState): number {
  return state.reviews.filter((r) => r.event.source === 'card').length;
}
