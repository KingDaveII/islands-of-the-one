import Phaser from 'phaser';
import type { ControlAction } from '@iot/shared';
import type { Tuning } from '@iot/sim';
import { accountStore, api } from '../api.js';
import { deviceStore } from '../game/activeDevice.js';
import { controlsStore } from '../game/controlsStore.js';
import {
  buttonsFor,
  glyphsFor,
  MENU_BUTTONS,
  padEdges,
  padEdgeState,
  startKeyPress,
  startKeyStepHint,
  startPadPress,
  startPadStepHint,
  type PadFamily,
  type StartPadPress,
} from '../game/gamepad.js';
import { eventKeyFor, keyboardBinding } from '../game/keyboard.js';
import { parseSeed, randomSeed } from '../game/seed.js';
import { guardStartPress, StartGuard } from '../game/startGuard.js';
import { isRefusal, isUncounted, serverRuns, type StartRefusal } from '../game/serverRun.js';
import { displayable } from '../game/drawable.js';
import { encounterRowLayout, hintPanelCentre } from '../game/encounterRow.js';
import { choose, currentEncounter, encounterField, encounterLabel, encounterPicker, startTuning, stepEncounter } from '../game/encounter.js';
import { startWeapon } from '../game/rackView.js';
import { tuningStore } from '../game/tuningStore.js';
import { Palette } from '../palette.js';
import { GLYPH_SIZE } from '../render/glyphCells.js';
import { glyphs, HintRow, word, type HintItem } from '../render/hint.js';
import { button } from '../render/button.js';
import { menuCursor, menuGlyph, padFamilyNow } from '../render/menus.js';
import { groundShadow } from '../render/pixels.js';
import { preloadSheets, registerSheetFrames } from '../render/sheets.js';
import { body, label, place, preloadFonts, registerFonts, type Text } from '../render/text.js';
import { panel } from '../render/ui.js';
import { drawKindled } from '../render/world.js';
import { buildLabel } from '../ui/buildLabel.js';
import type { GameData } from './GameScene.js';
import { UI_H, UI_W } from '../game/view.js';
import { menuCamera } from '../render/cameras.js';

const MAX_SEED_LEN = 16;
/** The run's weapon, where the picker stood (M2 Task 8: the rack decides): the name, and LORE's line under it. */
const WEAPON_Y = 62;
const WEAPON_H = 40;
/** The hint panel over the shore strip: centered right of the Kindled, two 12 px rows on a 14 px pitch. */
const HINT_PANEL_CX = 282;
const HINT_PANEL_Y = UI_H - 40;
const HINT_PANEL_PAD = 6;

/**
 * Start screen: the holding (the main action), or a run (START RUN, the
 * secondary entry until boats give the holding its landing) with the weapon
 * the rack decides (M2 Task 8, docs/design/holding.md "The weapon rack"):
 * `rack.chosen` from a holding answer fetched when the screen opens, its
 * name where the weapon picker stood with LORE's "Taken from your weapon
 * rack." under it; without an answer (the server is down) the roster's first
 * weapon that can fight, and the line says nothing. Keep or type a seed. The
 * signed-in Kindled shows top right, with the log-out button (Esc, Circle).
 * The ENCOUNTER row (EF-6, the picker) names the encounter START RUN plays
 * (tuning.json `run.encounters`, `cave` first); NEXT steps through them, and
 * so do the pad's D-pad and the arrow keys (right as NEXT, left back; while
 * the pad is the device its glyphs flank NEXT, the left one on its left and
 * the right one on its right, so the place says the direction, #316, #350,
 * #351). It is a development and testing
 * tool (#330): drawn only once the server has said its picker is on, signed
 * in or not; otherwise START RUN plays the default encounter and the D-pad
 * and the arrows do nothing; the hint lines say which (`startPadStepHint`,
 * `startKeyStepHint`). A start the server refuses keeps the screen, with the
 * server's line under the weapon's name, and no run plays (#351); only a
 * start the server never answered plays on its own. START RUN by press (Shift+Enter, the pad's Start /
 * Options) and LOG OUT by press (Esc, Circle) do nothing for
 * `ui.startGuardMs` after the screen opens (`StartGuard`, #310, #343); the
 * buttons themselves are never guarded.
 */
