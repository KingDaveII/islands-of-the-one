import { defaultTuning, hungWeaponsSheet, itemIconsSheet, ITEMS, RACK_SHEET, RACK_TEXT, type RackView, type SpriteSheet } from '@iot/shared';
import rackJson from '@iot/shared/assets/sprites/prop-weapon-rack.json' with { type: 'json' };
import type { Tuning } from '@iot/sim';
import { describe, expect, it } from 'vitest';
import { hungWeapons, moveRackFocus, rackCellLit, rackPanelHeight, rackPanelTop, rackPressable, rackRows, startWeapon, weaponName } from './rackView.js';

/**
 * The weapon rack's client logic (docs/design/holding.md "The weapon rack",
 * M2 Task 8): the panel's rows and their states from the answer's `rack`,
 * the focus through them, and the start screen's weapon from a holding
 * answer and its fallback without one.
 */
const t: Tuning = defaultTuning;
const m2: RackView = { weapons: [{ itemId: 'hookblade', ready: true }], chosen: 'hookblade' };
const three: RackView = {
  weapons: [
    { itemId: 'hookblade', ready: true },
    { itemId: 'sling', ready: false },
    { itemId: 'keelmaul', ready: true },
  ],
  chosen: 'keelmaul',
};

describe('rackRows', () => {
  it("M2: one row, the Hookblade, Taken, with LORE's card and its kit in input order", () => {
    expect(rackRows(m2)).toEqual([
      {
        itemId: 'hookblade',
        name: 'Hookblade',
        card: 'A short curved blade with a hook on its back and a coil of cord at the pommel. For getting close, and pulling things closer.',
        kit: 'Arc · Hook-thrust · Haul',
        state: 'taken',
        stateText: RACK_TEXT.TAKEN,
      },
    ]);
  });

  it('three weapons: the taken one highlighted, an owned one that can fight takes, one the sim can\'t run is greyed with LORE\'s line; roster order kept', () => {
    const rows = rackRows(three);
    expect(rows.map((r) => [r.itemId, r.name, r.state, r.stateText])).toEqual([
      ['hookblade', 'Hookblade', 'take', null],
      ['sling', 'Sling', 'not-ready', "Your hands aren't ready for this one yet."],
      ['keelmaul', 'Keelmaul', 'taken', 'Taken'],
    ]);
    expect(rows[1]?.kit).toBe('');
    expect(rows[1]?.card).toBe('A leather sling and a pouch of clay pellets, each pellet pressed with a mark. For keeping your distance.');
    expect(rows[2]?.card).toBe("A maul made from a piece of ship's keel, banded in iron. Heavy. For when there's no going around.");
    // A weapon not owned has no row; nothing owned, no rows.
    expect(rackRows({ weapons: [], chosen: null }).length).toBe(0);
    expect(rackRows({ weapons: [{ itemId: 'sling', ready: false }], chosen: null })).toEqual([
      expect.objectContaining({ itemId: 'sling', state: 'not-ready' }),
    ]);
  });

  it('presses only a TAKE row', () => {
    const rows = rackRows(three);
    expect(rows.map(rackPressable)).toEqual([true, false, false]);
    expect(rackPressable(undefined)).toBe(false);
  });

  it('lights the icon cell of a weapon that can go out (Taken, TAKE) and sinks one not ready yet (#285)', () => {
    expect(rackRows(three).map(rackCellLit)).toEqual([true, false, true]);
    expect(rackRows(m2).map(rackCellLit)).toEqual([true]);
  });

  it("every weapon has a cell in ART's item-icon sheet, so each row draws its icon (#285)", () => {
    const cells = new Set(itemIconsSheet.cells.map((c) => c.name));
    for (const w of ITEMS.filter((i) => i.kind === 'weapon')) expect(cells.has(w.id), w.id).toBe(true);
  });
});

