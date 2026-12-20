import {
  ApiRoute,
  InventoryReason,
  isInventoryResponse,
  isPickupsResponse,
  isPickupTakeResponse,
  isRunStartResponse,
  ITEMS,
  PACK_SLOTS,
  roomTemplates,
  SESSION_COOKIE,
  slotSizeOf,
  validateInteractablesData,
  CURRENT_TELLING,
  type InteractablesData,
  type InventoryResponse,
  type PickupTakeResponse,
} from '@iot/shared';
import { and, eq } from 'drizzle-orm';
import type { InjectOptions, LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp, type App } from '../src/app.js';
import { createDb, type DbHandle } from '../src/db/client.js';
import { accounts, kindled, pickupClaims, pickupPoolClaims, pickupPools } from '../src/db/schema.js';
import { createInventory, type Inventory, type LedgerEntry } from '../src/inventory/index.js';
import { createPickups, pickupPoolRef, pickupRef, placedIn, poolLimit, roomsPlayed } from '../src/pickups/pickups.js';

/**
 * The first Pickup's server path on in-memory PGlite (docs/design/inventory.md
 * "Pickups"; docs/tasks/content-pipeline.md CP5): a Take grants the
 * definition's item through inventory.apply (reason `pickup`) and spends the
 * claim in the same transaction; a second Take, a full pack, a pickup that
 * is not where the Kindled is and a malformed or unknown id change nothing.
 *
 * The definitions here are fixtures, checked by the shipped validator against
 * the shipped items and rooms, so every claim and refusal has a case. The
 * shipped interactables.json has one thing, the Glowing Shell (#376); the
 * last test takes it through the same path.
 */
const HOST = 'game.test';
const ORIGIN = `https://${HOST}`;
const NOW = new Date('2026-12-14T02:07:00Z');
const tooltip = (text: string) => ({ who: 'tooltip', text });

const FIXTURE = {
  clearTiles: 2,
  packFull: { who: 'hint', text: 'Your pack is full.' },
  definitions: [
    { id: 'found-ration', type: 'pickup', tooltip: tooltip('Somebody left it.'), itemId: 'ration', claim: 'one-per-player' },
    { id: 'lone-sliver', type: 'pickup', tooltip: tooltip('One, and only one.'), itemId: 'wild-sliver', quantity: 2, claim: 'first-come' },
    { id: 'stone-heap', type: 'pickup', tooltip: tooltip('A heap of black stone.'), itemId: 'black-stone', quantity: 3, claim: 'shared-pool', pool: 2 },
    { id: 'hollow-find', type: 'pickup', tooltip: tooltip('In the Narrow Hollow only.'), itemId: 'ration', claim: 'one-per-player' },
    { id: 'unplaced-find', type: 'pickup', tooltip: tooltip('It stands nowhere.'), itemId: 'ration', claim: 'one-per-player' },
    // A second way to a stack-limit-1 item (the Husk lifted whole, to come): the pack holds one at a time (#456).
    { id: 'whole-husk', type: 'pickup', tooltip: tooltip('Lifted whole.'), itemId: 'glowing-shell', claim: 'shared-pool', pool: 3 },
    { id: 'old-trace', type: 'inspect', tooltip: tooltip('A trace, half washed out.') },
  ],
  placements: [
    // One definition in two cells and two rooms: the claim is the definition's, not the cell's.
    { template: 'Shell Gallery', id: 'found-ration', col: 16, row: 6 },
    { template: 'Crossing', id: 'found-ration', col: 15, row: 6 },
    { template: 'Shell Gallery', id: 'lone-sliver', col: 12, row: 6 },
    { template: 'Shell Gallery', id: 'stone-heap', col: 20, row: 6 },
    { template: 'Narrow Hollow', id: 'hollow-find', col: 15, row: 5 },
    { template: 'Shell Gallery', id: 'whole-husk', col: 22, row: 6 },
    { template: 'Shell Gallery', id: 'old-trace', col: 16, row: 10 },
  ],
};

function fixtureData(): InteractablesData {
  const result = validateInteractablesData(FIXTURE, { items: ITEMS, rooms: roomTemplates });
  if (!result.ok) throw new Error(`the fixture is not valid interactables data:\n${result.problems.join('\n')}`);
  return result.data;
}
const DATA = fixtureData();

let handle: DbHandle;
let inv: Inventory;
let app: App;

