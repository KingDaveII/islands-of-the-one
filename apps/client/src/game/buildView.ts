import {
  BUILD_TEXT,
  controlsData,
  isAvailablePiece,
  itemDef,
  needsSkillLine,
  nextRotation,
  pieceDef,
  pieceLimit,
  pieceRect,
  piecesFor,
  placementProblems,
  plotLevel,
  standingRect,
  standingTiles,
  TILE_SIZE_PX,
  tiny5Font,
  wrapText,
  type AvailablePieceDef,
  type HoldingLayout,
  type InventoryResponse,
  type LayoutPlot,
  type PieceFootprint,
  type PieceRotation,
  type PlacementProblem,
  type PlotsTuning,
  type PlotView,
  type Skill,
  type SkillView,
  type StandingPiece,
  type TilePoint,
  type TileRect,
  WORLD_PX_PER_UNIT,
} from '@iot/shared';
import { displayable } from './drawable.js';
import type { WorldRect } from './plotView.js';

/**
 * Build mode on the client (docs/design/holding.md "Build mode", M2 Task 6),
 * pure so it is tested in node: the side list's rows (each piece this
 * station can take, its placeholder picture, its materials against the
 * store, what it needs, its effect line and LORE's card), the header, the
 * ghost's colour from `placementProblems` plus the Kindled's own tile, the
 * rotation, the pad's tile cursor, the building moment's phases from the
 * tuning, and the pieces' tiles for the roam. The scene (ui/buildMode.ts,
 * render/pieces.ts) draws these and sends the routes; the server's answer
 * decides everything.
 */

/** A tile's side in world px (the world draws at 2 per sim px). */
export const TILE_WORLD_PX = TILE_SIZE_PX * WORLD_PX_PER_UNIT;

/** The icon placeholder for a piece until ART draws it: its name's initials ("Clay channel" → "CC", "Saw-horse" → "SH"). */
export function pieceInitials(name: string): string {
  return displayable(
    name
      .split(/[\s-]+/)
      .filter((w) => w !== '')
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('')
      .slice(0, 2),
  );
}

/** One material of a piece against the store: "Twisted log 340/300"; `short` when the store holds too few (the warning token). */
export interface MaterialLine {
  itemId: string;
  text: string;
  short: boolean;
}

/** One row of the side list. */
export interface PieceRowLines {
  pieceId: string;
  name: string;
  initials: string;
  footprint: PieceFootprint;
  materials: MaterialLine[];
  /** "Needs Writ line 2" / "Needs Farming 5", or null. */
  needs: string | null;
  /** GAME DESIGN's effect, apart from the card: "+25% work speed". */
  effect: string;
  /** LORE's card, the row's tooltip. */
  card: string;
  /** Needs a Writ line or a skill level the Kindled lacks: shown with what it needs, not pickable. */
  locked: boolean;
  /** Standing in this plot already (each kind once): not pickable to build; it is moved or taken down instead. */
  built: boolean;
  /** The store holds every material. */
  affordable: boolean;
}

/** The side list's width, its padding, one line of body text, and the gap under each piece's row (UI px). */
export const BUILD_LIST_W = 156;
export const BUILD_PAD = 6;
export const BUILD_LINE = 11;
export const BUILD_ROW_GAP = 6;

/**
 * How many rows the footer's line takes as drawn: body text wrapped at the list's inner width (144 UI px), by
 * Phaser's own wrap (`wrapText`). The waiting line and "Tap again to build" are one row; "Can't reach the server…",
 * the plot-limit refusal and the placement refusals are two (ART, readability.md §3, #560).
 */
export function buildFooterRows(line: string): number {
  return wrapText(tiny5Font, line, BUILD_LIST_W - 2 * BUILD_PAD).split('\n').length;
}

/**
 * The side list's height (UI px) from each row's height (its gap included), whether a standing piece is selected
 * (its line and MOVE and TAKE DOWN) and how many rows the footer's line takes as drawn (`buildFooterRows`; 0 for no
 * line). Under the rows a divider opens the part with the buttons and the footer's line, each there only while it
 * has something to show (#301): with neither, the list ends its padding under the last row, with no blank strip.
 * The list hangs from the frame's top, so what is added grows it downward and nothing above moves.
 *
 * Clear of the pack button (ART, readability.md §3 "Build mode's list stays clear of the pack button", #560):
 * - the last row's gap is dropped in every case, so a divider is 4 px under the last row as the header's is over
 *   the first;
 * - with a piece selected the footer's line stands in the piece name's row, above the buttons (the name is away
 *   while it is up): a one-row line adds nothing, and each further row pushes the buttons down a line;
 * - without a selection the line is the part under the divider, a line per wrapped row.
 */
