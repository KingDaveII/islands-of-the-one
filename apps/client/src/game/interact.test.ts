import { defaultTuning, INTERACTABLE_TYPES, roomTemplates, TILE_SIZE_PX, validateInteractablesData, type InteractablesData, type RoomTemplate } from '@iot/shared';
import { createRun, SUB, type RunState } from '@iot/sim';
import { describe, expect, it } from 'vitest';
import { interactables, interactablesFrom, promptLabel, promptTarget, type Interactable } from './interact.js';

function state(rooms: RoomTemplate[] = roomTemplates): RunState {
  return createRun({ seed: 1, tuning: defaultTuning, rooms, weapon: 'hookblade' }).state;
}

/** A fixture room with one of each of the seven types placed along row 3, two tiles apart (interactables.json's shape, checked by its validator). */
const HALL: RoomTemplate = {
  name: 'Fixture Hall',
  tiles: [
    '##########DD##########',
    '#....................#',
    '#.P..................#',
    '#....................#',
    '#....................#',
    '#..................S.#',
    '######################',
  ],
};
const IDS = ['a-trace', 'a-stranger', 'a-bowl', 'a-forge', 'a-boat', 'a-book', 'a-shell'] as const;
function fixture(): InteractablesData {
  const result = validateInteractablesData(
    {
      clearTiles: 1,
      packFull: { who: 'hint', text: 'No room for it.' },
      definitions: INTERACTABLE_TYPES.map((type, i) => ({
        id: IDS[i],
        type,
        tooltip: { who: 'tooltip', text: `Fixture thing ${i + 1}.` },
        ...(type === 'pickup' ? { itemId: 'fixture-shell', claim: 'first-come' } : {}),
      })),
      placements: IDS.map((id, i) => ({ template: HALL.name, id, col: 5 + 2 * i, row: 3 })),
    },
    { items: [{ id: 'fixture-shell', kind: 'lore' }], rooms: [HALL] },
  );
  if (!result.ok) throw new Error(result.problems.join('\n'));
  return result.data;
}

describe('the interact prompt', () => {
  it('prompts for the one shipped thing, the Glowing Shell on its stand-in cell in the Shell Gallery (#376); chests open on contact and are never interactables', () => {
    const s = state();
    expect(s.chests.length).toBeGreaterThan(0);
    const cell = (n: number): number => (n * TILE_SIZE_PX + TILE_SIZE_PX / 2) * SUB;
    for (const template of roomTemplates) {
      const things = interactables(template.name);
      if (template.name !== 'Shell Gallery') expect(things, template.name).toEqual([]);
      else
        expect(things).toEqual([
          {
            id: 'glowing-shell',
            type: 'pickup',
            x: cell(16),
            y: cell(6),
            label: 'TAKE',
            tooltip: 'Glowing Shell: A shell that is all light and no hunger. Slow to anger. The Wet House pays double for one unbroken.',
          },
        ]);
    }
    // In the Shell Gallery: out of the prompt's range from the start, nine tiles south; TAKE beside it, in Calm only.
    const gallery = roomTemplates.filter((t) => t.name === 'Shell Gallery');
    const g = state(gallery);
    const range = defaultTuning.juice.promptRangePx * SUB;
    const things = interactables('Shell Gallery');
    expect(g.context).toBe('calm');
    expect(promptTarget(g, range, things)).toBeNull();
    g.player.x = cell(16);
    g.player.y = cell(7);
    expect(promptTarget(g, range, things)?.label).toBe('TAKE');
    g.context = 'combat';
    expect(promptTarget(g, range, things)).toBeNull();
  });

  it('shows the nearest interactable in reach in Calm only', () => {
    const s = state();
    const p = s.player;
    const thing = (dx: number, label: string): Interactable => ({ id: 'a-thing', type: 'inspect', x: p.x + dx * SUB, y: p.y, label, tooltip: '' });
    const near = thing(20, 'TAKE');
    const far = thing(30, 'LOOK');
    const out = thing(200, 'NO');
    expect(s.context).toBe('calm');
    expect(promptTarget(s, 40 * SUB, [out, far, near])).toBe(near);
    expect(promptTarget(s, 25 * SUB, [out, far, near])).toBe(near);
    expect(promptTarget(s, 10 * SUB, [out, far, near])).toBeNull();
    s.context = 'combat';
    expect(promptTarget(s, 40 * SUB, [out, far, near])).toBeNull();
    s.context = 'calm';
    s.player.action = 'dead';
    expect(promptTarget(s, 40 * SUB, [near])).toBeNull();
  });
});

