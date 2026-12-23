import {
  ApiRoute,
  CURRENT_TELLING,
  InventoryReason,
  ITEMS,
  roomTemplates,
  SESSION_COOKIE,
  validateInteractablesData,
  type InteractablesData,
} from '@iot/shared';
import { eq } from 'drizzle-orm';
import type { LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp, type App } from '../src/app.js';
import { accounts, kindled, pickupClaims, pickupPoolClaims, pickupPools } from '../src/db/schema.js';
import { createInventory, type Inventory } from '../src/inventory/index.js';
import { pickupPoolRef, pickupRef } from '../src/pickups/pickups.js';
import { openTestPostgres, type TestPostgres } from './postgres.js';

/**
 * Racing Takes against a real Postgres (#384): what pickups.test.ts cannot show, since PGlite is one connection in
 * the process and its presses are judged one after the other whatever the code does. Here every press is a
 * transaction on a connection of its own, sent in the same turn: a counted pickup must give exactly its limit
 * (docs/design/inventory.md "Pickups": the counter is raised in one statement, "so racing presses count one at a
 * time"), and one Kindled's presses exactly one (the Kindled's lock). Needs TEST_DATABASE_URL like
 * inventory.postgres.test.ts (CI provides one).
 *
 * A counted pickup also keeps one share per Kindled (#455, `pickup_pool_claims`): one Kindled's presses at once take
 * one, and every winner of a race holds exactly one share.
 */
const url = process.env.TEST_DATABASE_URL;

if (process.env.CI && !url) throw new Error('CI must set TEST_DATABASE_URL (a Postgres service)');

const HOST = 'game.test';
const ORIGIN = `https://${HOST}`;
const NOW = new Date('2026-12-15T05:00:00Z');
/** Presses at once: under pg's default pool of 10, so each has its connection and none waits for one. */
const RACERS = 8;
const POOL = 3;
const tooltip = (text: string) => ({ who: 'tooltip', text });

const FIXTURE = {
  clearTiles: 2,
  packFull: { who: 'hint', text: 'Your pack is full.' },
  definitions: [
    { id: 'found-ration', type: 'pickup', tooltip: tooltip('Somebody left it.'), itemId: 'ration', claim: 'one-per-player' },
    { id: 'lone-sliver', type: 'pickup', tooltip: tooltip('One, and only one.'), itemId: 'wild-sliver', quantity: 2, claim: 'first-come' },
    { id: 'stone-heap', type: 'pickup', tooltip: tooltip('A heap of black stone.'), itemId: 'black-stone', quantity: 3, claim: 'shared-pool', pool: POOL },
    { id: 'deep-heap', type: 'pickup', tooltip: tooltip('A deeper heap.'), itemId: 'black-stone', quantity: 3, claim: 'shared-pool', pool: POOL },
    { id: 'far-sliver', type: 'pickup', tooltip: tooltip('One more, and only one.'), itemId: 'wild-sliver', quantity: 2, claim: 'first-come' },
  ],
  placements: [
    { template: 'Shell Gallery', id: 'found-ration', col: 16, row: 6 },
    { template: 'Shell Gallery', id: 'lone-sliver', col: 12, row: 6 },
    { template: 'Shell Gallery', id: 'stone-heap', col: 20, row: 6 },
    { template: 'Shell Gallery', id: 'deep-heap', col: 22, row: 6 },
    { template: 'Shell Gallery', id: 'far-sliver', col: 16, row: 10 },
  ],
};

function fixtureData(): InteractablesData {
  const result = validateInteractablesData(FIXTURE, { items: ITEMS, rooms: roomTemplates });
  if (!result.ok) throw new Error(`the fixture is not valid interactables data:\n${result.problems.join('\n')}`);
  return result.data;
}

