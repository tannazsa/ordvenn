// Random helpers with an injectable source, so exercise choices can be
// tested deterministically. `Rng` returns a number in [0, 1), like Math.random.

export type Rng = () => number;

/** Deterministic random source (mulberry32) for tests. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher-Yates shuffle; returns a new array. */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(rng() * (i + 1)));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Up to `n` distinct items picked uniformly at random. */
export function sample<T>(items: readonly T[], n: number, rng: Rng): T[] {
  return shuffle(items, rng).slice(0, Math.max(0, n));
}

/**
 * Up to `n` distinct items picked at random without replacement, each draw
 * with probability proportional to its weight among the items left.
 * Weights must be positive; non-positive or non-finite weights count as 1.
 * The result is in draw order.
 */
export function weightedSample<T>(items: readonly T[], weight: (item: T) => number, n: number, rng: Rng): T[] {
  const pool = items.map((item) => {
    const w = weight(item);
    return { item, w: Number.isFinite(w) && w > 0 ? w : 1 };
  });
  const out: T[] = [];
  while (out.length < n && pool.length > 0) {
    const total = pool.reduce((s, p) => s + p.w, 0);
    let r = rng() * total;
    let idx = pool.length - 1;
    for (let i = 0; i < pool.length; i++) {
      r -= pool[i].w;
      if (r < 0) {
        idx = i;
        break;
      }
    }
    out.push(pool[idx].item);
    pool.splice(idx, 1);
  }
  return out;
}
