import { describe, expect, it } from 'vitest';
import roomsJson from '../data/rooms.json' with { type: 'json' };
import { CHEST_CLEAR_TILES, chestClearanceProblems, ROOM_LEGEND, roomsData, roomTemplates, TILE_SIZE_PX, validateRoomsData } from '../src/index.js';

/**
 * The chest clearance rule (GAME DESIGN 2026-10-17): chests are solid, so a
 * template keeps two tiles of floor clear all round every `C`. The test
 * fails on any template that breaks it (every chest moved to keep it, GAME
 * DESIGN's answer on #69); it never edits rooms.json, GAME DESIGN owns the
 * layouts. The rule also keeps the player start and the spawn points out of
 * those two tiles.
 */
describe('chest clearance (rooms.json)', () => {
  it('passes a chest with two tiles of plain floor all round, and nothing else', () => {
    const tiles = ['#######', '#.....#', '#.....#', '#..C..#', '#.....#', '#.....#', '#######'];
    expect(CHEST_CLEAR_TILES).toBe(2);
    expect(chestClearanceProblems({ name: 'Clear', tiles })).toEqual([]);
  });

  it("reports a player start or a spawn point within the two tiles (GAME DESIGN's answer on #69)", () => {
    const tiles = ['#######', '#.....#', '#..S..#', '#..C..#', '#P....#', '#.....#', '#######'];
    expect(chestClearanceProblems({ name: 'Spawns', tiles })).toEqual([
      'Spawns: the chest at (3, 3) has 2 of its 24 surrounding tiles not plain floor: S at (3, 2), P at (1, 4)',
    ]);
    // Three tiles off is fine.
    expect(
      chestClearanceProblems({
        name: 'Far',
        tiles: [
          'S.........',
          '..........',
          '..........',
          '....C.....',
          '..........',
          '..........',
          '.P........',
        ],
      }),
    ).toEqual([]);
  });

  it("reports a wall, a pillar, a door, another chest or the room's edge within two tiles, naming the chest", () => {
    expect(
      chestClearanceProblems({
        name: 'Walled',
        tiles: ['#######', '#.....#', '#..o..#', '#..C..#', '#.....#', '#....D#', '#######'],
      }),
    ).toEqual([
      'Walled: the chest at (3, 3) has 2 of its 24 surrounding tiles not plain floor: o at (3, 2), D at (5, 5)',
    ]);
    expect(chestClearanceProblems({ name: 'Edge', tiles: ['C....', '.....', '.....'] })).toEqual([
      'Edge: the chest at (0, 0) has 16 of its 24 surrounding tiles not plain floor: ' +
        '# at (-2, -2), # at (-1, -2), # at (0, -2), # at (1, -2), # at (2, -2), # at (-2, -1), # at (-1, -1), # at (0, -1), ' +
        '# at (1, -1), # at (2, -1), # at (-2, 0), # at (-1, 0), # at (-2, 1), # at (-1, 1), # at (-2, 2), # at (-1, 2)',
    ]);
    expect(
      chestClearanceProblems({ name: 'Pair', tiles: ['.......', '..C.C..', '.......'] }),
    ).toHaveLength(2);
    // The clearance is a parameter: one tile would pass what two tiles do not.
    expect(
      chestClearanceProblems(
        {
          name: 'Walled',
          tiles: ['#######', '#.....#', '#..o..#', '#..C..#', '#.....#', '#....D#', '#######'],
        },
        1,
      ),
    ).toEqual([
      'Walled: the chest at (3, 3) has 1 of its 8 surrounding tiles not plain floor: o at (3, 2)',
    ]);
  });

  it('every template of rooms.json keeps the rule (the five chests moved, GAME DESIGN 2026-10-17)', () => {
    expect(roomTemplates.flatMap((t) => chestClearanceProblems(t))).toEqual([]);
    // Where they stand now (col, row); a chest moves only by GAME DESIGN's word.
    const at = roomTemplates.map((t) => [
      t.name,
      ...t.tiles.flatMap((row, r) => (row.includes('C') ? [[row.indexOf('C'), r]] : [])),
    ]);
    expect(at).toEqual([
      ['Shell Gallery', [4, 15]],
      ['Crossing', [11, 11]],
      ['Narrow Hollow', [36, 3]],
      ['Core Ring', [6, 13]],
      ['Spill', [23, 7]],
    ]);
  });
});

