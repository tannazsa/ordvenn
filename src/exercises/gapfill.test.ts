import { describe, expect, it } from 'vitest';
import type { AppEvent, Paragraph } from '../data-types';
import { fixtureAppData as data } from '../data/load';
import { makeWork } from '../core/events';
import { wordsInBlock } from '../core/progress';
import { replay } from '../core/replay';
import { ev, makeData, MIN, T0 } from '../test/helpers';
import {
  blockInfo,
  blockInfos,
  buildGapExercise,
  buildWordBank,
  checkGaps,
  chooseGapWords,
  confusablePartners,
  failureCounts,
  GAP_RIGHT,
  GAP_WRONG,
  gapCheckEvents,
  gapfillPayload,
  gapWidthCh,
  MAX_GAP_WIDTH_CH,
  paragraphsToDo,
} from './gapfill';
import { seededRng } from './random';
import { isAnswerCorrect } from './text';

const block1 = wordsInBlock(data, 'a2', 1);
const p1 = data.paragraphs.a2[0];

/** Two Good recognition reviews for each word: all done, none known. */
function learnAll(ids: string[], ts = T0): AppEvent[] {
  return ids.flatMap((id, i) => [ev.review(id, 'no-en', 3, ts + i), ev.review(id, 'no-en', 3, ts + i + MIN)]);
}

describe('answer checking', () => {
  it('ignores case and surrounding spaces only', () => {
    expect(isAnswerCorrect('  Avtalen ', 'avtalen')).toBe(true);
    expect(isAnswerCorrect('AVTALEN', 'avtalen')).toBe(true);
    expect(isAnswerCorrect('avtale', 'avtalen')).toBe(false);
    expect(isAnswerCorrect('', 'avtalen')).toBe(false);
    expect(isAnswerCorrect('i  stedet for', 'i stedet for')).toBe(false);
    expect(isAnswerCorrect('I stedet for', 'i stedet for')).toBe(true);
    expect(isAnswerCorrect('Været', 'været')).toBe(true);
  });

  it('treats precomposed and decomposed æ, ø, å as the same letters', () => {
    const decomposedA = 'a\u030A'; // a + combining ring = å
    expect(decomposedA).not.toBe('\u00E5');
    expect(isAnswerCorrect('g' + decomposedA, 'g\u00E5')).toBe(true);
    expect(isAnswerCorrect('G' + decomposedA + 'R', 'går')).toBe(true);
    // æ and ø have no decomposition: they stay distinct from look-alikes.
    expect(isAnswerCorrect('\u00E6re', 'ære')).toBe(true);
    expect(isAnswerCorrect('ae re', 'ære')).toBe(false);
    expect(isAnswerCorrect('o\u0338l', 'øl')).toBe(false);
    expect(isAnswerCorrect('\u00D8L', 'øl')).toBe(true);
  });

  it('checks each gap and builds the work payload', () => {
    const ex = buildGapExercise(p1, 'a2', data, new Map(), seededRng(1));
    const answers = ex.gaps.map((g, i) => (i === 0 ? 'feil' : ` ${g.answer.toUpperCase()} `));
    const res = checkGaps(ex.gaps, answers);
    expect(res.map((r) => r.correct)).toEqual([false, true, true, true, true]);
    const payload = gapfillPayload(p1.id, res);
    expect(payload).toEqual({
      paragraphId: p1.id,
      wordIds: ex.gaps.map((g) => g.wordId),
      answers,
      correct: [false, true, true, true, true],
      score: 4,
      total: 5,
    });
  });

  it('counts a missing answer as wrong', () => {
    const ex = buildGapExercise(p1, 'a2', data, new Map(), seededRng(1));
    expect(checkGaps(ex.gaps, []).every((r) => !r.correct)).toBe(true);
  });
});

