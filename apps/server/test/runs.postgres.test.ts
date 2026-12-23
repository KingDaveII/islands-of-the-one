import {
  ApiRoute,
  defaultTuning,
  isRunEndResponse,
  isRunStartResponse,
  PROTOCOL_HEADER,
  PROTOCOL_VERSION,
  roomTemplates,
  RUN_MAX_TICKS,
  runItems,
  SESSION_COOKIE,
  type RunEndResponse,
} from '@iot/shared';
import { atan2, autopilot, createRun, encodeInput, stepRun } from '@iot/sim';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp, type App } from '../src/app.js';
import { accounts, kindled, runs } from '../src/db/schema.js';
import { createInventory, type Inventory } from '../src/inventory/index.js';
import { runRef } from '../src/runs/runs.js';
import { openTestPostgres, type TestPostgres } from './postgres.js';

/**
 * A run's end sent more than once at the same moment, on a real Postgres (#535). The client sends an end a second
 * time when the first is never answered, and the first may still be with the server then. PGlite is one connection,
 * so only Postgres shows what the locks do (`lockKindled`, then the run's row `for update`): the ends go one after
 * another, the first settles, every other answers the stored result. One `inventory.apply`, one ledger row.
 *
 * Needs TEST_DATABASE_URL, like the other `*.postgres.test.ts` files (see inventory.postgres.test.ts).
 */
const url = process.env.TEST_DATABASE_URL;
const RACERS = 8;
const HOST = 'game.test';
const SEED = 3;

if (process.env.CI && !url) throw new Error('CI must set TEST_DATABASE_URL (a Postgres service)');

describe.runIf(url)("a run's end on Postgres", () => {
  let db: TestPostgres;
  let app: App;
  let inv: Inventory;

  beforeAll(async () => {
    if (!url) return;
    db = await openTestPostgres(url);
    inv = createInventory(db.handle.db);
    const open = { max: 1000, timeWindowMs: 60_000 };
    app = await createApp({ db: db.handle, playtestRuns: true, rateLimit: { login: open, register: open, runEnd: open } });
  });
  afterAll(async () => {
    await app.close();
    await db.release();
  });

  const post = (route: string, cookie: string, body: unknown) =>
    app.http.inject({
      method: 'POST',
      url: route,
      headers: {
        host: HOST,
        origin: `https://${HOST}`,
        'content-type': 'application/json',
        [PROTOCOL_HEADER]: String(PROTOCOL_VERSION),
        ...(cookie ? { cookie } : {}),
      },
      payload: JSON.stringify(body),
    });

  it(`${RACERS} ends of one run at once settle it once and all answer the same`, async () => {
    const reg = await post(ApiRoute.Register, '', { username: 'endracer', password: 'correct horse' });
    const h = reg.headers['set-cookie'];
    const cookie = (Array.isArray(h) ? h[0] : h)?.split(';')[0] ?? '';
    expect(cookie.startsWith(`${SESSION_COOKIE}=`)).toBe(true);
    expect((await post(ApiRoute.Kindled, cookie, { name: 'Iltani', remembrance: 'tide' })).statusCode).toBe(201);
    const [who] = await db.handle.db
      .select({ id: kindled.id })
      .from(kindled)
      .innerJoin(accounts, eq(accounts.id, kindled.accountId))
      .where(eq(accounts.username, 'endracer'));
    if (!who) throw new Error('no kindled');

    const started: unknown = (await post(ApiRoute.RunStart, cookie, { seed: SEED, weapon: 'hookblade' })).json();
    if (!isRunStartResponse(started)) throw new Error('no run');
    // Clear the first room with the autopilot, then walk to its chest: the run finds Rations, so its end moves items.
    const run = createRun({ seed: SEED, tuning: defaultTuning, rooms: [...roomTemplates], weapon: 'hookblade', items: runItems(started.slots) });
    for (let i = 0; i < RUN_MAX_TICKS && run.state.status === 'playing' && run.state.room.phase !== 'cleared'; i++)
      stepRun(run, autopilot(run.state, run.params, {}));
    for (let i = 0; i < RUN_MAX_TICKS && run.state.status === 'playing' && run.state.chestsOpened === 0; i++) {
      const s = run.state;
      const chest = s.chests.find((c) => !c.opened);
      if (!chest) break;
      stepRun(run, encodeInput({ aim: 0, moveDir: (atan2(chest.y - s.player.y, chest.x - s.player.x) >> 4) & 255, moveMag: 7, buttons: 0 }));
    }
    expect(run.state.chestsOpened).toBe(1);
    const holds = defaultTuning.run.chests[0]?.count ?? 0;
    expect(holds).toBeGreaterThan(0);

    const body = { runId: started.runId, inputs: run.record.inputs };
    const answers = await Promise.all(Array.from({ length: RACERS }, () => post(ApiRoute.RunEnd, cookie, body)));
    expect(answers.map((a) => a.statusCode)).toEqual(Array.from({ length: RACERS }, () => 200));
    const bodies = answers.map((a): RunEndResponse => {
      const json: unknown = a.json();
      if (!isRunEndResponse(json)) throw new Error(`not a run end: ${a.body}`);
      return json;
    });
    for (const b of bodies) expect(b).toEqual(bodies[0]);
    expect(bodies[0]?.items).toEqual([{ itemId: 'ration', used: 0, found: holds, lost: 0, pack: holds, store: 0 }]);
    expect(bodies[0]?.inventory.pack.find((e) => e.itemId === 'ration')?.quantity).toBe(holds);

    const rows = (await inv.ledger(who.id)).filter((r) => r.ref === runRef(started.runId));
    expect(rows).toMatchObject([{ itemId: 'ration', place: 'pack', delta: holds, reason: 'run' }]);
    const settled = await db.handle.db.select().from(runs).where(eq(runs.id, started.runId));
    expect(settled).toHaveLength(1);
    expect(settled[0]?.status).toBe('left');
  });
});