describe('moveRackFocus', () => {
  it('wraps through the rows; stays at 0 with none', () => {
    expect(moveRackFocus(3, 0, 1)).toBe(1);
    expect(moveRackFocus(3, 2, 1)).toBe(0);
    expect(moveRackFocus(3, 0, -1)).toBe(2);
    expect(moveRackFocus(1, 0, 1)).toBe(0);
    expect(moveRackFocus(0, 0, 1)).toBe(0);
  });
});

describe("the panel's height (#295)", () => {
  // A one-line tooltip (11) and rows of 28 (the 24 px icon cell and the 4 px gap under it).
  const tip = 11;
  const one = [28];
  const three = [39, 39, 39];

  it('has no footer row without a refusal: the padding follows the last row', () => {
    // 8 padding, 10 title, 3, the tooltip, 4, the 1 px divider, 6, the row without its gap, 8 padding.
    expect(rackPanelHeight(tip, one, false)).toBe(8 + 10 + 3 + 11 + 4 + 1 + 6 + 24 + 8);
    expect(rackPanelHeight(tip, three, false)).toBe(8 + 10 + 3 + 11 + 4 + 1 + 6 + (39 + 39 + 35) + 8);
    // No rows (never: the kit hangs the Hookblade): still a whole panel.
    expect(rackPanelHeight(tip, [], false)).toBe(8 + 10 + 3 + 11 + 4 + 1 + 6 + 8);
  });

  it("a refusal adds the footer: the last row's gap, 2, the divider, 4 and the one line", () => {
    for (const rows of [one, three]) {
      expect(rackPanelHeight(tip, rows, true) - rackPanelHeight(tip, rows, false)).toBe(4 + 2 + 1 + 4 + 11);
    }
    // With the footer the panel is as tall as it always was before #295.
    expect(rackPanelHeight(tip, three, true)).toBe(8 + 10 + 3 + 11 + 4 + 1 + 6 + 117 + 2 + 1 + 4 + 11 + 8);
  });

  it('keeps its top where the panel without a footer is centred, so a refusal grows it downward', () => {
    const frame = { y: 0, h: 270 };
    const rest = rackPanelHeight(tip, three, false);
    const top = rackPanelTop(frame, tip, three);
    expect(top).toBe(Math.round(135 - rest / 2));
    expect(top + rackPanelHeight(tip, three, true)).toBeLessThanOrEqual(270);
    // An offset frame moves it with the frame.
    expect(rackPanelTop({ y: 20, h: 270 }, tip, three)).toBe(top + 20);
  });

  it("moves up only when the footer would pass the frame's bottom, and never above its top", () => {
    const tall = [60, 60, 60, 50];
    const rest = rackPanelHeight(tip, tall, false);
    const full = rackPanelHeight(tip, tall, true);
    const frame = { y: 0, h: rest + 30 };
    expect(frame.h - full).toBe(8);
    expect(rackPanelTop(frame, tip, tall)).toBe(frame.h - full);
    expect(rackPanelTop({ y: 5, h: full - 30 }, tip, tall)).toBe(5);
  });
});

describe('startWeapon', () => {
  it("takes the rack's choice from a holding answer, with LORE's line", () => {
    expect(startWeapon({ rack: m2 }, t)).toEqual({ weapon: 'hookblade', name: 'Hookblade', line: 'Taken from your weapon rack.' });
    expect(startWeapon({ rack: three }, t)).toEqual({ weapon: 'keelmaul', name: 'Keelmaul', line: 'Taken from your weapon rack.' });
  });

  it("falls back to the roster's first weapon that can fight when the answer can't be had, and the line says nothing", () => {
    expect(startWeapon(null, t)).toEqual({ weapon: 'hookblade', name: 'Hookblade', line: null });
    // An answer whose rack has nothing that can fight (never in M2) falls back the same way.
    expect(startWeapon({ rack: { weapons: [{ itemId: 'sling', ready: false }], chosen: null } }, t)).toEqual({ weapon: 'hookblade', name: 'Hookblade', line: null });
    // With nothing available at all the Hookblade is still the id the run asks for (the sim refuses it; the test bed's old behaviour).
    const locked: Tuning = { ...t, weaponRoster: t.weaponRoster.map((w) => ({ ...w, locked: true })) };
    expect(startWeapon(null, locked).weapon).toBe('hookblade');
  });

  it('names a weapon from items.json, else the tuning', () => {
    expect(weaponName('hookblade', t)).toBe('Hookblade');
    expect(weaponName('sling', t)).toBe('Sling');
    expect(weaponName('no-such', t)).toBe('no-such');
  });
});

