import { describe, expect, it } from 'vitest';
import { State } from 'ts-fsrs';
import type { AppEvent, Word } from '../data-types';
import { fixtureAppData as data } from '../data/load';
import { makeWork } from '../core/events';
import { lapseCount } from '../core/progress';
import { cardKey, replay } from '../core/replay';
import { DAY, ev, reviewAtDue, T0 } from '../test/helpers';
import { seededRng } from './random';
import {
  acceptedForms,
  lapseHistory,
  pickSituations,
  qualifyingWords,
  sentencesPayload,
  sentenceTasks,
  sentenceUsesWord,
  tasksDoneToday,
} from './sentences';

/** Adds `n` lapses to a word's recognition card (bringing it to Review first). Returns the last timestamp. */
function addLapses(log: AppEvent[], wordId: string, n: number, start: number): number {
  let t = start;
  const card = () => replay(log).cards.get(cardKey(wordId, 'no-en'));
  if (!card()) log.push(ev.review(wordId, 'no-en', 4, t)); // Easy: straight to Review
  for (let i = 0; i < n; i++) {
    while (card()!.card.state !== State.Review) t = reviewAtDue(log, wordId, 'no-en', 3, t + 1);
    t = reviewAtDue(log, wordId, 'no-en', 1, t + 1);
  }
  while (card()!.card.state !== State.Review) t = reviewAtDue(log, wordId, 'no-en', 3, t + 1);
  return t;
}

let workSeq = 0;
function sentencesWork(wordId: string, ts: number) {
  return makeWork('sentences', wordId, { wordId, situationIds: ['sit-01'], sentences: ['x'] }, { id: `sw-${++workSeq}`, ts, deviceId: 'd' });
}

const ids = (log: AppEvent[]) => qualifyingWords(replay(log), data).map((h) => h.wordId);

describe('situation-task qualification', () => {
  it('needs 3 lapses summed over both cards', () => {
    const log: AppEvent[] = [];
    const t = addLapses(log, 'a2-0001', 2, T0);
    expect(lapseCount(replay(log), 'a2-0001')).toBe(2);
    expect(ids(log)).toEqual([]);
    addLapses(log, 'a2-0001', 1, t + 1);
    expect(lapseCount(replay(log), 'a2-0001')).toBe(3);
    expect(ids(log)).toEqual(['a2-0001']);
  });

  it('agrees with lapseCount from progress.ts', () => {
    const log: AppEvent[] = [];
    addLapses(log, 'a2-0002', 4, T0);
    const state = replay(log);
    expect(lapseHistory(state).get('a2-0002')!.lapses).toBe(lapseCount(state, 'a2-0002'));
  });

  it('does not count Again on a card that was not in Review', () => {
    const log: AppEvent[] = [1, 2, 3, 4].map((i) => ev.review('a2-0003', 'no-en', 1, T0 + i));
    expect(lapseCount(replay(log), 'a2-0003')).toBe(0);
    expect(ids(log)).toEqual([]);
  });

  it('stops qualifying after a task and qualifies again only after 3 further lapses', () => {
    const log: AppEvent[] = [];
    let t = addLapses(log, 'a2-0001', 3, T0);
    expect(ids(log)).toEqual(['a2-0001']);
    log.push(sentencesWork('a2-0001', t + 1));
    expect(ids(log)).toEqual([]);
    t = addLapses(log, 'a2-0001', 2, t + 2);
    expect(ids(log)).toEqual([]);
    t = addLapses(log, 'a2-0001', 1, t + 1);
    expect(lapseCount(replay(log), 'a2-0001')).toBe(6);
    expect(ids(log)).toEqual(['a2-0001']);
  });

  it('measures "further" lapses from the count when the task was saved, even if saved late', () => {
    const log: AppEvent[] = [];
    let t = addLapses(log, 'a2-0001', 4, T0);
    log.push(sentencesWork('a2-0001', t + 1)); // saved at 4 lapses
    t = addLapses(log, 'a2-0001', 2, t + 2); // 6
    expect(ids(log)).toEqual([]);
    addLapses(log, 'a2-0001', 1, t + 1); // 7 = 4 + 3
    expect(ids(log)).toEqual(['a2-0001']);
  });

  it('leaves out words marked known and words not in the data', () => {
    const log: AppEvent[] = [];
    const t = addLapses(log, 'a2-0001', 3, T0);
    addLapses(log, 'zz-9999', 3, T0);
    expect(ids(log)).toEqual(['a2-0001']);
    log.push(ev.known('a2-0001', t + 1));
    expect(ids(log)).toEqual([]);
  });

  it('orders words by most lapses first', () => {
    const log: AppEvent[] = [];
    addLapses(log, 'a2-0001', 3, T0);
    addLapses(log, 'a2-0002', 5, T0);
    expect(ids(log)).toEqual(['a2-0002', 'a2-0001']);
  });
});

