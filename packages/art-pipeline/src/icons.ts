import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { blank, blit, fillRect } from './image.js';
import { decodePng, encodePng } from './png.js';
import { PipelineError } from './errors.js';

/**
 * The item-icon review board: every cell of packages/shared/assets/item-icons-16px.png (laid out by
 * item-icons.json, written by art/clean/item-icons/icons.py) at 6x, one column per icon, on a lit-like
 * slot (hollow-below, top) and a sunken-like slot (hollow-deep, bottom), so each icon is judged on both
 * the lit and the empty inventory slot. Derived from the committed sheet, so `pnpm art:check` notices
 * when it goes stale, and a new icon (a new cell) appears on its own.
 */
export const ICON_SHEET = 'packages/shared/assets/item-icons-16px.png';
export const ICON_JSON = 'packages/shared/assets/item-icons.json';
export const ICON_BOARD = 'art/review/item-icons.png';
export const ICON_BOARD_NAME = 'item-icons';
/** The station icons (16 px, the holding HUD's active-action chip), judged the same way. */
export const STATION_ICON_SHEET = 'packages/shared/assets/station-icons-16px.png';
export const STATION_ICON_JSON = 'packages/shared/assets/station-icons.json';
export const STATION_ICON_BOARD = 'art/review/station-icons.png';
export const STATION_ICON_BOARD_NAME = 'station-icons';
const SETS = [
  { sheet: ICON_SHEET, json: ICON_JSON, board: ICON_BOARD, name: ICON_BOARD_NAME },
  { sheet: STATION_ICON_SHEET, json: STATION_ICON_JSON, board: STATION_ICON_BOARD, name: STATION_ICON_BOARD_NAME },
];
const SCALE = 6;
const LIT = '#5b5478'; // hollow-below
const SUNKEN = '#2a2540'; // hollow-deep

interface IconCell {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function buildIconBoard(root: string, set: (typeof SETS)[number] = SETS[0] as (typeof SETS)[number]): Map<string, Buffer> {
  const sheetPath = join(root, set.sheet);
  const jsonPath = join(root, set.json);
  if (!existsSync(sheetPath) || !existsSync(jsonPath)) throw new PipelineError(`${set.sheet} or ${set.json} is missing`);
  const sheet = decodePng(readFileSync(sheetPath));
  const cells = (JSON.parse(readFileSync(jsonPath, 'utf8')) as { cells: IconCell[] }).cells;
  const cw = cells.reduce((m, c) => Math.max(m, c.w), 0) * SCALE;
  const ch = cells.reduce((m, c) => Math.max(m, c.h), 0) * SCALE;
  const board = blank(cw * cells.length, ch * 2);
  cells.forEach((c, i) => {
    fillRect(board, i * cw, 0, cw, ch, LIT);
    fillRect(board, i * cw, ch, cw, ch, SUNKEN);
    const icon = blank(c.w, c.h);
    for (let y = 0; y < c.h; y++) {
      const from = ((c.y + y) * sheet.w + c.x) * 4;
      icon.data.set(sheet.data.subarray(from, from + c.w * 4), y * c.w * 4);
    }
    blit(board, icon, i * cw, 0, SCALE);
    blit(board, icon, i * cw, ch, SCALE);
  });
  return new Map([[set.board, encodePng(board)]]);
}

export function writeIconBoard(root: string): string[] {
  const written: string[] = [];
  for (const set of SETS) {
    if (!existsSync(join(root, set.sheet))) continue;
    for (const [path, bytes] of buildIconBoard(root, set)) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), bytes);
      written.push(path);
    }
  }
  return written;
}

export function checkIconBoard(root: string): string[] {
  const problems: string[] = [];
  for (const set of SETS) {
    // a root without the icon sheet (a test fixture) has no board to check
    if (!existsSync(join(root, set.sheet))) continue;
    let out: Map<string, Buffer>;
    try {
      out = buildIconBoard(root, set);
    } catch (e) {
      if (!(e instanceof PipelineError)) throw e;
      problems.push(...e.problems.map((p) => `${set.name}: ${p}`));
      continue;
    }
    for (const [path, bytes] of out) {
      const abs = join(root, path);
      if (!existsSync(abs)) problems.push(`${path} is missing: run pnpm art:build ${set.name}`);
      else if (!readFileSync(abs).equals(bytes))
        problems.push(`${path} differs from what ${set.sheet} builds: run pnpm art:build ${set.name} (never edit a review file)`);
    }
  }
  return problems;
}
