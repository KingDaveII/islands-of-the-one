import {
  BUILD_TEXT,
  cycleLengthMs,
  holdingLayout,
  isShoreGround,
  itemCount,
  measureText,
  PACK_SLOTS,
  PLOT_TEXT,
  plotKindDef,
  plotLabel,
  plotLevel,
  SKILL_NAMES,
  SKILLS,
  skillProgress,
  stationDef,
  stationIconsSheet,
  sheetCellNamed,
  TILE_SIZE_PX,
  tiny5Font,
  TOAST_GLYPH_PX,
  TOAST_MAX,
  TOAST_TEXT,
  type CellSheet,
  type HoldingActivity,
  type HoldingLayout,
  type HoldingResponse,
  type HoldingTake,
  type InventoryResponse,
  type LayoutPlot,
  type LayoutStation,
  type Skill,
  type SkillView,
  type SpriteSheet,
  type StationAction,
  type StationCycle,
  type StationPart,
  type TileRect,
  type TileTemplate,
} from '@iot/shared';
import { displayable } from './drawable.js';
import { packUsed } from './inventoryView.js';
import { bonusLine, cycleRateLine, nextInLine, plotOf, sentenceLetters } from './plotView.js';
import type { Device } from './activeDevice.js';
import type { TouchControlId } from './touchLayout.js';

/**
 * The holding scene's logic (docs/design/holding.md), pure so it is tested
 * in node: the server clock offset and the cycle ring drawn from it, the
 * cycles the client predicts for the "+1" floaters, the active-action chip's
 * state, the XP bar, the station panel's lines, the take-all float and its
 * one panel line, the nearest station part to prompt for and the pack
 * button's fill. The scene (scenes/HoldingScene.ts) draws these and sends
 * the requests; the counts only ever come from the server.
 */

/** The server's clock against the client's: `serverNow − clientNow` at the moment the answer arrived. */
export function clockOffset(serverNowIso: string, clientNowMs: number): number {
  const t = Date.parse(serverNowIso);
  return Number.isNaN(t) ? 0 : t - clientNowMs;
}

/** The server's time now, from the client clock and the offset. */
export function serverTime(offsetMs: number, clientNowMs: number): number {
  return clientNowMs + offsetMs;
}

/** Whole cycles the activity has completed by the server time `serverMs` (never negative). */
export function cyclesDone(activity: HoldingActivity, serverMs: number): number {
  const started = Date.parse(activity.startedAt);
  if (Number.isNaN(started) || activity.cycleMs <= 0) return 0;
  return Math.max(0, Math.floor((serverMs - started) / activity.cycleMs));
}

/** How far the current cycle has run at the server time, 0 (just started) to under 1 (about to complete). */
export function cycleProgress(activity: HoldingActivity, serverMs: number): number {
  const started = Date.parse(activity.startedAt);
  if (Number.isNaN(started) || activity.cycleMs <= 0) return 0;
  const into = (((serverMs - started) % activity.cycleMs) + activity.cycleMs) % activity.cycleMs;
  return into / activity.cycleMs;
}

/**
 * A skill as it stands at the server time `serverMs`: the answer's view plus
 * the XP of the active action's cycles completed since the answer (`r.now`),
 * when the action trains that skill. Predicted from the clock, render only,
 * like the "+1" floats; the next answer brings the settled numbers. Without
 * it the chip's bar and the panel's "XP to next" stood still between
 * heartbeats.
 */
export function liveSkill(r: HoldingResponse, skill: Skill, serverMs: number): SkillView {
  const view = r.skills[skill];
  const activity = r.activity;
  if (!activity) return view;
  const action = workplaceDef(activity.stationId, r)?.action;
  if (!action || action.skill !== skill) return view;
  const answeredAt = Date.parse(r.now);
  if (Number.isNaN(answeredAt)) return view;
  const extra = cyclesDone(activity, serverMs) - cyclesDone(activity, answeredAt);
  if (extra <= 0) return view;
  const p = skillProgress(view.xp + extra * action.xp);
  return { xp: p.xp, level: p.level, into: p.into, toNext: p.toNext };
}

/** The share of the level done: XP into it over the level's whole span. */
export function xpFraction(view: SkillView): number {
  const span = view.into + view.toNext;
  return span > 0 ? view.into / span : 0;
}

/** A station's initials ("Twisted trees" → "TT"; a field "F"): the chip's icon for a kind ART has drawn no icon for. */
export function stationInitials(
  stationId: string,
  r: Pick<HoldingResponse, 'plots'> | null = null,
): string {
  const name = workplaceDef(stationId, r)?.name ?? stationId.replaceAll('-', ' ');
  return displayable(
    name
      .split(/[\s-]+/)
      .filter((w) => w !== '')
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('')
      .slice(0, 2),
  );
}

/** What the active-action chip shows: nothing while idle. */
export interface ChipState {
  stationId: string;
  /** ART's station icon (#243): the cell of the station icons sheet named by the station's kind, or null for a kind without one. */
  icon: string | null;
  /** The station's initials, drawn in place of the icon when `icon` is null. */
  initials: string;
  /** "WOODCUTTING 2". */
  skill: string;
  /** The cycle ring, 0..1. */
  ring: number;
  /** The thin XP bar to the next level, 0..1. */
  xp: number;
}

/** What a station id names in an answer: a station's definition, or a named plot's kind (null for an unnamed plot or an unknown id). */
export function workplaceDef(
  stationId: string,
  r: Pick<HoldingResponse, 'plots'> | null,
): {
  name: string;
  /** The station's kind, or the plot's kind for a named plot (the station icons' cell names). */
  kind: string;
  action: StationAction | null;
  cycle: StationCycle | null;
  plot: ReturnType<typeof plotOf>;
} | null {
  const station = stationDef(stationId);
  if (station)
    return { name: station.name, kind: station.kind, action: station.action, cycle: station.cycle, plot: undefined };
  const plot = plotOf(r, stationId);
  const kind = plot?.kind === null || plot?.kind === undefined ? undefined : plotKindDef(plot.kind);
  if (!plot || !kind) return null;
  return { name: kind.name, kind: kind.id, action: kind.action, cycle: kind.cycle, plot };
}

/**
 * The chip's icon (#280): the station icons sheet's cell named by the
 * station's kind (a named plot's kind, else the station's), or null for an
 * unknown id or a kind the sheet has no cell for (the chip draws the initials).
 */
export function stationIconCell(
  stationId: string,
  r: Pick<HoldingResponse, 'plots'> | null = null,
  sheet: CellSheet = stationIconsSheet,
): string | null {
  const kind = workplaceDef(stationId, r)?.kind;
  return kind !== undefined && sheetCellNamed(sheet, kind) ? kind : null;
}