const call = (url: string, auth: string, { method = 'POST', body }: { method?: 'GET' | 'POST'; body?: unknown } = {}) => {
  const opts: InjectOptions = {
    method,
    url,
    headers: {
      host: HOST,
      ...(method === 'POST' ? { origin: ORIGIN, 'content-type': 'application/json' } : {}),
      ...(auth ? { cookie: auth } : {}),
    },
  };
  if (method === 'POST') opts.payload = JSON.stringify(body ?? {});
  return app.http.inject(opts);
};
const sessionFrom = (res: LightMyRequestResponse): string => {
  const h = res.headers['set-cookie'];
  const pair = (Array.isArray(h) ? h[0] : h)?.split(';')[0];
  if (!pair?.startsWith(`${SESSION_COOKIE}=`)) throw new Error('no session cookie');
  return pair;
};

let n = 0;
/** A fresh account with a Kindled; `run` starts a run for it (every room, or the named ones). */
async function player(run: boolean | string[] = true): Promise<{ cookie: string; kindledId: string }> {
  const username = `taker${++n}`;
  const reg = await call(ApiRoute.Register, '', { body: { username, password: 'correct horse' } });
  const cookie = sessionFrom(reg);
  expect((await call(ApiRoute.Kindled, cookie, { body: { name: 'Iltani', remembrance: 'tide' } })).statusCode).toBe(201);
  const [row] = await handle.db
    .select({ id: kindled.id })
    .from(kindled)
    .innerJoin(accounts, eq(accounts.id, kindled.accountId))
    .where(eq(accounts.username, username));
  if (!row) throw new Error('no kindled');
  if (run !== false) await startRun(cookie, run === true ? undefined : run);
  return { cookie, kindledId: row.id };
}

async function startRun(cookie: string, rooms?: string[], encounter?: string): Promise<string> {
  const res = await call(ApiRoute.RunStart, cookie, { body: { seed: 3, weapon: 'hookblade', ...(rooms ? { rooms } : {}), ...(encounter ? { encounter } : {}) } });
  const json: unknown = res.json();
  if (res.statusCode !== 200 || !isRunStartResponse(json)) throw new Error(`run start: ${res.statusCode} ${res.body}`);
  return json.runId;
}

const take = (cookie: string, pickupId: unknown) => call(ApiRoute.PickupTake, cookie, { body: { pickupId } });
async function taken(cookie: string, pickupId: string): Promise<PickupTakeResponse> {
  const res = await take(cookie, pickupId);
  const json: unknown = res.json();
  if (res.statusCode !== 200 || !isPickupTakeResponse(json)) throw new Error(`take ${pickupId}: ${res.statusCode} ${res.body}`);
  return json;
}
async function inventoryOf(cookie: string): Promise<InventoryResponse> {
  const body: unknown = (await call(ApiRoute.Inventory, cookie, { method: 'GET' })).json();
  if (!isInventoryResponse(body)) throw new Error('not an inventory');
  return body;
}
async function goneFor(cookie: string): Promise<string[]> {
  const res = await call(ApiRoute.Pickups, cookie, { method: 'GET' });
  const body: unknown = res.json();
  if (res.statusCode !== 200 || !isPickupsResponse(body)) throw new Error(`pickups: ${res.statusCode} ${res.body}`);
  return body.gone;
}
const countIn = (list: InventoryResponse['pack'], itemId: string): number => list.find((e) => e.itemId === itemId)?.quantity ?? 0;
const pickupRows = async (kindledId: string): Promise<LedgerEntry[]> => (await inv.ledger(kindledId)).filter((e) => e.reason === InventoryReason.Pickup);
const claimsOf = (kindledId: string) => handle.db.select().from(pickupClaims).where(eq(pickupClaims.kindledId, kindledId));
const poolOf = async (pickupId: string, world: string = CURRENT_TELLING): Promise<number> =>
  (await handle.db.select().from(pickupPools).where(and(eq(pickupPools.pickupId, pickupId), eq(pickupPools.world, world))))[0]?.taken ?? 0;
/** A Kindled's shares of counted pickups (`pickup_pool_claims`), in every world. */
const sharesOf = (kindledId: string) => handle.db.select().from(pickupPoolClaims).where(eq(pickupPoolClaims.kindledId, kindledId));
/** Every share of one counted pickup taken in one world. */
const sharesIn = (pickupId: string, world: string) =>
  handle.db.select().from(pickupPoolClaims).where(and(eq(pickupPoolClaims.pickupId, pickupId), eq(pickupPoolClaims.world, world)));
/** Fill every slot of the pack with twisted logs. */
async function fillPack(kindledId: string): Promise<void> {
  const full = PACK_SLOTS * (slotSizeOf('material') ?? 0);
  const result = await inv.apply([{ kindledId, itemId: 'twisted-log', place: 'pack', delta: full }], InventoryReason.Admin);
  expect(result.ok).toBe(true);
}

