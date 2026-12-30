import { defaultTuning } from '@iot/shared';
import { Button, hashRunState, replayRun, setHostile, SUB, TICK_HZ, type SimEvent } from '@iot/sim';
import { describe, expect, it } from 'vitest';
import type { SampleContext } from './controls.js';
import { softLockPick } from './gamepad.js';
import { TouchInput, touchSample } from './touchInput.js';
import { ABILITY_CONTROLS, touchLayout } from './touchLayout.js';
import { choose } from './encounter.js';
import { HealSlots } from './healSlots.js';
import { Session } from './session.js';
import { tuningStore } from './tuningStore.js';

/** The autopilot plays, so the sampler is never read. */
const controls = {
  sample: (): number => 0,
  softLockDeg: (): number => 0,
};

/** A session played by the autopilot in frames of `frameMs` until it has been held for a few frames (or `frames` ran out). */
function play(frameMs: number, holdAt: number, speed: number, frames = 2000): Session {
  const session = new Session(1298, 'hookblade', controls);
  session.autopilot = {};
  session.speed = speed;
  session.holdWhen = (state) => state.tick >= holdAt;
  try {
    for (let i = 0; i < frames; i++) session.update(frameMs);
  } finally {
    session.dispose();
  }
  return session;
}

describe("a playtest's hold (#333)", () => {
  it('stops the run on the exact tick, whatever the frame time and speed, with the same state each time', () => {
    const runs = [play(1000 / 60, 300, 1), play(7, 300, 5), play(40, 300, 5), play(250, 300, 5)];
    for (const s of runs) {
      expect(s.state.tick).toBe(300);
      expect(s.run.record.inputs).toHaveLength(300);
    }
    const hashes = runs.map((s) => hashRunState(s.state));
    expect(new Set(hashes).size).toBe(1);
    // The hold is pacing only: the record replays to the same state.
    const first = runs[0];
    if (!first) throw new Error('no run');
    expect(hashRunState(replayRun(first.run.record).state)).toBe(hashes[0]);
  });

  it('takes no step while held and goes on when the hold lifts, without the held time saved up', () => {
    const session = new Session(1298, 'hookblade', controls);
    session.autopilot = {};
    session.holdWhen = () => true;
    for (let i = 0; i < 30; i++) session.update(250);
    expect(session.state.tick).toBe(0);
    session.holdWhen = null;
    session.update(1000 / 60 + 1);
    expect(session.state.tick).toBe(1);
    session.dispose();
  });
});

describe("a playtest's start (#346)", () => {
  it('has the autopilot, the speed and the hold in place before the first step', () => {
    const asked: number[] = [];
    const started = new Session(1298, 'hookblade', controls, undefined, undefined, {
      autopilot: {},
      speed: 5,
      hold: (state) => {
        asked.push(state.tick);
        return state.tick >= 300;
      },
    });
    for (let i = 0; i < 200; i++) started.update(40);
    started.dispose();
    // The hold was asked before tick 0 was played, and the run stopped on its tick.
    expect(asked[0]).toBe(0);
    expect(started.state.tick).toBe(300);
    // The autopilot played every tick: the same state as a session given it by hand before its first update.
    expect(started.hash()).toBe(play(1000 / 60, 300, 1).hash());
    // None of it is in the record.
    expect(hashRunState(replayRun(started.run.record).state)).toBe(started.hash());
  });
});

describe('a tuning edit while a run plays (#316, #346)', () => {
  const FRAME = 1000 / 60 + 1;

  it("an edit of the encounter alone sets nothing and writes no entry; another edit is recorded with the run's encounter", () => {
    tuningStore.reset();
    const session = new Session(1298, 'hookblade', controls);
    session.autopilot = {};
    try {
      for (let i = 0; i < 60; i++) session.update(FRAME);
      const params = session.run.params;
      // The F2 select, then Reset: the run keeps its encounter, so neither changes its tuning.
      tuningStore.set(choose(tuningStore.get(), 'nutshells'));
      tuningStore.reset();
      expect(session.run.record.tuningChanges).toEqual([]);
      expect(session.run.params).toBe(params);
      for (let i = 0; i < 60; i++) session.update(FRAME);
      // A number edited with the encounter: recorded, on the run's own encounter.
      const edited = choose(tuningStore.get(), 'nutshells');
      tuningStore.set({ ...edited, softlock: { ...edited.softlock, angleDeg: edited.softlock.angleDeg + 7 } });
      const tick = session.state.tick;
      expect(session.run.record.tuningChanges.map((c) => [c.tick, c.tuning.run.encounter, c.tuning.softlock.angleDeg])).toEqual([
        [tick, 'cave', defaultTuning.softlock.angleDeg + 7],
      ]);
      // The same edit again is no change either.
      tuningStore.set(structuredClone(tuningStore.get()));
      expect(session.run.record.tuningChanges).toHaveLength(1);
      for (let i = 0; i < 60; i++) session.update(FRAME);
      expect(session.run.params.run.encounter).toBe('cave');
      expect(hashRunState(replayRun(session.run.record).state)).toBe(session.hash());
    } finally {
      session.dispose();
      tuningStore.reset();
    }
  });
});

