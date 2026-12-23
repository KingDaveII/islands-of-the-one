import { ApiErrorCode, INTERACTABLE_TYPES, INTERACTABLES, OPTIONAL_SPRITE_SHEETS, pickupBareSheetName, pickupSheetName, type InteractableType, type PickupsResponse, type PickupTakeResponse } from '@iot/shared';
import { describe, expect, it } from 'vitest';
import type { ApiResult } from '../api.js';
import type { Interactable } from './interact.js';
import { interactables } from './interact.js';
import { AnswerLine, GoneAsk, PickupWorld, placedPickups, promptable, TAKE_FLOAT_DRAW, takeFloat, takeOutcome, tipNow } from './pickupView.js';

const SHELL: Interactable = { id: 'glowing-shell', type: 'pickup', x: 1000, y: 2000, label: 'TAKE', tooltip: 'A shell.' };
const TRACE: Interactable = { id: 'a-trace', type: 'inspect', x: 5000, y: 2000, label: 'LOOK', tooltip: 'A trace.' };

/** Every type's press does something: the tests of what a pickup's state does to the prompt. */
const all = (): boolean => true;
/** What the run scene handles today: the Take. */
const takeOnly = (type: InteractableType): boolean => type === 'pickup';

const inventory = { pack: [], store: [], purse: [], rack: [], slots: [null, null] } as unknown as PickupTakeResponse['inventory'];
const granted = (gone = true): ApiResult<PickupTakeResponse> => ({
  ok: true,
  value: { pickupId: 'glowing-shell', itemId: 'glowing-shell', quantity: 1, gone, inventory },
});
const refused = (error: ApiErrorCode | 'unreachable', message = '', status = 409): ApiResult<PickupTakeResponse> => ({ ok: false, status, error, message });

