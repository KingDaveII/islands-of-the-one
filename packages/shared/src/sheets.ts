import controllerGlyphs from '../assets/controller-glyphs.json' with { type: 'json' };
import fieldGround from '../assets/field-ground.json' with { type: 'json' };
import hookbladeFx from '../assets/hookblade-fx.json' with { type: 'json' };
import hungWeapons from '../assets/hung-weapons.json' with { type: 'json' };
import itemIcons from '../assets/item-icons.json' with { type: 'json' };
import plotLooks from '../assets/plot-looks.json' with { type: 'json' };
import stationIcons from '../assets/station-icons.json' with { type: 'json' };
import toastGlyphs from '../assets/toast-glyphs.json' with { type: 'json' };
import touchGlyphs from '../assets/touch-glyphs.json' with { type: 'json' };
import touchGlyphs24 from '../assets/touch-glyphs-24.json' with { type: 'json' };

/**
 * Cell sheets: a 1× PNG plus a JSON contract listing named rectangles
 * (`cells`), the engine sheets delivered by ART DIRECTION alongside the Old
 * Letters (docs/design/sprites.md). The controller glyphs are white on
 * transparent and tinted at draw time; hookblade-fx says which it is in its
 * `meta` (`engineSheetMeta`). `packages/shared/test/sheets.test.ts` checks
 * every sheet against its PNG.
 */