describe('interactables from data (interactables.json)', () => {
  it("takes the prompt's word from the type, never from the data: LOOK, TALK, USE, WORK, BOARD, SIGN, TAKE", () => {
    expect(INTERACTABLE_TYPES.map(promptLabel)).toEqual(['LOOK', 'TALK', 'USE', 'WORK', 'BOARD', 'SIGN', 'TAKE']);
    expect(promptLabel('pickup')).toBe('TAKE');
  });

  it('reads the placements of the room being played, each at the centre of its cell in sim units', () => {
    const things = interactablesFrom(fixture(), HALL.name);
    expect(things.map((t) => t.id)).toEqual([...IDS]);
    expect(things.map((t) => t.type)).toEqual(INTERACTABLE_TYPES);
    expect(things.map((t) => t.label)).toEqual(['LOOK', 'TALK', 'USE', 'WORK', 'BOARD', 'SIGN', 'TAKE']);
    expect(things[0]).toEqual({ id: 'a-trace', type: 'inspect', x: (5 * TILE_SIZE_PX + TILE_SIZE_PX / 2) * SUB, y: (3 * TILE_SIZE_PX + TILE_SIZE_PX / 2) * SUB, label: 'LOOK', tooltip: 'Fixture thing 1.' });
    // Another room's placements are not this room's.
    expect(interactablesFrom(fixture(), 'Shell Gallery')).toEqual([]);
  });

  it('prompts for each of the seven types with its verb, within the range and in Calm only', () => {
    const things = interactablesFrom(fixture(), HALL.name);
    const s = state([HALL]);
    expect(s.room.tiles).toEqual(HALL.tiles);
    const range = defaultTuning.juice.promptRangePx * SUB;
    // From the start, (2, 2), the nearest thing is three tiles off: out of the prompt's range.
    expect(s.context).toBe('calm');
    expect(promptTarget(s, range, things)).toBeNull();
    const verbs = ['LOOK', 'TALK', 'USE', 'WORK', 'BOARD', 'SIGN', 'TAKE'];
    things.forEach((thing, i) => {
      // Standing one tile under it: it is the nearest (its neighbours are two tiles to either side).
      s.context = 'calm';
      s.player.x = thing.x;
      s.player.y = thing.y + TILE_SIZE_PX * SUB;
      const target = promptTarget(s, range, things);
      expect(target, thing.id).toBe(thing);
      expect(target?.label).toBe(verbs[i]);
      // The range is a distance: at its edge the prompt is up, one sim unit past it there is none.
      s.player.y = thing.y;
      s.player.x = thing.x;
      expect(promptTarget(s, 0, things)).toBe(thing);
      expect(promptTarget(s, range, [thing])).toBe(thing);
      s.player.y = thing.y + range;
      expect(promptTarget(s, range, [thing])).toBe(thing);
      s.player.y = thing.y + range + 1;
      expect(promptTarget(s, range, [thing])).toBeNull();
      // In an encounter nothing prompts, a Pickup included: it prompts only in Calm.
      s.player.y = thing.y;
      s.context = 'combat';
      expect(promptTarget(s, range, things), thing.id).toBeNull();
    });
    const shell = things[6];
    expect(shell?.type).toBe('pickup');
    expect(shell?.label).toBe('TAKE');
  });
});