describe('a placed Pickup in a run (#377)', () => {
  it('shows nothing of a pickup until the server has said what is gone: no thing, no bare cell, no prompt', () => {
    const world = new PickupWorld();
    expect(world.known).toBe(false);
    expect(placedPickups([SHELL, TRACE], world)).toEqual([]);
    // Another type of thing is not a pickup: with a press of its own, its prompt would not wait for the server.
    expect(promptable([SHELL, TRACE], world, all)).toEqual([TRACE]);
    expect(world.begin('glowing-shell')).toBe(false);
  });

  it('stands with its prompt while it is in the Kindled\'s world, and is its bare cell without a prompt once gone', () => {
    const world = new PickupWorld();
    world.setGone([]);
    expect(placedPickups([SHELL, TRACE], world)).toEqual([{ id: 'glowing-shell', x: 1000, y: 2000, look: 'standing' }]);
    expect(promptable([SHELL, TRACE], world, all)).toEqual([SHELL, TRACE]);

    const second = new PickupWorld();
    second.setGone(['glowing-shell']);
    expect(placedPickups([SHELL], second)).toEqual([{ id: 'glowing-shell', x: 1000, y: 2000, look: 'bare' }]);
    expect(promptable([SHELL], second, all)).toEqual([]);
    expect(second.begin('glowing-shell')).toBe(false);
  });

  it('a granted Take leaves the bare cell at once and floats +1 GLOWING SHELL, the item\'s name from items.json', () => {
    const world = new PickupWorld();
    world.setGone([]);
    expect(world.begin('glowing-shell')).toBe(true);
    // One Take at a time: a second press before the answer sends nothing.
    expect(world.begin('glowing-shell')).toBe(false);
    expect(world.answer('glowing-shell', granted())).toEqual({ kind: 'taken', float: '+1 GLOWING SHELL', gone: true });
    expect(world.look('glowing-shell')).toBe('bare');
    expect(takeFloat('glowing-shell', 1)).toBe('+1 GLOWING SHELL');
    expect(takeFloat('no-such-thing', 2)).toBe('+2 NO SUCH THING');
  });

  it('the Take float is dark ink, not spark-amber: no colour (so no shadow), 900 ms, rising from over the thing (#475)', () => {
    // `Fx.float` with no colour draws a `worldWord` (Palette.worldInk, nothing under it); any colour draws it shadowed.
    // No colour at all, so not Palette.spark (the amber it was) nor any other.
    expect(TAKE_FLOAT_DRAW.color).toBeUndefined();
    expect(TAKE_FLOAT_DRAW).toEqual({ rise: 14, ms: 900 });
  });

  it('a share of a pool that is not empty leaves the thing standing, and it can be pressed again', () => {
    const world = new PickupWorld();
    world.setGone([]);
    world.begin('glowing-shell');
    expect(world.answer('glowing-shell', granted(false))).toMatchObject({ kind: 'taken', gone: false });
    expect(world.look('glowing-shell')).toBe('standing');
    expect(world.begin('glowing-shell')).toBe(true);
  });

  it('a full pack answers with the server\'s line on every refused press; the thing stands and the prompt stays', () => {
    const world = new PickupWorld();
    world.setGone([]);
    for (let press = 0; press < 3; press++) {
      expect(world.begin('glowing-shell')).toBe(true);
      expect(world.answer('glowing-shell', refused(ApiErrorCode.PackFull, 'Your pack is full.'))).toEqual({ kind: 'full', line: 'Your pack is full.' });
      expect(world.look('glowing-shell')).toBe('standing');
      expect(promptable([SHELL], world, all)).toEqual([SHELL]);
    }
    // The line is LORE's, from interactables.json, when the answer carries none; a stack-limit refusal shows the same one.
    expect(INTERACTABLES.packFull?.text).toBe('Your pack is full.');
    expect(takeOutcome(refused(ApiErrorCode.PackFull))).toEqual({ kind: 'full', line: 'Your pack is full.' });
    expect(takeOutcome(refused(ApiErrorCode.StackLimit, 'Too many.'))).toEqual({ kind: 'full', line: 'Your pack is full.' });
  });

  it('a spent claim leaves the bare cell quietly; a thing that is not here goes without one', () => {
    const world = new PickupWorld();
    world.setGone([]);
    world.begin('glowing-shell');
    expect(world.answer('glowing-shell', refused(ApiErrorCode.AlreadyTaken))).toEqual({ kind: 'gone' });
    expect(world.look('glowing-shell')).toBe('bare');

    const other = new PickupWorld();
    other.setGone([]);
    other.begin('glowing-shell');
    expect(other.answer('glowing-shell', refused(ApiErrorCode.NoPickup, '', 404))).toEqual({ kind: 'absent' });
    expect(other.look('glowing-shell')).toBeNull();
    expect(placedPickups([SHELL], other)).toEqual([]);
    expect(promptable([SHELL], other, all)).toEqual([]);
  });

  it('anything else (the rate limit, no answer, a session that ended) leaves it standing, to be pressed again', () => {
    const world = new PickupWorld();
    world.setGone([]);
    for (const error of [ApiErrorCode.RateLimited, 'unreachable', ApiErrorCode.NotSignedIn] as const) {
      expect(world.begin('glowing-shell')).toBe(true);
      expect(world.answer('glowing-shell', refused(error, 'x', 0))).toEqual({ kind: 'stands' });
      expect(world.look('glowing-shell')).toBe('standing');
    }
  });

  it('a Take answered before the gone list stays gone when the list arrives', () => {
    const world = new PickupWorld();
    world.setGone([]);
    world.begin('glowing-shell');
    world.answer('glowing-shell', granted());
    world.setGone([]);
    expect(world.look('glowing-shell')).toBe('bare');
  });
});

