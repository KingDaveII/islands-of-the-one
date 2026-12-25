import {
  ApiRoute,
  defaultTuning,
  isInventoryResponse,
  isRunEndResponse,
  isRunStartResponse,
  roomTemplates,
  foundPerTide,
  InventoryReason,
  kitRef,
  RACK_TEXT,
  nextFullOfTide,
  PROTOCOL_HEADER,
  PROTOCOL_VERSION,
  RUN_LOST_PROTOCOL,
  RUN_MAX_TICKS,
  RUN_PACE_SLACK_MS,
  runItems,
  slotCap,
  SESSION_COOKIE,
  type InventoryResponse,
  type RunEndResponse,
  type RunStartResponse,
} from '@iot/shared';
import {
  atan2,
  autopilot,
  Button,
  consumableKinds,
  createRun,
  decodeInput,
  encodeInput,
  hashRunState,
  stepRun,
  withEncounter,
  type Run,
  type Tuning,
} from '@iot/sim';
import { eq } from 'drizzle-orm';
import type { InjectOptions, LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp, type App } from '../src/app.js';
import { createDb, type DbHandle } from '../src/db/client.js';
import { accounts, kindled, runs } from '../src/db/schema.js';
import { createInventory, type Inventory } from '../src/inventory/index.js';
import { runRef } from '../src/runs/runs.js';
import { assignFound, capFinds, itemsFor, lostOf, netChange, placeChanges, tallyRun, usedOf, type Tally } from '../src/runs/settle.js';

/**
 * Runs and the consumable slots on in-memory PGlite (docs/design/inventory.md
 * "Runs"): the slot choice and its API, the slots filled from the pack at a
 * run's start, the replay at its end settling the Rations in one
 * inventory.apply (used off the pack, found onto it, overflow to the store),
 * death losing the found ones, the same answer for a second end, and the refusals.
 * The inputs are played here with the sim, as the client would.
 */
const T0 = Date.parse('2026-12-09T05:00:00Z');
const HOST = 'game.test';
const ORIGIN = `https://${HOST}`;
const TUNING: Tuning = defaultTuning;
const SEED = 3;

let handle: DbHandle;
let inv: Inventory;
let app: App;
const clock = { t: T0 };

const call = (
  url: string,
  auth: string,
  { method = 'POST', body, on = app, protocol }: { method?: 'GET' | 'POST'; body?: unknown; on?: App; protocol?: number } = {},
) => {
  const opts: InjectOptions = {
    method,
    url,
    headers: {
      host: HOST,
      ...(method === 'POST' ? { origin: ORIGIN, 'content-type': 'application/json' } : {}),
      ...(auth ? { cookie: auth } : {}),
      ...(protocol !== undefined ? { [PROTOCOL_HEADER]: String(protocol) } : {}),
    },
  };
  if (method === 'POST') opts.payload = JSON.stringify(body ?? {});
  return on.http.inject(opts);
};
const sessionFrom = (res: LightMyRequestResponse): string => {
  const h = res.headers['set-cookie'];
  const pair = (Array.isArray(h) ? h[0] : h)?.split(';')[0];
  if (!pair?.startsWith(`${SESSION_COOKIE}=`)) throw new Error('no session cookie');
  return pair;
};

let n = 0;
/** A fresh account with a Kindled: its cookie and Kindled id. */
async function player(): Promise<{ cookie: string; kindledId: string }> {
  const username = `runner${++n}`;
  const reg = await call(ApiRoute.Register, '', { body: { username, password: 'correct horse' } });
  const cookie = sessionFrom(reg);
  expect((await call(ApiRoute.Kindled, cookie, { body: { name: 'Iltani', remembrance: 'tide' } })).statusCode).toBe(201);
  const [row] = await handle.db
    .select({ id: kindled.id })
    .from(kindled)
    .innerJoin(accounts, eq(accounts.id, kindled.accountId))
    .where(eq(accounts.username, username));
  if (!row) throw new Error('no kindled');
  return { cookie, kindledId: row.id };
}

async function inventoryOf(cookie: string): Promise<InventoryResponse> {
  const res = await call(ApiRoute.Inventory, cookie, { method: 'GET' });
  const body: unknown = res.json();
  if (!isInventoryResponse(body)) throw new Error(`not an inventory: ${res.body}`);
  return body;
}
const countIn = (list: InventoryResponse['pack'], itemId: string): number => list.find((e) => e.itemId === itemId)?.quantity ?? 0;

async function start(cookie: string, body: unknown = { seed: SEED, weapon: 'hookblade' }): Promise<RunStartResponse> {
  const res = await call(ApiRoute.RunStart, cookie, { body });
  const json: unknown = res.json();
  if (res.statusCode !== 200 || !isRunStartResponse(json)) throw new Error(`run start: ${res.statusCode} ${res.body}`);
  return json;
}

/** End a run. Without `protocol` the request names none, as a page from before the header does (it gets no `lost`). */
async function end(cookie: string, runId: string, inputs: number[], protocol?: number): Promise<RunEndResponse> {
  const res = await call(ApiRoute.RunEnd, cookie, { body: { runId, inputs }, ...(protocol !== undefined ? { protocol } : {}) });
  const json: unknown = res.json();
  if (res.statusCode !== 200 || !isRunEndResponse(json)) throw new Error(`run end: ${res.statusCode} ${res.body}`);
  return json;
}

/** A tick's input: walk to the nearest unopened chest; with `useAt`, press Item1 on that tick. */
type Policy = (run: Run) => number;
const toChest: Policy = (run) => {
  const s = run.state;
  const chest = s.chests.find((c) => !c.opened);
  if (!chest) return 0;
  const dir = (atan2(chest.y - s.player.y, chest.x - s.player.x) >> 4) & 255;
  return encodeInput({ aim: 0, moveDir: dir, moveMag: 7, buttons: 0 });
};
const still: Policy = () => 0;

