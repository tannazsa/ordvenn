// Tests for the integration-test findings: locked-exercise wording (I2),
// drafts (I6), unique word-bank texts and punctuation after gaps (I7).
import { describe, expect, it } from 'vitest';
import type { LevelFile, Paragraph, Word } from '../data-types';
import { buildAppData, fixtureAppData as data } from '../data/load';
import { wordsStillToDo } from '../core/progress';
import { replay } from '../core/replay';
import { DAY, ev, MIN, T0 } from '../test/helpers';
import {
  asReadingDraft,
  asSentencesDraft,
  clearDraft,
  draftKey,
  loadDraft,
  memoryDraftStore,
  saveDraft,
} from './drafts';
import { bankTexts, buildGapExercise, buildWordBank, gapDraft, hasTypedInput, restoreGapExercise, type Gap } from './gapfill';
import { seededRng } from './random';
import { leadingPunct } from './text';
import { dueLabel, toDoSummary } from './todo';

describe('I2: still-to-do wording', () => {
  const now = new Date(2026, 0, 5, 15, 0).getTime();

  it('says today, tomorrow, in N days or not started yet, by local calendar day', () => {
    expect(dueLabel('new', now)).toBe('not started yet');
    expect(dueLabel(now - 3 * DAY, now)).toBe('today'); // overdue
    expect(dueLabel(new Date(2026, 0, 5, 23, 59).getTime(), now)).toBe('today');
    expect(dueLabel(new Date(2026, 0, 6, 0, 1).getTime(), now)).toBe('tomorrow');
    expect(dueLabel(new Date(2026, 0, 8, 9, 0).getTime(), now)).toBe('in 3 days');
    // Across a daylight-saving change (Europe: 29 March 2026).
    expect(dueLabel(new Date(2026, 2, 30, 1, 0).getTime(), new Date(2026, 2, 28, 23, 0).getTime())).toBe('in 2 days');
  });

  it('names the first few words with article and due label, then counts the rest', () => {
    const ids = data.levels.a2.words.slice(0, 40).map((w) => w.id);
    const log = [ev.review('a2-0003', 'no-en', 3, T0)]; // started once: due soon
    const items = wordsStillToDo(replay(log), data, ids);
    expect(items).toHaveLength(40);
    const s = toDoSummary(items, T0 + MIN, 3);
    expect(s.total).toBe(40);
    expect(s.more).toBe(37);
    expect(s.shown[0]).toEqual({ wordId: 'a2-0003', text: 'en billett', due: 'today' });
    expect(s.shown[1]).toEqual({ wordId: 'a2-0001', text: 'en avtale', due: 'not started yet' });
    expect(toDoSummary(items.slice(0, 2), T0, 3).more).toBe(0);
    expect(toDoSummary([], T0, 3)).toEqual({ shown: [], more: 0, total: 0 });
  });
});

describe('I6: drafts', () => {
  const p1 = data.paragraphs.a2[0];

  it('saves, restores and clears a gap-fill draft with the same gaps, bank and answers', () => {
    const store = memoryDraftStore();
    const key = draftKey('gapfill', p1.id);
    const ex = buildGapExercise(p1, 'a2', data, new Map(), seededRng(11));
    const answers = ['møte', '', 'x', '', ''];
    saveDraft(key, gapDraft(ex, answers), store);

    const restored = loadDraft(key, (d) => restoreGapExercise(p1, 'a2', data, d), store);
    expect(restored).not.toBeNull();
    expect(restored!.exercise.gaps).toEqual(ex.gaps);
    expect(restored!.exercise.bank).toEqual(ex.bank);
    expect([...restored!.exercise.masked]).toEqual([...ex.masked]);
    expect(restored!.answers).toEqual(answers);

    clearDraft(key, store);
    expect(store.size()).toBe(0);
    expect(loadDraft(key, (d) => restoreGapExercise(p1, 'a2', data, d), store)).toBeNull();
  });

  it('drops a gap-fill draft that no longer fits the paragraph, or is malformed', () => {
    const ex = buildGapExercise(p1, 'a2', data, new Map(), seededRng(11));
    const draft = gapDraft(ex, ex.gaps.map(() => ''));
    const changed: Paragraph = { ...p1, text: 'Helt ny tekst med en [[a2-0001|avtale]].' };
    expect(restoreGapExercise(changed, 'a2', data, draft)).toBeNull();
    expect(restoreGapExercise(p1, 'a2', data, { ...draft, answers: ['a'] })).toBeNull();
    expect(restoreGapExercise(p1, 'a2', data, { ...draft, bank: null })).toBeNull();
    expect(restoreGapExercise(p1, 'a2', data, 'nonsense')).toBeNull();
    const store = memoryDraftStore();
    store.setItem(draftKey('gapfill', p1.id), '{not json');
    expect(loadDraft(draftKey('gapfill', p1.id), (d) => d, store)).toBeNull();
  });

  it('keeps reading answers and summary text, and situation choices with sentences', () => {
    const store = memoryDraftStore();
    saveDraft(draftKey('reading', 'a2-r01'), { chosen: [0, null, 2], text: 'Anna er trøtt.' }, store);
    expect(loadDraft(draftKey('reading', 'a2-r01'), (d) => asReadingDraft(d, 3), store)).toEqual({
      chosen: [0, null, 2],
      text: 'Anna er trøtt.',
    });
    // The question count changed: start afresh.
    expect(loadDraft(draftKey('reading', 'a2-r01'), (d) => asReadingDraft(d, 2), store)).toBeNull();

    saveDraft(draftKey('sentences', 'a2-0001'), { situationIds: ['sit-01', 'sit-03'], sentences: ['En avtale.', ''] }, store);
    expect(loadDraft(draftKey('sentences', 'a2-0001'), asSentencesDraft, store)).toEqual({
      situationIds: ['sit-01', 'sit-03'],
      sentences: ['En avtale.', ''],
    });
    expect(asSentencesDraft({ situationIds: ['a'], sentences: [] })).toBeNull();
  });

  it('never touches the event log: a draft is not saved work', () => {
    const store = memoryDraftStore();
    saveDraft(draftKey('reading', 'a2-r01'), { chosen: [0], text: 'x' }, store);
    expect(replay([]).work).toEqual([]);
  });

  it('restores a draft without typed input silently (same gaps, no notice)', () => {
    const store = memoryDraftStore();
    const ex = buildGapExercise(p1, 'a2', data, new Map(), seededRng(12));
    saveDraft(draftKey('gapfill', p1.id), gapDraft(ex, ex.gaps.map(() => '')), store);
    const r = loadDraft(draftKey('gapfill', p1.id), (d) => restoreGapExercise(p1, 'a2', data, d), store)!;
    expect(r.exercise.gaps).toEqual(ex.gaps);
    expect(hasTypedInput(r.answers)).toBe(false);
    expect(hasTypedInput(['', '  ', ''])).toBe(false);
    expect(hasTypedInput(['', 'møte'])).toBe(true);
  });

  it('is a no-op without storage', () => {
    saveDraft('k', 1, null);
    clearDraft('k', null);
    expect(loadDraft('k', (d) => d, null)).toBeNull();
  });
});

