// Settings are stored as "setting" events; the latest value per key wins.

import { LEVELS, type LevelId } from '../data-types';
import type { ReplayState } from './replay';

export const SETTING_KEYS = {
  newPerDay: 'newPerDay',
  reviewCap: 'reviewCap',
  situationsCount: 'situationsCount',
  /** Level chosen after the placement check. Lower levels count as known. */
  startLevel: 'startLevel',
  /** Level section new words are taken from. */
  newWordsLevel: 'newWordsLevel',
  placementDone: 'placementDone',
} as const;

export const NEW_PER_DAY = { default: 10, min: 5, max: 20 };
export const REVIEW_CAP = { default: 60, min: 10, max: 500 };

export interface Settings {
  newPerDay: number;
  reviewCap: number;
  situationsCount: 3 | 5;
  startLevel: LevelId | null;
  newWordsLevel: LevelId | null;
  placementDone: boolean;
}

const clampInt = (v: unknown, lo: number, hi: number, dflt: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : dflt;

const asLevel = (v: unknown): LevelId | null =>
  typeof v === 'string' && (LEVELS as readonly string[]).includes(v) ? (v as LevelId) : null;

export function getSettings(state: ReplayState): Settings {
  const s = state.settings;
  const startLevel = asLevel(s.get(SETTING_KEYS.startLevel));
  return {
    newPerDay: clampInt(s.get(SETTING_KEYS.newPerDay), NEW_PER_DAY.min, NEW_PER_DAY.max, NEW_PER_DAY.default),
    reviewCap: clampInt(s.get(SETTING_KEYS.reviewCap), REVIEW_CAP.min, REVIEW_CAP.max, REVIEW_CAP.default),
    situationsCount: s.get(SETTING_KEYS.situationsCount) === 5 ? 5 : 3,
    startLevel,
    newWordsLevel: asLevel(s.get(SETTING_KEYS.newWordsLevel)) ?? startLevel,
    placementDone: s.get(SETTING_KEYS.placementDone) === true,
  };
}
