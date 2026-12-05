// Drafts of unsaved exercise input, kept in sessionStorage so a reload or a
// tab eviction does not lose them. Convenience only: a draft is never saved
// work and never goes into the event log. The storage is injectable for tests.

export interface DraftStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type DraftKind = 'gapfill' | 'reading' | 'sentences';

const PREFIX = 'nvt-draft:';
const VERSION = 1;

export function draftKey(kind: DraftKind, itemId: string): string {
  return `${PREFIX}${kind}:${itemId}`;
}

/** sessionStorage when the browser allows it, else null (drafts are then simply off). */
export function sessionDraftStore(): DraftStore | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
}

/** Reads a draft; returns null when missing, unreadable, or rejected by `validate`. */
export function loadDraft<T>(
  key: string,
  validate: (value: unknown) => T | null,
  store: DraftStore | null = sessionDraftStore(),
): T | null {
  if (!store) return null;
  try {
    const raw = store.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { v?: unknown; value?: unknown };
    if (!parsed || parsed.v !== VERSION) return null;
    return validate(parsed.value);
  } catch {
    return null;
  }
}

export function saveDraft(key: string, value: unknown, store: DraftStore | null = sessionDraftStore()): void {
  if (!store) return;
  try {
    store.setItem(key, JSON.stringify({ v: VERSION, value }));
  } catch {
    // Storage full or blocked: drafts are best-effort.
  }
}

export function clearDraft(key: string, store: DraftStore | null = sessionDraftStore()): void {
  if (!store) return;
  try {
    store.removeItem(key);
  } catch {
    // ignore
  }
}

/** In-memory store, for tests. */
export function memoryDraftStore(): DraftStore & { size(): number } {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
    size: () => m.size,
  };
}

// ---------------------------------------------------------------------------
// Validators for each exercise's draft
// ---------------------------------------------------------------------------

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object';
const isStrArr = (x: unknown): x is string[] => Array.isArray(x) && x.every((s) => typeof s === 'string');

export interface ReadingDraft {
  chosen: (number | null)[];
  text: string;
}

export function asReadingDraft(x: unknown, questionCount: number): ReadingDraft | null {
  if (!isObj(x) || typeof x.text !== 'string' || !Array.isArray(x.chosen)) return null;
  if (x.chosen.length !== questionCount) return null;
  const chosen = x.chosen.map((c) => (typeof c === 'number' && Number.isInteger(c) && c >= 0 ? c : null));
  return { chosen, text: x.text };
}

export interface SentencesDraft {
  situationIds: string[];
  sentences: string[];
}

export function asSentencesDraft(x: unknown): SentencesDraft | null {
  if (!isObj(x) || !isStrArr(x.situationIds) || !isStrArr(x.sentences)) return null;
  if (x.situationIds.length !== x.sentences.length || x.situationIds.length === 0) return null;
  return { situationIds: x.situationIds, sentences: x.sentences };
}
