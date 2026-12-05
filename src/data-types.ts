// Types for the data contract (docs/PROJECT_BRIEF.md, "Data contract")
// and for the event log ("Storage rules"). Shared by every work package.

// ---------------------------------------------------------------------------
// Word lists: data/levels/<level>.json
// ---------------------------------------------------------------------------

export type LevelId = 'a1' | 'a2' | 'b1' | 'b2';

export const LEVELS: readonly LevelId[] = ['a1', 'a2', 'b1', 'b2'];

export type PartOfSpeech =
  | 'noun'
  | 'verb'
  | 'adjective'
  | 'adverb'
  | 'preposition'
  | 'conjunction'
  | 'pronoun'
  | 'determiner'
  | 'interjection'
  | 'numeral'
  | 'expression';

/**
 * Noun gender. Nouns only. On a Word, gender is null for plural-only nouns
 * (klær, penger, foreldre); such nouns are shown without an article.
 */
export type Gender = 'en' | 'ei/en' | 'et';

/** A form value is null when the form does not exist (e.g. no plural of an uncountable noun). */
export type FormValue = string | null;

export interface NounForms {
  indefPl?: FormValue;
  defSg?: FormValue;
  defPl?: FormValue;
}

export interface VerbForms {
  present?: FormValue;
  past?: FormValue;
  /** Perfect stored with its auxiliary, e.g. "har skrevet". */
  perfect?: FormValue;
}

export interface AdjectiveForms {
  neuter?: FormValue;
  plural?: FormValue;
  /** Only when irregular. */
  comparative?: FormValue;
  /** Only when irregular. */
  superlative?: FormValue;
}

/**
 * Inflected forms by part of speech. Nouns: NounForms; verbs: VerbForms;
 * adjectives: AdjectiveForms; others: empty object. Keys may be absent
 * (A1 entries may omit forms) and values may be null (form does not exist).
 */
export type WordForms = NounForms & VerbForms & AdjectiveForms;

export interface Example {
  no: string;
  en: string;
}

/**
 * One word entry (one meaning). Entries of A2 and higher levels are complete
 * cards per the contract (sense, gender for nouns, forms, example all present).
 * A1 entries are only required to have id, order, lemma, pos and en; they may
 * omit forms, example and sense. Code must therefore treat those as optional.
 */
export interface Word {
  /** Permanent id, e.g. "a2-0001". */
  id: string;
  /** Fixed position in the level, 1-based. */
  order: number;
  lemma: string;
  pos: PartOfSpeech;
  /**
   * Short English disambiguator when a lemma has several entries, else null.
   * Absent means null.
   */
  sense?: string | null;
  /** Nouns only. null for plural-only nouns (no article shown). */
  gender?: Gender | null;
  forms?: WordForms;
  en: string;
  example?: Example | null;
  isExpression?: boolean;
}

export interface LevelFile {
  level: LevelId;
  version: number;
  words: Word[];
}

/** data/levels/function-words.json */
export interface FunctionWord {
  lemma: string;
  en: string;
  note: string;
}

export type FunctionWordsFile = FunctionWord[];

/** Words per block. Block 1 = orders 1 to 40; the last block may be shorter. */
export const BLOCK_SIZE = 40;

// ---------------------------------------------------------------------------
// Content: data/content/<level>/paragraphs.json, readings.json,
// data/content/situations.json
// ---------------------------------------------------------------------------

export interface Paragraph {
  /** e.g. "a2-b01-p1" */
  id: string;
  /** Block number (1-based). */
  block: number;
  /** Text with targets marked as [[wordId|surface form]]. */
  text: string;
  /** Word ids of the targets in this paragraph. */
  targets: string[];
}

export type ParagraphsFile = Paragraph[];

/**
 * data/content/<level>/confusables.json (optional): groups of near-synonym
 * word ids. Two words of one group are never blanked in the same gap-fill
 * attempt, and never one as a word-bank distractor for the other.
 */
export interface ConfusableGroup {
  /** Two or more word ids of the same level. */
  ids: string[];
  note?: string;
}

export type ConfusablesFile = ConfusableGroup[];

export interface Gloss {
  word: string;
  en: string;
}

export interface ReadingQuestion {
  /** Question in Norwegian. */
  q: string;
  options: string[];
  /** Index into options of the single correct answer. */
  answer: number;
}

export interface Reading {
  /** e.g. "a2-r01" */
  id: string;
  /** Unlocks when every word with order <= afterOrder is done. */
  afterOrder: number;
  title: string;
  text: string;
  glosses: Gloss[];
  questions: ReadingQuestion[];
}

export type ReadingsFile = Reading[];

export interface Situation {
  /** e.g. "sit-01" */
  id: string;
  no: string;
  en: string;
}

export type SituationsFile = Situation[];

// ---------------------------------------------------------------------------
// Event log (IndexedDB, append-only). Source of truth for all progress.
// ---------------------------------------------------------------------------

/** Card direction: recognition ("no-en") or production ("en-no"). */
export type Direction = 'no-en' | 'en-no';

/** FSRS rating: 1 Again, 2 Hard, 3 Good, 4 Easy. */
export type ReviewRating = 1 | 2 | 3 | 4;

interface EventBase {
  /** Unique event id (UUID). */
  id: string;
  /** Milliseconds since the Unix epoch. */
  ts: number;
  /** Id generated once per browser. */
  deviceId: string;
}

export interface ReviewEvent extends EventBase {
  type: 'review';
  wordId: string;
  direction: Direction;
  rating: ReviewRating;
  /** "card" for flashcards, "gap" for gap-fill answers. */
  source: 'card' | 'gap';
}

export interface KnownEvent extends EventBase {
  type: 'known';
  wordId: string;
}

/** Undo of a "known" mark. */
export interface UnknownEvent extends EventBase {
  type: 'unknown';
  wordId: string;
}

export type WorkKind = 'summary' | 'sentences' | 'gapfill';

export interface WorkEvent extends EventBase {
  type: 'work';
  kind: WorkKind;
  /** Paragraph id, reading id, or word id (for situation sentences). */
  itemId: string;
  /** Free-form JSON payload chosen by the exercise (WP4). */
  payload: unknown;
}

export interface SettingEvent extends EventBase {
  type: 'setting';
  key: string;
  value: unknown;
}

export type AppEvent = ReviewEvent | KnownEvent | UnknownEvent | WorkEvent | SettingEvent;

export type EventType = AppEvent['type'];

/**
 * An event of a type this version does not know (e.g. written by a newer
 * version of the app on another device). It is kept in the log, exported and
 * merged like any other event, and ignored by replay.
 */
export interface ForeignEvent extends EventBase {
  type: string;
  [key: string]: unknown;
}

/** Anything stored in the log: known events plus events of unknown types. */
export type LogEvent = AppEvent | ForeignEvent;

/** Shape of an exported log file (Settings > Export). */
export interface ExportFile {
  app: 'norwegian-vocabulary-trainer';
  exportedAt: number;
  events: LogEvent[];
}
