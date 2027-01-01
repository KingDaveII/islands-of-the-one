import {
  bindingKeys,
  bindingKeysAll,
  controlsData,
  type BindingContext,
  type ControlAction,
  type ControlBinding,
  type ControlPreset,
} from '@iot/shared';
import { TURN } from '@iot/sim';
import type { PadSnapshot } from './activeDevice.js';
import { STICK_DEADZONE } from './stick.js';
import { KEYBOARD, keyboardKeys } from './keyboard.js';

/**
 * Gamepad presets are data (packages/shared/data/controls.json): which glyph
 * fires which action, and whether aim comes from the right stick or follows
 * the left. This module maps glyph names to standard-mapping button indexes,
 * and holds the soft lock. Keyboard/mouse bindings are data too, see keyboard.ts.
 * A binding can name keys per input context (Combat, Calm): pass the
 * context to resolve a press; leave it out to list every key for display.
 */

/** Standard-mapping button index per glyph (PlayStation names; Xbox pads map the same positions). */
export const GLYPH_BUTTON: Record<string, number> = {
  Cross: 0,
  Circle: 1,
  Square: 2,
  Triangle: 3,
  L1: 4,
  R1: 5,
  L2: 6,
  R2: 7,
  /** The small button left of centre: View on an Xbox pad, Create on a DualSense (the `inventory` binding's second button, #575). */
  Select: 8,
  Start: 9,
  L3: 10,
  R3: 11,
  Up: 12,
  Down: 13,
  Left: 14,
  Right: 15,
  /** The DualSense touchpad press (the browser reports it past the standard mapping's 17 buttons; an Xbox pad has none). */
  Touchpad: 17,
};

/** Triggers report an analog value; count them as pressed past this. */
export const TRIGGER_THRESHOLD = 0.5;
export const TRIGGER_BUTTONS: ReadonlySet<number> = new Set([
  GLYPH_BUTTON.L2 ?? 6,
  GLYPH_BUTTON.R2 ?? 7,
]);

export const PRESETS: readonly ControlPreset[] = controlsData.presets;
export const DEFAULT_PRESET_ID: string = controlsData.defaultPreset;

/** The first connected pad (browser Gamepad API), or null. */
export function connectedPad(): Gamepad | null {
  return navigator.getGamepads().find((g): g is Gamepad => g !== null && g.connected) ?? null;
}

/** Buttons down on a pad (triggers by value), by standard-mapping index. */
export function padButtonsDown(pad: Gamepad): boolean[] {
  return pad.buttons.map((b, i) => (TRIGGER_BUTTONS.has(i) ? b.value > TRIGGER_THRESHOLD : b.pressed));
}

/** What the active-device tracker reads from the pad this frame (activeDevice.ts), or null without a pad. */
export function padSnapshot(pad: Gamepad | null): PadSnapshot | null {
  if (!pad) return null;
  const out = (x: number, y: number): boolean => Math.hypot(x, y) > STICK_DEADZONE;
  return {
    buttons: padButtonsDown(pad),
    stick: out(pad.axes[0] ?? 0, pad.axes[1] ?? 0) || out(pad.axes[2] ?? 0, pad.axes[3] ?? 0),
  };
}

/**
 * Menu navigation on a pad, by standard-mapping index: Cross or Start
 * confirms (in menus; in a run Options only arms leaving, `options`; on the holding Cross alone, `select`), Circle goes back, Triangle opens the controls screen, the D-pad
 * steps through choices and rows; on the inventory screen Square moves one
 * item (Cross the stack), L1/R1 switch tabs and R3 sorts; on creation's
 * Appearance step Square is RANDOM. Not bindings (controls.json
 * is for the game's actions; the inventory's own open/close binding is
 * there): the menus read these directly.
 */
