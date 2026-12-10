import {
  framePoint,
  hangPoint,
  hungWeaponsSheet,
  itemDef,
  kitLine,
  RACK_PEGS,
  RACK_TEXT,
  type HoldingResponse,
  type HungWeaponsSheet,
  type RackView,
  type SpriteSheet,
} from '@iot/shared';
import { isWeaponAvailable, type Tuning } from '@iot/sim';
import { displayable } from './drawable.js';

/**
 * The weapon rack on the client (docs/design/holding.md "The weapon rack",
 * M2 Task 8), pure so it is tested in node: the panel's rows from the
 * holding answer's `rack` (one per weapon owned, in the server's roster
 * order, each with LORE's name and card, its kit on one line and its state),
 * the focus through the rows, and the start screen's weapon: the rack's
 * choice from a holding answer, or the roster's first weapon that can fight
 * when no answer can be had. The scene (ui/rackPanel.ts, scenes/StartScene.ts)
 * draws these and sends the choice; the server decides what hangs there.
 */

/** A row's state: the weapon going out next run, one that can be taken, or one the sim can't run yet (greyed). */
export type RackRowState = 'taken' | 'take' | 'not-ready';

export interface RackRow {
  itemId: string;
  name: string;
  /** LORE's card, muted and wrapped. */
  card: string;
  /** The kit in input order: "Arc · Hook-thrust · Haul"; empty for a weapon without one. */
  kit: string;
  state: RackRowState;
  /** The state's text on the right: "Taken", or LORE's not-ready line; null on a row with the TAKE button. */
  stateText: string | null;
}

/** The panel's rows: the weapons owned, in the answer's order (roster order), with their state. */
export function rackRows(rack: RackView): RackRow[] {
  return rack.weapons.map((w) => {
    const def = itemDef(w.itemId);
    const state: RackRowState = w.itemId === rack.chosen ? 'taken' : w.ready ? 'take' : 'not-ready';
    return {
      itemId: w.itemId,
      name: displayable(def?.name ?? w.itemId),
      card: displayable(def?.description ?? ''),
      kit: kitLine(w.itemId),
      state,
      stateText: state === 'taken' ? RACK_TEXT.TAKEN : state === 'not-ready' ? RACK_TEXT.NOT_READY : null,
    };
  });
}

/**
 * Whether a row's 24 px icon cell is lit (the weapon can go out: Taken or TAKE) or sunken (not ready yet), the two
 * states of ART's review board, art/review/item-icons.png (#285). The icon shows in its own colours in both.
 */
export function rackCellLit(row: RackRow): boolean {
  return row.state !== 'not-ready';
}

/** Up and down through the rows, wrapping; nothing to focus with no rows. */
export function moveRackFocus(count: number, focus: number, delta: number): number {
  if (count <= 0) return 0;
  return (((focus + delta) % count) + count) % count;
}

/** Whether Cross or Enter on a row does anything: only a row with the TAKE button chooses. */
export function rackPressable(row: RackRow | undefined): boolean {
  return row?.state === 'take';
}

/** The panel's padding inside its frame, and the height of one line of body text (UI px). */
export const RACK_PAD = 8;
export const RACK_LINE = 11;
/** The gap under each weapon's row; the last row's is the footer's when there is one. */
export const RACK_ROW_GAP = 4;
/** Above the rows: the padding, the title and its gap, then (after the tooltip) a gap, the divider and a gap. */
const RACK_HEAD = RACK_PAD + 10 + 3;
const RACK_HEAD_RULE = 4 + 1 + 6;
/** The footer: a gap, the divider, a gap and the refusal's one line. */
const RACK_FOOTER = 2 + 1 + 4 + RACK_LINE;

/**
 * The panel's height (UI px) from the tooltip's height and each row's height (its gap included). The footer (a
 * divider and the refusal's line) is there only while a refusal shows (#295): without one the panel ends its padding
 * under the last row, with no blank strip.
 */