/** Play a run as the client would, from the server's start answer, tick by tick while `until` says go on. */
function play(started: RunStartResponse, steps: { policy: Policy; until: (run: Run) => boolean; press?: boolean }[]): Run {
  const run = createRun({ seed: SEED, tuning: TUNING, rooms: [...roomTemplates], weapon: 'hookblade', items: runItems(started.slots) });
  for (const step of steps) {
    if (step.press) stepRun(run, encodeInput({ aim: 0, moveDir: 0, moveMag: 0, buttons: Button.Item1 }));
    for (let i = 0; i < RUN_MAX_TICKS && run.state.status === 'playing' && !step.until(run); i++) stepRun(run, step.policy(run));
  }
  return run;
}
const firstChestOpen = (run: Run): boolean => run.state.chestsOpened > 0;
/** True once `n` more ticks have passed since the step began (a gap between two presses). */
const tickPast = (n: number): ((run: Run) => boolean) => {
  let from = -1;
  return (run) => {
    if (from < 0) from = run.state.tick;
    return run.state.tick >= from + n;
  };
};
/** Clear the first room with the autopilot (it stays Calm: the door is never taken), then open its chest. */
const clearThenChest = [
  { policy: ((r) => autopilot(r.state, r.params, {})) as Policy, until: (r: Run) => r.state.room.phase === 'cleared' },
  { policy: toChest, until: firstChestOpen },
];
const firstChestHolds = TUNING.run.chests[0]?.count ?? 0;

beforeAll(async () => {
  handle = await createDb();
  await handle.migrate();
  inv = createInventory(handle.db);
  // Playtest runs and the encounter picker (as outside production): the runs below are played in no time on a still clock.
  const open = { max: 1000, timeWindowMs: 60_000 };
  app = await createApp({ db: handle, now: () => new Date(clock.t), playtestRuns: true, encounterPicker: true, rateLimit: { login: open, register: open } });
});
afterAll(async () => {
  await app.close();
  await handle.close();
});

describe('the consumable slots', () => {
  it('start empty, take a consumable, refuse anything else, and clear with null', async () => {
    const { cookie } = await player();
    expect((await inventoryOf(cookie)).slots).toEqual([null, null]);
    const set = await call(ApiRoute.InventorySlot, cookie, { body: { slot: 1, itemId: 'ration' } });
    expect(set.statusCode).toBe(200);
    expect(set.json<InventoryResponse>().slots).toEqual([null, 'ration']);
    expect((await inventoryOf(cookie)).slots).toEqual([null, 'ration']);
    for (const body of [
      { slot: 0, itemId: 'black-stone' },
      { slot: 0, itemId: 'hookblade' },
      { slot: 0, itemId: 'nope' },
      { slot: 2, itemId: 'ration' },
      { slot: -1, itemId: 'ration' },
      { slot: 0 },
      { slot: 0, itemId: 'ration', extra: 1 },
    ])
      expect((await call(ApiRoute.InventorySlot, cookie, { body })).json()).toMatchObject({ error: 'bad-request' });
    expect((await call(ApiRoute.InventorySlot, cookie, { body: { slot: 1, itemId: null } })).json()).toMatchObject({ slots: [null, null] });
    expect((await call(ApiRoute.InventorySlot, '', { body: { slot: 0, itemId: 'ration' } })).statusCode).toBe(401);
  });
});