export const MENU_BUTTONS = {
  confirm: [GLYPH_BUTTON.Cross ?? 0, GLYPH_BUTTON.Start ?? 9],
  /** Cross alone: the holding's confirm while something is open over it, else Use (`holdingPadPress`, #298). */
  select: GLYPH_BUTTON.Cross ?? 0,
  /**
   * Options (Start): in a run, the leave rule's pad button like Esc (GAME DESIGN, 2026-12-10, #284); never a confirm
   * there. On the holding it is Esc's `back()`, never a confirm (`holdingPadPress`, #294, #298).
   */
  options: GLYPH_BUTTON.Start ?? 9,
  back: GLYPH_BUTTON.Circle ?? 1,
  controls: GLYPH_BUTTON.Triangle ?? 3,
  /** SLEEP on the Name screen (#351): Triangle, which opens nothing on the holding. Circle never sleeps. */
  sleep: GLYPH_BUTTON.Triangle ?? 3,
  inventory: GLYPH_BUTTON.Square ?? 2,
  one: GLYPH_BUTTON.Square ?? 2,
  tabPrev: GLYPH_BUTTON.L1 ?? 4,
  tabNext: GLYPH_BUTTON.R1 ?? 5,
  /** SORT on the inventory screen (#245): R3, since Triangle there toggles a consumable's slot (#204). */
  sort: GLYPH_BUTTON.R3 ?? 11,
  /** RANDOM on creation's Appearance step (#246): Square, which nothing else on that screen reads. */
  random: GLYPH_BUTTON.Square ?? 2,
  left: GLYPH_BUTTON.Left ?? 14,
  right: GLYPH_BUTTON.Right ?? 15,
  up: GLYPH_BUTTON.Up ?? 12,
  down: GLYPH_BUTTON.Down ?? 13,
} as const;

/**
 * A fresh edge tracker for a menu scene: buttons already held when it opens
 * (the press that opened it) don't count until they are released.
 */
export function padEdgeState(): { prev: boolean[] } {
  const pad = connectedPad();
  return { prev: pad ? pad.buttons.map((b) => b.pressed) : [] };
}

/** Pad buttons that went down since the last call (menus); `state.prev` is kept between frames. */
export function padEdges(state: { prev: boolean[] }): number[] {
  const pad = connectedPad();
  const now = pad ? pad.buttons.map((b) => b.pressed) : [];
  const edges = now.flatMap((down, i) => (down && !(state.prev[i] ?? false) ? [i] : []));
  state.prev = now;
  return edges;
}

/** What one frame's pad presses do on the holding: back out, confirm what is open, Use, the inventory's binding, or nothing. */
export type HoldingPadPress = 'back' | 'confirm' | 'use' | 'inventory' | null;

/**
 * The buttons an open surface on the holding reads (GAME DESIGN, Controls → "Rebinding and what an open panel reads",
 * ruled 2026-12-21, #519 for #319): menu conventions, not bindings, and the one copy of the set. `surface` is every
 * open surface's (a panel, the talk box, build mode, the sleep, the seal, and the Name screen too): the four D-pad
 * directions (focus), Cross (confirm), Circle and Options (back), L1 / R1 (tabs; today build mode's turn). `name` is
 * what the Name screen reads besides: Triangle (SLEEP) and Square (delete, once the letter picker is built). While a
 * surface is open, a button in its set does the surface's job only, even when the surface at hand has no use for it
 * (the rack reads no Left or Right, only build mode reads L1 / R1): it is never Use there (`holdingPadPress`).
 */
export const HOLDING_OPEN_READS: { readonly surface: readonly number[]; readonly name: readonly number[] } = {
  surface: [
    MENU_BUTTONS.up,
    MENU_BUTTONS.down,
    MENU_BUTTONS.left,
    MENU_BUTTONS.right,
    MENU_BUTTONS.select,
    MENU_BUTTONS.back,
    MENU_BUTTONS.options,
    MENU_BUTTONS.tabPrev,
    MENU_BUTTONS.tabNext,
  ],
  name: [MENU_BUTTONS.sleep, GLYPH_BUTTON.Square ?? 2],
};

/** What is open over the holding, for the pad: nothing (`false`), the Name screen (`'name'`), or any other surface (`true`). */
export type HoldingOpen = boolean | 'name';

/**
 * The holding's own reading of the pad (holding.md §6, controls.md §5 and §6; #298, #319), one action per frame so one
 * press has one effect. `open` is what is open over the holding: a panel, the talk box, build mode, the sleep or the
 * seal (`true`), the Name screen (`'name'`), or nothing (`false`).
 *
 * With nothing open, a button bound to interact is Use (Cross on all three presets; a D-pad direction, Circle or
 * Options too, were one bound to it), and Circle and Options, when not bound to interact, are the holding's `back()`
 * as Esc and the gear: leave for the start screen. Cross that is not the interact button does nothing.
 *
 * With something open, the buttons the surface reads keep their job (`HOLDING_OPEN_READS`) whatever is bound to them:
 * Circle and Options close it (`back()`), Cross is the confirm (it presses a panel's focus and places in build mode),
 * and the D-pad and L1 / R1 are left to the surface, which reads them from the same edges; none of them is Use, so an
 * interact bound to a D-pad direction moves the focus and does not also close the panel. Interact on a button the
 * surface does not read (L2, R2, the stick clicks, Triangle or Square off the Name screen) is Use whatever is open, as
 * E is (Use on an open panel closes it). (The Name screen's own buttons are read through `namePadPress`, #351.)
 *
 * The `inventory` binding (the Touchpad and Select, button 8, on all three presets; holding.md §6, #525, #575) follows the same rule as interact,
 * after it: with nothing open its button is the inventory's (a Circle or Options bound to it no longer leaves, as
 * for interact); with something open it is the inventory's only on a button the surface does not read, and never on
 * the Name screen, which reads the pad through `namePadPress` alone. Back, the confirm and Use win over it, so one
 * press has one effect; a button bound to both interact and the inventory is Use. `'inventory'` is the binding's
 * press, as the I key's: whether the inventory opens is the scene's `holdingInventoryBinding` (not under the sit or
 * the seal, nor over the Writ, rack or plot sentence panel).
 *
 * Options is never a confirm here. `edges` are `padEdges`' presses (a button held since the scene started waits for
 * its release, a held one never repeats); `interact` is `buttonsFor(preset, 'interact', 'calm')` and `inventory` is
 * `buttonsFor(preset, 'inventory', 'calm')`.
 */