beforeAll(async () => {
  handle = await createDb();
  await handle.migrate();
  inv = createInventory(handle.db);
  const open = { max: 1000, timeWindowMs: 60_000 };
  app = await createApp({
    db: handle,
    now: () => NOW,
    playtestRuns: true,
    encounterPicker: true,
    rateLimit: { login: open, register: open, runStart: open, pickupTake: open },
    interactables: DATA,
  });
});
afterAll(async () => {
  await app.close();
  await handle.close();
});

describe('a Take', () => {
  it('grants what the definition says through inventory.apply, reason pickup, and writes the claim with it', async () => {
    const { cookie, kindledId } = await player();
    expect(await goneFor(cookie)).toEqual([]);
    const answer = await taken(cookie, 'found-ration');
    expect(answer).toMatchObject({ pickupId: 'found-ration', itemId: 'ration', quantity: 1, gone: true });
    expect(countIn(answer.inventory.pack, 'ration')).toBe(1);
    expect(countIn((await inventoryOf(cookie)).pack, 'ration')).toBe(1);

    const rows = await pickupRows(kindledId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      itemId: 'ration',
      place: 'pack',
      delta: 1,
      balanceAfter: 1,
      reason: 'pickup',
      ref: pickupRef('found-ration', kindledId),
      tellingId: CURRENT_TELLING,
    });
    const claims = await claimsOf(kindledId);
    expect(claims).toHaveLength(1);
    expect(claims[0]).toMatchObject({ pickupId: 'found-ration', tellingId: CURRENT_TELLING });
    expect(claims[0]?.takenAt.getTime()).toBe(NOW.getTime());
    expect(await goneFor(cookie)).toEqual(['found-ration']);
  });

  it('is refused a second time for a one-per-player pickup, in any cell and any later run, and gives nothing more', async () => {
    const { cookie, kindledId } = await player();
    await taken(cookie, 'found-ration');
    const again = await take(cookie, 'found-ration');
    expect(again.statusCode).toBe(409);
    expect(again.json()).toMatchObject({ error: 'already-taken' });
    // A new run (the old one abandoned): the claim is the Kindled's, for good.
    await startRun(cookie);
    expect((await take(cookie, 'found-ration')).json()).toMatchObject({ error: 'already-taken' });
    expect(countIn((await inventoryOf(cookie)).pack, 'ration')).toBe(1);
    expect(await pickupRows(kindledId)).toHaveLength(1);
    expect(await claimsOf(kindledId)).toHaveLength(1);
  });

  it('leaves only the taker\'s world: another Kindled still takes their own', async () => {
    const a = await player();
    const b = await player();
    await taken(a.cookie, 'found-ration');
    expect(await goneFor(b.cookie)).toEqual([]);
    expect(await taken(b.cookie, 'found-ration')).toMatchObject({ itemId: 'ration', gone: true });
    expect(await pickupRows(b.kindledId)).toHaveLength(1);
  });

  it('is refused on a full pack with LORE\'s line, writes no claim and no ledger row, and goes once a slot is free', async () => {
    const { cookie, kindledId } = await player();
    await fillPack(kindledId);
    const refused = await take(cookie, 'found-ration');
    expect(refused.statusCode).toBe(409);
    expect(refused.json()).toEqual({ error: 'pack-full', message: 'Your pack is full.' });
    expect(await claimsOf(kindledId)).toEqual([]);
    expect(await pickupRows(kindledId)).toEqual([]);
    expect(await goneFor(cookie)).toEqual([]);
    expect(countIn((await inventoryOf(cookie)).pack, 'ration')).toBe(0);

    // The thing still stands: a slot freed, the same press takes it.
    const freed = await call(ApiRoute.InventoryMove, cookie, { body: { itemId: 'twisted-log', from: 'pack', to: 'store', quantity: slotSizeOf('material') } });
    expect(freed.statusCode).toBe(200);
    expect(await taken(cookie, 'found-ration')).toMatchObject({ itemId: 'ration', quantity: 1 });
    expect(await claimsOf(kindledId)).toHaveLength(1);
  });

  it('ignores a malformed body: 400, nothing written', async () => {
    const { cookie, kindledId } = await player();
    for (const body of [
      {},
      { pickupId: 5 },
      { pickupId: null },
      { pickupId: '' },
      { pickupId: 'Found Ration' },
      { pickupId: 'found_ration' },
      { pickupId: ['found-ration'] },
      { pickupId: `a${'-a'.repeat(40)}` },
      { pickupId: 'found-ration', itemId: 'sealed-gin' },
      { pickupId: 'found-ration', quantity: 99 },
      { pickupId: 'found-ration', kindledId },
    ]) {
      const res = await call(ApiRoute.PickupTake, cookie, { body });
      expect(res.statusCode, JSON.stringify(body)).toBe(400);
      expect(res.json()).toMatchObject({ error: 'bad-request' });
    }
    expect(await inv.ledger(kindledId)).toEqual((await inv.ledger(kindledId)).filter((e) => e.reason !== 'pickup'));
    expect(await claimsOf(kindledId)).toEqual([]);
  });

  it('ignores an unknown pickup, a thing that is no pickup and one placed nowhere: 404, nothing written', async () => {
    const { cookie, kindledId } = await player();
    for (const pickupId of ['no-such-thing', 'old-trace', 'unplaced-find', 'glowing-shell']) {
      const res = await take(cookie, pickupId);
      expect(res.statusCode, pickupId).toBe(404);
      expect(res.json()).toMatchObject({ error: 'no-pickup' });
    }
    expect(await pickupRows(kindledId)).toEqual([]);
    expect(await claimsOf(kindledId)).toEqual([]);
  });

  it('needs the Kindled to be where the thing stands: an open run that plays a room it is placed in', async () => {
    // No run: the Kindled is on the holding.
    const home = await player(false);
    expect((await take(home.cookie, 'found-ration')).json()).toMatchObject({ error: 'no-pickup' });
    expect(await claimsOf(home.kindledId)).toEqual([]);
    // A run without the Narrow Hollow: the thing placed only there is not in it; the one in the Crossing is.
    const away = await player(['Shell Gallery', 'Crossing', 'Core Ring', 'Spill']);
    expect((await take(away.cookie, 'hollow-find')).json()).toMatchObject({ error: 'no-pickup' });
    expect(await taken(away.cookie, 'found-ration')).toMatchObject({ itemId: 'ration' });
    // Every room: it is.
    const all = await player();
    expect(await taken(all.cookie, 'hollow-find')).toMatchObject({ itemId: 'ration' });
  });

  it('an encounter that names all its rooms plays only those, though the run lists none (#384)', async () => {
    // unwritten-test is fought in the Core Ring and the Spill: nothing of the Shell Gallery or the Narrow Hollow is in it.
    const { cookie, kindledId } = await player(false);
    await startRun(cookie, undefined, 'unwritten-test');
    for (const pickupId of ['found-ration', 'hollow-find', 'lone-sliver']) {
      const res = await take(cookie, pickupId);
      expect(res.statusCode, pickupId).toBe(404);
      expect(res.json()).toMatchObject({ error: 'no-pickup' });
    }
    expect(await pickupRows(kindledId)).toEqual([]);
    expect(await claimsOf(kindledId)).toEqual([]);
    expect(await poolOf('lone-sliver')).toBe(0);
  });

  it('needs a session and a Kindled', async () => {
    expect((await take('', 'found-ration')).statusCode).toBe(401);
    expect((await call(ApiRoute.Pickups, '', { method: 'GET' })).statusCode).toBe(401);
    const reg = await call(ApiRoute.Register, '', { body: { username: `nobody${++n}`, password: 'correct horse' } });
    const cookie = sessionFrom(reg);
    expect((await take(cookie, 'found-ration')).json()).toMatchObject({ error: 'no-kindled' });
    expect((await call(ApiRoute.Pickups, cookie, { method: 'GET' })).json()).toMatchObject({ error: 'no-kindled' });
  });
});

