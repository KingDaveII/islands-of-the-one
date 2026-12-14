import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  checkContent,
  INTERACTABLE_TYPES,
  INTERACTABLE_VERBS,
  INTERACTABLES,
  isPickupsResponse,
  isPickupTakeRequest,
  isPickupTakeResponse,
  ITEMS,
  MAX_INTERACTABLE_ID_LENGTH,
  pickupPackFullText,
  roomTemplates,
  validateItemsData,
  interactableDef,
  interactableVerb,
  PICKUP_CLAIMS,
  pickupDef,
  placementsIn,
  validateInteractablesData,
  validateRoomsData,
  type InteractableRefs,
  type InteractablesData,
} from '../src/index.js';

/**
 * Interactables as data (docs/design/content.md "Interactables",
 * docs/tasks/content-pipeline.md CP3): the format, the type's verb, a
 * Pickup's fields and a placement's cell. The shipped file passes; the bad
 * fixtures each fail with one line that names who fixes it. Nothing here
 * grants an item: the data only says what a thing is and where it stands.
 */
const shippedJson: unknown = JSON.parse(readFileSync(new URL('../data/interactables.json', import.meta.url), 'utf8'));

/** A fixture room: the start at (2, 2), a spawn point at (8, 5), a chest at (3, 6), a pillar at (6, 7), a walled-off pocket at (9, 7). */
const ROOM = {
  name: 'Fixture Hall',
  tiles: [
    '#####DD#####',
    '#..........#',
    '#.P........#',
    '#..........#',
    '#..........#',
    '#.......S..#',
    '#..C....####',
    '#.....o.#..#',
    '#.......####',
    '############',
  ],
};
const REFS: InteractableRefs = {
  items: [
    { id: 'fixture-shell', kind: 'lore' },
    { id: 'fixture-grain', kind: 'material' },
  ],
  rooms: [ROOM],
};
const line = (text: string): { who: string; text: string } => ({ who: 'tooltip', text });
/** One of each of the seven types, each placed on row 3, with the pickup at (10, 3). */
const SEVEN = {
  clearTiles: 1,
  packFull: { who: 'hint', text: 'No room for it.' },
  definitions: [
    { id: 'old-trace', type: 'inspect', tooltip: line('A trace, half washed out.') },
    { id: 'the-ferryman', type: 'talk', tooltip: line('He is looking at the water.') },
    { id: 'tithe-bowl', type: 'use', tooltip: line('A bowl, set into the stone.') },
    { id: 'the-forge', type: 'station', tooltip: line('It is still warm.') },
    { id: 'the-skiff', type: 'board', tooltip: line('Your boat.') },
    { id: 'the-guestbook', type: 'sign', tooltip: line('There is room on the page.') },
    { id: 'the-shell', type: 'pickup', tooltip: line('It is warm.'), itemId: 'fixture-shell', claim: 'one-per-player' },
  ],
  placements: [
    { template: 'Fixture Hall', id: 'old-trace', col: 4, row: 3 },
    { template: 'Fixture Hall', id: 'the-ferryman', col: 5, row: 3 },
    { template: 'Fixture Hall', id: 'tithe-bowl', col: 6, row: 3 },
    { template: 'Fixture Hall', id: 'the-forge', col: 7, row: 3 },
    { template: 'Fixture Hall', id: 'the-skiff', col: 8, row: 3 },
    { template: 'Fixture Hall', id: 'the-guestbook', col: 9, row: 3 },
    { template: 'Fixture Hall', id: 'the-shell', col: 10, row: 3 },
  ],
};
type Fixture = { clearTiles: unknown; packFull: unknown; definitions: Record<string, unknown>[]; placements: Record<string, unknown>[] };
const copy = (): Fixture => JSON.parse(JSON.stringify(SEVEN)) as Fixture;
const problemsOf = (data: unknown, refs: InteractableRefs = REFS): string[] => {
  const result = validateInteractablesData(data, refs);
  return result.ok ? [] : result.problems;
};
/** The fixture with its pickup (definition 6) changed. */
const withPickup = (change: Record<string, unknown>): Fixture => {
  const data = copy();
  data.definitions[6] = { ...data.definitions[6], ...change };
  return data;
};
/** The fixture with the pickup's placement (placement 6) changed. */
const withPlacement = (change: Record<string, unknown>): Fixture => {
  const data = copy();
  data.placements[6] = { ...data.placements[6], ...change };
  return data;
};
const parsed = (data: unknown): InteractablesData => {
  const result = validateInteractablesData(data, REFS);
  if (!result.ok) throw new Error(result.problems.join('\n'));
  return result.data;
};

