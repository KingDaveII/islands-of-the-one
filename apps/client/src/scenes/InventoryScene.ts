import Phaser from 'phaser';
import { ApiErrorCode, PACK_SLOTS, type InventoryResponse, type Place } from '@iot/shared';
import { api, STILL_WAITING, unanswered, type Api } from '../api.js';
import { MENU_STICK_PUSH } from '../game/stick.js';
import { WaitingLine, type WaitingPlace } from '../game/waitingLine.js';
import { answerLands, Landing, SceneLife } from '../game/sceneLife.js';
import { packFullToast } from '../game/toastView.js';
import { toastStore } from '../ui/toasts.js';
import { deviceStore } from '../game/activeDevice.js';
import { controlsStore } from '../game/controlsStore.js';
import { tuningStore } from '../game/tuningStore.js';
import {
  buttonsFor,
  connectedPad,
  glyphsFor,
  hintFrom,
  MENU_BUTTONS,
  padEdges,
  padEdgeState,
  type PadFamily,
} from '../game/gamepad.js';
import {
  cellSlot,
  CONSUMABLE_SLOTS,
  cycleSlot,
  defaultSortStorage,
  EMPTY_INVENTORY,
  headerLine,
  headerTotals,
  initials,
  INVENTORY_TABS,
  keyAssign,
  litPane,
  maxScroll,
  moveFocus,
  NO_WORDS_LINE,
  PACK_COLS,
  PACK_ROWS,
  packCells,
  packUsed,
  readSort,
  REFUSAL_LIFE_MS,
  refusalPane,
  refusalRow,
  refusalVisible,
  scrollToShow,
  slotViews,
  SORT_KEY,
  SORTED_LINE,
  storeCells,
  TAB_LABELS,
  toggleAssign,
  tooltipLines,
  wordKindLine,
  wordLine,
  wordRows,
  wordTooltipLines,
  writeSort,
  type Cell,
  type Direction,
  type Focus,
  type InventoryTab,
  type TooltipLines,
  type WordRow,
} from '../game/inventoryView.js';
import { keyboardBinding, keyCodeFor } from '../game/keyboard.js';
import { Palette } from '../palette.js';
import { glyphs, HintRow, word, type HintItem } from '../render/hint.js';
import { loadLetterSheet, plotLetters, type LetterSheet } from '../render/letters.js';
import { menuCursor, menuGlyph, padFamilyNow, touchBackButton } from '../render/menus.js';
import { ITEM_ICON, itemIconImage } from '../render/itemIcon.js';
import { preloadSheets, registerSheetFrames } from '../render/sheets.js';
import { body, label, place, preloadFonts, registerFonts, type Text } from '../render/text.js';
import { divider, ITEM_SLOT, itemSlot, panel } from '../render/ui.js';
import { BUTTON_H, button, type Button } from '../render/button.js';
import { UI_H, UI_W } from '../game/view.js';
import { menuCamera } from '../render/cameras.js';

/** Cells are the kit's slot (render/ui.ts `itemSlot`) at 24 px on a 26 px pitch; a pane is its panel, a title row and its grid. */
const CELL = 24;
const PITCH = 26;
const PANE_PAD = 7;
const GRID_Y = 18;
const PANE_Y = 56;
const PACK_X = 10;
const PACK_W = PANE_PAD * 2 + PACK_COLS * PITCH - (PITCH - CELL);
const STORE_X = PACK_X + PACK_W + 10;
const STORE_COLS = 11;
const STORE_ROWS = PACK_ROWS;
const STORE_W = PANE_PAD * 2 + STORE_COLS * PITCH - (PITCH - CELL);
const PANE_H = GRID_Y + PACK_ROWS * PITCH - (PITCH - CELL) + PANE_PAD;
const HEADER_Y = 28;
const TABS_Y = 42;
/** SORT (#245) sits at the right end of the tab row, over the store's right edge; its "KIND, NAME" line left of it while on. */
const SORT_Y = TABS_Y - Math.floor((BUTTON_H - 8) / 2);
const ITEMS_Y = PANE_Y + PANE_H + 8;
/** The consumable slots (render/ui.ts `itemSlot`, 20 px, as the HUD's); their key glyphs sit centred under them, as the HUD shows its key hints. */
const ITEM_SLOT_X = PACK_X + 44;
const ITEM_SLOT_GAP = 44;
/** The pane header row: the pane's title left; in the store's, the refusal line or the page counter right. */
const HEADER_ROW_Y = PANE_Y + 6;
/** The word ITEMS, and the pack pane's lines level with it, 12 px right of the last item slot (UI x 130, y 197; readability.md §4, #560). */
const ITEMS_LABEL_Y = ITEMS_Y + Math.floor((ITEM_SLOT - 8) / 2);
const PACK_LINE_X = ITEM_SLOT_X + (CONSUMABLE_SLOTS.length - 1) * ITEM_SLOT_GAP + ITEM_SLOT + 12;
const TOOLTIP_W = 150;
const TIP_DEPTH = 10;
/** The consumable slots' counts and their backing sit over the slots' icons. */
const SLOT_COUNT_DEPTH = 1;
/** The Words tab (M2 Task 5): one panel over both panes' room, a row per known tile: its letters at 2 UI px per sheet px, then its lines. */
const WORDS_X = PACK_X;
const WORDS_W = STORE_X + STORE_W - PACK_X;
const WORD_ROW_H = 22;
const WORD_LETTERS_W = 80;
const WORD_LETTER_SCALE = 2;
/** A pointer that travels this far (UI px) before it is released is a drag, not a click. */
const DRAG_PX = 6;
/** A touch held this long before it is released moves one item instead of the stack. */
const LONG_PRESS_MS = 450;
/** The left stick repeats the focus move after this long held, then at this rate. */
const STICK_DELAY_MS = 320;
const STICK_REPEAT_MS = 120;

/** Where the inventory screen goes back to: the start screen (its default), or the holding it was opened over (M2 Task 3b). */
export interface InventoryData {
  back?: 'start' | 'holding';
}

type Pane = Focus['pane'];
const other = (pane: Pane): Pane => (pane === 'pack' ? 'store' : 'pack');

