import { describe, expect, it } from 'vitest';
import { buildPlacementItems, displayLemma, scorePlacement } from './placement';
import { makeData } from '../test/helpers';

const data = makeData({ a1: 60, a2: 60 });

describe('placement check', () => {
  it('builds about 30 items from the level and the one below, with non-words', () => {
    const items = buildPlacementItems(data, 'a2', () => 0.3);
    expect(items.length).toBeGreaterThanOrEqual(28);
    expect(items.length).toBeLessThanOrEqual(32);
    expect(items.some((i) => i.kind === 'word' && i.level === 'a1')).toBe(true);
    expect(items.some((i) => i.kind === 'word' && i.level === 'a2')).toBe(true);
    expect(items.filter((i) => i.kind === 'nonword').length).toBe(5);
  });

  it('suggests the chosen level when it is partly known', () => {
    const items = buildPlacementItems(data, 'a2', Math.random);
    let a2Yes = 0;
    const answers = items.map((i) => (i.kind === 'word' && (i.level === 'a1' || a2Yes++ % 2 === 0)));
    expect(scorePlacement(data, 'a2', items, answers).suggested).toBe('a2');
  });

  it('suggests the level below when it is not known', () => {
    const items = buildPlacementItems(data, 'a2', Math.random);
    const answers = items.map(() => false);
    expect(scorePlacement(data, 'a2', items, answers).suggested).toBe('a1');
  });

  it('suggests the level above when the chosen one is known and the next has data', () => {
    const items = buildPlacementItems(data, 'a1', Math.random);
    const answers = items.map((i) => i.kind === 'word');
    expect(scorePlacement(data, 'a1', items, answers).suggested).toBe('a2');
  });

  it('corrects for guessing: saying yes to everything does not move up', () => {
    const items = buildPlacementItems(data, 'a1', Math.random);
    const r = scorePlacement(data, 'a1', items, items.map(() => true));
    expect(r.falseAlarmRate).toBe(1);
    expect(r.suggested).toBe('a1');
  });
});

describe('displayLemma', () => {
  const base = { id: 'x', order: 1, sense: null, en: 'x' } as const;
  it('shows nouns with their article', () => {
    expect(displayLemma({ ...base, lemma: 'avtale', pos: 'noun', gender: 'en' })).toBe('en avtale');
    expect(displayLemma({ ...base, lemma: 'regning', pos: 'noun', gender: 'ei/en' })).toBe('ei/en regning');
    expect(displayLemma({ ...base, lemma: 'møte', pos: 'noun', gender: 'et' })).toBe('et møte');
  });
  it('shows no article for plural-only nouns (gender null) or other parts of speech', () => {
    expect(displayLemma({ ...base, lemma: 'klær', pos: 'noun', gender: null })).toBe('klær');
    expect(displayLemma({ ...base, lemma: 'penger', pos: 'noun' })).toBe('penger');
    expect(displayLemma({ ...base, lemma: 'glemme', pos: 'verb' })).toBe('glemme');
  });
});