export function rackPanelHeight(tipH: number, rowHeights: readonly number[], footer: boolean): number {
  const rowsH = rowHeights.reduce((h, r) => h + r, 0);
  const head = RACK_HEAD + tipH + RACK_HEAD_RULE;
  return footer ? head + rowsH + RACK_FOOTER + RACK_PAD : head + Math.max(0, rowsH - RACK_ROW_GAP) + RACK_PAD;
}

/**
 * The panel's top (UI px): where the panel without a footer is centred in the frame, so a refusal's footer grows it
 * downward and nothing above moves while the line blinks. Only when the footer would run past the frame's bottom
 * does the top move up, and never above the frame's top.
 */
export function rackPanelTop(frame: { y: number; h: number }, tipH: number, rowHeights: readonly number[]): number {
  const rest = rackPanelHeight(tipH, rowHeights, false);
  const full = rackPanelHeight(tipH, rowHeights, true);
  const centred = Math.round(frame.y + frame.h / 2 - rest / 2);
  return Math.max(frame.y, Math.min(centred, frame.y + frame.h - full));
}

/** What the start screen shows and starts with: the weapon's id and name, and the line under it (null when it didn't come from the rack). */
export interface StartWeapon {
  weapon: string;
  name: string;
  line: string | null;
}

/**
 * The run's weapon on the start screen (GAME DESIGN: the rack decides; START
 * RUN takes the weapon chosen there): `rack.chosen` from a holding answer,
 * with "Taken from your weapon rack." under its name; without an answer
 * (the server is down, or no Kindled) the roster's first weapon that can
 * fight, as before, and the line says nothing.
 */
export function startWeapon(answer: Pick<HoldingResponse, 'rack'> | null, t: Tuning): StartWeapon {
  const chosen = answer?.rack.chosen ?? null;
  if (chosen !== null) return { weapon: chosen, name: weaponName(chosen, t), line: RACK_TEXT.FROM_RACK };
  const fallback = t.weaponRoster.find((w) => isWeaponAvailable(t, w.id))?.id ?? 'hookblade';
  return { weapon: fallback, name: weaponName(fallback, t), line: null };
}

/** A weapon's display name: items.json's, else the tuning's, else its id. */
export function weaponName(weaponId: string, t: Tuning): string {
  return displayable(itemDef(weaponId)?.name ?? t.weapons[weaponId]?.name ?? t.weaponRoster.find((w) => w.id === weaponId)?.name ?? weaponId);
}

/** A weapon hung on the rack: its item id (the hung-weapons frame), its peg, and where its cell's top-left goes (world px). */
export interface HungWeapon {
  itemId: string;
  peg: string;
  x: number;
  y: number;
}

/**
 * The weapons hanging on the rack (ART's hung-weapons sheet, #158; #256):
 * weapon i of the answer's `rack.weapons` (the owned ones, roster order)
 * hangs from peg i, the taken weapon's peg left bare. Each cell's `hang`
 * point sits on its peg: its top-left at the rack frame's top-left (the
 * anchor less the sheet's origin) plus the peg less `hang`. A weapon past the
 * last peg, a peg the rack sheet doesn't carry, or a weapon without a hung
 * cell draws nothing. No answer, nothing hangs. The pegs are `RACK_PEGS`
 * (the sheet's `rack.pegs`, held equal by the sheet test).
 */
export function hungWeapons(
  rack: RackView | null,
  rackSheet: SpriteSheet,
  anchor: { x: number; y: number },
  sheet: HungWeaponsSheet = hungWeaponsSheet,
): HungWeapon[] {
  if (!rack) return [];
  const { origin } = rackSheet.meta;
  return rack.weapons.flatMap((w, i) => {
    const peg = RACK_PEGS[i];
    if (peg === undefined || w.itemId === rack.chosen) return [];
    const at = framePoint(rackSheet, 'idle_0', peg);
    const hang = hangPoint(sheet, w.itemId);
    if (!at || !hang) return [];
    return [{ itemId: w.itemId, peg, x: anchor.x - origin.x + at.x - hang.x, y: anchor.y - origin.y + at.y - hang.y }];
  });
}
