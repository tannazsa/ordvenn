// Pure progress queries used by the home screen and by the exercises (WP4).
// All take the replayed state and the loaded data.

import { State } from 'ts-fsrs';
import { BLOCK_SIZE, LEVELS, type LevelId, type Word } from '../data-types';
import type { AppData } from '../data/load';
import { cardKey, type ReplayState } from './replay';
import { getSettings } from './settings';

/** Recognition card must be graded Good or Easy this many times for a word to be done. */
export const DONE_GOOD_COUNT = 2;

/**
 * Whether a word counts as known. An explicit "known"/"unknown" mark wins;
 * otherwise words in levels below the starting level are known.
 */
export function isKnown(state: ReplayState, data: AppData, wordId: string): boolean {
  const mark = state.knownMarks.get(wordId);
  if (mark !== undefined) return mark;
  const start = getSettings(state).startLevel;
  const level = data.wordLevel.get(wordId);
  if (!start || !level) return false;
  return LEVELS.indexOf(level) < LEVELS.indexOf(start);
}

/**
 * A word is done when it is known, or its recognition card has been graded
 * Good or Easy at least twice, or that card has reached FSRS state Review
 * (a card in Relearning has been in Review before, so it counts too).
 */
export function isWordDone(state: ReplayState, data: AppData, wordId: string): boolean {
  if (isKnown(state, data, wordId)) return true;
  const cs = state.cards.get(cardKey(wordId, 'no-en'));
  if (!cs) return false;
  return (
    cs.goodCount >= DONE_GOOD_COUNT || cs.card.state === State.Review || cs.card.state === State.Relearning
  );
}

export interface WordToDo {
  word: Word;
  /** When the recognition card is next due (ms; may be in the past = due now), or "new" if never studied. */
  nextDue: number | 'new';
}

/**
 * For a list of word ids, the words that are not done yet, each with when its
 * recognition card is next due, so a locked exercise can name them. Sorted:
 * soonest due first, never-studied words last (in level order). Ids not in
 * the data are skipped.
 */
export function wordsStillToDo(state: ReplayState, data: AppData, wordIds: string[]): WordToDo[] {
  const out: WordToDo[] = [];
  for (const id of wordIds) {
    const word = data.wordsById.get(id);
    if (!word || isWordDone(state, data, id)) continue;
    const cs = state.cards.get(cardKey(id, 'no-en'));
    out.push({ word, nextDue: cs ? cs.card.due.getTime() : 'new' });
  }
  return out.sort((a, b) => {
    if (a.nextDue === 'new' || b.nextDue === 'new') {
      if (a.nextDue === b.nextDue) return a.word.order - b.word.order;
      return a.nextDue === 'new' ? 1 : -1;
    }
    return a.nextDue - b.nextDue || a.word.order - b.word.order;
  });
}

/** Ids of all done words in a level (or in all levels when level is omitted). */
export function doneWordIds(state: ReplayState, data: AppData, level?: LevelId): Set<string> {
  const out = new Set<string>();
  const levels = level ? [level] : LEVELS;
  for (const l of levels) for (const w of data.levels[l].words) if (isWordDone(state, data, w.id)) out.add(w.id);
  return out;
}

/** Block number (1-based) of a word: block 1 = orders 1 to 40. */
export function blockOf(word: Pick<Word, 'order'>): number {
  return Math.floor((word.order - 1) / BLOCK_SIZE) + 1;
}

/** Number of blocks in a level. */
export function blockCount(data: AppData, level: LevelId): number {
  const words = data.levels[level].words;
  return words.length ? blockOf(words[words.length - 1]) : 0;
}

/** Words of one block, sorted by order. */
export function wordsInBlock(data: AppData, level: LevelId, block: number): Word[] {
  return data.levels[level].words.filter((w) => blockOf(w) === block);
}

/** True when every word of the block is done. */
export function isBlockComplete(state: ReplayState, data: AppData, level: LevelId, block: number): boolean {
  const words = wordsInBlock(data, level, block);
  return words.length > 0 && words.every((w) => isWordDone(state, data, w.id));
}

/** Block numbers whose words are all done. */
export function completeBlocks(state: ReplayState, data: AppData, level: LevelId): number[] {
  const out: number[] = [];
  for (let b = 1; b <= blockCount(data, level); b++) if (isBlockComplete(state, data, level, b)) out.push(b);
  return out;
}

/** True when more than half the words of the block are marked known (paragraphs become optional). */
export function isBlockMostlyKnown(state: ReplayState, data: AppData, level: LevelId, block: number): boolean {
  const words = wordsInBlock(data, level, block);
  const known = words.filter((w) => isKnown(state, data, w.id)).length;
  return words.length > 0 && known * 2 > words.length;
}

/** True when every word of the level with order <= afterOrder is done (reading-text unlock). */
export function allDoneUpTo(state: ReplayState, data: AppData, level: LevelId, afterOrder: number): boolean {
  return data.levels[level].words
    .filter((w) => w.order <= afterOrder)
    .every((w) => isWordDone(state, data, w.id));
}

/** Lapses of a word, summed over both of its cards. */
export function lapseCount(state: ReplayState, wordId: string): number {
  const a = state.cards.get(cardKey(wordId, 'no-en'))?.lapses ?? 0;
  const b = state.cards.get(cardKey(wordId, 'en-no'))?.lapses ?? 0;
  return a + b;
}

/** Lapse count for every word that has lapsed at least once. */
export function lapseCounts(state: ReplayState): Map<string, number> {
  const out = new Map<string, number>();
  for (const cs of state.cards.values()) {
    if (cs.lapses > 0) out.set(cs.wordId, (out.get(cs.wordId) ?? 0) + cs.lapses);
  }
  return out;
}