export function chipState(r: HoldingResponse | null, serverMs: number): ChipState | null {
  const activity = r?.activity;
  if (!r || !activity) return null;
  const action = workplaceDef(activity.stationId, r)?.action;
  if (!action) return null;
  const view = liveSkill(r, action.skill, serverMs);
  return {
    stationId: activity.stationId,
    icon: stationIconCell(activity.stationId, r),
    initials: stationInitials(activity.stationId, r),
    skill: `${SKILL_NAMES[action.skill].toUpperCase()} ${view.level}`,
    ring: cycleProgress(activity, serverMs),
    xp: xpFraction(view),
  };
}

/** An item's name in a count, from items.json's `plural` (shared `itemCount`): "1 twisted log", "3 twisted logs", "12 black stone". */
export function countOf(itemId: string, quantity: number): string {
  return displayable(itemCount(itemId, quantity));
}

/** The station panel's buttons, in order. */
export type StationButton = 'work' | 'take' | 'rename' | 'sow' | 'build';

/**
 * The lines of the station panel (GAME DESIGN's screen, M2 Task 5 for the
 * plots). The post has none: Use opens the inventory with the store. A field
 * not sown yet shows only "Not sown yet." and SOW (and, under the note, where
 * its seeds are while Kesh still holds them, #545); a faded plot its faded
 * line and no buttons.
 */
export interface StationLines {
  title: string;
  /** A plot's sentence under its title (the letter sheet draws it), else null. */
  letters: string | null;
  /** "Level 2" for a plot (1 plus its pieces, M2 Task 6), else null. */
  level: string | null;
  /**
   * "By hand: 1 twisted log every 4 s", what working it gives (the pieces never speed the hands); null while working
   * here (the line becomes `you`, so there are never three rate lines) and while a field isn't sown (GAME DESIGN
   * 2026-10-18).
   */
  rate: string | null;
  /**
   * "By itself: 1 twisted log every 20 min", the basket cycle at its real length (a plot's pieces speed it, M2 Task 6:
   * "By itself: 1 pale grain every 12 min"); null for a station without one (the outcrop) or not sown.
   */
  cycle: string | null;
  /** ישן's "+3% for keeping its name" under the cycle's rate, or null. */
  bonus: string | null;
  /** "Basket: 3 twisted logs", or "Basket: empty"; null while a field isn't sown. */
  basket: string | null;
  /** "Next in 12 min", or "Resting while your Writ is dark."; null without a cycle, faded or not sown. */
  next: string | null;
  /** "You: 1 twisted log every 4 s" while working here, in place of the By hand line, highlighted (the item's full name, GAME DESIGN 2026-10-18), else null. */
  you: string | null;
  /** "Woodcutting 2 · 1099 XP to next"; null while a field isn't sown. */
  skill: string | null;
  /** "Not sown yet.", or the faded line; null otherwise. */
  note: string | null;
  /**
   * "Kesh has seeds for you." under the note of a field not sown (#545; GAME DESIGN 2026-12-24, LORE §14.3): while his
   * seeds are due (`kesh.seedsDue`) and neither the pack nor the store holds the field's seed. Null otherwise, and
   * while the inventory isn't known yet: the panel never says so on a guess.
   */
  seeds: string | null;
  /** The first button: WORK HERE, or STOP WORKING while working here. */
  work: 'WORK HERE' | 'STOP WORKING';
  take: 'TAKE ALL';
  /** Whether the Kindled works here now. */
  working: boolean;
  /** The buttons shown, in order: work, take (and build, rename for a plot); sow alone for a field not sown; none when faded. */
  buttons: StationButton[];
}

/** The station panel's two rate labels (GAME DESIGN 2026-10-18): the cycle, and what working it gives (the lines live in BUILD_TEXT). */
export const BY_ITSELF: string = BUILD_TEXT.BY_ITSELF;
export const BY_HAND: string = BUILD_TEXT.BY_HAND;

/**
 * Whether the pack or the store holds any of an item, from the inventory's answer; null while it isn't known. The
 * baskets don't count: a seed is sown from the store or the pack (§11).
 */
export function holdsItem(inventory: InventoryResponse | null, itemId: string): boolean | null {
  if (!inventory) return null;
  return [...inventory.pack, ...inventory.store].some((e) => e.itemId === itemId && e.quantity > 0);
}

export function stationLines(
  stationId: string,
  r: HoldingResponse | null,
  serverMs: number = r ? Date.parse(r.now) : 0,
  inventory: InventoryResponse | null = null,
): StationLines | null {
  const place = workplaceDef(stationId, r);
  const action = place?.action;
  if (!place || !action) return null;
  const plot = place.plot;
  const basket = r?.baskets[stationId] ?? [];
  const working = r?.activity?.stationId === stationId;
  const view = r ? liveSkill(r, action.skill, serverMs) : undefined;
  const rate = `${countOf(action.itemId, action.quantity)} every ${action.cycleMs / 1000} s`;
  // A plot is called by its label (LORE: the Virtue's epithet and the kind, "Old field"; M2 Task 7), a station by its name.
  const title = displayable((plot ? plotLabel(plot, r?.plots ?? []) : place.name).toUpperCase());
  const letters = plot ? sentenceLetters(plot.ground, plot.virtue) : null;
  const level = plot ? `${PLOT_TEXT.LEVEL}${plotLevel(plot.pieces)}` : null;
  const basketLine = basket.length
    ? `Basket: ${basket.map((e) => countOf(e.itemId, e.quantity)).join(', ')}`
    : 'Basket: empty';
  const skill = view
    ? `${SKILL_NAMES[action.skill]} ${view.level} · ${view.toNext} XP to next`
    : SKILL_NAMES[action.skill];
  const base = {
    title,
    letters,
    level,
    work: working ? 'STOP WORKING' : 'WORK HERE',
    take: 'TAKE ALL',
    working,
  } as const;
  const empty = {
    rate: null,
    cycle: null,
    bonus: null,
    basket: null,
    next: null,
    you: null,
    skill: null,
    seeds: null,
  };
  // A faded plot: frozen with its basket, the one line, no buttons.
  if (plot?.state === 'faded')
    return { ...base, ...empty, basket: basketLine, note: PLOT_TEXT.FADED_PANEL, buttons: [] };
  // A field not sown yet: only the note and SOW (GAME DESIGN).
  const kind = plot?.kind === null || plot?.kind === undefined ? undefined : plotKindDef(plot.kind);
  if (plot && kind?.sow && plot.sownAt === null) {
    // Kesh still holds its seeds and the Kindled has none: the panel says where they are, without a press (#545).
    const seeds =
      r?.kesh.seedsDue === true && holdsItem(inventory, kind.sow.itemId) === false
        ? PLOT_TEXT.SEEDS_WAITING
        : null;
    return { ...base, ...empty, note: PLOT_TEXT.NOT_SOWN, seeds, buttons: ['sow'] };
  }
  const clock = r?.cycles[stationId];
  const dark = r !== null && r.writ.chargeMs === 0;
  const next =
    place.cycle && clock ? (dark ? PLOT_TEXT.RESTING : nextInLine(clock, serverMs)) : null;
  // A plot's cycle runs at the speed its pieces give (M2 Task 6): the real length, from the clock when it is known.
  const realCycle = place.cycle
    ? { ...place.cycle, cycleMs: clock?.cycleMs ?? cycleLengthMs(place.cycle, plot?.pieces ?? []) }
    : null;
  const cycleLine = realCycle ? cycleRateLine(realCycle) : null;
  return {
    ...base,
    rate: working ? null : `${BY_HAND}${rate}`,
    cycle: cycleLine === null ? null : `${BY_ITSELF}${cycleLine}`,
    bonus: plot && clock ? bonusLine(clock.bonusPermille) : null,
    basket: basketLine,
    next,
    you: working ? `You: ${rate}` : null,
    skill,
    note: null,
    seeds: null,
    buttons: plot ? ['work', 'take', 'build', 'rename'] : ['work', 'take'],
  };
}

