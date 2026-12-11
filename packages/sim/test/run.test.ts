import { roomTemplates } from '@iot/shared';
import { describe, expect, it } from 'vitest';
import {
  autopilot,
  createRun,
  encounterOf,
  findTiles,
  hashRunState,
  replayRun,
  roomFromTemplate,
  runResults,
  stepRun,
  type Run,
  type SimEvent,
  type Tuning,
} from '../src/index.js';
import golden from './fixtures/golden-tuning.json' with { type: 'json' };
import { behaviourChecksum, cloneTuning, retune, step, steps, stepUntil, tuning, WEAPON } from './helpers.js';

function drive(run: Run, maxTicks: number, reckless = false): SimEvent[] {
  const events: SimEvent[] = [];
  for (let i = 0; i < maxTicks && run.state.status === 'playing'; i++) {
    events.push(...stepRun(run, autopilot(run.state, run.params, { reckless })));
  }
  return events;
}

describe('run flow', () => {
  it('rooms come from the templates in a seed-chosen order', () => {
    const a = createRun({ seed: 1, tuning, rooms: roomTemplates, weapon: WEAPON });
    const b = createRun({ seed: 1, tuning, rooms: roomTemplates, weapon: WEAPON });
    expect(a.state.roomOrder).toEqual(b.state.roomOrder);
    expect(a.state.roomOrder).toHaveLength(3);
    expect(new Set(a.state.roomOrder).size).toBe(3);
    const orders = new Set<string>();
    for (let seed = 0; seed < 20; seed++) {
      orders.add(createRun({ seed, tuning, rooms: roomTemplates, weapon: WEAPON }).state.roomOrder.join());
    }
    expect(orders.size).toBeGreaterThan(5);
  });

  it('spawns waves, opens the door when cleared, and moves to the next room', () => {
    const run = createRun({ seed: 3, tuning, rooms: roomTemplates, weapon: WEAPON });
    const s = run.state;
    stepUntil(run, () => s.enemies.length > 0);
    expect(s.room.phase).toBe('fighting');
    expect(s.room.doorOpen).toBe(false);
    const waves = run.params.run.rooms[0]?.waves.length ?? 0;
    for (let w = 0; w < waves; w++) {
      stepUntil(run, () => s.enemies.length > 0);
      s.enemies = [];
      step(run);
    }
    expect(s.room.phase).toBe('cleared');
    expect(s.room.doorOpen).toBe(true);
    const door = findTiles(s.room, 'D')[0];
    expect(door).toBeDefined();
    s.player.x = door?.x ?? 0;
    s.player.y = door?.y ?? 0;
    const events = step(run);
    expect(events).toContainEqual({ type: 'roomEnter', index: 1 });
    expect(s.roomIndex).toBe(1);
    expect(s.room.template).toBe(s.roomOrder[1]);
  });

  it('room 3 includes Nutshells', () => {
    const waves = encounterOf(tuning).rooms[2]?.waves ?? [];
    expect(waves.some((w) => (w.nutshell ?? 0) > 0)).toBe(true);
  });

  it('a clear keeps all Sparkglass', () => {
    const run = createRun({ seed: 11, tuning, rooms: roomTemplates, weapon: WEAPON });
    drive(run, 60 * 60 * 5);
    expect(run.state.status).toBe('cleared');
    const r = runResults(run);
    expect(r.roomsCleared).toBe(3);
    expect(r.sparkglassKept).toBe(r.sparkglassCollected);
    expect(r.sparkglassCollected).toBeGreaterThan(0);
    expect(r.kills).toBe(27);
  });

  it('death ends the run and keeps half the Sparkglass', () => {
    const run = createRun({ seed: 5, tuning, rooms: roomTemplates, weapon: WEAPON });
    drive(run, 60 * 20);
    run.state.sparkglass = 9;
    // Stop fighting back.
    for (let i = 0; i < 60 * 120 && run.state.status === 'playing'; i++) stepRun(run, 0);
    expect(run.state.status).toBe('dead');
    expect(run.state.player.hp).toBe(0);
    const r = runResults(run);
    expect(r.sparkglassCollected).toBeGreaterThanOrEqual(9);
    expect(r.sparkglassKept).toBe(Math.floor(r.sparkglassCollected / 2));
    const ticks = run.state.tick;
    stepRun(run, 0);
    expect(run.state.tick).toBe(ticks);
  });

  it('carrying Sparkglass makes Husks pursue faster', () => {
    const calm = createRun({ seed: 2, tuning, rooms: roomTemplates, weapon: WEAPON });
    const eager = createRun({ seed: 2, tuning, rooms: roomTemplates, weapon: WEAPON });
    eager.state.sparkglass = 50;
    const dist = (r: Run) => {
      stepUntil(r, () => r.state.enemies.some((h) => h.action === 'chase'));
      steps(r, 20);
      const p = r.state.player;
      return Math.min(...r.state.enemies.map((h) => Math.hypot(h.x - p.x, h.y - p.y)));
    };
    expect(dist(eager)).toBeLessThan(dist(calm));
  });
});

