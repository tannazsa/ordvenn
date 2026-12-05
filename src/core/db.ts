// The append-only event log in IndexedDB. This is the only stored copy of
// progress; everything else is derived by replay().

import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { LogEvent } from '../data-types';

export const DB_NAME = 'norwegian-vocabulary-trainer';
const STORE = 'events';

interface Schema extends DBSchema {
  events: { key: string; value: LogEvent };
}

export type EventDb = IDBPDatabase<Schema>;

export function openEventDb(name: string = DB_NAME): Promise<EventDb> {
  return openDB<Schema>(name, 1, {
    upgrade(db) {
      db.createObjectStore(STORE, { keyPath: 'id' });
    },
  });
}

export function getAllEvents(db: EventDb): Promise<LogEvent[]> {
  return db.getAll(STORE);
}

/** Appends one event. Events are never updated or deleted. */
export async function appendEvent(db: EventDb, event: LogEvent): Promise<void> {
  await db.add(STORE, event);
}

/** Appends several events in one transaction: either all are stored or none. */
export async function appendEvents(db: EventDb, events: LogEvent[]): Promise<void> {
  const tx = db.transaction(STORE, 'readwrite');
  await Promise.all([...events.map((e) => tx.store.add(e)), tx.done]);
}

/**
 * Merges events into the log as a union by id: events whose id is already
 * present are skipped. Returns the number of events added.
 */
export async function mergeEvents(db: EventDb, events: LogEvent[]): Promise<number> {
  const tx = db.transaction(STORE, 'readwrite');
  let added = 0;
  for (const e of events) {
    if ((await tx.store.getKey(e.id)) === undefined) {
      await tx.store.add(e);
      added++;
    }
  }
  await tx.done;
  return added;
}

/** Asks the browser to keep our storage (navigator.storage.persist()). */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage?.persist) return await navigator.storage.persist();
  } catch {
    // Not supported; storage is then best-effort.
  }
  return false;
}
