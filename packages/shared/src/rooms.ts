import roomsJson from '../data/rooms.json' with { type: 'json' };
import { isObject, ownerFix, problem, unknownFields, type ContentResult } from './content-checks.js';
import { tileDoors } from './tiles.js';
import { shippedFailed } from './shipped.js';

/**
 * The room templates (`packages/shared/data/rooms.json`): the data, checked
 * when this module loads (`validateRoomsData`), and the layout rules. GAME
 * DESIGN owns the layouts: a rule here reports a template, it never edits
 * one. The sim (`roomFromTemplate`) gets only templates that passed, so it
 * pads nothing and guesses nothing (docs/design/content.md "Room templates").
 */

/** One hand-made room of rooms.json: its name and its rows of legend characters. */
export interface RoomTemplate {
  name: string;
  tiles: string[];
}

/** rooms.json once checked. */
export interface RoomsData {
  /** Sim px per tile. */
  tileSize: number;
  /** What each legend character is, for whoever reads the file; the characters are `ROOM_LEGEND`. */
  legend: Readonly<Record<string, string>>;
  /** The widest and tallest a template may be, in tiles. */
  maxCols: number;
  maxRows: number;
  templates: RoomTemplate[];
}

/**
 * The closed set of legend characters, the ones the sim and the tile rule
 * know: wall, pillar, floor, player start, spawn point, exit door, chest. A
 * new one is a code change (the sim, `tileAt`, this list) before it is data.
 */
export const ROOM_LEGEND = ['#', 'o', '.', 'P', 'S', 'D', 'C'] as const;

/**
 * A chest is a solid pillar (GAME DESIGN 2026-10-17), so a template keeps
 * this many tiles of plain floor clear on every side of every `C` (the 5 × 5
 * square around it), with no player start (`P`) or spawn point (`S`) in
 * them either (GAME DESIGN's answer on #69): a chest never closes a corridor,
 * there is always room to circle it, and nothing spawns against it.
 */
export const CHEST_CLEAR_TILES = 2;

/** The one tile allowed round a chest: plain floor. Walls, pillars, doors, other chests, the player start and the spawn points are not. */
const CLEAR_TILE = '.';

/**
 * Where a template breaks the chest clearance rule: one line per chest that
 * has anything but plain floor within `CHEST_CLEAR_TILES` tiles of it (the
 * room's edge counts as wall), naming the chest's cell and what is in the
 * way. An empty list is a template that passes.
 */
export function chestClearanceProblems(
  template: RoomTemplate,
  clear = CHEST_CLEAR_TILES,
): string[] {
  const problems: string[] = [];
  const tileAt = (col: number, row: number): string => template.tiles[row]?.[col] ?? '#';
  template.tiles.forEach((line, row) => {
    for (let col = 0; col < line.length; col++) {
      if (line[col] !== 'C') continue;
      const blocked: string[] = [];
      for (let dr = -clear; dr <= clear; dr++) {
        for (let dc = -clear; dc <= clear; dc++) {
          if (dr === 0 && dc === 0) continue;
          const t = tileAt(col + dc, row + dr);
          if (t !== CLEAR_TILE) blocked.push(`${t} at (${col + dc}, ${row + dr})`);
        }
      }
      if (blocked.length)
        problems.push(
          `${template.name}: the chest at (${col}, ${row}) has ${blocked.length} of its ${(2 * clear + 1) ** 2 - 1} surrounding tiles not plain floor: ${blocked.join(', ')}`,
        );
    }
  });
  return problems;
}

const ROOMS_KEYS = ['$comment', 'tileSize', 'legend', 'maxCols', 'maxRows', 'templates'];
const TEMPLATE_KEYS = ['name', 'tiles'];
const isPositiveInt = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
const cellText = (col: number, row: number): string => `(${col}, ${row})`;

/**
 * What can be walked to from a template's player start: a test for a cell,
 * or null when the template has no single `P`. Walking is over floor (`.`,
 * `P`, `S`), up, down, left or right, never through a wall, a pillar, a door
 * or a chest. A solid cell (a door, a chest) counts as reached when a floor
 * tile beside it is. The room rule 6 and an interactable's placement
 * (interactables.ts) read the same walk.
 */
export function reachFromStart(template: RoomTemplate): ((col: number, row: number) => boolean) | null {
  const rows = template.tiles.length;
  const cols = template.tiles[0]?.length ?? 0;
  const at = (col: number, row: number): string => template.tiles[row]?.[col] ?? '#';
  const starts: [number, number][] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (at(c, r) === 'P') starts.push([c, r]);
  const start = starts.length === 1 ? starts[0] : undefined;
  if (!start) return null;
  const open = (c: number, r: number): boolean => ['.', 'P', 'S'].includes(at(c, r));
  const reached = new Set<number>([start[1] * cols + start[0]]);
  const stack: [number, number][] = [start];
  const around = (c: number, r: number): [number, number][] => [
    [c + 1, r],
    [c - 1, r],
    [c, r + 1],
    [c, r - 1],
  ];
  for (let cell = stack.pop(); cell; cell = stack.pop())
    for (const [c, r] of around(cell[0], cell[1])) {
      if (c < 0 || r < 0 || c >= cols || r >= rows || !open(c, r) || reached.has(r * cols + c)) continue;
      reached.add(r * cols + c);
      stack.push([c, r]);
    }
  return (c, r) => (open(c, r) ? reached.has(r * cols + c) : around(c, r).some(([nc, nr]) => reached.has(nr * cols + nc)));
}