export function buildListHeight(rowHeights: readonly number[], selected: boolean, footerRows: number): number {
  const rows = Math.max(0, rowHeights.reduce((h, r) => h + r, 0) - BUILD_ROW_GAP);
  const head = BUILD_PAD + 10 + BUILD_LINE + 4 + 1 + 4;
  if (!selected && footerRows <= 0) return head + rows + BUILD_PAD;
  const under = selected ? Math.max(1, footerRows) * BUILD_LINE + 4 + 15 : footerRows * BUILD_LINE;
  return head + rows + 4 + 1 + 4 + under + BUILD_PAD;
}

/** What the store holds of an item. */
export function inStore(
  inventory: Pick<InventoryResponse, 'store'> | null,
  itemId: string,
): number {
  return inventory?.store.find((e) => e.itemId === itemId)?.quantity ?? 0;
}

/** The materials lines of a piece against the store, by the item's display name (LORE). */
export function materialLines(
  def: AvailablePieceDef,
  inventory: Pick<InventoryResponse, 'store'> | null,
): MaterialLine[] {
  return def.cost.map((c) => {
    const have = inStore(inventory, c.itemId);
    return {
      itemId: c.itemId,
      text: BUILD_TEXT.MATERIAL(
        displayable(itemDef(c.itemId)?.name ?? c.itemId.replaceAll('-', ' ')),
        have,
        c.quantity,
      ),
      short: have < c.quantity,
    };
  });
}

/** What a piece needs that the Kindled lacks: the Writ line first, then the skill level; null when nothing. */
export function needsLine(
  def: AvailablePieceDef,
  writLines: number,
  skills: Partial<Record<Skill, Pick<SkillView, 'level'>>>,
): string | null {
  if (def.writLine > writLines) return BUILD_TEXT.NEEDS_LINE(def.writLine);
  if (def.skill && (skills[def.skill.skill]?.level ?? 1) < def.skill.level)
    return needsSkillLine(def.skill);
  return null;
}

/** The side list: the pieces this station kind can take, in pieces.json order. */
export function pieceRows(
  kindId: string,
  plot: Pick<PlotView, 'pieces'>,
  inventory: Pick<InventoryResponse, 'store'> | null,
  writLines: number,
  skills: Partial<Record<Skill, Pick<SkillView, 'level'>>>,
): PieceRowLines[] {
  return piecesFor(kindId).map((def) => {
    const built = plot.pieces.some((p) => p.pieceId === def.id);
    // A piece already standing shows "Standing" in place of its cost (GAME DESIGN 2026-10-19).
    const materials = built
      ? [{ itemId: '', text: BUILD_TEXT.STANDING, short: false }]
      : materialLines(def, inventory);
    const needs = built ? null : needsLine(def, writLines, skills);
    return {
      pieceId: def.id,
      name: displayable(def.name),
      initials: pieceInitials(def.name),
      footprint: def.footprint,
      materials,
      needs,
      effect: BUILD_TEXT.EFFECT_SPEED(Math.round(def.effect.permille / 10)),
      card: displayable(def.card),
      locked: needs !== null,
      built,
      affordable: materials.every((m) => !m.short),
    };
  });
}

/** Build mode's header: "Field, level 2" and "Pieces 1/2". */
export function buildHeader(
  plot: Pick<PlotView, 'pieces'>,
  kindName: string,
  writLines: number,
): { title: string; count: string } {
  return {
    title: BUILD_TEXT.HEADER(displayable(kindName), plotLevel(plot.pieces)),
    count: BUILD_TEXT.PIECES_COUNT(plot.pieces.length, pieceLimit(writLines)),
  };
}

/** The plot sentence panel's pieces line: the standing pieces' names, or "Pieces: none yet" (LORE). */
export function piecesLine(pieces: readonly Pick<StandingPiece, 'pieceId'>[]): string {
  if (pieces.length === 0) return BUILD_TEXT.PIECES_NONE_YET;
  return BUILD_TEXT.PIECES_LIST(
    pieces.map((p) => displayable(pieceDef(p.pieceId)?.name ?? p.pieceId)),
  );
}