export function holdingPadPress(
  edges: readonly number[],
  interact: readonly number[],
  open: HoldingOpen,
  inventory: readonly number[] = [],
): HoldingPadPress {
  const pressed = (b: number): boolean => edges.includes(b);
  const backs = [MENU_BUTTONS.back, MENU_BUTTONS.options];
  if (open === false) {
    if (backs.some((b) => pressed(b) && !interact.includes(b) && !inventory.includes(b))) return 'back';
    if (interact.some(pressed)) return 'use';
    return inventory.some(pressed) ? 'inventory' : null;
  }
  if (backs.some(pressed)) return 'back';
  if (pressed(MENU_BUTTONS.select)) return 'confirm';
  const reads = open === 'name' ? [...HOLDING_OPEN_READS.surface, ...HOLDING_OPEN_READS.name] : HOLDING_OPEN_READS.surface;
  if (interact.some((b) => pressed(b) && !reads.includes(b))) return 'use';
  return open !== 'name' && inventory.some((b) => pressed(b) && !reads.includes(b)) ? 'inventory' : null;
}

/** What one frame's pad presses do on the Name screen: close it, CONFIRM, SLEEP, or nothing. */
export type NamePadPress = 'back' | 'confirm' | 'sleep' | null;

/**
 * The Name screen's pad (GAME DESIGN, Controls → Menu screens; #316, #351), one action per frame: Circle or Options
 * closes the screen as Esc does, Cross is CONFIRM, Triangle is SLEEP. Circle never sleeps: back wins over the rest, and
 * CONFIRM over SLEEP. Menu buttons, not bindings: a preset that binds Triangle to something else still sleeps here
 * (nothing else on this screen reads the pad; the Name is typed). `edges` are `padEdges`' presses.
 */
export function namePadPress(edges: readonly number[]): NamePadPress {
  if (edges.includes(MENU_BUTTONS.back) || edges.includes(MENU_BUTTONS.options)) return 'back';
  if (edges.includes(MENU_BUTTONS.select)) return 'confirm';
  if (edges.includes(MENU_BUTTONS.sleep)) return 'sleep';
  return null;
}

/** What one press does on the start screen, from the pad or a key. */
export type StartPadPress = 'holding' | 'run' | 'controls' | 'inventory' | 'logout' | 'encounter-next' | 'encounter-prev' | null;

/**
 * The start screen's ENCOUNTER step, the one source for what is read and what the hint lines say (#351): the D-pad's
 * right or the Right arrow is the row's NEXT, the D-pad's left or the Left arrow goes back, and both hint lines call
 * it `word`. Read only while the row is drawn (`startStep`).
 */
export const START_STEP = {
  word: 'encounter',
  pad: { prev: MENU_BUTTONS.left, next: MENU_BUTTONS.right },
  /** `KeyboardEvent.key` values. */
  keys: { prev: 'ArrowLeft', next: 'ArrowRight' },
  /**
   * How the key hint line names the two arrows: the glyph sheet has no arrow-key cells, and "Left/Right" would push
   * the line off the screen (the start screen keeps its hint panel clear of the Kindled on the shore).
   */
  keyNames: '< >',
} as const;

/** The ENCOUNTER step while the row is drawn (`picker`: the server's encounter picker is on, #330), else null. */
export function startStep(picker: boolean): typeof START_STEP | null {
  return picker ? START_STEP : null;
}