describe('the seven interactable types', () => {
  it("has Game design's seven types, each with its one verb; a Pickup's is Take", () => {
    expect(INTERACTABLE_VERBS).toEqual({ inspect: 'Look', talk: 'Talk', use: 'Use', station: 'Work', board: 'Board', sign: 'Sign', pickup: 'Take' });
    expect(INTERACTABLE_TYPES).toEqual(['inspect', 'talk', 'use', 'station', 'board', 'sign', 'pickup']);
    expect(interactableVerb('pickup')).toBe('Take');
    expect(PICKUP_CLAIMS).toEqual(['one-per-player', 'first-come', 'shared-pool']);
  });
});

describe('interactables.json (validateInteractablesData)', () => {
  it('passes the shipped file, which places nothing yet', () => {
    expect(problemsOf(shippedJson, undefined)).toEqual([]);
    expect(validateInteractablesData(shippedJson).ok).toBe(true);
    expect(INTERACTABLES.definitions).toEqual([]);
    expect(INTERACTABLES.placements).toEqual([]);
    expect(placementsIn('Shell Gallery')).toEqual([]);
  });

  it('the fixture room is a room the room check passes', () => {
    const rooms = validateRoomsData({
      tileSize: 16,
      maxCols: 64,
      maxRows: 64,
      legend: { '#': 'wall', o: 'pillar', '.': 'floor', P: 'player start', S: 'spawn point', D: 'exit door', C: 'chest' },
      templates: [ROOM],
    });
    // The pocket at (9, 7) holds nothing the room rules ask to be reachable, so the room passes.
    expect(rooms.ok ? [] : rooms.problems).toEqual([]);
  });

  it('reads one of each type placed in a fixture room; a pickup takes one unless it says how many', () => {
    const data = parsed(SEVEN);
    expect(data.clearTiles).toBe(1);
    expect(data.definitions.map((def) => def.type)).toEqual(INTERACTABLE_TYPES);
    expect(data.placements).toEqual(SEVEN.placements);
    expect(placementsIn('Fixture Hall', data)).toHaveLength(7);
    expect(placementsIn('Elsewhere', data)).toEqual([]);
    expect(interactableDef('the-shell', data)).toEqual({
      id: 'the-shell',
      type: 'pickup',
      tooltip: { who: 'tooltip', text: 'It is warm.' },
      itemId: 'fixture-shell',
      quantity: 1,
      claim: 'one-per-player',
    });
    // What the server's Take will read: a Pickup's definition, and nothing for a thing that is no Pickup.
    expect(pickupDef('the-shell', data)?.itemId).toBe('fixture-shell');
    expect(pickupDef('the-forge', data)).toBeUndefined();
    expect(pickupDef('nothing', data)).toBeUndefined();
    const pool = parsed(withPickup({ itemId: 'fixture-grain', quantity: 3, claim: 'shared-pool', pool: 12 }));
    expect(pickupDef('the-shell', pool)).toMatchObject({ itemId: 'fixture-grain', quantity: 3, claim: 'shared-pool', pool: 12 });
    expect(parsed(withPickup({ claim: 'first-come' })).definitions[6]).not.toHaveProperty('pool');
  });

  it("has the full-pack line: a hint with no slots, LORE's words in the shipped file, needed as soon as a pickup is defined", () => {
    // Lore §16.3 (#358), word for word: one line for a refused Take, any pickup.
    expect(INTERACTABLES.packFull).toEqual({ who: 'hint', text: 'Your pack is full.' });
    expect(pickupPackFullText()).toBe('Your pack is full.');
    expect(parsed(SEVEN).packFull).toEqual({ who: 'hint', text: 'No room for it.' });
    expect(pickupPackFullText(parsed(SEVEN))).toBe('No room for it.');
    // A file with no pickup may leave it out.
    const plain = copy();
    plain.definitions.pop();
    plain.placements.pop();
    const without = { clearTiles: plain.clearTiles, definitions: plain.definitions, placements: plain.placements };
    expect(parsed(without).packFull).toBeNull();
    expect(pickupPackFullText(parsed(without))).toBeNull();
    // A file with one may not.
    const whole = copy();
    expect(problemsOf({ clearTiles: whole.clearTiles, definitions: whole.definitions, placements: whole.placements })).toEqual([
      'packFull: is missing, and the file defines a pickup: the line a refused Take shows when the pack is full, { "who": "hint", "text": "..." }; LORE writes the text (lore-writer)',
    ]);
    // It is a script line like any other: the hint voice, drawable, no slots.
    expect(problemsOf({ ...copy(), packFull: { who: 'tooltip', text: 'No room.' } })).toEqual(['packFull: who must be one of hint']);
    expect(problemsOf({ ...copy(), packFull: { who: 'hint', text: '' } })).toEqual(['packFull: text must be a non-empty string']);
    expect(problemsOf({ ...copy(), packFull: 'Your pack is full.' })).toEqual(['packFull: not an object']);
    expect(problemsOf({ ...copy(), packFull: { who: 'hint', text: 'No room for {items}.' } })[0]).toContain("packFull: {items} is a slot this file doesn't declare");
  });

  it('caps a definition id at what a Take can name', () => {
    const long = `a${'-a'.repeat(32)}`;
    expect(long.length).toBe(MAX_INTERACTABLE_ID_LENGTH + 1);
    const data = copy();
    (data.definitions[0] as Record<string, unknown>).id = long;
    (data.placements[0] as Record<string, unknown>).id = long;
    expect(problemsOf(data)).toEqual([`definitions[0] (${long}): id is 65 characters; at most 64; GAME DESIGN shortens it before it ships (game-designer)`]);
  });

  it('refuses a file of the wrong shape, an unknown field and a bad clearTiles', () => {
    const shape = "expected { clearTiles, definitions: [...], placements: [...] }; MAIN restores the file's shape (lead-dev)";
    expect(problemsOf(null)).toEqual([shape]);
    expect(problemsOf({ clearTiles: 1, definitions: [] })).toEqual([shape]);
    expect(problemsOf({ ...copy(), colour: 'red' })).toEqual(['unknown field(s) colour; MAIN adds the field to the format first, or it goes (lead-dev)']);
    for (const clearTiles of [-1, 1.5, '2', undefined])
      expect(problemsOf({ ...copy(), clearTiles }), String(clearTiles)).toEqual(['clearTiles: must be a whole number of tiles, 0 or more; GAME DESIGN sets it (game-designer)']);
  });

  it('refuses a bad id, a duplicate id, an unknown type and an unknown field of a definition', () => {
    const badId = copy();
    badId.definitions[0] = { ...badId.definitions[0], id: 'Old_Trace' };
    badId.placements.shift();
    expect(problemsOf(badId)).toEqual(['definitions[0]: id must be kebab-case (lowercase letters, digits and dashes, starting with a letter); GAME DESIGN names it (game-designer)']);
    const twice = copy();
    twice.definitions[1] = { ...twice.definitions[1], id: 'old-trace' };
    twice.placements.splice(1, 1);
    expect(problemsOf(twice)).toEqual(['definitions[1] (old-trace): another definition already has this id; GAME DESIGN renames the new one (a shipped id is never renamed) (game-designer)']);
    const type = copy();
    type.definitions[2] = { ...type.definitions[2], type: 'take' };
    expect(problemsOf(type)).toEqual([
      'definitions[2] (tithe-bowl): type must be one of inspect, talk, use, station, board, sign, pickup; GAME DESIGN picks the type; a new type is a code change first (game-designer)',
    ]);
    const field = copy();
    field.definitions[3] = { ...field.definitions[3], verb: 'Smelt' };
    expect(problemsOf(field)).toEqual(['definitions[3] (the-forge): unknown field(s) verb; MAIN adds the field to the format first, or it goes (lead-dev)']);
  });

  it("checks the tooltip as a script line: the tooltip voice, drawable, no slots, never changed", () => {
    const tip = (tooltip: unknown): string[] => {
      const data = copy();
      data.definitions[0] = { ...data.definitions[0], tooltip };
      return problemsOf(data);
    };
    expect(tip(undefined)).toEqual(['definitions[0] (old-trace): tooltip is missing: a line { "who": "tooltip", "text": "..." }; LORE writes the text (lore-writer)']);
    expect(tip('A trace.')).toEqual(['definitions[0].tooltip: not an object']);
    expect(tip({ who: 'kesh', text: 'A trace.' })).toEqual(['definitions[0].tooltip: who must be one of tooltip']);
    expect(tip({ who: 'tooltip', text: ' ' })).toEqual(['definitions[0].tooltip: text must be a non-empty string']);
    expect(tip({ who: 'tooltip', text: 'A trace ☃' })).toEqual(['definitions[0].tooltip: the fonts can\'t draw "☃"; don\'t change the text, flag it to LORE']);
    expect(tip({ who: 'tooltip', text: 'Gone for {duration}.' })).toEqual([
      "definitions[0].tooltip: {duration} is a slot this file doesn't declare (it declares none); use a declared slot, or ask MAIN for a new one (lead-dev)",
    ]);
    // Old Letters are never typed into a line (positions, never spelled: the 1st and the 2nd letter).
    const letters = String.fromCodePoint(0x5d0) + String.fromCodePoint(0x5d1);
    expect(tip({ who: 'tooltip', text: `It reads ${letters}.` })).toEqual([
      'definitions[0].tooltip: Old Letters are typed into the text; they are drawn from the letter sheet: MAIN gives the line a slot of kind tiles for them (lead-dev)',
    ]);
  });

  it("checks a pickup's fields: itemId, quantity, claim, and pool exactly when the claim is shared-pool", () => {
    const at = 'definitions[6] (the-shell): ';
    expect(problemsOf(withPickup({ itemId: 'wild-sliver' }))).toEqual([`${at}itemId must be an item of items.json; GAME DESIGN names the item; a new item goes into items.json first (game-designer)`]);
    expect(problemsOf(withPickup({ itemId: undefined }))).toHaveLength(1);
    for (const quantity of [0, -1, 1.5, '2', null])
      expect(problemsOf(withPickup({ quantity })), String(quantity)).toEqual([`${at}quantity must be a positive whole number (1 when left out); GAME DESIGN sets it (game-designer)`]);
    for (const claim of ['everyone', undefined, 1])
      expect(problemsOf(withPickup({ claim })), String(claim)).toEqual([`${at}claim must be one of one-per-player, first-come, shared-pool; GAME DESIGN says who may take it (game-designer)`]);
    for (const pool of [undefined, 0, -3, 2.5, '4'])
      expect(problemsOf(withPickup({ claim: 'shared-pool', pool })), String(pool)).toEqual([
        `${at}pool must be a positive whole number for a shared-pool pickup: how many takes it holds in all; GAME DESIGN sets it (game-designer)`,
      ]);
    for (const claim of ['one-per-player', 'first-come'])
      expect(problemsOf(withPickup({ claim, pool: 4 })), claim).toEqual([
        `${at}pool is for a shared-pool pickup only (this claim is ${claim}); GAME DESIGN takes it out, or makes the claim shared-pool (game-designer)`,
      ]);
    // Every problem of one definition is listed, not just the first.
    expect(problemsOf(withPickup({ itemId: 'nothing', quantity: 0, claim: 'mine' }))).toHaveLength(3);
  });

  it('refuses a pickup field on any other type: only a Pickup gives an item', () => {
    for (const [field, value] of [['itemId', 'fixture-shell'], ['quantity', 2], ['claim', 'first-come'], ['pool', 3]] as const) {
      const data = copy();
      data.definitions[3] = { ...data.definitions[3], [field]: value };
      expect(problemsOf(data), field).toEqual([`definitions[3] (the-forge): ${field}: only a pickup has this field (this is station); GAME DESIGN takes them out, or makes it a pickup (game-designer)`]);
    }
    for (let i = 0; i < 6; i++) {
      const data = copy();
      data.definitions[i] = { ...data.definitions[i], itemId: 'fixture-shell', claim: 'first-come' };
      const problems = problemsOf(data);
      expect(problems, String(i)).toHaveLength(1);
      expect(problems[0]).toContain('itemId, claim: only a pickup has these fields');
    }
  });

  it("checks a placement: a definition's id, a room of rooms.json, a cell inside it", () => {
    const at = 'placements[6] (the-shell): ';
    expect(problemsOf(withPlacement({ id: 'the-bell' }))).toEqual([
      'placements[6] (the-bell): id must be the id of a definition in this file; GAME DESIGN places a thing that is defined, or defines it first (game-designer)',
    ]);
    expect(problemsOf(withPlacement({ template: 'Shell Gallery' }))).toEqual([`${at}template must be the name of a room of rooms.json (Fixture Hall); GAME DESIGN names the room (game-designer)`]);
    for (const cell of [{ col: -1 }, { row: 2.5 }, { col: '4' }, { row: undefined }])
      expect(problemsOf(withPlacement(cell)), JSON.stringify(cell)).toEqual([
        `${at}col and row must be whole numbers, 0 or more: the cell, counted from the west and the north wall; GAME DESIGN sets them (game-designer)`,
      ]);
    expect(problemsOf(withPlacement({ col: 12 }))).toEqual([`${at}(12, 3) is outside Fixture Hall, which is 12 by 10 tiles; GAME DESIGN moves it into the room (game-designer)`]);
    expect(problemsOf(withPlacement({ row: 10 }))).toHaveLength(1);
    expect(problemsOf(withPlacement({ depth: 2 }))).toEqual([`${at}unknown field(s) depth; MAIN adds the field to the format first, or it goes (lead-dev)`]);
    expect(problemsOf({ ...copy(), placements: ['the-shell'] })).toEqual(['placements[0]: not an object; GAME DESIGN writes it as { template, id, col, row } (game-designer)']);
  });

  it('keeps a placement on plain floor, reachable from the start, clear of P, S and the chests, one to a cell', () => {
    const at = 'placements[6] (the-shell): ';
    const floor = (col: number, row: number, tile: string): string => `${at}(${col}, ${row}) in Fixture Hall is "${tile}", not plain floor (.); GAME DESIGN moves it to a floor tile (game-designer)`;
    expect(problemsOf(withPlacement({ col: 0, row: 3 }))).toEqual([floor(0, 3, '#')]);
    expect(problemsOf(withPlacement({ col: 6, row: 7 }))).toEqual([floor(6, 7, 'o')]);
    expect(problemsOf(withPlacement({ col: 5, row: 0 }))).toEqual([floor(5, 0, 'D')]);
    expect(problemsOf(withPlacement({ col: 2, row: 2 }))).toEqual([floor(2, 2, 'P')]);
    expect(problemsOf(withPlacement({ col: 8, row: 5 }))).toEqual([floor(8, 5, 'S')]);
    expect(problemsOf(withPlacement({ col: 3, row: 6 }))).toEqual([floor(3, 6, 'C')]);
    // The pocket behind the wall is floor nobody can walk to.
    expect(problemsOf(withPlacement({ col: 10, row: 7 }))).toEqual([
      `${at}(10, 7) in Fixture Hall can't be reached from the player start over floor; GAME DESIGN moves it, or opens a way to it (game-designer)`,
    ]);
    // clearTiles 1: beside the start, a spawn point or a chest is too close; two tiles off is clear.
    const near = (col: number, row: number, what: string): string =>
      `${at}(${col}, ${row}) in Fixture Hall is within 1 tile (clearTiles) of ${what}; GAME DESIGN moves it clear (game-designer)`;
    expect(problemsOf(withPlacement({ col: 3, row: 1 }))).toEqual([near(3, 1, 'the player start at (2, 2)')]);
    expect(problemsOf(withPlacement({ col: 7, row: 4 }))).toEqual([near(7, 4, 'a spawn point at (8, 5)')]);
    expect(problemsOf(withPlacement({ col: 4, row: 7 }))).toEqual([near(4, 7, 'a chest at (3, 6)')]);
    expect(problemsOf(withPlacement({ col: 6, row: 5 }))).toEqual([]);
    // The number is the data's: with 2 the same cell is too close to the spawn point, with 0 only the cell itself counts.
    expect(problemsOf({ ...withPlacement({ col: 6, row: 5 }), clearTiles: 2 })).toContain(
      `${at}(6, 5) in Fixture Hall is within 2 tiles (clearTiles) of a spawn point at (8, 5); GAME DESIGN moves it clear (game-designer)`,
    );
    expect(problemsOf({ ...withPlacement({ col: 3, row: 1 }), clearTiles: 0 })).toEqual([]);
    // No upper bound on the number, so the square is cut to the room: a typo is seven lines at once, never a loop over the square (#361).
    for (const clearTiles of [200000, Number.MAX_SAFE_INTEGER]) {
      const all = problemsOf({ ...copy(), clearTiles });
      expect(all).toHaveLength(SEVEN.placements.length);
      for (const one of all) expect(one).toContain(`in Fixture Hall is within ${clearTiles} tiles (clearTiles) of the player start at (2, 2), `);
    }
    expect(problemsOf(withPlacement({ col: 9, row: 3 }))).toEqual([`${at}(9, 3) in Fixture Hall already holds another placement; GAME DESIGN moves one (game-designer)`]);
    // One definition may stand in several cells.
    const twice = copy();
    twice.placements.push({ template: 'Fixture Hall', id: 'the-shell', col: 10, row: 1 });
    expect(problemsOf(twice)).toEqual([]);
  });
});

