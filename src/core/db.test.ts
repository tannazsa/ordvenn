import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import type { LogEvent } from '../data-types';
import { appendEvent, getAllEvents, mergeEvents, openEventDb } from './db';
import { buildExportFile, parseImportFile } from './io';
import { replay } from './replay';
import { T0, ev, snapshot } from '../test/helpers';

describe('IndexedDB event log', () => {
  it('appends, merges by id, and replays to the same state', async () => {
    const db = await openEventDb('test-db-1');
    const a = [ev.review('a2-0001', 'no-en', 3, T0), ev.known('a2-0002', T0 + 1)];
    for (const e of a) await appendEvent(db, e);
    await expect(appendEvent(db, a[0])).rejects.toBeTruthy(); // append-only: no overwrite

    const b = [a[1], ev.review('a2-0001', 'no-en', 3, T0 + 1000)];
    expect(await mergeEvents(db, b)).toBe(1);
    expect(await mergeEvents(db, b)).toBe(0);
    const all = await getAllEvents(db);
    expect(all).toHaveLength(3);
    expect(snapshot(all)).toEqual(snapshot([...a, ...b]));
    db.close();
  });
});

describe('export and import', () => {
  it('round-trips and skips invalid entries', () => {
    const events = [ev.review('a2-0001', 'no-en', 3, T0), ev.setting('newPerDay', 12, T0)];
    const text = JSON.stringify({ ...buildExportFile(events, T0), events: [...events, { type: 'review', id: 'x' }] });
    const parsed = parseImportFile(text);
    expect(parsed.events).toEqual(events);
    expect(parsed.skipped).toBe(1);
    expect(() => parseImportFile('{"nope":1}')).toThrow();
  });

  it('keeps events of unknown types with a valid id, ts and deviceId; replay ignores them', () => {
    const future = { type: 'friend-comment', id: 'f-1', ts: T0 + 5, deviceId: 'dev-z', text: 'Bra!' };
    const broken = { type: 'friend-comment', id: 'f-2', ts: 'yesterday', deviceId: 'dev-z' };
    const badKnownType = { type: 'review', id: 'r-1', ts: T0, deviceId: 'dev-z', wordId: 'a2-0001' }; // missing fields
    const normal = ev.review('a2-0001', 'no-en', 3, T0);
    const parsed = parseImportFile(JSON.stringify({ events: [normal, future, broken, badKnownType] }));
    expect(parsed.events).toEqual([normal, future]);
    expect(parsed.skipped).toBe(2);

    const log = parsed.events as LogEvent[];
    const s = replay(log);
    expect(s.events.map((e) => e.id)).toContain('f-1'); // kept in the log (and in exports)
    expect(snapshot(log).cards).toEqual(snapshot([normal]).cards); // no effect on state
    expect(snapshot(log).reviews).toEqual(snapshot([normal]).reviews);
  });

  it('stores events of unknown types in IndexedDB on import', async () => {
    const db = await openEventDb('test-db-2');
    const future = { type: 'friend-comment', id: 'f-9', ts: T0, deviceId: 'dev-z', text: 'Hei' };
    expect(await mergeEvents(db, [future])).toBe(1);
    expect(await getAllEvents(db)).toEqual([future]);
    db.close();
  });
});
