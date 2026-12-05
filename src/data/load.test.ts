import { describe, expect, it } from 'vitest';
import { buildAppData, cleanConfusables, fixtureAppData, fixtureFiles } from './load';

const level = (lvl: string, ids: string[]) => ({
  level: lvl,
  version: 1,
  words: ids.map((id, i) => ({ id, order: ids.length - i, lemma: id, pos: 'noun', sense: null, en: id })),
});

describe('buildAppData', () => {
  const fixtures = {
    'levels/a1.json': level('a1', ['a1-0001']),
    'levels/a2.json': level('a2', ['a2-0001', 'a2-0002']),
    'levels/function-words.json': [{ lemma: 'og', en: 'and', note: '' }],
    'content/a2/paragraphs.json': [{ id: 'fx-p', block: 1, text: '', targets: [] }],
    'content/a2/readings.json': [{ id: 'fx-r', afterOrder: 40, title: '', text: '', glosses: [], questions: [] }],
    'content/situations.json': [{ id: 'sit-01', no: '', en: '' }],
  };

  it('falls back to fixtures when no real data exists', () => {
    const d = buildAppData({}, fixtures);
    expect(d.levels.a2.source).toBe('fixture');
    expect(d.levels.a2.words.map((w) => w.order)).toEqual([1, 2]); // sorted by order
    expect(d.levels.b1.available).toBe(false);
    expect(d.paragraphs.a2[0].id).toBe('fx-p');
    expect(d.situations).toHaveLength(1);
    expect(d.usingFixtures).toBe(true);
  });

  it('prefers real files, per file', () => {
    const d = buildAppData({ 'levels/a2.json': level('a2', ['a2-0001', 'a2-0002', 'a2-0003']) }, fixtures);
    expect(d.levels.a2.source).toBe('data');
    expect(d.levels.a2.words).toHaveLength(3);
    expect(d.levels.a1.source).toBe('fixture');
    // Fixture content is not mixed with a real word list.
    expect(d.paragraphs.a2).toEqual([]);
    expect(d.readings.a2).toEqual([]);
    expect(d.wordLevel.get('a2-0003')).toBe('a2');
  });

  it('uses only real data when everything exists', () => {
    const real = { ...fixtures, 'levels/b1.json': { level: 'b1', version: 1, words: [] } };
    const d = buildAppData(real, {});
    expect(d.usingFixtures).toBe(false);
    expect(d.levels.b1.available).toBe(false); // empty list = coming later
  });
});

// Real data is checked by the WP2 and WP3 validators; this checks only our fixtures.
describe('fixture data', () => {
  const fx = buildAppData({}, fixtureFiles);

  it('has a full A2 block plus a short one, a few A1 words, function words and situations', () => {
    expect(fx.levels.a2.words.length).toBeGreaterThan(40);
    expect(fx.levels.a2.words.length).toBeLessThan(80);
    expect(fx.levels.a1.available).toBe(true);
    expect(fx.functionWords.length).toBeGreaterThan(0);
    expect(fx.situations).toHaveLength(5);
  });

  it('has unique ids and consecutive orders', () => {
    const words = fx.levels.a2.words;
    expect(new Set(words.map((w) => w.id)).size).toBe(words.length);
    words.forEach((w, i) => expect(w.order).toBe(i + 1));
  });

  it('paragraph markup matches targets, and block 1 is fully covered', () => {
    const ids = new Set(fx.levels.a2.words.map((w) => w.id));
    const covered = new Set<string>();
    for (const p of fx.paragraphs.a2) {
      for (const t of p.targets) expect(ids.has(t)).toBe(true);
      const marked = [...p.text.matchAll(/\[\[([^|\]]+)\|[^\]]+\]\]/g)].map((m) => m[1]);
      expect(new Set(marked)).toEqual(new Set(p.targets));
      p.targets.forEach((t) => covered.add(t));
    }
    for (const w of fx.levels.a2.words.filter((x) => x.order <= 40)) expect(covered.has(w.id)).toBe(true);
  });

  it('reading questions have a valid answer index', () => {
    expect(fx.readings.a2).toHaveLength(1);
    for (const q of fx.readings.a2[0].questions) expect(q.answer).toBeLessThan(q.options.length);
  });

  it('includes a plural-only noun and an uncountable noun with null values', () => {
    const klaer = fx.wordsById.get('a2-0046')!;
    expect(klaer.lemma).toBe('klær');
    expect(klaer.gender).toBeNull();
    expect(klaer.forms?.defSg).toBeNull();
    expect(klaer.forms?.indefPl).toBe('klær');
    const info = fx.wordsById.get('a2-0047')!;
    expect(info.lemma).toBe('informasjon');
    expect(info.gender).toBe('en');
    expect(info.forms?.indefPl).toBeNull();
    expect(info.forms?.defPl).toBeNull();
  });

  it('fixtureAppData uses only fixtures', () => {
    expect(fixtureAppData.levels.a2.source).toBe('fixture');
    expect(fixtureAppData.paragraphs.a2.length).toBeGreaterThan(0);
    expect(fixtureAppData.readings.a2.length).toBeGreaterThan(0);
  });

  it('includes a pair of entries told apart by sense', () => {
    const dyr = fx.levels.a2.words.filter((w) => w.lemma === 'dyr');
    expect(dyr.map((w) => w.sense).sort()).toEqual(['animal', 'expensive']);
  });
});

describe('confusables guard', () => {
  it('ignores a file that is not an array', () => {
    expect(cleanConfusables({ ids: ['a', 'b'] })).toEqual([]);
    expect(cleanConfusables('oops')).toEqual([]);
    expect(cleanConfusables(null)).toEqual([]);
  });

  it('drops malformed entries and keeps groups of two or more string ids', () => {
    const good = { ids: ['a2-0001', 'a2-0002'], note: 'x' };
    const value = [good, null, 'a2-0001', { ids: ['a2-0001'] }, { ids: ['a2-0001', 7] }, { ids: 'a2-0001,a2-0002' }, {}];
    expect(cleanConfusables(value)).toEqual([good]);
  });

  it('is applied when building data, so a bad file cannot crash the gap-fill', () => {
    const d = buildAppData({ ...fixtureFiles, 'content/a2/confusables.json': { broken: true } }, {});
    expect(d.confusables.a2).toEqual([]);
  });
});