describe('headless playtest (autopilot)', () => {
  const haulsBy = (events: SimEvent[], weightClass: string) =>
    events.filter((e) => e.type === 'haulHit' && e.weightClass === weightClass);

  it('lands a Haul on a light and on a heavy Husk, and a fully charged thrust', () => {
    // A seed on which the bot meets a Nutshell at Haul range and fully charges a thrust (the light chain delay
    // moved its timing off seed 1234, moveSpeed 112 → 100 off seed 1232, solid chests and the backpedal off
    // seed 1252, the chests moved and the backpedal in Combat only off seed 1268: on each the bot met no
    // Nutshell at Haul range; GAME DESIGN 2026-10-17).
    const run = createRun({ seed: 1298, tuning, rooms: roomTemplates, weapon: WEAPON });
    const events = drive(run, 60 * 60 * 5);
    expect(run.state.status).toBe('cleared');
    expect(haulsBy(events, 'light').length).toBeGreaterThan(0);
    expect(haulsBy(events, 'heavy')).toEqual(expect.arrayContaining([expect.objectContaining({ pull: 'player' })]));
    const max = run.params.weapon.heavy.chargeMax;
    const full = events.filter((e) => e.type === 'swing' && e.attack === 'heavy' && e.step >= max);
    expect(full.length).toBeGreaterThan(0);
    expect(events.some((e) => e.type === 'held')).toBe(true);
    expect(events.some((e) => e.type === 'chestOpened')).toBe(true);
  });

  it('lands a Haul on a medium Husk (Peelings retuned to medium)', () => {
    const t = cloneTuning();
    t.husks.peeling.weightClass = 'medium';
    const run = createRun({ seed: 11, tuning: t, rooms: roomTemplates, weapon: WEAPON });
    const events = drive(run, 60 * 60 * 5);
    expect(haulsBy(events, 'medium')).toEqual(expect.arrayContaining([expect.objectContaining({ pull: 'enemy' })]));
  });
});