// --- The ghost --------------------------------------------------------------------

/** The ghost: a piece's footprint following the pointer or the cursor; `moving` when it is a standing piece being moved. */
export interface Ghost {
  pieceId: string;
  col: number;
  row: number;
  rotation: PieceRotation;
  moving: boolean;
}

/** The tile under a sim-px point. */
export function tileOfSim(x: number, y: number): TilePoint {
  return { col: Math.floor(x / TILE_SIZE_PX), row: Math.floor(y / TILE_SIZE_PX) };
}

/** The tile under a world-px point. */
export function tileOfWorld(x: number, y: number): TilePoint {
  return { col: Math.floor(x / TILE_WORLD_PX), row: Math.floor(y / TILE_WORLD_PX) };
}

/** The ghost's footprint rectangle, or null for a piece this build can't build. */
export function ghostRect(
  ghost: Pick<Ghost, 'pieceId' | 'col' | 'row' | 'rotation'>,
): TileRect | null {
  const def = pieceDef(ghost.pieceId);
  return isAvailablePiece(def)
    ? pieceRect(def.footprint, ghost.col, ghost.row, ghost.rotation)
    : null;
}

/** The ghost placed under a tile: its footprint centred on it (the top-left tile of an even side is the one nearer the pointer). */
export function ghostAt(ghost: Ghost, tile: TilePoint): Ghost {
  const rect = ghostRect(ghost);
  if (!rect) return { ...ghost, col: tile.col, row: tile.row };
  return {
    ...ghost,
    col: tile.col - Math.floor((rect.cols - 1) / 2),
    row: tile.row - Math.floor((rect.rows - 1) / 2),
  };
}

/**
 * What a confirm sends (LMB, Enter, Cross, the second tap): the piece on `tile`, the tile the ghost stands on as the
 * confirm is handled (the scene's `ghostTile()`, or the tapped tile), with the ghost's turn. Never the ghost's own
 * `col` and `row`: those are where the last frame drew it, and a key's step and Enter between two frames would build
 * on the tile the ghost had left (#569). The scene puts the ghost there too (`ghostAt`), so what is drawn next is
 * what was sent.
 */
export function ghostConfirm(ghost: Ghost, tile: TilePoint): Ghost {
  return ghostAt(ghost, tile);
}

/** The ghost turned a step about the same top-left tile: clockwise (R, R1, TURN), or back with -1 (L1; GAME DESIGN 2026-10-19). */
export function rotateGhost(ghost: Ghost, step: 1 | -1 = 1): Ghost {
  return {
    ...ghost,
    rotation:
      step === 1
        ? nextRotation(ghost.rotation)
        : nextRotation(nextRotation(nextRotation(ghost.rotation))),
  };
}

/** What the ghost's colour comes from: the shared placement reasons, plus the Kindled's own tile (positions are the client's). */
export interface GhostFit {
  fits: boolean;
  problems: PlacementProblem[];
  onKindled: boolean;
}

export function ghostFit(
  layout: HoldingLayout,
  plot: LayoutPlot,
  pieces: readonly StandingPiece[],
  ghost: Ghost,
  kindledTile: TilePoint | null,
): GhostFit {
  const problems = placementProblems(layout, plot, pieces, ghost);
  const rect = ghostRect(ghost);
  const onKindled =
    kindledTile !== null &&
    rect !== null &&
    kindledTile.col >= rect.col &&
    kindledTile.col < rect.col + rect.cols &&
    kindledTile.row >= rect.row &&
    kindledTile.row < rect.row + rect.rows;
  return { fits: problems.length === 0 && !onKindled, problems, onKindled };
}

// --- The pad's cursor ---------------------------------------------------------------

/**
 * Where the pad's tile cursor starts, and a ghost picked from the list with the pointer on the list or with Enter:
 * the plot's top-left tile (the ghost is centred on the cursor, so a 1 × 4 starts a row in). The cursor aims only a
 * ghost: with none up it is not drawn and selects nothing (GAME DESIGN, Controls, ruled 2026-12-27, #568).
 */
export function cursorStart(plot: LayoutPlot): TilePoint {
  return { col: plot.rect.col + 1, row: plot.rect.row + 1 };
}

