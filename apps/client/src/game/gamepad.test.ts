import { DRAWABLE_CHARS } from '@iot/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { controlsStore } from './controlsStore.js';
import {
  buttonsFor,
  DEFAULT_PRESET_ID,
  familyLabels,
  GLYPH_BUTTON,
  glyphOf,
  glyphsFor,
  hintFor,
  hintFrom,
  hints,
  HOLDING_OPEN_READS,
  holdingPadPress,
  MENU_BUTTONS,
  namePadPress,
  padEdges,
  padEdgeState,
  presetById,
  PRESETS,
  softLock,
  START_STEP,
  startKeyPress,
  startKeyStepHint,
  startPadPress,
  startPadStepHint,
  startStep,
  padSnapshot,
} from './gamepad.js';
import { STICK_DEADZONE } from './stick.js';

const deg = (d: number) => (d * Math.PI) / 180;

describe('gamepad presets (data-driven)', () => {
  it('Triggers is the default: R1 light, R2 heavy (hold), L1 dodge, L2 Haul, faces for the rest', () => {
    expect(DEFAULT_PRESET_ID).toBe('triggers');
    const t = presetById('triggers');
    expect(buttonsFor(t, 'light', 'combat')).toEqual([GLYPH_BUTTON.R1]);
    expect(buttonsFor(t, 'heavy', 'calm')).toEqual([GLYPH_BUTTON.R2]);
    expect(buttonsFor(t, 'dodge', 'combat')).toEqual([GLYPH_BUTTON.L1]);
    expect(buttonsFor(t, 'dodge', 'calm')).toEqual([GLYPH_BUTTON.L1]);
    expect(buttonsFor(t, 'ability1', 'combat')).toEqual([GLYPH_BUTTON.L2]);
    expect([hintFor(t, 'ability2'), hintFor(t, 'ability3')]).toEqual(['Square', 'Triangle']);
    expect([hintFor(t, 'interact'), hintFor(t, 'chartPeek'), hintFor(t, 'journal')]).toEqual([
      'Cross',
      'Circle',
      'Down',
    ]);
    // Per context: Cross interacts in Calm only; abilities 2/3 on the face buttons fire in Combat only.
    expect(buttonsFor(t, 'interact', 'calm')).toEqual([GLYPH_BUTTON.Cross]);
    expect(buttonsFor(t, 'interact', 'combat')).toEqual([]);
    expect(buttonsFor(t, 'ability2', 'combat')).toEqual([GLYPH_BUTTON.Square]);
    expect(buttonsFor(t, 'ability2', 'calm')).toEqual([]);
    expect(hintFor(t, 'interact', 'combat')).toBe('');
    expect([hintFor(t, 'item1'), hintFor(t, 'item2')]).toEqual(['Left', 'Right']);
    expect(t.aim).toBe('right-stick');
  });

  it('Faces keeps the previous layout with its alternates; Left-stick aims with movement', () => {
    const f = presetById('faces');
    expect(buttonsFor(f, 'light', 'combat')).toEqual([GLYPH_BUTTON.Square]);
    expect(buttonsFor(f, 'heavy', 'combat')).toEqual([GLYPH_BUTTON.Triangle, GLYPH_BUTTON.R2]);
    // Cross dodges in Combat and interacts in Calm; L1 dodges in both.
    expect(buttonsFor(f, 'dodge', 'combat')).toEqual([GLYPH_BUTTON.Cross, GLYPH_BUTTON.L1]);
    expect(buttonsFor(f, 'dodge', 'calm')).toEqual([GLYPH_BUTTON.L1]);
    expect(buttonsFor(f, 'interact', 'calm')).toEqual([GLYPH_BUTTON.Cross]);
    expect(buttonsFor(f, 'interact', 'combat')).toEqual([]);
    expect(hintFor(f, 'dodge')).toBe('Cross/L1');
    expect(hintFor(f, 'dodge', 'calm')).toBe('L1');
    expect(hintFor(f, 'ability1')).toBe('Circle/R1');
    const l = presetById('left-stick');
    expect(l.aim).toBe('left-stick');
    expect(buttonsFor(l, 'light', 'combat')).toEqual(buttonsFor(presetById('triggers'), 'light', 'combat'));
    expect(buttonsFor(l, 'ability1', 'combat')).toEqual([GLYPH_BUTTON.L2]);
    expect(PRESETS.map((p) => p.id)).toEqual(['triggers', 'faces', 'left-stick']);
  });

  it('unknown ids fall back to the default; hints come from the keyboard or the preset', () => {
    expect(presetById('nope').id).toBe('triggers');
    expect(hints('keyboard')).toMatchObject({
      light: 'LMB',
      heavy: 'RMB',
      dodge: 'Space',
      item1: 'Q',
      item2: 'F',
      interact: 'E',
    });
    expect(hints('keyboard', 'combat').interact).toBe('');
    expect(hints(presetById('triggers'))).toMatchObject({ light: 'R1', heavy: 'R2', ability1: 'L2' });
    expect(hints('keyboard').ability1).toBe('MMB/1');
    expect(hints(presetById('triggers'), 'calm')).toMatchObject({ interact: 'Cross', ability2: '' });
  });
});

