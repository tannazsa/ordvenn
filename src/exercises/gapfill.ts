// Gap-fill logic: block and paragraph status, gap selection, word bank and
// answer checking. Pure; randomness is injected.

import type { AppEvent, ConfusableGroup, LevelId, Paragraph, Word } from '../data-types';
import { makeReview, makeWork } from '../core/events';
import type { AppData } from '../data/load';
import { blockCount, isBlockComplete, isBlockMostlyKnown, isWordDone, lapseCount, wordsInBlock } from '../core/progress';
import type { ReplayState } from '../core/replay';
import { parseMarkup, type Segment } from './markup';
import { shuffle, weightedSample, type Rng } from './random';
import { isAnswerCorrect, normalizeAnswer } from './text';
import { asGapfill, workOf, type GapfillPayload } from './work';

/** Gaps per paragraph. */
export const GAPS_PER_PARAGRAPH = 5;
/** Extra (wrong) word-bank entries. */
export const BANK_DISTRACTORS = 2;
/** Levels that get a word bank. */
export const WORD_BANK_LEVELS: readonly LevelId[] = ['a1', 'a2'];

// ---------------------------------------------------------------------------
// Block and paragraph status
// ---------------------------------------------------------------------------

export type BlockStatus = 'locked' | 'unlocked' | 'optional';

export interface ParagraphInfo {
  paragraph: Paragraph;
  /** Number of saved attempts. */
  attempts: number;
  /** Score of the latest attempt, if any. */
  lastScore: { score: number; total: number } | null;
}

export interface BlockInfo {
  block: number;
  wordCount: number;
  /** Words of the block not yet done. */
  remaining: number;
  /**
   * locked: some words are not done yet; unlocked: every word is done;
   * optional: every word is done and more than half were marked known.
   */
  status: BlockStatus;
  paragraphs: ParagraphInfo[];
}

export function paragraphInfo(state: ReplayState, paragraph: Paragraph): ParagraphInfo {
  const attempts = workOf(state, 'gapfill', paragraph.id);
  const last = attempts.length ? asGapfill(attempts[attempts.length - 1].payload) : null;
  return {
    paragraph,
    attempts: attempts.length,
    lastScore: last ? { score: last.score, total: last.total ?? last.wordIds.length } : null,
  };
}

export function blockInfo(state: ReplayState, data: AppData, level: LevelId, block: number): BlockInfo {
  const words = wordsInBlock(data, level, block);
  const remaining = words.filter((w) => !isWordDone(state, data, w.id)).length;
  const complete = isBlockComplete(state, data, level, block);
  const status: BlockStatus = !complete ? 'locked' : isBlockMostlyKnown(state, data, level, block) ? 'optional' : 'unlocked';
  const paragraphs = data.paragraphs[level].filter((p) => p.block === block).map((p) => paragraphInfo(state, p));
  return { block, wordCount: words.length, remaining, status, paragraphs };
}

/** Status of every block of a level, block 1 first. */
export function blockInfos(state: ReplayState, data: AppData, level: LevelId): BlockInfo[] {
  const out: BlockInfo[] = [];
  for (let b = 1; b <= blockCount(data, level); b++) out.push(blockInfo(state, data, level, b));
  return out;
}

/** Paragraphs of an open block that have never been attempted. */
export function paragraphsToDo(info: BlockInfo): ParagraphInfo[] {
  return info.status === 'locked' ? [] : info.paragraphs.filter((p) => p.attempts === 0);
}

/** Finds a paragraph of a level by id. */
export function findParagraph(data: AppData, level: LevelId, paragraphId: string): Paragraph | undefined {
  return data.paragraphs[level].find((p) => p.id === paragraphId);
}

// ---------------------------------------------------------------------------
// Gap selection
// ---------------------------------------------------------------------------

/**
 * Failures per word: lapses (summed over both cards) plus every "Again"
 * rating in the log, from flashcards or gap-fill.
 */
export function failureCounts(state: ReplayState): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of state.reviews) {
    if (r.event.rating === 1) out.set(r.event.wordId, (out.get(r.event.wordId) ?? 0) + 1);
  }
  for (const wordId of [...out.keys()]) out.set(wordId, out.get(wordId)! + lapseCount(state, wordId));
  return out;
}