/**
 * The tile the ghost stands on this frame (#538; ART, readability.md §3 "Build mode's ghost under the HUD", #536).
 * The pad's ghost is on the pad's `cursor`. A ghost stepped by a key stands on its `keyTile` wherever the pointer
 * rests, until the mouse moves or a button is pressed (the scene then clears it; GAME DESIGN, Controls, "Aiming the
 * ghost with keys", #565, #566). A tapped one is on its `tapTile`, as before. Otherwise it follows the
 * pointer (the mouse, or a finger before its first tap on the ground) over the world: `pointerTile` is the tile
 * under it. While the pointer is `onHud` (inside a drawn HUD element, the side list or TURN) the ghost does not
 * follow it there: it stays on `last`, the last tile the pointer or a key gave this ghost on the world, so a confirm
 * from a key never builds on ground the player cannot see. A ghost that has had no such tile (`last` null: a row just
 * picked from the list) stands on `start`, the plot's `cursorStart`; MOVE's ghost starts with `last` where the piece
 * stands (`moveGhostStart`). `followed` says the tile came from the pointer on the world: the scene keeps it as the
 * next `last`.
 */
export function ghostFollowTile(c: {
  pad: boolean;
  cursor: TilePoint;
  keyTile?: TilePoint | null;
  tapTile: TilePoint | null;
  pointerTile: TilePoint;
  onHud: boolean;
  last: TilePoint | null;
  start: TilePoint;
}): { tile: TilePoint; followed: boolean } {
  if (c.pad) return { tile: c.cursor, followed: false };
  if (c.keyTile) return { tile: c.keyTile, followed: false };
  if (c.tapTile) return { tile: c.tapTile, followed: false };
  if (c.onHud) return { tile: c.last ?? c.start, followed: false };
  return { tile: c.pointerTile, followed: true };
}

/**
 * The step a key gives the ghost, one tile a press, null for any other key (GAME DESIGN, Controls, "Aiming the ghost
 * with keys", #565): W A S D and the arrows, move's fixed keys (docs/design/controls.md §1: move is not an action
 * and is not rebound), by Phaser's key names. A held key's repeats give nothing (`repeat`: the event's own flag).
 */
export function ghostKeyStep(key: string, repeat = false): { dc: number; dr: number } | null {
  if (repeat) return null;
  switch (key) {
    case 'W':
    case 'UP':
      return { dc: 0, dr: -1 };
    case 'S':
    case 'DOWN':
      return { dc: 0, dr: 1 };
    case 'A':
    case 'LEFT':
      return { dc: -1, dr: 0 };
    case 'D':
    case 'RIGHT':
      return { dc: 1, dr: 0 };
    default:
      return null;
  }
}

/**
 * Whether the tile a key step gave the ghost still holds over the pointer (`ghostFollowTile`'s `keyTile`; "the last
 * one used aims", #565): until the mouse moves off the place it was at when the key stepped (`at`, `pointer`: canvas
 * px). A pointer that has not moved keeps the key's tile. A mouse button or a finger pressed ends the hold too, but
 * that is not asked here: the scene drops the hold in its first `pointerdown` handler, before the click is handled,
 * so a click never builds away from the pointer (#566, #569).
 */
export function ghostKeyHolds(c: { at: { x: number; y: number }; pointer: { x: number; y: number } }): boolean {
  return c.pointer.x === c.at.x && c.pointer.y === c.at.y;
}

/**
 * The hold a ghost started by a key gets (the scene's `keyTile`), null when it was started any other way: a row or
 * MOVE pressed with Enter puts the ghost on `tile` (a new piece: the plot's `cursorStart`; MOVE: the piece's own
 * tile, `moveGhostStart`) and keeps it there, wherever the pointer rests or if it has never moved, until the mouse
 * moves off `pointer` (canvas px, where it is now; `ghostKeyHolds`) or a button is pressed. The pointer of a player
 * on keys is nowhere in particular (GAME DESIGN, Controls, "A piece picked with Enter starts inside the plot", ruled
 * 2026-12-27, #568; built in #571). A pick by the pad, a click or a tap gets none and starts as before.
 */
export function ghostKeyStart(
  byKey: boolean,
  tile: TilePoint,
  pointer: { x: number; y: number },
): { tile: TilePoint; at: { x: number; y: number } } | null {
  return byKey ? { tile, at: { x: pointer.x, y: pointer.y } } : null;
}

