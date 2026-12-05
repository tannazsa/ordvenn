// Tests appendEvents (src/core/db.ts), added for WP4 so one gap-fill check is stored atomically.
import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { appendEvent, appendEvents, getAllEvents, openEventDb } from '../core/db';
import { fixtureAppData as data } from '../data/load';
import { buildGapExercise, checkGaps, gapCheckEvents } from './gapfill';
import { seededRng } from './random';

const p1 = data.paragraphs.a2[0];
const attempt = () => {
  const ex = buildGapExercise(p1, 'a2', data, new Map(), seededRng(4));
  return gapCheckEvents(p1.id, checkGaps(ex.gaps, []), { ts: 1000, deviceId: 'dev' });
};

describe('appendEvents', () => {
  it('stores every event of a gap-fill check', async () => {
    const db = await openEventDb('wp4-batch-1');
    const events = attempt();
    await appendEvents(db, events);
    expect((await getAllEvents(db)).map((e) => e.id).sort()).toEqual(events.map((e) => e.id).sort());
    db.close();
  });

  it('stores nothing when one event fails (all or nothing)', async () => {
    const db = await openEventDb('wp4-batch-2');
    const events = attempt();
    await appendEvent(db, events[3]); // makes the batch collide on one id
    await expect(appendEvents(db, events)).rejects.toBeTruthy();
    expect((await getAllEvents(db)).map((e) => e.id)).toEqual([events[3].id]);
    db.close();
  });
});