/** A refused move's line, in the header of the pane the move went to, from `at` (the scene clock). */
interface Refusal {
  pane: Pane;
  text: string;
  at: number;
  /** The waiting line, not a refusal (#544): muted, solid, there until the answer; a refusal takes its place. */
  waiting?: true;
}

interface Press {
  pane: Pane;
  index: number;
  x: number;
  y: number;
  at: number;
  right: boolean;
  touch: boolean;
}

/**
 * The inventory screen (docs/design/inventory.md): the pack (a 5 × 4 grid
 * of its derived slots) and the holding store (a scrolling grid), both
 * filtered by the tabs, the purse and Sparkglass totals in the header, the
 * two consumable slots under the pack, and a tooltip on hover or focus.
 * Every move is a POST /api/inventory/move; the screen redraws from the
 * answer, never ahead of it, and a refusal shows its reason in one line in
 * the header of the pane the move went to (blinks twice, holds, gone).
 * Only the pane the keys or the pad act on has a lit frame. The look is ART's M2 UI kit
 * (docs/design-system/m2-ui-kit.md): `panel()` panes, the kit's slot for every cell (#248), `divider()` in the
 * tooltip, ART's item icons (#77; initials only for an item without one). Nothing here can destroy an item.
 */
export class InventoryScene extends Phaser.Scene {
  private g!: Phaser.GameObjects.Graphics;
  private tip!: Phaser.GameObjects.Graphics;
  private header!: Text;
  private packTitle!: Text;
  private storeTitle!: Text;
  /** The refusal line in a pane header (one text, moved to the pane it is for). */
  private refusalText!: Text;
  private refusal: Refusal | null = null;
  /** What the load answered when it failed; shown in the store's grid. */
  private loadError = '';
  /** The store's page counter with the page glyphs on either side. */
  private pager!: HintRow;
  private tabTexts: Text[] = [];
  /** SORT (#245): the button, the line beside it while on, and whether it is on (remembered on this device). */
  private sortButton!: Button;
  private sortNote!: Text;
  private sorted = false;
  private cellTexts: Text[] = [];
  /** ART's item icons in the cells (#77); the initials stand in for an item without one. */
  private cellIcons: Phaser.GameObjects.Image[] = [];
  private slotOver!: Phaser.GameObjects.Graphics;
  private tipTexts: Text[] = [];
  /** The Words tab: the known tiles from the holding's answer, their rows' texts, letters and zones, the hovered and the focused row. */
  private words: WordRow[] = [];
  private wordTexts: Text[] = [];
  private wordLetters!: Phaser.GameObjects.Graphics;
  private wordZones: Phaser.GameObjects.Zone[] = [];
  private wordHover: number | null = null;
  private wordFocus = 0;
  private itemHints: HintRow[] = [];
  private footer!: HintRow;
  /** The page counter's UP and DOWN on touch (the wheel and the keys do it otherwise). */
  private pagerUp!: Phaser.GameObjects.Zone;
  private pagerDown!: Phaser.GameObjects.Zone;
  private pad = { prev: [] as boolean[] };
  private family: PadFamily = 'ps';
  private inventory: InventoryResponse = EMPTY_INVENTORY;
  private loaded = false;
  private tab: InventoryTab = 'all';
  private cells: Record<Pane, Cell[]> = { pack: [], store: [] };
  private scrollRow = 0;
  /** The pad's or the arrows' focus; shown while the device is not the mouse. */
  private focus: Focus = { pane: 'pack', index: 0 };
  private hover: Focus | null = null;
  /** The keys moved the focus since the mouse last hovered a cell: show the focus ring in mouse mode too. */
  private keyNav = false;
  /** The pointer press in progress on a cell, until it is released. */
  private press: Press | null = null;
  /** A move is in flight: the screen waits for the answer before it takes another. */
  private busy = false;
  /** The wait of the move or slot that is out: after `waitingLineMs` its refusal's header says so (game/waitingLine.ts, #544). */
  private readonly wait = new WaitingLine();
  /**
   * This opening of the screen, create to shutdown. Phaser reuses the scene object, so `scene.isActive()` is true
   * again in a later opening: `this.api` hands an answer only to the life that asked (game/sceneLife.ts, #517).
   */
  private readonly life = new SceneLife();
  /** The server's API for this scene: a request of an earlier opening is never answered into this one. */
  private readonly api: Api = this.life.bind(api);
  /**
   * A move's or a slot's answer come while the screen was paused under the portrait line: held for the next
   * `update` (#620). Its refusal lives two seconds from `time.now`, and a paused scene's clock stands still, then
   * jumps over the whole pause: stamped at once, the line would be over before the screen showed again.
   */
  private readonly landing = new Landing();
  private stickDir: Direction | null = null;
  private stickNext = 0;
  private backTo: 'start' | 'holding' = 'start';
  /** The Old Letters sheet's ink, once loaded (the Words tab's letters); kept across openings. */
  private letterSheet: LetterSheet | null = null;

  constructor() {
    super('inventory');
  }

  init(data: InventoryData): void {
    this.backTo = data.back ?? 'start';
  }

