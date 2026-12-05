import { describe, expect, it } from 'vitest';
import { State } from 'ts-fsrs';
import type { AppEvent } from '../data-types';
import { cardKey, replay } from './replay';
import {
  startOfDay,
  dailyStatus,
  dueCards,
  newWordsIntroducedToday,
  nextCard,
  pendingReverseCards,
  reverseCardsIntroducedToday,
  reviewsDoneToday,
  reviewLimitNotice,
} from './scheduler';
import { DAY, MIN, T0, ev, makeData } from '../test/helpers';

const data = makeData({ a1: 10, a2: 200 });
const base = (newPerDay = 5, reviewCap = 60): AppEvent[] => [
  ev.setting('startLevel', 'a2', T0 - DAY),
  ev.setting('newWordsLevel', 'a2', T0 - DAY),
  ev.setting('newPerDay', newPerDay, T0 - DAY),
  ev.setting('reviewCap', reviewCap, T0 - DAY),
];
const id = (n: number) => `a2-${String(n).padStart(4, '0')}`;

/**
 * Puts the first `count` words into FSRS state Review (stability under the reverse-card
 * threshold, so no reverse cards appear), reviewed long before T0 so they are due.
 */
function withReviewCards(log: AppEvent[], count: number, from: number): AppEvent[] {
  for (let n = 1; n <= count; n++) {
    let t = from;
    for (let i = 0; i < 5; i++) {
      const cs = replay(log).cards.get(cardKey(id(n), 'no-en'));
      if (cs?.card.state === State.Review) break;
      t = Math.max(t, cs ? cs.card.due.getTime() : t);
      log.push(ev.review(id(n), 'no-en', 3, t));
    }
    const card = replay(log).cards.get(cardKey(id(n), 'no-en'))!.card;
    expect(card.state).toBe(State.Review);
    expect(replay(log).cards.has(cardKey(id(n), 'en-no'))).toBe(false);
  }
  return log;
}

describe('daily new-word limit', () => {
  it('introduces at most newPerDay new words per local day', () => {
    const log = base(5);
    let now = T0;
    // Study everything offered (Good each time) until nothing is left for now.
    for (let i = 0; i < 200; i++) {
      const next = nextCard(replay(log), data, now);
      if (!next) break;
      log.push(ev.review(next.wordId, next.direction, 3, now));
      now += MIN;
    }
    const s = replay(log);
    expect(newWordsIntroducedToday(s, now)).toBe(5);
    expect(dailyStatus(s, data, now).newAvailableToday).toBe(0);
    expect(nextCard(s, data, now)).toBeNull();
    // Next morning: new words again.
    expect(dailyStatus(s, data, T0 + DAY).newAvailableToday).toBe(5);
  });

  it('takes new words in order from the chosen level and skips known words', () => {
    const log = [...base(5), ev.known(id(1), T0 - MIN)];
    expect(nextCard(replay(log), data, T0)).toEqual({ wordId: id(2), direction: 'no-en', isNew: true, isNewReverse: false });
  });

  it('marking a word known does not use up the new-word limit', () => {
    const log = [...base(5), ev.known(id(1), T0), ev.known(id(2), T0)];
    expect(dailyStatus(replay(log), data, T0).newAvailableToday).toBe(5);
  });
});

describe('review cap', () => {
  it('stops capped reviews once the cap is reached today', () => {
    const log = withReviewCards(base(5, 10), 8, T0 - 30 * DAY);
    const now = T0;
    let s = replay(log);
    expect(dueCards(s, data, now)).toHaveLength(8);
    // Review 8 cards today (all Good).
    for (const cs of dueCards(s, data, now)) log.push(ev.review(cs.wordId, 'no-en', 3, now));
    s = replay(log);
    expect(reviewsDoneToday(s, now)).toBe(8);
    expect(dailyStatus(s, data, now).reviewsLeftToday).toBe(2);
  });

  it('does not show review-state cards beyond the cap', () => {
    const log = withReviewCards(base(5, 10), 12, T0 - 30 * DAY);
    const now = T0;
    // 10 capped reviews done today; 2 review cards are still due.
    const due = dueCards(replay(log), data, now).slice(0, 10);
    for (const cs of due) log.push(ev.review(cs.wordId, 'no-en', 4, now));
    const s = replay(log);
    expect(reviewsDoneToday(s, now)).toBe(10);
    const dueReviews = dueCards(s, data, now).filter((c) => c.card.state === State.Review);
    expect(dueReviews).toHaveLength(2);
    expect(dailyStatus(s, data, now).reviewsLeftToday).toBe(0);
    expect(dailyStatus(s, data, now).reviewsOverCap).toBe(2);
    // Whatever comes next (new reverse cards, new words), it is not one of the capped reviews.
    const next = nextCard(s, data, now);
    expect(next).not.toBeNull();
    expect(dueReviews.some((c) => c.wordId === next!.wordId && c.direction === next!.direction)).toBe(false);
  });

  it('known words are never due', () => {
    const log = withReviewCards(base(), 3, T0 - 30 * DAY);
    log.push(ev.known(id(1), T0 - DAY));
    expect(dueCards(replay(log), data, T0).map((c) => c.wordId)).toEqual([id(2), id(3)]);
  });
});