describe('preset switching', () => {
  it('the store switches presets, cycles in data order and notifies', () => {
    const seen: string[] = [];
    const off = controlsStore.subscribe((p) => seen.push(p.id));
    controlsStore.set('faces');
    expect(controlsStore.get().id).toBe('faces');
    controlsStore.cycle(1);
    expect(controlsStore.get().id).toBe('left-stick');
    controlsStore.cycle(1);
    expect(controlsStore.get().id).toBe('triggers');
    controlsStore.cycle(-1);
    expect(controlsStore.get().id).toBe('left-stick');
    controlsStore.set('bogus');
    expect(controlsStore.get().id).toBe('triggers');
    off();
    controlsStore.set('faces');
    expect(seen).toEqual(['faces', 'left-stick', 'triggers', 'left-stick', 'triggers']);
    controlsStore.set('triggers');
  });
});

describe('soft lock', () => {
  it('snaps the move direction to the nearest enemy within the angle, else keeps it', () => {
    const enemies = [
      { dx: 100, dy: 0 },
      { dx: 40 * Math.cos(deg(12)), dy: 40 * Math.sin(deg(12)) },
    ];
    // Walking right: both are within 15°, the one at 12° is nearer.
    expect(softLock(0, enemies, 15)).toBeCloseTo(deg(12), 5);
    // Within 10° only the far one on the line qualifies.
    expect(softLock(0, enemies, 10)).toBeCloseTo(0, 5);
    // Walking up: nothing within 15°, aim stays the move direction.
    expect(softLock(-Math.PI / 2, enemies, 15)).toBe(-Math.PI / 2);
    // 20° (the Left-stick preset) catches an enemy 18° off.
    const off18 = [{ dx: 50 * Math.cos(deg(18)), dy: 50 * Math.sin(deg(18)) }];
    expect(softLock(0, off18, 15)).toBe(0);
    expect(softLock(0, off18, 20)).toBeCloseTo(deg(18), 5);
  });

  it('wraps around the angle seam and ignores an enemy on top of the player', () => {
    const left = [{ dx: -60, dy: 1 }];
    expect(softLock(-Math.PI + 0.1, left, 15)).toBeCloseTo(Math.atan2(1, -60), 5);
    expect(softLock(0, [{ dx: 0, dy: 0 }], 15)).toBe(0);
  });
});