/**
 * The layout problems of one template whose rows are even and use only legend
 * characters: the border, the counts of `P`, `S` and `D`, the doors, what
 * can't be reached from `P`, and the chest clearance. Each is "<what is
 * wrong>; <what GAME DESIGN does>", without the template's place in the file.
 */
function layoutProblems(template: RoomTemplate): string[] {
  const out: string[] = [];
  const fix = (action: string): string => ownerFix('GAME DESIGN', action);
  const rows = template.tiles.length;
  const cols = template.tiles[0]?.length ?? 0;
  const at = (col: number, row: number): string => template.tiles[row]?.[col] ?? '#';
  const cells = (ch: string): [number, number][] => {
    const found: [number, number][] = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (at(c, r) === ch) found.push([c, r]);
    return found;
  };

  // The border: wall or door all round, so nothing walks out of the room.
  const holes: string[] = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      if ((r === 0 || r === rows - 1 || c === 0 || c === cols - 1) && at(c, r) !== '#' && at(c, r) !== 'D')
        holes.push(`${at(c, r)} at ${cellText(c, r)}`);
  if (holes.length)
    out.push(`the border must be wall (#) or door (D) all round; it has ${holes.join(', ')}; ${fix('closes the border')}`);

  // One player start, at least one spawn point, at least one door.
  const starts = cells('P');
  if (starts.length !== 1)
    out.push(
      starts.length === 0
        ? `no player start (P); there must be exactly one; ${fix('places it')}`
        : `${starts.length} player starts (P) at ${starts.map(([c, r]) => cellText(c, r)).join(' ')}; there must be exactly one; ${fix('keeps one')}`,
    );
  if (cells('S').length === 0) out.push(`no spawn point (S); there must be at least one; ${fix('places one')}`);
  if (cells('D').length === 0)
    out.push(`no exit door (D); a room nobody can leave ends the run; ${fix('places a door, two D cells side by side in a border wall')}`);

  // Doors: pairs side by side in the north, west or east border wall, the only places a door piece fits (tiles.ts).
  for (const p of tileDoors(template).problems)
    out.push(`${p.startsWith(`${template.name}: `) ? p.slice(template.name.length + 2) : p}; ${fix('moves the door')}`);

  // Reach: every spawn point, door and chest can be got to from the player start over floor (4 ways, never
  // through a wall, a pillar, a door or a chest). A door or a chest is solid, so it is reached from a floor
  // tile beside it.
  const start = starts.length === 1 ? starts[0] : undefined;
  const isReached = reachFromStart(template);
  if (start && isReached) {
    for (const [ch, what] of [
      ['S', 'spawn point'],
      ['D', 'door cell'],
      ['C', 'chest'],
    ] as const)
      for (const [c, r] of cells(ch))
        if (!isReached(c, r))
          out.push(
            `the ${what} (${ch}) at ${cellText(c, r)} can't be reached from the player start at ${cellText(start[0], start[1])} over floor; ${fix('opens a way to it or moves it')}`,
          );
  }

  // Chests: two tiles of plain floor all round (the rule above, unchanged).
  for (const p of chestClearanceProblems(template))
    out.push(`${p.startsWith(`${template.name}: `) ? p.slice(template.name.length + 2) : p}; ${fix('moves the chest or clears the tiles')}`);
  return out;
}

/**
 * Check rooms.json-shaped data; every problem is listed, not just the first,
 * each as `<path> (<name>): <what is wrong>; <who does what>`
 * (docs/design/content.md). The file: the tile size, the legend (exactly
 * `ROOM_LEGEND`, each with its meaning), the size cap. Each template: a
 * unique name; rows no wider or taller than the cap, all the same width and
 * of legend characters only; then, for a template that got that far, the
 * layout rules: the border is wall or door; exactly one `P`, at least one `S`
 * and one `D`; doors in pairs side by side in the north, west or east border
 * wall; every `S`, `D` and `C` reachable from `P` over floor; two tiles of
 * plain floor round every chest (`chestClearanceProblems`).
 */
