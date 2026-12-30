import { paletteData, type ClayTone, type PaletteToken, type Remembrance, type WordElement } from '@iot/shared';

/**
 * Design-system color tokens (art direction, not balance data), read from
 * packages/shared/data/palette.json (the design system's 32 raw colours, the
 * same list the sprite sheets are checked against; the client names the ones
 * it draws with). Every color the client draws comes from here. See
 * docs/design/readability.md.
 *
 * Reserved signal colors, used for nothing else anywhere:
 * - `signalHit` (#FFFFFF, the only pure white): a struck target for 1-2 frames.
 * - `signalTelegraph` / `signalTelegraphDark`: enemy wind-ups and attack decals.
 * - `sparkGlow` (#FFE7A3): the perfect-dodge afterimage trail (with a 1 px
 *   `hollowDeep` outline). Places the design system would light in spark-glow
 *   (ready frames, full charge, broken poise) use `sparkAmber` / `hollowLight`.
 */
const hex = (token: PaletteToken): number => parseInt(paletteData.tokens[token].slice(1), 16);

export const Tokens = {
  hollowLight: hex('hollow-light'),
  hollowLavender: hex('hollow-lavender'),
  hollowDusk: hex('hollow-dusk'),
  hollowBelow: hex('hollow-below'),
  hollowDeep: hex('hollow-deep'),
  sparkGlow: hex('spark-glow'),
  sparkAmber: hex('spark-amber'),
  sparkEmber: hex('spark-ember'),
  sleeperFlesh: hex('sleeper-flesh'),
  sleeperOchre: hex('sleeper-ochre'),
  sleeperSoil: hex('sleeper-soil'),
  unwrittenTar: hex('unwritten-tar'),
  unwrittenSail: hex('unwritten-sail'),
  wheelPatina: hex('wheel-patina'),
  huskShell: hex('husk-shell'),
  huskCore: hex('husk-core'),
  choirFlame: hex('choir-flame'),
  choirGold: hex('choir-gold'),
  choirFlameDeep: hex('choir-flame-deep'),
  dreamNight: hex('dream-night'),
  signalHit: hex('signal-hit'),
  signalTelegraph: hex('signal-telegraph'),
  signalTelegraphDark: hex('signal-telegraph-dark'),
} as const;

const T = Tokens;