describe('menu pad edges', () => {
  const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
  const press = (i: number, down: boolean): void => {
    const b = buttons[i];
    if (b) b.pressed = down;
  };

  beforeEach(() => {
    for (const b of buttons) b.pressed = false;
    vi.stubGlobal('navigator', {
      getGamepads: () => [{ id: 'pad', connected: true, buttons, axes: [] }],
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('ignores the press that opened the menu until it is released', () => {
    press(MENU_BUTTONS.confirm[0], true);
    const state = padEdgeState();
    expect(padEdges(state)).toEqual([]);
    press(MENU_BUTTONS.confirm[0], false);
    expect(padEdges(state)).toEqual([]);
    press(MENU_BUTTONS.confirm[0], true);
    expect(padEdges(state)).toEqual([MENU_BUTTONS.confirm[0]]);
  });

  const cross = GLYPH_BUTTON.Cross ?? 0;
  const interactOf = (id: string): number[] => buttonsFor(presetById(id), 'interact', 'calm');

  it('Options backs out on the holding: once per press, and never the press already held on arrival (#294, #298)', () => {
    const interact = interactOf(DEFAULT_PRESET_ID);
    // Held when the scene starts (the Options that left a run, or confirmed on the start screen): not a press.
    press(MENU_BUTTONS.options, true);
    const state = padEdgeState();
    expect(holdingPadPress(padEdges(state), interact, false)).toBe(null);
    expect(holdingPadPress(padEdges(state), interact, false)).toBe(null);
    press(MENU_BUTTONS.options, false);
    expect(holdingPadPress(padEdges(state), interact, false)).toBe(null);
    // A fresh press backs out on its first frame only: a held button does not repeat.
    press(MENU_BUTTONS.options, true);
    expect(holdingPadPress(padEdges(state), interact, false)).toBe('back');
    expect(holdingPadPress(padEdges(state), interact, false)).toBe(null);
    press(MENU_BUTTONS.options, false);
    expect(holdingPadPress(padEdges(state), interact, false)).toBe(null);
    // With something open it is a full Esc too (closes what is open), never a confirm.
    press(MENU_BUTTONS.options, true);
    expect(holdingPadPress(padEdges(state), interact, true)).toBe('back');
  });

  it('Cross presses the focus and places while something is open, and is Use while nothing is, on every preset (#298)', () => {
    for (const preset of PRESETS) {
      const interact = interactOf(preset.id);
      // The bug: every preset binds Cross as the Calm interact, which used to swallow the confirm.
      expect(interact, preset.id).toContain(cross);
      expect(holdingPadPress([cross], interact, true), preset.id).toBe('confirm');
      expect(holdingPadPress([cross], interact, false), preset.id).toBe('use');
    }
    // Circle backs out either way; nothing pressed does nothing.
    const interact = interactOf(DEFAULT_PRESET_ID);
    expect(holdingPadPress([MENU_BUTTONS.back], interact, true)).toBe('back');
    expect(holdingPadPress([MENU_BUTTONS.back], interact, false)).toBe('back');
    expect(holdingPadPress([], interact, true)).toBe(null);
    // Back wins over a confirm pressed on the same frame: one action per frame.
    expect(holdingPadPress([cross, MENU_BUTTONS.back], interact, true)).toBe('back');
  });

  it('the start screen: the D-pad steps the ENCOUNTER row only while it is drawn, and collides with nothing (#316)', () => {
    const { left, right, up, down, select, options, controls, inventory, back } = MENU_BUTTONS;
    for (const preset of PRESETS) {
      const inv = buttonsFor(preset, 'inventory', 'calm');
      // The picker on: right is NEXT, left steps back.
      expect(startPadPress([right], inv, true), preset.id).toBe('encounter-next');
      expect(startPadPress([left], inv, true), preset.id).toBe('encounter-prev');
      // The picker off (staging, production): the D-pad does nothing at all.
      for (const b of [left, right, up, down]) expect(startPadPress([b], inv, false), preset.id).toBe(null);
      expect(startPadPress([up], inv, true), preset.id).toBe(null);
      expect(startPadPress([down], inv, true), preset.id).toBe(null);
      // What the screen read before is unchanged, picker on or off.
      for (const picker of [true, false]) {
        expect(startPadPress([select], inv, picker)).toBe('holding');
        expect(startPadPress([options], inv, picker)).toBe('run');
        expect(startPadPress([controls], inv, picker)).toBe('controls');
        expect(startPadPress([inventory], inv, picker)).toBe('inventory');
        for (const b of inv) expect(startPadPress([b], inv, picker)).toBe('inventory');
        // Both of the binding's buttons: the Touchpad (17) and Select (8: an Xbox pad's View, #575).
        expect(inv, preset.id).toEqual([GLYPH_BUTTON.Touchpad, GLYPH_BUTTON.Select]);
        expect(startPadPress([8], inv, picker), preset.id).toBe('inventory');
        expect(startPadPress([17], inv, picker), preset.id).toBe('inventory');
        expect(startPadPress([back], inv, picker)).toBe('logout');
        expect(startPadPress([], inv, picker)).toBe(null);
      }
      // No collision: the D-pad's left and right are none of the buttons the screen already reads, on any preset.
      const taken = [select, options, controls, inventory, back, ...inv];
      expect(taken, preset.id).not.toContain(left);
      expect(taken, preset.id).not.toContain(right);
      // One press, one action: a start or a leave pressed with the D-pad wins over the step.
      expect(startPadPress([right, options], inv, true)).toBe('run');
      expect(startPadPress([left, select], inv, true)).toBe('holding');
    }
  });

  it('the start screen: the hint lines say what Left/Right do, from the same source as the presses (#351)', () => {
    for (const preset of PRESETS) {
      const inv = buttonsFor(preset, 'inventory', 'calm');
      // The picker on: the first pad line shows the two buttons that step the row, left then right, as "encounter".
      const on = startPadStepHint(preset, true);
      expect(on.word, preset.id).toBe('encounter');
      expect(on.glyphs, preset.id).toHaveLength(2);
      const [prev, next] = on.glyphs.map((g) => GLYPH_BUTTON[g]);
      expect(startPadPress([prev ?? -1], inv, true), preset.id).toBe('encounter-prev');
      expect(startPadPress([next ?? -1], inv, true), preset.id).toBe('encounter-next');
      // The picker off: the screen reads no D-pad, and the line keeps the run's item bindings as "items".
      const off = startPadStepHint(preset, false);
      expect(off.word, preset.id).toBe('items');
      expect(off.glyphs, preset.id).toEqual([...glyphsFor(preset, 'item1'), ...glyphsFor(preset, 'item2')]);
      for (const g of off.glyphs) expect(startPadPress([GLYPH_BUTTON[g] ?? -1], inv, false), preset.id).toBe(null);
    }
    // The key line names the arrows only while they do something.
    expect(startKeyStepHint(true)).toBe('< > encounter');
    for (const ch of '< > encounter') expect(DRAWABLE_CHARS.has(ch), ch).toBe(true);
    expect(startKeyStepHint(false)).toBe(null);
    expect(startStep(false)).toBe(null);
    expect(startStep(true)).toBe(START_STEP);
    expect(glyphOf(MENU_BUTTONS.left)).toBe('Left');
    expect(glyphOf(MENU_BUTTONS.right)).toBe('Right');
    expect(glyphOf(999)).toBe('');
  });

  it('the start screen: the Right arrow is NEXT and the Left arrow goes back while the ENCOUNTER row is drawn, and neither does anything otherwise (#351)', () => {
    expect(startKeyPress('ArrowRight', true)).toBe('encounter-next');
    expect(startKeyPress('ArrowLeft', true)).toBe('encounter-prev');
    expect(startKeyPress('ArrowRight', false)).toBe(null);
    expect(startKeyPress('ArrowLeft', false)).toBe(null);
    // Up and Down, and every other key, are not this function's.
    for (const picker of [true, false])
      for (const key of ['ArrowUp', 'ArrowDown', 'Enter', 'Escape', 'a', 'Right', 'Left']) expect(startKeyPress(key, picker), key).toBe(null);
    // The keys and the pad agree on what a step is.
    const inv = buttonsFor(presetById(DEFAULT_PRESET_ID), 'inventory', 'calm');
    expect(startKeyPress(START_STEP.keys.next, true)).toBe(startPadPress([START_STEP.pad.next], inv, true));
    expect(startKeyPress(START_STEP.keys.prev, true)).toBe(startPadPress([START_STEP.pad.prev], inv, true));
  });

  it('the Name screen: Cross is CONFIRM, Triangle is SLEEP, Circle or Options closes it and never sleeps (#351)', () => {
    const { back, options, select, sleep, left, right, up, down, inventory } = MENU_BUTTONS;
    expect(sleep).toBe(GLYPH_BUTTON.Triangle);
    expect(namePadPress([select])).toBe('confirm');
    expect(namePadPress([sleep])).toBe('sleep');
    expect(namePadPress([back])).toBe('back');
    expect(namePadPress([options])).toBe('back');
    // Circle never sleeps, alone or pressed with Triangle; CONFIRM wins over SLEEP.
    expect(namePadPress([back, sleep])).toBe('back');
    expect(namePadPress([options, sleep])).toBe('back');
    expect(namePadPress([select, sleep])).toBe('confirm');
    // Nothing else is read there.
    for (const b of [left, right, up, down, inventory, GLYPH_BUTTON.L1 ?? -1, GLYPH_BUTTON.R2 ?? -1]) expect(namePadPress([b]), String(b)).toBe(null);
    expect(namePadPress([])).toBe(null);
    // A Triangle held when the screen opens sleeps nothing until it is let go and pressed again.
    press(sleep, true);
    const state = padEdgeState();
    expect(namePadPress(padEdges(state))).toBe(null);
    press(sleep, false);
    expect(namePadPress(padEdges(state))).toBe(null);
    press(sleep, true);
    expect(namePadPress(padEdges(state))).toBe('sleep');
    expect(namePadPress(padEdges(state))).toBe(null);
    press(sleep, false);
    padEdges(state);
  });

  it('the start screen: a D-pad direction held on arrival steps nothing until it is let go, then once per press (#316)', () => {
    const inv = buttonsFor(presetById(DEFAULT_PRESET_ID), 'inventory', 'calm');
    // Held when the screen opens (the Right that switched a preset on the controls screen, an item press in a run).
    press(MENU_BUTTONS.right, true);
    const state = padEdgeState();
    expect(startPadPress(padEdges(state), inv, true)).toBe(null);
    press(MENU_BUTTONS.right, false);
    expect(startPadPress(padEdges(state), inv, true)).toBe(null);
    press(MENU_BUTTONS.right, true);
    expect(startPadPress(padEdges(state), inv, true)).toBe('encounter-next');
    expect(startPadPress(padEdges(state), inv, true)).toBe(null);
  });

  it('one Cross press has one effect: the press that opens a panel does not also press its focus', () => {
    const interact = interactOf(DEFAULT_PRESET_ID);
    const state = padEdgeState();
    let open = false;
    press(cross, true);
    const first = holdingPadPress(padEdges(state), interact, open);
    expect(first).toBe('use');
    open = true; // the Use opened a panel
    for (let frame = 0; frame < 5; frame++) expect(holdingPadPress(padEdges(state), interact, open)).toBe(null);
    press(cross, false);
    expect(holdingPadPress(padEdges(state), interact, open)).toBe(null);
    press(cross, true);
    expect(holdingPadPress(padEdges(state), interact, open)).toBe('confirm');
  });

  it('a rebound interact: Cross confirms only while something is open; a button no surface reads stays Use (#319)', () => {
    const square = GLYPH_BUTTON.Square ?? 2;
    expect(holdingPadPress([cross], [square], false)).toBe(null);
    expect(holdingPadPress([cross], [square], true)).toBe('confirm');
    expect(holdingPadPress([square], [square], false)).toBe('use');
    expect(holdingPadPress([square], [square], true)).toBe('use');
    // R2, L2 and the stick clicks: Use whatever is open, as E is, the Name screen included.
    for (const glyph of ['R2', 'L2', 'L3', 'R3']) {
      const b = GLYPH_BUTTON[glyph] ?? -1;
      expect(HOLDING_OPEN_READS.surface, glyph).not.toContain(b);
      expect(HOLDING_OPEN_READS.name, glyph).not.toContain(b);
      for (const open of [false, true, 'name'] as const) expect(holdingPadPress([b], [b], open), `${glyph} ${open}`).toBe('use');
    }
  });

  it('interact on a D-pad direction is Use with nothing open and only the focus move while something is (#319)', () => {
    for (const b of [MENU_BUTTONS.up, MENU_BUTTONS.down, MENU_BUTTONS.left, MENU_BUTTONS.right]) {
      expect(holdingPadPress([b], [b], false), String(b)).toBe('use');
      // Not Use, not a confirm, not back: the open panel reads the same edge as its focus move, and nothing else does.
      expect(holdingPadPress([b], [b], true), String(b)).toBe(null);
      expect(holdingPadPress([b], [b], 'name'), String(b)).toBe(null);
      // Cross is then the confirm only while something is open.
      expect(holdingPadPress([cross], [b], true), String(b)).toBe('confirm');
      expect(holdingPadPress([cross], [b], false), String(b)).toBe(null);
    }
    // One press, one effect, across the frames of a press: Use opens the panel, the held button does nothing more,
    // and the next press is the panel's alone.
    const down = MENU_BUTTONS.down;
    const state = padEdgeState();
    press(down, true);
    expect(holdingPadPress(padEdges(state), [down], false)).toBe('use');
    for (let frame = 0; frame < 3; frame++) expect(holdingPadPress(padEdges(state), [down], true)).toBe(null);
    press(down, false);
    expect(holdingPadPress(padEdges(state), [down], true)).toBe(null);
    press(down, true);
    const edges = padEdges(state);
    expect(edges).toEqual([down]);
    expect(holdingPadPress(edges, [down], true)).toBe(null);
  });

  it('interact on a button the open surface reads does the surface\'s job there, and is Use with nothing open (#319)', () => {
    // Circle and Options: back while something is open, Use (not leaving) while nothing is.
    for (const b of [MENU_BUTTONS.back, MENU_BUTTONS.options]) {
      expect(holdingPadPress([b], [b], true), String(b)).toBe('back');
      expect(holdingPadPress([b], [b], 'name'), String(b)).toBe('back');
      expect(holdingPadPress([b], [b], false), String(b)).toBe('use');
    }
    // The other of the two still leaves with nothing open.
    expect(holdingPadPress([MENU_BUTTONS.options], [MENU_BUTTONS.back], false)).toBe('back');
    // L1 / R1 (tabs; build mode's turn): the surface's while open.
    for (const b of [MENU_BUTTONS.tabPrev, MENU_BUTTONS.tabNext]) {
      expect(holdingPadPress([b], [b], false), String(b)).toBe('use');
      expect(holdingPadPress([b], [b], true), String(b)).toBe(null);
    }
    // Triangle and Square are read on the Name screen only: Use on any other surface, never on the Name screen.
    for (const b of [MENU_BUTTONS.sleep, GLYPH_BUTTON.Square ?? 2]) {
      expect(holdingPadPress([b], [b], false), String(b)).toBe('use');
      expect(holdingPadPress([b], [b], true), String(b)).toBe('use');
      expect(holdingPadPress([b], [b], 'name'), String(b)).toBe(null);
    }
  });

  it('the set an open surface reads: the D-pad, Cross, Circle, Options, L1 and R1; Triangle and Square on the Name screen (#319)', () => {
    const glyphs = (list: readonly number[]): string[] => list.map(glyphOf).sort();
    expect(glyphs(HOLDING_OPEN_READS.surface)).toEqual(['Circle', 'Cross', 'Down', 'L1', 'Left', 'R1', 'Right', 'Start', 'Up']);
    expect(glyphs(HOLDING_OPEN_READS.name)).toEqual(['Square', 'Triangle']);
    // What `namePadPress` acts on is inside the Name screen's set.
    const nameSet = [...HOLDING_OPEN_READS.surface, ...HOLDING_OPEN_READS.name];
    for (let b = 0; b <= 17; b++) if (namePadPress([b]) !== null) expect(nameSet, String(b)).toContain(b);
  });

  it('no other button backs out, confirms or Uses here (the D-pad and the rest are read by what is open)', () => {
    const interact = interactOf(DEFAULT_PRESET_ID);
    for (let b = 0; b <= 17; b++) {
      if (b === MENU_BUTTONS.back || b === MENU_BUTTONS.options || b === cross) continue;
      expect(holdingPadPress([b], interact, false), String(b)).toBe(null);
      expect(holdingPadPress([b], interact, true), String(b)).toBe(null);
    }
  });

  describe("the inventory's binding on the holding (the Touchpad, #525; and Select, button 8, #575)", () => {
    const touchpad = GLYPH_BUTTON.Touchpad ?? 17;
    /** Button 8: View on an Xbox pad, Create on a DualSense. */
    const view = GLYPH_BUTTON.Select ?? 8;
    const inventoryOf = (id: string): number[] => buttonsFor(presetById(id), 'inventory', 'calm');
    const square = GLYPH_BUTTON.Square ?? 2;

    it('every preset binds it to the Touchpad and Select (17 and 8), which no open surface reads and no preset binds to interact', () => {
      expect([touchpad, view]).toEqual([17, 8]);
      for (const preset of PRESETS) {
        expect(inventoryOf(preset.id), preset.id).toEqual([touchpad, view]);
        // The same two in Combat: the binding has no context.
        expect(buttonsFor(preset, 'inventory', 'combat'), preset.id).toEqual([touchpad, view]);
        for (const b of [touchpad, view]) {
          expect(interactOf(preset.id), `${preset.id} ${b}`).not.toContain(b);
          expect(buttonsFor(preset, 'interact', 'combat'), `${preset.id} ${b}`).not.toContain(b);
        }
      }
      for (const b of [touchpad, view]) expect([...HOLDING_OPEN_READS.surface, ...HOLDING_OPEN_READS.name], String(b)).not.toContain(b);
    });

    it('neither button is a menu button or any other action of a preset, in any context: each carries the inventory alone', () => {
      const menu = Object.values(MENU_BUTTONS).flat();
      for (const b of [touchpad, view]) {
        expect(menu, String(b)).not.toContain(b);
        expect(namePadPress([b]), String(b)).toBe(null);
        // Without the binding passed (a scene that reads none) the holding does nothing with it.
        for (const open of [false, true, 'name'] as const)
          expect(holdingPadPress([b], interactOf(DEFAULT_PRESET_ID), open), `${b} ${open}`).toBe(null);
        for (const preset of PRESETS)
          for (const context of ['combat', 'calm'] as const)
            for (const action of Object.keys(preset.bindings) as (keyof typeof preset.bindings)[])
              if (action !== 'inventory')
                expect(buttonsFor(preset, action, context), `${preset.id} ${action} ${context}`).not.toContain(b);
      }
    });

    it("either is the inventory's press with nothing open and with a surface open, on every preset; never on the Name screen", () => {
      for (const preset of PRESETS) {
        const interact = interactOf(preset.id);
        const inventory = inventoryOf(preset.id);
        for (const b of [touchpad, view]) {
          expect(holdingPadPress([b], interact, false, inventory), `${preset.id} ${b}`).toBe('inventory');
          // Over a panel, the sit or the seal it is still the binding's press: the scene decides whether it opens
          // (`holdingInventoryBinding`), as for the I key.
          expect(holdingPadPress([b], interact, true, inventory), `${preset.id} ${b}`).toBe('inventory');
          expect(holdingPadPress([b], interact, 'name', inventory), `${preset.id} ${b}`).toBe(null);
          // Not read at all without the binding (the scenes that pass none).
          expect(holdingPadPress([b], interact, false), `${preset.id} ${b}`).toBe(null);
        }
        // Both on one frame: still one press.
        expect(holdingPadPress([touchpad, view], interact, false, inventory), preset.id).toBe('inventory');
      }
    });

    it('View, held on arrival (the press that closed the inventory screen), waits for its release, then presses once (an Xbox pad: 17 buttons, no Touchpad)', () => {
      const interact = interactOf(DEFAULT_PRESET_ID);
      const inventory = inventoryOf(DEFAULT_PRESET_ID);
      const pad17 = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
      vi.stubGlobal('navigator', { getGamepads: () => [{ id: 'Xbox Wireless Controller', connected: true, buttons: pad17, axes: [] }] });
      const v = pad17[view];
      if (!v) throw new Error('no View button');
      v.pressed = true;
      const state = padEdgeState();
      expect(holdingPadPress(padEdges(state), interact, false, inventory)).toBe(null);
      v.pressed = false;
      expect(holdingPadPress(padEdges(state), interact, false, inventory)).toBe(null);
      v.pressed = true;
      expect(holdingPadPress(padEdges(state), interact, false, inventory)).toBe('inventory');
      for (let frame = 0; frame < 3; frame++) expect(holdingPadPress(padEdges(state), interact, false, inventory)).toBe(null);
      // Back, the confirm and Use win over it on the same frame.
      expect(holdingPadPress([view, MENU_BUTTONS.back], interact, false, inventory)).toBe('back');
      expect(holdingPadPress([view, cross], interact, false, inventory)).toBe('use');
      expect(holdingPadPress([view, cross], interact, true, inventory)).toBe('confirm');
    });

    it('one press, one effect: once per press on the pad, and back, the confirm and Use win over it', () => {
      const interact = interactOf(DEFAULT_PRESET_ID);
      const inventory = inventoryOf(DEFAULT_PRESET_ID);
      const pad18 = Array.from({ length: 18 }, () => ({ pressed: false, value: 0 }));
      vi.stubGlobal('navigator', { getGamepads: () => [{ id: 'pad', connected: true, buttons: pad18, axes: [] }] });
      const tp = pad18[touchpad];
      if (!tp) throw new Error('no Touchpad button');
      // Held on arrival (the Touchpad that closed the inventory screen): not a press until it is released.
      tp.pressed = true;
      const state = padEdgeState();
      expect(holdingPadPress(padEdges(state), interact, false, inventory)).toBe(null);
      tp.pressed = false;
      expect(holdingPadPress(padEdges(state), interact, false, inventory)).toBe(null);
      tp.pressed = true;
      expect(holdingPadPress(padEdges(state), interact, false, inventory)).toBe('inventory');
      for (let frame = 0; frame < 3; frame++) expect(holdingPadPress(padEdges(state), interact, false, inventory)).toBe(null);
      // The same frame as another press: the other press is the one that acts.
      expect(holdingPadPress([touchpad, MENU_BUTTONS.back], interact, false, inventory)).toBe('back');
      expect(holdingPadPress([touchpad, MENU_BUTTONS.options], interact, true, inventory)).toBe('back');
      expect(holdingPadPress([touchpad, cross], interact, false, inventory)).toBe('use');
      expect(holdingPadPress([touchpad, cross], interact, true, inventory)).toBe('confirm');
      // One button bound to both is Use.
      expect(holdingPadPress([touchpad], [touchpad], false, [touchpad])).toBe('use');
      expect(holdingPadPress([touchpad], [touchpad], true, [touchpad])).toBe('use');
    });

    it('rebound to a button an open surface reads, it follows the rule for interact (#519): the surface keeps its job', () => {
      const interact = [cross];
      for (const b of HOLDING_OPEN_READS.surface) {
        if (b === cross) continue;
        // Nothing open: the inventory's, even on Circle or Options (which then no longer leave).
        expect(holdingPadPress([b], interact, false, [b]), String(b)).toBe('inventory');
        // Something open: Circle and Options close it, the rest is left to the surface; never the inventory.
        const open = holdingPadPress([b], interact, true, [b]);
        expect(open, String(b)).toBe(b === MENU_BUTTONS.back || b === MENU_BUTTONS.options ? 'back' : null);
      }
      // Square is the start screen's inventory button, not the holding's: read only when a preset binds it.
      expect(holdingPadPress([square], interact, false, [touchpad])).toBe(null);
      expect(holdingPadPress([square], interact, false, [square])).toBe('inventory');
      expect(holdingPadPress([square], interact, true, [square])).toBe('inventory');
      expect(holdingPadPress([square], interact, 'name', [square])).toBe(null);
    });
  });

  describe("a pad hint draws its family's button of the Touchpad and Select (#573's ruling, #575)", () => {
    it('where the labels hold both, the DualSense keeps the Touchpad and the Xbox family Select; anything else is as bound', () => {
      expect(familyLabels(['Touchpad', 'Select'], 'ps')).toEqual(['Touchpad']);
      expect(familyLabels(['Touchpad', 'Select'], 'xb')).toEqual(['Select']);
      // The order bound and what stands beside them do not matter (the inventory screen's footer: Circle, then the binding).
      expect(familyLabels(['Select', 'Touchpad'], 'ps')).toEqual(['Touchpad']);
      expect(familyLabels(['Circle', 'Touchpad', 'Select'], 'ps')).toEqual(['Circle', 'Touchpad']);
      expect(familyLabels(['Circle', 'Touchpad', 'Select'], 'xb')).toEqual(['Circle', 'Select']);
      // Only one of the two bound (a rebinding): drawn as bound, on either family.
      for (const family of ['ps', 'xb'] as const) {
        expect(familyLabels(['Touchpad'], family)).toEqual(['Touchpad']);
        expect(familyLabels(['Select'], family)).toEqual(['Select']);
        expect(familyLabels(['Triangle', 'R2'], family)).toEqual(['Triangle', 'R2']);
        expect(familyLabels([], family)).toEqual([]);
      }
      // Never the keyboard's labels.
      expect(familyLabels(['Touchpad', 'Select'], 'keyboard')).toEqual(['Touchpad', 'Select']);
    });

    it("every preset's inventory hint is one name per family, and the presses are still both buttons", () => {
      for (const preset of PRESETS) {
        expect(hintFrom({ preset, family: 'ps' }, 'inventory').labels, preset.id).toEqual(['Touchpad']);
        expect(hintFrom({ preset, family: 'xb' }, 'inventory').labels, preset.id).toEqual(['Select']);
        for (const context of ['combat', 'calm'] as const) {
          expect(hintFrom({ preset, family: 'xb' }, 'inventory', context).labels, preset.id).toEqual(['Select']);
          expect(buttonsFor(preset, 'inventory', context), preset.id).toEqual([17, 8]);
        }
        // No other hint changes with the family.
        for (const action of Object.keys(preset.bindings) as (keyof typeof preset.bindings)[])
          if (action !== 'inventory')
            expect(hintFrom({ preset, family: 'xb' }, action).labels, `${preset.id} ${action}`).toEqual(
              hintFrom({ preset, family: 'ps' }, action).labels,
            );
      }
    });
  });

  it('no preset binds Options to an action, so the menu press never reaches the roam', () => {
    for (const preset of PRESETS)
      for (const context of ['combat', 'calm'] as const)
        for (const action of Object.keys(preset.bindings) as (keyof typeof preset.bindings)[])
          expect(buttonsFor(preset, action, context), `${preset.id} ${action}`).not.toContain(MENU_BUTTONS.options);
  });
});

describe("a pad's stick as use of the pad (controls.md §5; one deadzone, the walk's: #628)", () => {
  const padWith = (axes: number[]): Gamepad =>
    ({ axes, buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) }) as unknown as Gamepad;

  it('a stick tilted the deadzone exactly, by length, is not use; past it, either stick is', () => {
    expect(padSnapshot(padWith([STICK_DEADZONE, 0, 0, 0]))?.stick).toBe(false);
    expect(padSnapshot(padWith([0.12, 0.16, 0, 0]))?.stick).toBe(false);
    expect(padSnapshot(padWith([STICK_DEADZONE + 0.01, 0, 0, 0]))?.stick).toBe(true);
    expect(padSnapshot(padWith([0.15, 0.15, 0, 0]))?.stick).toBe(true);
    expect(padSnapshot(padWith([0, 0, 0, -(STICK_DEADZONE + 0.01)]))?.stick).toBe(true);
  });

  it('no pad: nothing to read', () => {
    expect(padSnapshot(null)).toBeNull();
  });
});