describe('a run', () => {
  it('a fresh account picks up a chest of Rations: they land in the pack and the first slot, as the replay says', async () => {
    const { cookie, kindledId } = await player();
    const started = await start(cookie);
    expect(started.slots).toEqual([
      { itemId: null, count: 0 },
      { itemId: null, count: 0 },
    ]);
    const run = play(started, clearThenChest);
    expect(run.state.chestsOpened).toBe(1);
    expect(run.state.player.items[0]).toEqual({ id: 'ration', count: firstChestHolds });
    const settled = await end(cookie, started.runId, run.record.inputs);
    // The server's replay is the client's run: the same state, so the same count.
    expect(settled.hash).toBe(hashRunState(run.state));
    expect(settled.status).toBe('left');
    expect(settled.items).toEqual([{ itemId: 'ration', used: 0, found: firstChestHolds, pack: firstChestHolds, store: 0 }]);
    expect(countIn(settled.inventory.pack, 'ration')).toBe(firstChestHolds);
    expect(settled.inventory.slots).toEqual(['ration', null]);
    // One ledger row, reason run, under the run's ref.
    const rows = (await inv.ledger(kindledId)).filter((r) => r.ref === runRef(started.runId));
    expect(rows).toMatchObject([{ itemId: 'ration', place: 'pack', delta: firstChestHolds, reason: 'run' }]);
  });

  it('the next run starts with them in the slot; using one lowers the pack after the run; a second end changes nothing', async () => {
    const { cookie } = await player();
    const first = await start(cookie);
    await end(cookie, first.runId, play(first, clearThenChest).record.inputs);
    const second = await start(cookie);
    expect(second.slots).toEqual([
      { itemId: 'ration', count: firstChestHolds },
      { itemId: null, count: 0 },
    ]);
    // Press Item1 on the first tick, then stand a moment.
    const run = play(second, [{ policy: still, until: (r) => r.state.tick >= 30, press: true }]);
    expect(run.state.player.items[0]?.count).toBe(firstChestHolds - 1);
    const settled = await end(cookie, second.runId, run.record.inputs);
    expect(settled.hash).toBe(hashRunState(run.state));
    expect(settled.items).toEqual([{ itemId: 'ration', used: 1, found: 0, pack: -1, store: 0 }]);
    expect(countIn((await inventoryOf(cookie)).pack, 'ration')).toBe(firstChestHolds - 1);
    const again = await end(cookie, second.runId, run.record.inputs);
    expect(again.items).toEqual(settled.items);
    expect(again.hash).toBe(settled.hash);
    expect(countIn((await inventoryOf(cookie)).pack, 'ration')).toBe(firstChestHolds - 1);
  });

  it('an end sent again, as the client does once when the first is never answered (#535): settled once, the same answer, whatever arrives second', async () => {
    const { cookie, kindledId } = await player();
    const started = await start(cookie);
    const run = play(started, clearThenChest);
    const body = { runId: started.runId, inputs: run.record.inputs };
    // The first end is still with the server when the retry arrives (its answer was lost on the way back, or the
    // client gave up waiting): both are answered, and they say the same.
    const [a, b] = await Promise.all([call(ApiRoute.RunEnd, cookie, { body, protocol: PROTOCOL_VERSION }), call(ApiRoute.RunEnd, cookie, { body, protocol: PROTOCOL_VERSION })]);
    expect([a.statusCode, b.statusCode]).toEqual([200, 200]);
    const first: unknown = a.json();
    const second: unknown = b.json();
    if (!isRunEndResponse(first) || !isRunEndResponse(second)) throw new Error('not a run end');
    expect(second).toEqual(first);
    expect(first.items).toEqual([{ itemId: 'ration', used: 0, found: firstChestHolds, lost: 0, pack: firstChestHolds, store: 0 }]);
    // Settled once: one ledger row under the run's ref, the chest's Rations in the pack once.
    const rowsOf = async () => (await inv.ledger(kindledId)).filter((r) => r.ref === runRef(started.runId));
    expect(await rowsOf()).toMatchObject([{ itemId: 'ration', place: 'pack', delta: firstChestHolds, reason: 'run' }]);
    expect(countIn((await inventoryOf(cookie)).pack, 'ration')).toBe(firstChestHolds);
    // The retry after the first settled, much later (another tide) and with another log: the stored result as it
    // was, nothing replayed, nothing moved, the run's row untouched.
    const [stored] = await handle.db.select().from(runs).where(eq(runs.id, started.runId));
    const t = clock.t;
    clock.t += 3 * 24 * 3_600_000;
    try {
      for (const inputs of [run.record.inputs, [], run.record.inputs.slice(0, 10)]) {
        const again = await end(cookie, started.runId, inputs, PROTOCOL_VERSION);
        expect(again).toEqual(first);
      }
    } finally {
      clock.t = t;
    }
    expect(await rowsOf()).toHaveLength(1);
    expect(countIn((await inventoryOf(cookie)).pack, 'ration')).toBe(firstChestHolds);
    expect(await handle.db.select().from(runs).where(eq(runs.id, started.runId))).toEqual([stored]);
    // The finds count once toward the tide's cap: the next run's chest is credited as after one run, not two.
    const next = await start(cookie);
    const more = await end(cookie, next.runId, play(next, clearThenChest).record.inputs, PROTOCOL_VERSION);
    expect(more.items[0]?.found).toBe(Math.min(firstChestHolds, (foundPerTide('ration') ?? 0) - firstChestHolds));
  });

  it('a full pack sends the Rations found to the store', async () => {
    const { cookie, kindledId } = await player();
    // 20 slots of black stone (50 to a slot): the pack is full.
    const filled = await inv.apply([{ kindledId, itemId: 'black-stone', place: 'pack', delta: 20 * 50 }], 'admin');
    expect(filled.ok).toBe(true);
    const started = await start(cookie);
    const settled = await end(cookie, started.runId, play(started, clearThenChest).record.inputs);
    expect(settled.items).toEqual([{ itemId: 'ration', used: 0, found: firstChestHolds, pack: 0, store: firstChestHolds }]);
    expect(countIn(settled.inventory.pack, 'ration')).toBe(0);
    expect(countIn(settled.inventory.store, 'ration')).toBe(firstChestHolds);
  });

  it('death costs the Rations found in the run (#209): none is credited, the pack and the slots stay as they were', async () => {
    const { cookie, kindledId } = await player();
    const started = await start(cookie);
    // Walk to the chest, then stand still until the Husks bring the Kindled down.
    const run = play(started, [
      { policy: toChest, until: firstChestOpen },
      { policy: still, until: () => false },
    ]);
    expect(run.state.status).toBe('dead');
    expect(run.state.player.items[0]).toEqual({ id: 'ration', count: firstChestHolds });
    const settled = await end(cookie, started.runId, run.record.inputs);
    expect(settled.status).toBe('dead');
    expect(settled.hash).toBe(hashRunState(run.state));
    expect(settled.items).toEqual([{ itemId: 'ration', used: 0, found: 0, pack: 0, store: 0 }]);
    expect(countIn(settled.inventory.pack, 'ration')).toBe(0);
    expect(countIn(settled.inventory.store, 'ration')).toBe(0);
    // A lost find assigns no slot and writes no ledger row.
    expect(settled.inventory.slots).toEqual([null, null]);
    expect((await inv.ledger(kindledId)).filter((r) => r.ref === runRef(started.runId))).toEqual([]);
  }, 60_000);

  it('a death takes only the Rations brought and eaten: the ones eaten count against the lost finds first, the rest carried in stay', async () => {
    const { cookie } = await player();
    const first = await start(cookie);
    await end(cookie, first.runId, play(first, clearThenChest).record.inputs);
    const second = await start(cookie);
    const brought = firstChestHolds;
    expect(second.slots[0]).toEqual({ itemId: 'ration', count: brought });
    // Eat every Ration brought, open the chest, eat one of its Rations, then stand still until death.
    const eat = (n: number) => ({ policy: still, until: (r: Run) => r.state.player.items[0]?.count === n || r.state.tick > 6000, press: true });
    const steps = [];
    for (let left = brought - 1; left >= 0; left--) steps.push(eat(left), { policy: still, until: tickPast(10) });
    const run = play(second, [
      ...steps,
      { policy: toChest, until: firstChestOpen },
      { policy: still, until: tickPast(10) },
      { policy: still, until: () => false, press: true },
    ]);
    expect(run.state.status).toBe('dead');
    expect(run.state.player.items[0]?.count).toBe(firstChestHolds - 1);
    const settled = await end(cookie, second.runId, run.record.inputs, PROTOCOL_VERSION);
    expect(settled.status).toBe('dead');
    // Used: the ones brought and one found. Taken: used less the uncredited finds (all of them on a death).
    const used = brought + 1;
    const taken = Math.max(0, used - firstChestHolds);
    // Lost (#342): every find of the run, whole; the eaten ones offset what the pack loses, not what was lost.
    expect(settled.items).toEqual([{ itemId: 'ration', used, found: 0, pack: -taken || 0, store: 0, lost: firstChestHolds }]);
    // The same end asked again by a page from before `lost` (no protocol header, or an older one): the stored
    // answer without the field, which that page's guard would refuse.
    const older = { itemId: 'ration', used, found: 0, pack: -taken || 0, store: 0 };
    expect((await end(cookie, second.runId, run.record.inputs)).items).toEqual([older]);
    expect(Object.keys((await end(cookie, second.runId, run.record.inputs, RUN_LOST_PROTOCOL - 1)).items[0] ?? {})).not.toContain('lost');
    expect((await end(cookie, second.runId, run.record.inputs, RUN_LOST_PROTOCOL)).items).toEqual(settled.items);
    expect(countIn(settled.inventory.pack, 'ration')).toBe(brought - taken);
    expect(countIn(settled.inventory.store, 'ration')).toBe(0);
  }, 60_000);

  it('a new run abandons one never ended: it settles nothing, and its end is no-run', async () => {
    const { cookie } = await player();
    const first = await start(cookie);
    const run = play(first, [{ policy: toChest, until: firstChestOpen }]);
    clock.t += 1000;
    await start(cookie);
    const res = await call(ApiRoute.RunEnd, cookie, { body: { runId: first.runId, inputs: run.record.inputs } });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ error: 'no-run' });
    expect(countIn((await inventoryOf(cookie)).pack, 'ration')).toBe(0);
    const [row] = await handle.db.select().from(runs).where(eq(runs.id, first.runId));
    expect(row).toMatchObject({ status: 'abandoned', result: null });
  });

  it('refuses a weapon that cannot fight, an unknown room, another Kindled\'s run, a malformed or too long log, and no session', async () => {
    const { cookie } = await player();
    const other = await player();
    const bad = async (route: string, body: unknown, status: number, error: string, auth = cookie) => {
      const res = await call(route, auth, { body });
      expect(res.statusCode, JSON.stringify(body).slice(0, 80)).toBe(status);
      expect(res.json()).toMatchObject({ error });
    };
    await bad(ApiRoute.RunStart, { seed: 1, weapon: 'sling' }, 400, 'bad-request');
    await bad(ApiRoute.RunStart, { seed: 1, weapon: 'hookblade', rooms: ['no-such-room'] }, 400, 'bad-request');
    await bad(ApiRoute.RunStart, { seed: -1, weapon: 'hookblade' }, 400, 'bad-request');
    await bad(ApiRoute.RunStart, { seed: 1, weapon: 'hookblade' }, 401, 'not-signed-in', '');
    const started = await start(cookie);
    await bad(ApiRoute.RunEnd, { runId: started.runId, inputs: [] }, 404, 'no-run', other.cookie);
    await bad(ApiRoute.RunEnd, { runId: '00000000-0000-4000-8000-000000000000', inputs: [] }, 404, 'no-run');
    await bad(ApiRoute.RunEnd, { runId: 'nope', inputs: [] }, 404, 'no-run');
    await bad(ApiRoute.RunEnd, { runId: started.runId, inputs: [1.5] }, 400, 'bad-request');
    await bad(ApiRoute.RunEnd, { runId: started.runId, inputs: [-1] }, 400, 'bad-request');
    await bad(ApiRoute.RunEnd, { runId: started.runId, inputs: new Array<number>(RUN_MAX_TICKS + 1).fill(0) }, 400, 'bad-request');
    // Still open after the refusals: an empty log ends it with nothing to settle.
    expect((await end(cookie, started.runId, [])).items).toEqual([]);
  });

  it('a start takes only the weapon taken from the rack (#272): the kit is given first, a weapon not on the rack is not-owned, and a refusal records no run', async () => {
    // A fresh Kindled who never asked for the holding: the start gives the kit (once) and takes the Hookblade.
    const { cookie, kindledId } = await player();
    await start(cookie);
    expect((await inv.holdings(kindledId)).filter((h) => h.place === 'rack')).toEqual([{ itemId: 'hookblade', place: 'rack', quantity: 1 }]);
    await start(cookie);
    expect((await inv.holdings(kindledId)).filter((h) => h.place === 'rack')).toEqual([{ itemId: 'hookblade', place: 'rack', quantity: 1 }]);
    // The Hookblade off the rack: the kit is never given twice, and a run can't take what isn't hanging there.
    expect((await inv.apply([{ kindledId, itemId: 'hookblade', place: 'rack', delta: -1 }], InventoryReason.Admin)).ok).toBe(true);
    const before = await handle.db.select({ id: runs.id }).from(runs).where(eq(runs.kindledId, kindledId));
    const ledgerBefore = (await inv.ledger(kindledId)).length;
    const res = await call(ApiRoute.RunStart, cookie, { body: { seed: SEED, weapon: 'hookblade' } });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({ error: 'not-owned', message: RACK_TEXT.NOT_OWNED });
    // Refused: no run recorded, the open one not abandoned.
    const after = await handle.db.select({ id: runs.id, endedAt: runs.endedAt }).from(runs).where(eq(runs.kindledId, kindledId));
    expect(after).toHaveLength(before.length);
    expect(after.filter((r) => r.endedAt === null)).toHaveLength(1);
    // The only ledger write a refused start may make is the kit (due anyway, given once by its ref); this Kindled
    // already had it, so the refusal wrote nothing at all and the rack stays empty.
    const written = (await inv.ledger(kindledId)).slice(ledgerBefore);
    expect(written.filter((r) => r.reason !== InventoryReason.Kit || r.ref !== kitRef(kindledId, r.itemId))).toEqual([]);
    expect(written).toEqual([]);
    expect((await inv.holdings(kindledId)).filter((h) => h.place === 'rack')).toEqual([]);
  });

  it('a start with rooms plays those templates (the server replays the same rooms)', async () => {
    const { cookie } = await player();
    const name = roomTemplates[1]?.name ?? '';
    const started = await start(cookie, { seed: SEED, weapon: 'hookblade', rooms: [name] });
    const run = createRun({ seed: SEED, tuning: TUNING, rooms: roomTemplates.filter((t) => t.name === name), weapon: 'hookblade', items: runItems(started.slots) });
    for (let i = 0; i < 300; i++) stepRun(run, toChest(run));
    expect((await end(cookie, started.runId, run.record.inputs)).hash).toBe(hashRunState(run.state));
  });

  it('a start whose session ended (logged out elsewhere, the cookie still sent) is refused with "Not signed in." and records no run (#457)', async () => {
    const { cookie, kindledId } = await player();
    expect((await call(ApiRoute.Logout, cookie)).statusCode).toBe(204);
    // The page still open sends its old cookie: a refusal with a line the start screen shows, never a run.
    for (const body of [{ seed: SEED, weapon: 'hookblade' }, { seed: SEED, weapon: 'hookblade', encounter: 'nutshells' }]) {
      const res = await call(ApiRoute.RunStart, cookie, { body });
      expect(res.statusCode).toBe(401);
      expect(res.json()).toEqual({ error: 'not-signed-in', message: 'Not signed in.' });
    }
    expect(await handle.db.select({ id: runs.id }).from(runs).where(eq(runs.kindledId, kindledId))).toEqual([]);
  });

  it('a start with an encounter (EF-6) records it, and the end replays that encounter', async () => {
    const { cookie } = await player();
    const started = await start(cookie, { seed: SEED, weapon: 'hookblade', encounter: 'nutshells' });
    const [row] = await handle.db.select({ encounter: runs.encounter }).from(runs).where(eq(runs.id, started.runId));
    expect(row?.encounter).toBe('nutshells');
    const tuning = withEncounter(TUNING, 'nutshells');
    const run = createRun({ seed: SEED, tuning, rooms: [...roomTemplates], weapon: 'hookblade', items: runItems(started.slots) });
    for (let i = 0; i < 60 * 60 && run.state.status === 'playing'; i++) stepRun(run, autopilot(run.state, run.params, {}));
    // The same seed and inputs in the default encounter end elsewhere: the server must have played the recorded one.
    const cave = createRun({ seed: SEED, tuning: TUNING, rooms: [...roomTemplates], weapon: 'hookblade', items: runItems(started.slots) });
    for (const input of run.record.inputs) stepRun(cave, input);
    expect(hashRunState(cave.state)).not.toBe(hashRunState(run.state));
    expect((await end(cookie, started.runId, run.record.inputs)).hash).toBe(hashRunState(run.state));
    // A start without one records none: the tuning's default.
    const plain = await start(cookie);
    const [plainRow] = await handle.db.select({ encounter: runs.encounter }).from(runs).where(eq(runs.id, plain.runId));
    expect(plainRow?.encounter).toBeNull();
  });

  it('a run on an encounter a later release no longer has ends as abandoned, settling nothing (no 500)', async () => {
    const { cookie, kindledId } = await player();
    await inv.apply([{ kindledId, itemId: 'ration', place: 'pack', delta: 2 }], 'admin');
    await call(ApiRoute.InventorySlot, cookie, { body: { slot: 0, itemId: 'ration' } });
    const started = await start(cookie, { seed: SEED, weapon: 'hookblade', encounter: 'nutshells' });
    // A rollback-free stand-in for a release that renamed the encounter: the stored name is one the server doesn't know.
    await handle.db.update(runs).set({ encounter: 'retired-encounter' }).where(eq(runs.id, started.runId));
    const ledgerBefore = (await inv.ledger(kindledId)).length;
    const packBefore = countIn((await inventoryOf(cookie)).pack, 'ration');
    for (let i = 0; i < 2; i++) {
      const res = await call(ApiRoute.RunEnd, cookie, { body: { runId: started.runId, inputs: [0, 0, 0] } });
      expect(res.statusCode).toBe(404);
      expect(res.json()).toMatchObject({ error: 'no-run' });
    }
    const [row] = await handle.db.select({ status: runs.status, endedAt: runs.endedAt, result: runs.result }).from(runs).where(eq(runs.id, started.runId));
    expect(row?.status).toBe('abandoned');
    expect(row?.endedAt).not.toBeNull();
    expect(row?.result).toBeNull();
    expect((await inv.ledger(kindledId)).length).toBe(ledgerBefore);
    expect(countIn((await inventoryOf(cookie)).pack, 'ration')).toBe(packBefore);
    // The Kindled can start (and end) the next run as usual.
    const next = await start(cookie);
    expect((await end(cookie, next.runId, [])).status).toBe('left');
  });

  it('refuses an unknown encounter, and one whose room a playtest\'s room list leaves out', async () => {
    const { cookie } = await player();
    for (const body of [
      { seed: 1, weapon: 'hookblade', encounter: 'nowhere' },
      { seed: 1, weapon: 'hookblade', encounter: 'toString' },
      { seed: 1, weapon: 'hookblade', encounter: 'nutshells', rooms: [roomTemplates[0]?.name ?? ''] },
    ]) {
      const res = await call(ApiRoute.RunStart, cookie, { body });
      expect(res.statusCode, JSON.stringify(body)).toBe(400);
      expect(res.json()).toMatchObject({ error: 'bad-request' });
    }
  });
});