  /** Back: the start screen, or the holding this screen was launched over (resumed, the screen stopped). */
  private back(): void {
    if (this.backTo === 'holding') {
      this.scene.stop();
      this.scene.resume('holding');
    } else this.scene.start('start');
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
    this.pad = padEdgeState();
    this.family = padFamilyNow();
    this.inventory = EMPTY_INVENTORY;
    this.loaded = false;
    this.tab = 'all';
    this.scrollRow = 0;
    this.focus = { pane: 'pack', index: 0 };
    this.hover = null;
    this.keyNav = false;
    this.press = null;
    this.busy = false;
    this.wait.drop();
    this.landing.drop();
    this.life.begin();
    this.refusal = null;
    this.loadError = '';
    this.cellTexts = [];
    this.cellIcons = [];
    this.tipTexts = [];
    this.words = [];
    this.wordTexts = [];
    this.wordZones = [];
    this.wordHover = null;
    this.wordFocus = 0;
    this.input.mouse?.disableContextMenu();
    const cx = UI_W / 2;

    this.g = this.add.graphics();
    // The consumable slots' count backing, over their icons (which are over `g`) and under their counts.
    this.slotOver = this.add.graphics().setDepth(SLOT_COUNT_DEPTH);
    this.wordLetters = this.add.graphics();
    // The tooltip sits over everything else (the cells' texts are made after it).
    this.tip = this.add.graphics().setDepth(TIP_DEPTH);
    place(label(this, 0, 0, 'INVENTORY', Palette.uiInk, 16), cx, 6, 0.5);
    this.header = label(this, 0, 0, '', Palette.uiInk);
    this.packTitle = label(this, PACK_X + PANE_PAD, PANE_Y + 6, 'PACK', Palette.uiInk);
    this.storeTitle = place(
      label(this, 0, 0, 'STORE', Palette.uiInk),
      STORE_X + PANE_PAD,
      HEADER_ROW_Y,
    );
    this.refusalText = body(this, 0, 0, '', Palette.uiInk).setVisible(false);
    this.pager = new HintRow(this, { wordColor: Palette.uiInkMuted });
    this.pagerUp = this.add.zone(0, 0, 1, 1).setOrigin(0, 0).setInteractive();
    this.pagerDown = this.add.zone(0, 0, 1, 1).setOrigin(0, 0).setInteractive();
    this.pagerUp.on('pointerdown', () => {
      this.scroll(-1);
    });
    this.pagerDown.on('pointerdown', () => {
      this.scroll(1);
    });

    // Tabs: a row of labels, the active one lit; click to switch.
    this.tabTexts = INVENTORY_TABS.map((tab) => {
      const t = label(this, 0, 0, TAB_LABELS[tab], Palette.uiInkMuted);
      t.setInteractive({ useHandCursor: true }).on('pointerdown', () => {
        this.setTab(tab);
      });
      return t;
    });
    let x = PACK_X;
    for (const t of this.tabTexts) {
      place(t, x, TABS_Y);
      x += Math.round(t.width) + 12;
    }

    // SORT (#245): by kind, then name, in both panes; a click or a tap, R on the keyboard, R3 on the pad.
    this.sorted = readSort(defaultSortStorage());
    const sortRight = STORE_X + STORE_W;
    this.sortButton = button(this, 0, SORT_Y, 'SORT', false, () => {
      this.toggleSort();
    });
    this.sortButton.container.setX(sortRight - this.sortButton.width);
    this.sortNote = place(
      label(this, 0, 0, SORTED_LINE, Palette.uiInkMuted),
      sortRight - this.sortButton.width - 4,
      TABS_Y,
      1,
    );

    // The consumable slots (Q / F): a choice saved on the profile. A click or tap cycles a slot through the consumables
    // held; Q or F on a focused or hovered consumable puts it in that slot (or takes it out); Triangle on the pad toggles it
    // (which is why SORT is R3 on the pad, not Triangle).
    place(label(this, 0, 0, 'ITEMS', Palette.uiInkMuted), PACK_X, ITEMS_LABEL_Y);
    this.itemHints = CONSUMABLE_SLOTS.map(() => new HintRow(this));
    CONSUMABLE_SLOTS.forEach((_action, i) => {
      this.add
        .zone(ITEM_SLOT_X + i * ITEM_SLOT_GAP, ITEMS_Y, ITEM_SLOT, ITEM_SLOT)
        .setOrigin(0, 0)
        .setInteractive({ useHandCursor: true })
        .on('pointerdown', () => {
          if (this.loaded) this.assign(i, cycleSlot(this.inventory, i));
        });
    });

    // One zone per cell, for hover, clicks, drags and taps.
    const zone = (pane: Pane, index: number, x: number, y: number): void => {
      const z = this.add.zone(x, y, CELL, CELL).setOrigin(0, 0).setInteractive();
      z.on('pointerover', () => {
        this.hover = { pane, index };
        this.keyNav = false;
        this.sync();
      });
      z.on('pointerout', () => {
        if (this.hover?.pane === pane && this.hover.index === index) this.hover = null;
        this.sync();
      });
      z.on('pointerdown', (p: Phaser.Input.Pointer) => {
        if (!this.cells[pane][index]) return;
        this.press = {
          pane,
          index,
          x: p.worldX,
          y: p.worldY,
          at: p.downTime,
          right: p.rightButtonDown(),
          touch: p.wasTouch,
        };
      });
    };
    for (let i = 0; i < PACK_SLOTS; i++) {
      const at = this.cellAt('pack', i);
      if (at) zone('pack', i, at.x, at.y);
    }
    for (let i = 0; i < STORE_COLS * STORE_ROWS; i++) {
      const at = this.cellAt('store', this.scrollRow * STORE_COLS + i);
      if (at) zone('store', i, at.x, at.y);
    }
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => {
      this.release(p);
    });
    this.input.on('wheel', (_p: Phaser.Input.Pointer, _over: unknown, _dx: number, dy: number) => {
      this.scroll(dy > 0 ? 1 : -1);
    });

    this.footer = new HintRow(this, { tint: Palette.uiInk, wordColor: Palette.uiInk });
    // On touch there is no Esc, I or Circle: a BACK button, top left (M2 Task 10).
    const touchBack = touchBackButton(this, 8, 6, () => {
      this.back();
    });
    const offDevice = deviceStore.subscribe(() => {
      this.syncHints();
      this.syncTip();
    });
    const offPreset = controlsStore.subscribe(() => {
      this.syncHints();
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.life.end();
      offDevice();
      offPreset();
      touchBack.off();
    });