describe.runIf(url)('racing Takes on Postgres', () => {
  let db: TestPostgres;
  let app: App;
  let inv: Inventory;

  beforeAll(async () => {
    if (!url) return;
    db = await openTestPostgres(url);
    inv = createInventory(db.handle.db);
    const open = { max: 1000, timeWindowMs: 60_000 };
    app = await createApp({
      db: db.handle,
      now: () => NOW,
      playtestRuns: true,
      rateLimit: { login: open, register: open, runStart: open, pickupTake: open },
      interactables: fixtureData(),
    });
  });
  afterAll(async () => {
    await app.close();
    await db.release();
  });

  const post = (route: string, cookie: string, body: unknown) =>
    app.http.inject({
      method: 'POST',
      url: route,
      headers: { host: HOST, origin: ORIGIN, 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
      payload: JSON.stringify(body),
    });
  const sessionFrom = (res: LightMyRequestResponse): string => {
    const h = res.headers['set-cookie'];
    const pair = (Array.isArray(h) ? h[0] : h)?.split(';')[0];
    if (!pair?.startsWith(`${SESSION_COOKIE}=`)) throw new Error('no session cookie');
    return pair;
  };

  let n = 0;
  /** A fresh account with a Kindled in an open run of every room. */
  async function player(): Promise<{ cookie: string; kindledId: string }> {
    const username = `racer${++n}`;
    const cookie = sessionFrom(await post(ApiRoute.Register, '', { username, password: 'correct horse' }));
    expect((await post(ApiRoute.Kindled, cookie, { name: 'Iltani', remembrance: 'tide' })).statusCode).toBe(201);
    expect((await post(ApiRoute.RunStart, cookie, { seed: 3, weapon: 'hookblade' })).statusCode).toBe(200);
    const [row] = await db.handle.db
      .select({ id: kindled.id })
      .from(kindled)
      .innerJoin(accounts, eq(accounts.id, kindled.accountId))
      .where(eq(accounts.username, username));
    if (!row) throw new Error('no kindled');
    return { cookie, kindledId: row.id };
  }
  const players = async (count: number) => {
    const out: { cookie: string; kindledId: string }[] = [];
    for (let i = 0; i < count; i++) out.push(await player());
    return out;
  };
  const take = (cookie: string, pickupId: string) => post(ApiRoute.PickupTake, cookie, { pickupId });
  const poolOf = async (pickupId: string): Promise<number> =>
    (await db.handle.db.select().from(pickupPools).where(eq(pickupPools.pickupId, pickupId)))[0]?.taken ?? 0;
  const sharesIn = (pickupId: string) => db.handle.db.select().from(pickupPoolClaims).where(eq(pickupPoolClaims.pickupId, pickupId));
  const pickupRefs = async (kindledId: string): Promise<(string | null)[]> =>
    (await inv.ledger(kindledId)).filter((e) => e.reason === InventoryReason.Pickup).map((e) => e.ref);
  /** How many answered 200, and that every other answer is the 409 of a spent claim: no press fails any other way. */
  const granted = (answers: LightMyRequestResponse[]): number => {
    for (const res of answers) {
      if (res.statusCode === 200) continue;
      expect(res.statusCode, res.body).toBe(409);
      expect(res.json()).toMatchObject({ error: 'already-taken' });
    }
    return answers.filter((res) => res.statusCode === 200).length;
  };

  it('first-come: of many Kindled pressing at once exactly one takes it', async () => {
    const racers = await players(RACERS);
    const answers = await Promise.all(racers.map((r) => take(r.cookie, 'lone-sliver')));
    expect(granted(answers)).toBe(1);
    expect(await poolOf('lone-sliver')).toBe(1);
    const refs = (await Promise.all(racers.map((r) => pickupRefs(r.kindledId)))).flat();
    expect(refs).toEqual([pickupPoolRef('lone-sliver', CURRENT_TELLING, 1)]);
    // The one share is the winner's.
    const winner = racers[answers.findIndex((res) => res.statusCode === 200)];
    expect(await sharesIn('lone-sliver')).toMatchObject([{ kindledId: winner?.kindledId, world: CURRENT_TELLING }]);
  });

  it('shared-pool: exactly the pool is given, each take under its own number, and the counter stops there', async () => {
    const racers = await players(RACERS);
    const answers = await Promise.all(racers.map((r) => take(r.cookie, 'stone-heap')));
    expect(granted(answers)).toBe(POOL);
    // Every winner is told it has left their world: a share is one take (#455).
    expect(answers.filter((res) => res.statusCode === 200 && res.json<{ gone: boolean }>().gone)).toHaveLength(POOL);
    expect(await poolOf('stone-heap')).toBe(POOL);
    const refs = (await Promise.all(racers.map((r) => pickupRefs(r.kindledId)))).flat();
    expect([...refs].sort()).toEqual(Array.from({ length: POOL }, (_, i) => pickupPoolRef('stone-heap', CURRENT_TELLING, i + 1)));
    // Each winner holds one grant, and nobody two.
    const holding = await Promise.all(racers.map(async (r) => (await inv.view(r.kindledId)).pack.find((e) => e.itemId === 'black-stone')?.quantity ?? 0));
    expect(holding.filter((q) => q === 3)).toHaveLength(POOL);
    expect(holding.filter((q) => q === 0)).toHaveLength(RACERS - POOL);
    // One share per winner, and none for the rest.
    const winners = racers.filter((_, i) => answers[i]?.statusCode === 200).map((r) => r.kindledId);
    expect((await sharesIn('stone-heap')).map((c) => c.kindledId).sort()).toEqual([...winners].sort());
  });

  it("a pool of 3: one Kindled's presses at once take one share, and leave the rest (#455)", async () => {
    const { cookie, kindledId } = await player();
    const answers = await Promise.all(Array.from({ length: RACERS }, () => take(cookie, 'deep-heap')));
    expect(granted(answers)).toBe(1);
    expect(await poolOf('deep-heap')).toBe(1);
    expect(await pickupRefs(kindledId)).toEqual([pickupPoolRef('deep-heap', CURRENT_TELLING, 1)]);
    expect(await sharesIn('deep-heap')).toMatchObject([{ kindledId }]);
    expect((await inv.view(kindledId)).pack.find((e) => e.itemId === 'black-stone')?.quantity).toBe(3);
  });

  it('a pool of 3: four Kindled each pressing twice at once give exactly the pool, each Kindled at most once (#455)', async () => {
    // deep-heap has given one take above: two are left for these four.
    const racers = await players(RACERS / 2);
    const presses = [...racers, ...racers];
    const answers = await Promise.all(presses.map((r) => take(r.cookie, 'deep-heap')));
    expect(granted(answers)).toBe(POOL - 1);
    expect(await poolOf('deep-heap')).toBe(POOL);
    const shares = await sharesIn('deep-heap');
    expect(shares).toHaveLength(POOL);
    expect(new Set(shares.map((c) => c.kindledId)).size).toBe(POOL);
    const holding = await Promise.all(racers.map(async (r) => (await inv.view(r.kindledId)).pack.find((e) => e.itemId === 'black-stone')?.quantity ?? 0));
    expect(holding.filter((q) => q === 3)).toHaveLength(POOL - 1);
    expect(holding.filter((q) => q === 0)).toHaveLength(racers.length - (POOL - 1));
    const refs = (await Promise.all(racers.map((r) => pickupRefs(r.kindledId)))).flat();
    expect([...refs].sort()).toEqual([2, 3].map((n) => pickupPoolRef('deep-heap', CURRENT_TELLING, n)));
  });

  it("first-come: one Kindled's presses at once, racing another's, give it to exactly one, once (#455)", async () => {
    const racers = await players(2);
    const presses = Array.from({ length: RACERS }, (_, i) => racers[i % 2]).filter((r) => r !== undefined);
    const answers = await Promise.all(presses.map((r) => take(r.cookie, 'far-sliver')));
    expect(granted(answers)).toBe(1);
    expect(await poolOf('far-sliver')).toBe(1);
    expect(await sharesIn('far-sliver')).toHaveLength(1);
    const refs = (await Promise.all(racers.map((r) => pickupRefs(r.kindledId)))).flat();
    expect(refs).toEqual([pickupPoolRef('far-sliver', CURRENT_TELLING, 1)]);
  });

  it("one-per-player: one Kindled's presses at once give one item and one claim", async () => {
    const { cookie, kindledId } = await player();
    const answers = await Promise.all(Array.from({ length: RACERS }, () => take(cookie, 'found-ration')));
    expect(granted(answers)).toBe(1);
    expect(await pickupRefs(kindledId)).toEqual([pickupRef('found-ration', kindledId)]);
    expect(await db.handle.db.select().from(pickupClaims).where(eq(pickupClaims.kindledId, kindledId))).toHaveLength(1);
    expect((await inv.view(kindledId)).pack.find((e) => e.itemId === 'ration')?.quantity).toBe(1);
  });
});