export class StartScene extends Phaser.Scene {
  seedText = '';
  /** A run start is with the server: the screen waits for it and takes no second one. */
  private starting = false;
  weapon = 'hookblade';
  /** The line under the weapon's name: LORE's when it came from the rack, else nothing (playtests read it). */
  weaponLine: string | null = null;
  /** The server's line for the last START RUN it refused, as shown under the weapon's name; null before one (playtests read it). */
  startRefusal: string | null = null;
  private field!: Text;
  private caret!: Phaser.GameObjects.Rectangle;
  private weaponName!: Text;
  private weaponNote!: Text;
  /** The ENCOUNTER row's name; null while the row isn't drawn (the server's picker is off, or hasn't answered). */
  private encounterName: Text | null = null;
  /**
   * The D-pad glyphs flanking NEXT (`left` on its left, `right` on its right: `encounterRowLayout`), shown while the
   * pad is the device (#316, #350); null with the row.
   */
  private encounterHint: { left: HintRow; right: HintRow } | null = null;
  /** NEXT's left edge and width (UI px); null with the row. */
  private encounterNext: { x: number; width: number } | null = null;
  /** The row's other objects (the word ENCOUNTER, NEXT), kept to take the row away when the picker turns off (#351). */
  private encounterParts: Phaser.GameObjects.GameObject[] = [];
  private alive = false;
  private pad = { prev: [] as boolean[] };
  /**
   * START RUN and LOG OUT by press wait out a guard after arriving (#310, #343): a double-tap of the Options, Esc or
   * Circle that left the holding never starts a run or logs out.
   */
  private readonly guard = new StartGuard();
  /** The two hint lines (the active device's bindings, then the menu keys) and the pad family they are drawn in. */
  private hintRows: HintRow[] = [];
  /** The plain panel behind the hint lines (the ink needs ui-panel under it, not the pale floor). */
  private hintPanel!: Phaser.GameObjects.Graphics;
  private padFamily: PadFamily = 'ps';
  private loggingOut = false;

  constructor() {
    super('start');
  }

  preload(): void {
    preloadSheets(this);
    preloadFonts(this);
  }