    // Keys: Esc or I close; the arrows (or WASD) move the focus; Enter moves the stack; Tab switches tabs.
    const back = () => {
      this.back();
    };
    const kb = this.input.keyboard;
    for (const action of ['menu', 'inventory'] as const) {
      const code = keyCodeFor(keyboardBinding(action));
      if (code !== undefined) kb?.addKey(code, true).on('down', back);
    }
    kb?.addCapture(Phaser.Input.Keyboard.KeyCodes.TAB);
    const arrows: [string, Direction][] = [
      ['UP', 'up'],
      ['DOWN', 'down'],
      ['LEFT', 'left'],
      ['RIGHT', 'right'],
      ['W', 'up'],
      ['S', 'down'],
      ['A', 'left'],
      ['D', 'right'],
    ];
    for (const [key, dir] of arrows)
      kb?.on(`keydown-${key}`, () => {
        this.moveFocusBy(dir);
      });
    kb?.on('keydown-ENTER', () => {
      this.moveFocused(true);
    });
    CONSUMABLE_SLOTS.forEach((action, i) => {
      const code = keyCodeFor(keyboardBinding(action));
      if (code === undefined) return;
      kb?.addKey(code, false).on('down', () => {
        const itemId = this.pointedItem();
        const change = itemId && this.loaded ? keyAssign(this.inventory, i, itemId) : null;
        if (change) this.assign(change.slot, change.itemId);
      });
    });
    kb?.on('keydown-TAB', (e: KeyboardEvent) => {
      this.cycleTab(e.shiftKey ? -1 : 1);
    });
    kb?.on(`keydown-${SORT_KEY}`, () => {
      this.toggleSort();
    });