/**
 * What the pad does in build mode this frame, its own buttons like a menu on every preset (GAME DESIGN 2026-10-19).
 * `turn` is R1 (1) or L1 (-1), `dx` and `dy` the D-pad's or the stick's edge, `confirm` Cross.
 * - R1 and L1 turn the ghost and take the frame (with no ghost the scene's turn does nothing).
 * - With a ghost up the D-pad steps the cursor a tile (`stepCursor`), else Cross confirms the ghost where it stands.
 * - With no ghost up (GAME DESIGN, Controls, "Cross in build mode with no ghost up presses what has the focus", ruled
 *   2026-12-27, #568; built in #571): Up and Down move the list's focus, Cross presses what has the focus (the
 *   focused row, MOVE or TAKE DOWN) and nothing else, Left and Right do nothing. The cursor is not drawn then, so it
 *   neither moves nor selects the piece it stands on; a standing piece is selected by its row.
 */
export type BuildPadDoes =
  | { do: 'turn'; step: 1 | -1 }
  | { do: 'step'; dc: number; dr: number }
  | { do: 'confirm' }
  | { do: 'focus'; delta: number }
  | { do: 'press' }
  | { do: 'nothing' };

export function buildPadDoes(c: { ghost: boolean; turn: 1 | -1 | 0; dx: number; dy: number; confirm: boolean }): BuildPadDoes {
  if (c.turn !== 0) return { do: 'turn', step: c.turn };
  if (c.ghost) {
    if (c.dx !== 0 || c.dy !== 0) return { do: 'step', dc: c.dx, dr: c.dy };
    return c.confirm ? { do: 'confirm' } : { do: 'nothing' };
  }
  if (c.dy !== 0) return { do: 'focus', delta: c.dy };
  return c.confirm ? { do: 'press' } : { do: 'nothing' };
}

/**
 * The tile MOVE's ghost starts on: the one its footprint is centred on where the piece stands, so `ghostAt` puts the
 * ghost exactly on the piece (the inverse of `ghostAt`; #566: the piece's top-left tile started a 1 x 4 one tile off
 * and a 3 x 3 one up and one left). A piece this build does not know starts on its own tile.
 */
export function moveGhostStart(standing: Pick<Ghost, 'pieceId' | 'col' | 'row' | 'rotation'>): TilePoint {
  const rect = ghostRect(standing);
  if (!rect) return { col: standing.col, row: standing.row };
  return { col: rect.col + Math.floor((rect.cols - 1) / 2), row: rect.row + Math.floor((rect.rows - 1) / 2) };
}

/**
 * Whether the pointer counts as on the HUD for the ghost (`ghostFollowTile`'s `onHud`; #538). `inside`: it is inside
 * a drawn HUD element, the side list or TURN this frame, or outside the world view, in the margin a larger window
 * leaves (`holdingPressOnHud` with its `view`; ART, readability.md §3, #554). A pointer whose last press went down
 * on the HUD (`downOnHud`, told by rectangle when it landed) also stays on the HUD though the element has since left
 * it (the chip after a stop): a finger until its next touch (a lifted finger points at nothing, and a touch on the
 * ground gives the ghost its tapped tile anyway), the mouse until it moves (`moved`: off the place it pressed).
 */
export function ghostPointerOnHud(c: { inside: boolean; wasTouch: boolean; downOnHud: boolean; moved: boolean }): boolean {
  return c.inside || (c.downOnHud && (c.wasTouch || !c.moved));
}

/**
 * Whether a press on one of the controls that stay pressable in build mode (a list row, MOVE, TAKE DOWN, TURN, the
 * activity chip, the pack button) is that control's (GAME DESIGN, Controls, "In build mode a right click is cancel
 * wherever it lands", 2026-12-25, #549; built in #554). In build mode the right button is never a control's: the
 * scene cancels once for it, wherever it landed, and nothing is picked, moved, taken down, stopped or opened.
 * Outside build mode nothing changes: a control takes any button, as before.
 */
export function buildZoneTakes(c: { build: boolean; right: boolean }): boolean {
  return !(c.build && c.right);
}

/** What a press on the ground does in build mode (`buildPressDoes`). */
export type BuildPress =
  | 'nothing'
  /** Touch, a new tile: the ghost goes there and the footer says "Tap again to build". */
  | 'place-say'
  /** Touch, a new tile, with a request still out: the ghost goes there and nothing is said. */
  | 'place'
  /** The ghost is confirmed where the press is (the scene's confirm sends it, or drops it while a request is out). */
  | 'confirm'
  /** No ghost, a standing piece under the press: it is selected. */
  | 'select';

