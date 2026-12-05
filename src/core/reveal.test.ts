import { describe, expect, it } from 'vitest';
import { activeRevealAt, type Reveal } from './reveal';

describe('activeRevealAt', () => {
  const r: Reveal = { cardId: 'a2-0002|no-en', at: 1000, eventCount: 5 };

  it('applies to the revealed card while the log is unchanged', () => {
    expect(activeRevealAt(r, 'a2-0002|no-en', 5)).toBe(1000);
  });

  it('is void when the card shown changes while revealed (e.g. Undo brings back another word)', () => {
    expect(activeRevealAt(r, 'a2-0001|no-en', 6)).toBeNull();
    expect(activeRevealAt(r, 'a2-0001|no-en', 5)).toBeNull();
    expect(activeRevealAt(r, 'a2-0002|en-no', 5)).toBeNull();
  });

  it('is void after any new event, even if the same card comes back (graded, then shown again)', () => {
    expect(activeRevealAt(r, 'a2-0002|no-en', 6)).toBeNull();
  });

  it('is void when nothing is shown or nothing was revealed', () => {
    expect(activeRevealAt(r, null, 5)).toBeNull();
    expect(activeRevealAt(null, 'a2-0002|no-en', 5)).toBeNull();
  });
});
