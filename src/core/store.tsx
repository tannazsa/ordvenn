// React wiring: loads the event log once, derives state by replay, and
// appends new events. New events are applied incrementally (applyNewEvent);
// a full replay happens on load, on import and for out-of-order events.
// Screens (including WP4's exercises) use the useApp() hook.

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Direction, LogEvent, ReviewRating, WorkKind } from '../data-types';
import { appData, type AppData } from '../data/load';
import { appendEvent, appendEvents, getAllEvents, mergeEvents, openEventDb, requestPersistentStorage, type EventDb } from './db';
import { makeKnown, makeReview, makeSetting, makeUnknown, makeWork } from './events';
import { applyNewEvent, replay, type ReplayState } from './replay';
import { getSettings, type Settings } from './settings';

export interface AppContextValue {
  data: AppData;
  /** The whole log in replay order. */
  events: LogEvent[];
  state: ReplayState;
  settings: Settings;
  /**
   * Record a review of a card. Gap-fill answers use source "gap" on the "no-en" card.
   * `ts` (optional) records the review at a given time, e.g. the time captured
   * when the answer was revealed (see reviewTimestamp in replay.ts).
   */
  recordReview(
    wordId: string,
    direction: Direction,
    rating: ReviewRating,
    source?: 'card' | 'gap',
    ts?: number,
  ): Promise<void>;
  /** Save written or exercise work (summary, situation sentences, gap-fill attempt). */
  recordWork(kind: WorkKind, itemId: string, payload: unknown): Promise<void>;
  /** Append several new events in one transaction (all or none), e.g. one gap-fill check. */
  recordMany(events: LogEvent[]): Promise<void>;
  markKnown(wordId: string): Promise<void>;
  markUnknown(wordId: string): Promise<void>;
  setSetting(key: string, value: unknown): Promise<void>;
  /** Merge events into the log (union by id). Returns how many were new. */
  importEvents(events: LogEvent[]): Promise<number>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside <AppProvider>');
  return ctx;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [db, setDb] = useState<EventDb | null>(null);
  const [state, setState] = useState<ReplayState>(() => replay([]));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let opened: EventDb | null = null;
    (async () => {
      try {
        opened = await openEventDb();
        const all = await getAllEvents(opened);
        if (cancelled) {
          opened.close();
          return;
        }
        setDb(opened);
        setState(replay(all));
        void requestPersistentStorage();
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      cancelled = true;
      opened?.close();
    };
  }, []);

  const settings = useMemo(() => getSettings(state), [state]);

  const append = useCallback(
    async (e: LogEvent) => {
      if (!db) throw new Error('Storage is not ready');
      await appendEvent(db, e);
      setState((prev) => applyNewEvent(prev, e));
    },
    [db],
  );

  const value = useMemo<AppContextValue | null>(() => {
    if (!db) return null;
    return {
      data: appData,
      events: state.events,
      state,
      settings,
      recordReview: (wordId, direction, rating, source = 'card', ts) =>
        append(makeReview(wordId, direction, rating, source, ts === undefined ? {} : { ts })),
      recordWork: (kind, itemId, payload) => append(makeWork(kind, itemId, payload)),
      recordMany: async (events) => {
        await appendEvents(db, events);
        setState((prev) => events.reduce(applyNewEvent, prev));
      },
      markKnown: (wordId) => append(makeKnown(wordId)),
      markUnknown: (wordId) => append(makeUnknown(wordId)),
      setSetting: (key, v) => append(makeSetting(key, v)),
      importEvents: async (incoming) => {
        const added = await mergeEvents(db, incoming);
        setState(replay(await getAllEvents(db)));
        return added;
      },
    };
  }, [db, state, settings, append]);

  if (error) {
    return (
      <main className="page">
        <h1>Storage unavailable</h1>
        <p>This browser did not allow the site to store your progress ({error}). Private browsing modes can cause this.</p>
      </main>
    );
  }
  if (!value) return <main className="page"><p className="muted">Loading…</p></main>;
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