/**
 * What a left click or a tap in build mode does on nothing with a zone of its own (the scene's `buildPointer`; the
 * right button never comes here, `holdingPointerDown`). `onHud`: the press went down inside a drawn HUD element, the
 * side list, TURN or the margin round the world view (`holdingPressOnHud`): not the ground's, so the ghost, an
 * earlier first tap, the footer's line and the selection stay (#537, #554). With a ghost up, the mouse confirms it;
 * a tap puts it on the tapped tile, and confirms only as the second tap on that tile (`sameTile`). The first tap
 * says "Tap again to build", unless a request is still out (`busy`): the line would invite a tap that is dropped,
 * and the footer is the request's (GAME DESIGN, #557). With no ghost, a standing piece under the press is selected.
 */
export function buildPressDoes(c: { onHud: boolean; ghost: boolean; touch: boolean; sameTile: boolean; busy: boolean; standing: boolean }): BuildPress {
  if (c.onHud) return 'nothing';
  if (!c.ghost) return c.standing ? 'select' : 'nothing';
  if (c.touch && !c.sameTile) return c.busy ? 'place' : 'place-say';
  return 'confirm';
}

/**
 * The side list's footer row (the scene's and the server's one line under the rows): empty, the waiting line while
 * a request is out past its wait, or a line said at `at` (a refusal, or "Tap again to build") with the inventory's
 * blink-and-hold timing. Never two at once.
 */
export type BuildFooter = { kind: 'none' } | { kind: 'waiting' } | { kind: 'line'; line: string; at: number };

export const NO_FOOTER: BuildFooter = { kind: 'none' };

/** The waiting line comes (`on`: it takes the row from a line) or goes (a line said since stays: it took the row). */
export function footerWaiting(f: BuildFooter, on: boolean): BuildFooter {
  if (on) return f.kind === 'waiting' ? f : { kind: 'waiting' };
  return f.kind === 'waiting' ? NO_FOOTER : f;
}

/** A line said at `now` (the scene's clock, ms): it takes the row, from the waiting line too. */
export function footerSays(line: string, now: number): BuildFooter {
  return { kind: 'line', line, at: now };
}

/**
 * The footer without `line`, if that is the line it holds: the scene's own "Tap again to build" goes in the frame
 * the second tap sends the build (it must not outlive the send and invite a third tap, #557). Any other line, a
 * refusal's, stays, and so does the waiting line.
 */
export function footerDrops(f: BuildFooter, line: string): BuildFooter {
  return f.kind === 'line' && f.line === line ? NO_FOOTER : f;
}

/** The footer at `now`: a line that has lived `lifeMs` is gone, and its row with it. */
export function footerAt(f: BuildFooter, now: number, lifeMs: number): BuildFooter {
  return f.kind === 'line' && now - f.at >= lifeMs ? NO_FOOTER : f;
}

/**
 * Whether a finger still rests on the row it went down on (the screen drops it in the frame this turns false, and
 * its card with it; `buildCardRow`, #555): it is still down, the row is still there (`zone`: its rectangle as laid
 * out, UI px; null once the list has no such row) and the finger is inside it, the right and bottom edges outside.
 */
export function buildFingerRests(c: { down: boolean; at: { x: number; y: number }; zone: { x: number; y: number; w: number; h: number } | null }): boolean {
  const z = c.zone;
  return c.down && z !== null && c.at.x >= z.x && c.at.x < z.x + z.w && c.at.y >= z.y && c.at.y < z.y + z.h;
}

/** TURN's room (UI px): beside the footprint, and clear of the side list's left edge and of the gear (ART, readability.md §3, #556, #560). */
export const TURN_GAP = 3;
export const TURN_LIST_GAP = 4;

