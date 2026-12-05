import { describe, expect, it } from 'vitest';
import type { AppEvent } from '../data-types';
import { fixtureAppData as data } from '../data/load';
import { makeWork } from '../core/events';
import { replay } from '../core/replay';
import { DAY, ev, makeData, MIN, T0 } from '../test/helpers';
import { blockInfos } from './gapfill';
import { exerciseOverview } from './overview';
import { questionResults, readingInfo, readingInfos, segmentGlosses } from './reading';
import { tokenize, wordCount, wordsOf } from './text';
import { latestSummary } from './work';
import { writingEntries } from './writing';

const reading = data.readings.a2[0]; // afterOrder 40
const words = data.levels.a2.words;

function learn(ids: string[]): AppEvent[] {
  return ids.flatMap((id, i) => [ev.review(id, 'no-en', 3, T0 + i), ev.review(id, 'no-en', 3, T0 + MIN + i)]);
}

let seq = 0;
const summary = (text: string, ts: number, readingId = reading.id) =>
  makeWork('summary', readingId, { readingId, text, questions: [] }, { id: `s-${++seq}`, ts, deviceId: 'd' });

describe('reading unlock', () => {
  it('is locked until every word up to afterOrder is done, with the count left', () => {
    const upTo = words.filter((w) => w.order <= reading.afterOrder);
    let info = readingInfo(replay([]), data, 'a2', reading);
    expect(info.unlocked).toBe(false);
    expect(info.remaining).toBe(upTo.length);

    info = readingInfo(replay(learn(upTo.slice(0, -1).map((w) => w.id))), data, 'a2', reading);
    expect(info.unlocked).toBe(false);
    expect(info.remaining).toBe(1);

    const log = [...learn(upTo.slice(0, -1).map((w) => w.id)), ev.known(upTo[upTo.length - 1].id, T0 + 5 * MIN)];
    info = readingInfo(replay(log), data, 'a2', reading);
    expect(info.unlocked).toBe(true);
    expect(info.remaining).toBe(0);
  });

  it('does not depend on words after afterOrder', () => {
    const upTo = words.filter((w) => w.order <= reading.afterOrder).map((w) => w.id);
    expect(readingInfos(replay(learn(upTo)), data, 'a2')[0].unlocked).toBe(true);
  });

  it('is empty for a level with words but no reading texts', () => {
    expect(readingInfos(replay([]), data, 'a1')).toEqual([]);
  });
});

describe('summaries', () => {
  it('latest summary wins, in timestamp order regardless of insertion order', () => {
    const log = [summary('Andre versjon.', T0 + 2 * MIN), summary('Første versjon.', T0 + MIN)];
    const latest = latestSummary(replay(log), reading.id);
    expect(latest?.summary.text).toBe('Andre versjon.');
    expect(readingInfo(replay(log), data, 'a2', reading).summary?.text).toBe('Andre versjon.');
    expect(latestSummary(replay([]), reading.id)).toBeNull();
  });

  it('skips a malformed payload', () => {
    const bad = makeWork('summary', reading.id, { nope: true }, { id: 's-bad', ts: T0 + 3 * MIN, deviceId: 'd' });
    expect(latestSummary(replay([summary('God.', T0), bad]), reading.id)?.summary.text).toBe('God.');
  });

  it('records question results', () => {
    expect(questionResults(reading, [0, 2, null])).toEqual([
      { chosen: 0, correct: true },
      { chosen: 2, correct: false },
      { chosen: null, correct: null },
    ]);
  });

  it('normalises to NFC before splitting words', () => {
    const decomposed = 'Hun ga\u030Ar hjem.'; // å written as a + combining ring
    expect(wordCount(decomposed)).toBe(3);
    expect(tokenize(decomposed).map((t) => t.text).join('')).toBe('Hun går hjem.');
    expect(wordsOf(decomposed)).toEqual(['hun', 'går', 'hjem']);
    const segs = segmentGlosses('Sm\u00F8rbr\u00F8d og bla\u030Abær.', [{ word: 'blåbær', en: 'blueberries' }]);
    expect(segs.filter((s) => s.gloss).map((s) => s.text)).toEqual(['blåbær']);
  });

  it('counts words', () => {
    expect(wordCount('')).toBe(0);
    expect(wordCount('  Anna er trøtt.  Hun sover i ti timer! ')).toBe(8);
    expect(wordCount("Ola's e-post")).toBe(2);
  });
});