describe('catch-up mode', () => {
  it('pauses new words while due reviews exceed the cap', () => {
    const log = withReviewCards(base(10, 10), 15, T0 - 60 * DAY);
    let s = replay(log);
    let st = dailyStatus(s, data, T0);
    expect(st.dueCount).toBe(15);
    expect(st.catchUp).toBe(true);
    expect(st.newAvailableToday).toBe(0);
    expect(nextCard(s, data, T0)?.isNew).toBe(false);

    // Five words marked known leave 10 due: not more than the cap.
    for (const cs of dueCards(s, data, T0).slice(0, 5)) log.push(ev.known(cs.wordId, T0));
    s = replay(log);
    st = dailyStatus(s, data, T0 + MIN);
    expect(st.dueCount).toBe(10);
    expect(st.catchUp).toBe(false);
    expect(st.newAvailableToday).toBe(10);
  });
});

describe('new-word count', () => {
  it('counts only first reviews from flashcards, not from gap-fill', () => {
    const log = [...base(5), ev.review(id(1), 'no-en', 3, T0, 'gap'), ev.review(id(2), 'no-en', 3, T0, 'card')];
    expect(newWordsIntroducedToday(replay(log), T0 + MIN)).toBe(1);
  });
});

/**
 * Grades words 1..count Good at each due time, all in lockstep from `from`,
 * until each has its reverse card unlocked. Returns the unlock time.
 */
function unlockReverse(log: AppEvent[], count: number, from: number): number {
  let t = from;
  for (let i = 0; i < 20; i++) {
    const s = replay(log);
    if (s.cards.has(cardKey(id(1), 'en-no'))) break;
    const cs = s.cards.get(cardKey(id(1), 'no-en'));
    t = Math.max(t, cs ? cs.card.due.getTime() : t);
    for (let n = 1; n <= count; n++) log.push(ev.review(id(n), 'no-en', 3, t));
  }
  const s = replay(log);
  for (let n = 1; n <= count; n++) {
    expect(s.cards.get(cardKey(id(n), 'en-no'))?.card.state).toBe(State.New);
  }
  return t;
}

/** 9:00 local time on the day after `t`. */
const nextMorning = (t: number) => startOfDay(t) + DAY + 9 * 60 * MIN;

