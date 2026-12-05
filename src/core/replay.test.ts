import { describe, expect, it } from 'vitest';
import { State } from 'ts-fsrs';
import type { AppEvent } from '../data-types';
import { applyNewEvent, cardKey, replay, REVERSE_MIN_STABILITY, type ReplayState } from './replay';
import { unionById } from './events';
import { lapseCount, lapseCounts } from './progress';
import { DAY, MIN, T0, ev, reviewAtDue, shuffled, snapshot, snapshotState } from '../test/helpers';

/** A realistic log: several words over several days, two devices, mixed event types. */
function sampleLog(): AppEvent[] {
  const log: AppEvent[] = [];
  let t = T0;
  for (let w = 1; w <= 6; w++) {
    const id = `a2-000${w}`;
    t = reviewAtDue(log, id, 'no-en', 3, t);
    t = reviewAtDue(log, id, 'no-en', w % 2 ? 1 : 3, t + MIN);
    t = reviewAtDue(log, id, 'no-en', 3, t + MIN);
    t = reviewAtDue(log, id, 'no-en', 3, t + MIN);
  }
  log.push(ev.known('a2-0010', T0 + 5 * MIN));
  log.push(ev.unknown('a2-0010', T0 + 50 * MIN));
  log.push(ev.setting('newPerDay', 15, T0 + 2 * MIN));
  log.push(ev.setting('newPerDay', 8, T0 + 3 * DAY));
  log.push(ev.review('a2-0001', 'no-en', 1, T0 + 4 * DAY, 'gap', 'dev-b'));
  // Two events with the same timestamp: tie broken by id.
  log.push(ev.review('a2-0002', 'no-en', 4, T0 + 5 * DAY, 'card', 'dev-b'));
  log.push(ev.review('a2-0002', 'no-en', 1, T0 + 5 * DAY, 'card', 'dev-a'));
  return log;
}

describe('replay determinism and merge', () => {
  it('gives the same state for the same events in any insertion order', () => {
    const log = sampleLog();
    const expected = snapshot(log);
    for (let seed = 1; seed <= 20; seed++) {
      expect(snapshot(shuffled(log, seed))).toEqual(expected);
    }
  });

  it('ignores duplicate events (same id)', () => {
    const log = sampleLog();
    expect(snapshot([...log, ...shuffled(log, 7), ...log.slice(0, 5)])).toEqual(snapshot(log));
  });

  it('merging two logs is a union by id, independent of order', () => {
    const log = sampleLog();
    const a = log.filter((_, i) => i % 3 !== 0);
    const b = log.filter((_, i) => i % 3 === 0 || i % 2 === 0); // overlaps with a
    const merged1 = unionById(a, b);
    const merged2 = unionById(shuffled(b, 3), shuffled(a, 4));
    expect(snapshot(merged1)).toEqual(snapshot(log));
    expect(snapshot(merged2)).toEqual(snapshot(log));
    expect(merged1.length).toBe(log.length);
  });

  it('incremental application gives the same state as a full replay', () => {
    const log = sampleLog();
    const expected = snapshot(log);
    // In order: every event takes the incremental path.
    let s: ReplayState = replay([]);
    for (const e of [...log].sort((a, b) => a.ts - b.ts || (a.id < b.id ? -1 : 1))) s = applyNewEvent(s, e);
    expect(snapshotState(s)).toEqual(expected);
    // Any order (mixes incremental and full-replay paths), with duplicates.
    for (let seed = 1; seed <= 10; seed++) {
      let t: ReplayState = replay([]);
      for (const e of [...shuffled(log, seed), ...log.slice(0, 3)]) t = applyNewEvent(t, e);
      expect(snapshotState(t)).toEqual(expected);
    }
  });

  it('applyNewEvent does not change the previous state', () => {
    const log = sampleLog();
    const before = replay(log);
    const snap = snapshotState(before);
    applyNewEvent(before, ev.review('a2-0001', 'no-en', 1, T0 + 30 * DAY));
    expect(snapshotState(before)).toEqual(snap);
  });

  it('settings: latest value by timestamp wins regardless of insertion order', () => {
    const later = ev.setting('reviewCap', 80, T0 + DAY);
    const earlier = ev.setting('reviewCap', 40, T0);
    expect(replay([later, earlier]).settings.get('reviewCap')).toBe(80);
    expect(replay([earlier, later]).settings.get('reviewCap')).toBe(80);
  });
});