describe('glosses', () => {
  it('marks glossed words as whole words, ignoring case', () => {
    const segs = segmentGlosses('Sjefen var sint. Sjefene også. Matpakken!', [
      { word: 'sjefen', en: 'the boss' },
      { word: 'matpakken', en: 'the packed lunch' },
    ]);
    expect(segs.filter((s) => s.gloss).map((s) => s.text)).toEqual(['Sjefen', 'Matpakken']);
    expect(segs.map((s) => s.text).join('')).toBe('Sjefen var sint. Sjefene også. Matpakken!');
  });

  it('matches multi-word glosses, preferring the longer one', () => {
    const segs = segmentGlosses('Det var på grunn av været.', [
      { word: 'grunn', en: 'reason' },
      { word: 'på grunn av', en: 'because of' },
    ]);
    expect(segs.filter((s) => s.gloss).map((s) => [s.text, s.gloss!.en])).toEqual([['på grunn av', 'because of']]);
  });

  it('copes with no glosses and with odd gloss entries', () => {
    expect(segmentGlosses('Hei.', [])).toEqual([{ text: 'Hei.' }]);
    expect(segmentGlosses('Hei.', [{ word: '', en: 'x' }, { word: '...', en: 'y' }])).toEqual([{ text: 'Hei.' }]);
  });

  it('finds the fixture glosses in the fixture text', () => {
    const glossed = segmentGlosses(reading.text, reading.glosses).filter((s) => s.gloss);
    expect(glossed.map((s) => s.text.toLowerCase()).sort()).toEqual(['matpakken', 'sjefen']);
  });
});

describe('my writing and home overview', () => {
  it('lists the latest summary per reading and every sentence set, newest first', () => {
    const log: AppEvent[] = [
      summary('Første.', T0 + MIN),
      makeWork('sentences', 'a2-0001', { wordId: 'a2-0001', situationIds: ['sit-01', 'sit-99'], sentences: ['En avtale.', 'To avtaler.'] }, { id: 'x1', ts: T0 + 2 * MIN, deviceId: 'd' }),
      summary('Andre.', T0 + 3 * MIN),
    ];
    const entries = writingEntries(replay(log), data);
    expect(entries.map((e) => e.kind)).toEqual(['summary', 'sentences']);
    const s = entries[0];
    expect(s.kind === 'summary' && s.text === 'Andre.' && s.versions === 2 && s.title === reading.title).toBe(true);
    const ss = entries[1];
    expect(ss.kind === 'sentences' && ss.lemma === 'avtale' && ss.items[0].situation !== null && ss.items[1].situation === null).toBe(
      true,
    );
  });

  it('copes with a level that has words but no content yet', () => {
    const bare = makeData({ a2: 45 });
    const all = bare.levels.a2.words.map((w) => ev.known(w.id, T0));
    const o = exerciseOverview(replay(all), bare, T0 + MIN);
    expect(o).toEqual({ gapBlocks: [], readings: [], sentenceTasks: 0, levelsWithContent: [], hasWriting: false });
    expect(blockInfos(replay(all), bare, 'a2').every((b) => b.paragraphs.length === 0)).toBe(true);
  });

  it('shows open blocks, unlocked readings and nothing when nothing is available', () => {
    const empty = exerciseOverview(replay([]), data, T0);
    expect(empty.gapBlocks).toEqual([]);
    expect(empty.readings).toEqual([]);
    expect(empty.sentenceTasks).toBe(0);
    expect(empty.levelsWithContent).toEqual(['a2']);

    const block1 = words.filter((w) => w.order <= 40).map((w) => w.id);
    const o = exerciseOverview(replay(learn(block1)), data, T0 + DAY);
    expect(o.gapBlocks).toEqual([{ level: 'a2', block: 1, toDo: 3 }]);
    expect(o.readings).toEqual([{ level: 'a2', count: 1 }]);
  });
});


describe('latest summary wins across devices', () => {
  const at = (id: string, text: string, ts: number) =>
    makeWork('summary', reading.id, { readingId: reading.id, text, questions: [] }, { id, ts, deviceId: id.slice(0, 1) });

  it('picks the latest by timestamp after merging two logs, in any order and with duplicates', () => {
    const a = [at('a1', 'A tidlig.', T0), at('a2', 'A sent.', T0 + 3 * MIN)];
    const b = [at('b1', 'B midt.', T0 + 2 * MIN), a[0]];
    for (const merged of [[...a, ...b], [...b, ...a], [...b, ...a].reverse()]) {
      expect(latestSummary(replay(merged), reading.id)?.summary.text).toBe('A sent.');
    }
  });

  it('breaks a timestamp tie by event id (the larger id wins), whatever the order', () => {
    const x = at('x-1', 'Fra x.', T0);
    const y = at('y-1', 'Fra y.', T0);
    expect(latestSummary(replay([x, y]), reading.id)?.summary.text).toBe('Fra y.');
    expect(latestSummary(replay([y, x]), reading.id)?.summary.text).toBe('Fra y.');
  });
});