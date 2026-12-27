import Phaser from 'phaser';
import { deviceStore } from '../game/activeDevice.js';
import { controlsStore } from '../game/controlsStore.js';
import { hintFrom, MENU_BUTTONS, padEdges, type PadFamily } from '../game/gamepad.js';
import { keyboardBinding, keyCodeFor } from '../game/keyboard.js';
import { Palette } from '../palette.js';
import { CONTROLS_DIVIDER_Y, CONTROLS_LAYOUT, CONTROLS_ROWS, controlsPadHint, controlsRowAt, TOUCH_COLUMN } from '../render/controlsScreen.js';
import { glyphs, HintRow, word, type HintItem } from '../render/hint.js';
import { menuCursor, menuGlyph, padFamilyNow, touchBackButton } from '../render/menus.js';
import { preloadSheets, registerSheetFrames, TOUCH_GLYPH_TEXTURE } from '../render/sheets.js';
import { body, label, place, preloadFonts, registerFonts, type Text } from '../render/text.js';
import { divider, panel } from '../render/ui.js';
import { UI_H, UI_W } from '../game/view.js';
import { menuCamera } from '../render/cameras.js';

/**
 * Controls screen: the gamepad presets from controls.json (left/right or click
 * to switch; the choice is remembered), every binding shown as a 2× controller
 * glyph next to the keyboard/mouse key from the same data; a binding marked
 * per input context shows every key it has, its note says the context. The
 * pad glyphs follow the connected pad's family (DualSense, or Xbox). TURN
 * PIECE's pad cell is build mode's fixed L1 and R1 on every preset (#559).
 * A binding the sheet has no cell for is its word at 1×, never 2× (#572).
 * What is shown and where is render/controlsScreen.ts (pure, tested). The
 * active device's column header is lit and the footer names its own keys;
 * both switch live. Esc or Enter goes back, Circle on the pad, BACK on
 * touch; a third column, Touch, shows the touch controls (M2 Task 10).
 */
export class ControlsScene extends Phaser.Scene {
  private g!: Phaser.GameObjects.Graphics;
  private presetName!: Text;
  private aimNote!: Text;
  private padRows: HintRow[] = [];
  private pad = { prev: [] as boolean[] };
  private family: PadFamily = 'ps';
  private headers: { keys: Text; pad: Text; touch: Text }[] = [];
  private footer!: HintRow;

  constructor() {
    super('controls');
  }

  preload(): void {
    preloadSheets(this);
    preloadFonts(this);
  }

  create(): void {
    registerSheetFrames(this);
    registerFonts(this);
    this.cameras.main.setBackgroundColor(Palette.hollow);
    menuCamera(this);
    const cx = UI_W / 2;
    this.g = this.add.graphics();
    this.padRows = [];
    this.pad = { prev: [] };
    this.headers = [];
    this.family = padFamilyNow();
    place(label(this, 0, 0, 'CONTROLS', Palette.uiInk, 16), cx, 8, 0.5);
    place(label(this, 0, 0, 'GAMEPAD PRESET', Palette.uiInkMuted), cx - 180, 30);
    this.presetName = label(this, 0, 0, '', Palette.spark);
    this.aimNote = body(this, 0, 0, '', Palette.uiInkMuted);
    const left = label(this, 0, 0, '<', Palette.uiInk);
    const right = label(this, 0, 0, '>', Palette.uiInk);
    place(left, cx - 76, 30);
    place(right, cx + 46, 30);
    // A hit area a fingertip finds (the arrows are 5 px wide).
    const arrowHit = (): Phaser.Types.Input.InputConfiguration => ({
      hitArea: new Phaser.Geom.Rectangle(-8, -6, 21, 20),
      hitAreaCallback: (r: Phaser.Geom.Rectangle, x: number, y: number) => Phaser.Geom.Rectangle.Contains(r, x, y),
      useHandCursor: true,
    });
    left.setInteractive(arrowHit()).on('pointerdown', () => {
      controlsStore.cycle(-1);
    });
    right.setInteractive(arrowHit()).on('pointerdown', () => {
      controlsStore.cycle(1);
    });

    const { groupX, headerY, keysX, padX, touchX, glyphScale, wordY } = CONTROLS_LAYOUT;
    for (const gx of groupX) {
      place(label(this, 0, 0, 'ACTION', Palette.uiInkMuted), gx, headerY);
      this.headers.push({
        keys: place(label(this, 0, 0, 'KEYS', Palette.uiInkMuted), gx + keysX, headerY),
        pad: place(label(this, 0, 0, 'PAD', Palette.uiInkMuted), gx + padX, headerY),
        touch: place(label(this, 0, 0, 'TOUCH', Palette.uiInkMuted), gx + touchX, headerY),
      });
    }
    CONTROLS_ROWS.forEach(([action, name, note], i) => {
      const { x: gx, y } = controlsRowAt(i);
      place(label(this, 0, 0, name, Palette.uiInk), gx, y + 2);
      if (note) place(body(this, 0, 0, note, Palette.uiInkMuted), gx, y + 13);
      // A binding with no glyph cell is a word at 1× on the Touch words' line, in the UI ink (ART, #567).
      new HintRow(this, { scale: glyphScale, labelY: wordY }).setHint(hintFrom('keyboard', action)).place(gx + keysX, y);
      const pad = new HintRow(this, { scale: glyphScale, labelY: wordY }).place(gx + padX, y);
      this.padRows.push(pad);
      const touch = TOUCH_COLUMN[action];
      if (touch && 'glyph' in touch) this.add.image(gx + touchX, y + 4, TOUCH_GLYPH_TEXTURE, touch.glyph).setOrigin(0, 0);
      else if (touch) place(label(this, 0, 0, touch.text, Palette.uiInk), gx + touchX, y + wordY);
    });
    this.footer = new HintRow(this, { tint: Palette.uiInk, wordColor: Palette.uiInk });
    this.tweens.add({ targets: this.footer.container, alpha: 0.3, duration: 600, yoyo: true, repeat: -1 });

    const back = () => {
      this.scene.start('start');
    };
    const touchBack = touchBackButton(this, 8, 6, back);
    const menuCode = keyCodeFor(keyboardBinding('menu'));
    if (menuCode !== undefined) this.input.keyboard?.addKey(menuCode, true).on('down', back);
    this.input.keyboard?.on('keydown-ENTER', back);
    this.input.keyboard?.on('keydown-LEFT', () => {
      controlsStore.cycle(-1);
    });
    this.input.keyboard?.on('keydown-RIGHT', () => {
      controlsStore.cycle(1);
    });
    this.sync();
    const offPreset = controlsStore.subscribe(() => {
      this.sync();
    });
    const offDevice = deviceStore.subscribe(() => {
      this.sync();
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      offPreset();
      offDevice();
      touchBack.off();
    });
  }