describe('replay determinism', () => {
  it('same seed + inputs => identical final state hash', () => {
    const run = createRun({ seed: 1234, tuning, rooms: roomTemplates, weapon: WEAPON });
    drive(run, 60 * 60 * 5);
    expect(run.record.inputs.length).toBe(run.state.tick);
    const again = replayRun(run.record);
    expect(hashRunState(again.state)).toBe(hashRunState(run.state));
    expect(again.state).toEqual(run.state);
  });

  it('a different seed diverges', () => {
    const a = createRun({ seed: 1, tuning, rooms: roomTemplates, weapon: WEAPON });
    const b = createRun({ seed: 2, tuning, rooms: roomTemplates, weapon: WEAPON });
    drive(a, 600);
    drive(b, 600);
    expect(hashRunState(a.state)).not.toBe(hashRunState(b.state));
  });

  it('live tuning changes are part of the record and replay exactly', () => {
    const run = createRun({ seed: 99, tuning, rooms: roomTemplates, weapon: WEAPON });
    drive(run, 400);
    retune(run, (t) => {
      t.player.moveSpeed *= 1.5;
      t.husks.peeling.speed = 30;
    });
    drive(run, 900);
    retune(run, (t) => {
      t.dodge.activeMs = 50;
    });
    drive(run, 900);
    expect(run.record.tuningChanges).toHaveLength(2);
    const again = replayRun(run.record);
    expect(hashRunState(again.state)).toBe(hashRunState(run.state));

    // Without the recorded changes the run plays out differently.
    const without = replayRun({ ...run.record, tuningChanges: [] });
    expect(hashRunState(without.state)).not.toBe(hashRunState(run.state));
  });

  it('records survive a JSON round trip', () => {
    const run = createRun({ seed: 42, tuning, rooms: roomTemplates, weapon: WEAPON });
    drive(run, 1500);
    const record = JSON.parse(JSON.stringify(run.record)) as typeof run.record;
    expect(hashRunState(replayRun(record).state)).toBe(hashRunState(run.state));
  });

  it('is pinned to a golden hash (frozen tuning fixture; update only for intentional sim changes)', () => {
    const t: Tuning = golden;
    const run = createRun({ seed: 2024, tuning: t, rooms: roomTemplates, weapon: WEAPON });
    drive(run, 60 * 30);
    expect(hashRunState(run.state)).toMatchInlineSnapshot(`1120136066`);
  });

  it('is pinned to a behaviour pin beside the golden hash: a shape change moves the hash and leaves this alone', () => {
    // The golden run again, read without key names (docs/tasks/enemy-families-plan.md §2 rule 3): its results, and a
    // per-tick checksum of the player's position and HP and each enemy's position and core. Renaming a state field or
    // adding one moves the golden hash above and must leave this pin as it is; a behaviour change moves both.
    const t: Tuning = golden;
    const run = createRun({ seed: 2024, tuning: t, rooms: roomTemplates, weapon: WEAPON });
    let checksum = 0;
    for (let i = 0; i < 60 * 30 && run.state.status === 'playing'; i++) {
      stepRun(run, autopilot(run.state, run.params));
      checksum = behaviourChecksum(run.state, checksum);
    }
    expect({ results: runResults(run), checksum }).toMatchInlineSnapshot(`
      {
        "checksum": 1730743835,
        "results": {
          "kills": 17,
          "perfectDodges": 2,
          "roomsCleared": 2,
          "sparkglassCollected": 19,
          "sparkglassKept": 9,
          "status": "playing",
          "ticks": 1800,
        },
      }
    `);
  });

  it("roomFromTemplate takes a checked template as it is: every shipped room's rows unchanged, none padded", () => {
    roomTemplates.forEach((t, i) => {
      const room = roomFromTemplate(i, t);
      expect(room.tiles, t.name).toEqual(t.tiles);
      expect([room.cols, room.rows], t.name).toEqual([t.tiles[0]?.length, t.tiles.length]);
      for (const row of room.tiles) expect(row.length, t.name).toBe(room.cols);
    });
  });

  it('roomFromTemplate refuses a ragged template rather than padding it with wall (rooms.json is validated before the sim)', () => {
    expect(() => roomFromTemplate(0, { name: 'Ragged', tiles: ['#####', '#.P', '#####'] })).toThrow(
      'room "Ragged": row 1 is 3 wide, the first row is 5; rows are never padded',
    );
    expect(() => roomFromTemplate(0, { name: 'Wider', tiles: ['###', '#.P.#', '###'] })).toThrow('row 1 is 5 wide, the first row is 3');
  });

  it('cloneTuning does not alias the data file', () => {
    const t = cloneTuning();
    t.player.maxHp = 1;
    expect(tuning.player.maxHp).not.toBe(1);
  });
});