describe('a prompt only where a press does something (#464)', () => {
  it('a thing of a type with no handler never prompts; with the Take alone, only a standing pickup does', () => {
    const world = new PickupWorld();
    world.setGone([]);
    const one = (type: InteractableType, i: number): Interactable => ({ id: `thing-${i}`, type, x: 100 * i, y: 0, label: 'X', tooltip: '' });
    const things = INTERACTABLE_TYPES.map(one);
    expect(things).toHaveLength(7);
    // No handler at all: nothing prompts, the standing pickup included.
    expect(promptable(things, world, () => false)).toEqual([]);
    // The run scene's one handler: the pickup, and none of inspect, talk, use, station, board or sign.
    expect(promptable(things, world, takeOnly).map((t) => t.type)).toEqual(['pickup']);
    expect(promptable([SHELL, TRACE], world, takeOnly)).toEqual([SHELL]);
    // A handler for another type brings its prompt, and only its own.
    expect(promptable(things, world, (type) => type === 'talk' || type === 'pickup').map((t) => t.type)).toEqual(['talk', 'pickup']);
    // A handler is not enough for a pickup that does not stand.
    world.setGone(['glowing-shell']);
    expect(promptable([SHELL, TRACE], world, takeOnly)).toEqual([]);
  });
});

describe('asking what is gone (GET /api/pickups, #464)', () => {
  const failed: ApiResult<PickupsResponse> = { ok: false, status: 0, error: 'unreachable', message: '' };
  const answered = (gone: string[]): ApiResult<PickupsResponse> => ({ ok: true, value: { gone } });
  /** An asker whose questions get `answers` in order (a rejection for 'throw'), counting them. */
  function asker(world: PickupWorld, answers: (ApiResult<PickupsResponse> | 'throw')[]) {
    const count = { asked: 0 };
    const ask = new GoneAsk(world, () => {
      const next = answers[count.asked++] ?? failed;
      return next === 'throw' ? Promise.reject(new Error('no network')) : Promise.resolve(next);
    });
    return { ask, count };
  }
  /** Lets every promise in flight settle. */
  const settle = async (): Promise<void> => {
    for (let i = 0; i < 10; i++) await Promise.resolve();
  };

  it('asks once when the answer comes, and never again', async () => {
    const world = new PickupWorld();
    const { ask, count } = asker(world, [answered(['glowing-shell'])]);
    ask.want();
    // A second room entered while the question is on its way asks nothing more.
    ask.want();
    await settle();
    expect(count.asked).toBe(1);
    expect(world.look('glowing-shell')).toBe('bare');
    ask.want();
    await settle();
    expect(count.asked).toBe(1);
  });

  it('a failed question is asked again once, at once: the Shell shows in that run', async () => {
    const world = new PickupWorld();
    const { ask, count } = asker(world, [failed, answered([])]);
    ask.want();
    await settle();
    expect(count.asked).toBe(2);
    expect(world.look('glowing-shell')).toBe('standing');
    expect(placedPickups([SHELL], world)).toHaveLength(1);
  });

  it('two failures leave nothing shown and ask no more until the next room entered, which asks afresh', async () => {
    const world = new PickupWorld();
    const { ask, count } = asker(world, [failed, 'throw', failed, answered(['glowing-shell'])]);
    ask.want();
    await settle();
    expect(count.asked).toBe(2);
    expect(world.known).toBe(false);
    expect(placedPickups([SHELL], world)).toEqual([]);
    expect(promptable([SHELL], world, takeOnly)).toEqual([]);
    // Nothing is asked on its own: only the next room's entry asks.
    await settle();
    expect(count.asked).toBe(2);
    ask.want();
    await settle();
    expect(count.asked).toBe(4);
    expect(world.look('glowing-shell')).toBe('bare');
  });

  it('a refusal is not asked again at once (#483): 401 and 404 end the asking for the run, the rate limit waits for the next room', async () => {
    const refusal = (error: ApiErrorCode, status: number): ApiResult<PickupsResponse> => ({ ok: false, status, error, message: '' });
    for (const gone of [refusal(ApiErrorCode.NotSignedIn, 401), refusal(ApiErrorCode.NoKindled, 404)]) {
      const world = new PickupWorld();
      const { ask, count } = asker(world, [gone, answered([])]);
      ask.want();
      await settle();
      expect(count.asked).toBe(1);
      // The next rooms ask nothing: nothing in a run brings the session or the Kindled back.
      ask.want();
      await settle();
      ask.want();
      await settle();
      expect(count.asked).toBe(1);
      expect(world.known).toBe(false);
      expect(placedPickups([SHELL], world)).toEqual([]);
    }
    const world = new PickupWorld();
    const { ask, count } = asker(world, [refusal(ApiErrorCode.RateLimited, 429), answered([])]);
    ask.want();
    await settle();
    expect(count.asked).toBe(1);
    expect(world.known).toBe(false);
    ask.want();
    await settle();
    expect(count.asked).toBe(2);
    expect(world.look('glowing-shell')).toBe('standing');
  });

  it('a 5xx is a failure like no answer: asked again once, at once', async () => {
    const world = new PickupWorld();
    const { ask, count } = asker(world, [{ ok: false, status: 500, error: ApiErrorCode.Internal, message: '' }, answered([])]);
    ask.want();
    await settle();
    expect(count.asked).toBe(2);
    expect(world.known).toBe(true);
  });
});