    this.sync();
    this.syncHints();
    void this.api.inventory().then((res) => {
      if (!answerLands(this.scene)) return;
      if (!res.ok) {
        this.loadError = res.message;
        this.sync();
        return;
      }
      this.inventory = res.value;
      this.loaded = true;
      this.sync();
    });
    // The known word tiles come with the holding (M2 Task 5); without one (no Kindled yet) the Words tab stays empty.
    void this.api.holding().then((res) => {
      if (!answerLands(this.scene) || !res.ok) return;
      this.words = wordRows(res.value.words);
      this.sync();
    });
    if (!this.letterSheet)
      void loadLetterSheet().then(
        (sheet) => {
          if (!answerLands(this.scene)) return;
          this.letterSheet = sheet;
          this.sync();
        },
        (err: unknown) => {
          console.warn(err);
        },
      );
  }

  /** The grid cell's top left for a pane and a cell index (the store's index counts from its first row), or null when it is off the grid. */
  private cellAt(pane: Pane, index: number): { x: number; y: number } | null {
    const cols = pane === 'pack' ? PACK_COLS : STORE_COLS;
    const row = Math.floor(index / cols) - (pane === 'store' ? this.scrollRow : 0);
    const col = index % cols;
    if (row < 0 || row >= PACK_ROWS) return null;
    const x0 = (pane === 'pack' ? PACK_X : STORE_X) + PANE_PAD;
    return { x: x0 + col * PITCH, y: PANE_Y + GRID_Y + row * PITCH };
  }

  /** Which pane a point (layout px) is over, by its panel. */
  private paneAt(x: number, y: number): Pane | null {
    if (y < PANE_Y || y >= PANE_Y + PANE_H) return null;
    if (x >= PACK_X && x < PACK_X + PACK_W) return 'pack';
    if (x >= STORE_X && x < STORE_X + STORE_W) return 'store';
    return null;
  }

  private setTab(tab: InventoryTab): void {
    this.tab = tab;
    this.scrollRow = 0;
    this.wordHover = null;
    this.sync();
  }

  /** SORT on or off: only the drawing order changes, so nothing is asked of the server; the choice is remembered on this device. */
  private toggleSort(): void {
    if (this.tab === 'words') return;
    this.sorted = !this.sorted;
    writeSort(defaultSortStorage(), this.sorted);
    this.sync();
  }

  private cycleTab(delta: number): void {
    const i = INVENTORY_TABS.indexOf(this.tab);
    const n = INVENTORY_TABS.length;
    this.setTab(INVENTORY_TABS[(((i + delta) % n) + n) % n] ?? 'all');
  }

  private scroll(rows: number): void {
    const max = maxScroll(this.cells.store.length, STORE_COLS, STORE_ROWS);
    const next = Math.max(0, Math.min(max, this.scrollRow + rows));
    if (next === this.scrollRow) return;
    this.scrollRow = next;
    this.sync();
  }

  /** The pointer released: a drag to the other pane moves the stack; a click or tap moves the stack, a right click or a long press one. */
  private release(p: Phaser.Input.Pointer): void {
    const press = this.press;
    this.press = null;
    if (!press) return;
    const dragged = Math.hypot(p.worldX - press.x, p.worldY - press.y) >= DRAG_PX;
    if (dragged) {
      if (this.paneAt(p.worldX, p.worldY) === other(press.pane))
        this.move(press.pane, press.index, true);
      return;
    }
    const held = press.touch && p.upTime - press.at >= LONG_PRESS_MS;
    this.move(press.pane, press.index, !(press.right || held));
  }

  private moveFocusBy(dir: Direction): void {
    this.hover = null;
    this.keyNav = true;
    if (this.tab === 'words') {
      // The Words tab is a list: up and down move along it.
      this.wordHover = null;
      const n = this.words.length;
      if (dir === 'up') this.wordFocus = Math.max(0, this.wordFocus - 1);
      else if (dir === 'down') this.wordFocus = Math.min(Math.max(0, n - 1), this.wordFocus + 1);
      this.sync();
      return;
    }
    this.focus = moveFocus(this.focus, dir, STORE_COLS, this.cells.store.length);
    if (this.focus.pane === 'store')
      this.scrollRow = scrollToShow(this.scrollRow, this.focus.index, STORE_COLS, STORE_ROWS);
    this.sync();
  }

  private moveFocused(all: boolean): void {
    this.move(this.focus.pane, this.focus.index, all);
  }

  /** Ask the server to move a cell's stack (or one of it) to the other pane; redraw from its answer. */
  private move(pane: Pane, index: number, all: boolean): void {
    const cell = this.cells[pane][index];
    if (!cell || this.busy || !this.loaded) return;
    const from: Place = pane;
    const to: Place = other(pane);
    this.busy = true;
    this.refusal = null;
    this.wait.begin(this.time.now, this.waitingIn(refusalPane(to)));
    void this.api
      .move({ itemId: cell.itemId, from, to, quantity: all ? cell.quantity : 1 })
      .then((res) => {
        if (!answerLands(this.scene)) return;
        this.landing.land(this.scene, () => {
          this.busy = false;
          this.wait.end();
          if (res.ok) this.inventory = res.value;
          // Over the holding "Pack full." is a toast (M2 Task 7); other refusals keep the header line, and so does a
          // full pack on the start screen's inventory, which has no toast strip.
          else if (res.error === ApiErrorCode.PackFull && this.backTo === 'holding') {
            const toast = packFullToast();
            toastStore.post('pack-full', toast.text, toast.glyph);
          } else this.refusal = { pane: refusalPane(to), text: res.message, at: this.time.now };
          this.sync();
          this.reread(res);
        });
      });
  }

  /**
   * The waiting line's place for a request whose refusal would go to `pane`'s header (readability.md §4, "The
   * waiting line", #544): the same row and text object, in `uiInkMuted`, solid; over the store it hides the page
   * counter as a refusal does. It goes with the answer, in the frame a refusal (or nothing) takes the row. Nothing
   * sets `refusal` by itself while a move or slot is out today; a line that ever does must also call
   * `this.wait.yieldRow(now, REFUSAL_LIFE_MS)`, or this place takes the row back on the next frame (#552).
   */
  private waitingIn(pane: Pane): WaitingPlace {
    return (on) => {
      if (on === (this.refusal?.waiting === true)) return;
      this.refusal = on ? { pane, text: STILL_WAITING, at: this.time.now, waiting: true } : null;
      this.sync();
    };
  }

  /**
   * After a move or a slot nobody answered (`unanswered`: a network error, the request's timeout): the server may
   * have done it all the same, so the inventory is read again and the cells show what is true, under the "can't
   * reach the server" line (#530). A refusal in the server's words needs none.
   */
  private reread(res: Awaited<ReturnType<Api['inventory']>>): void {
    if (!unanswered(res)) return;
    void this.api.inventory().then((again) => {
      if (!answerLands(this.scene) || !again.ok) return;
      this.inventory = again.value;
      this.sync();
    });
  }

  /** The item under the mouse, else the focused one (the slot keys act on it). */
  private pointedItem(): string | null {
    const at = this.hover ?? this.focus;
    return this.cells[at.pane][at.index]?.itemId ?? null;
  }

  /** Ask the server to put a consumable in a slot (or clear it); redraw from its answer. */
  private assign(slot: number, itemId: string | null): void {
    if (this.busy || (this.inventory.slots[slot] ?? null) === itemId) return;
    this.busy = true;
    this.refusal = null;
    this.wait.begin(this.time.now, this.waitingIn('pack'));
    void this.api.inventorySlot({ slot, itemId }).then((res) => {
      if (!answerLands(this.scene)) return;
      this.landing.land(this.scene, () => {
        this.busy = false;
        this.wait.end();
        if (res.ok) this.inventory = res.value;
        else this.refusal = { pane: 'pack', text: res.message, at: this.time.now };
        this.sync();
        this.reread(res);
      });
    });
  }

  /** Redraw everything from the inventory and the tab. */
  private sync(): void {
    this.cells = {
      pack: packCells(this.inventory, this.tab, this.sorted),
      store: storeCells(this.inventory, this.tab, this.sorted),
    };
    const max = maxScroll(this.cells.store.length, STORE_COLS, STORE_ROWS);
    this.scrollRow = Math.min(this.scrollRow, max);
    if (this.focus.pane === 'store' && this.cells.store.length === 0)
      this.focus = { pane: 'pack', index: 0 };
    else if (this.focus.pane === 'store')
      this.focus.index = Math.min(this.focus.index, this.cells.store.length - 1);

    place(this.header.setText(headerLine(headerTotals(this.inventory))), UI_W / 2, HEADER_Y, 0.5);
    this.packTitle.setText(`PACK ${packUsed(this.inventory)}/${PACK_SLOTS}`);
    INVENTORY_TABS.forEach((tab, i) => {
      this.tabTexts[i]?.setTint(tab === this.tab ? Palette.uiFocus : Palette.uiInkMuted);
    });

    const g = this.g;
    g.clear();
    this.slotOver.clear();
    for (const t of this.cellTexts) t.destroy();
    this.cellTexts = [];
    for (const icon of this.cellIcons) icon.destroy();
    this.cellIcons = [];
    // Only the pane the keys or the pad act on has the lit rim; the other keeps the plain frame.
    const showFocus = deviceStore.get() === 'gamepad' || this.keyNav;
    this.packTitle.setVisible(this.tab !== 'words');
    this.storeTitle.setVisible(this.tab !== 'words');
    // The Words tab has nothing to sort: SORT hides there (and takes no presses).
    this.sortButton.container.setVisible(this.tab !== 'words');
    for (const o of this.sortButton.container.list) if (o.input) o.input.enabled = this.tab !== 'words';
    this.sortNote.setVisible(this.tab !== 'words' && this.sorted);
    if (this.tab === 'words') {
      this.syncWords(showFocus);
      this.pager.setVisible(false);
      this.refusalText.setVisible(false);
      this.drawItemSlots();
      this.syncTip();
      return;
    }
    this.clearWords();
    const lit = litPane(this.focus, showFocus);
    panel(
      g,
      PACK_X,
      PANE_Y,
      PACK_W,
      PANE_H,
      lit === 'pack' ? { rim: Palette.uiFocus } : { plain: true },
    );
    panel(
      g,
      STORE_X,
      PANE_Y,
      STORE_W,
      PANE_H,
      lit === 'store' ? { rim: Palette.uiFocus } : { plain: true },
    );
    const drawCell = (pane: Pane, index: number, cell: Cell): void => {
      const at = this.cellAt(pane, index);
      if (!at) return;
      const focused = showFocus && this.focus.pane === pane && this.focus.index === index;
      const hovered = this.hover?.pane === pane && this.hover.index === index;
      // The kit's slot (docs/design-system/m2-ui-kit.md, G8) at the cell's 24 px: lit while it holds a stack, sunken when
      // empty, its frame in focus under the pointer or the keys' focus.
      itemSlot(g, at.x, at.y, cellSlot(cell, focused || hovered), CELL);
      if (!cell) return;
      // ART's 16 px icon centred in the cell's 20 px inside; the initials only for an item without one.
      const img = itemIconImage(this, at.x + (CELL - ITEM_ICON) / 2, at.y + (CELL - ITEM_ICON) / 2, cell.itemId);
      if (img) this.cellIcons.push(img);
      else
        this.cellTexts.push(
          place(label(this, 0, 0, initials(cell.itemId), Palette.uiInk), at.x + 3, at.y + 3),
        );
      // The count, bottom right inside the frame, as the consumable slots draw theirs: ink on an outline-coloured backing
      // (the kit's "number with a 1 px outline"), over the icon.
      const count = place(label(this, 0, 0, String(cell.quantity), Palette.uiInk), at.x + CELL - 2, at.y + CELL - 11, 1);
      count.setDepth(SLOT_COUNT_DEPTH);
      this.slotOver.fillStyle(Palette.uiOutline, 1).fillRect(count.x - 1, count.y, CELL - 2 - (count.x - 1 - at.x), 9);
      this.cellTexts.push(count);
    };
    this.cells.pack.forEach((cell, i) => {
      drawCell('pack', i, cell);
    });
    const first = this.scrollRow * STORE_COLS;
    for (let i = first; i < Math.min(this.cells.store.length, first + STORE_COLS * STORE_ROWS); i++)
      drawCell('store', i, this.cells.store[i] ?? null);
    if (this.cells.store.length === 0 && (this.loaded || this.loadError))
      this.cellTexts.push(
        body(
          this,
          STORE_X + PANE_PAD,
          PANE_Y + GRID_Y + 2,
          this.loadError || 'Nothing here.',
          Palette.uiInkMuted,
        ),
      );
    this.syncHeaderRows(max);
    this.drawItemSlots();
    this.syncTip();
  }

  /** The two consumable slots, as the HUD draws them: ART's icon and the count the next run takes; lit while the slot has some, sunken when unassigned or none are left (the icon stays). */
  private drawItemSlots(): void {
    slotViews(this.inventory).forEach((slot, i) => {
      const x = ITEM_SLOT_X + i * ITEM_SLOT_GAP;
      const empty = slot.itemId === null || slot.count === 0;
      itemSlot(this.g, x, ITEMS_Y, { empty, ready: false });
      if (slot.itemId === null) return;
      const img = itemIconImage(this, x + (ITEM_SLOT - ITEM_ICON) / 2, ITEMS_Y + (ITEM_SLOT - ITEM_ICON) / 2, slot.itemId);
      if (img) this.cellIcons.push(img);
      if (empty) return;
      const count = place(label(this, 0, 0, String(slot.count), Palette.uiInk), x + ITEM_SLOT - 1, ITEMS_Y + ITEM_SLOT - 7, 1);
      count.setDepth(SLOT_COUNT_DEPTH);
      this.slotOver.fillStyle(Palette.uiOutline, 1).fillRect(count.x - 1, count.y - 1, count.width + 2, 9);
      this.cellTexts.push(count);
    });
  }

  /** The Words tab's row rectangle, or null past the list. */
  private wordRowAt(index: number): { x: number; y: number; w: number; h: number } | null {
    if (index < 0 || index >= this.words.length) return null;
    return {
      x: WORDS_X + PANE_PAD,
      y: PANE_Y + GRID_Y + index * WORD_ROW_H,
      w: WORDS_W - 2 * PANE_PAD,
      h: WORD_ROW_H - 2,
    };
  }

  private clearWords(): void {
    for (const t of this.wordTexts) t.destroy();
    this.wordTexts = [];
    for (const z of this.wordZones) z.destroy();
    this.wordZones = [];
    this.wordLetters.clear();
  }

  /**
   * The Words tab (M2 Task 5): every known tile in one panel, a row each with its letters (the sheet's ink,
   * once loaded), "say · meaning" and "Slot · Element"; the hovered or focused row is lit and shows the card in
   * the tooltip. Word tiles are not items: nothing here moves.
   */
  private syncWords(showFocus: boolean): void {
    this.clearWords();
    const g = this.g;
    const rows = Math.max(1, this.words.length);
    const h = GRID_Y + rows * WORD_ROW_H + PANE_PAD;
    panel(g, WORDS_X, PANE_Y, WORDS_W, h, showFocus ? { rim: Palette.uiFocus } : { plain: true });
    this.wordTexts.push(
      place(
        label(this, 0, 0, `WORDS ${this.words.length}`, Palette.uiInk),
        WORDS_X + PANE_PAD,
        HEADER_ROW_Y,
      ),
    );
    if (this.words.length === 0) {
      this.wordTexts.push(
        body(this, WORDS_X + PANE_PAD, PANE_Y + GRID_Y + 2, NO_WORDS_LINE, Palette.uiInkMuted, WORDS_W - 2 * PANE_PAD),
      );
      return;
    }
    this.wordFocus = Math.min(this.wordFocus, this.words.length - 1);
    this.words.forEach((row, i) => {
      const r = this.wordRowAt(i);
      if (!r) return;
      const lit = (showFocus && this.wordFocus === i) || this.wordHover === i;
      g.fillStyle(lit ? Palette.uiFocus : Palette.uiBevel, 1).fillRect(r.x, r.y, r.w, r.h);
      g.fillStyle(Palette.uiPanel, 1).fillRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);
      if (this.letterSheet)
        plotLetters(this.wordLetters, this.letterSheet, row.letters, r.x + 4, r.y + 2, {
          scale: WORD_LETTER_SCALE,
        });
      this.wordTexts.push(
        place(body(this, 0, 0, wordLine(row), Palette.uiInk), r.x + WORD_LETTERS_W, r.y + 2),
      );
      this.wordTexts.push(
        place(
          body(this, 0, 0, wordKindLine(row), Palette.uiInkMuted),
          r.x + WORD_LETTERS_W,
          r.y + 11,
        ),
      );
      const z = this.add.zone(r.x, r.y, r.w, r.h).setOrigin(0, 0).setInteractive();
      z.on('pointerover', () => {
        this.wordHover = i;
        this.keyNav = false;
        this.sync();
      });
      z.on('pointerout', () => {
        if (this.wordHover === i) this.wordHover = null;
        this.sync();
      });
      this.wordZones.push(z);
    });
  }

  /**
   * The one line of the pane a move or a slot went to, while it lives (the waiting line, a refusal, "Can't reach the
   * server"), and the right side of the store's header row. The store's line is in its header, right-aligned, and
   * the page counter (with the page glyphs on either side) shows while the store has pages and no line is over it.
   * The pack's line is on the ITEMS row, left-aligned right of the item slots, same ink and blink: its header has
   * no room beside "PACK n/20" (`refusalRow`; readability.md §4, #560).
   */
  private syncHeaderRows(maxScrollRow: number): void {
    const refusal = this.refusal;
    if (refusal) {
      this.refusalText.setTint(refusal.waiting ? Palette.uiInkMuted : Palette.uiInk).setText(refusal.text);
      if (refusalRow(refusal.pane) === 'items') place(this.refusalText, PACK_LINE_X, ITEMS_LABEL_Y);
      else place(this.refusalText, STORE_X + STORE_W - PANE_PAD, HEADER_ROW_Y + 1, 1);
      this.refusalText.setVisible(refusal.waiting === true || refusalVisible(this.time.now - refusal.at));
    } else this.refusalText.setVisible(false);
    const pages = maxScrollRow > 0 && !(refusal && refusal.pane === 'store');
    if (pages) {
      const last = maxScrollRow + STORE_ROWS;
      const text = `${this.scrollRow + 1}-${Math.min(this.scrollRow + STORE_ROWS, last)} of ${last}`;
      const padMode = deviceStore.get() === 'gamepad';
      const touch = deviceStore.get() === 'touch';
      const up = padMode ? menuGlyph(MENU_BUTTONS.up) : 'W';
      const down = padMode ? menuGlyph(MENU_BUTTONS.down) : 'S';
      const family = padMode ? this.family : 'keyboard';
      // On touch the page words are tapped (M2 Task 10): UP and DOWN either side of the counter.
      this.pager
        .setItems(
          touch
            ? [{ text: 'UP' }, word(text), { text: 'DOWN' }]
            : [...glyphs([up], family), word(text), ...glyphs([down], family)],
        )
        .place(STORE_X + STORE_W - PANE_PAD, HEADER_ROW_Y - 2, 1);
      const { x, y } = this.pager.container;
      const w = this.pager.width;
      this.pagerUp.setPosition(x - 4, y - 4).setSize(w / 3 + 4, this.pager.height + 8).setVisible(touch);
      this.pagerDown.setPosition(x + (2 * w) / 3, y - 4).setSize(w / 3 + 4, this.pager.height + 8).setVisible(touch);
      for (const z of [this.pagerUp, this.pagerDown]) {
        const area: unknown = z.input?.hitArea;
        if (area instanceof Phaser.Geom.Rectangle) area.setSize(z.width, z.height);
        if (z.input) z.input.enabled = touch;
      }
    } else for (const z of [this.pagerUp, this.pagerDown]) if (z.input) z.input.enabled = false;
    this.pager.setVisible(pages);
  }

  /** The tooltip for the hovered cell (mouse) or the focused one (pad, keys); none over an empty cell. */
  private syncTip(): void {
    for (const t of this.tipTexts) t.destroy();
    this.tipTexts = [];
    this.tip.clear();
    const showFocus = deviceStore.get() === 'gamepad' || this.keyNav;
    if (this.tab === 'words') {
      // The card of the hovered or the focused row, beside the pointer's row, to the right of the lines.
      const i = this.wordHover ?? (showFocus ? this.wordFocus : null);
      const row = i === null ? undefined : this.words[i];
      const r = i === null ? null : this.wordRowAt(i);
      if (!row || !r) return;
      this.drawTip(wordTooltipLines(row), { x: r.x + r.w - TOOLTIP_W - 4, y: r.y + r.h + 2 });
      return;
    }
    const at = this.hover ?? (showFocus ? this.focus : null);
    const cell = at ? this.cells[at.pane][at.index] : null;
    if (!at || !cell) return;
    const pos = this.cellAt(at.pane, at.index);
    if (!pos) return;
    const inPane =
      (at.pane === 'pack' ? this.inventory.pack : this.inventory.store).find(
        (e) => e.itemId === cell.itemId,
      )?.quantity ?? 0;
    // The number line reads the live tuning (F2), the values the next run takes.
    const lines = tooltipLines(cell.itemId, inPane, at.pane, tuningStore.get());
    const x = pos.x + CELL + 4 + TOOLTIP_W <= UI_W - 4 ? pos.x + CELL + 4 : pos.x - 4 - TOOLTIP_W;
    this.drawTip(lines, { x, y: pos.y });
  }

  /** The tooltip's panel and lines, its top left near `pos` (kept on the grid). */
  private drawTip(lines: TooltipLines, pos: { x: number; y: number }): void {
    const x = Math.max(2, Math.min(UI_W - 2 - TOOLTIP_W, pos.x));
    const inner = TOOLTIP_W - 2 * PANE_PAD;
    const name = label(this, 0, 0, lines.name.toUpperCase(), Palette.uiInk);
    const kind = body(this, 0, 0, lines.kind, Palette.uiInkMuted);
    const text = body(this, 0, 0, lines.text, Palette.uiInkMuted, inner);
    // The count line wraps too: a word's is LORE's two sentences ("A word, not an item. Once learned, …").
    const count = body(this, 0, 0, lines.count, Palette.uiInk, inner);
    // Then what it does (a consumable's heal) and where it comes from, each wrapped, only when there is one.
    const after = [lines.effect, lines.from]
      .filter((l): l is string => l !== null)
      .map((l) => body(this, 0, 0, l, Palette.uiInk, inner));
    const lineH = (t: { height: number }): number => Math.max(11, Math.round(t.height));
    const h =
      PANE_PAD + 10 + 11 + 4 + 1 + 4 + Math.round(text.height) + 4 + lineH(count) +
      after.reduce((sum, t) => sum + lineH(t), 0) + PANE_PAD;
    const y = Math.max(2, Math.min(UI_H - 2 - h, pos.y));
    panel(this.tip, x, y, TOOLTIP_W, h, { plain: true });
    let ly = y + PANE_PAD;
    place(name, x + PANE_PAD, ly);
    ly += 10;
    place(kind, x + PANE_PAD, ly);
    ly += 11 + 4;
    divider(this.tip, x + PANE_PAD, ly, inner);
    ly += 1 + 4;
    place(text, x + PANE_PAD, ly);
    ly += Math.round(text.height) + 4;
    place(count, x + PANE_PAD, ly);
    ly += lineH(count);
    for (const t of after) {
      place(t, x + PANE_PAD, ly);
      ly += lineH(t);
    }
    this.tipTexts.push(name, kind, text, count, ...after);
    for (const t of this.tipTexts) t.setDepth(TIP_DEPTH);
  }

  /** The footer and the consumable key hints for the device in use. */
  private syncHints(): void {
    const padMode = deviceStore.get() === 'gamepad';
    const preset = controlsStore.get();
    const source = padMode ? { preset, family: this.family } : 'keyboard';
    CONSUMABLE_SLOTS.forEach((action, i) => {
      this.itemHints[i]
        ?.setHint(hintFrom(source, action))
        .place(ITEM_SLOT_X + i * ITEM_SLOT_GAP + ITEM_SLOT / 2, ITEMS_Y + ITEM_SLOT + 1, 0.5);
    });
    // On touch: what a finger does, and BACK is the button (M2 Task 10).
    const touch = deviceStore.get() === 'touch';
    if (touch) for (const h of this.itemHints) h.setItems([]);
    const items: HintItem[] = touch
      ? [word('tap  move  ·  hold  one  ·  drag between panes  ·  tap a tab  ·  tap a slot')]
      : padMode
      ? [
          ...glyphs([menuGlyph(MENU_BUTTONS.confirm[0])], this.family),
          word('move  ·'),
          ...glyphs([menuGlyph(MENU_BUTTONS.one)], this.family),
          word('one  ·'),
          ...glyphs(
            [menuGlyph(MENU_BUTTONS.tabPrev), menuGlyph(MENU_BUTTONS.tabNext)],
            this.family,
          ),
          word('tabs  ·'),
          ...glyphs([menuGlyph(MENU_BUTTONS.controls)], this.family),
          word('slot  ·'),
          ...glyphs([menuGlyph(MENU_BUTTONS.sort)], this.family),
          word('sort  ·'),
          ...glyphs([menuGlyph(MENU_BUTTONS.back), ...glyphsFor(preset, 'inventory')], this.family),
          word('back'),
        ]
      : [
          ...glyphs(['LMB'], 'keyboard'),
          word('move  ·'),
          ...glyphs(['RMB'], 'keyboard'),
          word('one  ·  drag between panes  ·'),
          ...glyphs(['Tab'], 'keyboard'),
          word('tabs  ·'),
          ...glyphs([keyboardBinding('item1'), keyboardBinding('item2')], 'keyboard'),
          word('slot  ·'),
          ...glyphs([SORT_KEY], 'keyboard'),
          word('sort  ·'),
          ...glyphs([keyboardBinding('menu'), keyboardBinding('inventory')], 'keyboard'),
          word('back'),
        ];
    this.footer.setItems(items).place(UI_W / 2, UI_H - 16, 0.5);
    menuCursor(this);
  }

  /** The left stick as a D-pad with key repeat. */
  private stick(now: number): void {
    const pad = connectedPad();
    const x = pad?.axes[0] ?? 0;
    const y = pad?.axes[1] ?? 0;
    const dir: Direction | null =
      Math.abs(x) <= MENU_STICK_PUSH && Math.abs(y) <= MENU_STICK_PUSH
        ? null
        : Math.abs(x) > Math.abs(y)
          ? x > 0
            ? 'right'
            : 'left'
          : y > 0
            ? 'down'
            : 'up';
    if (dir !== this.stickDir) {
      this.stickDir = dir;
      this.stickNext = now + STICK_DELAY_MS;
      if (dir) this.moveFocusBy(dir);
    } else if (dir && now >= this.stickNext) {
      this.stickNext = now + STICK_REPEAT_MS;
      this.moveFocusBy(dir);
    }
  }

  override update(): void {
    // An answer held under the portrait line lands on this first frame back, stamped with this frame's clock (#620).
    this.landing.step();
    const family = padFamilyNow();
    if (family !== this.family) {
      this.family = family;
      this.syncHints();
    }
    // The refusal line blinks, holds, then goes in one frame; the page counter comes back after it.
    this.wait.tick(this.time.now);
    if (this.refusal && !this.refusal.waiting) {
      const elapsed = this.time.now - this.refusal.at;
      if (elapsed >= REFUSAL_LIFE_MS) {
        this.refusal = null;
        this.sync();
      } else this.refusalText.setVisible(refusalVisible(elapsed));
    }
    const edges = padEdges(this.pad);
    const closes = [MENU_BUTTONS.back, ...buttonsFor(controlsStore.get(), 'inventory', 'calm')];
    if (closes.some((b) => edges.includes(b))) {
      this.back();
      return;
    }
    if (edges.includes(MENU_BUTTONS.controls)) {
      const itemId = this.cells[this.focus.pane][this.focus.index]?.itemId;
      const change = itemId && this.loaded ? toggleAssign(this.inventory, itemId) : null;
      if (change) this.assign(change.slot, change.itemId);
    } else if (edges.includes(MENU_BUTTONS.confirm[0])) this.moveFocused(true);
    else if (edges.includes(MENU_BUTTONS.one)) this.moveFocused(false);
    else if (edges.includes(MENU_BUTTONS.tabPrev)) this.cycleTab(-1);
    else if (edges.includes(MENU_BUTTONS.tabNext)) this.cycleTab(1);
    else if (edges.includes(MENU_BUTTONS.sort)) this.toggleSort();
    const dpad: [number, Direction][] = [
      [MENU_BUTTONS.up, 'up'],
      [MENU_BUTTONS.down, 'down'],
      [MENU_BUTTONS.left, 'left'],
      [MENU_BUTTONS.right, 'right'],
    ];
    for (const [button, dir] of dpad) if (edges.includes(button)) this.moveFocusBy(dir);
    this.stick(this.time.now);
  }
}