describe('gap selection', () => {
  it('blanks 5 distinct targets in text order, using the surface form as the answer', () => {
    const ex = buildGapExercise(p1, 'a2', data, new Map(), seededRng(42));
    expect(ex.gaps).toHaveLength(5);
    expect(new Set(ex.gaps.map((g) => g.wordId)).size).toBe(5);
    const idx = ex.gaps.map((g) => g.segmentIndex);
    expect(idx).toEqual([...idx].sort((a, b) => a - b));
    for (const g of ex.gaps) {
      const seg = ex.segments[g.segmentIndex];
      expect(seg.kind === 'target' && seg.wordId === g.wordId && seg.surface === g.answer).toBe(true);
      expect(g.lemma).toBe(data.wordsById.get(g.wordId)!.lemma);
      expect(p1.targets).toContain(g.wordId);
    }
  });

  it('is deterministic for the same random source and varies with it', () => {
    const a = buildGapExercise(p1, 'a2', data, new Map(), seededRng(7));
    const b = buildGapExercise(p1, 'a2', data, new Map(), seededRng(7));
    expect(b.gaps).toEqual(a.gaps);
    expect(b.bank).toEqual(a.bank);
    const choices = new Set(
      Array.from({ length: 20 }, (_, s) => buildGapExercise(p1, 'a2', data, new Map(), seededRng(s)).gaps.map((g) => g.wordId).join()),
    );
    expect(choices.size).toBeGreaterThan(1);
  });

  it('blanks every target when a paragraph has fewer than 5', () => {
    const short: Paragraph = { id: 'x', block: 1, text: 'En [[a2-0001|avtale]] og en [[a2-0003|billett]].', targets: ['a2-0001', 'a2-0003'] };
    const ex = buildGapExercise(short, 'a2', data, new Map(), seededRng(1));
    expect(ex.gaps.map((g) => g.wordId)).toEqual(['a2-0001', 'a2-0003']);
  });

  it('makes one gap per word, masks its later occurrences and ignores targets not marked in the text', () => {
    const p: Paragraph = {
      id: 'x',
      block: 1,
      text: '[[a2-0001|Avtalen]] var kort. Jeg glemte [[a2-0001|avtalen]].',
      targets: ['a2-0001', 'a2-0099'],
    };
    const ex = buildGapExercise(p, 'a2', data, new Map(), seededRng(1));
    expect(ex.gaps).toEqual([{ segmentIndex: 0, wordId: 'a2-0001', answer: 'Avtalen', lemma: 'avtale' }]);
    // The second occurrence is masked and linked to gap 0, so the text does not give the answer away.
    expect([...ex.masked]).toEqual([[2, 0]]);
  });

  it('uses the marked words when targets is empty, and survives a paragraph with no markers', () => {
    const p: Paragraph = { id: 'x', block: 1, text: 'En [[a2-0001|avtale]].', targets: [] };
    expect(buildGapExercise(p, 'a2', data, new Map(), seededRng(1)).gaps).toHaveLength(1);
    const none = buildGapExercise({ id: 'y', block: 1, text: 'Ingen.', targets: [] }, 'a2', data, new Map(), seededRng(1));
    expect(none.gaps).toEqual([]);
  });

  it('favours words with more failures', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'];
    const failures = new Map([['j', 20]]);
    let withJ = 0;
    let withA = 0;
    const N = 2000;
    const rng = seededRng(123);
    for (let i = 0; i < N; i++) {
      const pick = chooseGapWords(ids, failures, rng, 5);
      expect(new Set(pick).size).toBe(5);
      if (pick.includes('j')) withJ++;
      if (pick.includes('a')) withA++;
    }
    // Uniform choice would include any word about half the time.
    expect(withJ / N).toBeGreaterThan(0.95);
    expect(withA / N).toBeLessThan(0.5);
  });

  it('chooses exactly by weight with a controlled random source', () => {
    // weights: a=1, b=1, c=8 (total 10). r=0.85 -> 8.5 falls in c's range.
    const failures = new Map([['c', 7]]);
    expect(chooseGapWords(['a', 'b', 'c'], failures, () => 0.85, 1)).toEqual(['c']);
    expect(chooseGapWords(['a', 'b', 'c'], failures, () => 0.05, 1)).toEqual(['a']);
    expect(chooseGapWords(['a', 'b', 'c'], failures, () => 0.15, 1)).toEqual(['b']);
  });

  it('counts failures from Again ratings and lapses in the log', () => {
    const log: AppEvent[] = [
      ev.review('a2-0001', 'no-en', 1, T0),
      ev.review('a2-0001', 'no-en', 1, T0 + MIN, 'gap'),
      ev.review('a2-0002', 'no-en', 3, T0),
      // Easy on a new card goes to Review; an Again then is a lapse (counted twice: Again + lapse).
      ev.review('a2-0003', 'no-en', 4, T0),
      ev.review('a2-0003', 'no-en', 1, T0 + 10 * 24 * 60 * MIN),
    ];
    const f = failureCounts(replay(log));
    expect(f.get('a2-0001')).toBe(2);
    expect(f.get('a2-0002')).toBeUndefined();
    expect(f.get('a2-0003')).toBe(2);
  });
});

describe('word bank', () => {
  it('has the 5 lemmas plus 2 distractors from the same block at A2', () => {
    const ex = buildGapExercise(p1, 'a2', data, new Map(), seededRng(3));
    expect(ex.bank).toHaveLength(7);
    const lemmas = ex.bank!.map((b) => b.lemma);
    for (const g of ex.gaps) expect(lemmas).toContain(g.lemma);
    const blockLemmas = new Set(block1.map((w) => w.lemma));
    for (const l of lemmas) expect(blockLemmas.has(l)).toBe(true);
    expect(new Set(ex.bank!.map((b) => b.key)).size).toBe(7);
    const answerLemmas = new Set(ex.gaps.map((g) => g.lemma));
    expect(lemmas.filter((l) => !answerLemmas.has(l))).toHaveLength(2);
  });

  it('is absent from B1 upwards', () => {
    expect(buildGapExercise(p1, 'b1', data, new Map(), seededRng(3)).bank).toBeNull();
  });
});

