// Wording for locked exercises: which words are still to do and when each is
// next due. Pure; "now" is passed in.

import type { WordToDo } from '../core/progress';
import { displayLemma } from '../core/placement';
import { startOfDay } from '../core/scheduler';

const DAY_MS = 24 * 60 * 60 * 1000;

/** "today", "tomorrow", "in N days" or "not started yet". Overdue counts as today. */
export function dueLabel(nextDue: number | 'new', now: number): string {
  if (nextDue === 'new') return 'not started yet';
  // Calendar days between local midnights; rounding absorbs daylight-saving shifts.
  const days = Math.round((startOfDay(nextDue) - startOfDay(now)) / DAY_MS);
  if (days <= 0) return 'today';
  if (days === 1) return 'tomorrow';
  return `in ${days} days`;
}

export interface ToDoSummary {
  /** The first words, each with its Norwegian text and due label. */
  shown: { wordId: string; text: string; due: string }[];
  /** How many more words are not shown. */
  more: number;
  total: number;
}

/** The first `max` words still to do (already sorted soonest first) and a count of the rest. */
export function toDoSummary(items: WordToDo[], now: number, max: number): ToDoSummary {
  return {
    shown: items.slice(0, Math.max(0, max)).map((t) => ({
      wordId: t.word.id,
      text: displayLemma(t.word),
      due: dueLabel(t.nextDue, now),
    })),
    more: Math.max(0, items.length - Math.max(0, max)),
    total: items.length,
  };
}