/** Selection weight of a word: 1 plus its failures, so words that fail more are picked more often. */
export function gapWeight(failures: Map<string, number>, wordId: string): number {
  return 1 + (failures.get(wordId) ?? 0);
}

/** For each word id in a confusable group, the other ids of its group(s). */
export function confusablePartners(groups: readonly ConfusableGroup[] | undefined): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const g of groups ?? []) {
    const ids = Array.isArray(g?.ids) ? g.ids.filter((x) => typeof x === 'string') : [];
    for (const a of ids) {
      for (const b of ids) {
        if (a === b) continue;
        if (!out.has(a)) out.set(a, new Set());
        out.get(a)!.add(b);
      }
    }
  }
  return out;
}

/**
 * Picks up to `n` distinct word ids from `candidates` at random, one draw at
 * a time, each weighted by gapWeight. A drawn word removes its confusable
 * partners from the pool, so two words of one group are never both chosen;
 * if that leaves fewer than `n` candidates, fewer are returned. Without
 * groups and with n or fewer candidates, all are returned.
 */
export function chooseGapWords(
  candidates: string[],
  failures: Map<string, number>,
  rng: Rng,
  n = GAPS_PER_PARAGRAPH,
  partners: Map<string, Set<string>> = new Map(),
): string[] {
  let pool = [...new Set(candidates)];
  if (pool.length <= n && !pool.some((id) => partners.has(id))) return pool;
  const out: string[] = [];
  while (out.length < n && pool.length > 0) {
    const [pick] = weightedSample(pool, (id) => gapWeight(failures, id), 1, rng);
    out.push(pick);
    const excluded = partners.get(pick);
    pool = pool.filter((id) => id !== pick && !excluded?.has(id));
  }
  return out;
}

export interface Gap {
  /** Index into GapExercise.segments of the blanked target. */
  segmentIndex: number;
  wordId: string;
  /** The correct answer: the surface form in the text. */
  answer: string;
  /** Base form for the word bank (the surface form when the word is not in the data). */
  lemma: string;
}

export interface BankItem {
  key: string;
  /** Base form inserted into the gap when tapped. */
  lemma: string;
  /** Text shown on the item; unique within a bank. */
  text: string;
}

export interface GapExercise {
  paragraph: Paragraph;
  segments: Segment[];
  /** Gaps in text order. */
  gaps: Gap[];
  /** Shuffled word bank, or null from B1 upwards. */
  bank: BankItem[] | null;
  /** True when the paragraph text has broken markup (shown as a note). */
  malformed: boolean;
  /**
   * Later occurrences of a blanked word: segment index -> index into gaps.
   * They are shown as non-editable blanks so the text does not give the answer away.
   */
  masked: Map<number, number>;
}

/**
 * Builds one gap-fill attempt: chooses the words to blank and the word bank.
 *
 * Candidates are the paragraph's `targets` that are marked in its text (all
 * marked words if `targets` is empty). Each chosen word is a gap at its
 * first marked occurrence (one gap, one review per word); its later
 * occurrences are masked and linked to that gap.
 */
export function buildGapExercise(
  paragraph: Paragraph,
  level: LevelId,
  data: AppData,
  failures: Map<string, number>,
  rng: Rng,
): GapExercise {
  const { segments, malformed } = parseMarkup(paragraph.text ?? '');
  const firstIndex = new Map<string, number>();
  segments.forEach((s, i) => {
    if (s.kind === 'target' && !firstIndex.has(s.wordId)) firstIndex.set(s.wordId, i);
  });
  const targets = Array.isArray(paragraph.targets) ? paragraph.targets : [];
  const candidates = targets.length ? targets.filter((id) => firstIndex.has(id)) : [...firstIndex.keys()];
  const partners = confusablePartners(data.confusables?.[level]);
  const chosen = new Set(chooseGapWords(candidates, failures, rng, GAPS_PER_PARAGRAPH, partners));

  const bank = WORD_BANK_LEVELS.includes(level)
    ? buildWordBank(gapsFor(segments, chosen, data), paragraph.block, level, data, rng, partners)
    : null;
  return assembleExercise(paragraph, segments, malformed, chosen, data, bank);
}