describe('block and paragraph status', () => {
  it('is locked with the number of words left', () => {
    const state = replay(learnAll(block1.slice(0, 30).map((w) => w.id)));
    const info = blockInfo(state, data, 'a2', 1);
    expect(info.status).toBe('locked');
    expect(info.remaining).toBe(10);
    expect(info.wordCount).toBe(40);
    expect(paragraphsToDo(info)).toEqual([]);
  });

  it('is unlocked when every word is done, and shows which paragraphs were attempted', () => {
    const log = learnAll(block1.map((w) => w.id));
    log.push(makeWork('gapfill', 'a2-b01-p2', { paragraphId: 'a2-b01-p2', wordIds: [], answers: [], correct: [], score: 3, total: 5 }, { id: 'w1', ts: T0 + 60 * MIN, deviceId: 'd' }));
    log.push(makeWork('gapfill', 'a2-b01-p2', { paragraphId: 'a2-b01-p2', wordIds: [], answers: [], correct: [], score: 5, total: 5 }, { id: 'w2', ts: T0 + 61 * MIN, deviceId: 'd' }));
    const info = blockInfo(replay(log), data, 'a2', 1);
    expect(info.status).toBe('unlocked');
    expect(info.remaining).toBe(0);
    expect(info.paragraphs.map((p) => [p.paragraph.id, p.attempts, p.lastScore?.score ?? null])).toEqual([
      ['a2-b01-p1', 0, null],
      ['a2-b01-p2', 2, 5],
      ['a2-b01-p3', 0, null],
    ]);
    expect(paragraphsToDo(info).map((p) => p.paragraph.id)).toEqual(['a2-b01-p1', 'a2-b01-p3']);
  });

  it('is optional when more than half the words are marked known (and the rest done)', () => {
    const known = block1.slice(0, 21).map((w, i) => ev.known(w.id, T0 + i));
    const rest = learnAll(block1.slice(21).map((w) => w.id), T0 + MIN);
    expect(blockInfo(replay([...known, ...rest]), data, 'a2', 1).status).toBe('optional');
    // Exactly half known is not "more than half".
    const half = block1.slice(0, 20).map((w, i) => ev.known(w.id, T0 + i));
    const rest2 = learnAll(block1.slice(20).map((w) => w.id), T0 + MIN);
    expect(blockInfo(replay([...half, ...rest2]), data, 'a2', 1).status).toBe('unlocked');
  });

  it('lists every block of the level, including one without paragraphs', () => {
    const infos = blockInfos(replay([]), data, 'a2');
    expect(infos.map((b) => b.block)).toEqual([1, 2]);
    expect(infos[1].paragraphs).toEqual([]);
    expect(infos[1].remaining).toBe(infos[1].wordCount);
  });
});

describe('saving a checked attempt', () => {
  it('turns results into one gap review per gap on the recognition card, then one work event', () => {
    const ex = buildGapExercise(p1, 'a2', data, new Map(), seededRng(9));
    const res = checkGaps(ex.gaps, ex.gaps.map((g, i) => (i % 2 ? g.answer : 'feil')));
    const events = gapCheckEvents(p1.id, res, { ts: 1000, deviceId: 'dev' });
    expect(events).toHaveLength(6);
    events.slice(0, 5).forEach((e, i) => {
      expect(e).toMatchObject({ type: 'review', wordId: ex.gaps[i].wordId, direction: 'no-en', source: 'gap', ts: 1000 + i, deviceId: 'dev' });
      expect(e.type === 'review' && e.rating).toBe(i % 2 ? GAP_RIGHT : GAP_WRONG);
    });
    expect(GAP_RIGHT).toBe(3);
    expect(GAP_WRONG).toBe(1);
    expect(events[5]).toMatchObject({ type: 'work', kind: 'gapfill', itemId: p1.id, ts: 1005, payload: gapfillPayload(p1.id, res) });
    expect(new Set(events.map((e) => e.id)).size).toBe(6);
    // Replaying them records the work after the reviews.
    const state = replay(events);
    expect(state.work).toHaveLength(1);
    expect(state.reviews.map((r) => r.event.source)).toEqual(['gap', 'gap', 'gap', 'gap', 'gap']);
  });
});