describe('interactables.json in the registry', () => {
  it("checks a pickup's item and a placement's room against the set being checked, not the shipped data", () => {
    const items = { items: [{ id: 'fixture-shell', name: 'Fixture shell', plural: 'fixture shells', description: 'A shell for a test.', kind: 'lore', stackLimit: 1 }] };
    const rooms = {
      tileSize: 16,
      maxCols: 64,
      maxRows: 64,
      legend: { '#': 'wall', o: 'pillar', '.': 'floor', P: 'player start', S: 'spawn point', D: 'exit door', C: 'chest' },
      templates: [ROOM],
    };
    const own = (set: Map<string, unknown>): string[] => checkContent(set).find((r) => r.file === 'interactables.json')?.problems ?? ['not in the set'];
    expect(checkContent(new Map<string, unknown>([['rooms.json', rooms]]))[0]?.problems).toEqual([]);
    expect(checkContent(new Map<string, unknown>([['items.json', items]]))[0]?.problems.filter((p) => !p.includes('item-icons'))).toEqual([]);
    // The set's own room and item: fine. The shipped data has neither.
    expect(own(new Map<string, unknown>([['interactables.json', SEVEN], ['items.json', items], ['rooms.json', rooms]]))).toEqual([]);
    const alone = own(new Map<string, unknown>([['interactables.json', SEVEN]]));
    expect(alone.filter((p) => p.includes('itemId must be an item of items.json'))).toHaveLength(1);
    expect(alone.filter((p) => p.includes('template must be the name of a room of rooms.json'))).toHaveLength(7);
    expect(alone).toHaveLength(8);
    // The shipped file, alone in a set, is checked against the shipped items and rooms.
    expect(own(new Map<string, unknown>([['interactables.json', shippedJson]]))).toEqual([]);
  });
});

