import { describe, expect, it } from 'vitest';
import { formatDueIn } from './interval';
import { State } from 'ts-fsrs';
import { applyNewEvent, cardKey, previewDue, replay, reviewTimestamp } from './replay';
import type { AppEvent, ReviewRating } from '../data-types';
import { DAY, MIN, T0, ev } from '../test/helpers';

describe('formatDueIn', () => {
  const HOUR = 60 * MIN;
  it('formats minutes and hours under 12 hours', () => {
    expect(formatDueIn(T0, T0 + 20_000)).toBe('in 1 min');
    expect(formatDueIn(T0, T0 + MIN)).toBe('in 1 min');
    expect(formatDueIn(T0, T0 + 10 * MIN)).toBe('in 10 min');
    expect(formatDueIn(T0, T0 + 59 * MIN)).toBe('in 59 min');
    expect(formatDueIn(T0, T0 + 59.5 * MIN)).toBe('in 1 hour'); // rounded before choosing the unit
    expect(formatDueIn(T0, T0 + HOUR)).toBe('in 1 hour');
    expect(formatDueIn(T0, T0 + 5 * HOUR)).toBe('in 5 hours');
  });
  it('uses minutes across midnight for short gaps', () => {
    const lateEvening = T0 + 14 * HOUR + 50 * MIN; // 23:50
    expect(formatDueIn(lateEvening, lateEvening + 10 * MIN)).toBe('in 10 min');
    expect(formatDueIn(lateEvening, lateEvening + 5 * HOUR)).toBe('in 5 hours');
    expect(formatDueIn(lateEvening, lateEvening + 12 * HOUR)).toBe('tomorrow');
  });
  it('uses local calendar days from 12 hours on', () => {
    expect(formatDueIn(T0, T0 + DAY)).toBe('tomorrow');
    expect(formatDueIn(T0, T0 + 15 * HOUR)).toBe('tomorrow'); // 9:00 -> 0:00 next day
    const justAfterMidnight = T0 - 8 * HOUR - 30 * MIN; // 0:30
    expect(formatDueIn(justAfterMidnight, justAfterMidnight + 13 * HOUR)).toBe('in 13 hours'); // same day
    expect(formatDueIn(T0, T0 + 4 * DAY)).toBe('in 4 days');
    expect(formatDueIn(T0, T0 + 13 * DAY)).toBe('in 13 days');
  });
  it('weeks, months and years at their boundaries', () => {
    expect(formatDueIn(T0, T0 + 14 * DAY)).toBe('in 2 weeks');
    expect(formatDueIn(T0, T0 + 21 * DAY)).toBe('in 3 weeks');
    expect(formatDueIn(T0, T0 + 52 * DAY)).toBe('in 7 weeks');
    expect(formatDueIn(T0, T0 + 53 * DAY)).toBe('in 2 months');
    expect(formatDueIn(T0, T0 + 59 * DAY)).toBe('in 2 months');
    expect(formatDueIn(T0, T0 + 90 * DAY)).toBe('in 3 months');
    expect(formatDueIn(T0, T0 + 345 * DAY)).toBe('in 11 months');
    expect(formatDueIn(T0, T0 + 364 * DAY)).toBe('in 11 months');
    expect(formatDueIn(T0, T0 + 365 * DAY)).toBe('in 1 year');
    expect(formatDueIn(T0, T0 + 400 * DAY)).toBe('in 1 year');
    expect(formatDueIn(T0, T0 + 800 * DAY)).toBe('in 2 years');
  });
  it('never says a past time', () => {
    expect(formatDueIn(T0, T0 - MIN)).toBe('in 1 min');
  });
});