export interface SheetCell {
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CellSheet {
  /** PNG file name, relative to packages/shared/assets. */
  image: string;
  cells: SheetCell[];
}

/** Controller glyphs (12 px): keyboard caps, mouse buttons, DualSense and Xbox buttons, sticks. */
export const controllerGlyphsSheet = controllerGlyphs;
export type ControllerGlyphsSheet = typeof controllerGlyphs;

/**
 * An engine sheet's `meta` (sprites.md "Engine sheets"): its contract version,
 * world px per sheet px, and whether the engine tints its shapes at draw time
 * (`true`: white shapes, tinted, with a rim of offset copies) or draws the
 * frames in their own colours (`false`: ART draws the colours and outline in).
 * Every number in the sheet (cells, origins, spacings) is in sheet px.
 */
export interface EngineSheetMeta {
  version: string;
  pixelScale: number;
  tinted: boolean;
}

/** A sheet without `meta` is M1's: version "1", drawn at the legacy 2×, tinted. */
export const ENGINE_SHEET_DEFAULTS: EngineSheetMeta = { version: '1', pixelScale: 2, tinted: true };

/** An engine sheet's meta with its defaults filled in. */
export function engineSheetMeta(sheet: { meta?: Partial<EngineSheetMeta> }): EngineSheetMeta {
  return { ...ENGINE_SHEET_DEFAULTS, ...sheet.meta };
}

/** The hookblade-fx contract: its cells, the charge spark's frames, the chain and the hook (sheet px). */
export interface HookbladeFxSheet extends CellSheet {
  meta?: Partial<EngineSheetMeta>;
  anims: { charge_spark: { frames: string[]; fps: number; loop: boolean; note?: string } };
  chain: { link: string; taut: string; spacing: number; note?: string };
  hook: { flight: string; set: string; origin: number[]; note?: string };
}

/** Hookblade FX: chain links, the Haul hook and the charge spark, with their anims. */
export const hookbladeFxSheet: HookbladeFxSheet = hookbladeFx;

/** An item-icon sheet: one 16 px cell per item, named by its id in data/items.json, drawn in its own colours. */
export interface ItemIconsSheet extends CellSheet {
  meta?: Partial<EngineSheetMeta>;
}

/** The M2 item icons (ART, #77): every item in items.json has a cell named by its id. */
export const itemIconsSheet: ItemIconsSheet = itemIcons;

/** The toast glyph sheet (ART, #109; M2 Task 7): one 12 px cell per toast kind (`skill-<skill>` per skill), drawn in colour, untinted. */
export interface ToastGlyphsSheet extends CellSheet {
  meta?: Partial<EngineSheetMeta>;
}

export const toastGlyphsSheet: ToastGlyphsSheet = toastGlyphs;
/** A toast glyph's size (UI px): drawn at 1 UI px per px, vertically centred on its line. */
export const TOAST_GLYPH_PX = 12;

/** The touch-control glyphs (ART, #133; M2 Task 10): one 16 px cell per touch button, drawn in colour with its own dream-night outline, untinted. */
export const TOUCH_GLYPH_CELLS = ['light', 'heavy', 'dodge', 'haul', 'gear', 'use'] as const;
export type TouchGlyphCell = (typeof TOUCH_GLYPH_CELLS)[number];
/** A touch glyph's size (UI px): drawn centred on its button at 1 UI px per px. */
export const TOUCH_GLYPH_PX = 16;

export interface TouchGlyphsSheet extends CellSheet {
  meta?: Partial<EngineSheetMeta>;
}

export const touchGlyphsSheet: TouchGlyphsSheet = touchGlyphs;

/** The large touch glyphs (ART, #135): LIGHT and HEAVY again at 24 px, for a button at least `touch.glyphLargeMinUiPx` across (the phones); smaller buttons keep the 16 px cells. */
export const TOUCH_GLYPH_LARGE_CELLS = ['light', 'heavy'] as const;
export const TOUCH_GLYPH_LARGE_PX = 24;
export const touchGlyphs24Sheet: TouchGlyphsSheet = touchGlyphs24;

/** The field ground's cells (ART, #123): a named field before SOW, once sown, and faded (sown or not). */
export const FIELD_GROUND_CELLS = ['unsown', 'sown', 'faded'] as const;
export type FieldGroundCell = (typeof FIELD_GROUND_CELLS)[number];

/**
 * The field's ground (ART, #123; M2 Task 5's placeholder dither retired): one
 * seamless `cell`-px pattern per state, drawn untinted, tiled over a named
 * plot's rect less `inset` (world px, at 1 world px per sheet px) from that
 * inner rect's top-left corner. The inset is the headland of plain holding
 * ground that keeps the seal ring, its letters and the divider on pale earth.
 */
export interface FieldGroundSheet extends CellSheet {
  cell: number;
  meta?: Partial<EngineSheetMeta>;
  inset: { top: number; right: number; bottom: number; left: number };
}

export const fieldGroundSheet: FieldGroundSheet = fieldGround;

/** The plot looks' cells (ART, #156): Kesh's clay tile in the toss (flat, turning, on edge) and the unnamed plot's corner cairn, outline dash and pebbles. */
export const PLOT_LOOKS_CELLS = ['clay-tile', 'clay-tile-tilt', 'clay-tile-edge', 'corner', 'dash', 'pebbles'] as const;
export type PlotLooksCell = (typeof PLOT_LOOKS_CELLS)[number];

/**
 * The plot looks (ART, #156; M2 Task 5's last placeholders retired), drawn
 * untinted at 1 world px per sheet px: `corner` is the unnamed plot's
 * north-west cairn (flipped for the other corners), `dash` an 8 × 2 stretch of
 * its outline (repeated along each side, transposed for the west and east
 * sides), `pebbles` a seamless `cell`-px scatter tiled over the bare plot, and
 * the three `clay-tile` frames Kesh's word tile turning in the toss.
 */
export interface PlotLooksSheet extends CellSheet {
  cell: number;
  meta?: Partial<EngineSheetMeta>;
}

export const plotLooksSheet: PlotLooksSheet = plotLooks;

/** The station icons' cells (ART, #243): one per station or plot kind with an active action, named by that kind. */
export const STATION_ICON_CELLS = ['field', 'trees', 'outcrop', 'forge'] as const;
export type StationIconCell = (typeof STATION_ICON_CELLS)[number];
/** A station icon's size (UI px): drawn at 1 UI px per px in the active-action chip's icon box. */
export const STATION_ICON_PX = 16;

/**
 * The station icons (ART, #243; the chip's initials retired, #280): a 16 px
 * cell per kind (`field` and `forge` plot kinds, `trees` and `outcrop`
 * station kinds), drawn in colour with their own outline, untinted, at 1 UI
 * px per px in the holding HUD's active-action chip. The post, store and rack
 * have none (they have no active action).
 */
export interface StationIconsSheet extends CellSheet {
  cell: number;
  meta?: Partial<EngineSheetMeta>;
}

export const stationIconsSheet: StationIconsSheet = stationIcons;

/** A hung weapon's cell: one per rack weapon, named by its item id, with `hang`, the cord loop's top pixel (cell px), the spot on the peg tip. */
export interface HungWeaponCell extends SheetCell {
  points: { hang: number[] };
}

/**
 * The hung weapons (ART, #158; the plan in sprites.md "The pegs", hooked up by
 * #256): one cell per rack weapon (hookblade, sling, keelmaul), in roster
 * order, drawn untinted at 1 world px per sheet px. `rack` names the rack's
 * sheet and its pegs: weapon i of the rack (the owned ones, roster order)
 * hangs from `pegs[i]`, its `hang` point on the peg, drawn after the rack; the
 * taken weapon's peg stays bare (`hungWeapons` in the client's
 * game/rackView.ts).
 */
export interface HungWeaponsSheet extends CellSheet {
  cell: { w: number; h: number };
  meta?: Partial<EngineSheetMeta>;
  cells: HungWeaponCell[];
  rack: { sheet: string; pegs: string[]; note?: string };
}

export const hungWeaponsSheet: HungWeaponsSheet = hungWeapons;

/** A hung weapon's `hang` point (cell px), or null when the sheet has no cell for it or the point is malformed. */
export function hangPoint(sheet: HungWeaponsSheet, weaponId: string): { x: number; y: number } | null {
  const p = sheet.cells.find((c) => c.name === weaponId)?.points.hang;
  if (!p || p.length !== 2) return null;
  const [x, y] = p;
  return typeof x === 'number' && typeof y === 'number' ? { x, y } : null;
}

/** The cell called `name`, or undefined. */
export function sheetCellNamed(sheet: CellSheet, name: string): SheetCell | undefined {
  return sheet.cells.find((c) => c.name === name);
}