/**
 * Buttons laid left to right in rows no wider than `maxW` (a station panel's
 * inner width): a button that would cross the edge starts the next row, so
 * four buttons on a named plot never spill out of the panel (David's phone
 * playtest, 2026-10-21). Returns each button's offset from the first's top
 * left and the number of rows; a button wider than `maxW` sits alone on its row.
 */
export function flowButtons(
  widths: readonly number[],
  maxW: number,
  gapX: number,
  rowH: number,
): { at: { x: number; y: number }[]; rows: number } {
  const at: { x: number; y: number }[] = [];
  let x = 0;
  let row = 0;
  for (const w of widths) {
    if (x > 0 && x + w > maxW) {
      row++;
      x = 0;
    }
    at.push({ x, y: row * rowH });
    x += w + gapX;
  }
  return { at, rows: widths.length > 0 ? row + 1 : 0 };
}

/**
 * The line after a take-all (GAME DESIGN 2026-10-17, 2026-10-18): "Store:
 * twisted logs full." when something stayed because the store's stack is
 * full, a toast since Task 7 (game/toastView.ts `storeFullToast` carries
 * it with its glyph); otherwise none: what was taken floats over the
 * station (`takeFloat`), and an empty basket's panel already reads "Basket:
 * empty".
 */
export function takeResultLine(take: HoldingTake): string | null {
  const stuck = take.left[0];
  return stuck ? displayable(TOAST_TEXT.storeFull(stuck.itemId)) : null;
}

/** What floats over the station after a take-all, the same float the cycles use: "+3" for what moved, null when nothing did. */
export function takeFloat(take: HoldingTake): string | null {
  const moved = take.moved.reduce((s, e) => s + e.quantity, 0);
  return moved > 0 ? `+${moved}` : null;
}

/** A station part's interact point as sim px (the tile's centre). */
export function interactPoint(part: StationPart): { x: number; y: number } {
  return {
    x: (part.interact.col + 0.5) * TILE_SIZE_PX,
    y: (part.interact.row + 0.5) * TILE_SIZE_PX,
  };
}

/**
 * A station and the part of it nearest the Kindled: any part's interact point
 * works the station (the trees); or a plot (M2 Task 5) and its station, once
 * the island has a Name. `id` is what a request names.
 */
export interface NearStation {
  id: string;
  station: LayoutStation | null;
  plot: LayoutPlot | null;
  part: StationPart;
}

/**
 * The station part to prompt for: the one whose interact point is nearest
 * the Kindled (sim px) within `rangePx`, or null. The prompt's existing
 * rules: the nearest in reach, nothing when none is. A reserved spot offers
 * no Use (the weapon rack was one until Task 8); the plots offer theirs only
 * once the island has a Name (`plots`).
 */
export function nearestStationPart(
  x: number,
  y: number,
  rangePx: number,
  layout: HoldingLayout = holdingLayout(),
  plots = false,
): NearStation | null {
  const found: { best: { near: NearStation; d: number } | null } = { best: null };
  const consider = (near: NearStation): void => {
    const p = interactPoint(near.part);
    const d = Math.hypot(p.x - x, p.y - y);
    if (d <= rangePx && (!found.best || d < found.best.d)) found.best = { near, d };
  };
  for (const station of layout.stations) {
    if (station.reserved) continue;
    for (const part of station.parts) consider({ id: station.id, station, plot: null, part });
  }
  if (plots)
    for (const plot of layout.plots)
      consider({ id: plot.id, station: null, plot, part: plot.station });
  return found.best ? found.best.near : null;
}

/** The station to prompt for (`nearestStationPart`'s station), or null (a plot counts as none here). */
export function nearestStation(
  x: number,
  y: number,
  rangePx: number,
  layout: HoldingLayout = holdingLayout(),
): LayoutStation | null {
  return nearestStationPart(x, y, rangePx, layout)?.station ?? null;
}

/** The part of a station whose prop stands nearest a point (sim px): where its floats rise from; the first part when it has one. */
export function nearestPart(station: LayoutStation, x: number, y: number): StationPart | null {
  let best: { part: StationPart; d: number } | null = null;
  for (const part of station.parts) {
    const b = propBase(part);
    const d = Math.hypot(b.x - x, b.y - y);
    if (!best || d < best.d) best = { part, d };
  }
  return best ? best.part : null;
}

/** Where a prop stands: the bottom centre of its tile rectangle, sim px (the sprite's origin, the line under its base). */
export function propBase(part: Pick<StationPart, 'rect'>): { x: number; y: number } {
  return {
    x: (part.rect.col + part.rect.cols / 2) * TILE_SIZE_PX,
    y: (part.rect.row + part.rect.rows) * TILE_SIZE_PX,
  };
}

/**
 * Whether a prop stands on the island: some cell of its bottom row is shore
 * ground. A prop in the void (Kesh's rock) has nothing under it to shade, so
 * it draws no grounding shadow.
 */
export function standsOnGround(template: TileTemplate, rect: TileRect): boolean {
  const row = rect.row + rect.rows - 1;
  for (let c = rect.col; c < rect.col + rect.cols; c++)
    if (isShoreGround(template, c, row)) return true;
  return false;
}

/** Whether a prop's sheet plays its `idle` (more than one frame, like the Writ post's pulse) rather than holding `idle_0`. */
export function propIdlePlays(sheet: Pick<SpriteSheet, 'anims'>): boolean {
  return (sheet.anims.idle?.frames.length ?? 0) > 1;
}

/** The pack button's fill: "12/20". */
export function packFill(inventory: InventoryResponse | null): string {
  return `${inventory ? packUsed(inventory) : 0}/${PACK_SLOTS}`;
}

/** The purse's gin. */
export function purseGin(inventory: InventoryResponse | null): number {
  return inventory?.purse.find((e) => e.itemId === 'sealed-gin')?.quantity ?? 0;
}

/** The word next to the interact glyph over a station. */
export const USE_LABEL = 'USE';