/**
 * The start screen's pad: Cross is HOLDING, Start / Options is START RUN (the scene's arrival guard decides whether
 * it counts, #310), Triangle the controls screen, Square or the preset's `inventory` binding (the Touchpad or Select,
 * button 8, #575) the inventory, Circle
 * logs out (guarded on arrival like START RUN, #343: `guardStartPress` in `startGuard.ts`). While the ENCOUNTER row is drawn (`picker`: the server's encounter picker is on, #330) the D-pad steps
 * through the encounters, right as the row's NEXT and left back (#316; `startStep`): the menus' "D-pad steps through choices",
 * which nothing else on this screen reads. With the row not drawn the D-pad does nothing. One press, one action;
 * `edges` are the buttons that went down this frame (`padEdges`), `inventory` is
 * `buttonsFor(preset, 'inventory', 'calm')`.
 */
export function startPadPress(edges: readonly number[], inventory: readonly number[], picker: boolean): StartPadPress {
  if (edges.includes(MENU_BUTTONS.select)) return 'holding';
  if (edges.includes(MENU_BUTTONS.options)) return 'run';
  if (edges.includes(MENU_BUTTONS.controls)) return 'controls';
  if (edges.includes(MENU_BUTTONS.inventory) || inventory.some((b) => edges.includes(b))) return 'inventory';
  if (edges.includes(MENU_BUTTONS.back)) return 'logout';
  const step = startStep(picker);
  if (step && edges.includes(step.pad.next)) return 'encounter-next';
  if (step && edges.includes(step.pad.prev)) return 'encounter-prev';
  return null;
}

/**
 * The start screen's arrow keys (#351): with the ENCOUNTER row drawn the Right arrow is its NEXT and the Left arrow
 * goes back, as the D-pad; with it not drawn they do nothing. `key` is a `KeyboardEvent.key`; any other key is null
 * here (the scene reads Enter, Esc and the seed's letters itself).
 */
export function startKeyPress(key: string, picker: boolean): StartPadPress {
  const step = startStep(picker);
  if (step && key === step.keys.next) return 'encounter-next';
  if (step && key === step.keys.prev) return 'encounter-prev';
  return null;
}

/** The glyph name of a pad button (standard-mapping index → PlayStation-style name), '' for none. */
export function glyphOf(index: number): string {
  return Object.entries(GLYPH_BUTTON).find(([, i]) => i === index)?.[0] ?? '';
}

/**
 * What the start screen's first pad hint line says about Left/Right (#351): with the ENCOUNTER row drawn, the two
 * D-pad buttons the screen reads and "encounter"; with it not drawn the screen reads no D-pad, and the line keeps the
 * run's `item1` / `item2` bindings and "items". Glyph names, left to right.
 */
export function startPadStepHint(preset: ControlPreset, picker: boolean): { glyphs: string[]; word: string } {
  const step = startStep(picker);
  if (step) return { glyphs: [glyphOf(step.pad.prev), glyphOf(step.pad.next)], word: step.word };
  return { glyphs: [...glyphsFor(preset, 'item1'), ...glyphsFor(preset, 'item2')], word: 'items' };
}

/** The key hint line's part for the arrows (#351): "< > encounter" with the ENCOUNTER row drawn, else nothing. */
export function startKeyStepHint(picker: boolean): string | null {
  const step = startStep(picker);
  return step ? `${step.keyNames} ${step.word}` : null;
}

/** Which glyph family a hint is drawn in: keyboard caps and mouse buttons, DualSense (ps) or Xbox (xb). */
export type GlyphFamily = 'keyboard' | 'ps' | 'xb';
export type PadFamily = Exclude<GlyphFamily, 'keyboard'>;

/** The glyph family for a connected pad: Xbox when its id says so, DualSense otherwise. */
export function padFamily(id: string): PadFamily {
  return /xbox|xinput/i.test(id) ? 'xb' : 'ps';
}

/**
 * The two buttons of one binding of which a pad hint draws only its family's (GAME DESIGN, Controls → "The
 * inventory's button on a pad", ruled 2026-12-27, #573; #575): the `inventory` binding is the Touchpad and Select
 * (button 8: View on an Xbox pad, Create on a DualSense) on every preset, and both work on every pad, but a hint names
 * the one the player knows: per family, the one it draws and the one it drops.
 */
const FAMILY_PAIR: Readonly<Record<PadFamily, { draws: string; drops: string }>> = {
  ps: { draws: 'Touchpad', drops: 'Select' },
  xb: { draws: 'Select', drops: 'Touchpad' },
};

/**
 * The binding names a hint draws in a family: `labels` as given, except that where they hold both the Touchpad and
 * Select the DualSense family keeps only the Touchpad and the Xbox family only Select (its View glyph), so an Xbox pad
 * never shows the word TOUCHPAD. A binding that holds only one of the two is drawn as bound; the keyboard's labels are
 * never changed. The one copy of the rule: `hintFrom` and `hintItems` (every drawn hint and every width measured for
 * one) go through it. What a press does is never read from here (`buttonsFor`).
 */