describe('the answer line of a refused Take', () => {
  it('holds, then goes in one step; the same line again starts its hold afresh, and a new one replaces it (never two)', () => {
    const line = new AnswerLine(3000);
    expect(line.current).toBeNull();
    line.show('Your pack is full.', 10, 20);
    line.update(2900);
    expect(line.current).toMatchObject({ text: 'Your pack is full.', x: 10, y: 20 });
    line.show('Your pack is full.', 10, 20);
    line.update(2900);
    expect(line.current?.text).toBe('Your pack is full.');
    line.show('Another line.', 30, 40);
    expect(line.current).toMatchObject({ text: 'Another line.', x: 30, y: 40 });
    line.update(3000);
    expect(line.current).toBeNull();
    line.show('Your pack is full.', 10, 20);
    line.clear();
    expect(line.current).toBeNull();
  });

  it('takes the tooltip\'s place over the thing while it holds, and shows on after the player steps out of reach', () => {
    const line = new AnswerLine(3000);
    expect(tipNow(null, line)).toBeNull();
    expect(tipNow(SHELL, line)).toEqual({ kind: 'tooltip', text: 'A shell.', x: 1000, y: 2000 });
    line.show('Your pack is full.', SHELL.x, SHELL.y);
    expect(tipNow(SHELL, line)).toEqual({ kind: 'answer', text: 'Your pack is full.', x: 1000, y: 2000 });
    expect(tipNow(null, line)).toEqual({ kind: 'answer', text: 'Your pack is full.', x: 1000, y: 2000 });
    line.update(3000);
    expect(tipNow(SHELL, line)?.kind).toBe('tooltip');
  });
});

describe('the shipped pickups', () => {
  it('each has its two sheets among the optional sheets the client loads (prop-<id>, prop-<id>-bare)', () => {
    const pickups = INTERACTABLES.definitions.filter((d) => d.type === 'pickup');
    expect(pickups.map((d) => d.id)).toContain('glowing-shell');
    for (const def of pickups) {
      expect(OPTIONAL_SPRITE_SHEETS, def.id).toContain(pickupSheetName(def.id));
      expect(OPTIONAL_SPRITE_SHEETS, def.id).toContain(pickupBareSheetName(def.id));
    }
    expect(pickupSheetName('glowing-shell')).toBe('prop-glowing-shell');
    expect(pickupBareSheetName('glowing-shell')).toBe('prop-glowing-shell-bare');
    expect(interactables('Shell Gallery').map((t) => t.id)).toEqual(['glowing-shell']);
  });
});