/** Grades a card Good at each due time until it is in Review with stability >= 7. */
function learnWell(log: AppEvent[], wordId: string, direction: 'no-en' | 'en-no', start: number): number {
  let t = start;
  for (let i = 0; i < 20; i++) {
    t = reviewAtDue(log, wordId, direction, 3, t);
    const c = replay(log).cards.get(cardKey(wordId, direction))!.card;
    if (c.state === State.Review && c.stability >= REVERSE_MIN_STABILITY) return t;
  }
  throw new Error('card never reached the reverse threshold');
}

describe('reverse card rule', () => {
  it('adds the en-no card only once no-en is in Review with stability >= 7 days', () => {
    const log: AppEvent[] = [];
    let t = T0;
    for (let i = 0; i < 20; i++) {
      t = reviewAtDue(log, 'a2-0001', 'no-en', 3, t);
      const s = replay(log);
      const c = s.cards.get(cardKey('a2-0001', 'no-en'))!.card;
      const qualifies = c.state === State.Review && c.stability >= REVERSE_MIN_STABILITY;
      expect(s.cards.has(cardKey('a2-0001', 'en-no'))).toBe(qualifies);
      if (qualifies) {
        const rev = s.cards.get(cardKey('a2-0001', 'en-no'))!;
        expect(rev.card.state).toBe(State.New);
        expect(rev.card.due.getTime()).toBe(t);
        return;
      }
    }
    throw new Error('never qualified');
  });

  it('keeps the reverse card once added, even if the recognition card lapses', () => {
    const log: AppEvent[] = [];
    const t = learnWell(log, 'a2-0001', 'no-en', T0);
    reviewAtDue(log, 'a2-0001', 'no-en', 1, t + MIN);
    expect(replay(log).cards.has(cardKey('a2-0001', 'en-no'))).toBe(true);
  });
});

describe('lapse count', () => {
  it('counts Again only when the card was in state Review', () => {
    const log: AppEvent[] = [];
    let t = reviewAtDue(log, 'a2-0001', 'no-en', 1, T0); // new -> Again: not a lapse
    t = reviewAtDue(log, 'a2-0001', 'no-en', 1, t + MIN); // learning -> Again: not a lapse
    expect(lapseCount(replay(log), 'a2-0001')).toBe(0);
    t = learnWell(log, 'a2-0001', 'no-en', t + MIN);
    reviewAtDue(log, 'a2-0001', 'no-en', 1, t + MIN); // Review -> Again: lapse
    expect(lapseCount(replay(log), 'a2-0001')).toBe(1);
  });

  it('sums lapses over both cards of a word', () => {
    const log: AppEvent[] = [];
    let t = learnWell(log, 'a2-0001', 'no-en', T0);
    t = learnWell(log, 'a2-0001', 'en-no', t);
    t = reviewAtDue(log, 'a2-0001', 'en-no', 1, t + MIN); // lapse 1 (en-no)
    t = reviewAtDue(log, 'a2-0001', 'no-en', 1, t + MIN); // lapse 2 (no-en)
    t = learnWell(log, 'a2-0001', 'no-en', t + MIN);
    reviewAtDue(log, 'a2-0001', 'no-en', 1, t + MIN); // lapse 3 (no-en)
    const s = replay(log);
    expect(s.cards.get(cardKey('a2-0001', 'en-no'))!.lapses).toBe(1);
    expect(s.cards.get(cardKey('a2-0001', 'no-en'))!.lapses).toBe(2);
    expect(lapseCount(s, 'a2-0001')).toBe(3);
    expect(lapseCounts(s).get('a2-0001')).toBe(3);
  });

  it('counts a wrong gap-fill answer on a Review card as a lapse', () => {
    const log: AppEvent[] = [];
    const t = learnWell(log, 'a2-0001', 'no-en', T0);
    log.push(ev.review('a2-0001', 'no-en', 1, t + MIN, 'gap'));
    expect(lapseCount(replay(log), 'a2-0001')).toBe(1);
  });
});