describe('what a left run keeps, and the per-tide cap on finds (GAME DESIGN, The Ration)', () => {
  it('a left run credits no finds from a chest opened while its room still fought; a Ration eaten against them costs nothing', async () => {
    const { cookie, kindledId } = await player();
    await inv.apply([{ kindledId, itemId: 'ration', place: 'pack', delta: 3 }], 'admin');
    await call(ApiRoute.InventorySlot, cookie, { body: { slot: 0, itemId: 'ration' } });
    const started = await start(cookie);
    // Eat one at once, then straight to the chest, the room's Husks still standing; then leave.
    const run = play(started, [{ policy: toChest, until: firstChestOpen, press: true }]);
    expect(run.state.room.phase).not.toBe('cleared');
    const settled = await end(cookie, started.runId, run.record.inputs);
    expect(settled.status).toBe('left');
    // GAME DESIGN: the pack loses max(0, used - U), U the uncredited finds (2): the eaten one costs nothing.
    expect(settled.items).toEqual([{ itemId: 'ration', used: 1, found: 0, pack: 0, store: 0 }]);
    expect(countIn(settled.inventory.pack, 'ration')).toBe(3);
  });

  it('a left run keeps the finds of a chest opened once its room was cleared', async () => {
    const { cookie } = await player();
    const started = await start(cookie);
    const settled = await end(cookie, started.runId, play(started, clearThenChest).record.inputs, PROTOCOL_VERSION);
    expect(settled.status).toBe('left');
    // Nothing lost: `lost` is 0, and the results line is as it was.
    expect(settled.items).toEqual([{ itemId: 'ration', used: 0, found: firstChestHolds, pack: firstChestHolds, store: 0, lost: 0 }]);
  });

  it('credits at most foundPerTide (5) found Rations a tide across runs, and again from the next tide', async () => {
    const cap = foundPerTide('ration') ?? 0;
    expect(cap).toBe(5);
    const { cookie } = await player();
    const runOnce = async () => {
      const started = await start(cookie);
      return (await end(cookie, started.runId, play(started, clearThenChest).record.inputs, PROTOCOL_VERSION)).items.find((i) => i.itemId === 'ration');
    };
    const credited: number[] = [];
    const lost: (number | undefined)[] = [];
    for (let i = 0; i < 4; i++) {
      const settled = await runOnce();
      credited.push(settled?.found ?? 0);
      lost.push(settled?.lost);
    }
    // 2 + 2 + 1 (the cap's rest) + 0; the chests still opened every time.
    expect(credited).toEqual([firstChestHolds, firstChestHolds, cap - 2 * firstChestHolds, 0]);
    // Lost (#342): the surplus over the cap, the rest of each chest.
    expect(lost).toEqual([0, 0, firstChestHolds - (cap - 2 * firstChestHolds), firstChestHolds]);
    expect(countIn((await inventoryOf(cookie)).pack, 'ration')).toBe(cap);
    // At the cap, a finished run (the autopilot clears all three rooms, eating when hurt): its finds are all over the
    // cap, so none is credited, and the Rations it ate cancel against them: the pack loses max(0, used - found).
    const full = await start(cookie);
    // The autopilot, and a Ration eaten every 400 ticks (it seldom gets hurt enough to eat on its own).
    const eating: Policy = (r) => {
      const i = decodeInput(autopilot(r.state, r.params, {}));
      if (r.state.tick % 400 === 200) i.buttons |= Button.Item1;
      return encodeInput(i);
    };
    const fullRun = play(full, [{ policy: eating, until: () => false }]);
    expect(fullRun.state.status).toBe('cleared');
    const fullSettle = (await end(cookie, full.runId, fullRun.record.inputs, PROTOCOL_VERSION)).items.find((i) => i.itemId === 'ration');
    // U: everything this run's chests held (all over the cap), read from a replay of its log.
    const again = createRun({ seed: SEED, tuning: TUNING, rooms: [...roomTemplates], weapon: 'hookblade', items: runItems(full.slots) });
    let uncredited = 0;
    for (const input of fullRun.record.inputs)
      for (const e of stepRun(again, input)) if (e.type === 'chestOpened' && e.item === 'ration') uncredited += e.found;
    const used = fullSettle?.used ?? 0;
    expect(uncredited).toBeGreaterThan(0);
    expect(used).toBeGreaterThan(0);
    expect(fullSettle?.found).toBe(0);
    expect(fullSettle?.lost).toBe(uncredited);
    expect(fullSettle?.pack).toBe(-Math.max(0, used - uncredited) || 0);
    expect(countIn((await inventoryOf(cookie)).pack, 'ration')).toBe(cap + (fullSettle?.pack ?? 0));
    // The next tide: the cap is fresh.
    const saved = clock.t;
    clock.t = nextFullOfTide(clock.t).getTime() + 60_000;
    try {
      expect((await runOnce())?.found).toBe(firstChestHolds);
      expect(countIn((await inventoryOf(cookie)).pack, 'ration')).toBe(cap + (fullSettle?.pack ?? 0) + firstChestHolds);
    } finally {
      clock.t = saved;
    }
  });
});

