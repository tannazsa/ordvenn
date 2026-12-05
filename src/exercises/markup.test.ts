import { describe, expect, it } from 'vitest';
import { fixtureAppData } from '../data/load';
import { parseMarkup, plainText } from './markup';

describe('parseMarkup', () => {
  it('splits text and targets', () => {
    const r = parseMarkup('Jeg har en [[a2-0001|avtale]] med [[a2-0006|kollegaen]] min.');
    expect(r.malformed).toBe(false);
    expect(r.segments).toEqual([
      { kind: 'text', text: 'Jeg har en ' },
      { kind: 'target', wordId: 'a2-0001', surface: 'avtale' },
      { kind: 'text', text: ' med ' },
      { kind: 'target', wordId: 'a2-0006', surface: 'kollegaen' },
      { kind: 'text', text: ' min.' },
    ]);
  });

  it('handles targets at the start and end, multi-word surfaces and spaces inside the marker', () => {
    const r = parseMarkup('[[a2-0010|Plutselig]] tok jeg bussen [[ a2-0005 | i stedet for ]]');
    expect(r.segments).toEqual([
      { kind: 'target', wordId: 'a2-0010', surface: 'Plutselig' },
      { kind: 'text', text: ' tok jeg bussen ' },
      { kind: 'target', wordId: 'a2-0005', surface: 'i stedet for' },
    ]);
  });

  it('returns plain text with no markers', () => {
    expect(parseMarkup('Bare tekst.')).toEqual({ segments: [{ kind: 'text', text: 'Bare tekst.' }], malformed: false });
    expect(parseMarkup('')).toEqual({ segments: [], malformed: false });
  });

  it.each([
    ['missing pipe', 'En [[a2-0001 avtale]] her.'],
    ['empty surface', 'En [[a2-0001|]] her.'],
    ['empty id', 'En [[|avtale]] her.'],
    ['unclosed marker', 'En [[a2-0001|avtale her.'],
    ['stray closing brackets', 'En avtale]] her.'],
    ['extra pipe', 'En [[a2-0001|avt|ale]] her.'],
  ])('keeps malformed markup (%s) as text and flags it', (_, text) => {
    const r = parseMarkup(text);
    expect(r.malformed).toBe(true);
    expect(r.segments.every((s) => s.kind === 'text')).toBe(true);
    expect(r.segments.map((s) => (s.kind === 'text' ? s.text : '')).join('')).toBe(text);
  });

  it('still parses good markers next to a broken one', () => {
    const r = parseMarkup('[[a2-0001|avtale]] og [[a2-0002|]] og [[a2-0003|billett]]');
    expect(r.malformed).toBe(true);
    expect(r.segments.filter((s) => s.kind === 'target').map((s) => (s.kind === 'target' ? s.wordId : ''))).toEqual([
      'a2-0001',
      'a2-0003',
    ]);
  });

  it('parses every fixture paragraph and finds all its targets', () => {
    for (const p of fixtureAppData.paragraphs.a2) {
      const r = parseMarkup(p.text);
      expect(r.malformed).toBe(false);
      const ids = r.segments.flatMap((s) => (s.kind === 'target' ? [s.wordId] : []));
      expect(new Set(ids)).toEqual(new Set(p.targets));
    }
  });
});

describe('plainText', () => {
  it('replaces markers by their surface forms', () => {
    expect(plainText('En [[a2-0001|avtale]] i dag.')).toBe('En avtale i dag.');
  });
});