export function validateRoomsData(data: unknown): ContentResult<RoomsData> {
  if (!isObject(data) || !Array.isArray(data.templates))
    return { ok: false, problems: [problem('', null, 'expected { tileSize, legend, maxCols, maxRows, templates: [...] }', ownerFix('MAIN', 'restores the file\'s shape'))] };
  const problems: string[] = [];
  const main = (action: string): string => ownerFix('MAIN', action);
  const design = (action: string): string => ownerFix('GAME DESIGN', action);
  const extra = unknownFields(data, ROOMS_KEYS);
  if (extra) problems.push(problem('', null, extra, main('adds the field to the format first, or it goes')));
  const { tileSize, legend, maxCols, maxRows } = data;
  if (!isPositiveInt(tileSize)) problems.push(problem('tileSize', null, 'must be a positive whole number of sim px', main('sets it')));
  for (const [key, value] of [
    ['maxCols', maxCols],
    ['maxRows', maxRows],
  ] as const)
    if (!isPositiveInt(value)) problems.push(problem(key, null, 'must be a positive whole number of tiles', main('sets it')));

  // The legend: exactly the characters the sim knows, each with its meaning.
  const known: readonly string[] = ROOM_LEGEND;
  if (!isObject(legend)) problems.push(problem('legend', null, `must name each of ${known.join(' ')}`, main('restores it')));
  else {
    for (const [ch, meaning] of Object.entries(legend)) {
      if (!known.includes(ch))
        problems.push(problem('legend', null, `has "${ch}", which the sim doesn't know (the legend is ${known.join(' ')})`, main('teaches the sim the tile first')));
      else if (typeof meaning !== 'string' || meaning.trim() === '')
        problems.push(problem('legend', null, `"${ch}" has no meaning written`, main('writes it')));
    }
    for (const ch of known)
      if (!Object.hasOwn(legend, ch)) problems.push(problem('legend', null, `"${ch}" is missing (the legend is ${known.join(' ')})`, main('restores it')));
  }

  const templates: RoomTemplate[] = [];
  const names = new Set<string>();
  data.templates.forEach((entry: unknown, i) => {
    const path = `templates[${i}]`;
    if (!isObject(entry)) {
      problems.push(problem(path, null, 'not an object', design('writes it as { name, tiles: [rows] }')));
      return;
    }
    const { name, tiles } = entry;
    if (typeof name !== 'string' || name.trim() === '') {
      problems.push(problem(path, null, 'a template needs a name', design('names it')));
      return;
    }
    const before = problems.length;
    const add = (what: string): void => void problems.push(problem(path, name, what));
    const extraFields = unknownFields(entry, TEMPLATE_KEYS);
    if (extraFields) add(`${extraFields}; ${main('adds the field to the format first, or it goes')}`);
    if (names.has(name)) add(`another template is already named "${name}"; ${design('renames one')}`);
    names.add(name);
    if (!Array.isArray(tiles) || tiles.length === 0 || !tiles.every((row): row is string => typeof row === 'string' && row !== '')) {
      add(`tiles must be a list of rows of legend characters, at least one; ${design('writes the rows')}`);
      return;
    }
    const rows: string[] = tiles;
    const cols = rows[0]?.length ?? 0;
    if (isPositiveInt(maxRows) && rows.length > maxRows) add(`${rows.length} rows, the most is ${maxRows} (maxRows); ${design('makes the room smaller')}`);
    if (isPositiveInt(maxCols) && cols > maxCols) add(`${cols} tiles wide, the most is ${maxCols} (maxCols); ${design('makes the room smaller')}`);
    rows.forEach((row, r) => {
      if (row.length !== cols) add(`row ${r} is ${row.length} wide, the first row is ${cols}; ${design('evens the rows (nothing pads them)')}`);
      const strangers = [...new Set(Array.from(row).filter((ch) => !known.includes(ch)))];
      if (strangers.length)
        add(`row ${r} has ${strangers.map((ch) => JSON.stringify(ch)).join(', ')}, not in the legend (${known.join(' ')}); ${design('uses a legend character')}`);
    });
    // The layout rules read a rectangle of legend characters; on anything else they would only add noise.
    if (problems.length > before) return;
    const template: RoomTemplate = { name, tiles: [...rows] };
    for (const p of layoutProblems(template)) add(p);
    if (problems.length === before) templates.push(template);
  });
  if (data.templates.length === 0) problems.push(problem('templates', null, 'no templates; a run needs at least one room', design('writes one')));
  if (problems.length > 0) return { ok: false, problems };
  return {
    ok: true,
    data: {
      tileSize: tileSize as number,
      legend: { ...(legend as Record<string, string>) },
      maxCols: maxCols as number,
      maxRows: maxRows as number,
      templates,
    },
  };
}

function loadRooms(): RoomsData {
  const result = validateRoomsData(roomsJson);
  if (!result.ok) return shippedFailed('rooms.json', result.problems, { tileSize: 0, legend: {}, maxCols: 0, maxRows: 0, templates: [] });
  return result.data;
}

/** rooms.json, checked on load. */
export const roomsData: RoomsData = loadRooms();
/** Every room template, in rooms.json order; all of them passed `validateRoomsData`. */
export const roomTemplates: RoomTemplate[] = roomsData.templates;
export const TILE_SIZE_PX: number = roomsData.tileSize;