describe('a run in production (no playtest runs)', () => {
  let prod: App;
  const pclock = { t: T0 };
  beforeAll(async () => {
    prod = await createApp({
      db: handle,
      now: () => new Date(pclock.t),
      rateLimit: {
        login: { max: 100, timeWindowMs: 60_000 },
        register: { max: 100, timeWindowMs: 60_000 },
        runStart: { max: 3, timeWindowMs: 60_000 },
        runEnd: { max: 100, timeWindowMs: 60_000 },
      },
    });
  });
  afterAll(async () => {
    // Only the HTTP side: the Colyseus matchmaker is process-wide and the main app's close shuts it down.
    await prod.http.close();
  });
  const startOn = async (cookie: string) => {
    const res = await call(ApiRoute.RunStart, cookie, { body: { seed: SEED, weapon: 'hookblade' }, on: prod });
    const json: unknown = res.json();
    if (!isRunStartResponse(json)) throw new Error(res.body);
    return json;
  };

  it('refuses a log longer than the time since the start allows (a scripted loop to a chest), and takes it once that time has passed', async () => {
    const { cookie } = await player();
    const started = await startOn(cookie);
    const run = play(started, clearThenChest);
    const ticks = run.record.inputs.length;
    expect(ticks * (1000 / 60)).toBeGreaterThan(RUN_PACE_SLACK_MS);
    // At once: refused, nothing settled, the run still open.
    const fast = await call(ApiRoute.RunEnd, cookie, { body: { runId: started.runId, inputs: run.record.inputs }, on: prod });
    expect(fast.statusCode).toBe(409);
    expect(fast.json()).toMatchObject({ error: 'run-too-fast' });
    expect(countIn((await inventoryOf(cookie)).pack, 'ration')).toBe(0);
    // The run's real length later (a 1.25 factor and 5 s of slack): settled.
    pclock.t += Math.ceil((ticks * (1000 / 60)) / 1.25);
    const ok = await call(ApiRoute.RunEnd, cookie, { body: { runId: started.runId, inputs: run.record.inputs }, on: prod });
    expect(ok.statusCode).toBe(200);
    expect(countIn((await inventoryOf(cookie)).pack, 'ration')).toBe(firstChestHolds);
  });

  it('refuses a picked encounter while the picker is off (#330), known or not, records no run, and still takes the default one', async () => {
    const { cookie, kindledId } = await player();
    const count = async () => (await handle.db.select({ id: runs.id }).from(runs).where(eq(runs.kindledId, kindledId))).length;
    for (const encounter of ['nutshells', 'nowhere']) {
      const res = await call(ApiRoute.RunStart, cookie, { body: { seed: 1, weapon: 'hookblade', encounter }, on: prod });
      expect(res.statusCode, encounter).toBe(400);
      expect(res.json()).toEqual({ error: 'bad-request', message: 'Picking an encounter is for development and testing.' });
    }
    expect(await count()).toBe(0);
    // The default is no pick, named (here) or not (the other starts of this block; three starts a minute on this app).
    const res = await call(ApiRoute.RunStart, cookie, { body: { seed: 1, weapon: 'hookblade', encounter: 'cave' }, on: prod });
    expect(res.statusCode).toBe(200);
    expect(isRunStartResponse(res.json())).toBe(true);
    expect(await count()).toBe(1);
    expect((await prod.http.inject({ method: 'GET', url: '/health' })).json()).toMatchObject({ encounterPicker: false });
  });

  it('takes a picked encounter in production once the picker is on (ENCOUNTER_PICKER on staging), and still no rooms', async () => {
    const picker = await createApp({ db: handle, now: () => new Date(pclock.t), encounterPicker: true });
    try {
      const { cookie } = await player();
      const res = await call(ApiRoute.RunStart, cookie, { body: { seed: 1, weapon: 'hookblade', encounter: 'nutshells' }, on: picker });
      expect(res.statusCode).toBe(200);
      const started: unknown = res.json();
      if (!isRunStartResponse(started)) throw new Error(res.body);
      const [row] = await handle.db.select({ encounter: runs.encounter }).from(runs).where(eq(runs.id, started.runId));
      expect(row?.encounter).toBe('nutshells');
      expect((await picker.http.inject({ method: 'GET', url: '/health' })).json()).toMatchObject({ encounterPicker: true });
      const rooms = await call(ApiRoute.RunStart, cookie, { body: { seed: 1, weapon: 'hookblade', rooms: [roomTemplates[0]?.name ?? ''] }, on: picker });
      expect(rooms.json()).toMatchObject({ error: 'bad-request' });
      // A run started on a picked encounter still ends after the picker goes off: the end replays what the start recorded.
      const off = await call(ApiRoute.RunEnd, cookie, { body: { runId: started.runId, inputs: [] }, on: prod });
      expect(off.statusCode).toBe(200);
    } finally {
      await picker.http.close();
    }
  });

  it('refuses room templates from the client', async () => {
    const { cookie } = await player();
    const res = await call(ApiRoute.RunStart, cookie, { body: { seed: 1, weapon: 'hookblade', rooms: [roomTemplates[0]?.name ?? ''] }, on: prod });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: 'bad-request' });
  });

  it('limits run starts per session, not per address', async () => {
    const a = await player();
    const b = await player();
    for (let i = 0; i < 3; i++) await startOn(a.cookie);
    const over = await call(ApiRoute.RunStart, a.cookie, { body: { seed: SEED, weapon: 'hookblade' }, on: prod });
    expect(over.statusCode).toBe(429);
    expect(over.json()).toMatchObject({ error: 'rate-limited' });
    // Another account from the same address still starts.
    expect((await startOn(b.cookie)).runId).toBeTruthy();
  });
});