describe('the weapons hung on the rack (#256)', () => {
  // ART's rack: a 64 x 72 cell, origin (32, 64); pegs peg_0 (27, 24), peg_1 (37, 24), peg_2 (45, 23). Each hung cell's `hang` is (7, 1).
  const rackSheet = rackJson as unknown as SpriteSheet;
  const anchor = { x: 560, y: 448 };
  const top = { x: anchor.x - 32, y: anchor.y - 64 };

  it("reads ART's rack sheet and hung cells as the issue gives them", () => {
    expect(hungWeaponsSheet.rack.sheet).toBe(RACK_SHEET);
    expect(rackSheet.meta.origin).toEqual({ x: 32, y: 64 });
    expect(rackSheet.frames.idle_0?.points).toEqual({ peg_0: [27, 24], peg_1: [37, 24], peg_2: [45, 23] });
    for (const c of hungWeaponsSheet.cells) expect(c.points.hang).toEqual([7, 1]);
  });

  it('hangs nothing in M2: the Hookblade is the one weapon, and it is taken', () => {
    expect(hungWeapons(m2, rackSheet, anchor)).toEqual([]);
  });

  it('hangs nothing without an answer', () => {
    expect(hungWeapons(null, rackSheet, anchor)).toEqual([]);
  });

  it('hangs each owned, untaken weapon on its roster peg, its hang point on the peg tip; the taken peg stays bare', () => {
    expect(hungWeapons(three, rackSheet, anchor)).toEqual([
      { itemId: 'hookblade', peg: 'peg_0', x: top.x + 27 - 7, y: top.y + 24 - 1 },
      { itemId: 'sling', peg: 'peg_1', x: top.x + 37 - 7, y: top.y + 24 - 1 },
    ]);
    const hookbladeTaken: RackView = { ...three, chosen: 'hookblade' };
    expect(hungWeapons(hookbladeTaken, rackSheet, anchor).map((h) => [h.itemId, h.peg])).toEqual([
      ['sling', 'peg_1'],
      ['keelmaul', 'peg_2'],
    ]);
    expect(hungWeapons(hookbladeTaken, rackSheet, anchor)[1]).toEqual({ itemId: 'keelmaul', peg: 'peg_2', x: top.x + 45 - 7, y: top.y + 23 - 1 });
  });

  it('places by owned order, not by roster slot: a Kindled with the Hookblade taken and the Keelmaul hangs it on peg_1', () => {
    const two: RackView = {
      weapons: [
        { itemId: 'hookblade', ready: true },
        { itemId: 'keelmaul', ready: true },
      ],
      chosen: 'hookblade',
    };
    expect(hungWeapons(two, rackSheet, anchor)).toEqual([{ itemId: 'keelmaul', peg: 'peg_1', x: top.x + 37 - 7, y: top.y + 24 - 1 }]);
  });

  it('draws nothing past the last peg, on a rack without pegs, or for a weapon without a hung cell', () => {
    const many: RackView = { weapons: [...three.weapons, { itemId: 'oar', ready: false }], chosen: 'hookblade' };
    expect(hungWeapons(many, rackSheet, anchor).map((h) => h.itemId)).toEqual(['sling', 'keelmaul']);
    const bare: SpriteSheet = { ...rackSheet, frames: Object.fromEntries(Object.entries(rackSheet.frames).map(([k, f]) => [k, { ...f, points: {} }])) };
    expect(hungWeapons(three, bare, anchor)).toEqual([]);
    const odd: RackView = { weapons: [{ itemId: 'oar', ready: false }], chosen: null };
    expect(hungWeapons(odd, rackSheet, anchor)).toEqual([]);
  });
});
