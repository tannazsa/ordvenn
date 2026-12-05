import { describe, expect, it } from 'vitest';
import type { AppEvent } from '../data-types';
import { replay } from './replay';
import {
  allDoneUpTo,
  blockCount,
  blockOf,
  completeBlocks,
  doneWordIds,
  isBlockMostlyKnown,
  isKnown,
  isWordDone,
  wordsInBlock,
  wordsStillToDo,
} from './progress';
import { State } from 'ts-fsrs';
import { DAY, MIN, T0, ev, makeData } from '../test/helpers';

const data = makeData({ a1: 10, a2: 45 });

describe('done rule', () => {
  it('a word is done after two Good/Easy grades on its recognition card', () => {
    const log: AppEvent[] = [ev.review('a2-0001', 'no-en', 3, T0)];
    expect(isWordDone(replay(log), data, 'a2-0001')).toBe(false);
    log.push(ev.review('a2-0001', 'no-en', 2, T0 + MIN)); // Hard does not count
    log.push(ev.review('a2-0001', 'no-en', 1, T0 + 2 * MIN)); // Again does not count
    expect(isWordDone(replay(log), data, 'a2-0001')).toBe(false);
    log.push(ev.review('a2-0001', 'no-en', 4, T0 + 3 * MIN));
    expect(isWordDone(replay(log), data, 'a2-0001')).toBe(true);
  });

  it('grades on the reverse card do not count', () => {
    const log = [ev.review('a2-0001', 'en-no', 3, T0), ev.review('a2-0001', 'en-no', 3, T0 + MIN)];
    expect(isWordDone(replay(log), data, 'a2-0001')).toBe(false);
  });

  it('a known word is done; "unknown" undoes it', () => {
    const log: AppEvent[] = [ev.known('a2-0002', T0)];
    expect(isWordDone(replay(log), data, 'a2-0002')).toBe(true);
    log.push(ev.unknown('a2-0002', T0 + MIN));
    expect(isWordDone(replay(log), data, 'a2-0002')).toBe(false);
  });

  it('levels below the starting level are known', () => {
    const log: AppEvent[] = [ev.setting('startLevel', 'a2', T0)];
    const s = replay(log);
    expect(isKnown(s, data, 'a1-0003')).toBe(true);
    expect(isKnown(s, data, 'a2-0003')).toBe(false);
    log.push(ev.unknown('a1-0003', T0 + MIN));
    expect(isKnown(replay(log), data, 'a1-0003')).toBe(false);
    expect(doneWordIds(replay(log), data, 'a1').size).toBe(9);
  });
});

describe('blocks', () => {
  it('splits a level into blocks of 40 with a short last block', () => {
    expect(blockOf({ order: 1 })).toBe(1);
    expect(blockOf({ order: 40 })).toBe(1);
    expect(blockOf({ order: 41 })).toBe(2);
    expect(blockCount(data, 'a2')).toBe(2);
    expect(wordsInBlock(data, 'a2', 1)).toHaveLength(40);
    expect(wordsInBlock(data, 'a2', 2)).toHaveLength(5);
  });

  it('a block is complete when every word in it is done', () => {
    const log: AppEvent[] = [];
    for (const w of wordsInBlock(data, 'a2', 2).slice(0, 4)) log.push(ev.known(w.id, T0));
    expect(completeBlocks(replay(log), data, 'a2')).toEqual([]);
    log.push(ev.review('a2-0045', 'no-en', 3, T0), ev.review('a2-0045', 'no-en', 3, T0 + MIN));
    expect(completeBlocks(replay(log), data, 'a2')).toEqual([2]);
    expect(isBlockMostlyKnown(replay(log), data, 'a2', 2)).toBe(true);
    expect(isBlockMostlyKnown(replay(log), data, 'a2', 1)).toBe(false);
  });

  it('allDoneUpTo checks every word up to an order', () => {
    const log: AppEvent[] = [];
    for (let i = 1; i <= 10; i++) log.push(ev.known(`a2-${String(i).padStart(4, '0')}`, T0));
    expect(allDoneUpTo(replay(log), data, 'a2', 10)).toBe(true);
    expect(allDoneUpTo(replay(log), data, 'a2', 11)).toBe(false);
  });
});

describe('done rule: FSRS state Review', () => {
  it('a single Easy on a new word (card goes to Review) makes it done', () => {
    const s = replay([ev.review('a2-0003', 'no-en', 4, T0)]);
    expect(s.cards.get('a2-0003|no-en')!.card.state).toBe(State.Review);
    expect(isWordDone(s, data, 'a2-0003')).toBe(true);
  });

  it('stays done after a lapse (Relearning)', () => {
    const s = replay([ev.review('a2-0003', 'no-en', 4, T0), ev.review('a2-0003', 'no-en', 1, T0 + 20 * DAY)]);
    expect(s.cards.get('a2-0003|no-en')!.card.state).toBe(State.Relearning);
    expect(isWordDone(s, data, 'a2-0003')).toBe(true);
  });

  it('one Good on a new word (still Learning) is not done', () => {
    const s = replay([ev.review('a2-0003', 'no-en', 3, T0)]);
    expect(s.cards.get('a2-0003|no-en')!.card.state).toBe(State.Learning);
    expect(isWordDone(s, data, 'a2-0003')).toBe(false);
  });
});

describe('wordsStillToDo', () => {
  it('lists words not done with their next due time, or "new"', () => {
    const log: AppEvent[] = [
      ev.review('a2-0005', 'no-en', 3, T0), // Learning, due soon
      ev.review('a2-0004', 'no-en', 1, T0 + MIN), // Learning, due sooner after a later review
      ev.review('a2-0001', 'no-en', 4, T0), // done (Review)
      ev.known('a2-0002', T0), // done (known)
    ];
    const s = replay(log);
    const ids = ['a2-0001', 'a2-0002', 'a2-0003', 'a2-0004', 'a2-0005', 'a2-0006', 'zz-9999'];
    const todo = wordsStillToDo(s, data, ids);
    expect(todo.map((t) => t.word.id).sort()).toEqual(['a2-0003', 'a2-0004', 'a2-0005', 'a2-0006']);
    const byId = new Map(todo.map((t) => [t.word.id, t.nextDue]));
    expect(byId.get('a2-0003')).toBe('new');
    expect(byId.get('a2-0005')).toBe(s.cards.get('a2-0005|no-en')!.card.due.getTime());
    // Studied words first (soonest due first), never-studied words last in order.
    const studied = todo.filter((t) => t.nextDue !== 'new');
    expect(studied.map((t) => t.nextDue)).toEqual([...studied.map((t) => t.nextDue)].sort((a, b) => (a as number) - (b as number)));
    expect(todo.slice(-2).map((t) => t.word.id)).toEqual(['a2-0003', 'a2-0006']);
  });
});