describe('the counted claims', () => {
  it('first-come: the first to take it takes it from everyone', async () => {
    const a = await player();
    const b = await player();
    const first = await taken(a.cookie, 'lone-sliver');
    expect(first).toMatchObject({ itemId: 'wild-sliver', quantity: 2, gone: true });
    expect(countIn(first.inventory.pack, 'wild-sliver')).toBe(2);
    expect((await pickupRows(a.kindledId))[0]).toMatchObject({ delta: 2, ref: pickupPoolRef('lone-sliver', CURRENT_TELLING, 1) });
    for (const cookie of [a.cookie, b.cookie]) {
      const res = await take(cookie, 'lone-sliver');
      expect(res.statusCode).toBe(409);
      expect(res.json()).toMatchObject({ error: 'already-taken' });
      expect(await goneFor(cookie)).toContain('lone-sliver');
    }
    expect(await pickupRows(b.kindledId)).toEqual([]);
    expect(await poolOf('lone-sliver')).toBe(1);
    // The taker's share is kept in the counted claims' own table (#455), not in pickup_claims; the other holds none.
    expect(await claimsOf(a.kindledId)).toEqual([]);
    const shares = await sharesOf(a.kindledId);
    expect(shares).toMatchObject([{ pickupId: 'lone-sliver', world: CURRENT_TELLING }]);
    expect(shares[0]?.takenAt.getTime()).toBe(NOW.getTime());
    expect(await sharesOf(b.kindledId)).toEqual([]);
  });

  it('shared-pool: a refused grant gives its take back; the pool gives its takes and then is gone for everyone', async () => {
    const a = await player();
    const b = await player();
    const c = await player();
    // A full pack: the counter raised in the Take's transaction is rolled back with it.
    await fillPack(c.kindledId);
    expect((await take(c.cookie, 'stone-heap')).json()).toEqual({ error: 'pack-full', message: 'Your pack is full.' });
    expect(await poolOf('stone-heap')).toBe(0);
    expect(await sharesOf(c.kindledId)).toEqual([]);
    expect(await pickupRows(c.kindledId)).toEqual([]);

    // Taken, it is gone for its taker (one share each, #455) and stands for the others while takes are left.
    expect(await taken(a.cookie, 'stone-heap')).toMatchObject({ itemId: 'black-stone', quantity: 3, gone: true });
    expect(await goneFor(a.cookie)).toContain('stone-heap');
    expect(await goneFor(b.cookie)).not.toContain('stone-heap');
    // A second press by the taker, with a take left in the pool: refused, and the pool keeps it.
    const again = await take(a.cookie, 'stone-heap');
    expect(again.statusCode).toBe(409);
    expect(again.json()).toMatchObject({ error: 'already-taken' });
    expect(await poolOf('stone-heap')).toBe(1);
    expect(await pickupRows(a.kindledId)).toHaveLength(1);
    expect(await taken(b.cookie, 'stone-heap')).toMatchObject({ quantity: 3, gone: true });
    expect(await poolOf('stone-heap')).toBe(2);
    for (const cookie of [a.cookie, b.cookie, c.cookie]) {
      expect((await take(cookie, 'stone-heap')).json()).toMatchObject({ error: 'already-taken' });
      expect(await goneFor(cookie)).toContain('stone-heap');
    }
    expect(await poolOf('stone-heap')).toBe(2);
    expect(countIn((await inventoryOf(a.cookie)).pack, 'black-stone')).toBe(3);
    expect((await pickupRows(b.kindledId))[0]).toMatchObject({ ref: pickupPoolRef('stone-heap', CURRENT_TELLING, 2) });
  });

  it("is refused while the pack holds all it may of the item (stack-limit, LORE's pack-full line), keeps no share and no take, and goes once the first is stored (#456)", async () => {
    const { cookie, kindledId } = await player();
    // One Shell carried already, from somewhere else.
    expect((await inv.apply([{ kindledId, itemId: 'glowing-shell', place: 'pack', delta: 1 }], InventoryReason.Admin)).ok).toBe(true);
    const refused = await take(cookie, 'whole-husk');
    expect(refused.statusCode).toBe(409);
    expect(refused.json()).toEqual({ error: 'stack-limit', message: 'Your pack is full.' });
    // Nothing written: one Shell, no ledger row, no share, and the pool's take given back.
    expect(countIn((await inventoryOf(cookie)).pack, 'glowing-shell')).toBe(1);
    expect(await pickupRows(kindledId)).toEqual([]);
    expect(await sharesOf(kindledId)).toEqual([]);
    expect(await poolOf('whole-husk')).toBe(0);
    expect(await goneFor(cookie)).not.toContain('whole-husk');

    // The one carried put in the store, the same press takes the Kindled's share.
    const stored = await call(ApiRoute.InventoryMove, cookie, { body: { itemId: 'glowing-shell', from: 'pack', to: 'store', quantity: 1 } });
    expect(stored.statusCode).toBe(200);
    expect(await taken(cookie, 'whole-husk')).toMatchObject({ itemId: 'glowing-shell', quantity: 1, gone: true });
    expect(await poolOf('whole-husk')).toBe(1);
    expect(await sharesOf(kindledId)).toMatchObject([{ pickupId: 'whole-husk' }]);
    // And it cannot be carried back beside it: the move is refused the same way.
    const back = await call(ApiRoute.InventoryMove, cookie, { body: { itemId: 'glowing-shell', from: 'store', to: 'pack', quantity: 1 } });
    expect(back.statusCode).toBe(409);
    expect(back.json()).toEqual({ error: 'stack-limit', message: 'Pack: Glowing Shell full (1).' });
    // A share is one take (#455): a second press is refused as taken (the claim is read before the pack), with takes left.
    expect((await take(cookie, 'whole-husk')).json()).toMatchObject({ error: 'already-taken' });
    expect(await poolOf('whole-husk')).toBe(1);
  });

  it('counts per world: another world has the thing still', async () => {
    const a = await player();
    const elsewhere = createPickups(handle.db, inv, { data: DATA, world: 'fixture-world' });
    expect(await elsewhere.gone(a.kindledId)).toEqual({ gone: [] });
    const result = await elsewhere.take(a.kindledId, 'lone-sliver', NOW);
    expect(result).toMatchObject({ ok: true, value: { itemId: 'wild-sliver', gone: true } });
    expect(await elsewhere.take(a.kindledId, 'lone-sliver', NOW)).toMatchObject({ ok: false, error: 'already-taken' });
    expect(await elsewhere.gone(a.kindledId)).toEqual({ gone: ['lone-sliver'] });
    // The share is per world too: the same Kindled takes its own in a third.
    const third = createPickups(handle.db, inv, { data: DATA, world: 'fixture-world-3' });
    expect(await third.gone(a.kindledId)).toEqual({ gone: [] });
    expect(await third.take(a.kindledId, 'lone-sliver', NOW)).toMatchObject({ ok: true, value: { gone: true } });
    expect((await sharesOf(a.kindledId)).map((c) => c.world).sort()).toEqual(['fixture-world', 'fixture-world-3']);
  });
});