describe('the soft lock is offered hostile enemies only (#341, combat.md §8)', () => {
  const FRAME = 1000 / 60 + 1;
  const LOCK_DEG = 20;

  /** A session whose sampler keeps the context it was given and sends no input. */
  function sampled(): { session: Session; ctx: () => SampleContext } {
    let last: SampleContext | null = null;
    const session = new Session(1298, 'hookblade', {
      sample: (_px, _py, ctx): number => {
        last = ctx;
        return 0;
      },
      softLockDeg: (): number => LOCK_DEG,
    });
    return {
      session,
      ctx: () => {
        if (!last) throw new Error('the sampler was never read');
        return last;
      },
    };
  }

  /** A touch layer with the stick held right and nothing pressed (the iPhone's grid, as touchInput.test.ts). */
  function stickRight(): TouchInput {
    const layout = touchLayout({ w: 633, h: 292, cssPerUi: 4 / 3 }, { mode: 'run', abilities: ABILITY_CONTROLS });
    const t = new TouchInput(layout);
    t.down(1, 60, 200, 0, { overHud: false, stick: true });
    t.move(1, 60 + 40, 200);
    return t;
  }

  it('a non-hostile enemy nearer than a hostile one does not take the aim, and takes it back when hostile again', () => {
    const { session, ctx } = sampled();
    try {
      // Play until the first room's enemies are in the room and have spawned in.
      const waiting = (): boolean => session.state.enemies.length < 2 || session.state.enemies.some((h) => h.action === 'spawn');
      for (let i = 0; i < 600 && waiting(); i++) session.update(FRAME);
      const [near, far] = session.state.enemies;
      if (!near || !far) throw new Error('the first room needs two enemies');
      expect(session.state.enemies.every((h) => h.core > 0 && h.action !== 'spawn')).toBe(true);

      /** One tick with `near` 40 px right and 8 px down of the player, `far` 100 px right and 8 px up, the rest out of the way. */
      const tick = (): SampleContext => {
        const p = session.state.player;
        for (const h of session.state.enemies) {
          h.x = p.x - 200 * SUB;
          h.y = p.y;
        }
        near.x = p.x + 40 * SUB;
        near.y = p.y + 8 * SUB;
        far.x = p.x + 100 * SUB;
        far.y = p.y - 8 * SUB;
        session.update(FRAME);
        return ctx();
      };
      const touch = stickRight();
      /** The enemy the pad's soft lock snaps to walking right, and the touch buttons' (the same list, controls.ts). */
      const locks = (c: SampleContext): (number | undefined)[] => [
        softLockPick(0, c.enemies, c.softLockDeg).target?.id,
        touchSample(touch, c.enemies, c.softLockDeg, 0.2).lockTarget,
      ];

      // Hostile: the nearer one takes the lock.
      expect(locks(tick())).toEqual([near.id, near.id]);

      // Not hostile: it is not offered at all, so the farther hostile one takes it.
      setHostile(near, false);
      const calm = tick();
      expect(calm.enemies.map((e) => e.id)).not.toContain(near.id);
      expect(locks(calm)).toEqual([far.id, far.id]);

      // Hostile again: the lock is back the next tick.
      setHostile(near, true);
      expect(locks(tick())).toEqual([near.id, near.id]);
    } finally {
      session.dispose();
    }
  });
});