/** A rectangle on the UI grid (UI px). */
interface UiBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * The gear's drawn rectangle where it meets TURN's row, null where it does not (or there is no gear): TURN's row is
 * `top` to `top + turnH` (its drop shadow's row included), and rows that only touch do not meet. Only then does the
 * gear take part in TURN's place (`turnSide`, `turnX`; ART, readability.md §3 "TURN never stands on the gear either",
 * #560).
 */
export function gearInTurnRow(gear: UiBox | null, top: number, turnH: number): UiBox | null {
  return gear !== null && gear.w > 0 && gear.h > 0 && top < gear.y + gear.h && gear.y < top + turnH ? gear : null;
}

/** What TURN's place is worked out from (UI px): the anchored footprint's edges, the button's width, the list's left edge and the gear in TURN's row (`gearInTurnRow`; absent or null: none). */
export interface TurnRoom {
  left: number;
  right: number;
  turnW: number;
  listX: number;
  gear?: UiBox | null;
}

/** Whether TURN with its left edge at `x` would meet the gear: on it, or within `TURN_LIST_GAP` of either side of it (the gear is avoided as the list is). */
function turnMeetsGear(x: number, c: Pick<TurnRoom, 'turnW' | 'gear'>): boolean {
  const g = c.gear;
  return g !== null && g !== undefined && x < g.x + g.w + TURN_LIST_GAP && x + c.turnW > g.x - TURN_LIST_GAP;
}

/**
 * Which side of the ghost TURN stands on (ART, readability.md §3 "TURN and the side list", #556, and "TURN never
 * stands on the gear either", #560; touch): right of the footprint, unless its right edge would then come within
 * `TURN_LIST_GAP` of the list's left edge or past it, or it would meet the gear in its row; then left. `right` is
 * the footprint's right edge, `turnW` the button's width, `listX` the list's left edge (UI px). The list's left edge
 * decides whatever its height. The screen asks only when the ghost goes to a tile (or the gear moves) and holds the
 * answer through a turn.
 */
export function turnSide(c: Pick<TurnRoom, 'right' | 'turnW' | 'listX' | 'gear'>): 'right' | 'left' {
  const x = c.right + TURN_GAP;
  return x + c.turnW > c.listX - TURN_LIST_GAP || turnMeetsGear(x, c) ? 'left' : 'right';
}

/**
 * TURN's left edge (UI px) on its side: `TURN_GAP` right of the footprint; or its right edge `TURN_GAP` left of the
 * footprint, or `TURN_LIST_GAP` left of the list where that is farther left (a ghost partly under the list). Where
 * the place left of the ghost still meets the gear, its right edge goes `TURN_LIST_GAP` left of the gear.
 */
export function turnX(side: 'right' | 'left', c: TurnRoom): number {
  if (side === 'right') return c.right + TURN_GAP;
  const x = Math.min(c.left - TURN_GAP, c.listX - TURN_LIST_GAP) - c.turnW;
  return c.gear && turnMeetsGear(x, c) ? c.gear.x - TURN_LIST_GAP - c.turnW : x;
}

/**
 * What the turn hint on the side list's count row is made of (ART, readability.md §3 "The turn hint", #556): none
 * without a ghost or on touch (TURN is touch's); the R key for keys and mouse; L1 then R1 (back, then clockwise, as
 * the buttons sit) for the pad. The screen adds the word and draws the glyphs in the pad's family.
 */
export function turnHintGlyphs(c: { ghost: boolean; device: 'keyboard' | 'gamepad' | 'touch' }): { labels: string[]; pad: boolean } | null {
  if (!c.ghost || c.device === 'touch') return null;
  return c.device === 'gamepad' ? { labels: ['L1', 'R1'], pad: true } : { labels: ['R'], pad: false };
}

/** How long a finger rests on a row before its card shows, ms (controls.json `ui.cardHoldMs`; a client number). */
export const CARD_HOLD_MS: number = controlsData.ui.cardHoldMs;

/**
 * The row whose card (LORE's text, beside the side list) shows this frame, null for none (ART, readability.md §3
 * "A row's card in build mode", #555). The card is for reading on the list, never while the player aims.
 * - A finger: only the row it went down on, once it has rested there `holdMs` (`fingerRow`, `fingerMs`; the screen
 *   drops the finger in the frame it lifts or leaves the row). A shorter tap shows nothing.
 * - The mouse: the row it is on (`hoverRow`), ghost or not.
 * - Keys and pad: the focused row (`focusRow`, null while the focus ring is not shown or is on a button), only with
 *   no ghost up, and not from a ghost being placed or dropped until the focus moves (`focusAway`).
 * - While the device is touch, a finger's is the only card: no focused row's, even if the keys were used earlier,
 *   and none from a mouse left parked on a row.
 */
export function buildCardRow(c: {
  touch: boolean;
  fingerRow: number | null;
  fingerMs: number;
  hoverRow: number | null;
  focusRow: number | null;
  ghost: boolean;
  focusAway: boolean;
  holdMs?: number;
}): number | null {
  if (c.fingerRow !== null && c.fingerMs >= (c.holdMs ?? CARD_HOLD_MS)) return c.fingerRow;
  if (c.touch) return null;
  if (c.hoverRow !== null) return c.hoverRow;
  if (c.ghost || c.focusAway) return null;
  return c.focusRow;
}

/**
 * Whether the focused row's card is away until the focus moves (`buildCardRow`'s `focusAway`), after this frame: it
 * goes away in the frame a ghost that was up is gone (placed or dropped), so the card does not land on the piece as
 * it rises, and comes back when the focus moves (`moved`: this call is the move, which comes after any ghost's end
 * it finds).
 */
export function buildFocusAway(c: { away: boolean; hadGhost: boolean; ghost: boolean; moved: boolean }): boolean {
  if (c.moved) return false;
  return (c.hadGhost && !c.ghost) || c.away;
}

/** The cursor stepped by the D-pad, the stick or a key (`ghostKeyStep`), kept inside the plot's square: a tile outside it comes in. */
export function stepCursor(cursor: TilePoint, dc: number, dr: number, plot: LayoutPlot): TilePoint {
  const { rect } = plot;
  return {
    col: Math.max(rect.col, Math.min(rect.col + rect.cols - 1, cursor.col + dc)),
    row: Math.max(rect.row, Math.min(rect.row + rect.rows - 1, cursor.row + dr)),
  };
}

/**
 * The standing piece under a tile, if any: a click or a tap on it selects it. The pad's cursor never does (#568,
 * #571): on the pad a standing piece is selected by its row.
 */
export function pieceAt(
  pieces: readonly StandingPiece[],
  tile: TilePoint,
): StandingPiece | undefined {
  return pieces.find((p) => {
    const r = standingRect(p);
    return (
      r !== null &&
      tile.col >= r.col &&
      tile.col < r.col + r.cols &&
      tile.row >= r.row &&
      tile.row < r.row + r.rows
    );
  });
}

// --- The world --------------------------------------------------------------------------

/** A tile rectangle in world px. */
export function tileRectWorld(rect: TileRect): WorldRect {
  return {
    x: rect.col * TILE_WORLD_PX,
    y: rect.row * TILE_WORLD_PX,
    w: rect.cols * TILE_WORLD_PX,
    h: rect.rows * TILE_WORLD_PX,
  };
}

/** A standing piece's box in world px, or null for a piece this build doesn't know. */
export function pieceWorldRect(piece: StandingPiece): WorldRect | null {
  const rect = standingRect(piece);
  return rect ? tileRectWorld(rect) : null;
}

/** The tiles every named plot's pieces cover: pillars for the roam beside the signposts. */
export function plotPieceTiles(plots: readonly Pick<PlotView, 'ground' | 'pieces'>[]): TilePoint[] {
  return plots.filter((p) => p.ground !== null).flatMap((p) => standingTiles(p.pieces));
}

/** What floats over the signpost after a take-down: one float per item with its count and plural, "+300 twisted logs" then "+150 black stone" (LORE §16.8); none for an unknown piece. */
export function refundFloats(pieceId: string): string[] {
  const def = pieceDef(pieceId);
  if (!def?.cost) return [];
  return def.cost.map((c) => displayable(BUILD_TEXT.REFUND(c.itemId, c.quantity)));
}

// --- The building moment -----------------------------------------------------------------

/** The dust's share of the building moment: the first quarter, then the piece rises row by row over the rest. */
export const BUILD_DUST_SHARE = 0.25;

/** How far the building moment has come at `elapsedMs`: dust first, then the rows of the piece's box risen from its base. */
export interface BuildPhase {
  dust: boolean;
  /** Rows of the box drawn, from the base: 0..rows. */
  risen: number;
  done: boolean;
}

export function buildPhase(
  t: Pick<PlotsTuning, 'buildMs'>,
  elapsedMs: number,
  rows: number,
): BuildPhase {
  const total = Math.max(1, t.buildMs);
  const e = Math.max(0, elapsedMs);
  if (e >= t.buildMs) return { dust: false, risen: rows, done: true };
  const dustMs = total * BUILD_DUST_SHARE;
  if (e < dustMs) return { dust: true, risen: 0, done: false };
  const share = (e - dustMs) / Math.max(1, total - dustMs);
  return { dust: false, risen: Math.min(rows, Math.floor(share * rows) + 1), done: false };
}