/**
 * One share per Kindled, per definition and world (#455; Game design -> "Claims and what the player sees"). Every
 * press here is sent in the same turn, each in a transaction of its own, in a world of the test's own so its pool
 * starts full. PGlite is one connection, so these transactions queue on it; pickups.postgres.test.ts sends the same
 * presses over connections that truly race.
 */
describe('one share of a counted pickup per Kindled (#455)', () => {
  const PRESSES = 30;
  const inWorld = (world: string) => createPickups(handle.db, inv, { data: DATA, world });
  const kindledIds = async (count: number): Promise<string[]> => {
    const ids: string[] = [];
    for (let i = 0; i < count; i++) ids.push((await player()).kindledId);
    return ids;
  };
  type Answer = Awaited<ReturnType<ReturnType<typeof inWorld>['take']>>;
  /** How many presses took; every other one must be the refusal of a spent claim. */
  const tookOf = (answers: Answer[]): number => {
    for (const a of answers) if (!a.ok) expect(a.error).toBe('already-taken');
    return answers.filter((a) => a.ok).length;
  };
  /** The counter, the shares and the ledger of one counted pickup in one world say the same `count` takes, each Kindled once. */
  async function agree(pickupId: string, world: string, ids: string[], count: number, itemId: string, quantity: number): Promise<void> {
    expect(await poolOf(pickupId, world)).toBe(count);
    const shares = await sharesIn(pickupId, world);
    expect(shares).toHaveLength(count);
    const refs: (string | null)[] = [];
    for (const id of ids) {
      const rows = (await pickupRows(id)).filter((e) => e.ref?.startsWith(`pickup:${pickupId}:${world}:`));
      const held = countIn((await inv.view(id)).pack, itemId);
      const share = shares.filter((c) => c.kindledId === id);
      // A Kindled with a share has exactly one ledger row and one grant; one without has neither.
      expect(share.length).toBeLessThanOrEqual(1);
      expect(rows).toHaveLength(share.length);
      expect(held).toBe(share.length * quantity);
      for (const row of rows) expect(row).toMatchObject({ itemId, delta: quantity, reason: 'pickup' });
      refs.push(...rows.map((e) => e.ref));
    }
    // Every take under its own number, 1 to the counter.
    expect(refs.sort()).toEqual(Array.from({ length: count }, (_, i) => pickupPoolRef(pickupId, world, i + 1)));
  }

  it('a pool of 3, one Kindled pressing 30 times at once, takes one', async () => {
    const world = 'race-one-kindled';
    const pickups = inWorld(world);
    const [id] = await kindledIds(1);
    if (!id) throw new Error('no kindled');
    const husk = DATA.definitions.find((d) => d.id === 'whole-husk');
    expect(husk?.type === 'pickup' ? poolLimit(husk) : null).toBe(3);
    const answers = await Promise.all(Array.from({ length: PRESSES }, () => pickups.take(id, 'whole-husk', NOW)));
    expect(tookOf(answers)).toBe(1);
    await agree('whole-husk', world, [id], 1, 'glowing-shell', 1);
    // Two takes are left for the others, and the thing is gone for the one that took.
    expect(await pickups.gone(id)).toEqual({ gone: ['whole-husk'] });
    const [other] = await kindledIds(1);
    if (!other) throw new Error('no kindled');
    expect(await pickups.gone(other)).toEqual({ gone: [] });
    // And 30 more, one after the other, take nothing.
    for (let i = 0; i < PRESSES; i++) expect(await pickups.take(id, 'whole-husk', NOW)).toMatchObject({ ok: false, error: 'already-taken' });
    await agree('whole-husk', world, [id], 1, 'glowing-shell', 1);
  });

  it('a pool of 3, six Kindled each pressing 5 times at once: exactly 3 take, each once, and the ledger and the counter agree', async () => {
    const world = 'race-pool';
    const pickups = inWorld(world);
    const ids = await kindledIds(6);
    const presses = ids.flatMap((id) => Array.from({ length: 5 }, () => id));
    const answers = await Promise.all(presses.map((id) => pickups.take(id, 'whole-husk', NOW)));
    expect(tookOf(answers)).toBe(3);
    // No Kindled took twice.
    const takers = presses.filter((_, i) => answers[i]?.ok);
    expect(new Set(takers).size).toBe(3);
    await agree('whole-husk', world, ids, 3, 'glowing-shell', 1);
    for (const id of ids) expect(await pickups.gone(id)).toEqual({ gone: ['whole-husk'] });
    // Empty: nobody takes more.
    for (const id of ids) expect(await pickups.take(id, 'whole-husk', NOW)).toMatchObject({ ok: false, error: 'already-taken' });
    await agree('whole-husk', world, ids, 3, 'glowing-shell', 1);
  });

  it('first-come, six Kindled each pressing 5 times at once: it goes to exactly one, once', async () => {
    const world = 'race-first-come';
    const pickups = inWorld(world);
    const ids = await kindledIds(6);
    const presses = ids.flatMap((id) => Array.from({ length: 5 }, () => id));
    const answers = await Promise.all(presses.map((id) => pickups.take(id, 'lone-sliver', NOW)));
    expect(tookOf(answers)).toBe(1);
    await agree('lone-sliver', world, ids, 1, 'wild-sliver', 2);
    for (const id of ids) expect(await pickups.gone(id)).toEqual({ gone: ['lone-sliver'] });
  });

  it('a refused grant (pack-full) leaves no share, no ledger row and no change of the counter, among presses that take', async () => {
    const world = 'race-refused';
    const pickups = inWorld(world);
    const [full, a, b] = await kindledIds(3);
    if (!full || !a || !b) throw new Error('no kindled');
    await fillPack(full);
    // Alone: the counter is not even made.
    expect(await pickups.take(full, 'stone-heap', NOW)).toEqual({ ok: false, error: 'pack-full', message: 'Your pack is full.' });
    expect(await pickups.take(full, 'lone-sliver', NOW)).toMatchObject({ ok: false, error: 'pack-full' });
    expect(await poolOf('stone-heap', world)).toBe(0);
    expect(await poolOf('lone-sliver', world)).toBe(0);
    expect(await handle.db.select().from(pickupPools).where(eq(pickupPools.world, world))).toEqual([]);
    expect(await sharesOf(full)).toEqual([]);
    expect(await pickupRows(full)).toEqual([]);
    // Among others pressing at once: the pool of 2 goes to the two whose packs took it, whatever the order.
    const presses = [full, a, full, b, full, a, b, full];
    const answers = await Promise.all(presses.map((id) => pickups.take(id, 'stone-heap', NOW)));
    presses.forEach((id, i) => {
      // The full pack is refused for itself while a take is left, and told it is gone once none is.
      if (id === full) expect(['pack-full', 'already-taken']).toContain(answers[i]?.ok === false ? answers[i].error : 'took');
    });
    expect(answers.filter((r) => r.ok)).toHaveLength(2);
    expect(await sharesOf(full)).toEqual([]);
    expect(await pickupRows(full)).toEqual([]);
    await agree('stone-heap', world, [full, a, b], 2, 'black-stone', 3);
    expect(await pickups.gone(full)).toEqual({ gone: ['stone-heap'] });
  });
});