describe('previewDue', () => {
  const ratings: ReviewRating[] = [1, 2, 3, 4];

  function checkMatches(log: AppEvent[], wordId: string, direction: 'no-en' | 'en-no', at: number) {
    const preview = previewDue(replay(log), wordId, direction, at);
    for (const r of ratings) {
      const after = replay([...log, ev.review(wordId, direction, r, at)]);
      expect(after.cards.get(cardKey(wordId, direction))!.card.due.getTime()).toBe(preview[r]);
    }
  }

  it('matches the due time after recording each rating, for a new word', () => {
    checkMatches([], 'a2-0001', 'no-en', T0);
  });

  it('matches for learning and review cards', () => {
    const log: AppEvent[] = [ev.review('a2-0001', 'no-en', 3, T0)];
    checkMatches(log, 'a2-0001', 'no-en', T0 + 10 * MIN);
    log.push(ev.review('a2-0001', 'no-en', 4, T0 + 10 * MIN));
    const due = replay(log).cards.get('a2-0001|no-en')!.card.due.getTime();
    checkMatches(log, 'a2-0001', 'no-en', due + 3 * 60 * MIN);
  });

  it('gives later times for better ratings on a review card', () => {
    const log: AppEvent[] = [ev.review('a2-0001', 'no-en', 4, T0)];
    const p = previewDue(replay(log), 'a2-0001', 'no-en', T0 + 10 * DAY);
    expect(p[1]).toBeLessThan(p[3]);
    expect(p[3]).toBeLessThan(p[4]);
  });
});

describe('gradedCardCount', () => {
  it('counts flashcard grades only, from the log', async () => {
    const { gradedCardCount, GRADING_PROMPT_UNTIL } = await import('./scheduler');
    const log: AppEvent[] = [];
    for (let i = 0; i < GRADING_PROMPT_UNTIL - 1; i++) log.push(ev.review('a2-0001', 'no-en', 3, T0 + i * MIN));
    log.push(ev.review('a2-0002', 'no-en', 1, T0, 'gap'));
    expect(gradedCardCount(replay(log))).toBe(GRADING_PROMPT_UNTIL - 1);
    log.push(ev.review('a2-0001', 'no-en', 3, T0 + DAY));
    expect(gradedCardCount(replay(log))).toBe(GRADING_PROMPT_UNTIL);
  });
});

describe('preview at reveal matches the stored review after a delay', () => {
  const ratings: ReviewRating[] = [1, 2, 3, 4];

  /** Mirrors Study: capture ts at reveal, show labels from it, record with the same ts when graded later. */
  function checkLabels(log: AppEvent[], wordId: string, revealNow: number) {
    const state = replay(log);
    const at = reviewTimestamp(state, revealNow);
    const shown = previewDue(state, wordId, 'no-en', at);
    for (const r of ratings) {
      const tappedAt = revealNow + 8_000; // the learner taps 8 seconds later
      expect(tappedAt).toBeGreaterThan(at);
      const after = applyNewEvent(state, ev.review(wordId, 'no-en', r, at));
      const stored = after.cards.get(cardKey(wordId, 'no-en'))!.card.due.getTime();
      expect(stored).toBe(shown[r]);
      expect(formatDueIn(at, shown[r])).toBe(formatDueIn(at, stored));
    }
  }

  it('for new, learning, review and relearning cards', () => {
    const log: AppEvent[] = [];
    checkLabels(log, 'a2-0001', T0); // new
    log.push(ev.review('a2-0001', 'no-en', 3, T0));
    checkLabels(log, 'a2-0001', T0 + 10 * MIN); // learning
    log.push(ev.review('a2-0001', 'no-en', 4, T0 + 10 * MIN));
    const due = replay(log).cards.get('a2-0001|no-en')!.card.due.getTime();
    expect(replay(log).cards.get('a2-0001|no-en')!.card.state).toBe(State.Review);
    checkLabels(log, 'a2-0001', due + 3 * 60 * MIN); // review
    log.push(ev.review('a2-0001', 'no-en', 1, due + 3 * 60 * MIN));
    expect(replay(log).cards.get('a2-0001|no-en')!.card.state).toBe(State.Relearning);
    checkLabels(log, 'a2-0001', due + 3 * 60 * MIN + 10 * MIN); // relearning
  });

  it('reviewTimestamp never goes before the last event in the log', () => {
    const s = replay([ev.review('a2-0001', 'no-en', 3, T0 + DAY)]);
    expect(reviewTimestamp(s, T0)).toBe(T0 + DAY + 1);
    expect(reviewTimestamp(s, T0 + DAY)).toBe(T0 + DAY + 1);
    expect(reviewTimestamp(s, T0 + 2 * DAY)).toBe(T0 + 2 * DAY);
    expect(reviewTimestamp(replay([]), T0)).toBe(T0);
  });
});
