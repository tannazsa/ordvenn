// Small UI pieces shared by the exercise screens.

import { useState, type ReactNode } from 'react';
import { LEVELS, type LevelId } from '../data-types';
import type { WordToDo } from '../core/progress';
import { Link } from '../router';
import { toDoSummary } from './todo';
import './exercises.css';

/** Props for Norwegian text inputs: no autocorrect or autocapitalise on phones. */
export const NB_INPUT_PROPS = {
  autoCapitalize: 'off',
  autoCorrect: 'off',
  spellCheck: false,
  lang: 'nb',
} as const;

export const LEVEL_NAMES: Record<LevelId, string> = { a1: 'A1', a2: 'A2', b1: 'B1', b2: 'B2' };

export function asLevel(s: string | undefined): LevelId | null {
  return s && (LEVELS as readonly string[]).includes(s) ? (s as LevelId) : null;
}

export function TopBar({ back = '/', backLabel = 'Home', right }: { back?: string; backLabel?: string; right?: ReactNode }) {
  return (
    <header className="topbar">
      <Link to={back} className="small tap">← {backLabel}</Link>
      {right}
    </header>
  );
}

/** A full page with a message and a way back, for missing or locked items. */
export function MessagePage({ title, children, back = '/', backLabel = 'Home' }: { title: string; children?: ReactNode; back?: string; backLabel?: string }) {
  return (
    <main className="page">
      <TopBar back={back} backLabel={backLabel} />
      <h1>{title}</h1>
      {children}
    </main>
  );
}

export function ErrorNote({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p className="notice small" role="alert">
      {error}
    </p>
  );
}

/** Runs one save at a time and keeps a plain error message if it fails. */
export function useSaving() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<void>): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    setError(null);
    try {
      await fn();
      return true;
    } catch {
      setError('This could not be saved. Please try again. If this keeps happening, export your progress in Settings.');
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}

/**
 * The words a locked exercise still needs, with when each is next due:
 * the first `max` by name, then a count of the rest.
 */
export function StillToDo({ items, max, now = Date.now() }: { items: WordToDo[]; max: number; now?: number }) {
  if (!items.length) return null;
  const s = toDoSummary(items, now, max);
  return (
    <span className="still-to-do small">
      {s.shown.map((w, i) => (
        <span key={w.wordId}>
          {i > 0 && ', '}
          <span lang="nb">{w.text}</span> <span className="muted">({w.due})</span>
        </span>
      ))}
      {s.more > 0 && <span className="muted">{` and ${s.more} more`}</span>}
    </span>
  );
}

export const plural =(n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

export function formatDate(ts: number): string {
  return new Date(ts).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}