/** The Talk spot's centre (sim px): where Talk across the water stands. */
export function talkSpot(layout: HoldingLayout = holdingLayout()): { x: number; y: number } {
  return {
    x: (layout.kesh.talk.col + 0.5) * TILE_SIZE_PX,
    y: (layout.kesh.talk.row + 0.5) * TILE_SIZE_PX,
  };
}

/**
 * Whether the Kindled (sim px) is within reach of Kesh's Talk spot, the same
 * reach the stations use (M2 Task 4b): the prompt shows TALK and Use opens
 * the talk box. A station part nearer than the spot keeps its prompt.
 */
export function nearKesh(
  x: number,
  y: number,
  rangePx: number,
  layout: HoldingLayout = holdingLayout(),
): boolean {
  const spot = talkSpot(layout);
  const d = Math.hypot(spot.x - x, spot.y - y);
  if (d > rangePx) return false;
  const station = nearestStationPart(x, y, rangePx, layout);
  if (!station) return true;
  const p = interactPoint(station.part);
  return d <= Math.hypot(p.x - x, p.y - y);
}

/** A rectangle in UI px. */
export interface UiRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The holding HUD's spacing (render/holdingHud.ts draws by these): the inset from the view's edge, the panels' padding, the action chip. */
export const HUD_INSET = 8;
export const HUD_PAD = 4;
export const HUD_CHIP_W = 122;
export const HUD_CHIP_H = 26;
/** A toast's glyph box and line (UI px): ART's 12 px glyphs at 1 UI px per px, a line as tall as the glyph (M2 Task 7, #109). */
export const TOAST_GLYPH = TOAST_GLYPH_PX;
export const TOAST_ROW = TOAST_GLYPH_PX;
/** The strip's line pitch (ART, 2026-10-19): 14, a 2 px gap between two lines, the glyph centred on its 12 px line. */
export const TOAST_PITCH = 14;
/** Between a toast's glyph and its text: one HUD gap (ART). The panel's padding is `HUD_PAD` on every side. */
export const TOAST_GAP = HUD_PAD;

/** The strip's height (UI px) for `lines` toasts: the padding, the lines at the pitch, the padding; the last line has no gap after it. */
export function toastStripHeight(lines: number): number {
  return HUD_PAD + Math.max(0, lines - 1) * TOAST_PITCH + (lines > 0 ? TOAST_ROW : 0) + HUD_PAD;
}

/** The widest toast text of M2 (UI px, the body font): what the toast strip's rectangle is sized for. */
export function toastTextWidth(): number {
  const texts = [
    TOAST_TEXT.WRIT_LOW,
    TOAST_TEXT.WRIT_DARK,
    TOAST_TEXT.PACK_FULL,
    ...SKILLS.map((s) => TOAST_TEXT.skillLevel(s, 200)),
    ...['twisted-log', 'black-stone', 'streaked-stone', 'pale-grain', 'grey-seeds'].map((id) =>
      TOAST_TEXT.storeFull(id),
    ),
  ];
  return Math.max(...texts.map((t) => measureText(tiny5Font, t)));
}

/** The measured widths (UI px) of the HUD's texts: the purse's number, the pack's label, the Writ block's Name, letters and chip words, and the widest toast. */
export interface HudWidths {
  gin: number;
  pack: number;
  /** Null before the island is named. */
  name: number | null;
  letters: number;
  chip: number;
  /** The widest toast text (`toastTextWidth`); the strip's rectangle is sized for two lines of it. */
  toast: number;
}

/** The HUD's panels' rectangles for a view frame (UI px): the Writ block, the purse, the action chip, the pack button and the toast strip. Pure. */
export function hudRects(
  frame: UiRect,
  widths: HudWidths,
): { writ: UiRect; purse: UiRect; chip: UiRect; pack: UiRect; toasts: UiRect } {
  const L = frame.x;
  const T = frame.y;
  const R = frame.x + frame.w;
  const B = frame.y + frame.h;
  const purseW = HUD_PAD + 10 + 3 + Math.max(widths.gin, 8) + HUD_PAD;
  const purseH = HUD_PAD + 10 + HUD_PAD;
  const writW = HUD_PAD + Math.max(widths.name ?? 0, widths.letters, widths.chip, 24) + HUD_PAD;
  const writH = HUD_PAD + (widths.name !== null ? 10 + 8 + 3 : 0) + 8 + HUD_PAD;
  const packW = HUD_PAD + widths.pack + HUD_PAD;
  const packH = HUD_PAD + 8 + HUD_PAD;
  const cx = Math.round(L + frame.w / 2);
  // The toast strip (Task 7): bottom left, sized for `toastMax` lines at the widest text; the newest toast at the bottom.
  const toastsW = HUD_PAD + TOAST_GLYPH + TOAST_GAP + widths.toast + HUD_PAD;
  const toastsH = toastStripHeight(TOAST_MAX);
  const toastsBottom = toastStripBottom(frame, toastsW);
  return {
    writ: { x: L + HUD_INSET, y: T + HUD_INSET, w: writW, h: writH },
    purse: { x: R - HUD_INSET - purseW, y: T + HUD_INSET, w: purseW, h: purseH },
    chip: { x: cx - HUD_CHIP_W / 2, y: B - HUD_INSET - HUD_CHIP_H, w: HUD_CHIP_W, h: HUD_CHIP_H },
    pack: { x: R - HUD_INSET - packW, y: B - HUD_INSET - packH, w: packW, h: packH },
    toasts: { x: L + HUD_INSET, y: toastsBottom - toastsH, w: toastsW, h: toastsH },
  };
}

/**
 * Where the toast strip's bottom edge sits (UI px): at the inset from the
 * view's bottom, like the chip, or above the chip's band when the frame is
 * too narrow for the strip beside the chip (a 320 px frame at 1440 × 810),
 * so the two never meet. The strip (ui/toasts.ts) anchors to it.
 */
export function toastStripBottom(frame: UiRect, toastsW: number): number {
  const chipX = Math.round(frame.x + frame.w / 2) - HUD_CHIP_W / 2;
  const bottom = frame.y + frame.h - HUD_INSET;
  return frame.x + HUD_INSET + toastsW > chipX ? bottom - HUD_CHIP_H - 2 : bottom;
}

