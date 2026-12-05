// Creating and validating events. Pure apart from id/device generation.

import type {
  AppEvent,
  Direction,
  KnownEvent,
  LogEvent,
  ReviewEvent,
  ReviewRating,
  SettingEvent,
  UnknownEvent,
  WorkEvent,
  WorkKind,
} from '../data-types';

export function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // Fallback for old browsers (crypto.randomUUID needs a secure context).
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const DEVICE_KEY = 'nvt-device-id';
let memoryDeviceId: string | null = null;

/** Device id, generated once per browser and kept in localStorage. */
export function getDeviceId(): string {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) {
      id = newId();
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch {
    memoryDeviceId ??= newId();
    return memoryDeviceId;
  }
}

interface Meta {
  ts?: number;
  deviceId?: string;
  id?: string;
}

function base(meta: Meta) {
  return {
    id: meta.id ?? newId(),
    ts: meta.ts ?? Date.now(),
    deviceId: meta.deviceId ?? getDeviceId(),
  };
}

export function makeReview(
  wordId: string,
  direction: Direction,
  rating: ReviewRating,
  source: 'card' | 'gap' = 'card',
  meta: Meta = {},
): ReviewEvent {
  return { type: 'review', ...base(meta), wordId, direction, rating, source };
}

export function makeKnown(wordId: string, meta: Meta = {}): KnownEvent {
  return { type: 'known', ...base(meta), wordId };
}

export function makeUnknown(wordId: string, meta: Meta = {}): UnknownEvent {
  return { type: 'unknown', ...base(meta), wordId };
}

export function makeWork(kind: WorkKind, itemId: string, payload: unknown, meta: Meta = {}): WorkEvent {
  return { type: 'work', ...base(meta), kind, itemId, payload };
}

export function makeSetting(key: string, value: unknown, meta: Meta = {}): SettingEvent {
  return { type: 'setting', ...base(meta), key, value };
}

const isStr = (x: unknown): x is string => typeof x === 'string' && x.length > 0;

const KNOWN_TYPES = new Set(['review', 'known', 'unknown', 'work', 'setting']);

/** True for events of a type this version understands (replay ignores the rest). */
export function isKnownType(e: LogEvent): e is AppEvent {
  return KNOWN_TYPES.has(e.type);
}

/**
 * Checks that a value (e.g. from an imported file) may be stored in the log:
 * it needs a valid id, ts, deviceId and a string type. Events of a known type
 * must also have valid fields; events of unknown types are kept as they are.
 */
export function isLogEvent(x: unknown): x is LogEvent {
  if (!x || typeof x !== 'object') return false;
  const e = x as Record<string, unknown>;
  if (!isStr(e.id) || !isStr(e.deviceId) || typeof e.ts !== 'number' || !Number.isFinite(e.ts)) {
    return false;
  }
  if (!isStr(e.type)) return false;
  switch (e.type) {
    case 'review':
      return (
        isStr(e.wordId) &&
        (e.direction === 'no-en' || e.direction === 'en-no') &&
        (e.rating === 1 || e.rating === 2 || e.rating === 3 || e.rating === 4) &&
        (e.source === 'card' || e.source === 'gap')
      );
    case 'known':
    case 'unknown':
      return isStr(e.wordId);
    case 'work':
      return (e.kind === 'summary' || e.kind === 'sentences' || e.kind === 'gapfill') && isStr(e.itemId);
    case 'setting':
      return isStr(e.key);
    default:
      return true;
  }
}

interface Ordered {
  id: string;
  ts: number;
}

/** Union of event lists by id. The first occurrence of an id wins. */
export function unionById<E extends Ordered>(...logs: E[][]): E[] {
  const seen = new Map<string, E>();
  for (const log of logs) for (const e of log) if (!seen.has(e.id)) seen.set(e.id, e);
  return [...seen.values()];
}

/** Canonical replay order: timestamp, then id as a tie-breaker. */
export function compareEvents(a: Ordered, b: Ordered): number {
  if (a.ts !== b.ts) return a.ts - b.ts;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}
