// First-visit placement check: a yes/no "Do you know this word?" test of
// about 30 items from the chosen level and the one below, with a few
// invented non-words to detect guessing. Pure; randomness is passed in.

import { LEVELS, type LevelId, type Word } from '../data-types';
import type { AppData } from '../data/load';

export const PLACEMENT_REAL_WORDS = 25;

/**
 * Invented, Norwegian-looking non-words, shown exactly like real words:
 * noun-like ones with an article (as displayLemma shows real nouns), all
 * others bare (real verbs are shown without "å").
 */
export const NON_WORDS = ['en flobbe', 'tvangle', 'et brøkel', 'skvimre', 'en dravle', 'plokkete'];
export const PLACEMENT_NON_WORDS = 5;

export type PlacementItem =
  | { kind: 'word'; level: LevelId; wordId: string; text: string }
  | { kind: 'nonword'; text: string };

/** Front-of-card text: nouns with their article ("en avtale"). */
export function displayLemma(word: Word): string {
  return word.pos === 'noun' && word.gender ? `${word.gender} ${word.lemma}` : word.lemma;
}

function shuffle<T>(arr: T[], rng: () => number): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function levelBelow(level: LevelId): LevelId | null {
  const i = LEVELS.indexOf(level);
  return i > 0 ? LEVELS[i - 1] : null;
}

/** Builds the shuffled list of check items for a chosen level. */
export function buildPlacementItems(data: AppData, level: LevelId, rng: () => number = Math.random): PlacementItem[] {
  const below = levelBelow(level);
  const pools: LevelId[] = [level];
  if (below && data.levels[below].available) pools.push(below);

  const items: PlacementItem[] = [];
  const perPool = Math.ceil(PLACEMENT_REAL_WORDS / pools.length);
  for (const l of pools) {
    for (const w of shuffle(data.levels[l].words, rng).slice(0, perPool)) {
      items.push({ kind: 'word', level: l, wordId: w.id, text: displayLemma(w) });
    }
  }
  for (const text of shuffle(NON_WORDS, rng).slice(0, PLACEMENT_NON_WORDS)) items.push({ kind: 'nonword', text });
  return shuffle(items, rng);
}

export interface PlacementResult {
  /** Share of "yes" answers on non-words. */
  falseAlarmRate: number;
  /** Guess-corrected share of known words, per level tested. */
  scores: Partial<Record<LevelId, number>>;
  suggested: LevelId;
}

/** Score above which the next level up is suggested. */
export const MOVE_UP_SCORE = 0.85;
/** Score of the level below under which that lower level is suggested. */
export const MOVE_DOWN_SCORE = 0.6;

/**
 * Scores the answers (answers[i] = "yes" for items[i]) and suggests a
 * starting level among the levels that have data. The learner confirms.
 */
export function scorePlacement(
  data: AppData,
  level: LevelId,
  items: PlacementItem[],
  answers: boolean[],
): PlacementResult {
  let nonWords = 0;
  let falseYes = 0;
  const tally: Partial<Record<LevelId, { yes: number; n: number }>> = {};
  items.forEach((item, i) => {
    const yes = answers[i] === true;
    if (item.kind === 'nonword') {
      nonWords++;
      if (yes) falseYes++;
    } else {
      const t = (tally[item.level] ??= { yes: 0, n: 0 });
      t.n++;
      if (yes) t.yes++;
    }
  });
  const fa = nonWords ? falseYes / nonWords : 0;
  const scores: Partial<Record<LevelId, number>> = {};
  for (const [l, t] of Object.entries(tally) as [LevelId, { yes: number; n: number }][]) {
    const hit = t.yes / t.n;
    scores[l] = fa >= 1 ? 0 : Math.max(0, (hit - fa) / (1 - fa));
  }

  let suggested = level;
  const below = levelBelow(level);
  const above = LEVELS[LEVELS.indexOf(level) + 1] as LevelId | undefined;
  if (below && scores[below] !== undefined && scores[below]! < MOVE_DOWN_SCORE) {
    suggested = below;
  } else if ((scores[level] ?? 0) >= MOVE_UP_SCORE && above && data.levels[above].available) {
    suggested = above;
  }
  return { falseAlarmRate: fa, scores, suggested };
}