describe('which use of an item starts a heal (#605, game/healSlots.ts)', () => {
  /** One tick of real time, and a little: a frame this long steps the sim once. */
  const TICK_MS = 1000 / TICK_HZ + 0.001;
  /** The packed input that presses a slot's item and nothing else (packages/sim/src/input.ts: the buttons from bit 23). */
  const press = (slot: 0 | 1): number => ((slot === 0 ? Button.Item1 : Button.Item2) << 23) >>> 0;
  type Used = Extract<SimEvent, { type: 'itemUsed' }>;
  const uses = (events: SimEvent[]): Used[] => events.filter((e): e is Used => e.type === 'itemUsed');

  /** A run with three Rations in each slot; `plan` says what each tick presses (by the tick about to be played). */
  function run(plan: (tick: number, healLeft: number) => number): Session {
    const session = new Session(1298, 'hookblade', controls, undefined, [
      { id: 'ration', count: 3 },
      { id: 'ration', count: 3 },
    ]);
    session.inputSource = (state) => plan(state.tick, state.player.healLeft);
    return session;
  }

  it('the first use starts a heal, a use while it runs does not, and a use on the tick after its last one starts the next', () => {
    let endedAt = -1;
    const session = run((tick, healLeft) => {
      if (tick === 0) return press(0);
      if (tick === 10) return press(1);
      if (tick > 10 && healLeft === 0 && endedAt < 0) {
        endedAt = tick;
        return press(1);
      }
      return 0;
    });
    try {
      const seen: { tick: number; slot: number; fresh: boolean }[] = [];
      for (let i = 0; i < 2000 && seen.length < 3; i++)
        for (const e of uses(session.update(TICK_MS))) seen.push({ tick: session.state.tick, slot: e.slot, fresh: session.startsHeal(e) });
      expect(endedAt).toBeGreaterThan(11);
      expect(seen).toEqual([
        { tick: 1, slot: 0, fresh: true },
        { tick: 11, slot: 1, fresh: false },
        { tick: endedAt + 1, slot: 1, fresh: true },
      ]);
    } finally {
      session.dispose();
    }
  });

  it('a use on the very tick a heal would have ended goes on with that heal (the sim eats before it heals)', () => {
    let pressed = false;
    const session = run((tick, healLeft) => {
      if (tick === 0) return press(0);
      if (healLeft === 1 && !pressed) {
        pressed = true;
        return press(1);
      }
      return 0;
    });
    try {
      const fresh: boolean[] = [];
      for (let i = 0; i < 2000 && fresh.length < 2; i++) for (const e of uses(session.update(TICK_MS))) fresh.push(session.startsHeal(e));
      expect(fresh).toEqual([true, false]);
      expect(session.state.player.healLeft).toBeGreaterThan(1);
    } finally {
      session.dispose();
    }
  });

  it("a heal's end and the next Ration inside one frame: the HUD lights the new slot alone", () => {
    let endedAt = -1;
    const session = run((tick, healLeft) => {
      if (tick === 0) return press(0);
      if (tick > 0 && healLeft === 0 && endedAt < 0) {
        endedAt = tick;
        return press(1);
      }
      return 0;
    });
    const slots = new HealSlots();
    const lit = (): boolean[] => slots.states(session.state.player.items, session.state.player.healLeft).map((s) => s.ready);
    /** One drawn frame as the run's scene plays it: the events first, then the HUD reads the state once. */
    const frame = (ms: number): { steps: number; used: number; lit: boolean[] } => {
      const used = uses(session.update(ms));
      for (const e of used) slots.used(e.slot, session.startsHeal(e));
      return { steps: session.stepsThisFrame, used: used.length, lit: lit() };
    };
    try {
      expect(frame(TICK_MS)).toEqual({ steps: 1, used: 1, lit: [true, false] });
      // Tick by tick up to the heal's last two ticks, then one frame of several steps over its end and the next use.
      while (session.state.player.healLeft > 2) frame(TICK_MS);
      expect(lit()).toEqual([true, false]);
      const over = frame(TICK_MS * 4);
      expect(over.steps).toBeGreaterThanOrEqual(3);
      expect(over.used).toBe(1);
      expect(session.state.tick).toBeGreaterThan(endedAt);
      // The frame's state shows a heal running, as before it: only the event can say it is another one.
      expect(session.state.player.healLeft).toBeGreaterThan(2);
      expect(over.lit).toEqual([false, true]);
    } finally {
      session.dispose();
    }
  });

  it('both slots eaten from on one tick with no heal running: one heal starts, and the HUD lights both slots (#613)', () => {
    // The sim uses slot 1 then slot 2 inside the one step (packages/sim/src/player.ts), so both events come from a
    // tick that began with no heal; only the first of them starts it, the second goes on with it.
    const both = (press(0) | press(1)) >>> 0;
    let endedAt = -1;
    const session = run((tick, healLeft) => {
      if (tick === 0) return both;
      if (tick > 0 && healLeft === 0 && endedAt < 0) {
        endedAt = tick;
        return both;
      }
      return 0;
    });
    const slots = new HealSlots();
    const lit = (): boolean[] => slots.states(session.state.player.items, session.state.player.healLeft).map((s) => s.ready);
    const frame = (ms: number): { slot: number; fresh: boolean }[] => {
      const used = uses(session.update(ms)).map((e) => ({ slot: e.slot, fresh: session.startsHeal(e) }));
      for (const u of used) slots.used(u.slot, u.fresh);
      return used;
    };
    try {
      expect(frame(TICK_MS)).toEqual([
        { slot: 0, fresh: true },
        { slot: 1, fresh: false },
      ]);
      expect(session.state.player.items.map((i) => i.count)).toEqual([2, 2]);
      expect(lit()).toEqual([true, true]);
      // The same again right after that heal's end, inside one frame of several steps: a new heal, both slots lit.
      while (session.state.player.healLeft > 2) expect(frame(TICK_MS)).toEqual([]);
      expect(lit()).toEqual([true, true]);
      expect(frame(TICK_MS * 4)).toEqual([
        { slot: 0, fresh: true },
        { slot: 1, fresh: false },
      ]);
      expect(session.state.tick).toBeGreaterThan(endedAt);
      expect(lit()).toEqual([true, true]);
    } finally {
      session.dispose();
    }
  });
});