describe('the Take over the API (docs/design/inventory.md "Pickups")', () => {
  it('takes exactly { pickupId }, a kebab-case id no longer than a definition may have', () => {
    expect(isPickupTakeRequest({ pickupId: 'glowing-shell' })).toBe(true);
    expect(isPickupTakeRequest({ pickupId: 'a'.repeat(MAX_INTERACTABLE_ID_LENGTH) })).toBe(true);
    for (const body of [
      null,
      'glowing-shell',
      [],
      {},
      { pickupId: 7 },
      { pickupId: '' },
      { pickupId: 'Glowing Shell' },
      { pickupId: 'glowing_shell' },
      { pickupId: '-shell' },
      { pickupId: 'a'.repeat(MAX_INTERACTABLE_ID_LENGTH + 1) },
      { pickupId: 'glowing-shell', itemId: 'sealed-gin' },
      { pickupId: 'glowing-shell', quantity: 2 },
      { id: 'glowing-shell' },
    ])
      expect(isPickupTakeRequest(body), JSON.stringify(body)).toBe(false);
  });

  it('guards the answers', () => {
    const inventory = { purse: [], pack: [{ itemId: 'ration', quantity: 1 }], store: [], baskets: {}, slots: [null, null] };
    const answer = { pickupId: 'found-ration', itemId: 'ration', quantity: 1, gone: true, inventory };
    expect(isPickupTakeResponse(answer)).toBe(true);
    expect(isPickupTakeResponse({ ...answer, quantity: 0 })).toBe(false);
    expect(isPickupTakeResponse({ ...answer, gone: 'yes' })).toBe(false);
    expect(isPickupTakeResponse({ ...answer, inventory: {} })).toBe(false);
    expect(isPickupTakeResponse({ ...answer, extra: 1 })).toBe(false);
    expect(isPickupsResponse({ gone: [] })).toBe(true);
    expect(isPickupsResponse({ gone: ['glowing-shell'] })).toBe(true);
    expect(isPickupsResponse({ gone: [3] })).toBe(false);
    expect(isPickupsResponse({ gone: [], taken: [] })).toBe(false);
    expect(isPickupsResponse({})).toBe(false);
  });
});

