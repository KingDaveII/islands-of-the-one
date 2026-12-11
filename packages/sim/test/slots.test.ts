import { roomTemplates } from '@iot/shared';
import { describe, expect, it } from 'vitest';
import {
  atan2,
  autopilot,
  createRun,
  encodeInput,
  hashRunState,
  replayRun,
  stepRun,
  SUB,
  type Run,
  type SimEvent,
} from '../src/index.js';
import { Button, input, tuning, WEAPON } from './helpers.js';

/**
 * The consumable slots filled from the run's config (docs/design/inventory.md
 * "Runs"): the server fills them from the pack at the start, the sim never
 * reads the inventory, and the record carries them so a replay starts the same.
 */

function drive(run: Run, ticks: number): SimEvent[] {
  const events: SimEvent[] = [];
  for (let i = 0; i < ticks && run.state.status === 'playing'; i++)
    events.push(...stepRun(run, autopilot(run.state, run.params, { reckless: true })));
  return events;
}

describe('consumable slots from the run config', () => {
  it('fills each slot from config.items, capped at the slot cap; unknown items stay out', () => {
    const run = createRun({
      seed: 5,
      tuning,
      rooms: roomTemplates,
      weapon: WEAPON,
      items: [
        { id: 'ration', count: 9 },
        { id: 'black-stone', count: 2 },
      ],
    });
    expect(run.state.player.items).toEqual([
      { id: 'ration', count: 5 },
      { id: '', count: 0 },
    ]);
    expect(run.record.items).toEqual([
      { id: 'ration', count: 9 },
      { id: 'black-stone', count: 2 },
    ]);
  });

  it('without items every slot starts empty and the record carries none (old records replay as before)', () => {
    const run = createRun({ seed: 5, tuning, rooms: roomTemplates, weapon: WEAPON });
    expect(run.state.player.items.every((i) => i.count === 0)).toBe(true);
    expect('items' in run.record).toBe(false);
  });

  it('a Ration from the config is usable in the run', () => {
    const run = createRun({ seed: 5, tuning, rooms: roomTemplates, weapon: WEAPON, items: [{ id: 'ration', count: 1 }] });
    run.state.player.hp = 40;
    const events = stepRun(run, input(Button.Item1));
    expect(events).toContainEqual({ type: 'itemUsed', slot: 0, id: 'ration' });
    expect(run.state.player.items[0]).toEqual({ id: '', count: 0 });
  });

  it('replays: same seed, items and inputs give the same state, and the items change the run', () => {
    const items = [
      { id: 'ration', count: 3 },
      { id: 'ration', count: 2 },
    ];
    const run = createRun({ seed: 11, tuning, rooms: roomTemplates, weapon: WEAPON, items });
    drive(run, 60 * 40);
    const record = JSON.parse(JSON.stringify(run.record)) as typeof run.record;
    const again = replayRun(record);
    expect(hashRunState(again.state)).toBe(hashRunState(run.state));
    expect(again.state.player.items).toEqual(run.state.player.items);
    // The same inputs without the starting Rations: a different run.
    const without = { ...record };
    delete without.items;
    expect(hashRunState(replayRun(without).state)).not.toBe(hashRunState(run.state));
  });

  it("a chest's event says what it held and what went into the slots (the rest is the run's loot)", () => {
    const run = createRun({
      seed: 3,
      tuning,
      rooms: roomTemplates,
      weapon: WEAPON,
      items: [
        { id: 'ration', count: 4 },
        { id: 'ration', count: 5 },
      ],
    });
    const chest = run.state.chests[0];
    if (!chest) throw new Error('no chest in the first room');
    run.state.player.x = chest.x + 4 * SUB;
    run.state.player.y = chest.y;
    const opened = stepRun(run, input()).find((e) => e.type === 'chestOpened');
    expect(opened).toMatchObject({ item: 'ration', count: 1, found: 2, roomCleared: false });
    expect(run.state.player.items).toEqual([
      { id: 'ration', count: 5 },
      { id: 'ration', count: 5 },
    ]);
  });

  it('a chest says whether its room was cleared at the opening tick, the same on a replay', () => {
    const open = (clearFirst: boolean) => {
      const run = createRun({ seed: 3, tuning, rooms: roomTemplates, weapon: WEAPON });
      // Clear the room by the autopilot first, or walk straight to the chest.
      for (let i = 0; i < 60 * 120 && clearFirst && run.state.room.phase !== 'cleared' && run.state.status === 'playing'; i++)
        stepRun(run, autopilot(run.state, run.params, {}));
      const events: SimEvent[] = [];
      for (let i = 0; i < 60 * 30 && run.state.chestsOpened === 0 && run.state.status === 'playing'; i++) {
        const s = run.state;
        const chest = s.chests.find((c) => !c.opened);
        const dir = chest ? (atan2(chest.y - s.player.y, chest.x - s.player.x) >> 4) & 255 : 0;
        events.push(...stepRun(run, encodeInput({ aim: 0, moveDir: dir, moveMag: chest ? 7 : 0, buttons: 0 })));
      }
      return { run, opened: events.find((e) => e.type === 'chestOpened') };
    };
    const early = open(false);
    expect(early.opened).toMatchObject({ item: 'ration', roomCleared: false });
    const late = open(true);
    expect(late.run.state.room.phase).toBe('cleared');
    expect(late.opened).toMatchObject({ item: 'ration', roomCleared: true });
    // A replay of the same inputs opens the same chest with the same flag (the server reads it from its replay).
    const r = late.run.record;
    const again = createRun({ seed: r.seed, tuning: r.tuning, rooms: r.rooms, weapon: r.weapon });
    const replayed: SimEvent[] = [];
    for (const input of r.inputs) replayed.push(...stepRun(again, input));
    expect(replayed.find((e) => e.type === 'chestOpened')).toEqual(late.opened);
    expect(hashRunState(again.state)).toBe(hashRunState(late.run.state));
  });
});