/**
 * rooms.json as data (docs/design/content.md "Room templates"): the file is
 * validated on load and every rule has a bad fixture. A problem names the
 * template and who fixes it; the validator never edits a layout.
 */
describe('validateRoomsData (rooms.json)', () => {
  const GD = '(game-designer)';
  /** A sound 9 x 7 room: a north door, the player start, one spawn point. */
  const SOUND = ['###DD####', '#.......#', '#..S....#', '#.......#', '#....P..#', '#.......#', '#########'];
  const file = (templates: unknown[], over: Record<string, unknown> = {}): unknown => ({
    tileSize: 16,
    maxCols: 64,
    maxRows: 64,
    legend: roomsJson.legend,
    templates,
    ...over,
  });
  const problems = (data: unknown): string[] => {
    const result = validateRoomsData(data);
    return result.ok ? [] : result.problems;
  };
  /** The problems of one template named Test with these rows. */
  const room = (tiles: string[]): string[] => problems(file([{ name: 'Test', tiles }]));

  it('passes the shipped file, and the loader hands out exactly its templates', () => {
    const result = validateRoomsData(roomsJson);
    expect(result.ok ? [] : result.problems).toEqual([]);
    expect(roomTemplates).toEqual(roomsJson.templates);
    expect(roomTemplates.map((t) => t.name)).toEqual(['Shell Gallery', 'Crossing', 'Narrow Hollow', 'Core Ring', 'Spill']);
    expect(TILE_SIZE_PX).toBe(16);
    expect(roomsData.legend).toEqual(roomsJson.legend);
    expect(Object.keys(roomsJson.legend).sort()).toEqual([...ROOM_LEGEND].sort());
    for (const t of roomTemplates) {
      expect(t.tiles.length, t.name).toBeLessThanOrEqual(roomsData.maxRows);
      expect(t.tiles[0]?.length ?? 0, t.name).toBeLessThanOrEqual(roomsData.maxCols);
    }
  });

  it('passes a sound room', () => {
    expect(room(SOUND)).toEqual([]);
    expect(validateRoomsData(file([{ name: 'Test', tiles: SOUND }]))).toMatchObject({ ok: true, data: { templates: [{ name: 'Test', tiles: SOUND }] } });
  });

  it('a ragged row is a problem, never padded', () => {
    expect(room(['###DD####', '#.......#', '#..S..#', '#.......#', '#....P..#', '#.......#', '#########'])).toEqual([
      `templates[0] (Test): row 2 is 7 wide, the first row is 9; GAME DESIGN evens the rows (nothing pads them) ${GD}`,
    ]);
  });

  it('a character outside the legend is a problem, each named once per row', () => {
    expect(room(['###DD####', '#..x.x..#', '#..S....#', '#.......#', '#....P.T#', '#.......#', '#########'])).toEqual([
      `templates[0] (Test): row 1 has "x", not in the legend (# o . P S D C); GAME DESIGN uses a legend character ${GD}`,
      `templates[0] (Test): row 4 has "T", not in the legend (# o . P S D C); GAME DESIGN uses a legend character ${GD}`,
    ]);
  });

  it('no player start, or two, is a problem', () => {
    expect(room(['###DD####', '#.......#', '#..S....#', '#.......#', '#.......#', '#.......#', '#########'])).toEqual([
      `templates[0] (Test): no player start (P); there must be exactly one; GAME DESIGN places it ${GD}`,
    ]);
    expect(room(['###DD####', '#.P.....#', '#..S....#', '#.......#', '#....P..#', '#.......#', '#########'])).toEqual([
      `templates[0] (Test): 2 player starts (P) at (2, 1) (5, 4); there must be exactly one; GAME DESIGN keeps one ${GD}`,
    ]);
  });

  it('no spawn point, or no door, is a problem', () => {
    expect(room(['###DD####', '#.......#', '#.......#', '#.......#', '#....P..#', '#.......#', '#########'])).toEqual([
      `templates[0] (Test): no spawn point (S); there must be at least one; GAME DESIGN places one ${GD}`,
    ]);
    expect(room(['#########', '#.......#', '#..S....#', '#.......#', '#....P..#', '#.......#', '#########'])).toEqual([
      `templates[0] (Test): no exit door (D); a room nobody can leave ends the run; GAME DESIGN places a door, two D cells side by side in a border wall ${GD}`,
    ]);
  });

  it('a door off the border, a single D, or a south door is a problem', () => {
    expect(room(['#########', '#.......#', '#..S....#', '#..DD...#', '#....P..#', '#.......#', '#########'])).toEqual([
      `templates[0] (Test): the D cells at (3, 3) (4, 3) are not in the north, west or east border wall, so no door piece fits them; GAME DESIGN moves the door ${GD}`,
    ]);
    expect(room(['###D#####', '#.......#', '#..S....#', '#.......#', '#....P..#', '#.......#', '#########'])).toEqual([
      `templates[0] (Test): the D cells at (3, 0) are not a pair; a door is two D cells side by side in a border wall; GAME DESIGN moves the door ${GD}`,
    ]);
    expect(room(['#########', '#.......#', '#..S....#', '#.......#', '#....P..#', '#.......#', '###DD####'])).toEqual([
      `templates[0] (Test): the D cells at (3, 6) (4, 6) are a south door; no piece draws one (door_n, door_w and door_e only); GAME DESIGN moves the door ${GD}`,
    ]);
  });

  it('a border that is not wall or door is a problem', () => {
    expect(room(['###DD####', '#.......#', '...S....#', '#.......#', '#....P..#', '#.......o', '#########'])).toEqual([
      `templates[0] (Test): the border must be wall (#) or door (D) all round; it has . at (0, 2), o at (8, 5); GAME DESIGN closes the border ${GD}`,
    ]);
  });

  it('a spawn point, a door or a chest the player start cannot reach over floor is a problem', () => {
    // The spawn point is walled in; pillars count as wall.
    expect(room(['###DD####', '#.#...o.#', '#S#.....#', '####....#', '#....P..#', '#.......#', '#########'])).toEqual([
      `templates[0] (Test): the spawn point (S) at (1, 2) can't be reached from the player start at (5, 4) over floor; GAME DESIGN opens a way to it or moves it ${GD}`,
    ]);
    // The door is behind a wall: both its cells are named.
    expect(room(['###DD####', '#########', '#..S....#', '#.......#', '#....P..#', '#.......#', '#########'])).toEqual([
      `templates[0] (Test): the door cell (D) at (3, 0) can't be reached from the player start at (5, 4) over floor; GAME DESIGN opens a way to it or moves it ${GD}`,
      `templates[0] (Test): the door cell (D) at (4, 0) can't be reached from the player start at (5, 4) over floor; GAME DESIGN opens a way to it or moves it ${GD}`,
    ]);
    // A chest in a sealed room of its own (with its two clear tiles): reach is its own rule.
    const sealed = [
      '###DD##########',
      '#.......#.....#',
      '#..S....#.....#',
      '#.......#..C..#',
      '#....P..#.....#',
      '#.......#.....#',
      '###############',
    ];
    expect(room(sealed)).toEqual([
      `templates[0] (Test): the chest (C) at (11, 3) can't be reached from the player start at (5, 4) over floor; GAME DESIGN opens a way to it or moves it ${GD}`,
    ]);
    // A diagonal gap is no way through: reach is 4-way.
    expect(room(['###DD####', '#.....#S#', '#......##', '#.......#', '#....P..#', '#.......#', '#########']).filter((p) => p.includes("can't be reached"))).toHaveLength(1);
    expect(room(['###DD####', '#....#S.#', '#.....#.#', '#......##', '#....P..#', '#.......#', '#########']).filter((p) => p.includes("can't be reached"))).toHaveLength(1);
  });

  it('a chest with anything but plain floor within two tiles is a problem (the chest clearance rule, unchanged)', () => {
    expect(room(['###DD####', '#.......#', '#..S....#', '#....C..#', '#.......#', '#.P.....#', '#########'])).toEqual([
      `templates[0] (Test): the chest at (5, 3) has 1 of its 24 surrounding tiles not plain floor: S at (3, 2); GAME DESIGN moves the chest or clears the tiles ${GD}`,
    ]);
  });

  it('names are unique and present; a template over the size cap is a problem', () => {
    expect(problems(file([{ name: 'Test', tiles: SOUND }, { name: 'Test', tiles: SOUND }, { tiles: SOUND }, 'Shell Gallery']))).toEqual([
      `templates[1] (Test): another template is already named "Test"; GAME DESIGN renames one ${GD}`,
      `templates[2]: a template needs a name; GAME DESIGN names it ${GD}`,
      `templates[3]: not an object; GAME DESIGN writes it as { name, tiles: [rows] } ${GD}`,
    ]);
    expect(problems(file([{ name: 'Test', tiles: SOUND }], { maxCols: 8, maxRows: 6 }))).toEqual([
      `templates[0] (Test): 7 rows, the most is 6 (maxRows); GAME DESIGN makes the room smaller ${GD}`,
      `templates[0] (Test): 9 tiles wide, the most is 8 (maxCols); GAME DESIGN makes the room smaller ${GD}`,
    ]);
    expect(problems(file([{ name: 'Test', tiles: [] }]))).toEqual([
      `templates[0] (Test): tiles must be a list of rows of legend characters, at least one; GAME DESIGN writes the rows ${GD}`,
    ]);
  });

  it("the file's own shape is MAIN's: the legend is the closed set, the numbers are whole, no stray fields", () => {
    const legend: Record<string, unknown> = { ...roomsJson.legend, W: 'water', o: '' };
    delete legend.C;
    expect(problems(file([{ name: 'Test', tiles: SOUND, mood: 'damp' }], { legend, tileSize: 0, maxCols: 2.5, maxRows: undefined, theme: 'cave' }))).toEqual([
      'unknown field(s) theme; MAIN adds the field to the format first, or it goes (lead-dev)',
      'tileSize: must be a positive whole number of sim px; MAIN sets it (lead-dev)',
      'maxCols: must be a positive whole number of tiles; MAIN sets it (lead-dev)',
      'maxRows: must be a positive whole number of tiles; MAIN sets it (lead-dev)',
      'legend: "o" has no meaning written; MAIN writes it (lead-dev)',
      'legend: has "W", which the sim doesn\'t know (the legend is # o . P S D C); MAIN teaches the sim the tile first (lead-dev)',
      'legend: "C" is missing (the legend is # o . P S D C); MAIN restores it (lead-dev)',
      'templates[0] (Test): unknown field(s) mood; MAIN adds the field to the format first, or it goes (lead-dev)',
    ]);
    expect(problems(null)).toEqual(["expected { tileSize, legend, maxCols, maxRows, templates: [...] }; MAIN restores the file's shape (lead-dev)"]);
    expect(problems(file([]))).toEqual([`templates: no templates; a run needs at least one room; GAME DESIGN writes one ${GD}`]);
  });

  it('lists every problem of every template, not just the first', () => {
    const noStart = ['###DD####', '#.......#', '#.......#', '#.......#', '#.......#', '#.......#', '#########'];
    expect(problems(file([{ name: 'A', tiles: noStart }, { name: 'B', tiles: ['#########', '#..S.P..#', '#########'] }]))).toHaveLength(3);
  });
});
