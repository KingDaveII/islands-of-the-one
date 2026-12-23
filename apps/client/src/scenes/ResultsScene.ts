import Phaser from 'phaser';
import { deviceStore } from '../game/activeDevice.js';
import { MENU_BUTTONS, padEdges } from '../game/gamepad.js';
import { formatTime } from '../game/seed.js';
import { Palette } from '../palette.js';
import { continueHint, menuCursor, padFamilyNow } from '../render/menus.js';
import { HintRow } from '../render/hint.js';
import { preloadSheets, registerSheetFrames } from '../render/sheets.js';
import { body, label, place, preloadFonts, registerFonts } from '../render/text.js';
import { notCountedLine, rationLine, rationLineDrop, serverRuns } from '../game/serverRun.js';
import { panel } from '../render/ui.js';
import type { ResultsData } from './GameScene.js';
import { UI_H, UI_W } from '../game/view.js';
import { menuCamera } from '../render/cameras.js';

export class ResultsScene extends Phaser.Scene {
  private data_!: ResultsData;
  private pad = { prev: [] as boolean[] };
  private ready = 0;
  private hint!: HintRow;

  constructor() {
    super('results');
  }

  init(data: ResultsData): void {
    this.data_ = data;
    this.pad = { prev: [] };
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
    const { results: r, seed, weapon, rooms } = this.data_;
    const cleared = r.status === 'cleared';
    const cx = UI_W / 2;
    place(label(this, 0, 0, cleared ? 'SHARD CLEARED' : 'YOU FELL', cleared ? Palette.spark : Palette.healthLoss, 16), cx, 30, 0.5);
    place(label(this, 0, 0, `SEED ${seed} · ${weapon.toUpperCase()}`, Palette.uiInkMuted), cx, 52, 0.5);

    const rows: [string, string, number][] = [
      ['TIME', formatTime(r.ticks), Palette.uiInk],
      ['ROOMS', rooms === undefined ? `${r.roomsCleared}` : `${r.roomsCleared}/${rooms}`, Palette.uiInk],
      ['KILLS', `${r.kills}`, Palette.uiInk],
      ['PERFECT DODGES', `${r.perfectDodges}`, Palette.spark],
      ['SPARKGLASS FOUND', `${r.sparkglassCollected}`, Palette.spark],
      [cleared ? 'SPARKGLASS KEPT (100%)' : 'SPARKGLASS KEPT (50%)', `${r.sparkglassKept}`, Palette.spark],
    ];
    // Glass gone with a thief that got away, or still in a thief's hand at the end (UN-1, #487): shown only when
    // there is some, between found and kept. FOUND counts it (#460), so the three rows add up: KEPT is FOUND minus
    // STOLEN on a clear, half of that on a death.
    if (r.sparkglassStolen) rows.splice(5, 0, ['SPARKGLASS STOLEN', `${r.sparkglassStolen}`, Palette.healthLoss]);
    const g = this.add.graphics();
    panel(g, cx - 128, 68, 256, rows.length * 14 + 16);
    rows.forEach(([name, value, color], i) => {
      const y = 78 + i * 14;
      place(label(this, 0, 0, name, Palette.uiInk), cx - 114, y);
      place(label(this, 0, 0, value, color), cx + 114, y, 1);
    });
    // The continue hint follows the active device: Enter or a click, or Cross on the pad.
    this.hint = new HintRow(this, { tint: Palette.uiInk, wordColor: Palette.uiInk });
    this.tweens.add({ targets: this.hint.container, alpha: 0.3, duration: 600, yoyo: true, repeat: -1 });
    const sync = (): void => {
      this.hint.setItems(continueHint(deviceStore.get(), padFamilyNow())).place(cx, UI_H - 36, 0.5);
      menuCursor(this);
    };
    sync();
    const off = deviceStore.subscribe(sync);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, off);

    this.ready = this.time.now + 500;
    const back = () => {
      if (this.time.now < this.ready) return;
      this.scene.start('start');
    };
    this.input.keyboard?.on('keydown-ENTER', back);
    this.input.keyboard?.on('keydown-SPACE', back);
    this.input.on('pointerdown', back);
    // Under the panel, once the server answers: the Rations line (only when something moved), or the refusal of the
    // run's end (too fast, the limit, unreachable). A run whose start the server refused has no server run: its line
    // is there from the first frame (#333).
    const runId = this.data_.runId;
    const belowY = 78 + rows.length * 14 + 14;
    const notCounted = (reason: string): void => {
      place(body(this, 0, 0, notCountedLine(reason), Palette.healthLoss, 256), cx, belowY, 0.5);
    };
    if (!runId && this.data_.notCounted !== undefined) notCounted(this.data_.notCounted);
    let answered = false;
    this.events.on(Phaser.Scenes.Events.UPDATE, () => {
      if (runId && !answered) {
        const settle = serverRuns.settle(runId);
        const refusal = serverRuns.refusal(runId);
        if (settle) {
          answered = true;
          const line = rationLine(settle.items);
          if (line) {
            place(label(this, 0, 0, 'RATIONS', Palette.uiInk), cx - 114, belowY);
            // A line too wide to leave the label its air goes to its own row below, whole (readability.md §4, #372).
            const value = label(this, 0, 0, line, Palette.spark);
            place(value, cx + 114, belowY + rationLineDrop(value.width), 1);
          }
        } else if (refusal) {
          answered = true;
          notCounted(refusal);
        }
      }
      const edges = padEdges(this.pad);
      if (MENU_BUTTONS.confirm.some((b) => edges.includes(b))) back();
    });
  }
}