/** Gaps (text order) for the chosen word ids: each at the word's first marked occurrence. */
function gapsFor(segments: Segment[], chosen: Set<string>, data: AppData): Gap[] {
  const gaps: Gap[] = [];
  const seen = new Set<string>();
  segments.forEach((s, segmentIndex) => {
    if (s.kind !== 'target' || seen.has(s.wordId)) return;
    seen.add(s.wordId);
    if (!chosen.has(s.wordId)) return;
    gaps.push({ segmentIndex, wordId: s.wordId, answer: s.surface, lemma: data.wordsById.get(s.wordId)?.lemma ?? s.surface });
  });
  return gaps;
}

function assembleExercise(
  paragraph: Paragraph,
  segments: Segment[],
  malformed: boolean,
  chosen: Set<string>,
  data: AppData,
  bank: BankItem[] | null,
): GapExercise {
  const gaps = gapsFor(segments, chosen, data);
  const gapOfWord = new Map(gaps.map((g, i) => [g.wordId, i]));
  const masked = new Map<number, number>();
  segments.forEach((s, i) => {
    if (s.kind !== 'target') return;
    const gi = gapOfWord.get(s.wordId);
    if (gi !== undefined && gaps[gi].segmentIndex !== i) masked.set(i, gi);
  });
  return { paragraph, segments, gaps, bank, malformed, masked };
}

// ---------------------------------------------------------------------------
// Drafts (see drafts.ts): the chosen gaps, the word bank and the typed answers
// ---------------------------------------------------------------------------

export interface GapDraft {
  /** Blanked word ids, in text order. */
  wordIds: string[];
  bank: BankItem[] | null;
  answers: string[];
}

/** True when a restored attempt has typed input (only then is the restored notice shown). */
export function hasTypedInput(answers: string[]): boolean {
  return answers.some((a) => a.trim() !== '');
}

export function gapDraft(exercise: GapExercise, answers: string[]): GapDraft {
  return { wordIds: exercise.gaps.map((g) => g.wordId), bank: exercise.bank, answers };
}

/**
 * Rebuilds an attempt from a draft. Returns null (start afresh) when the draft
 * is malformed or no longer fits the paragraph, e.g. after a content update.
 */
export function restoreGapExercise(
  paragraph: Paragraph,
  level: LevelId,
  data: AppData,
  draft: unknown,
): { exercise: GapExercise; answers: string[] } | null {
  if (!draft || typeof draft !== 'object') return null;
  const d = draft as Record<string, unknown>;
  const isStrArr = (x: unknown): x is string[] => Array.isArray(x) && x.every((s) => typeof s === 'string');
  if (!isStrArr(d.wordIds) || !isStrArr(d.answers) || d.wordIds.length === 0) return null;
  const { segments, malformed } = parseMarkup(paragraph.text ?? '');
  const chosen = new Set(d.wordIds);
  const gaps = gapsFor(segments, chosen, data);
  if (gaps.length !== d.wordIds.length || gaps.some((g, i) => g.wordId !== (d.wordIds as string[])[i])) return null;
  if (d.answers.length !== gaps.length) return null;
  const wantsBank = WORD_BANK_LEVELS.includes(level);
  let bank: BankItem[] | null = null;
  if (wantsBank) {
    const ok =
      Array.isArray(d.bank) &&
      d.bank.every((b) => b && typeof b.key === 'string' && typeof b.lemma === 'string' && typeof b.text === 'string');
    if (!ok) return null;
    bank = d.bank as BankItem[];
  }
  return { exercise: assembleExercise(paragraph, segments, malformed, chosen, data, bank), answers: d.answers };
}

/**
 * Word bank: the base form of every gap's word plus BANK_DISTRACTORS other
 * words from the same block, shuffled. No two items show the same text:
 * a distractor never has the same base form as an answer or as another
 * distractor (nor is it in a confusable group with an answer), and answers
 * that share a base form are labelled with their part of speech (or sense).
 */