/** Whether two rectangles overlap (touching edges don't count). */
export function rectsOverlap(a: UiRect, b: UiRect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** The HUD panels by name (`hudRects`'s keys); the toast strip counts like the others (Task 7). */
export type HudPanel = 'writ' | 'purse' | 'chip' | 'pack' | 'toasts';

/**
 * The HUD panels a body is behind (readability.md "The HUD never hides the
 * room", ART on #95): the Kindled's and Kesh's rectangles on the UI grid
 * against the panels drawn last frame. Props alone never count, Kesh's rock
 * included. An empty rectangle (a panel not drawn) never does.
 */
export function panelsBehind(
  rects: Readonly<Record<HudPanel, UiRect>>,
  bodies: readonly UiRect[],
): HudPanel[] {
  return (Object.keys(rects) as HudPanel[]).filter((k) => {
    const r = rects[k];
    return r.w > 0 && r.h > 0 && bodies.some((b) => rectsOverlap(b, r));
  });
}

/** The opaque bounds of one frame of a sheet's pixels (RGBA, row-major), relative to the frame's top left; null when it has none. */
export function opaqueBoundsIn(
  img: { width: number; data: ArrayLike<number> },
  frame: { x: number; y: number; w: number; h: number },
): UiRect | null {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (let y = 0; y < frame.h; y++)
    for (let x = 0; x < frame.w; x++) {
      if ((img.data[((frame.y + y) * img.width + frame.x + x) * 4 + 3] ?? 0) === 0) continue;
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/**
 * The glyph indices of a line's stage directions as a wrapped BitmapText draws
 * them: Phaser numbers drawn glyphs, and a wrap turns a space into a line
 * break that isn't drawn, so every wrap before a character shifts its glyph
 * index down by one. `wrapped` is the text as wrapped (the same length as
 * `text`, `getTextBounds().wrappedText`).
 */
export function directionGlyphs(text: string, wrapped: string): number[] {
  const out: number[] = [];
  let breaks = 0;
  let at = 0;
  const inDirection = new Array<boolean>(text.length).fill(false);
  for (const part of lineParts(text)) {
    if (part.direction) for (let k = at; k < at + part.text.length; k++) inDirection[k] = true;
    at += part.text.length;
  }
  for (let k = 0; k < wrapped.length; k++) {
    if (wrapped[k] === '\n') {
      breaks++;
      continue;
    }
    if (inDirection[k]) out.push(k - breaks);
  }
  return out;
}

/**
 * A talk line's parts (ART on #95): stage directions in brackets, "(flicks the
 * sliver across the water)", drawn muted, and what is said, drawn in the
 * speaker's ink. Brackets stay with their direction.
 */
export function lineParts(text: string): { text: string; direction: boolean }[] {
  const parts: { text: string; direction: boolean }[] = [];
  const re = /\([^()]*\)/g;
  let at = 0;
  for (let m = re.exec(text); m !== null; m = re.exec(text)) {
    if (m.index > at) parts.push({ text: text.slice(at, m.index), direction: false });
    parts.push({ text: m[0], direction: true });
    at = m.index + m[0].length;
  }
  if (at < text.length) parts.push({ text: text.slice(at), direction: false });
  return parts;
}

/** What is over the holding when Use, back or the inventory is pressed (the scene's `modalOpen` parts, one flag each). */
export interface HoldingCover {
  away: boolean;
  /** Sleep's moment at the post: the Kindled sitting or lying down before the cut. */
  sitting: boolean;
  /** A plot's seal scene is playing. */
  sealing: boolean;
  nameScreen: boolean;
  talkBox: boolean;
  writPanel: boolean;
  rackPanel: boolean;
  plotPanel: boolean;
  build: boolean;
  panel: boolean;
}

/** What one Use does on the holding: close the away card, advance the talk box, close the open panel, use what is in reach, or nothing. */
export type HoldingUse = 'away' | 'talk' | 'close-writ' | 'close-rack' | 'close-plot' | 'close-panel' | 'reach' | null;

/**
 * Use on the holding (controls.md §6; #520), whatever sent it: the keyboard's E, touch's USE, the pad's interact. The
 * away card closes; under the sleep's sit or a seal scene Use does nothing (neither offers a prompt, a tap does nothing
 * there, and the pad's Cross is not Use: nothing opens under them); on the Name screen and in build mode nothing; the
 * talk box advances; an open panel closes; with nothing over the holding, the thing in reach is used.
 */
export function holdingUse(c: HoldingCover): HoldingUse {
  if (c.away) return 'away';
  if (c.sitting || c.sealing) return null;
  if (c.nameScreen) return null;
  if (c.talkBox) return 'talk';
  if (c.writPanel) return 'close-writ';
  if (c.rackPanel) return 'close-rack';
  if (c.plotPanel) return 'close-plot';
  if (c.build) return null;
  if (c.panel) return 'close-panel';
  return 'reach';
}

/**
 * What one back press does on the holding: nothing, close the Name screen, the talk box or a panel, build mode's
 * cancel (the ghost or the selection first, then build mode itself; the scene's), or leave for the start screen.
 */
export type HoldingBack = 'close-name' | 'close-talk' | 'close-writ' | 'close-rack' | 'close-plot' | 'build' | 'close-panel' | 'leave' | null;

/**
 * Back on the holding (controls.md §6; GAME DESIGN's ruling, #521, built in #522), whatever sent it: Esc, the pad's
 * Circle or Options, the gear (clicked or tapped), a tap outside a panel, the right mouse button in build mode. Under
 * the sleep's sit or a seal scene it does nothing, whatever else is up: the press is dropped (nothing is kept for
 * after the scene), so the sit always reaches the sleep screen and the seal always plays out. The away card closes
 * on any press by its own path (every handler yields to it), never through back. Else it closes what is open, one
 * thing a press, in the scene's old order; with nothing over the holding it leaves for the start screen.
 */
export function holdingBack(c: HoldingCover): HoldingBack {
  if (c.sitting || c.sealing) return null;
  if (c.away) return null;
  if (c.nameScreen) return 'close-name';
  if (c.talkBox) return 'close-talk';
  if (c.writPanel) return 'close-writ';
  if (c.rackPanel) return 'close-rack';
  if (c.plotPanel) return 'close-plot';
  if (c.build) return 'build';
  if (c.panel) return 'close-panel';
  return 'leave';
}

/**
 * Whether the inventory opens over the holding (#522), whatever asked: its key, the HUD's pack button, the store's
 * Use. Not under the sleep's sit or a seal scene (the same ruling as back: nothing cuts into them, and the press is
 * dropped), nor over the Name screen or the away card, as before; a panel or build mode is closed by opening it.
 */
export function holdingOpensInventory(c: HoldingCover): boolean {
  return !(c.sitting || c.sealing || c.nameScreen || c.away);
}

/**
 * Whether the inventory's binding opens it over the holding (#525): the keyboard's I and the pad's `inventory` button
 * (the Touchpad or Select, button 8, on every preset), one rule for both. Where the inventory opens at all (`holdingOpensInventory`), and
 * not over the Writ panel, the rack panel or the plot sentence panel, where the key has always done nothing (the
 * HUD's pack button closes them and opens it); a station panel or build mode is closed by it.
 */
export function holdingInventoryBinding(c: HoldingCover): boolean {
  return holdingOpensInventory(c) && !(c.writPanel || c.rackPanel || c.plotPanel);
}

/**
 * Whether the HUD's controls act (GAME DESIGN, Holding & village → Sleep, ruled 2026-12-21, #523; built in #525):
 * during the sleep's sit and a seal scene no HUD control of the holding does anything, and the press is dropped, not
 * queued. The activity chip's click or tap, which stops the action everywhere else, is one of them (a stray click
 * during the sit must not stop what the sleep is meant to keep running); the pack button and the gear are the others
 * (`holdingOpensInventory`, `holdingBack`). The HUD still draws as it does (ART, #524: no dim, no tint) and the chip
 * keeps counting; only the hand cursor over its controls goes (`hudHand` in `gearCursor.ts`).
 */
export function holdingHudActs(c: HoldingCover): boolean {
  return !(c.sitting || c.sealing);
}

/** The holding HUD's pressable controls: the menu gear, the pack button, the activity chip. */
export type HudControl = 'gear' | 'pack' | 'chip';

/**
 * Whether a click or tap on the activity chip stops the action: where the HUD acts (`holdingHudActs`), and not under
 * the away card, which closes on that press and lets it do nothing else (holding.md §6; #527: the chip's own zone
 * used to stop the action under the card as well as closing it).
 */
export function holdingChipStops(c: HoldingCover): boolean {
  return holdingHudActs(c) && !c.away;
}

/**
 * Whether a press on one HUD control would act now (#527; GAME DESIGN, Controls, and readability.md §3: the hand
 * cursor shows only where it would). Built from the decisions the presses themselves use, so the cursor and the press
 * cannot drift: the gear is back (`holdingBack`), the pack button the inventory (`holdingOpensInventory`), the chip
 * stop (`holdingChipStops`). So nothing acts under the sit, the seal or the away card; on the Name screen the pack
 * button does not, and the gear (it closes the screen) and the chip (it stops the action) do.
 */
export function holdingHudControlActs(control: HudControl, c: HoldingCover): boolean {
  if (!holdingHudActs(c)) return false;
  if (control === 'gear') return holdingBack(c) !== null;
  if (control === 'pack') return holdingOpensInventory(c);
  return holdingChipStops(c);
}

/**
 * Whether an answer's away card opens now (#525): only with nothing over the holding. The Name screen, the talk box,
 * a panel or build mode keep it for a later answer, as before; so do the sleep's sit and a seal scene, where a
 * heartbeat's answer used to open it (the card stays in every answer until it is dismissed, so after a seal the next
 * answer opens it, and after the sit the next log-in's does). Never a second card over an open one.
 */
export function holdingOpensAway(c: HoldingCover): boolean {
  return !(
    c.away ||
    c.sitting ||
    c.sealing ||
    c.nameScreen ||
    c.talkBox ||
    c.writPanel ||
    c.rackPanel ||
    c.plotPanel ||
    c.build ||
    c.panel
  );
}

/**
 * Whether SLEEP's press starts the sit (#525). Not twice, and not while a feed holds it back
 * (`holdingFeedHoldsSleep`): the feed's answer may open Kesh's `afterFirstFeeding` talk (once per Kindled, told only
 * by that answer), which would otherwise open under the sit and be cut off by the sleep screen. The press is dropped,
 * as the Name screen's SLEEP is while a Name is with the server; once the answer has landed, or the wait for it has
 * run out, SLEEP works again. The other way round cannot happen: SLEEP closes the Writ panel, the only place a feed is
 * sent from.
 */
export function holdingSleeps(c: { sitting: boolean; feeding: boolean }): boolean {
  return !(c.sitting || c.feeding);
}

/**
 * Whether a feed still holds SLEEP back (#528): from the moment it was sent (`sentAt`, the scene's clock; null with
 * no feed out) until its answer, but never longer than `waitMs` (`feedSleepWaitMs` in holding.json). A feed the
 * server never answers (a stalled connection) used to leave SLEEP dead until the scene restarted, and SLEEP is the
 * log-out. The request's own timeout (`requestTimeoutMs` in api.json, #530) answers such a feed in the end and frees
 * FEED with it; it is the longer of the two on purpose (held by a test), so SLEEP comes back first.
 */
export function holdingFeedHoldsSleep(sentAt: number | null, now: number, waitMs: number): boolean {
  return sentAt !== null && now - sentAt < waitMs;
}

/**
 * Whether a feed's answer opens Kesh's `afterFirstFeeding` talk (#528): the first feeding (`fedAt` went from null to
 * set), and not under the sleep's sit. Once the wait has run out SLEEP is taken with the feed still out, so its
 * answer can land during the sit: nothing opens there (holding.md §13), and the talk is not told this visit. It is
 * told only by that answer, so it is then lost for this Kindled (the server keeps no "told" mark).
 */
export function holdingTellsFirstFeeding(c: { fedBefore: string | null; fedAfter: string | null; sitting: boolean }): boolean {
  return c.fedBefore === null && c.fedAfter !== null && !c.sitting;
}

/**
 * Whether a feed is sent (#535). Not while a request is out (`busy`, as for every request), and not while the read
 * after a feed nobody answered is still out (`rereading`): until it lands the panel shows the Writ as it was before
 * that feed, and FEED pressed again would feed a second time if the server applied the first (the routes take no
 * idempotency key). The press is dropped, as it is while the feed itself is out. The read is a request like any
 * other, so it is answered, by its own timeout at the latest, and FEED comes back then whatever it said.
 */
export function holdingFeeds(c: { busy: boolean; rereading: boolean }): boolean {
  return !(c.busy || c.rereading);
}

/**
 * Whether the Writ panel's "can't reach the server" line of a feed nobody answered goes, once the read after it has
 * landed (GAME DESIGN, Holding & village, "A server that does not answer", #534; built in #535): only if that read
 * shows the feed landed, which is the Writ's `emptyAt` later than it was when the feed was sent (every feed moves
 * it later, a dark Writ's too). Beside a fed Writ the line's "Try again" would have the player spend glass twice.
 * Only that feed's line: `line` is the mark of the line the feed showed, `showing` the mark of the latest line of
 * the panel open now (null: no panel, or another opening of it), so a later message is never taken away. A read
 * that shows no change keeps the line; a read nobody answered never gets here.
 */
export function holdingFeedLineGoes(c: { emptyBefore: string | null; emptyAfter: string; line: number | null; showing: number | null }): boolean {
  if (c.emptyBefore === null || c.line === null || c.line !== c.showing) return false;
  return Date.parse(c.emptyAfter) > Date.parse(c.emptyBefore);
}

/**
 * Whether the touch layer takes a press on the holding (#528, the scene's `claim`). `control` is the showing control
 * it landed on, null on none. Never under the away card, which keeps every press. On the gear: where back would do
 * something (`holdingHudControlActs`; the mouse's hand over it follows the same answer). On touch's USE: wherever the
 * HUD acts at all, so not under the sleep's sit or a seal scene, where the press falls through and does nothing
 * (what Use then does is `holdingUse`'s). Off the controls (the stick, a tap): unless the talk box, build mode or the
 * Name screen is up, which keep their own touches.
 */
export function holdingTouchClaims(control: TouchControlId | null, c: HoldingCover): boolean {
  if (c.away) return false;
  if (control === 'gear') return holdingHudControlActs('gear', c);
  if (control !== null) return holdingHudActs(c);
  return !(c.talkBox || c.build || c.nameScreen);
}

/** Whether a point (UI px) is inside any of the rectangles (the right and bottom edges are outside; an empty one holds nothing). */
export function pointInRects(at: { x: number; y: number }, rects: readonly UiRect[]): boolean {
  return rects.some((r) => r.w > 0 && r.h > 0 && at.x >= r.x && at.x < r.x + r.w && at.y >= r.y && at.y < r.y + r.h);
}

/**
 * Whether a click or tap is the HUD's and so never reaches the ground (GAME DESIGN, Controls, "A press on the HUD
 * never reaches the ground", #537; built in #538). `at` is where the press went down (UI px); `hud` every HUD element
 * as drawn when it went down (`WorldTipContext.hud`'s list: the Writ block, the purse, the chip, the pack button, the
 * toast strip, the gear, touch's controls); `build` build mode's side list and, while a ghost is up, its TURN button
 * (empty outside build mode). By rectangle, never by Phaser's over flags: the purse, the toast strip and the list's
 * header and padding have no zone, and a press on them used to go through to the tile under them. An element that is
 * not drawn is not in the lists (or is empty) and covers nothing.
 *
 * `view` is the world view (the rectangle the world is drawn in, UI px): a point outside it is in the margin a larger
 * window leaves, where no ground is drawn, and counts as on the HUD too (GAME DESIGN 2026-12-25, #549; built in
 * #554). The view's right and bottom edges are outside it, as a rectangle's are. Without `view` nothing is margin,
 * and nothing is with an empty one (no width or no height: a canvas with no size yet has no margin to tell from the
 * ground, and every press must not turn into the HUD's; #561). The scene passes the view as drawn, not rounded
 * (`viewInUiExact` in `game/view.ts`): the HUD's `frame` is rounded inwards, and where the view's edge is not on a
 * whole UI px the strip between the two is ground, not margin (#561).
 *
 * What the scene does with the answer: such a press does not walk the Kindled or use a thing, leaves a tap walk
 * under way alone, leaves no tip, and in build mode does not move the ghost, confirm, count toward "Tap again to
 * build" or select a piece; a ghost that follows the pointer does not follow it there. The element's own press (the
 * chip's stop, the pack button, a list row, TURN, the gear) is the element's and is not decided here, and a control
 * drawn in the margin still works; nor is a right click decided here (in build mode it cancels once wherever it
 * lands, `buildZoneTakes`), a key or the pad, the talk box, the away card, a tap outside an open panel (it closes
 * the panel, on the HUD and in the margin too) or a run.
 */
export function holdingPressOnHud(
  at: { x: number; y: number },
  hud: readonly UiRect[],
  build: readonly UiRect[] = [],
  view: Readonly<UiRect> | null = null,
): boolean {
  if (view !== null && view.w > 0 && view.h > 0 && !pointInRects(at, [view])) return true;
  return pointInRects(at, hud) || pointInRects(at, build);
}

/**
 * Whether a finger landing ends the tap walk under way (the touch layer's `onTouch`; #538). A finger on a control
 * (USE, the gear) or anchoring the stick ends it at once, as before; but a touch that went down inside a drawn HUD
 * element with no zone of its own (the purse, the toast strip) on the left half also anchors the stick, and a tap
 * there must leave the walk alone (#537). If that thumb then drags, the stick's push ends the walk as any does.
 * The margin round the world view is the HUD (`holdingPressOnHud` with its `view`, #554), so the same holds there: a
 * stick anchored in the margin does not end the walk on landing, only once it is pushed (#561).
 */
export function holdingTouchEndsWalk(zone: 'stick' | 'control', downOnHud: boolean): boolean {
  return zone === 'control' || !downOnHud;
}

/** What the scene's own `pointerdown` does with a press on the holding (`holdingPointerDown`). */
export type HoldingPointerDown =
  /** The away card is up: the press closes it and does nothing else. */
  | 'dismiss-away'
  /** Build mode, the right button: cancel one step (`back()`), wherever it landed. */
  | 'cancel'
  /** The talk box shows a line and the press is on no game object: the next line. */
  | 'talk-advance'
  /** Build mode, on no game object: the ground's press (`buildPressDoes`). */
  | 'build'
  | 'nothing';

/**
 * What a press does in the scene's own `pointerdown`, after any game object under it has had its own (#561: the
 * order was the scene's alone, held only by the screenshot scripts). In this order:
 * 1. the away card up: the press closes it, whatever button and wherever;
 * 2. build mode and the right button: cancel, once, wherever it lands, a control too (GAME DESIGN 2026-12-25, #554;
 *    the controls' own zones let it be, `buildZoneTakes`), and so before the touch layer's gear is asked;
 * 3. a press the touch layer takes (`touchHit`: a touch on the gear or USE, a click on the gear): the layer's alone;
 * 4. the talk box: a press on no game object (`overObject` false) while it shows a line (`talkLine`) advances it;
 *    the menu's rows take their own, and nothing else is pressed under the box;
 * 5. build mode: a press on no game object is build mode's ground press; one on a row or a button is that
 *    control's;
 * 6. else nothing here (a tap on the world is the touch layer's `onTap`).
 */
export function holdingPointerDown(c: {
  away: boolean;
  build: boolean;
  right: boolean;
  touchHit: boolean;
  talkBox: boolean;
  talkLine: boolean;
  overObject: boolean;
}): HoldingPointerDown {
  if (c.away) return 'dismiss-away';
  if (c.build && c.right) return 'cancel';
  if (c.touchHit) return 'nothing';
  if (c.talkBox) return !c.overObject && c.talkLine ? 'talk-advance' : 'nothing';
  if (c.build) return c.overObject ? 'nothing' : 'build';
  return 'nothing';
}

/** What a touch tap on the holding does: nothing, close the open panel, or land on the ground (walk there, or use what is there). */
export type HoldingTouchTap = 'nothing' | 'close' | 'ground';

/**
 * What a touch tap does (the touch layer's `onTap`: a still, short touch on nothing a zone or the stick took;
 * controls.md §6, holding.md §6). The away card, the talk box, build mode and the Name screen keep their own
 * touches: nothing here. With a panel open (`panel`: the tap is inside or outside its rectangle; null with none), a
 * tap outside closes it, on the HUD too, and one inside is the panel's. Under the sleep's sit or a seal scene
 * nothing. Else a tap that went down inside a drawn HUD element (`onHud`, `holdingPressOnHud`: the purse, the toast
 * strip, #537) does nothing, and any other reaches the ground.
 */
export function holdingTouchTap(c: { cover: HoldingCover; panel: 'inside' | 'outside' | null; onHud: boolean }): HoldingTouchTap {
  const v = c.cover;
  if (v.away || v.talkBox || v.build || v.nameScreen) return 'nothing';
  if (c.panel !== null) return c.panel === 'outside' ? 'close' : 'nothing';
  if (v.sitting || v.sealing || v.panel || v.writPanel || v.rackPanel || v.plotPanel) return 'nothing';
  return c.onHud ? 'nothing' : 'ground';
}

/** What happened to a pointer, as far as a finger's tip goes (`holdingTipSpot`). */
export type TipTouch =
  /** A press went down (every `pointerdown`); `touch`: it is a finger's. */
  | { kind: 'down'; touch: boolean }
  /** A touch tap, with what it does (`holdingTouchTap`) and the ground under it (world px). */
  | { kind: 'tap'; does: HoldingTouchTap; at: { x: number; y: number } };

/**
 * The ground a finger's tip is asked at (world px; null: none), after `e` (ART's amendment #536, built in #538;
 * readability.md §3). Every finger going down takes the spot away; only a tap that reaches the ground sets one, at
 * that ground. So a touch on a HUD element, the stick's, a drag (neither is a tap) and a tap that closed a panel or
 * the away card or advanced the talk box leave none, and the spot of a tap on the world stays until the next finger
 * lands. The mouse changes nothing: its tip is asked where it is.
 */
export function holdingTipSpot(spot: { x: number; y: number } | null, e: TipTouch): { x: number; y: number } | null {
  if (e.kind === 'down') return e.touch ? null : spot;
  return e.does === 'ground' ? { x: e.at.x, y: e.at.y } : spot;
}

/** What the scene knows when it decides whether a world thing's hover tip may show (`holdingWorldTipShows`). */
export interface WorldTipContext {
  cover: HoldingCover;
  /** The island is named (no tip before). */
  named: boolean;
  device: Device;
  /**
   * Where the tip is asked, on the UI grid (UI px). The mouse: where it is. A finger: where the ground
   * it last tapped is on screen this frame (`holdingTipSpot` keeps that ground), null when the last touch was no tap
   * on the world.
   */
  pointer: { x: number; y: number } | null;
  /**
   * The world view on the UI grid (UI px), the rectangle the world is drawn in, not the whole screen: the margin
   * around it is the Hollow, where no ground is drawn. A point outside it shows no tip, the mouse's and a finger's
   * tapped spot alike (#547, built in #548). The scene passes the view as drawn (`viewInUiExact` in `game/view.ts`),
   * as for a press, not the rectangle rounded inwards that the HUD's corners are of (`viewInUi`): the strip under
   * one UI px wide between the two is ground and has its tip (ART, #567; built in #572).
   */
  view: UiRect;
  /**
   * Every HUD element as drawn this frame (UI px): the Writ block, the purse, the chip, the pack button and the toast
   * strip (`HoldingHud.panelRects()`), the gear and the touch layer's other controls (`TouchControls.drawnRects()`).
   * One that is not drawn is not in the list (or is empty).
   */
  hud: readonly UiRect[];
}

/**
 * Whether the hover tip of a thing in the world may show (today a plot's and its signpost's lines; the scene then
 * looks up what is under the point). ART's ruling, readability.md §3 "The HUD covers the world's hover tips" (#531,
 * built in #533; amended by #536, built in #538): while the point is inside a drawn HUD element the world under it is
 * not hovered. By rectangle and by the point's place, never by Phaser's over flags, so a mouse that does not move
 * loses the tip when an element comes up under it and gets it when the element goes; every element counts, pressable
 * or not. With the point off every element the tip shows, and may draw across one.
 *
 * A finger has no hover (#536): its tip is the tapped ground's. The scene keeps the world point of a tap on the
 * world (controls.md §6's still, short touch, where it walks or uses) until the next touch and passes where that
 * ground is on screen now, so the tip moves with the camera and never reads what scrolls under the finger's old
 * place. It hides while that place is outside the world view or inside an element, and comes back when it is neither. Any
 * other touch leaves no point and so no tip: one on a HUD element (even if its press took the element away: a tap on
 * the chip stops the action and the chip goes), the stick's, a drag, a tap that closed the away card or a panel or
 * advanced the talk box.
 *
 * The view is the world view (ART's re-ruling #547, readability.md §3 "The view is the world view"; built in #548),
 * for the mouse and a finger alike: in a window larger than the world view the margin around it is the Hollow, and
 * the world camera would still put ground under a point there that it does not draw. So a mouse in the margin shows
 * no tip, nor does a tapped spot there or one the camera has scrolled into it. Only the point is asked: a tip whose
 * point is inside the view may draw its box across the view's edge.
 * The view is the one drawn, unrounded (#567): where its edge falls inside a UI px, a point in the strip up to the
 * edge is on the ground.
 *
 * As before: nothing while anything is over the holding (a panel, the Name screen, the talk box, build mode, the away
 * card, the sleep's sit, a plot's seal scene), before the island is named, or in pad mode.
 */
export function holdingWorldTipShows(c: WorldTipContext): boolean {
  const v = c.cover;
  const covered =
    v.away || v.sitting || v.sealing || v.nameScreen || v.talkBox || v.writPanel || v.rackPanel || v.plotPanel || v.build || v.panel;
  if (covered || !c.named || c.device === 'gamepad' || c.pointer === null) return false;
  if (!pointInRects(c.pointer, [c.view])) return false;
  return !pointInRects(c.pointer, c.hud);
}

/** The plot tip's box: 15 UI px high (`PLOT_TIP_H`), its left `PLOT_TIP_DX` right of the point, its top `PLOT_TIP_DY` above it, never nearer an edge that would cut it than `PLOT_TIP_STOP`. */
export const PLOT_TIP_H = 15;
export const PLOT_TIP_DX = 6;
export const PLOT_TIP_DY = 16;
export const PLOT_TIP_STOP = 2;

/**
 * Where the plot's hover tip stands: its box's top left on the UI grid (whole UI px), for the `point` it is asked at
 * (UI px), the box's `width` and the world view's right edge `viewRight` (UI px, of the view rounded inwards:
 * `viewInUi`). ART's ruling, readability.md §3 "Where the box stands" (#624; built in #627): the box's left is 6
 * right of the point and its top 16 above it, and it slides along an edge that would cut it, never flipping below the
 * point. At the right it stops 2 UI px inside the world view's edge; at the top 2 UI px inside the window's top.
 *
 * The top stop is the window's, not the view's: the UI grid's row 0 is the window's first row (the UI camera's
 * viewport is the whole window, unscrolled), so the stop is `y >= 2` whatever the view's top is, and under a margin
 * above the view the box still reaches into the margin. Before #627 a point in the window's top 16 UI px put the
 * box's top above row 0 (`docs/screenshots/625/01-`, `02-`). The left and bottom edges never cut the box: it stands
 * right of and above its point.
 */
export function plotTipPlace(point: { x: number; y: number }, width: number, viewRight: number): { x: number; y: number } {
  return {
    x: Math.round(Math.min(viewRight - width - PLOT_TIP_STOP, point.x + PLOT_TIP_DX)),
    y: Math.max(PLOT_TIP_STOP, Math.round(point.y - PLOT_TIP_DY)),
  };
}