describe('the pickups module', () => {
  it('never grants twice under one ref, even with the claim row gone', async () => {
    const { cookie, kindledId } = await player();
    await taken(cookie, 'found-ration');
    await handle.db.delete(pickupClaims).where(eq(pickupClaims.kindledId, kindledId));
    expect((await take(cookie, 'found-ration')).json()).toMatchObject({ error: 'already-taken' });
    expect(countIn((await inventoryOf(cookie)).pack, 'ration')).toBe(1);
    expect(await pickupRows(kindledId)).toHaveLength(1);
  });

  it('answers an unknown Kindled without writing', async () => {
    const pickups = createPickups(handle.db, inv, { data: DATA });
    expect(await pickups.take('00000000-0000-4000-8000-000000000000', 'found-ration', NOW)).toMatchObject({ ok: false, error: 'unknown-kindled' });
  });

  it('reads the limit from the claim and the rooms from the placements', () => {
    const def = (id: string) => {
      const found = DATA.definitions.find((d) => d.id === id);
      if (found?.type !== 'pickup') throw new Error(`no pickup ${id}`);
      return found;
    };
    expect(poolLimit(def('found-ration'))).toBeNull();
    expect(poolLimit(def('lone-sliver'))).toBe(1);
    expect(poolLimit(def('stone-heap'))).toBe(2);
    const every = roomTemplates.map((t) => t.name);
    // The default encounter names no room: any template of the run's may come (null: every one of rooms.json).
    expect(roomsPlayed({ rooms: null, encounter: null })).toEqual(every);
    expect(roomsPlayed({ rooms: ['Narrow Hollow'], encounter: null })).toEqual(['Narrow Hollow']);
    // One that names them all plays those alone, with or without a playtest's list; one the server has not plays none.
    expect(roomsPlayed({ rooms: null, encounter: 'unwritten-test' })).toEqual(['Core Ring', 'Spill']);
    expect(roomsPlayed({ rooms: every, encounter: 'unwritten-test' })).toEqual(['Core Ring', 'Spill']);
    expect(roomsPlayed({ rooms: null, encounter: 'no-such-encounter' })).toEqual([]);
    expect(placedIn(def('hollow-find'), every, DATA)).toBe(true);
    expect(placedIn(def('hollow-find'), ['Narrow Hollow'], DATA)).toBe(true);
    expect(placedIn(def('hollow-find'), ['Shell Gallery'], DATA)).toBe(false);
    expect(placedIn(def('unplaced-find'), every, DATA)).toBe(false);
  });

  it('the shipped interactables.json: the Glowing Shell is taken once per Kindled, in a run that has the Shell Gallery (#376)', async () => {
    const shipped = createPickups(handle.db, inv);
    // No run, or a run without the room it stands in: nothing.
    const home = await player(false);
    expect(await shipped.take(home.kindledId, 'glowing-shell', NOW)).toMatchObject({ ok: false, error: 'no-pickup' });
    const away = await player(['Crossing']);
    expect(await shipped.take(away.kindledId, 'glowing-shell', NOW)).toMatchObject({ ok: false, error: 'no-pickup' });
    expect(await pickupRows(away.kindledId)).toEqual([]);

    const { cookie, kindledId } = await player();
    expect(await shipped.gone(kindledId)).toEqual({ gone: [] });
    const first = await shipped.take(kindledId, 'glowing-shell', NOW);
    expect(first).toMatchObject({ ok: true, value: { pickupId: 'glowing-shell', itemId: 'glowing-shell', quantity: 1, gone: true } });
    // One Shell, in the pack (a lore item takes one slot), through the ledger, with its claim.
    expect((await inventoryOf(cookie)).pack).toEqual([{ itemId: 'glowing-shell', quantity: 1 }]);
    expect(await pickupRows(kindledId)).toMatchObject([
      { itemId: 'glowing-shell', place: 'pack', delta: 1, balanceAfter: 1, ref: pickupRef('glowing-shell', kindledId) },
    ]);
    expect(await claimsOf(kindledId)).toMatchObject([{ pickupId: 'glowing-shell' }]);
    expect(await shipped.gone(kindledId)).toEqual({ gone: ['glowing-shell'] });
    // Never a second, in this run or the next.
    expect(await shipped.take(kindledId, 'glowing-shell', NOW)).toMatchObject({ ok: false, error: 'already-taken' });
    await startRun(cookie);
    expect(await shipped.take(kindledId, 'glowing-shell', NOW)).toMatchObject({ ok: false, error: 'already-taken' });
    expect(await pickupRows(kindledId)).toHaveLength(1);
    // Another Kindled takes their own.
    const other = await player();
    expect(await shipped.take(other.kindledId, 'glowing-shell', NOW)).toMatchObject({ ok: true, value: { gone: true } });
  });
});