describe("the Glowing Shell's rows, ready to ship (#262; fixtures/glowing-shell.json)", () => {
  const ready = JSON.parse(readFileSync(new URL('./fixtures/glowing-shell.json', import.meta.url), 'utf8')) as {
    item: Record<string, unknown>;
    definition: Record<string, unknown>;
    placement: Record<string, unknown>;
  };

  it("carries LORE's words word for word (#358) and GAME DESIGN's fields (#357)", () => {
    expect(ready.item).toEqual({
      id: 'glowing-shell',
      name: 'Glowing Shell',
      plural: 'glowing shells',
      kind: 'lore',
      stackLimit: 1,
      from: 'the second cave; Husks, whole',
      description: "Warm, slow, lit from inside. It doesn't struggle. The Wet House will want it whole.",
    });
    expect(ready.definition).toEqual({
      id: 'glowing-shell',
      type: 'pickup',
      tooltip: { who: 'tooltip', text: 'Glowing Shell: A shell that is all light and no hunger. Slow to anger. The Wet House pays double for one unbroken.' },
      itemId: 'glowing-shell',
      quantity: 1,
      claim: 'one-per-player',
    });
    expect(ready.placement).toEqual({ template: 'Shell Gallery', id: 'glowing-shell', col: 16, row: 6 });
  });

  it('passes the item check and the interactables check against the shipped items and rooms', () => {
    const items = validateItemsData({ items: [...(JSON.parse(readFileSync(new URL('../data/items.json', import.meta.url), 'utf8')) as { items: unknown[] }).items, ready.item] });
    expect(items.ok ? [] : items.problems).toEqual([]);
    if (!items.ok) return;
    expect(items.items.at(-1)).toMatchObject({ id: 'glowing-shell', kind: 'lore', stackLimit: 1, skill: null, kit: null });
    const refs = { items: items.items, rooms: roomTemplates };
    const file = { clearTiles: INTERACTABLES.clearTiles, packFull: INTERACTABLES.packFull, definitions: [ready.definition], placements: [ready.placement] };
    expect(problemsOf(file, refs)).toEqual([]);
    const checked = validateInteractablesData(file, refs);
    expect(checked.ok && pickupDef('glowing-shell', checked.data)).toMatchObject({ itemId: 'glowing-shell', quantity: 1, claim: 'one-per-player' });
    // Defined and not placed is a file that passes too: the definition can ship before ticket #360 is answered.
    expect(problemsOf({ ...file, placements: [] }, refs)).toEqual([]);
  });

  it('is not shipped yet: the item waits for its icon, the definition for the item', () => {
    // When this fails because the Shell shipped, the fixture has done its work: delete it and this block.
    expect(ITEMS.some((item) => item.id === 'glowing-shell')).toBe(false);
    expect(pickupDef('glowing-shell')).toBeUndefined();
  });
});