  create(): void {
    this.starting = false;
    this.startRefusal = null;
    registerSheetFrames(this);
    registerFonts(this);
    this.cameras.main.setBackgroundColor(Palette.hollow);
    menuCamera(this);
    this.seedText = String(randomSeed());
    this.pad = padEdgeState();
    this.guard.arrive(performance.now());
    this.loggingOut = false;
    this.alive = true;
    const t: Tuning = tuningStore.get();
    const cx = UI_W / 2;

    const bg = this.add.graphics();
    bg.fillStyle(Palette.floor, 1).fillRect(0, UI_H - 34, UI_W, 34);
    bg.fillStyle(Palette.floorEdge, 1);
    for (let x = 0; x < UI_W; x++) if (x % 2 === 0) bg.fillRect(x, UI_H - 34, 1, 1);
    bg.fillRect(0, UI_H - 35, UI_W, 1);

    place(label(this, 0, 0, 'ISLANDS OF THE ONE', Palette.uiInk, 24), cx, 10, 0.5);
    place(label(this, 0, 0, 'M1 COMBAT PROTOTYPE', Palette.uiInkMuted), cx, 36, 0.5);

    // Who is signed in, and the way out.
    const me = accountStore.current;
    if (me) {
      const who = me.kindled ? `${me.kindled.name} (${me.account.username})` : me.account.username;
      place(body(this, 0, 0, displayable(who), Palette.uiInkMuted), UI_W - 6, 36, 1);
    }
    const logout = button(this, 0, 4, 'LOG OUT', false, () => {
      this.logOut();
    });
    logout.container.setX(UI_W - 6 - logout.width);

    // The run's weapon (M2 Task 8): the rack decides. The roster's fallback shows until the holding answers.
    const fallback = startWeapon(null, t);
    this.weaponName = label(this, 0, 0, fallback.name.toUpperCase(), Palette.uiInk);
    this.weaponNote = body(this, 0, 0, '', Palette.uiInkMuted);
    place(this.weaponName, cx, WEAPON_Y + 10, 0.5);
    place(this.weaponNote, cx, WEAPON_Y + 24, 0.5);
    this.setWeapon(fallback);
    void api.holding().then((res) => {
      if (!this.alive) return;
      this.setWeapon(startWeapon(res.ok ? res.value : null, tuningStore.get()));
    });

    // Seed.
    const seedY = WEAPON_Y + WEAPON_H + 10;
    place(label(this, 0, 0, 'SEED', Palette.uiInk), cx - 120, seedY + 4);
    const g = this.add.graphics();
    panel(g, cx - 84, seedY, 128, 16, { plain: true });
    this.field = label(this, cx - 79, seedY + 4, '', Palette.spark);
    this.caret = this.add.rectangle(0, seedY + 4, 1, 8, Palette.spark).setOrigin(0, 0);
    this.tweens.add({ targets: this.caret, alpha: 0, duration: 400, yoyo: true, repeat: -1 });
    button(this, cx + 50, seedY, 'NEW SEED', false, () => {
      this.seedText = String(randomSeed());
    });

    // The main action is the holding (M2 Task 3b); the run stays as a secondary entry until boats reach
    // encounters (signed in the server starts and settles it, docs/design/inventory.md "Runs").
    const holding = button(this, 0, seedY + 26, 'HOLDING', true, () => {
      this.startHolding();
    });
    holding.container.setX(Math.round(cx - holding.width / 2));
    this.tweens.add({ targets: holding.container, alpha: 0.75, duration: 700, yoyo: true, repeat: -1 });
    button(this, Math.round(cx + holding.width / 2) + 10, seedY + 26, 'START RUN', false, () => {
      this.startRun();
    });
    const inventory = button(this, 0, seedY + 26, 'INVENTORY', false, () => {
      this.scene.start('inventory');
    });
    inventory.container.setX(Math.round(cx - holding.width / 2) - 10 - inventory.width);
    const controls = button(this, 0, seedY + 46, 'CONTROLS', false, () => {
      this.scene.start('controls');
    });
    controls.container.setX(Math.round(cx - controls.width / 2));

    // The encounter picker (EF-6): what START RUN plays, laid out as the seed row. The choice is the tuning's.
    // Drawn only when the server says its picker is on (#330): the row is not made at all until then.
    this.encounterName = null;
    this.encounterHint = null;
    this.encounterNext = null;
    this.encounterParts = [];
    const encounterY = seedY + 66;
    void encounterPicker.ask().then(() => {
      if (!this.alive || this.encounterName || !encounterPicker.on()) return;
      const title = place(label(this, 0, 0, 'ENCOUNTER', Palette.uiInk), cx - 86, encounterY + 4, 1);
      const next = button(this, cx + 50, encounterY, 'NEXT', false, () => {
        this.stepEncounter(1);
      });
      const row = encounterRowLayout(cx, next.width, GLYPH_SIZE);
      this.encounterName = label(this, row.nameX, encounterY + 4, '', Palette.uiInk);
      // The pad's way to the row (#316): the D-pad, its glyphs flanking NEXT while the pad is the device (#350).
      const glyph = (x: number): HintRow =>
        new HintRow(this, { tint: Palette.uiInk, wordColor: Palette.uiInkMuted }).place(x, encounterY + 2, 0);
      this.encounterHint = { left: glyph(row.leftGlyphX), right: glyph(row.rightGlyphX) };
      this.encounterNext = { x: row.nextX, width: next.width };
      this.encounterParts = [title, next.container];
      this.syncHints();
    });

    // The build, bottom right, in the band between the buttons and the hint panel.
    buildLabel(this, HINT_PANEL_Y - 2);

    // Mood: the Kindled facing a Husk at the shore.
    const mood = this.add.graphics();
    groundShadow(mood, 60, UI_H - 22, 5, 2);
    drawKindled(mood, 60, UI_H - 27, 2);

    // Key hints as controller glyphs, for the active device (keyboard+mouse or the pad preset in
    // the connected pad's family); they switch live with the device.
    this.padFamily = padFamilyNow();
    this.hintPanel = this.add.graphics();
    this.hintRows = [0, 1].map(
      () => new HintRow(this, { tint: Palette.uiInk, wordColor: Palette.uiInkMuted }),
    );
    this.syncHints();
    const offDevice = deviceStore.subscribe(() => {
      this.syncHints();
    });
    const offPreset = controlsStore.subscribe(() => {
      this.syncHints();
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      offDevice();
      offPreset();
    });

    // Text entry reads DOM key events directly (Phaser's key queue is for game controls).
    const controlsKey = eventKeyFor(keyboardBinding('controls')).toLowerCase();
    const inventoryKey = eventKeyFor(keyboardBinding('inventory')).toLowerCase();
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Enter') {
        if (e.shiftKey) this.press('run');
        else this.startHolding();
      }
      else if (e.key === 'Escape') this.press('logout');
      // The arrows step the ENCOUNTER row while it is drawn, and do nothing otherwise (#351).
      else if (e.key.startsWith('Arrow')) this.press(startKeyPress(e.key, this.encounterName !== null));
      else if (e.key.toLowerCase() === controlsKey) this.scene.start('controls');
      else if (e.key.toLowerCase() === inventoryKey) this.scene.start('inventory');
      else if (e.key === 'Backspace') this.seedText = this.seedText.slice(0, -1);
      else if (/^[a-z0-9]$/i.test(e.key) && this.seedText.length < MAX_SEED_LEN)
        this.seedText += e.key.toUpperCase();
    };
    window.addEventListener('keydown', onKey);
    const onPaste = (e: ClipboardEvent) => {
      const text = (e.clipboardData?.getData('text') ?? '')
        .replace(/[^a-z0-9]/gi, '')
        .toUpperCase();
      if (text) this.seedText = text.slice(0, MAX_SEED_LEN);
    };
    window.addEventListener('paste', onPaste);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.alive = false;
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('paste', onPaste);
    });
  }

  /** The hint lines for the active device: its bindings, then the menu keys. */
  private hintLines(): HintItem[][] {
    // On touch the key and pad lines hide: every action here is a button (M2 Task 10).
    if (deviceStore.get() === 'touch') return [[], []];
    // What Left/Right do here follows the ENCOUNTER row, as the presses do (`startPadPress`, `startKeyPress`).
    const picker = this.encounterName !== null;
    if (deviceStore.get() === 'gamepad') {
      const pad = controlsStore.get();
      const padKey = (action: ControlAction): HintItem[] =>
        glyphs(glyphsFor(pad, action), this.padFamily);
      const menu = (index: number): HintItem[] => glyphs([menuGlyph(index)], this.padFamily);
      const step = startPadStepHint(pad, picker);
      return [
        [
          word(`${pad.name}:`),
          ...padKey('light'),
          word('light  ·  hold'),
          ...padKey('heavy'),
          word('Hook-thrust  ·'),
          ...padKey('dodge'),
          word('dodge  ·'),
          ...padKey('ability1'),
          word('Haul  ·'),
          // Left/Right: the ENCOUNTER row while it is drawn, else the run's items (#351).
          ...glyphs(step.glyphs, this.padFamily),
          word(`${step.word}  ·`),
          word(pad.aim === 'left-stick' ? 'aim follows movement' : 'right stick aims'),
        ],
        [
          ...menu(MENU_BUTTONS.confirm[0]),
          word('holding  ·'),
          ...MENU_BUTTONS.confirm.slice(1).flatMap((b) => menu(b)),
          word('run  ·'),
          ...menu(MENU_BUTTONS.controls),
          word('controls  ·'),
          ...menu(MENU_BUTTONS.inventory),
          ...padKey('inventory'),
          word('inventory  ·'),
          ...menu(MENU_BUTTONS.back),
          word('log out'),
        ],
      ];
    }
    const key = (action: ControlAction): HintItem[] =>
      glyphs([keyboardBinding(action)], 'keyboard');
    const arrows = startKeyStepHint(picker);
    return [
      [
        ...glyphs(['W', 'A', 'S', 'D'], 'keyboard'),
        word('move  ·'),
        ...glyphs(['Mouse'], 'keyboard'),
        word('aim  ·'),
        ...key('light'),
        word('light  ·  hold'),
        ...key('heavy'),
        word('Hook-thrust  ·'),
        ...key('dodge'),
        word('dodge  ·'),
        ...key('ability1'),
        word('Haul  ·'),
        ...key('item1'),
        ...key('item2'),
        word('items'),
      ],
      [
        ...glyphs(['Enter'], 'keyboard'),
        word(`holding  ·  Shift+Enter run  ·${arrows === null ? '' : `  ${arrows}  ·`}`),
        ...key('controls'),
        word('controls  ·'),
        ...key('inventory'),
        word('inventory  ·'),
        ...key('tuning'),
        word('tuning  ·'),
        ...key('debug'),
        word('debug  ·'),
        ...glyphs(['Esc'], 'keyboard'),
        word('log out'),
      ],
    ];
  }

  /**
   * Rebuild the hint lines for the device in use, on a plain panel sized to
   * them over the shore strip (the Kindled stands beside it), and set the
   * cursor to match.
   */
  private syncHints(): void {
    const lines = this.hintLines();
    lines.forEach((items, i) => this.hintRows[i]?.setItems(items));
    // Centred right of the Kindled, and never off the screen's right edge (#351).
    const cx = hintPanelCentre(HINT_PANEL_CX, Math.max(...this.hintRows.map((r) => r.width)) + 2 * HINT_PANEL_PAD, UI_W);
    this.hintRows.forEach((row, i) => row.place(cx, HINT_PANEL_Y + HINT_PANEL_PAD + i * 14, 0.5));
    const dpad = (index: number): HintItem[] =>
      deviceStore.get() === 'gamepad' ? glyphs([menuGlyph(index)], this.padFamily) : [];
    this.encounterHint?.left.setItems(dpad(MENU_BUTTONS.left));
    this.encounterHint?.right.setItems(dpad(MENU_BUTTONS.right));
    const w = Math.max(...this.hintRows.map((r) => r.width)) + 2 * HINT_PANEL_PAD;
    this.hintPanel.clear();
    if (w <= 2 * HINT_PANEL_PAD) {
      menuCursor(this);
      return;
    }
    panel(this.hintPanel, Math.round(cx - w / 2), HINT_PANEL_Y, w, 2 * HINT_PANEL_PAD + 26, {
      plain: true,
    });
    menuCursor(this);
  }

  /** The weapon START RUN takes, and what the screen says about it: its name, and LORE's line when it came from the rack. */
  private setWeapon(w: ReturnType<typeof startWeapon>): void {
    this.weapon = w.weapon;
    this.weaponLine = w.line;
    this.weaponName.setText(w.name.toUpperCase());
    this.weaponNote.setText(w.line ?? '');
    const cx = UI_W / 2;
    place(this.weaponName, cx, WEAPON_Y + 10, 0.5);
    place(this.weaponNote, cx, WEAPON_Y + 24, 0.5);
  }

  /** End the session on the server and go back to the account screen. */
  logOut(): void {
    if (this.loggingOut) return;
    this.loggingOut = true;
    void api.logout().then(() => {
      accountStore.current = null;
      this.scene.start('account');
    });
  }

  /** The encounter START RUN plays, as the ENCOUNTER row has it; null while the row isn't drawn (playtests read it). */
  get encounter(): string | null {
    return this.encounterName ? currentEncounter(tuningStore.get()) : null;
  }

  /**
   * The ENCOUNTER row as drawn, left to right (UI px, each part's left edge and width; playtests and the shots read
   * it): the name, the left D-pad glyph, NEXT, the right D-pad glyph. A glyph is null while it isn't drawn (the device
   * is not the pad); the whole is null while the row isn't drawn.
   */
  get encounterRow(): Record<'name' | 'next', { x: number; width: number }> & Record<'left' | 'right', { x: number; width: number } | null> & { y: number } | null {
    const { encounterName: name, encounterHint: hint, encounterNext: next } = this;
    if (!name || !hint || !next) return null;
    const drawn = (r: HintRow): { x: number; width: number } | null => (r.width > 0 ? { x: r.container.x, width: r.width } : null);
    return { name: { x: name.x, width: Math.round(name.width) }, left: drawn(hint.left), next, right: drawn(hint.right), y: name.y - 4 };
  }

  /**
   * Step the ENCOUNTER row: 1 is NEXT (its button, the D-pad right), -1 the one before (the D-pad left). Never
   * guarded on arrival (#316): it starts nothing, shows at once and the other direction undoes it.
   */
  private stepEncounter(by: 1 | -1): void {
    if (!this.encounterName) return;
    const t = tuningStore.get();
    tuningStore.set(choose(t, stepEncounter(t, by)));
  }

  /** The holding: the Kindled's home Shard (docs/design/holding.md). */
  startHolding(): void {
    this.scene.start('holding');
  }

  /**
   * One press from a key or the pad. START RUN (Shift+Enter, Start / Options) and LOG OUT (Esc, Circle) are dropped
   * while the arrival guard runs, never queued (#310, #343); the rest is never guarded. The buttons' clicks and taps
   * call `startRun` and `logOut` themselves, unguarded.
   */
  private press(pressed: StartPadPress): void {
    const press = guardStartPress(pressed, this.guard, performance.now());
    if (press === 'holding') this.startHolding();
    else if (press === 'run') this.startRun();
    else if (press === 'controls') this.scene.start('controls');
    else if (press === 'inventory') this.scene.start('inventory');
    else if (press === 'logout') this.logOut();
    else if (press === 'encounter-next') this.stepEncounter(1);
    else if (press === 'encounter-prev') this.stepEncounter(-1);
  }

  startRun(): void {
    if (this.starting) return;
    this.starting = true;
    const seed = parseSeed(this.seedText || '0');
    const weapon = this.weapon;
    // The run plays the tuning's encounter; the server records it and replays the same one (EF-6). The default is
    // not sent: the server plays it for an absent one, and an older server's guard still takes that start. With the
    // server's picker off (#330) the run plays the default, whatever the tuning held, and nothing is sent.
    const begin = encounterPicker.ask().then(() => {
      const picker = encounterPicker.on();
      const tuning = startTuning(tuningStore.get(), picker);
      if (tuning !== tuningStore.get()) tuningStore.set(tuning);
      // The server starts the run first: it fills the consumable slots from the pack (docs/design/inventory.md "Runs").
      return serverRuns.begin({ seed, weapon, ...encounterField(tuning, picker) });
    });
    void begin.then((serverRun) => {
      if (!this.scene.isActive()) return;
      // The server answered with a refusal (the rack's, the picker turned off under this page, the limit): the screen
      // stays with its line and no run plays (#351).
      if (isRefusal(serverRun)) {
        this.refuseStart(serverRun);
        return;
      }
      // The server never answered (unreachable): the run plays on its own, and its results screen says why it was not
      // counted (#333). Signed out there is no server run either, and nothing to say.
      const data: GameData = isUncounted(serverRun) ? { seed, weapon, notCounted: serverRun.uncounted } : serverRun ? { seed, weapon, serverRun } : { seed, weapon };
      this.scene.start('game', data);
    });
  }

  /**
   * The server refused the start (#272, #351): the screen stays and shows the server's line where LORE's "Taken from
   * your weapon rack." stood until then. A rack refusal reads the rack again first, so the next START RUN takes the
   * weapon taken. The picker is asked again (a no-op unless the refusal made its answer stale, `pickerStale`): off,
   * the ENCOUNTER row goes, and the next START RUN plays the default encounter.
   */
  private refuseStart(refusal: StartRefusal): void {
    const rack = refusal.rack
      ? api.holding().then((res) => {
          if (this.alive) this.setWeapon(startWeapon(res.ok ? res.value : null, tuningStore.get()));
        })
      : Promise.resolve();
    void Promise.all([rack, encounterPicker.ask()]).then(() => {
      if (!this.alive) return;
      if (!encounterPicker.on()) this.dropEncounterRow();
      this.startRefusal = refusal.refused;
      this.weaponNote.setText(displayable(refusal.refused));
      place(this.weaponNote, UI_W / 2, WEAPON_Y + 24, 0.5);
      this.starting = false;
    });
  }

  /** Take the ENCOUNTER row away (the server's picker turned off under this page, #333, #351); the hint lines follow. */
  private dropEncounterRow(): void {
    if (!this.encounterName) return;
    this.encounterName.destroy();
    this.encounterHint?.left.destroy();
    this.encounterHint?.right.destroy();
    for (const part of this.encounterParts) part.destroy(true);
    this.encounterName = null;
    this.encounterHint = null;
    this.encounterNext = null;
    this.encounterParts = [];
    this.syncHints();
  }

  override update(): void {
    const family = padFamilyNow();
    if (family !== this.padFamily) {
      this.padFamily = family;
      this.syncHints();
    }
    this.field.setText(this.seedText);
    this.encounterName?.setText(displayable(encounterLabel(currentEncounter(tuningStore.get()))));
    this.caret.setX(Math.round(this.field.x + this.field.width + 1));
    this.press(
      startPadPress(padEdges(this.pad), buttonsFor(controlsStore.get(), 'inventory', 'calm'), this.encounterName !== null),
    );
  }
}