describe('a run at the 20-minute cap', () => {
  it('a log of exactly RUN_MAX_TICKS settles as left at the cap (the client cuts there); one tick more is refused', async () => {
    const { cookie } = await player();
    const started = await start(cookie);
    // Clear the first room (the autopilot), open its chest, then stand there, never taking the door, until the cap.
    const run = play(started, [...clearThenChest, { policy: still, until: (r) => r.state.tick >= RUN_MAX_TICKS }]);
    expect(run.state.status).toBe('playing');
    expect(run.record.inputs).toHaveLength(RUN_MAX_TICKS);
    const over = await call(ApiRoute.RunEnd, cookie, { body: { runId: started.runId, inputs: [...run.record.inputs, 0] } });
    expect(over.statusCode).toBe(400);
    const settled = await end(cookie, started.runId, run.record.inputs);
    expect(settled.ticks).toBe(RUN_MAX_TICKS);
    expect(settled.items).toEqual([{ itemId: 'ration', used: 0, found: firstChestHolds, pack: firstChestHolds, store: 0 }]);
  }, 60_000);
});

describe('the settle arithmetic', () => {
  it("the server's slot cap is the sim's (shared slotCap and consumableKinds agree)", () => {
    for (const kind of consumableKinds(TUNING)) expect(slotCap(kind.id), kind.id).toBe(kind.stackMax);
  });

  const tally = (t: Partial<Tally>): Tally => ({ itemId: 'ration', start: 0, end: 0, found: 0, taken: 0, ...t, foundAll: t.foundAll ?? t.found ?? 0 });

  it('tallies start and end slots and the chests; used is what the slots had and took in, less what is left', () => {
    const [t] = tallyRun(
      [
        { itemId: 'ration', count: 5 },
        { itemId: 'ration', count: 2 },
      ],
      [
        { id: 'ration', count: 5 },
        { id: '', count: 0 },
      ],
      [
        { item: 'ration', count: 1, found: 2, roomCleared: false },
        { item: 'ration', count: 0, found: 1, roomCleared: true },
      ],
    );
    expect(t).toEqual({ itemId: 'ration', start: 7, end: 5, found: 3, foundAll: 3, taken: 1 });
    if (t) expect(usedOf(t)).toBe(3);
  });

  it('a left run counts only the finds of chests opened in a cleared room; taken still counts every chest', () => {
    const chests = [
      { item: 'ration', count: 2, found: 2, roomCleared: false },
      { item: 'ration', count: 1, found: 1, roomCleared: true },
    ];
    expect(tallyRun([], [{ id: 'ration', count: 3 }], chests, 'left')).toEqual([{ itemId: 'ration', start: 0, end: 3, found: 1, foundAll: 3, taken: 3 }]);
    expect(tallyRun([], [{ id: 'ration', count: 3 }], chests, 'cleared')[0]?.found).toBe(3);
  });

  it('a death counts no finds, whatever the room (#209); taken still counts every chest', () => {
    const chests = [
      { item: 'ration', count: 2, found: 2, roomCleared: false },
      { item: 'ration', count: 1, found: 1, roomCleared: true },
    ];
    expect(tallyRun([], [{ id: 'ration', count: 3 }], chests, 'dead')).toEqual([{ itemId: 'ration', start: 0, end: 3, found: 0, foundAll: 3, taken: 3 }]);
  });

  it('caps finds at what is left of the tide\'s allowance; an item without a cap keeps all', () => {
    const t = { itemId: 'ration', start: 0, end: 0, found: 4, foundAll: 4, taken: 0 };
    const cap = (id: string) => (id === 'ration' ? 5 : null);
    expect(capFinds([t], new Map([['ration', 3]]), cap)[0]?.found).toBe(2);
    expect(capFinds([t], new Map([['ration', 7]]), cap)[0]?.found).toBe(0);
    expect(capFinds([t], new Map(), cap)[0]?.found).toBe(4);
    expect(capFinds([{ ...t, itemId: 'other' }], new Map([['other', 99]]), cap)[0]?.found).toBe(4);
  });

  it('the pack loses only the Rations used beyond the uncredited finds, max(0, used - U), and gains the credited ones', () => {
    // Found in a fight on a left run (2, uncredited), one eaten: the pack is unchanged.
    expect(netChange(tally({ start: 0, end: 1, found: 0, foundAll: 2, taken: 2 }))).toBe(0);
    // Used more than U: the difference is taken (1 uncredited find, 3 used).
    expect(netChange(tally({ start: 3, end: 0, found: 0, foundAll: 1, taken: 0 }))).toBe(-2);
    // Over the cap on a finished run: 1 credited of 2 found, the uncredited one eaten: +1, nothing taken.
    expect(netChange(tally({ start: 0, end: 1, found: 1, foundAll: 2, taken: 2 }))).toBe(1);
    // Nothing uncredited: found less used, as before.
    expect(netChange(tally({ start: 2, end: 0, found: 1, taken: 1 }))).toBe(1 - 3);
  });

  it('on a death the finds are all uncredited: nothing is gained, and only the Rations brought and eaten are taken', () => {
    const dead = (start: readonly { itemId: string; count: number }[], end: number, chests: { count: number; found: number }[]) => {
      const [t] = tallyRun(start, [{ id: 'ration', count: end }], chests.map((c) => ({ item: 'ration', roomCleared: true, ...c })), 'dead');
      if (!t) throw new Error('no tally');
      return netChange(t);
    };
    // Found 3 (1 into the slots), none eaten: nothing gained; the 4 carried in stay.
    expect(dead([{ itemId: 'ration', count: 4 }], 5, [{ count: 1, found: 3 }])).toBe(0);
    // Brought 4, found 3, ate 2: the eaten count against the lost finds, the pack keeps its 4.
    expect(dead([{ itemId: 'ration', count: 4 }], 3, [{ count: 1, found: 3 }])).toBe(0);
    // Brought 5, found 1 (waiting in the loot), ate 4: 3 of the pack's are taken.
    expect(dead([{ itemId: 'ration', count: 5 }], 1, [{ count: 0, found: 1 }])).toBe(-3);
    // Brought 2 and ate both, found nothing: both are taken, as in any outcome.
    expect(dead([{ itemId: 'ration', count: 2 }], 0, [])).toBe(-2);
    // The same run cleared instead credits the finds.
    const [cleared] = tallyRun([{ itemId: 'ration', count: 4 }], [{ id: 'ration', count: 3 }], [{ item: 'ration', count: 1, found: 3, roomCleared: true }], 'cleared');
    expect(cleared && netChange(cleared)).toBe(3 - 2);
  });

  it('a gain fills the pack while it has room and sends the rest to the store; a loss the pack lacks comes off the store', () => {
    // 19 full slots of black stone and 3 Rations (one slot): 2 more fit the slot, the rest overflow.
    const pack = [
      { itemId: 'black-stone', quantity: 19 * 50 },
      { itemId: 'ration', quantity: 3 },
    ];
    expect(placeChanges([tally({ found: 6 })], pack, [])).toEqual([{ itemId: 'ration', used: 0, found: 6, pack: 2, store: 4, lost: 0 }]);
    expect(placeChanges([tally({ start: 5, end: 0 })], [{ itemId: 'ration', quantity: 2 }], [{ itemId: 'ration', quantity: 9 }])).toEqual([
      { itemId: 'ration', used: 5, found: 0, pack: -2, store: -3, lost: 0 },
    ]);
    // Never below zero: what neither place has is not taken.
    expect(placeChanges([tally({ start: 5, end: 0 })], [], [{ itemId: 'ration', quantity: 1 }])).toEqual([
      { itemId: 'ration', used: 5, found: 0, pack: 0, store: -1, lost: 0 },
    ]);
  });

  it('lost is the finds not credited, whole: a death with 3 finds and 1 eaten is USED 1, LOST 3 (#342)', () => {
    const chest = { item: 'ration', count: 3, found: 3, roomCleared: true };
    // A death: all 3 lost, the eaten one offsets nothing of that number and costs the pack nothing.
    const [dead] = tallyRun([], [{ id: 'ration', count: 2 }], [chest], 'dead');
    if (!dead) throw new Error('no tally');
    expect(lostOf(dead)).toBe(3);
    expect(placeChanges([dead], [], [])).toEqual([{ itemId: 'ration', used: 1, found: 0, pack: 0, store: 0, lost: 3 }]);
    // GAME DESIGN's own case: bring 5, eat 2, open a chest of 3, die: the pack loses 0, USED 2, LOST 3.
    const [brought] = tallyRun([{ itemId: 'ration', count: 5 }], [{ id: 'ration', count: 3 }], [{ ...chest, count: 0 }], 'dead');
    if (!brought) throw new Error('no tally');
    expect(placeChanges([brought], [{ itemId: 'ration', quantity: 5 }], [])).toEqual([{ itemId: 'ration', used: 2, found: 0, pack: 0, store: 0, lost: 3 }]);
    // A left run: only the chest opened while its room fought.
    const [left] = tallyRun([], [{ id: 'ration', count: 3 }], [{ ...chest, found: 2, count: 2, roomCleared: false }, { ...chest, found: 1, count: 1 }], 'left');
    expect(left && lostOf(left)).toBe(2);
    // A cleared run over the tide cap: the surplus (3 found, 4 of the 5 already credited this tide).
    const [capped] = capFinds(tallyRun([], [{ id: 'ration', count: 3 }], [chest], 'cleared'), new Map([['ration', 4]]), () => 5);
    if (!capped) throw new Error('no tally');
    expect(placeChanges([capped], [], [])).toEqual([{ itemId: 'ration', used: 0, found: 1, pack: 1, store: 0, lost: 2 }]);
    // Nothing lost: 0.
    const [kept] = tallyRun([], [{ id: 'ration', count: 3 }], [chest], 'cleared');
    expect(kept && lostOf(kept)).toBe(0);
  });

  it('answers lost only to a client that knows it: an older page gets the items it was built for', () => {
    const items = [{ itemId: 'ration', used: 1, found: 0, pack: 0, store: 0, lost: 3 }];
    expect(itemsFor(items, RUN_LOST_PROTOCOL)).toEqual(items);
    expect(itemsFor(items, RUN_LOST_PROTOCOL - 1)).toEqual([{ itemId: 'ration', used: 1, found: 0, pack: 0, store: 0 }]);
    expect(Object.keys(itemsFor(items, 0)[0] ?? {})).toEqual(['itemId', 'used', 'found', 'pack', 'store']);
    // A run settled before `lost` has none to send, to any client.
    expect(itemsFor([{ itemId: 'ration', used: 1, found: 0, pack: 0, store: 0 }], RUN_LOST_PROTOCOL)).toEqual([{ itemId: 'ration', used: 1, found: 0, pack: 0, store: 0 }]);
  });

  it('a found consumable no slot holds goes into the first empty slot', () => {
    expect(assignFound([null, null], [tally({ found: 1 })])).toEqual(['ration', null]);
    expect(assignFound([null, 'ration'], [tally({ found: 1 })])).toEqual([null, 'ration']);
    expect(assignFound([null, null], [tally({ found: 0, start: 1 })])).toEqual([null, null]);
  });
});