describe('lapse history on merged and out-of-order logs', () => {
  it('gives the same result whatever the insertion order, and with duplicates from a merge', () => {
    const log: AppEvent[] = [];
    let t = addLapses(log, 'a2-0001', 3, T0);
    log.push(sentencesWork('a2-0001', t + 1));
    t = addLapses(log, 'a2-0001', 3, t + 2);
    const expected = [...lapseHistory(replay(log)).values()];
    expect(expected).toEqual([{ wordId: 'a2-0001', lapses: 6, lapsesAtLastTask: 3 }]);
    const reversed = log.slice().reverse();
    expect([...lapseHistory(replay(reversed)).values()]).toEqual(expected);
    // Two devices' logs that overlap, merged by union (duplicates by id).
    const deviceA = log.slice(0, Math.ceil(log.length * 0.7));
    const deviceB = log.slice(Math.floor(log.length * 0.3));
    expect([...lapseHistory(replay([...deviceB, ...deviceA])).values()]).toEqual(expected);
  });

  it('uses the lapse count stored at save time when the saving device clock was behind', () => {
    const log: AppEvent[] = [];
    const t = addLapses(log, 'a2-0001', 3, T0);
    // Saved after the 3rd lapse, but with a clock 30 days behind: the event sorts before every lapse.
    log.push(
      makeWork('sentences', 'a2-0001', { wordId: 'a2-0001', situationIds: [], sentences: ['x'], lapses: 3 }, { id: 'late', ts: T0 - 30 * DAY, deviceId: 'slow' }),
    );
    expect(lapseHistory(replay(log)).get('a2-0001')!.lapsesAtLastTask).toBe(3);
    expect(ids(log)).toEqual([]);
    // Without the stored count (an old event), the replayed count (0) is used and the word is re-offered.
    const old = log.slice(0, -1);
    old.push(makeWork('sentences', 'a2-0001', { wordId: 'a2-0001', situationIds: [], sentences: ['x'] }, { id: 'old', ts: T0 - 30 * DAY, deviceId: 'slow' }));
    expect(ids(old)).toEqual(['a2-0001']);
    // The stored count never lowers the replayed one.
    const low = log.slice(0, -1);
    low.push(makeWork('sentences', 'a2-0001', { wordId: 'a2-0001', situationIds: [], sentences: ['x'], lapses: 1 }, { id: 'low', ts: t + 1, deviceId: 'd' }));
    expect(lapseHistory(replay(low)).get('a2-0001')!.lapsesAtLastTask).toBe(3);
  });
});

describe('daily limit', () => {
  it('offers at most 2 tasks per day, counting from local midnight', () => {
    const log: AppEvent[] = [];
    let t = 0;
    for (const id of ['a2-0001', 'a2-0002', 'a2-0003', 'a2-0004']) t = Math.max(t, addLapses(log, id, 3, T0));
    const day = new Date(t + DAY);
    day.setHours(9, 0, 0, 0);
    const morning = day.getTime();

    let tasks = sentenceTasks(replay(log), data, morning);
    expect(tasks.offered).toHaveLength(2);
    expect(tasks.waiting).toBe(2);

    log.push(sentencesWork(tasks.offered[0].wordId, morning + 1));
    tasks = sentenceTasks(replay(log), data, morning + 2);
    expect(tasks.doneToday).toBe(1);
    expect(tasks.offered).toHaveLength(1);

    log.push(sentencesWork(tasks.offered[0].wordId, morning + 3));
    tasks = sentenceTasks(replay(log), data, morning + 4);
    expect(tasks.offered).toHaveLength(0);
    expect(tasks.leftToday).toBe(0);
    expect(tasks.waiting).toBe(2);

    // Late the same evening: still today.
    const evening = new Date(morning);
    evening.setHours(23, 59, 0, 0);
    expect(sentenceTasks(replay(log), data, evening.getTime()).offered).toHaveLength(0);

    // Just after the next local midnight: two more.
    const next = new Date(morning);
    next.setDate(next.getDate() + 1);
    next.setHours(0, 0, 1, 0);
    expect(tasksDoneToday(replay(log), next.getTime())).toBe(0);
    expect(sentenceTasks(replay(log), data, next.getTime()).offered).toHaveLength(2);
  });
});

describe('situations and sentences', () => {
  it('picks the requested number of distinct situations, deterministically', () => {
    const a = pickSituations(data.situations, 3, seededRng(5));
    expect(a).toHaveLength(3);
    expect(new Set(a.map((s) => s.id)).size).toBe(3);
    expect(pickSituations(data.situations, 3, seededRng(5))).toEqual(a);
    expect(pickSituations(data.situations, 5, seededRng(5))).toHaveLength(5);
    expect(pickSituations(data.situations.slice(0, 2), 3, seededRng(5))).toHaveLength(2);
    expect(pickSituations([], 3, seededRng(5))).toEqual([]);
  });

  const word = (id: string): Word => data.wordsById.get(id)!;

  it('accepts the lemma or any listed form, as whole words, ignoring case', () => {
    const avtale = word('a2-0001');
    expect(sentenceUsesWord('Jeg har en avtale.', avtale)).toBe(true);
    expect(sentenceUsesWord('Avtalene var mange.', avtale)).toBe(true);
    expect(sentenceUsesWord('Jeg har et møte.', avtale)).toBe(false);
    expect(sentenceUsesWord('Vi avtalte det.', avtale)).toBe(false);
  });

  it('accepts a verb perfect participle without its auxiliary, and multi-word expressions', () => {
    const bestille = word('a2-0002');
    expect(acceptedForms(bestille)).toContain('bestilt');
    expect(sentenceUsesWord('Jeg hadde bestilt bord.', bestille)).toBe(true);
    const iStedetFor = word('a2-0005');
    expect(sentenceUsesWord('Jeg tar bussen i stedet for toget.', iStedetFor)).toBe(true);
    expect(sentenceUsesWord('Jeg tar bussen i stedet.', iStedetFor)).toBe(false);
  });

  it('ignores null forms', () => {
    const klaer = word('a2-0046');
    expect(acceptedForms(klaer).every((f) => f !== 'null')).toBe(true);
  });

  it('builds the payload with trimmed sentences', () => {
    const sits = data.situations.slice(0, 2);
    expect(sentencesPayload('a2-0001', sits, [' En avtale. ', 'To avtaler.'], 3)).toEqual({
      wordId: 'a2-0001',
      situationIds: ['sit-01', 'sit-02'],
      sentences: ['En avtale.', 'To avtaler.'],
      lapses: 3,
    });
  });
});