export function buildWordBank(
  gaps: Gap[],
  block: number,
  level: LevelId,
  data: AppData,
  rng: Rng,
  partners: Map<string, Set<string>> = confusablePartners(data.confusables?.[level]),
): BankItem[] {
  const norm = (s: string) => normalizeAnswer(s);
  const answerLemmas = new Set(gaps.map((g) => norm(g.lemma)));
  // Answers and their confusable partners are never distractors.
  const gapIds = new Set(gaps.flatMap((g) => [g.wordId, ...(partners.get(g.wordId) ?? [])]));
  const seen = new Set<string>();
  const pool: Word[] = [];
  for (const w of wordsInBlock(data, level, block)) {
    const key = norm(w.lemma);
    if (gapIds.has(w.id) || answerLemmas.has(key) || seen.has(key)) continue;
    seen.add(key);
    pool.push(w);
  }
  const distractors = shuffle(pool, rng).slice(0, BANK_DISTRACTORS);
  const items: BankItem[] = [
    ...bankTexts(gaps, data).map((text, i) => ({ key: `gap-${gaps[i].segmentIndex}`, lemma: gaps[i].lemma, text })),
    ...distractors.map((w) => ({ key: `extra-${w.id}`, lemma: w.lemma, text: w.lemma })),
  ];
  return shuffle(items, rng);
}

/**
 * Display text of each answer in the bank: its base form, plus a label when
 * several answers share that base form: the part of speech, or the sense
 * when that is not enough, or a number as a last resort.
 */
export function bankTexts(gaps: Gap[], data: AppData): string[] {
  const byLemma = new Map<string, number[]>();
  gaps.forEach((g, i) => {
    const k = normalizeAnswer(g.lemma);
    byLemma.set(k, [...(byLemma.get(k) ?? []), i]);
  });
  const texts = gaps.map((g) => g.lemma);
  for (const idx of byLemma.values()) {
    if (idx.length < 2) continue;
    const words = idx.map((i) => data.wordsById.get(gaps[i].wordId));
    const pos = words.map((w) => w?.pos ?? '');
    const sense = words.map((w) => w?.sense ?? '');
    const unique = (labels: string[]) => labels.every((l) => l) && new Set(labels).size === labels.length;
    const labels = unique(pos) ? pos : unique(sense) ? sense : idx.map((_, n) => String(n + 1));
    idx.forEach((i, n) => (texts[i] = `${gaps[i].lemma} (${labels[n]})`));
  }
  return texts;
}

// ---------------------------------------------------------------------------
// Checking
// ---------------------------------------------------------------------------

export interface GapResult {
  gap: Gap;
  given: string;
  correct: boolean;
}

/** Checks each gap against its surface form (case and surrounding spaces ignored). */
export function checkGaps(gaps: Gap[], answers: string[]): GapResult[] {
  return gaps.map((gap, i) => {
    const given = answers[i] ?? '';
    return { gap, given, correct: isAnswerCorrect(given, gap.answer) };
  });
}

/**
 * All events of one checked attempt, in order: one review per gap on the
 * word's recognition card (wrong = Again, right = Good, source "gap"), then
 * one "gapfill" work event. Timestamps are ts, ts+1, ... so replay keeps this order.
 */
export function gapCheckEvents(
  paragraphId: string,
  results: GapResult[],
  meta: { ts?: number; deviceId?: string } = {},
): AppEvent[] {
  const ts = meta.ts ?? Date.now();
  const at = (i: number) => ({ ts: ts + i, deviceId: meta.deviceId });
  const reviews = results.map((r, i) =>
    makeReview(r.gap.wordId, 'no-en', r.correct ? GAP_RIGHT : GAP_WRONG, 'gap', at(i)),
  );
  return [...reviews, makeWork('gapfill', paragraphId, gapfillPayload(paragraphId, results), at(results.length))];
}

/** Rating recorded for a right gap (Good) and a wrong one (Again). */
export const GAP_RIGHT = 3 as const;
export const GAP_WRONG = 1 as const;

/** Upper limit of the shared gap width, so one long answer does not widen every gap. */
export const MAX_GAP_WIDTH_CH = 12;

/**
 * Width in `ch` shared by every gap of an attempt: fits the longest answer,
 * capped at MAX_GAP_WIDTH_CH (a gap still grows as the learner types).
 */
export function gapWidthCh(gaps: Gap[]): number {
  return Math.min(MAX_GAP_WIDTH_CH, Math.max(5, ...gaps.map((g) => g.answer.length + 2)));
}

/** Payload of the "gapfill" work event for a checked attempt. */
export function gapfillPayload(paragraphId: string, results: GapResult[]): GapfillPayload {
  return {
    paragraphId,
    wordIds: results.map((r) => r.gap.wordId),
    answers: results.map((r) => r.given),
    correct: results.map((r) => r.correct),
    score: results.filter((r) => r.correct).length,
    total: results.length,
  };
}