describe('new reverse cards', () => {
  it('are introduced no earlier than the local day after the recognition card qualified', () => {
    const log = base(5, 60);
    const u = unlockReverse(log, 2, T0 - 200 * DAY);
    let s = replay(log);
    const lateSameDay = startOfDay(u) + DAY - MIN;
    expect(pendingReverseCards(s, data, u + MIN)).toHaveLength(0);
    expect(pendingReverseCards(s, data, lateSameDay)).toHaveLength(0);
    expect(dailyStatus(s, data, u + MIN).reverseAvailableToday).toBe(0);
    // Study on the same day never offers the reverse card.
    let now = nextMorning(u);
    for (let i = 0; i < 40 && now <= lateSameDay; i++) {
      const next = nextCard(s, data, now);
      if (!next) break;
      expect(next.direction === 'en-no').toBe(false);
      log.push(ev.review(next.wordId, next.direction, 3, now));
      s = replay(log);
      now += MIN;
    }
    expect(pendingReverseCards(s, data, nextMorning(u))).toHaveLength(2);
    expect(nextCard(s, data, nextMorning(u))?.isNewReverse).toBe(true);
  });

  it('are pending, not due, until introduced, and do not trigger catch-up', () => {
    const log = base(5, 10);
    const u = unlockReverse(log, 12, T0 - 200 * DAY);
    const s = replay(log);
    const st = dailyStatus(s, data, nextMorning(u));
    expect(pendingReverseCards(s, data, nextMorning(u))).toHaveLength(12);
    expect(st.dueCount).toBe(0);
    expect(st.catchUp).toBe(false);
  });

  it('at most newPerDay are introduced per day, then new words follow', () => {
    const log = base(5, 60);
    const u = unlockReverse(log, 8, T0 - 200 * DAY);
    let now = nextMorning(u);
    const shown: string[] = [];
    for (let i = 0; i < 6; i++) {
      const next = nextCard(replay(log), data, now)!;
      shown.push(next.isNewReverse ? 'reverse' : next.isNew ? 'new' : 'other');
      // Good on the new word keeps it from unlocking its own reverse card.
      log.push(ev.review(next.wordId, next.direction, next.isNew ? 3 : 4, now));
      now += MIN;
    }
    expect(shown).toEqual(['reverse', 'reverse', 'reverse', 'reverse', 'reverse', 'new']);
    const s = replay(log);
    expect(reverseCardsIntroducedToday(s, now)).toBe(5);
    expect(dailyStatus(s, data, now).reverseAvailableToday).toBe(0);
    expect(pendingReverseCards(s, data, now)).toHaveLength(3);
  });

  it('come after capped due reviews', () => {
    const log = base(5, 60);
    const u = unlockReverse(log, 3, T0 - 200 * DAY);
    // Words 20-22 are Review cards due well before u.
    for (const n of [20, 21, 22]) {
      log.push(ev.review(id(n), 'no-en', 3, u - 40 * DAY));
      log.push(ev.review(id(n), 'no-en', 3, u - 40 * DAY + 10 * MIN));
    }
    const s0 = replay(log);
    expect([20, 21, 22].every((n) => s0.cards.get(cardKey(id(n), 'no-en'))!.card.state === State.Review)).toBe(true);
    let now = nextMorning(u);
    const order: string[] = [];
    for (let i = 0; i < 4; i++) {
      const next = nextCard(replay(log), data, now)!;
      order.push(next.isNewReverse ? 'reverse' : `${next.wordId}|${next.direction}`);
      log.push(ev.review(next.wordId, next.direction, 4, now));
      now += MIN;
    }
    expect(order.slice(0, 3).sort()).toEqual([`${id(20)}|no-en`, `${id(21)}|no-en`, `${id(22)}|no-en`]);
    expect(order[3]).toBe('reverse');
  });

  it('are not introduced in catch-up mode', () => {
    const log = base(5, 10);
    const u = unlockReverse(log, 2, T0 - 200 * DAY);
    for (let n = 30; n < 45; n++) {
      log.push(ev.review(id(n), 'no-en', 3, u - 40 * DAY));
      log.push(ev.review(id(n), 'no-en', 3, u - 40 * DAY + 10 * MIN));
    }
    let now = nextMorning(u);
    const s = replay(log);
    const st = dailyStatus(s, data, now);
    expect(st.catchUp).toBe(true);
    expect(st.reverseAvailableToday).toBe(0);
    let steps = 0;
    while (dailyStatus(replay(log), data, now).catchUp) {
      const next = nextCard(replay(log), data, now);
      if (!next || ++steps > 30) break;
      expect(next.isNewReverse).toBe(false);
      expect(next.isNew).toBe(false);
      log.push(ev.review(next.wordId, next.direction, 4, now));
      now += MIN;
    }
  });

  it('once introduced, later reviews are ordinary capped reviews', () => {
    const log = base(5, 60);
    const u = unlockReverse(log, 1, T0 - 200 * DAY);
    log.push(ev.review(id(1), 'en-no', 4, u + MIN)); // introduce with Easy -> Review
    let s = replay(log);
    const rev = s.cards.get(cardKey(id(1), 'en-no'))!;
    expect(rev.card.state).toBe(State.Review);
    const due = rev.card.due.getTime();
    expect(dueCards(s, data, due).some((c) => c.direction === 'en-no')).toBe(true);
    const before = reviewsDoneToday(s, due);
    log.push(ev.review(id(1), 'en-no', 3, due));
    s = replay(log);
    expect(reviewsDoneToday(s, due)).toBe(before + 1);
  });
});

describe('review limit notice', () => {
  it('says how many reviews today before any are done, and "reached" only once the cap is used', () => {
    const log = withReviewCards(base(5, 10), 12, T0 - 30 * DAY);
    const now = T0;
    expect(reviewLimitNotice(dailyStatus(replay(log), data, now))).toBe(
      '10 reviews today (your daily limit). 2 more will wait for tomorrow.',
    );
    const due = dueCards(replay(log), data, now);
    for (const cs of due.slice(0, 4)) log.push(ev.review(cs.wordId, 'no-en', 4, now));
    expect(reviewLimitNotice(dailyStatus(replay(log), data, now))).toBe(
      '6 reviews left today (daily limit 10). 2 more will wait for tomorrow.',
    );
    for (const cs of due.slice(4, 10)) log.push(ev.review(cs.wordId, 'no-en', 4, now));
    expect(reviewLimitNotice(dailyStatus(replay(log), data, now))).toBe(
      "Today's review limit of 10 is reached. 2 reviews will wait for tomorrow.",
    );
  });

  it('is null when everything due fits in the cap', () => {
    const log = withReviewCards(base(5, 10), 3, T0 - 30 * DAY);
    expect(reviewLimitNotice(dailyStatus(replay(log), data, T0))).toBeNull();
  });
});