describe('gap width', () => {
  it('is the same for every gap, fits the longest answer and is capped at 12ch', () => {
    const ex = buildGapExercise(p1, 'a2', data, new Map(), seededRng(2));
    expect(gapWidthCh(ex.gaps)).toBe(Math.min(12, Math.max(5, ...ex.gaps.map((g) => g.answer.length + 2))));
    expect(gapWidthCh([{ segmentIndex: 0, wordId: 'x', answer: 'møte', lemma: 'møte' }])).toBe(6);
    expect(gapWidthCh([])).toBe(5);
    const long = 'arbeidsmiljølovgivningene'; // 25 characters
    expect(gapWidthCh([{ segmentIndex: 0, wordId: 'x', answer: long, lemma: long }])).toBe(MAX_GAP_WIDTH_CH);
    expect(MAX_GAP_WIDTH_CH).toBe(12);
  });
});
describe('confusable words', () => {
  // Fixture group: a2-0004 forsinket / a2-0039 sent, both targets of paragraph a2-b01-p1.
  const [A, B] = ['a2-0004', 'a2-0039'];

  it('loads the optional file per level; a missing file means no groups', () => {
    expect(data.confusables.a2).toEqual([expect.objectContaining({ ids: [A, B] })]);
    expect(data.confusables.a1).toEqual([]);
    expect(makeData({ a2: 45 }).confusables.a2).toEqual([]);
    expect(confusablePartners(undefined).size).toBe(0);
    expect([...confusablePartners([{ ids: ['x', 'y', 'z'] }]).get('x')!]).toEqual(['y', 'z']);
  });

  it('never blanks two words of one group in the same attempt, even when both are heavily weighted', () => {
    const failures = new Map([[A, 50], [B, 50]]);
    let withOne = 0;
    for (let s = 0; s < 300; s++) {
      const ids = buildGapExercise(p1, 'a2', data, failures, seededRng(s)).gaps.map((g) => g.wordId);
      expect(ids.includes(A) && ids.includes(B)).toBe(false);
      expect(ids).toHaveLength(5); // p1 has 14 targets, so 5 are still found
      if (ids.includes(A) || ids.includes(B)) withOne++;
    }
    expect(withOne).toBe(300); // the weighting still works: one of them is always drawn
  });

  it('continues from the remaining candidates after excluding a partner (controlled random source)', () => {
    const partners = confusablePartners([{ ids: ['a', 'b'] }]);
    // rng 0 always takes the first remaining candidate: a, then (b excluded) c.
    expect(chooseGapWords(['a', 'b', 'c'], new Map(), () => 0, 5, partners)).toEqual(['a', 'c']);
    // Without the group all three are used.
    expect(chooseGapWords(['a', 'b', 'c'], new Map(), () => 0, 5)).toEqual(['a', 'b', 'c']);
  });

  it('uses fewer than 5 gaps when the groups leave too few candidates', () => {
    const partners = confusablePartners([{ ids: ['a', 'b'] }, { ids: ['c', 'd', 'e'] }]);
    for (let s = 0; s < 50; s++) {
      const pick = chooseGapWords(['a', 'b', 'c', 'd', 'e', 'f'], new Map(), seededRng(s), 5, partners);
      expect(pick).toHaveLength(3); // one of a/b, one of c/d/e, and f
      expect(pick).toContain('f');
    }
    const p: Paragraph = { id: 'x', block: 1, text: 'Toget var [[a2-0004|forsinket]], og jeg kom [[a2-0039|sent]].', targets: [A, B] };
    for (let s = 0; s < 20; s++) expect(buildGapExercise(p, 'a2', data, new Map(), seededRng(s)).gaps).toHaveLength(1);
  });

  it('allows both words in one attempt for a level without confusables', () => {
    const p: Paragraph = { id: 'x', block: 1, text: 'Toget var [[a2-0004|forsinket]], og jeg kom [[a2-0039|sent]].', targets: [A, B] };
    const noGroups = { ...data, confusables: { ...data.confusables, a2: [] } };
    expect(buildGapExercise(p, 'a2', noGroups, new Map(), seededRng(1)).gaps).toHaveLength(2);
  });

  it('never offers a group partner of an answer as a word-bank distractor', () => {
    const gap = { segmentIndex: 0, wordId: A, answer: 'forsinket', lemma: 'forsinket' };
    const partnerLemma = data.wordsById.get(B)!.lemma;
    let seenWithoutGroups = 0;
    for (let s = 0; s < 300; s++) {
      const bank = buildWordBank([gap], 1, 'a2', data, seededRng(s)).map((b) => b.lemma);
      expect(bank).not.toContain(partnerLemma);
      expect(bank).toHaveLength(3);
      if (buildWordBank([gap], 1, 'a2', data, seededRng(s), new Map()).some((b) => b.lemma === partnerLemma)) seenWithoutGroups++;
    }
    expect(seenWithoutGroups).toBeGreaterThan(0); // without the group it would sometimes be drawn
  });
});