  /** The footer for the device in use: how to switch presets and go back with it. */
  private footerItems(): HintItem[] {
    // On touch: the arrows are tapped and BACK is the button.
    if (deviceStore.get() === 'touch') return [word('tap  <  >  to switch')];
    if (deviceStore.get() === 'gamepad') {
      const menu = (index: number): HintItem[] => glyphs([menuGlyph(index)], this.family);
      return [...menu(MENU_BUTTONS.left), ...menu(MENU_BUTTONS.right), word('switch  ·'), ...menu(MENU_BUTTONS.back), word('back')];
    }
    return [...glyphs(['Left', 'Right'], 'keyboard'), word('switch  ·'), ...glyphs([keyboardBinding('menu')], 'keyboard'), word('back')];
  }

  private sync(): void {
    const preset = controlsStore.get();
    const cx = UI_W / 2;
    this.g.clear();
    panel(this.g, cx - 66, 26, 108, 16, { plain: true });
    place(this.presetName.setText(preset.name.toUpperCase()), cx - 61, 30);
    place(
      this.aimNote.setText(
        preset.aim === 'left-stick'
          ? 'aim always follows movement'
          : 'right stick aims; centered = soft lock',
      ),
      cx + 58,
      31,
    );
    const left = CONTROLS_LAYOUT.groupX[0];
    divider(this.g, left, CONTROLS_DIVIDER_Y, UI_W - 2 * left);
    CONTROLS_ROWS.forEach(([action], i) => {
      this.padRows[i]?.setHint(controlsPadHint(preset, this.family, action));
    });
    // The active device's column is lit; the footer names its keys; the cursor follows it.
    const device = deviceStore.get();
    for (const h of this.headers) {
      h.keys.setTint(device === 'keyboard' ? Palette.uiFocus : Palette.uiInkMuted);
      h.pad.setTint(device === 'gamepad' ? Palette.uiFocus : Palette.uiInkMuted);
      h.touch.setTint(device === 'touch' ? Palette.uiFocus : Palette.uiInkMuted);
    }
    this.footer.setItems(this.footerItems()).place(cx, UI_H - 16, 0.5);
    menuCursor(this);
  }

  override update(): void {
    const family = padFamilyNow();
    if (family !== this.family) {
      this.family = family;
      this.sync();
    }
    const edges = padEdges(this.pad);
    if (edges.includes(MENU_BUTTONS.left)) controlsStore.cycle(-1);
    if (edges.includes(MENU_BUTTONS.right)) controlsStore.cycle(1);
    if (edges.includes(MENU_BUTTONS.back)) this.scene.start('start');
  }
}