/** Role names used by the renderer and UI. */
export const Palette = {
  // World
  hollow: T.hollowDeep, // the Hollow around a room
  floor: T.hollowLavender,
  floorFleck: T.hollowLight,
  floorEdge: T.hollowDusk,
  wall: T.hollowBelow,
  wallLine: T.hollowDeep,
  wallTop: T.hollowDeep,
  ground: T.hollowDeep,
  // Kindled (player, Clay Remembrance): the darkest outline in the room.
  playerOutline: T.dreamNight,
  playerShirt: T.sleeperOchre,
  playerSkin: T.sleeperFlesh,
  playerHair: T.unwrittenTar,
  playerTrousers: T.hollowBelow,
  blade: T.hollowLight,
  // Hookblade FX (hookblade-fx sheet, tinted at draw time)
  chain: T.hollowLight,
  chainOutline: T.dreamNight,
  chainTaut: T.sparkAmber,
  chargeSpark: T.sparkAmber,
  chargeSparkFull: T.huskCore,
  // Husks
  huskOutline: T.hollowDeep,
  shell: T.huskShell,
  shellShade: T.hollowLavender,
  shellCrack: T.hollowBelow,
  core: T.huskCore,
  coreRing: T.hollowDeep,
  // The Unwritten's stand-in (placeholderEnemy.ts), until ART's sheets: sail and tar, as the family's tokens are named.
  raiderOutline: T.hollowDeep,
  raiderBody: T.unwrittenSail,
  raiderShade: T.unwrittenTar,
  // The face in the hood is hollow-below: dream-night is the Kindled's alone in the world (readability.md §2e rule 1).
  raiderFace: T.hollowBelow,
  raiderEye: T.hollowLight,
  raiderBelt: T.sleeperOchre,
  // Sparkglass
  spark: T.sparkAmber,
  sparkDeep: T.sparkEmber,
  // Signals (reserved)
  hit: T.signalHit,
  telegraph: T.signalTelegraph,
  telegraphDark: T.signalTelegraphDark,
  trail: T.sparkGlow,
  trailOutline: T.hollowDeep,
  // UI
  uiPanel: T.hollowDeep,
  uiBevel: T.hollowBelow,
  /** The touch controls' bevel light (ART on #134): the top-left half of the inner ring, and the knob's lit edge. */
  uiBevelLight: T.hollowDusk,
  uiOutline: T.dreamNight,
  uiRim: T.sparkAmber,
  uiInk: T.hollowLight,
  uiInkMuted: T.hollowDusk,
  uiInkOnGlow: T.hollowDeep,
  /** Words drawn over the world (floaters, banners): dark ink on the pale floor and shells, ~10:1 (readability.md §4). */
  worldInk: T.hollowDeep,
  /**
   * The Haul guide and the touch aim line (readability.md §2, #591): dotted lines on the floor, the wall-face tone,
   * 4.8:1 on it. Never `uiInkMuted` (`hollow-dusk`, 1.7:1 on the floor: pale ink is for panels).
   */
  guide: T.hollowBelow,
  /** The 1 px drop shadow under coloured numbers and pickups drawn over the world (readability.md §4). */
  textShadow: T.dreamNight,
  uiFocus: T.sparkAmber,
  /** The black screen creation opens and closes on (M2 Task 9): the darkest token. */
  uiBlack: T.dreamNight,
  /** Refusals and errors in body text on a panel (choir-flame on ui-panel). */
  uiError: T.choirFlame,
  /** A hint line in the talk box (M2 Task 4b): no speaker, lit like a prompt, until ART's kit sets the hint style. */
  talkHint: T.sparkAmber,
  healthFill: T.hollowLight,
  healthShade: T.hollowLavender,
  healthLoss: T.sparkEmber,
  healthLow: T.choirFlameDeep,
  poiseFill: T.hollowLavender,
  poiseTrack: T.hollowBelow,
  /**
   * The stand-down mark over a non-hostile enemy (readability.md §2d; ART, #353): its chevron, the darkest thing on
   * it, and its 1 px outline, the light halo that carries it over a dark backing. No signal.
   */
  standDown: T.hollowDeep,
  standDownOutline: T.hollowDusk,
  hurt: T.sparkEmber,
  /** Damage numbers over the world: choir-flame reads 5.6:1 against the text outline, where spark-ember is 4.4:1. */
  hurtInk: T.choirFlame,
  // Writ letters (Old Letters), one color per letter state.
  writLit: T.hollowLight,
  writDim: T.hollowDusk,
  writDark: T.hollowBelow,
  writEmber: T.sparkEmber,
  /** A full Writ (GAME DESIGN's "clear gold"; ART 2026-10-18): choir-gold, apart from ember and the amber marks. */
  writGold: T.choirGold,
  // The plots (M2 Task 5; ART's seal kit, #125): the sigil's faint grid and a faded plot's dim seal. The ring and the
  // sigil take the Ground's element colour (`elementColor`); the signpost and the unnamed plot (#156) are sheets.
  plotGrid: T.hollowDusk,
  plotFaded: T.hollowDusk,
  // Build mode (M2 Task 6). The ghost's tints are ART's (#102): wheel-patina where the piece fits, choir-flame-deep where
  // it doesn't, drawn as a 50 % checkerboard over the piece's pixels and a 1 px outline round its tiles, never an alpha
  // fade; never the reserved signal colours. The pieces themselves are placeholders until ART draws them.
  ghostFits: T.wheelPatina,
  ghostBlocked: T.choirFlameDeep,
  pieceFace: T.unwrittenSail,
  pieceShade: T.unwrittenTar,
  buildDust: T.hollowDusk,
  /** The build plot's ring on the ground while build mode is open. */
  buildRing: T.sparkAmber,
  /** A short material in the side list (the warning token). */
  uiWarning: T.sparkEmber,
  rarity: [T.hollowLavender, T.hollowLight, T.sparkAmber, T.sparkEmber, T.choirFlameDeep],
} as const;

/** A Kindled clay tone's skin and shade (palette.json clay.tones; both are palette tokens). */
export function clayToneColors(tone: ClayTone): { skin: number; shade: number } {
  const t = paletteData.clay.tones[tone];
  return { skin: parseInt(t.skin.slice(1), 16), shade: parseInt(t.shade.slice(1), 16) };
}

/** A Remembrance's placeholder outfit colour (palette.json remembranceOutfit, a palette token). */
export function remembranceColor(remembrance: Remembrance): number {
  return parseInt(paletteData.remembranceOutfit[remembrance].slice(1), 16);
}

/** An element's seal colour (palette.json elements, ART's seal kit #125): the ring, its knots and the sigil's line. */
export function elementColor(element: WordElement): number {
  return parseInt(paletteData.elements[element].slice(1), 16);
}

export const css = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;