export function familyLabels(labels: readonly string[], family: GlyphFamily): string[] {
  if (family === 'keyboard') return [...labels];
  const { draws, drops } = FAMILY_PAIR[family];
  return labels.includes(draws) && labels.includes(drops) ? labels.filter((l) => l !== drops) : [...labels];
}

/** Where the HUD's hints come from: the keyboard, or a pad preset drawn in the pad's family. */
export type HintSource = 'keyboard' | { preset: ControlPreset; family: PadFamily };

/** One action's hint: the binding names to show and the family to draw them in. */
export interface Hint {
  labels: string[];
  family: GlyphFamily;
}

export function presetById(id: string): ControlPreset {
  return (
    PRESETS.find((p) => p.id === id) ??
    PRESETS.find((p) => p.id === DEFAULT_PRESET_ID) ??
    (PRESETS[0] as ControlPreset)
  );
}

/**
 * The glyph names bound to an action in a preset: those that fire in
 * `context`, or every one in any context when no context is given (a binding
 * may list alternates; none for keyboard-only actions).
 */
export function glyphsFor(preset: ControlPreset, action: ControlAction, context?: BindingContext): string[] {
  const table: Readonly<Record<string, ControlBinding>> = preset.bindings;
  const b = table[action];
  return context === undefined ? bindingKeysAll(b) : bindingKeys(b, context);
}

/** Standard-mapping button indexes that fire an action in a context. Unknown glyphs are ignored. */
export function buttonsFor(preset: ControlPreset, action: ControlAction, context: BindingContext): number[] {
  return glyphsFor(preset, action, context)
    .map((g) => GLYPH_BUTTON[g])
    .filter((i): i is number => i !== undefined);
}

/** Text label for an action's binding ("R2", "L1/Cross"), in a context or across both. */
export function hintFor(preset: ControlPreset, action: ControlAction, context?: BindingContext): string {
  return glyphsFor(preset, action, context).join('/');
}

/** Text hints for every action, from the gamepad preset or the keyboard. */
export function hints(source: 'keyboard' | ControlPreset, context?: BindingContext): Record<ControlAction, string> {
  const out = {} as Record<ControlAction, string>;
  for (const action of Object.keys(KEYBOARD) as ControlAction[])
    out[action] = source === 'keyboard' ? keyboardKeys(action, context).join('/') : hintFor(source, action, context);
  return out;
}

/**
 * An action's hint (binding names + glyph family) for a hint source, in a context or across both. A pad's hint holds
 * the names its family draws (`familyLabels`).
 */
export function hintFrom(source: HintSource, action: ControlAction, context?: BindingContext): Hint {
  if (source === 'keyboard') return { labels: keyboardKeys(action, context), family: 'keyboard' };
  return { labels: familyLabels(glyphsFor(source.preset, action, context), source.family), family: source.family };
}

/** Signed smallest difference between two angles in radians. */
function angleDelta(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** An enemy the soft lock may snap to: its offset from the player (world px) and its sim id. */
export interface LockCandidate {
  dx: number;
  dy: number;
  id?: number;
}

/**
 * Soft lock: with no direct aim, aim where you walk, snapped to the nearest
 * enemy within `maxDeg` of that direction. `enemies` are offsets from the
 * player (world px). Returns the aim angle in radians and the enemy snapped
 * to (null when the aim is just the move direction).
 */
export function softLockPick<E extends LockCandidate>(
  moveAngle: number,
  enemies: readonly E[],
  maxDeg: number,
): { angle: number; target: E | null } {
  const max = (maxDeg * Math.PI) / 180;
  let best: { angle: number; dist: number; target: E } | null = null;
  for (const e of enemies) {
    const dist = Math.hypot(e.dx, e.dy);
    if (dist === 0) continue;
    const angle = Math.atan2(e.dy, e.dx);
    if (Math.abs(angleDelta(angle, moveAngle)) > max) continue;
    if (!best || dist < best.dist) best = { angle, dist, target: e };
  }
  return best ? { angle: best.angle, target: best.target } : { angle: moveAngle, target: null };
}

/** The soft-locked aim angle alone (see softLockPick). */
export function softLock(moveAngle: number, enemies: readonly LockCandidate[], maxDeg: number): number {
  return softLockPick(moveAngle, enemies, maxDeg).angle;
}

/** Radians from a sim angle (1/4096 turn). */
export const simToRadians = (a: number): number => (a / TURN) * Math.PI * 2;
