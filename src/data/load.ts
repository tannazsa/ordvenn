// Loads word lists and content at build time.
//
// Real data lives in data/levels/ (WP2) and data/content/ (WP3). Until a file
// exists there, the matching file from data/fixtures/ is used instead, so the
// app runs today and picks up real data later with no code change.
//
// import.meta.glob is used (not plain imports) because a plain import of a
// missing file fails the build; a glob simply matches nothing.

import {
  LEVELS,
  type ConfusableGroup,
  type FunctionWord,
  type LevelFile,
  type LevelId,
  type Paragraph,
  type Reading,
  type Situation,
  type Word,
} from '../data-types';

/** Raw JSON files keyed by path relative to the data folder, e.g. "levels/a2.json". */
export type RawFiles = Record<string, unknown>;

export type DataSource = 'data' | 'fixture' | 'none';

export interface LevelInfo {
  level: LevelId;
  /** Words sorted by order. Empty when the level has no data yet. */
  words: Word[];
  /** True when the level has at least one word. False shows as "coming later". */
  available: boolean;
  source: DataSource;
}

export interface AppData {
  levels: Record<LevelId, LevelInfo>;
  wordsById: Map<string, Word>;
  /** Level of each word id. */
  wordLevel: Map<string, LevelId>;
  functionWords: FunctionWord[];
  paragraphs: Record<LevelId, Paragraph[]>;
  readings: Record<LevelId, Reading[]>;
  /** Confusable word groups per level (optional file; empty when missing). */
  confusables: Record<LevelId, ConfusableGroup[]>;
  situations: Situation[];
  /** True when any part of the data still comes from data/fixtures/. */
  usingFixtures: boolean;
  /** Plain-English names of the parts still taken from data/fixtures/, e.g. "A2 words". */
  fixtureParts: string[];
}

function stripPrefix(files: Record<string, unknown>, prefix: string): RawFiles {
  const out: RawFiles = {};
  for (const [path, mod] of Object.entries(files)) {
    const i = path.indexOf(prefix);
    if (i >= 0) out[path.slice(i + prefix.length)] = mod;
  }
  return out;
}

function pick(real: RawFiles, fixtures: RawFiles, key: string): { value: unknown; source: DataSource } {
  if (real[key] !== undefined) return { value: real[key], source: 'data' };
  if (fixtures[key] !== undefined) return { value: fixtures[key], source: 'fixture' };
  return { value: undefined, source: 'none' };
}

/**
 * Keeps only well-formed confusable groups: the file must be an array, and
 * each entry an object with an `ids` array of at least two strings.
 */
export function cleanConfusables(value: unknown): ConfusableGroup[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (g): g is ConfusableGroup =>
      !!g &&
      typeof g === 'object' &&
      Array.isArray((g as ConfusableGroup).ids) &&
      (g as ConfusableGroup).ids.length >= 2 &&
      (g as ConfusableGroup).ids.every((id) => typeof id === 'string'),
  );
}

/**
 * Pure: builds AppData from two sets of raw files (real and fixtures).
 * Keys are paths relative to the data folder: "levels/a2.json",
 * "levels/function-words.json", "content/a2/paragraphs.json",
 * "content/a2/readings.json", "content/a2/confusables.json" (optional),
 * "content/situations.json".
 *
 * Paragraphs and readings fall back to fixtures only when that level's word
 * list also comes from fixtures, so fixture content never points at real
 * word ids it was not written for.
 */
export function buildAppData(real: RawFiles, fixtures: RawFiles): AppData {
  const levels = {} as Record<LevelId, LevelInfo>;
  const paragraphs = {} as Record<LevelId, Paragraph[]>;
  const readings = {} as Record<LevelId, Reading[]>;
  const confusables = {} as Record<LevelId, ConfusableGroup[]>;
  const wordsById = new Map<string, Word>();
  const wordLevel = new Map<string, LevelId>();
  const fixtureParts: string[] = [];

  for (const level of LEVELS) {
    const { value, source } = pick(real, fixtures, `levels/${level}.json`);
    const file = value as LevelFile | undefined;
    const words = [...(file?.words ?? [])].sort((a, b) => a.order - b.order);
    const available = words.length > 0;
    levels[level] = { level, words, available, source: available ? source : 'none' };
    const name = level.toUpperCase();
    if (available && source === 'fixture') fixtureParts.push(`${name} words`);
    for (const w of words) {
      wordsById.set(w.id, w);
      wordLevel.set(w.id, level);
    }

    const contentFrom = (fileName: string, label: string): unknown[] => {
      const key = `content/${level}/${fileName}`;
      if (real[key] !== undefined) return real[key] as unknown[];
      if (source === 'fixture' && fixtures[key] !== undefined) {
        fixtureParts.push(`${name} ${label}`);
        return fixtures[key] as unknown[];
      }
      return [];
    };
    paragraphs[level] = contentFrom('paragraphs.json', 'paragraphs') as Paragraph[];
    readings[level] = (contentFrom('readings.json', 'reading texts') as Reading[])
      .slice()
      .sort((a, b) => a.afterOrder - b.afterOrder);
    confusables[level] = cleanConfusables(contentFrom('confusables.json', 'confusable words'));
  }

  const fw = pick(real, fixtures, 'levels/function-words.json');
  const sit = pick(real, fixtures, 'content/situations.json');
  if (fw.source === 'fixture') fixtureParts.push('function words');
  if (sit.source === 'fixture') fixtureParts.push('situations');

  return {
    levels,
    wordsById,
    wordLevel,
    functionWords: (fw.value as FunctionWord[] | undefined) ?? [],
    paragraphs,
    readings,
    confusables,
    situations: (sit.value as Situation[] | undefined) ?? [],
    usingFixtures: fixtureParts.length > 0,
    fixtureParts,
  };
}

const realFiles = stripPrefix(
  {
    ...import.meta.glob('/data/levels/*.json', { eager: true, import: 'default' }),
    ...import.meta.glob('/data/content/**/*.json', { eager: true, import: 'default' }),
  },
  '/data/',
);

/** Raw fixture files (exported for tests). */
export const fixtureFiles = stripPrefix(
  import.meta.glob('/data/fixtures/**/*.json', { eager: true, import: 'default' }),
  '/data/fixtures/',
);

/**
 * Fixture data only, ignoring data/levels/ and data/content/. Tests that need
 * the fixture paragraphs/readings (e.g. WP4's exercise tests) can import this.
 */
export const fixtureAppData: AppData = buildAppData({}, fixtureFiles);

/**
 * True when the app is started with `npm run dev:fixtures` (Vite mode
 * "fixtures"): the app then uses only data/fixtures/, so exercise screens can
 * be developed before real content exists.
 */
export const FORCE_FIXTURES = import.meta.env.MODE === 'fixtures';

/** The app's data, loaded once at build time. */
export const appData: AppData = FORCE_FIXTURES ? fixtureAppData : buildAppData(realFiles, fixtureFiles);
