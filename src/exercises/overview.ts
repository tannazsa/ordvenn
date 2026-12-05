// What the home screen's exercises section shows. Pure.

import { LEVELS, type LevelId } from '../data-types';
import type { AppData } from '../data/load';
import type { ReplayState } from '../core/replay';
import { blockInfos, paragraphsToDo } from './gapfill';
import { readingInfos } from './reading';
import { sentenceTasks } from './sentences';

export interface ExerciseOverview {
  /** Open, non-optional blocks with paragraphs never attempted. */
  gapBlocks: { level: LevelId; block: number; toDo: number }[];
  /** Unlocked reading texts without a saved summary, per level. */
  readings: { level: LevelId; count: number }[];
  /** Situation tasks offered now. */
  sentenceTasks: number;
  /** Levels that have any paragraphs or reading texts. */
  levelsWithContent: LevelId[];
  /** True when any summary or sentence set has been saved. */
  hasWriting: boolean;
}

export function exerciseOverview(state: ReplayState, data: AppData, now: number): ExerciseOverview {
  const gapBlocks: ExerciseOverview['gapBlocks'] = [];
  const readings: ExerciseOverview['readings'] = [];
  const levelsWithContent: LevelId[] = [];
  for (const level of LEVELS) {
    if (!data.levels[level].available) continue;
    if (data.paragraphs[level].length || data.readings[level].length) levelsWithContent.push(level);
    if (data.paragraphs[level].length) {
      for (const b of blockInfos(state, data, level)) {
        if (b.status !== 'unlocked') continue;
        const toDo = paragraphsToDo(b).length;
        if (toDo > 0) gapBlocks.push({ level, block: b.block, toDo });
      }
    }
    const open = readingInfos(state, data, level).filter((r) => r.unlocked && !r.summary).length;
    if (open > 0) readings.push({ level, count: open });
  }
  return {
    gapBlocks,
    readings,
    sentenceTasks: sentenceTasks(state, data, now).offered.length,
    levelsWithContent,
    hasWriting: state.work.some((w) => w.kind === 'summary' || w.kind === 'sentences'),
  };
}