describe('I7: word bank texts are unique', () => {
  // A level where two words share the lemma "avtale" (noun and verb), plus one more "avtale" noun sense.
  const words: Word[] = [
    { id: 't-0001', order: 1, lemma: 'avtale', pos: 'noun', sense: 'appointment', gender: 'en', forms: {}, en: 'appointment' },
    { id: 't-0002', order: 2, lemma: 'avtale', pos: 'verb', sense: null, forms: {}, en: 'to agree' },
    { id: 't-0003', order: 3, lemma: 'avtale', pos: 'noun', sense: 'agreement', gender: 'en', forms: {}, en: 'agreement' },
    ...['hus', 'bil', 'katt', 'hund', 'stol', 'bord'].map(
      (lemma, i): Word => ({ id: `t-${String(i + 4).padStart(4, '0')}`, order: i + 4, lemma, pos: 'noun', gender: 'en', forms: {}, en: lemma }),
    ),
    { id: 't-0010', order: 10, lemma: 'Hus', pos: 'noun', gender: 'et', forms: {}, en: 'house (dup)' },
  ];
  const file: LevelFile = { level: 'a2', version: 1, words };
  const d = buildAppData({ 'levels/a2.json': file }, {});
  const gap = (wordId: string, i: number): Gap => ({ segmentIndex: i, wordId, answer: 'x', lemma: d.wordsById.get(wordId)!.lemma });

  it('labels answers that share a base form with their part of speech, or sense when needed', () => {
    expect(bankTexts([gap('t-0001', 0), gap('t-0002', 2)], d)).toEqual(['avtale (noun)', 'avtale (verb)']);
    expect(bankTexts([gap('t-0001', 0), gap('t-0003', 2)], d)).toEqual(['avtale (appointment)', 'avtale (agreement)']);
    expect(bankTexts([gap('t-0001', 0), gap('t-0002', 2), gap('t-0003', 4)], d)).toEqual(['avtale (1)', 'avtale (2)', 'avtale (3)']);
    expect(bankTexts([gap('t-0001', 0), gap('t-0004', 2)], d)).toEqual(['avtale', 'hus']);
  });

  it('never shows the same text twice, and never draws a distractor sharing a base form', () => {
    for (let s = 0; s < 200; s++) {
      const bank = buildWordBank([gap('t-0001', 0), gap('t-0004', 2)], 1, 'a2', d, seededRng(s));
      const texts = bank.map((b) => b.text.toLowerCase());
      expect(new Set(texts).size).toBe(texts.length);
      const distractors = bank.filter((b) => b.key.startsWith('extra-')).map((b) => b.lemma.toLowerCase());
      expect(distractors).not.toContain('avtale'); // shares the answer's base form
      expect(distractors).not.toContain('hus'); // "Hus" also counts: same base form, ignoring case
    }
  });

  it('inserts the plain base form when a labelled item is tapped', () => {
    const bank = buildWordBank([gap('t-0001', 0), gap('t-0002', 2)], 1, 'a2', d, seededRng(1));
    const labelled = bank.filter((b) => b.key.startsWith('gap-'));
    expect(labelled.map((b) => b.lemma)).toEqual(['avtale', 'avtale']);
    expect(labelled.map((b) => b.text).sort()).toEqual(['avtale (noun)', 'avtale (verb)']);
  });
});

describe('I7: punctuation after a gap', () => {
  it('finds punctuation at the start of the following text', () => {
    expect(leadingPunct(', og så')).toBe(',');
    expect(leadingPunct('.» Etter')).toBe('.»');
    expect(leadingPunct('!')).toBe('!');
    expect(leadingPunct(' med')).toBe('');
    expect(leadingPunct('og')).toBe('');
    expect(leadingPunct('')).toBe('');
  });
});
