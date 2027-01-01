import Phaser from 'phaser';
import {
  ApiErrorCode,
  awayLines,
  BUILD_TEXT,
  FEED_SLEEP_WAIT_MS,
  HOLDING_CAMERA_MARGIN_TILES,
  HOLDING_HEARTBEAT_MS,
  holdingLayout,
  keshData,
  layoutPlot,
  PLOT_TEXT,
  plotKindDef,
  plotLabel,
  shapeLetters,
  SLEEP_LIE_MS,
  SLEEP_SIT_MS,
  TILE_SIZE_PX,
  TOAST_TEXT,
  wordDef,
  type AwayCard,
  type ClayTone,
  type HoldingResponse,
  type InventoryResponse,
  type LayoutPlot,
  type PlotView,
  type TilePoint,
} from '@iot/shared';
import { Button, SUB, TILE_PX, type RoamState } from '@iot/sim';
import { accountStore, api, STILL_WAITING, unanswered, type Api } from '../api.js';
import { WaitingLine, type WaitingPlace } from '../game/waitingLine.js';
import { SceneLife } from '../game/sceneLife.js';
import { deviceStore } from '../game/activeDevice.js';
import { awayKeyCloses, awayStickOpened, awayStickStep, type AwayStick } from '../game/awayClose.js';
import {
  buildHeader,
  buildPadDoes,
  cursorStart,
  ghostAt,
  ghostFit,
  ghostFollowTile,
  ghostConfirm,
  ghostKeyHolds,
  ghostKeyStart,
  ghostKeyStep,
  buildPressDoes,
  buildZoneTakes,
  ghostPointerOnHud,
  moveGhostStart,
  pieceAt,
  pieceRows,
  pieceWorldRect,
  plotPieceTiles,
  refundFloats,
  rotateGhost,
  stepCursor,
  tileOfSim,
  tileOfWorld,
  type Ghost,
} from '../game/buildView.js';
import { Controls } from '../game/controls.js';
import { controlsStore } from '../game/controlsStore.js';
import { buttonsFor, connectedPad, holdingPadPress, MENU_BUTTONS, namePadPress, padEdges, padEdgeState } from '../game/gamepad.js';
import { MENU_STICK_PUSH } from '../game/stick.js';
import {
  chipState,
  clockOffset,
  cyclesDone,
  flowButtons,
  holdingBack,
  holdingChipStops,
  holdingHudControlActs,
  holdingInventoryBinding,
  holdingOpensAway,
  holdingOpensInventory,
  holdingFeedHoldsSleep,
  holdingFeedLineGoes,
  holdingFeeds,
  holdingSleeps,
  holdingTellsFirstFeeding,
  holdingTouchClaims,
  holdingUse,
  holdingPointerDown,
  holdingPressOnHud,
  holdingTipSpot,
  holdingTouchEndsWalk,
  holdingTouchTap,
  holdingWorldTipShows,
  PLOT_TIP_H,
  plotTipPlace,
  interactPoint,
  nearestStationPart,
  nearKesh,
  packFill,
  purseGin,
  serverTime,
  stationLines,
  takeFloat,
  talkSpot,
  USE_LABEL,
  workplaceDef,
  type HoldingCover,
  type NearStation,
  type StationButton,
  type StationLines,
  type UiRect,
} from '../game/holdingView.js';
import { REFUSAL_LIFE_MS, refusalVisible } from '../game/inventoryView.js';
import { footerPanelTop } from '../game/panelFooter.js';
import {
  defaultToastStorage,
  LevelMemory,
  levelUps,
  packFullToast,
  skillLevels,
  skillLevelToast,
  storeFullToast,
  WritToastMemory,
  writToastsDue,
} from '../game/toastView.js';
import {
  KeshTalk,
  keshSpeaking,
  TALK_LABEL,
  type TalkContext,
  type TalkFlow,
} from '../game/keshTalk.js';
import {
  cyclesLanded,
  namedPlotIds,
  onSignpost,
  plotAtWorld,
  plotOf,
  type Picked,
} from '../game/plotView.js';
import { derive, hudName, writChip } from '../game/writView.js';
import { keyboardKeys, keyCodeFor } from '../game/keyboard.js';
import { findPath, PathWalk, walkGoal, waypoints } from '../game/path.js';
import { RoamSession } from '../game/roamSession.js';
import { tuningStore } from '../game/tuningStore.js';
import {
  fitUi,
  fitWorldView,
  viewInUi,
  viewInUiExact,
  type Rect as ViewRect,
  type UiFit,
  type WorldFit,
} from '../game/view.js';
import { Palette } from '../palette.js';
import { button, type Button as MenuButton } from '../render/button.js';
import { clampScroll } from '../render/camera.js';
import { DEPTH } from '../render/depth.js';
import { hintItems, HintRow } from '../render/hint.js';
import { HoldingHud, type WritHud } from '../render/holdingHud.js';
import { loadLetterSheet, plotLetters, type LetterSheet } from '../render/letters.js';
import { uiToCss } from '../render/cameras.js';
import { HoldingWorld, type TossKind } from '../render/holdingWorld.js';
import { menuCursor } from '../render/menus.js';
import { PiecesLayer } from '../render/pieces.js';
import { PlotsLayer } from '../render/plots.js';
import { HOLDING_SHEET, preloadTileSheet } from '../render/roomTiles.js';
import { simPx, worldPx } from '../render/scale.js';
import { preloadSheets, registerSheetFrames } from '../render/sheets.js';
import { preloadSpriteSheets, registerSpriteSheets } from '../render/spriteSheets.js';
import { sleepCutMs } from '../render/sleepPose.js';
import {
  blinkOut,
  body,
  label,
  place,
  preloadFonts,
  registerFonts,
  shadowed,
  type Shadowed,
  type Text,
} from '../render/text.js';
import { divider, panel } from '../render/ui.js';
import { AwayCardPanel } from '../ui/awayCard.js';
import { BuildMode } from '../ui/buildMode.js';
import { NameScreen } from '../ui/nameScreen.js';
import { PlotPanel } from '../ui/plotPanel.js';
import { TalkBox } from '../ui/talkBox.js';
import { toastStore } from '../ui/toasts.js';
import { RackPanel } from '../ui/rackPanel.js';
import { TouchControls } from '../ui/touchControls.js';
import { WritPanel } from '../ui/writPanel.js';
import type { InventoryData } from './InventoryScene.js';

/** The station panel (UI px): a small panel over the view's centre with the station's lines and its buttons. */
const PANEL_W = 176;
const PANEL_PAD = 8;
/** The station panel's result line and the gap above it, there only while a line shows (#301). */
const PANEL_FOOTER = 4 + 11;
/** A "+1" (or a take-all's "+3") floater rises this far over its life, and blinks out over the last 200 ms. */
const FLOAT_MS = 700;
/** A take-down's floats, one per item (LORE), rise together one text line apart (world px) so they never overlap. */
const REFUND_FLOAT_LINE_PX = 24;
const FLOAT_RISE = 10;
const FLOAT_BLINK_MS = 200;
/** How far over the Kindled's position (world px) a float over them starts: clear of the head. */
const FLOAT_OVER_KINDLED = 40;
/** The letters on a panel (a plot's sentence) and in a float (the tile's word) are drawn at 2 UI px per sheet px. */
const LETTER_SCALE = 2;

/**
 * A word's letters floating like a "+1" (M2 Task 5: Kesh's tile lands showing
 * its word, not a count): a Graphics drawn from the letter sheet, placed and
 * blinked out like the text floats. `text` is the letters, for the playtests.
 */
class LetterFloat extends Phaser.GameObjects.Container {
  readonly text: string;

  constructor(scene: Phaser.Scene, sheet: LetterSheet, letters: string) {
    super(scene, 0, 0);
    this.text = letters;
    const g = scene.add.graphics();
    const shape = shapeLetters(letters);
    plotLetters(g, sheet, letters, 0, 0, { scale: LETTER_SCALE });
    this.add(g);
    this.setSize(shape.width * LETTER_SCALE, shape.height * LETTER_SCALE);
    scene.add.existing(this);
  }
}

interface Floater {
  text: Shadowed | LetterFloat;
  /** Where it floats (sim px) each frame: over a station's part, or where Kesh's sliver landed. */
  at: () => { x: number; y: number } | null;
  life: number;
}

interface StationPanel {
  /** The station's id, or a named plot's. */
  id: string;
  g: Phaser.GameObjects.Graphics;
  /** The title, then the lines in `stationLines`' order: letters are drawn into `face`. */
  title: Text;
  face: Phaser.GameObjects.Graphics;
  rows: Text[];
  buttons: { kind: StationButton; button: MenuButton }[];
  focus: number;
  result: Text;
  resultAt: number;
  /** The waiting line holds the result's row (`panelWaiting`, #544). */
  waiting: boolean;
  /** The lines shown, from the latest answer (null until the station's data is known). */
  lines: StationLines | null;
  /** Where it was last laid out (UI px): a tap outside it closes it (M2 Task 10). */
  rect: ViewRect;
}

/** What Use (or a tap on it, M2 Task 10) works: Kesh across the water, or a station's part or a plot. */
type UseTarget = { kind: 'kesh' } | { kind: 'part'; near: NearStation };

const inside = (r: ViewRect, x: number, y: number): boolean => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;

/**
 * The holding (docs/design/holding.md, M2 Task 3b): the Kindled's home Shard,
 * walked by the roam sim, drawn like a room on the world camera with the
 * station props and the Kindled, the HUD on the UI camera. The active
 * action lives on the server: the scene calls GET /api/holding every 30 s and
 * after each interaction (the heartbeat), and redraws from the answers;
 * nothing of value is decided here. Use on the Writ post opens the Writ panel
 * (the Name screen first, while the island has no Name; M2 Task 4a); Use on
 * the holding store opens the inventory with the store pane; Use on a tree
 * or the outcrop opens the station panel. Stopping is on the chip and in the
 * panel ("Stop working"); there is no stop binding (GAME DESIGN 2026-10-18).
 * Across the water from Kesh (M2 Task 4b) the prompt reads TALK and Use
 * opens the talk box (ui/talkBox.ts, its flow in game/keshTalk.ts); his
 * lines also play after the island is named and after the first feeding,
 * and a line that tosses asks the server for the thrown thing (the count
 * comes from its answer; the flight is cosmetic). The plots (M2 Task 5,
 * render/plots.ts): once the island has a Name, Use on an unnamed plot opens
 * the plot sentence panel (ui/plotPanel.ts), a named plot the station panel
 * of its kind (SOW until it is sown; RENAME opens the sentence panel again);
 * a naming's answer plays the seal scene, and the first one Kesh's seeds.
 * Build mode (M2 Task 6, ui/buildMode.ts, render/pieces.ts): BUILD HERE in
 * a field's panel opens it; a piece picked from the side list becomes a
 * ghost on the pointer (or the pad's tile cursor), green where it fits, R or
 * Triangle turns it, Confirm sends the build, and the building moment plays
 * on the server's answer; a standing piece selected offers MOVE and TAKE
 * DOWN. Sleep, the away card and the toasts (M2 Task 7): SLEEP on the Writ
 * panel (and the Name screen) cuts to the sleep scene, which logs out; an
 * answer carrying an away card opens it over the holding (ui/awayCard.ts),
 * closed by any input, which does nothing else, and dismissed on the server
 * with away/seen; the toasts (ui/toasts.ts, a scene over everything) are
 * fed from the answers: a level gained in this session, the Writ under a
 * day or dark once per drain, a take-all's full store, a full pack.
 * Positions are the client's; every count comes from the server.
 */
export class HoldingScene extends Phaser.Scene {
  session!: RoamSession;
  controls!: Controls;
  world!: HoldingWorld;
  private plots!: PlotsLayer;
  private pieces!: PiecesLayer;
  private hud!: HoldingHud;
  private worldLayer!: Phaser.GameObjects.Layer;
  private hudLayer!: Phaser.GameObjects.Layer;
  private uiCam!: Phaser.Cameras.Scene2D.Camera;
  private worldFit: WorldFit = { zW: 1, w: 960, h: 540, x: 0, y: 0 };
  private uiFit: UiFit = { zU: 1, w: 480, h: 270 };
  private frame: ViewRect = { x: 0, y: 0, w: 480, h: 270 };
  /**
   * The world view in UI px as drawn, not rounded (`viewInUiExact`): what a press, the ghost's pointer and the
   * plot's hover tip (#567) are asked against for the margin. `frame` is rounded inwards for the HUD's layout, and
   * the strip between the two is ground (#561).
   */
  private pressView: ViewRect = { x: 0, y: 0, w: 480, h: 270 };
  private fitKey = '';
  private scroll = { x: 0, y: 0 };
  private camX = 0;
  private camY = 0;
  private prompt!: HintRow;
  private pad = { prev: [] as boolean[] };
  /** The left stick's last direction on a panel (−1, 0, 1 per axis), so a push moves the focus once. */
  private stick = { x: 0, y: 0 };
  /** The server's latest answers, and its clock against ours. */
  response: HoldingResponse | null = null;
  inventory: InventoryResponse | null = null;
  private offset = 0;
  /** A request is in flight: no other holding request until it answers. */
  busy = false;
  /** The read after a feed nobody answered is out: no feed until it is answered (`holdingFeeds`, #535). */
  feedReread = false;
  /**
   * The wait of the request that is out (`busy`): after `waitingLineMs` its refusal's place says "Still waiting for
   * the server." until its answer or its timeout (game/waitingLine.ts, #544). `readWait` is the same for the read
   * after a feed nobody answered, a wait of its own (FEED and FILL are held through it).
   */
  private readonly wait = new WaitingLine();
  private readonly readWait = new WaitingLine();
  private panel: StationPanel | null = null;
  /** The Writ panel and the Name screen (M2 Task 4a), one at a time, over the post. */
  private writPanel: WritPanel | null = null;
  /** The weapon rack's panel (M2 Task 8), open over the rack. */
  private rackPanel: RackPanel | null = null;
  private nameScreen: NameScreen | null = null;
  /** The plot sentence panel (M2 Task 5), over a plot. */
  private plotPanel: PlotPanel | null = null;
  private plotPanelFor: string | null = null;
  /** What follows the seal scene (Kesh's seeds after the first naming). */
  private afterSeal: (() => void) | null = null;
  /** Build mode (M2 Task 6): the side list, the plot it is open on, the ghost, the pad's tile cursor and the selected standing piece. */
  private build: BuildMode | null = null;
  private buildPlot: LayoutPlot | null = null;
  private ghost: Ghost | null = null;
  private cursor: TilePoint = { col: 0, row: 0 };
  private selectedPiece: string | null = null;
  /** The last tile a touch tap put the ghost on: a second tap there confirms. */
  private tapTile: TilePoint | null = null;
  /** The last tile the pointer gave this ghost on the world, null with none yet: where it stays while the pointer is on the HUD (`ghostFollowTile`, #538). */
  private ghostLast: TilePoint | null = null;
  /**
   * The tile a key step put the ghost on and where the pointer was then (canvas px), null with none: the ghost
   * stays there, wherever the pointer rests, until the mouse moves (`ghostKeyHolds`) or a button is pressed (GAME
   * DESIGN, Controls, "Aiming the ghost with keys", #566). MOVE pressed by a key holds the piece's tile the same way.
   */
  private keyTile: { tile: TilePoint; at: { x: number; y: number } } | null = null;
  /** The tile the ghost was last put on (`ghostTile`), null with no ghost yet: where a key's step starts from. */
  private ghostOn: TilePoint | null = null;
  /** The side list's focused control is being pressed by a key (Enter), not by a pointer or the pad. */
  private keyPress = false;
  /** The ghost's footprint (world px) as it was when the ghost came to its tile, named by piece and tile: where TURN is anchored through a turn (#554). */
  private turnAnchor: { anchor: string; rect: { x: number; y: number; w: number; h: number } } | null = null;
  /** The cycles each clock had landed when last looked, for the "+1" floats over the signposts and the trees. */
  private lastLanded: Record<string, number> = {};
  /** The talk box (M2 Task 4b): Kesh's lines, one at a time, and the menu of topics. */
  private readonly talk = new KeshTalk();
  private talkBox: TalkBox | null = null;
  /** What follows once the box closes (the Writ panel after the naming lines). */
  private afterTalk: (() => void) | null = null;
  /** The step whose toss was asked of the server, so a line asks once. */
  private tossAsked: unknown = null;
  /** The Old Letters sheet's ink, once loaded (the Name screen, the Writ panel, the HUD and the plots draw from it). */
  private letterSheet: LetterSheet | null = null;
  private floaters: Floater[] = [];
  /** The cycles the ring had completed when last looked, for the "+1" prediction. */
  private lastCycles = -1;
  private heartbeat: Phaser.Time.TimerEvent | null = null;
  /**
   * The press being handled went down inside a drawn HUD element, build mode's side list or TURN (`holdingPressOnHud`,
   * told by rectangle before the touch layer and the scene's own handlers act on it): it never reaches the ground
   * (#537, #538). Stale inside a game object's own `pointerdown` (a row, TURN, the chip, the pack button: Phaser
   * emits those before the scene's), where it still holds the press before; none of them reads it. Told against
   * `pressView`, the world view as drawn, not the rounded `frame` (#561).
   */
  private pressOnHud = false;
  /**
   * The same answer per pointer (Phaser's pointer id: the mouse and each finger) with where it went down (canvas px),
   * kept until its next press; stale in a game object's own `pointerdown`, as `pressOnHud` is. One of those does read
   * it: a row's press picks its piece, and the new ghost's first tile (`pickPiece` → `ghostTile()`) looks up this
   * pointer's entry, which is still the press before. Nothing depends on it: the pointer is inside the side list's
   * rectangle, which alone makes it "on the HUD" there, whatever the entry says (#561).
   */
  private readonly downs = new Map<number, { onHud: boolean; x: number; y: number }>();
  /** The ground a finger last tapped (world px), null when the last touch was no tap on the world: a finger's tip is that spot's (#536). */
  private tipSpot: { x: number; y: number } | null = null;
  /** The seal's tooltip while the pointer is over a named plot (LORE's line), on the UI layer. */
  private plotTipG!: Phaser.GameObjects.Graphics;
  private plotTip!: Text;
  /** The away card (M2 Task 7) while it is open, the card it shows, and the input that closes it (acted on next frame). */
  private away: AwayCardPanel | null = null;
  private awayCard: AwayCard | null = null;
  private awayDismiss = false;
  /** The left stick under the open card: whether it has been at rest since the card opened (`awayStickStep`, #617). */
  private awayStick: AwayStick = awayStickOpened();
  /** A feed is with the server (POST /api/writ/feed, until its answer is handled): SLEEP is not taken meanwhile (`holdingSleeps`). */
  /** When the feed now with the server was sent (the scene's clock), null with none out: it holds SLEEP back, for `feedSleepWaitMs` at most (#528). */
  private feedSentAt: number | null = null;
  /**
   * Kesh's first-feeding talk was opened in this opening of the holding: once. A feed nobody answered and the feed
   * sent again after it can both come back saying "first" (#530).
   */
  private firstFeedingTold = false;
  /** The `to` of the card last dismissed: an answer already in flight may still carry it; it comes back only if the dismissal failed. */
  private awayDismissedTo: string | null = null;
  /** Which drain each Writ toast was shown for, per Kindled, in localStorage. */
  private readonly writMemory = new WritToastMemory(defaultToastStorage());
  private readonly levelMemory = new LevelMemory(defaultToastStorage());
  /** The last error a request answered (playtests). */
  lastError = '';
  /**
   * This opening of the holding, create to shutdown. Phaser reuses the scene object, so "is it up?" is not enough:
   * `this.api` hands an answer only to the life that asked (game/sceneLife.ts, #517).
   */
  private readonly life = new SceneLife();
  /** The server's API for this scene: a request of an earlier life is never answered into this one. */
  private readonly api: Api = this.life.bind(api);
  /** Between create and shutdown: what arrives after the scene is gone is dropped (API answers by `this.api`). */
  private get alive(): boolean {
    return this.life.alive;
  }
  /** The touch layer (M2 Task 10): the stick, USE alone above the pack button, the gear. */
  touch!: TouchControls;
  /** The tap walk (M2 Task 10): the path being walked and what to use on arrival (null: plain ground). */
  private walk: { path: PathWalk; then: UseTarget | null } | null = null;
  /** A walk that just ended, its thing used next frame if the Kindled is in reach. */
  private arrived: UseTarget | null = null;

  constructor() {
    super('holding');
  }

  preload(): void {
    preloadSheets(this);
    preloadSpriteSheets(this);
    preloadTileSheet(this, HOLDING_SHEET);
    preloadFonts(this);
  }

  create(): void {
    registerSheetFrames(this);
    registerSpriteSheets(this);
    registerFonts(this);
    this.cameras.main.setBackgroundColor(Palette.hollow);
    this.worldLayer = this.add.layer();
    this.hudLayer = this.add.layer();
    this.pad = padEdgeState();
    this.response = null;
    this.inventory = null;
    this.busy = false;
    this.feedReread = false;
    this.wait.drop();
    this.readWait.drop();
    this.panel = null;
    this.writPanel = null;
    this.rackPanel = null;
    this.nameScreen = null;
    this.plotPanel = null;
    this.plotPanelFor = null;
    this.afterSeal = null;
    this.pressOnHud = false;
    this.downs.clear();
    this.tipSpot = null;
    this.ghostLast = null;
    this.keyTile = null;
    this.ghostOn = null;
    this.keyPress = false;
    this.turnAnchor = null;
    this.build = null;
    this.buildPlot = null;
    this.ghost = null;
    this.selectedPiece = null;
    this.tapTile = null;
    this.lastLanded = {};
    this.talkBox = null;
    this.afterTalk = null;
    this.tossAsked = null;
    this.talk.close();
    this.floaters = [];
    this.lastCycles = -1;
    this.lastError = '';
    this.away = null;
    this.awayCard = null;
    this.awayDismiss = false;
    this.awayDismissedTo = null;
    this.feedSentAt = null;
    this.firstFeedingTold = false;
    toastStore.queue.clear();
    toastStore.paused = false;
    // The toast strip: a scene over everything, the inventory included; stopped with this one.
    this.scene.launch('toasts');
    this.life.begin();
    if (!this.letterSheet)
      void loadLetterSheet().then(
        (sheet) => {
          if (!this.alive) return;
          this.letterSheet = sheet;
          this.plots.setSheet(sheet);
        },
        (err: unknown) => {
          console.warn(err);
        },
      );
    this.controls = new Controls(this, (p) => {
      const w = this.cameras.main.getWorldPoint(p.x, p.y);
      return { x: simPx(w.x), y: simPx(w.y) };
    });
    const layout = holdingLayout();
    this.session = new RoamSession(this.controls, layout);
    const tone: ClayTone = accountStore.current?.kindled?.clayTone ?? 'clay-grey-ochre';
    this.world = new HoldingWorld(
      this,
      this.worldLayer,
      layout,
      () => tuningStore.get().anim,
      tone,
      () => tuningStore.get().kesh,
      accountStore.current?.kindled?.remembrance ?? 'ash',
    );
    this.world.sitting = null;
    this.plots = new PlotsLayer(this, this.worldLayer, layout, () => tuningStore.get().plots);
    this.plots.setSheet(this.letterSheet);
    this.pieces = new PiecesLayer(
      this,
      this.worldLayer,
      this.hudLayer,
      layout,
      () => tuningStore.get().plots,
      (x, y) => this.worldToUi(x, y),
    );
    this.hud = new HoldingHud(
      this,
      this.hudLayer,
      (pointer) => {
        // The chip's click or tap is stop, but no HUD control acts under the sleep's sit or a seal scene: the press is
        // dropped and the action keeps running (GAME DESIGN #523). Under the away card it only closes the card (#527).
        // In build mode a right click is cancel, the scene's, never the chip's stop (#554).
        if (!this.zoneTakes(pointer)) return;
        if (holdingChipStops(this.cover())) this.stop();
      },
      (pointer) => {
        if (!this.zoneTakes(pointer)) return;
        this.openInventory();
      },
    );
    this.prompt = new HintRow(this, { backdrop: true }).setVisible(false);
    this.prompt.container.setDepth(DEPTH.prompt);
    this.hudLayer.add(this.prompt.container);
    // The plot's tip draws above the touch layer, the gear included, as over the HUD's panels (ART, readability.md §3,
    // #629; built in #631): the depth of the build-mode and plot-panel tips, under the mouse reticle. It was the
    // prompt's, and the gear (DEPTH.touch, in this same layer) was drawn through the line.
    this.plotTipG = this.add.graphics().setDepth(DEPTH.cursor - 1).setVisible(false);
    this.plotTip = body(this, 0, 0, PLOT_TEXT.SEAL_TIP, Palette.uiInk)
      .setDepth(DEPTH.cursor - 1)
      .setVisible(false);
    this.hudLayer.add([this.plotTipG, this.plotTip]);

    this.uiCam = this.cameras.add(0, 0, this.scale.width, this.scale.height);
    this.uiCam.ignore(this.worldLayer);
    this.cameras.main.ignore(this.hudLayer);
    this.cameras.main.setOrigin(0, 0);
    this.uiCam.setOrigin(0, 0);
    this.fitKey = '';
    this.fitCameras();
    menuCursor(this);

    // Where a press landed, by the rectangles as drawn, before the touch layer and the scene's handlers below act on
    // it (the stick this very touch anchors is not drawn yet): a press on the HUD never reaches the ground (#537),
    // nor does one in the margin round the world view, where no ground is drawn (#554),
    // and any touch takes the last tap's tip away (#536). Not before everything: Phaser emits each game object's own
    // `pointerdown` (render/button.ts: a row, TURN, the chip, the pack button) ahead of the scene's, so inside those
    // `pressOnHud` and `downs` still hold the press before this one. None of them depends on either: none reads
    // `pressOnHud`, and the one that reads `downs` (a row's pick, through `ghostTile()`) is inside the side list's
    // rectangle, which decides its answer alone (#552, #561).
    // A press also ends a key's hold on the ghost, here, before the click is handled: the ghost is the pointer's
    // again, so a click never builds away from the pointer (#566).
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      this.pressOnHud = holdingPressOnHud(this.uiCam.getWorldPoint(p.x, p.y), this.hudDrawnRects(), this.buildRects(), this.pressView);
      this.downs.set(p.id, { onHud: this.pressOnHud, x: p.x, y: p.y });
      // The hold is dropped here; where the ghost then stands is asked by the confirm itself (`confirmGhost`, #569).
      this.keyTile = null;
      this.tipSpot = holdingTipSpot(this.tipSpot, { kind: 'down', touch: p.wasTouch });
    });
    // The touch layer, before the scene's own pointer handler (it reads what is open before a tap changes it).
    this.walk = null;
    this.arrived = null;
    this.touch = new TouchControls(this, {
      mode: 'holding',
      layer: this.hudLayer,
      uiZoom: () => this.uiFit.zU,
      avoid: () => [...this.hud.panelRects(), ...(this.build ? [this.build.rect()] : [])],
      // The gear beside the purse on every device (#244); the touch layout places it among the thumb controls.
      gearAnchor: () => this.hud.purseRect,
      // USE whenever a prompt is up (ART's answer 3), the gear always.
      showing: (id) => id !== 'use' || this.prompt.container.visible,
      stickAllowed: () => !this.modalOpen(),
      // The away card, the talk box, build mode and the Name screen keep their own touches; the gear still works over them.
      // Under the sleep's sit or a seal scene no HUD control acts (#523): a press on the gear is taken only where back
      // would do something, and so the mouse over it shows the hand only there (ART, #524, #527; `gearHand`'s
      // `takes`); touch's USE is taken wherever the HUD acts (`holdingTouchClaims`, #528).
      claim: (_p, control) => holdingTouchClaims(control, this.cover()),
      onTap: (x, y, pointerId) => {
        this.touchTap(x, y, pointerId);
      },
      onControl: (id) => {
        // The gear (a tap, or a click on every device) is the menu binding (Esc): it closes what is open, else leaves for the start screen.
        if (id === 'gear') this.back();
      },
      onTouch: (zone) => {
        if (holdingTouchEndsWalk(zone, this.pressOnHud)) this.walk = null;
      },
    });
    this.controls.touch = this.touch.input;
    // A click on the gear is the gear's, never a mouse button for the roam.
    this.controls.pointerTaken = (p) => this.touch.hits(p);
    this.session.steer = (s, manual) => this.steerWalk(s, manual);

    // Keys from controls.json: the inventory opens the inventory, the menu key backs out (the panel first);
    // Enter presses the panel's focused button, the arrows and Tab move its focus.
    const kb = this.input.keyboard;
    const bind = (keys: string[], fn: () => void): void => {
      for (const k of keys) {
        const code = keyCodeFor(k);
        if (code !== undefined) kb?.addKey(code, true).on('down', fn);
      }
    };
    // The away card closes on the first key that goes down while it is up, and that key does nothing else: every
    // handler yields to it while it is open, and the card is closed at the start of the scene's next update (M2
    // Task 7). A held key's auto-repeat is not a press (`awayKeyCloses`, GAME DESIGN on #616, #617): Phaser passes on
    // the repeats of a key it has no key object for, and of one that went down before this scene had its keys.
    kb?.on('keydown', (e: KeyboardEvent) => {
      if (this.away && awayKeyCloses(e)) this.awayDismiss = true;
    });
    bind(keyboardKeys('inventory'), () => {
      this.inventoryBinding();
    });
    bind(keyboardKeys('menu'), () => {
      if (this.away) return;
      this.back();
    });
    // R turns the ghost (the `rotate` binding, M2 Task 6).
    bind(keyboardKeys('rotate'), () => {
      if (this.away) return;
      this.turnGhost();
    });
    kb?.on('keydown-ENTER', () => {
      if (this.away) return;
      if (this.talkBox) {
        this.keyNav = true;
        this.talkAdvance();
      } else if (this.build) {
        this.keyNav = true;
        if (this.ghost) this.confirmGhost();
        else {
          // MOVE pressed by a key starts its ghost on the piece and holds it there over a resting pointer (#566).
          this.keyPress = true;
          this.build.press();
          this.keyPress = false;
        }
      } else if (this.writPanel) {
        this.keyNav = true;
        this.writPanel.press();
      } else if (this.rackPanel) {
        this.keyNav = true;
        this.rackPanel.press();
      } else if (this.plotPanel) {
        this.keyNav = true;
        this.plotPanel.press();
      } else this.pressFocused();
    });
    // W A S D step the ghost a tile, as the arrows below do (move's fixed keys; with no ghost up they do nothing here).
    for (const key of ['W', 'A', 'S', 'D'])
      kb?.on(`keydown-${key}`, (e: KeyboardEvent) => {
        if (this.away || this.talkBox || !this.build) return;
        this.stepGhostByKey(key, e.repeat);
      });
    for (const key of ['LEFT', 'RIGHT', 'TAB'])
      kb?.on(`keydown-${key}`, (e: KeyboardEvent) => {
        if (this.away) return;
        if (this.talkBox) {
          this.keyNav = true;
          if (key === 'TAB') this.talk.moveFocus(1);
          this.syncTalk();
        } else if (this.build) {
          this.keyNav = true;
          if (key === 'TAB') this.build.moveFocus(1);
          else this.stepGhostByKey(key, e.repeat);
        } else if (this.writPanel) {
          this.keyNav = true;
          if (key === 'TAB') this.writPanel.moveFocus(1);
          else this.writPanel.moveSide(key === 'LEFT' ? -1 : 1);
        } else if (this.rackPanel) {
          this.keyNav = true;
          if (key === 'TAB') this.rackPanel.moveFocus(1);
        } else if (this.plotPanel) {
          this.keyNav = true;
          if (key === 'TAB') this.plotPanel.moveFocus(1);
          else this.plotPanel.moveSide(key === 'LEFT' ? -1 : 1);
        } else this.moveFocus(1);
      });
    for (const key of ['UP', 'DOWN'])
      kb?.on(`keydown-${key}`, (e: KeyboardEvent) => {
        if (this.away) return;
        if (this.talkBox) {
          this.keyNav = true;
          this.talk.moveFocus(key === 'UP' ? -1 : 1);
          this.syncTalk();
          return;
        }
        if (this.build) {
          this.keyNav = true;
          // With a ghost up the arrows are the ghost's, and the list's focus stays put (#565); with none, the list's.
          if (this.ghost) this.stepGhostByKey(key, e.repeat);
          else this.build.moveFocus(key === 'UP' ? -1 : 1);
          return;
        }
        if (this.writPanel) {
          this.keyNav = true;
          this.writPanel.moveFocus(key === 'UP' ? -1 : 1);
        } else if (this.rackPanel) {
          this.keyNav = true;
          this.rackPanel.moveFocus(key === 'UP' ? -1 : 1);
        } else if (this.plotPanel) {
          this.keyNav = true;
          this.plotPanel.moveFocus(key === 'UP' ? -1 : 1);
        }
      });

    // A tap on the world is Use (interact is E, Cross or a tap); taps on the HUD's zones are theirs. While the
    // talk box shows a line, a click or tap anywhere advances it (the menu's rows take their own presses).
    this.input.on(
      'pointerdown',
      (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
        // Which of these, and in what order, is `holdingPointerDown`'s (game/holdingView.ts, tested): a mouse button
        // or a touch closes the away card and does nothing else. In build mode the right button cancels once wherever
        // it lands: on the ground, the list, a row, MOVE, TAKE DOWN, the chip, the pack button or the gear (their own
        // zones let it be, `buildZoneTakes`; the gear acts on the left button only); this is the one place that
        // cancels for it (GAME DESIGN 2026-12-25, #554). A touch on the gear or USE, or a click on the gear, is the
        // touch layer's alone. A tap on the world walks there and uses what it lands on: the touch layer's tap
        // (touchTap), not this handler.
        const does = holdingPointerDown({
          away: this.away !== null,
          build: this.build !== null,
          right: p.button === 2,
          touchHit: this.touch.hits(p),
          talkBox: this.talkBox !== null,
          talkLine: this.talk.step.kind === 'line',
          overObject: over.length > 0,
        });
        if (does === 'dismiss-away') this.awayDismiss = true;
        else if (does === 'cancel') this.back();
        else if (does === 'talk-advance') this.talkAdvance();
        else if (does === 'build') this.buildPointer(p, this.pressOnHud);
      },
    );
    const offDevice = deviceStore.subscribe(() => {
      menuCursor(this);
    });
    this.heartbeat = this.time.addEvent({
      delay: HOLDING_HEARTBEAT_MS,
      loop: true,
      callback: () => {
        this.refresh();
      },
    });
    // For this opening only (`life.end()` on shutdown takes it off): Phaser keeps the scene's emitter between
    // starts, so a plain `on` here added one more refresh per resume with every start of the scene (#530).
    this.life.listen(this.events, Phaser.Scenes.Events.RESUME, () => {
      this.pad = padEdgeState();
      this.refresh();
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.life.end();
      offDevice();
      this.touch.destroy();
      this.session.steer = null;
      this.walk = null;
      this.closeTalk();
      this.closeNameScreen();
      this.closeWritPanel();
      this.closeRackPanel();
      this.closePlotPanel();
      this.closeBuild();
      this.dropAway();
      this.scene.stop('toasts');
      this.pieces.destroy();
      this.plots.destroy();
      this.controls.dispose();
      this.heartbeat?.remove();
      this.heartbeat = null;
    });
    this.refresh();
  }

  /** The cameras on the canvas (every frame; acts on a change): the world view centred at zW, the UI over it at zU. */
  private fitCameras(): boolean {
    const Wd = this.scale.width;
    const Hd = this.scale.height;
    const view = tuningStore.get().view;
    const key = `${Wd}x${Hd}:${view.widthPx},${view.minWidthPx},${view.minHeightPx},${view.maxHeightPx}`;
    if (key === this.fitKey) return false;
    this.fitKey = key;
    const w = fitWorldView(Wd, Hd, view);
    this.worldFit = w;
    this.uiFit = fitUi(Wd, Hd);
    this.frame = viewInUi(w, this.uiFit.zU);
    this.pressView = viewInUiExact(w, this.uiFit.zU);
    this.cameras.main.setViewport(w.x, w.y, w.w * w.zW, w.h * w.zW).setZoom(w.zW);
    this.uiCam.setViewport(0, 0, Wd, Hd).setZoom(this.uiFit.zU).setScroll(0, 0);
    this.hud.setFrame(this.frame);
    if (this.panel) this.placePanel(this.panel);
    return true;
  }

  /**
   * The bodies a HUD panel must not hide (readability.md "The HUD never hides
   * the room", ART on #95): the Kindled (the run's box round its feet) and
   * Kesh while he can be talked to (his drawn pixels); props never count, his
   * rock included. On the UI grid, rounded outwards.
   */
  private bodyRects(): UiRect[] {
    const p = this.session.position();
    const a = this.toUi(Math.round(p.x) - 8, Math.round(p.y) - 14);
    const b = this.toUi(Math.round(p.x) + 8, Math.round(p.y) + 10);
    const rects: UiRect[] = [outward(a, b)];
    const k = this.world.keshBox();
    if (k) rects.push(outward(this.worldToUi(k.x, k.y), this.worldToUi(k.x + k.w, k.y + k.h)));
    return rects;
  }

  /** A point of the world in world px on the UI grid (UI px). */
  private worldToUi(x: number, y: number): { x: number; y: number } {
    const w = this.worldFit;
    const z = this.uiFit.zU;
    return { x: (w.x + (x - this.scroll.x) * w.zW) / z, y: (w.y + (y - this.scroll.y) * w.zW) / z };
  }

  /** A point of the world (sim px) on the UI grid (UI px). */
  toUi(x: number, y: number): { x: number; y: number } {
    const w = this.worldFit;
    const z = this.uiFit.zU;
    return {
      x: (w.x + (worldPx(x) - this.scroll.x) * w.zW) / z,
      y: (w.y + (worldPx(y) - this.scroll.y) * w.zW) / z,
    };
  }

  /** The world view in UI px (playtests). */
  viewFrame(): Readonly<ViewRect> {
    return this.frame;
  }

  /** The UI camera's zoom, device px per UI px (playtests map UI px to the page). */
  uiZoom(): number {
    return this.uiFit.zU;
  }

  /** The server's clock now, from the latest answer's offset. */
  serverNow(): number {
    return serverTime(this.offset, Date.now());
  }

  // --- The server ------------------------------------------------------

  private take(res: Awaited<ReturnType<Api['holding']>>): boolean {
    if (!res.ok) {
      this.lastError = res.message;
      return false;
    }
    this.response = res.value;
    this.offset = clockOffset(res.value.now, Date.now());
    this.lastCycles = res.value.activity ? cyclesDone(res.value.activity, this.serverNow()) : -1;
    // The cycle clocks as answered: a float only for a cycle that lands while watching, never for the settle's.
    this.lastLanded = Object.fromEntries(
      Object.entries(res.value.cycles).map(([id, c]) => [id, cyclesLanded(c, this.serverNow())]),
    );
    this.lastError = '';
    // The plots (M2 Task 5): drawn once the island has a Name; a named plot's signpost is a pillar for the roam.
    this.plots.sync(res.value.plots, res.value.writ.name !== null, res.value.writ);
    // The pieces standing in the plots (M2 Task 6): drawn, and pillars for the roam with the signposts.
    this.pieces.sync(res.value.plots);
    this.session.setSolidPlots(namedPlotIds(res.value), plotPieceTiles(res.value.plots));
    this.syncPanel();
    this.syncWritPanel();
    this.syncNameScreen();
    this.syncRackPanel();
    // The weapons owned and not taken hang on the rack's pegs (#256).
    this.world.setRack(res.value.rack);
    this.syncPlotPanel();
    this.syncBuild();
    this.syncAway();
    // A skill's level above the last this account saw is a toast (M2 Task 7; GAME DESIGN: an absence under 30 min
    // shows no card, but its toasts show on return); none on an answer carrying the card, which says it, and none
    // with nothing remembered (a new browser). The levels seen are written on every answer.
    const who = this.who();
    for (const up of levelUps(this.levelMemory.read(who), res.value)) {
      const toast = skillLevelToast(up.skill, up.level);
      toastStore.post('skill-level', toast.text, toast.glyph);
    }
    this.levelMemory.write(who, skillLevels(res.value));
    return true;
  }

  /**
   * The heartbeat: GET /api/holding (settles) and the inventory (the pack's fill, the purse). Also the read after a
   * request nobody answered (`reread`); `then` runs once the holding's answer has been taken.
   */
  refresh(then?: () => void, answered?: () => void): void {
    void this.api.holding().then((res) => {
      if (!this.alive) return;
      // Answered, whatever it says (the server, or the request's timeout).
      answered?.();
      if (this.take(res)) then?.();
    });
    void this.api.inventory().then((res) => {
      if (!this.alive || !res.ok) return;
      this.inventory = res.value;
      // An unsown field's panel reads the pack and the store (whether a seed is held, #545).
      this.syncPanel();
      this.syncWritPanel();
      // Build mode's list counts the store: the holding's answer may land first and sync it with the old counts.
      this.syncBuild();
    });
  }

  private request(
    call: () => ReturnType<Api['holding']>,
    then?: () => void,
    refused?: (message: string) => void,
    waiting?: WaitingPlace,
  ): void {
    if (this.busy) return;
    this.busy = true;
    // The waiting line goes where `refused` puts its line; a request with no such place shows none (#544).
    this.wait.begin(this.time.now, waiting ?? null);
    void call().then((res) => {
      if (!this.alive) return;
      this.busy = false;
      this.wait.end();
      if (this.take(res)) then?.();
      else {
        refused?.(this.lastError);
        this.reread(res);
      }
    });
  }

  /**
   * After a request that changes something: if nobody answered it (`unanswered`: a network error, the request's
   * timeout, an answer that is not the API's), the server may have applied it all the same, so the holding and the
   * inventory are read again and the screen shows what is true, under the "can't reach the server" line the caller
   * has shown (#530). A refusal in the server's words needs none: nothing was done. `then` runs once that read has
   * landed. If the read is not answered either, or the server applies the request only after it, the heartbeat's
   * next answer brings it. `answered` runs when the read is answered at all (also by its timeout), before `then`.
   * Answers whether a read was sent.
   */
  private reread(res: Awaited<ReturnType<Api['holding']>>, then?: () => void, answered?: () => void): boolean {
    if (!unanswered(res)) return false;
    this.refresh(then, answered);
    return true;
  }

  /** Work here (or switch here): POST /api/holding/work. */
  work(stationId: string): void {
    this.request(
      () => this.api.holdingWork({ stationId }),
      undefined,
      (message) => {
        this.panelResult(stationId, message);
      },
      (on) => {
        this.panelWaiting(stationId, on);
      },
    );
  }

  /**
   * Stop the action: the chip, or the panel's STOP WORKING. Its refusal shows nowhere (the chip has no line of its
   * own, and the panel's STOP passes none either), so an unanswered stop shows no waiting line: no place, no line
   * (readability.md §4, #544).
   */
  stop(): void {
    if (!this.response?.activity) return;
    this.request(() => this.api.holdingStop());
  }

  /**
   * Take all: what fits of the basket into the store. What moved floats over
   * the station as "+3", the float the cycles use; "Store: … full." is the
   * one panel line, when it applies (GAME DESIGN 2026-10-18).
   */
  takeAll(stationId: string): void {
    this.request(
      () => this.api.holdingTake({ stationId }),
      () => {
        const take = this.response?.take;
        if (take) {
          const text = takeFloat(take);
          if (text) this.float(text, stationId);
          // "Store: twisted logs full." is a toast since Task 7, no longer the panel's line.
          const full = storeFullToast(take);
          if (full) toastStore.post('store-full', full.text, full.glyph);
        }
        void this.api.inventory().then((res) => {
          if (this.alive && res.ok) this.inventory = res.value;
        });
      },
      (message) => {
        this.panelResult(stationId, message);
      },
      (on) => {
        this.panelWaiting(stationId, on);
      },
    );
  }

  /** Sow a named field (M2 Task 5): POST /api/plots/sow; a refusal is the panel's one line. */
  sow(plotId: string): void {
    this.request(
      () => this.api.plotsSow({ plotId }),
      () => {
        void this.api.inventory().then((res) => {
          if (this.alive && res.ok) this.inventory = res.value;
        });
      },
      (message) => {
        this.panelResult(plotId, message);
      },
      (on) => {
        this.panelWaiting(plotId, on);
      },
    );
  }

  /** The station panel's one line (a refusal or the full-store line), with the inventory's blink-and-hold timing. */
  private panelResult(stationId: string, line: string): void {
    if (this.panel?.id !== stationId) return;
    this.panel.waiting = false;
    this.panel.result.setText(line).setTint(Palette.uiInk).setVisible(true);
    this.panel.resultAt = this.time.now;
    this.placePanel(this.panel);
  }

  /**
   * The waiting line in the station panel's result row (readability.md §4, "The waiting line", #544): in
   * `uiInkMuted`, solid, there while `on`; the row comes and goes with it. Called every frame while the panel's
   * request is out; a panel opened on another station meanwhile shows nothing.
   */
  private panelWaiting(stationId: string, on: boolean): void {
    const p = this.panel;
    if (p?.id !== stationId || p.waiting === on) return;
    p.waiting = on;
    if (on) {
      p.result.setText(STILL_WAITING).setTint(Palette.uiInkMuted).setVisible(true);
      p.resultAt = -1;
    } else p.result.setVisible(false);
    this.placePanel(p);
  }

  // --- Interaction -------------------------------------------------------

  /** Whether the island has a Name: the plots appear only once it does. */
  private get named(): boolean {
    return this.response?.writ.name !== null && this.response?.writ.name !== undefined;
  }

  /** The station part in reach of the Kindled, if any (the prompt's rules and range; a reserved spot never is; the plots once named). */
  private near(): NearStation | null {
    const p = this.session.position();
    return nearestStationPart(
      p.x,
      p.y,
      tuningStore.get().juice.promptRangePx,
      this.session.layout,
      this.named,
    );
  }

  /**
   * Use: the post opens the Writ panel (the Name screen first, unnamed); the store opens the inventory with the
   * store pane; the weapon rack opens the rack panel (M2 Task 8); a tree or the outcrop opens its panel; an unnamed plot the plot sentence panel, a named plot its
   * station panel; the Talk spot across the water from Kesh opens the talk box, and while it is open Use advances it.
   * Under the sleep's sit or a seal scene it does nothing (`holdingUse`, #520).
   */
  private use(): void {
    const does = holdingUse(this.cover());
    if (does === 'away') this.awayDismiss = true;
    else if (does === 'talk') this.talkAdvance();
    else if (does === 'close-writ') this.closeWritPanel();
    else if (does === 'close-rack') this.closeRackPanel();
    else if (does === 'close-plot') this.closePlotPanel();
    else if (does === 'close-panel') this.closePanel();
    if (does !== 'reach') return;
    const p = this.session.position();
    if (nearKesh(p.x, p.y, tuningStore.get().juice.promptRangePx, this.session.layout)) {
      this.useTarget({ kind: 'kesh' });
      return;
    }
    const near = this.near();
    if (near) this.useTarget({ kind: 'part', near });
  }

  /** Use one thing: Kesh's Talk, a plot (its sentence panel unnamed, else its station panel), or a station by its kind. */
  private useTarget(target: UseTarget): void {
    this.walk = null;
    if (target.kind === 'kesh') {
      this.openTalk('talk');
      return;
    }
    const { near } = target;
    if (near.plot) {
      const view = plotOf(this.response, near.plot.id);
      if (!view) return;
      if (view.ground === null) this.openPlotPanel(near.plot.id);
      else this.openPanel(near.plot.id);
      return;
    }
    const { station } = near;
    if (!station) return;
    if (station.kind === 'post') this.openWrit();
    else if (station.kind === 'store') this.openInventory();
    else if (station.kind === 'rack') this.openRackPanel();
    else this.openPanel(station.id);
  }

  // --- Touch (M2 Task 10) ------------------------------------------------------

  /** What is over the holding, one flag each: what Use, back and the inventory decide by (`holdingUse`, `holdingBack`, `holdingOpensInventory`). */
  private cover(): HoldingCover {
    return {
      away: this.away !== null,
      sitting: this.world.sitting !== null,
      sealing: this.plots.sealing !== null,
      nameScreen: this.nameScreen !== null,
      talkBox: this.talkBox !== null,
      writPanel: this.writPanel !== null,
      rackPanel: this.rackPanel !== null,
      plotPanel: this.plotPanel !== null,
      build: this.build !== null,
      panel: this.panel !== null,
    };
  }

  /** Whether something covers the holding: a panel, the talk box, build mode, the away card, the sleep or the seal scene. */
  private modalOpen(): boolean {
    return (
      this.panel !== null ||
      this.writPanel !== null ||
      this.rackPanel !== null ||
      this.nameScreen !== null ||
      this.talkBox !== null ||
      this.plotPanel !== null ||
      this.build !== null ||
      this.away !== null ||
      this.world.sitting !== null ||
      this.plots.sealing !== null
    );
  }

  /** A UI point on the world, in world px (through the world camera). */
  private uiToWorld(x: number, y: number): { x: number; y: number } {
    const w = this.worldFit;
    const z = this.uiFit.zU;
    return { x: (x * z - w.x) / w.zW + this.scroll.x, y: (y * z - w.y) / w.zW + this.scroll.y };
  }

  /**
   * A touch tap (UI px, where it went down; on nothing a zone or a panel
   * takes): with a panel open, a tap outside it closes it (Circle's meaning,
   * on the HUD too); else tap to walk and use (holding.md §6), unless it went
   * down inside a drawn HUD element (the purse, the toast strip: #537), which
   * walks nowhere, uses nothing and leaves a walk under way alone. A tap that
   * reaches the ground is the one a finger's tip comes from (#536). Decided by `holdingTouchTap` and
   * `holdingTipSpot` (game/holdingView.ts, tested).
   */
  private touchTap(x: number, y: number, pointerId: number): void {
    const open = this.panel?.rect ?? this.writPanel?.rect() ?? this.rackPanel?.rect() ?? this.plotPanel?.rect() ?? null;
    const does = holdingTouchTap({
      cover: this.cover(),
      panel: open ? (inside(open, x, y) ? 'inside' : 'outside') : null,
      onHud: this.downs.get(pointerId)?.onHud ?? holdingPressOnHud({ x, y }, this.hudDrawnRects(), [], this.pressView),
    });
    this.tipSpot = holdingTipSpot(this.tipSpot, { kind: 'tap', does, at: this.uiToWorld(x, y) });
    if (does === 'close') this.back();
    else if (does === 'ground') this.tapWorld(x, y);
  }

  /** What a tap on the world (world px) lands on: a station's prop, Kesh or his rock, a plot once the island is named; or nothing. */
  private thingAt(wx: number, wy: number): UseTarget | null {
    const layout = this.session.layout;
    const prop = this.world.propAt(wx, wy);
    if (prop) {
      if (prop.stationId === null) return { kind: 'kesh' };
      const station = layout.stations.find((st) => st.id === prop.stationId);
      const r = prop.rect;
      const part = station?.parts.find((pt) => pt.rect.col === r.col && pt.rect.row === r.row && pt.rect.cols === r.cols && pt.rect.rows === r.rows);
      if (station && part && !station.reserved) return { kind: 'part', near: { id: station.id, station, plot: null, part } };
    }
    const k = this.world.keshBox();
    if (k && inside(k, wx, wy)) return { kind: 'kesh' };
    if (this.named) {
      const plot = plotAtWorld(wx, wy, layout);
      if (plot) return { kind: 'part', near: { id: plot.id, station: null, plot, part: plot.station } };
    }
    return null;
  }

  /** Where a thing is used from (sim px): the Talk spot, or the part's interact point. */
  private targetSpot(target: UseTarget): { x: number; y: number } {
    return target.kind === 'kesh' ? talkSpot(this.session.layout) : interactPoint(target.near.part);
  }

  private inReach(target: UseTarget): boolean {
    const p = this.session.position();
    const at = this.targetSpot(target);
    return Math.hypot(at.x - p.x, at.y - p.y) <= tuningStore.get().juice.promptRangePx;
  }

  /**
   * Tap to walk and use (GAME DESIGN 2026-10-20): on a thing in reach, Use it
   * now; out of reach, walk to its interact point and Use it on arrival; on
   * plain ground, walk there (the nearest walkable tile when it is solid or
   * void). No path: no walk.
   */
  private tapWorld(x: number, y: number): void {
    this.walk = null;
    const w = this.uiToWorld(x, y);
    const target = this.thingAt(w.x, w.y);
    if (target) {
      if (this.inReach(target)) {
        this.useTarget(target);
        return;
      }
      const at = this.targetSpot(target);
      this.walkTo(tileOfSim(at.x, at.y), target);
      return;
    }
    const goal = walkGoal(this.session.tiles, tileOfSim(simPx(w.x), simPx(w.y)));
    if (goal) this.walkTo(goal, null);
  }

  private walkTo(goal: TilePoint, then: UseTarget | null): void {
    const p = this.session.position();
    const path = findPath(this.session.tiles, tileOfSim(p.x, p.y), goal);
    if (!path) return;
    const points = waypoints(path);
    const centre = { x: (goal.col + 0.5) * TILE_SIZE_PX, y: (goal.row + 0.5) * TILE_SIZE_PX };
    this.walk = { path: new PathWalk(points.length > 0 ? points : [centre]), then };
  }

  /** The roam's autopilot each tick while walking: any stick or key, or something opening, ends the walk. */
  private steerWalk(s: RoamState, manual: boolean): { x: number; y: number } | null {
    const walk = this.walk;
    if (!walk) return null;
    if (manual || this.modalOpen()) {
      this.walk = null;
      return null;
    }
    const v = walk.path.step(s.x / SUB, s.y / SUB);
    if (v) return v;
    this.walk = null;
    this.arrived = walk.then;
    return null;
  }

  // --- The Writ (M2 Task 4a) ----------------------------------------------------

  /** The post's Use: the Name screen while the island has no Name, else the Writ panel. */
  private openWrit(): void {
    if (!this.response) return;
    if (this.response.writ.name === null) this.openNameScreen();
    else this.openWritPanel();
  }

  /** How the UI grid maps to CSS px for the Name screen's DOM input: the UI camera sits at zU over the whole canvas. */
  private cssMap(): { zoom: number; x: number; y: number } {
    return uiToCss(this.game.canvas, { ui: this.uiFit, origin: { x: 0, y: 0 } });
  }

  private openNameScreen(): void {
    this.closePanel();
    this.closeWritPanel();
    if (this.nameScreen) return;
    this.session.held = true;
    // The DOM input has the keyboard: the plugin's captures (WASD, E, I) would swallow the typing, so they
    // stop preventing the default while the screen is open; the scene's handlers ignore Use and the
    // inventory key meanwhile, the roam is held, and Esc still backs out through the menu key.
    const kb = this.input.keyboard;
    if (kb) kb.manager.preventDefault = false;
    this.nameScreen = new NameScreen({
      scene: this,
      layer: this.hudLayer,
      frame: () => this.frame,
      cssMap: () => this.cssMap(),
      sheet: () => this.letterSheet,
      showFocus: () => this.showFocus(),
      submit: (name) => this.nameIsland(name),
      sleep: () => {
        this.sleep();
      },
    });
  }

  private closeNameScreen(): void {
    if (!this.nameScreen) return;
    this.nameScreen.destroy();
    this.nameScreen = null;
    const kb = this.input.keyboard;
    if (kb) {
      kb.manager.preventDefault = true;
      // Keys typed into the input were seen going down and up; none stays held.
      kb.resetKeys();
    }
    this.session.held = false;
  }

  /**
   * POST /api/writ/name: the server's answer decides; a refusal shows its message in one line; an accepted Name flares, then the panel opens.
   * Answers whether the Name was sent: not while another request is out (the chip's STOP, pressed on the Name screen),
   * and the screen then does not wait for an answer (`NameGate`).
   */
  private nameIsland(name: string): boolean {
    if (this.busy) return false;
    this.busy = true;
    this.wait.begin(this.time.now, (on) => {
      this.nameScreen?.setWaiting(on);
    });
    void this.api.writName({ name }).then((res) => {
      if (!this.alive) return;
      this.busy = false;
      this.wait.end();
      const screen = this.nameScreen;
      if (!screen) {
        // SLEEP closed the screen meanwhile: the HUD still takes what the server said.
        if (res.ok) this.take(res);
        return;
      }
      if (!res.ok) {
        // Shown only while no Name is accepted: a heartbeat may have shown the island named, and started the flare,
        // before this answer (its timeout) came (`NameGate.refuse`).
        screen.setError(res.message);
        // Nobody answered: the island may be named all the same. The read after it says so, and the screen flares
        // then (`syncNameScreen`) instead of sending the Name again into `already-named`.
        this.reread(res);
        return;
      }
      // The answer names the island: `take` flares the screen (`syncNameScreen`).
      if (!this.take(res) || !this.response?.writ.letters) screen.setError('');
    });
    return true;
  }

  /**
   * The Name screen is open only while the island has no Name. Once an answer says it has one (the naming's own
   * answer; the read after a naming nobody answered, #530; a heartbeat, when it was named from another page), the
   * screen flares it and goes on as after its own naming.
   */
  private syncNameScreen(): void {
    const letters = this.response?.writ.letters;
    if (this.nameScreen && letters) this.nameScreen.accept(letters);
  }

  private openWritPanel(): void {
    this.closePanel();
    this.closeRackPanel();
    if (this.writPanel) return;
    this.session.held = true;
    this.writPanel = new WritPanel({
      scene: this,
      layer: this.hudLayer,
      frame: () => this.frame,
      sheet: () => this.letterSheet,
      showFocus: () => this.showFocus(),
      feed: (itemId, count) => {
        this.feedWrit({ itemId, count });
      },
      fill: () => {
        this.feedWrit({ fill: true });
      },
      sleep: () => {
        this.sleep();
      },
    });
    this.syncWritPanel();
    // Opening the panel is an interaction: the Writ and the Sparkglass it shows are fresh.
    this.refresh();
  }

  private closeWritPanel(): void {
    if (!this.writPanel) return;
    this.writPanel.destroy();
    this.writPanel = null;
    this.session.held = false;
  }

  /** The panel's lines from the latest answers (the holding and the inventory). */
  private syncWritPanel(): void {
    if (this.writPanel && this.response)
      this.writPanel.sync(this.response.writ, this.inventory, this.serverNow());
  }

  // --- The weapon rack (M2 Task 8) ----------------------------------------------

  /** Use on the rack: the rack panel (ui/rackPanel.ts), the rows from the latest answer's `rack`. */
  private openRackPanel(): void {
    this.closePanel();
    this.closeWritPanel();
    this.closePlotPanel();
    if (this.rackPanel) return;
    this.session.held = true;
    this.rackPanel = new RackPanel({
      scene: this,
      layer: this.hudLayer,
      frame: () => this.frame,
      showFocus: () => this.showFocus(),
      choose: (weaponId) => {
        this.chooseWeapon(weaponId);
      },
    });
    this.syncRackPanel();
    // Opening the panel is an interaction: what hangs there is fresh.
    this.refresh();
  }

  private closeRackPanel(): void {
    if (!this.rackPanel) return;
    this.rackPanel.destroy();
    this.rackPanel = null;
    this.session.held = this.panel !== null || this.writPanel !== null || this.plotPanel !== null || this.build !== null;
  }

  private syncRackPanel(): void {
    if (this.rackPanel && this.response) this.rackPanel.sync(this.response.rack);
  }

  /** TAKE (and the playtests): POST /api/holding/rack/choose; the rows redraw from the answer; a refusal is the panel's footer line. */
  chooseWeapon(weaponId: string): void {
    this.request(
      () => this.api.rackChoose({ weaponId }),
      undefined,
      (message) => {
        this.rackPanel?.setResult(message);
      },
      (on) => {
        this.rackPanel?.setWaiting(on);
      },
    );
  }

  /** POST /api/writ/feed: the face relights from the answer, never ahead of it; a refusal is the panel's one line. */
  private feedWrit(body: Parameters<Api['writFeed']>[0]): void {
    // Nor while the read after a feed nobody answered is out: the panel still shows the Writ unfed, and a second
    // feed would feed again (`holdingFeeds`, #535).
    if (!holdingFeeds({ busy: this.busy, rereading: this.feedReread })) return;
    this.busy = true;
    // SLEEP waits for this answer (`holdingSleeps`, #525): it may open Kesh's first-feeding talk. Not for ever: a feed
    // the server never answers holds it back for `feedSleepWaitMs` (`holdingFeedHoldsSleep`, #528).
    // The request's own timeout (`requestTimeoutMs`, longer) answers such a feed in the end and frees FEED (#530).
    this.feedSentAt = this.time.now;
    const waitingPlace: WaitingPlace = (on) => {
      this.writPanel?.setWaiting(on);
    };
    this.wait.begin(this.time.now, waitingPlace);
    const fedBefore = this.response?.writ.fedAt ?? null;
    const emptyBefore = this.response?.writ.emptyAt ?? null;
    void this.api.writFeed(body).then((res) => {
      if (!this.alive) return;
      this.busy = false;
      this.feedSentAt = null;
      this.wait.end();
      if (!res.ok) {
        const panel = this.writPanel;
        let line = panel?.setResult(res.message) ?? null;
        // Nobody answered: the Writ may be fed all the same. The read after it relights the face and the counts,
        // and tells a first feeding as its own answer would have (#530). FEED is held until that read is answered
        // (#535). If it shows the feed landed, this feed's "can't reach the server" line goes at once: beside a fed
        // Writ its "Try again" would have the player feed twice (`holdingFeedLineGoes`, #534).
        this.feedReread = this.reread(
          res,
          () => {
            const showing = panel !== null && panel === this.writPanel ? panel.shownResult : null;
            if (panel && line !== null && this.response && holdingFeedLineGoes({ emptyBefore, emptyAfter: this.response.writ.emptyAt, line, showing }))
              panel.clearResult(line);
            this.afterFeeding(fedBefore);
          },
          () => {
            this.feedReread = false;
            // The read's own wait is over. If its waiting line had taken the row from "can't reach the server",
            // that line returns for its usual time (GAME DESIGN, #539); `then` above still takes it away at once,
            // in this same frame, when the read shows the feed landed.
            if (this.readWait.end() && panel !== null && panel === this.writPanel) line = panel.setResult(res.message);
          },
        );
        // The read is a wait of its own, counted from its sending: FEED and FILL are held through it (#544).
        if (this.feedReread) this.readWait.begin(this.time.now, waitingPlace);
        return;
      }
      if (!this.take(res)) return;
      void this.api.inventory().then((inv) => {
        if (this.alive && inv.ok) {
          this.inventory = inv.value;
          this.syncWritPanel();
        }
      });
      this.afterFeeding(fedBefore);
    });
  }

  /**
   * Once the server has accepted a Name, after 4a's flare: Kesh's line across
   * the water, the Narrator, the hint, the tile's toss (LORE), then the Writ
   * panel opens.
   */
  private afterNaming(): void {
    this.openTalk('afterNaming', () => {
      this.openWritPanel();
    });
  }

  /**
   * Once a feed has landed: the first time (`writ.fedAt` went from null to set), Kesh's line (LORE). Not under the
   * sleep's sit, where an answer can land once the wait for it has run out and SLEEP was taken (#528): nothing opens
   * there, and the line is not told (`holdingTellsFirstFeeding`).
   */
  private afterFeeding(fedBefore: string | null): void {
    if (!this.response || this.firstFeedingTold) return;
    const sitting = this.world.sitting !== null;
    if (!holdingTellsFirstFeeding({ fedBefore, fedAfter: this.response.writ.fedAt, sitting })) return;
    this.firstFeedingTold = true;
    this.openTalk('afterFirstFeeding');
  }

  /**
   * SLEEP (M2 Task 7, GAME DESIGN): the panel closes, the Kindled turns to the post and sits down against it (the
   * `sit` row when the sheet has it, else idle, held) for `sleepSitMs`, then, where the sheet has `lie_down` (#275),
   * lies down in the same facing for `sleepLieMs` (`sleepPose`), then the scene cuts, with no fade, to the sleep
   * scene, which logs out after `sleepMs`. This scene's shutdown stops the heartbeat; the active action keeps
   * running on the server up to the cap. A press while a feed is with the server is dropped (`holdingSleeps`, #525):
   * its answer may open Kesh's `afterFirstFeeding` talk, which must not open under the sit. A feed still unanswered
   * after `feedSleepWaitMs` no longer holds it back (#528): SLEEP is the log-out and must not die with a connection.
   */
  private sleep(): void {
    const feeding = holdingFeedHoldsSleep(this.feedSentAt, this.time.now, FEED_SLEEP_WAIT_MS);
    if (!holdingSleeps({ sitting: this.world.sitting !== null, feeding })) return;
    this.closeWritPanel();
    this.closeNameScreen();
    this.session.held = true;
    const p = this.session.position();
    const post = this.session.layout.stations.find((s) => s.kind === 'post')?.parts[0];
    const at = post
      ? {
          x: (post.rect.col + post.rect.cols / 2) * TILE_SIZE_PX,
          y: (post.rect.row + post.rect.rows) * TILE_SIZE_PX,
        }
      : p;
    // The facing in the sim's 1/4096 turn, 0 east, screen y down.
    const angle = Math.round((Math.atan2(at.y - p.y, at.x - p.x) / (2 * Math.PI)) * 4096) & 4095;
    this.world.sitting = { angle, at: this.time.now };
    const dark = (this.response?.writ.chargeMs ?? 1) === 0;
    this.time.delayedCall(sleepCutMs(this.world.playerSheet, angle, SLEEP_SIT_MS, SLEEP_LIE_MS), () => {
      if (this.alive) this.scene.start('sleep', { dark });
    });
  }

  // --- The away card (M2 Task 7) -------------------------------------------------

  /** Who the Writ toasts are remembered for: the account's one Kindled, by its username (the client never sees a Kindled id). */
  private who(): string {
    return accountStore.current?.account.username ?? 'kindled';
  }

  /**
   * An answer carrying an away card opens it, once nothing else is open (the Name screen first, while the island is
   * unnamed; a panel, the talk box, the sleep's sit or a seal scene keeps it for a later answer: `holdingOpensAway`,
   * #525) and unless this very card was just dismissed.
   */
  private syncAway(): void {
    const card = this.response?.away ?? null;
    if (!card || !holdingOpensAway(this.cover())) return;
    if (card.to === this.awayDismissedTo) return;
    this.awayCard = card;
    this.awayDismiss = false;
    this.awayStick = awayStickOpened();
    const writ = this.response?.writ;
    if (!writ) return;
    const lines = awayLines(
      card,
      this.session.layout,
      this.response?.plots ?? [],
      writ,
      this.serverNow(),
    );
    this.away = new AwayCardPanel(
      { scene: this, layer: this.hudLayer, frame: () => this.frame },
      lines,
    );
    // The Kindled stands still; the toasts wait.
    this.session.held = true;
    toastStore.paused = true;
    // The card's Writ line has told this drain: the Writ toasts don't repeat it.
    if (writ.name !== null) {
      const due = writToastsDue(writ, this.serverNow());
      if (due.low) this.writMemory.mark('writLow', this.who(), due.emptyAt);
      if (due.dark) this.writMemory.mark('writDark', this.who(), due.emptyAt);
    }
  }

  /** The card goes without a word to the server (the scene is shutting down): it comes back with the next log-in's answer. */
  private dropAway(): void {
    if (!this.away) return;
    this.away.destroy();
    this.away = null;
    this.awayCard = null;
    this.awayDismiss = false;
    toastStore.paused = false;
  }

  /** The first input closed the card: it goes, and away/seen with its `to` dismisses it on the server; if that fails it comes back with the next answer. */
  private closeAway(): void {
    const card = this.awayCard;
    if (!this.away || !card) return;
    this.dropAway();
    // The press that closed the card does nothing else (GAME DESIGN on #616, #617): whatever it latched for the roam
    // is dropped before the roam's next tick reads it, so E here is never also a Use of what is in reach.
    this.controls.dropPresses();
    this.session.held =
      this.panel !== null ||
      this.writPanel !== null ||
      this.rackPanel !== null ||
      this.nameScreen !== null ||
      this.plotPanel !== null ||
      this.build !== null ||
      this.talkBox !== null;
    this.awayDismissedTo = card.to;
    void this.api.awaySeen({ to: card.to }).then((res) => {
      if (!res.ok && this.alive && this.awayDismissedTo === card.to) this.awayDismissedTo = null;
    });
  }

  /** The Writ toasts (M2 Task 7): under a day with charge, and dark, each once per drain, remembered per Kindled; never while the card is open. */
  private updateWritToasts(): void {
    const view = this.response?.writ;
    if (!view || this.away) return;
    const due = writToastsDue(view, this.serverNow());
    const who = this.who();
    if (due.low && !this.writMemory.told('writLow', who, due.emptyAt)) {
      this.writMemory.mark('writLow', who, due.emptyAt);
      toastStore.post('writ-low', TOAST_TEXT.WRIT_LOW, { name: 'writ-low' });
    }
    if (due.dark && !this.writMemory.told('writDark', who, due.emptyAt)) {
      this.writMemory.mark('writDark', who, due.emptyAt);
      toastStore.post('writ-dark', TOAST_TEXT.WRIT_DARK, { name: 'writ-dark' });
    }
  }

  // --- The plots (M2 Task 5) ----------------------------------------------------

  /** Use on an unnamed plot, or RENAME on a named one: the plot sentence panel, with the words the Kindled knows. */
  private openPlotPanel(plotId: string): void {
    this.closePanel();
    this.closeWritPanel();
    this.closeRackPanel();
    const view = plotOf(this.response, plotId);
    if (!view || this.plotPanel) return;
    this.session.held = true;
    this.plotPanelFor = plotId;
    this.plotPanel = new PlotPanel({
      scene: this,
      layer: this.hudLayer,
      frame: () => this.frame,
      sheet: () => this.letterSheet,
      showFocus: () => this.showFocus(),
      confirm: (picked) => {
        this.namePlot(plotId, picked);
      },
    });
    this.plotPanel.open(view, this.response?.words ?? []);
    this.refresh();
  }

  private closePlotPanel(): void {
    if (!this.plotPanel) return;
    this.plotPanel.destroy();
    this.plotPanel = null;
    this.plotPanelFor = null;
    this.session.held = this.panel !== null || this.writPanel !== null || this.rackPanel !== null || this.nameScreen !== null;
  }

  private syncPlotPanel(): void {
    if (!this.plotPanel || !this.plotPanelFor || !this.response) return;
    const view = plotOf(this.response, this.plotPanelFor);
    if (view) this.plotPanel.sync(view, this.response.words);
  }

  /**
   * POST /api/plots/name: the server's answer decides. A refusal is the panel's one line; an accepted sentence
   * closes the panel and plays the seal scene round the plot, and a first naming with Kesh's seeds due plays his
   * `afterFirstPlot` lines once the scene is over.
   */
  private namePlot(plotId: string, picked: Picked): void {
    if (this.busy) return;
    this.busy = true;
    this.wait.begin(this.time.now, (on) => {
      if (this.plotPanelFor === plotId) this.plotPanel?.setWaiting(on);
    });
    const before = plotOf(this.response, plotId);
    void this.api.plotsName({ plotId, ground: picked.ground, virtue: picked.virtue }).then((res) => {
      if (!this.alive) return;
      this.busy = false;
      this.wait.end();
      if (!res.ok) {
        this.plotPanel?.setResult(res.message);
        // Nobody answered: the plot may be named all the same; the read after it shows it (no seal scene then).
        this.reread(res);
        return;
      }
      if (!this.take(res)) return;
      this.closePlotPanel();
      this.plots.startSeal(plotId);
      if (before?.ground === null && this.response?.kesh.seedsDue)
        this.afterSeal = () => {
          this.openTalk('afterFirstPlot');
        };
      void this.api.inventory().then((inv) => {
        if (this.alive && inv.ok) this.inventory = inv.value;
      });
    });
  }

  /** Every HUD element as drawn this frame (UI px): the HUD's panels, the gear and the touch layer's other controls. After `hud.draw` and `touch.update`. */
  private hudDrawnRects(): UiRect[] {
    return [...this.hud.panelRects(), ...this.touch.drawnRects()];
  }

  /** Whether a press on a control that stays pressable in build mode is that control's: not the right button while build mode is open (`buildZoneTakes`). */
  private zoneTakes(pointer: Phaser.Input.Pointer): boolean {
    return buildZoneTakes({ build: this.build !== null, right: pointer.button === 2 });
  }

  /** Build mode's own rectangles a press or the pointer can be inside (UI px): the side list and, while a ghost is up, TURN; none outside build mode. */
  private buildRects(): UiRect[] {
    if (!this.build) return [];
    const turn = this.build.turnRect();
    return turn ? [this.build.rect(), turn] : [this.build.rect()];
  }

  /**
   * A plot's tooltip (LORE): the seal's over a named plot, the unnamed plot's line over one without a word, while
   * nothing is over the holding and the point is on the world, not inside a drawn HUD element (ART, readability.md
   * §3, #531, #536; `holdingWorldTipShows`). The mouse's point is where it is; a finger's is the ground it last
   * tapped (`tipSpot`), wherever the camera has since put it, and none after any other touch. Either only inside
   * the world view (#548): in the margin around it no ground is drawn. The view asked is the one drawn, `pressView`,
   * as a press is (ART, #567; built in #572): where its edge falls inside a UI px the strip up to it is ground, so
   * the mouse there shows the tip and a finger's tip spot there keeps it. The rounded `frame` is for laying out
   * only: the tip panel's stop at the right edge. Where the box stands is `plotTipPlace` (#627): it also stops inside
   * the window's top.
   */
  private updatePlotTip(): void {
    const pointer = this.input.activePointer;
    const spot = pointer.wasTouch ? this.tipSpot : this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    const at =
      spot === null ? null : pointer.wasTouch ? this.worldToUi(spot.x, spot.y) : this.uiCam.getWorldPoint(pointer.x, pointer.y);
    const hovers = holdingWorldTipShows({
      cover: this.cover(),
      named: this.named,
      device: deviceStore.get(),
      pointer: at,
      view: this.pressView,
      hud: this.hudDrawnRects(),
    });
    const w = spot ?? { x: 0, y: 0 };
    const plot = hovers ? plotAtWorld(w.x, w.y, this.session.layout) : undefined;
    const view = plot ? plotOf(this.response, plot.id) : undefined;
    const show = view !== undefined;
    this.plotTipG.setVisible(show);
    this.plotTip.setVisible(show);
    this.plotTipAt = null;
    if (!show) return;
    // LORE's lines: the unnamed plot's over one without a word yet; over a named plot the signpost's on its signpost,
    // else the seal's.
    this.plotTip.setText(
      view.ground === null
        ? PLOT_TEXT.UNNAMED_PLOT_TIP
        : plot && onSignpost(plot, w.x, w.y)
          ? PLOT_TEXT.SIGNPOST_TIP
          : view.virtue === null
            ? PLOT_TEXT.SEAL_TIP
            : PLOT_TEXT.SEAL_TIP_VIRTUE,
    );
    const ui = this.worldToUi(w.x, w.y);
    const tw = Math.round(this.plotTip.width) + 8;
    // Where the box stands is ART's (readability.md §3, #624): stopped inside the view's right edge and the window's top.
    const { x, y } = plotTipPlace(ui, tw, this.frame.x + this.frame.w);
    this.plotTipG.clear();
    panel(this.plotTipG, x, y, tw, PLOT_TIP_H, { plain: true });
    place(this.plotTip, x + 4, y + 2);
    this.plotTipAt = { x, y, text: this.plotTip.text, world: { x: w.x, y: w.y } };
  }

  /** The plot tip as drawn this frame (playtests): its panel's corner (UI px), its line and the world point it is asked at; null while hidden. */
  private plotTipAt: { x: number; y: number; text: string; world: { x: number; y: number } } | null = null;

  /** Whether the seal's tooltip shows (playtests). */
  get plotTipVisible(): boolean {
    return this.plotTip.visible;
  }

  // --- Build mode (M2 Task 6) ----------------------------------------------------

  /** BUILD HERE on a field's panel: the side list on the right, the plot's ring on the ground, the camera on the plot. */
  private openBuild(plotId: string): void {
    const plot = layoutPlot(this.session.layout, plotId);
    const view = plotOf(this.response, plotId);
    if (!plot || !view || view.ground === null || this.build) return;
    this.closePanel();
    this.closeWritPanel();
    this.closePlotPanel();
    this.buildPlot = plot;
    this.ghost = null;
    this.selectedPiece = null;
    this.tapTile = null;
    this.keyTile = null;
    this.ghostOn = null;
    this.cursor = cursorStart(plot);
    this.session.held = true;
    this.build = new BuildMode({
      scene: this,
      layer: this.hudLayer,
      frame: () => this.frame,
      showFocus: () => this.showFocus(),
      touch: () => deviceStore.get() === 'touch',
      device: () => deviceStore.get(),
      ghostUp: () => this.ghost !== null,
      gearRect: () => this.touch.drawnRect('gear'),
      pointerUi: (pointer) => this.uiCam.getWorldPoint(pointer.x, pointer.y),
      pick: (pieceId) => {
        this.pickPiece(pieceId);
      },
      select: (pieceId) => {
        this.selectStanding(pieceId);
      },
      move: () => {
        this.moveSelected();
      },
      takeDown: () => {
        this.takeDownSelected();
      },
      turn: () => {
        this.turnGhost();
      },
    });
    this.pieces.setBuildPlot(plot);
    this.syncBuild();
    this.refresh();
  }

  private closeBuild(): void {
    if (!this.build) return;
    this.build.destroy();
    this.build = null;
    this.buildPlot = null;
    this.ghost = null;
    this.turnAnchor = null;
    this.selectedPiece = null;
    this.tapTile = null;
    this.pieces.setBuildPlot(null);
    this.session.held =
      this.panel !== null ||
      this.writPanel !== null ||
      this.rackPanel !== null ||
      this.nameScreen !== null ||
      this.plotPanel !== null;
  }

  /** The side list from the latest answers: the plot's kind, its pieces against the limit, the store's holdings, the Writ's lines. */
  private syncBuild(): void {
    const b = this.build;
    const plot = this.buildPlot;
    const r = this.response;
    if (!b || !plot || !r) return;
    const view = plotOf(r, plot.id);
    const kind =
      view?.kind === null || view?.kind === undefined ? undefined : plotKindDef(view.kind);
    // The plot lost its name (or faded) under us: build mode closes.
    if (!view || !kind || view.state === 'faded') {
      this.closeBuild();
      return;
    }
    if (this.selectedPiece && !view.pieces.some((p) => p.pieceId === this.selectedPiece))
      this.selectedPiece = null;
    // The header names the plot by its label (LORE: "Old field, level 2"; M2 Task 7).
    b.sync(
      buildHeader(view, plotLabel(view, r.plots), r.writ.lineCount),
      pieceRows(kind.id, view, this.inventory, r.writ.lineCount, r.skills),
      this.selectedPiece,
    );
  }

  /**
   * A row of the list picked: its ghost follows the pointer (or the pad's cursor) from here on. Picked with Enter it
   * starts on the plot's start tile and holds there, wherever the pointer rests or if it never moved, until the mouse
   * moves or a button is pressed (`ghostKeyStart`; GAME DESIGN, Controls, ruled 2026-12-27, #568; #571).
   */
  private pickPiece(pieceId: string): void {
    const plot = this.buildPlot;
    if (!plot) return;
    this.selectedPiece = null;
    this.pieces.setSelected(null, null);
    this.tapTile = null;
    this.ghostOn = null;
    this.turnAnchor = null;
    const start = cursorStart(plot);
    this.keyTile = ghostKeyStart(this.keyPress, start, this.input.activePointer);
    if (this.keyTile) {
      // As after a key's step: the tile is also the last one this ghost had on the world, and the pad's cursor goes with it.
      this.ghostLast = start;
      this.cursor = start;
    } else {
      // A new ghost has had no tile of its own on the world yet: with the pointer on the list it starts on the plot's start tile.
      this.ghostLast = null;
    }
    this.ghost = ghostAt({ pieceId, col: 0, row: 0, rotation: 0, moving: false }, this.ghostTile());
    this.syncBuild();
  }

  /** A standing piece selected (a click or a tap on it, or its row pressed: Enter, Cross, a click): MOVE and TAKE DOWN in the list, the focus on MOVE. */
  private selectStanding(pieceId: string): void {
    this.ghost = null;
    this.selectedPiece = pieceId;
    this.pieces.setSelected(this.buildPlot?.id ?? null, pieceId);
    this.syncBuild();
    this.build?.focusButtons();
  }

  /** MOVE: the selected piece becomes the ghost, from where it stands. */
  private moveSelected(): void {
    const plot = this.buildPlot;
    const id = this.selectedPiece;
    const standing =
      plot && id ? this.pieces.piecesIn(plot.id).find((p) => p.pieceId === id) : undefined;
    if (!standing) return;
    this.ghost = { ...standing, moving: true };
    this.turnAnchor = null;
    this.tapTile = null;
    // The ghost is drawn centred on its tile (`ghostAt`), so it starts on the tile the piece is centred on, not on
    // the piece's top-left one, which put a 1 x 4 a tile off the piece and a 3 x 3 one up and one left (#566).
    const start = moveGhostStart(standing);
    this.cursor = start;
    // MOVE is pressed on the list: the ghost starts where the piece stands until the pointer is back on the world.
    this.ghostLast = start;
    this.ghostOn = start;
    // Pressed by a key, the pointer may rest anywhere: the piece's tile holds until the mouse moves, as after a key's step.
    this.keyTile = ghostKeyStart(this.keyPress, start, this.input.activePointer);
  }

  /**
   * A key steps the ghost a tile (W A S D or an arrow, `ghostKeyStep`; a held key's repeats do nothing): from the
   * tile it is on, kept inside the plot's square (`stepCursor`). The ghost then stays on that tile wherever the
   * pointer rests, until the mouse moves or a button is pressed; an earlier first tap is forgotten. The pad's cursor
   * goes with it, so the pad carries on from the same tile (GAME DESIGN, Controls, "Aiming the ghost with keys", #566).
   */
  private stepGhostByKey(key: string, repeat: boolean): void {
    const plot = this.buildPlot;
    const step = ghostKeyStep(key, repeat);
    if (!plot || !this.ghost || !step) return;
    this.keyNav = true;
    const tile = stepCursor(this.ghostOn ?? this.ghostTile(), step.dc, step.dr, plot);
    const pointer = this.input.activePointer;
    this.keyTile = { tile, at: { x: pointer.x, y: pointer.y } };
    this.tapTile = null;
    this.cursor = tile;
    this.ghostLast = tile;
    this.ghostOn = tile;
  }

  /** The ghost dropped (or the selection cleared); build mode stays open. */
  private dropGhost(): void {
    this.ghost = null;
    this.selectedPiece = null;
    this.pieces.setSelected(null, null);
    this.tapTile = null;
    this.syncBuild();
  }

  private turnGhost(step: 1 | -1 = 1): void {
    if (this.ghost) this.ghost = rotateGhost(this.ghost, step);
  }

  /**
   * The tile the ghost follows (`ghostFollowTile`): the pad's cursor in pad mode, the last touch tap, else the
   * pointer's tile through the world camera; with the pointer inside a drawn HUD element, the side list or TURN, or
   * outside the world view (the margin, #554), the last tile it had on the world (ART, #536), which is remembered
   * here. A pointer whose press went down on the HUD stays on it though the element has since gone
   * (`ghostPointerOnHud`).
   */
  private ghostTile(): TilePoint {
    const pointer = this.input.activePointer;
    const w = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    const down = this.downs.get(pointer.id);
    // A key's tile holds until the mouse has moved off the place it was at when the key stepped (#566).
    if (this.keyTile && !ghostKeyHolds({ at: this.keyTile.at, pointer: { x: pointer.x, y: pointer.y } })) this.keyTile = null;
    const at = ghostFollowTile({
      pad: deviceStore.get() === 'gamepad',
      cursor: this.cursor,
      keyTile: this.keyTile?.tile ?? null,
      tapTile: this.tapTile,
      pointerTile: tileOfWorld(w.x, w.y),
      onHud: ghostPointerOnHud({
        inside: holdingPressOnHud(this.uiCam.getWorldPoint(pointer.x, pointer.y), this.hudDrawnRects(), this.buildRects(), this.pressView),
        wasTouch: pointer.wasTouch,
        downOnHud: down?.onHud ?? false,
        moved: down !== undefined && (pointer.x !== down.x || pointer.y !== down.y),
      }),
      last: this.ghostLast,
      start: this.buildPlot ? cursorStart(this.buildPlot) : this.cursor,
    });
    if (at.followed) this.ghostLast = at.tile;
    this.ghostOn = at.tile;
    return at.tile;
  }

  /** Every frame: the ghost under the pointer or the cursor, its colour from the shared placement rule and the Kindled's tile. */
  private updateGhost(): void {
    const plot = this.buildPlot;
    if (!plot || !this.build) {
      this.pieces.setGhost(null);
      return;
    }
    if (this.ghost) {
      const tile = this.ghostTile();
      const moved = ghostAt(this.ghost, tile);
      this.ghost = { ...moved, rotation: this.ghost.rotation };
      const kindled = this.session.position();
      const fit = ghostFit(
        this.session.layout,
        plot,
        this.pieces.piecesIn(plot.id),
        this.ghost,
        tileOfSim(kindled.x, kindled.y),
      );
      this.pieces.setGhost(this.ghost, fit.fits);
      const rect = pieceWorldRect({
        pieceId: this.ghost.pieceId,
        col: this.ghost.col,
        row: this.ghost.row,
        rotation: this.ghost.rotation,
      });
      // TURN is anchored to the footprint as it was when the ghost came to this tile (or a new ghost started), not
      // to the turned one: a second tap on the same spot turns again (GAME DESIGN 2026-12-25, #554). The anchor is
      // kept on the world, so it still follows the camera.
      const anchor = `${this.ghost.pieceId}:${tile.col},${tile.row}`;
      if (rect && this.turnAnchor?.anchor !== anchor) this.turnAnchor = { anchor, rect };
      const held = rect ? this.turnAnchor : null;
      if (held) {
        const a = this.worldToUi(held.rect.x, held.rect.y - 10);
        const b = this.worldToUi(held.rect.x + held.rect.w, held.rect.y - 10);
        this.build.setGhostUi({ left: a.x, right: b.x, top: a.y, anchor });
      } else this.build.setGhostUi(null);
    } else {
      this.pieces.setGhost(null);
      this.turnAnchor = null;
      this.build.setGhostUi(null);
    }
  }

  /**
   * Confirm (LMB, Enter, Cross, the second tap): the build or the move, on the tile the ghost stands on now; the
   * server's answer decides. The ghost is put on that tile here (`ghostConfirm`), not read from where the last
   * frame drew it: a key's step and Enter between two frames, or a mouse's move and click, built on the tile the
   * ghost had left (#569). A tap names its own tile (`at`); every other confirm asks `ghostTile()`.
   */
  private confirmGhost(at?: TilePoint): void {
    const plot = this.buildPlot;
    if (!this.ghost || !plot || this.busy) return;
    const ghost = ghostConfirm(this.ghost, at ?? this.ghostTile());
    this.ghost = ghost;
    const args = {
      plotId: plot.id,
      pieceId: ghost.pieceId,
      col: ghost.col,
      row: ghost.row,
      rotation: ghost.rotation,
    };
    const moving = ghost.moving;
    // The second tap sends: "Tap again to build" goes now, in this frame, not after its own life (it would invite a
    // third tap, which is dropped while the request is out; GAME DESIGN, #557). A refusal's line stays.
    this.build?.dropResult(BUILD_TEXT.TAP_AGAIN);
    this.request(
      () => (moving ? this.api.plotsMove(args) : this.api.plotsBuild(args)),
      () => {
        this.ghost = null;
        this.selectedPiece = null;
        this.tapTile = null;
        // The building moment plays on the new piece once the answer has landed, never before.
        if (!moving) this.pieces.startBuild(plot.id, ghost.pieceId);
        this.syncBuild();
        void this.api.inventory().then((inv) => {
          if (this.alive && inv.ok) {
            this.inventory = inv.value;
            this.syncBuild();
          }
        });
      },
      (message) => {
        this.build?.setResult(message);
      },
      (on) => {
        this.build?.setWaiting(on);
      },
    );
  }

  /** TAKE DOWN: the refund floats over the signpost as a take-all's; a refusal is the footer's line. */
  private takeDownSelected(): void {
    const plot = this.buildPlot;
    const pieceId = this.selectedPiece;
    if (!plot || !pieceId || this.busy) return;
    this.request(
      () => this.api.plotsTakeDown({ plotId: plot.id, pieceId }),
      () => {
        // One float per item, by its display name (LORE), stacked a line apart over the signpost.
        refundFloats(pieceId).forEach((text, i) => {
          this.float(text, plot.id, i * REFUND_FLOAT_LINE_PX);
        });
        this.ghost = null;
        this.selectedPiece = null;
        this.pieces.setSelected(null, null);
        this.syncBuild();
        void this.api.inventory().then((inv) => {
          if (this.alive && inv.ok) {
            this.inventory = inv.value;
            this.syncBuild();
          }
        });
      },
      (message) => {
        this.build?.setResult(message);
      },
      (on) => {
        this.build?.setWaiting(on);
      },
    );
  }

  /**
   * A click or tap in build mode on nothing with a zone of its own (the right button never comes here: it cancels
   * in the scene's `pointerdown`, wherever it lands). On the world, LMB confirms the ghost or selects a standing
   * piece; a tap places, a second tap there confirms. A left click or a tap that went down inside a drawn HUD
   * element, the side list (its header and padding), TURN or the margin round the world view (`onHud`) is not the
   * ground's (#537, #554): the ghost, an earlier first tap, the footer's line and the selection stay as they were.
   * With a request still out, a tap on a new tile moves the ghost and says nothing: "Tap again to build" would
   * invite a tap that is dropped, and the footer is the request's (GAME DESIGN, #557).
   */
  private buildPointer(p: Phaser.Input.Pointer, onHud: boolean): void {
    const plot = this.buildPlot;
    if (!plot) return;
    const w = this.cameras.main.getWorldPoint(p.x, p.y);
    const tile = tileOfWorld(w.x, w.y);
    const standing = this.ghost ? undefined : pieceAt(this.pieces.piecesIn(plot.id), tile);
    // What the press does is `buildPressDoes`'s (game/buildView.ts, tested); here it is done.
    const does = buildPressDoes({
      onHud,
      ghost: this.ghost !== null,
      touch: p.wasTouch,
      sameTile: this.tapTile !== null && this.tapTile.col === tile.col && this.tapTile.row === tile.row,
      busy: this.busy,
      standing: standing !== undefined,
    });
    if (does === 'nothing') return;
    if (does === 'select') {
      if (standing) this.selectStanding(standing.pieceId);
      return;
    }
    // A tap puts the ghost on its tile, the first tap and the confirming one alike.
    if (this.ghost && p.wasTouch) {
      this.tapTile = tile;
      this.ghost = ghostAt(this.ghost, tile);
    }
    if (does === 'place-say') this.build?.setResult(BUILD_TEXT.TAP_AGAIN);
    else if (does === 'confirm') this.confirmGhost(p.wasTouch ? tile : undefined);
  }

  /**
   * The pad in build mode, its own buttons like a menu on every preset (GAME DESIGN 2026-10-19): what a frame's
   * buttons do is `buildPadDoes` (game/buildView.ts, tested); here it is done. With a ghost up the D-pad or the stick
   * moves the cursor, Cross confirms, R1 turns the ghost clockwise and L1 back; with none, Up and Down move the list's
   * focus and Cross presses it, and the cursor neither moves nor selects a piece (#568, #571). Circle leaves (`back`).
   */
  private buildPad(edges: number[], confirmed: () => boolean): void {
    const b = this.build;
    const plot = this.buildPlot;
    if (!b || !plot) return;
    const axes = connectedPad()?.axes ?? [];
    const sx = Math.abs(axes[0] ?? 0) > MENU_STICK_PUSH ? Math.sign(axes[0] ?? 0) : 0;
    const sy = Math.abs(axes[1] ?? 0) > MENU_STICK_PUSH ? Math.sign(axes[1] ?? 0) : 0;
    const pushedX = sx !== 0 && sx !== this.stick.x ? sx : 0;
    const pushedY = sy !== 0 && sy !== this.stick.y ? sy : 0;
    this.stick = { x: sx, y: sy };
    const dx =
      edges.includes(MENU_BUTTONS.right) || pushedX > 0
        ? 1
        : edges.includes(MENU_BUTTONS.left) || pushedX < 0
          ? -1
          : 0;
    const dy =
      edges.includes(MENU_BUTTONS.down) || pushedY > 0
        ? 1
        : edges.includes(MENU_BUTTONS.up) || pushedY < 0
          ? -1
          : 0;
    const does = buildPadDoes({
      ghost: this.ghost !== null,
      turn: edges.includes(MENU_BUTTONS.tabNext) ? 1 : edges.includes(MENU_BUTTONS.tabPrev) ? -1 : 0,
      dx,
      dy,
      confirm: confirmed(),
    });
    switch (does.do) {
      case 'turn':
        this.turnGhost(does.step);
        break;
      case 'step':
        this.cursor = stepCursor(this.cursor, does.dc, does.dr, plot);
        this.keyTile = null;
        break;
      case 'confirm':
        this.confirmGhost();
        break;
      case 'focus':
        b.moveFocus(does.delta);
        break;
      case 'press':
        b.press();
        break;
      case 'nothing':
        break;
    }
  }

  // --- Kesh (M2 Task 4b) ----------------------------------------------------

  /** What the server last said about Kesh, as the flow reads it. */
  private talkContext(): TalkContext {
    const kesh = this.response?.kesh;
    return {
      firstGiven: kesh?.firstGiven ?? true,
      due: kesh?.due ?? null,
      wordDue: kesh?.wordDue ?? false,
      seedsDue: kesh?.seedsDue ?? false,
    };
  }

  /** Opens the talk box on a flow; the Kindled stands still while it is open, the world keeps running. */
  private openTalk(flow: TalkFlow, after?: () => void): void {
    this.closePanel();
    if (this.talkBox) this.closeTalk();
    this.afterTalk = after ?? null;
    this.session.held = true;
    this.talkBox = new TalkBox(
      {
        scene: this,
        layer: this.hudLayer,
        frame: () => this.frame,
        showFocus: () => this.showFocus(),
        hint: () => hintItems(this.controls.hint('interact')),
        choose: (i) => {
          this.talk.setFocus(i);
          this.talkAdvance();
        },
        hover: (i) => {
          this.talk.setFocus(i);
          this.syncTalk();
        },
      },
      this.talk.topics,
    );
    this.talk.start(flow, this.talkContext());
    this.syncTalk();
  }

  /** Confirm: the next line, the menu, or the end; from the menu, the focused topic. */
  private talkAdvance(): void {
    if (!this.talkBox) return;
    // A toss in flight holds the line until the server has answered, so the count never runs ahead of it.
    if (this.talk.step.kind === 'line' && this.talk.step.line.toss !== undefined && this.busy)
      return;
    this.talk.advance(this.talkContext());
    this.syncTalk();
  }

  /** The box shows the step; a toss line asks the server once and plays Kesh's throw; Kesh talks while his line is open. */
  private syncTalk(): void {
    const box = this.talkBox;
    if (!box) return;
    const step = this.talk.step;
    if (step.kind === 'closed') {
      this.closeTalk();
      return;
    }
    box.show(step);
    if (step.kind === 'line' && step.line.toss !== undefined && this.tossAsked !== step) {
      this.tossAsked = step;
      this.askToss(step.line.toss);
    }
  }

  /**
   * The toss: Kesh's `toss` plays at once and the server is asked for the thing (POST /api/kesh/sliver, /word or
   * /seeds); it leaves his hand on the release frame once the server has given it, flies to the Kindled's feet and
   * lands with its float (render only: the counts come from the answer): "+1" for a sliver, the word's letters for
   * the tile, "+4" for the seeds. A refusal ("Pack full.") is the box's note, and nothing flies.
   */
  private askToss(kind: TossKind): void {
    if (this.busy) return;
    this.busy = true;
    this.wait.begin(this.time.now, (on) => {
      this.talkBox?.setWaiting(on);
    });
    let given = false;
    let released = false;
    const launch = (): void => {
      if (!given || !released || !this.alive) return;
      const feet = this.session.position();
      this.world.launchToss(
        feet,
        () => {
          if (kind === 'word')
            this.floatLetters(wordDef(keshData.gifts.word)?.letters ?? '', () => feet);
          else
            this.float(kind === 'seeds' ? `+${keshData.gifts.seeds.quantity}` : '+1', () => feet);
        },
        kind,
      );
    };
    this.world.toss(() => {
      released = true;
      launch();
    });
    const call =
      kind === 'sliver' ? this.api.keshSliver() : kind === 'word' ? this.api.keshWord() : this.api.keshSeeds();
    void call.then((res) => {
      if (!this.alive) return;
      this.busy = false;
      this.wait.end();
      if (!res.ok) {
        // A full pack is a toast (M2 Task 7); any other refusal stays the box's note.
        if (res.error === ApiErrorCode.PackFull) {
          const toast = packFullToast();
          toastStore.post('pack-full', toast.text, toast.glyph);
        } else this.talkBox?.setNote(res.message);
        // Nobody answered: the thing may be in the pack all the same; the read after it counts it (nothing flies).
        this.reread(res);
        return;
      }
      if (!this.take(res)) return;
      given = true;
      launch();
      void this.api.inventory().then((inv) => {
        if (this.alive && inv.ok) this.inventory = inv.value;
      });
    });
  }

  private closeTalk(): void {
    if (!this.talkBox) return;
    this.talkBox.destroy();
    this.talkBox = null;
    this.talk.close();
    this.tossAsked = null;
    this.session.held =
      this.panel !== null ||
      this.writPanel !== null ||
      this.rackPanel !== null ||
      this.nameScreen !== null ||
      this.plotPanel !== null;
    const after = this.afterTalk;
    this.afterTalk = null;
    after?.();
  }

  /** The Writ block of the HUD: the Name and the chip, re-derived at the server's clock between heartbeats. */
  private writHud(): WritHud | null {
    const view = this.response?.writ;
    if (!view) return null;
    return { name: hudName(view), chip: writChip(derive(view, this.serverNow())) };
  }

  /**
   * The inventory over the holding (its key, the HUD's pack button, the store's Use). Under the sleep's sit or a seal
   * scene it does not open (`holdingOpensInventory`, #522), nor over the Name screen or the away card.
   */
  openInventory(): void {
    if (!holdingOpensInventory(this.cover())) return;
    if (this.panel) this.closePanel();
    if (this.writPanel) this.closeWritPanel();
    if (this.rackPanel) this.closeRackPanel();
    if (this.plotPanel) this.closePlotPanel();
    if (this.build) this.closeBuild();
    const data: InventoryData = { back: 'holding' };
    this.scene.launch('inventory', data);
    this.scene.pause();
  }

  /**
   * The inventory's binding, the keyboard's I or the pad's Touchpad or View (holding.md §6; #525, #575): it opens the inventory where
   * `holdingInventoryBinding` says so (not under the sit, the seal, the Name screen or the away card, nor over the
   * Writ, rack or plot sentence panel); else the press is dropped.
   */
  private inventoryBinding(): void {
    if (holdingInventoryBinding(this.cover())) this.openInventory();
  }

  /**
   * Esc / Circle / Options / the gear: close the Name screen, the talk box or a panel, else back to the start screen.
   * Under the sleep's sit or a seal scene it does nothing and keeps nothing for later (`holdingBack`; GAME DESIGN's
   * ruling, #521, #522): the sit reaches the sleep screen, the seal plays out.
   */
  private back(): void {
    const does = holdingBack(this.cover());
    if (does === 'close-name') this.closeNameScreen();
    else if (does === 'close-talk') this.closeTalk();
    else if (does === 'close-writ') this.closeWritPanel();
    else if (does === 'close-rack') this.closeRackPanel();
    else if (does === 'close-plot') this.closePlotPanel();
    else if (does === 'build') {
      // Cancel drops the ghost (or the selection); a second cancel leaves build mode.
      if (this.ghost || this.selectedPiece) this.dropGhost();
      else this.closeBuild();
    } else if (does === 'close-panel') this.closePanel();
    else if (does === 'leave') this.scene.start('start');
  }

  // --- The station panel -------------------------------------------------------

  /** The station panel over a station, or a named plot (its kind's station): the lines of `stationLines` and its buttons. */
  private openPanel(id: string): void {
    this.closePanel();
    this.closeWritPanel();
    this.closeRackPanel();
    const g = this.add.graphics();
    const face = this.add.graphics();
    const title = label(this, 0, 0, '', Palette.uiInk);
    // One text per line `stationLines` may give, in the panel's order (GAME DESIGN 2026-10-18): level, By itself (the
    // cycle), its bonus, By hand, or the highlighted You line in its place while working, basket, next, skill, note,
    // and under an unsown field's note the line that says Kesh holds its seeds (#545).
    const rows = [
      body(this, 0, 0, '', Palette.uiInkMuted),
      body(this, 0, 0, '', Palette.uiInk),
      body(this, 0, 0, '', Palette.uiInkMuted),
      body(this, 0, 0, '', Palette.uiInk),
      body(this, 0, 0, '', Palette.spark),
      body(this, 0, 0, '', Palette.uiInk),
      body(this, 0, 0, '', Palette.uiInkMuted),
      body(this, 0, 0, '', Palette.uiInkMuted),
      // The note (a faded plot's line) wraps to the panel's width.
      body(this, 0, 0, '', Palette.uiInk, PANEL_W - 2 * PANEL_PAD),
      body(this, 0, 0, '', Palette.uiInkMuted, PANEL_W - 2 * PANEL_PAD),
    ];
    const result = body(this, 0, 0, '', Palette.uiInk).setVisible(false);
    const p: StationPanel = {
      id,
      g,
      face,
      title,
      rows,
      buttons: [],
      focus: 0,
      result,
      resultAt: -1,
      waiting: false,
      lines: null,
      rect: { x: 0, y: 0, w: 0, h: 0 },
    };
    this.hudLayer.add([g, face, title, ...rows, result]);
    for (const o of [g, face, title, ...rows, result]) o.setDepth(DEPTH.prompt);
    this.panel = p;
    this.session.held = true;
    this.syncPanel();
    // Opening the panel is an interaction: the counts it shows are settled fresh.
    this.refresh();
  }

  private closePanel(): void {
    const p = this.panel;
    if (!p) return;
    p.g.destroy();
    p.face.destroy();
    p.title.destroy();
    for (const t of p.rows) t.destroy();
    p.result.destroy();
    for (const b of p.buttons) b.button.container.destroy(true);
    this.panel = null;
    this.session.held = this.build !== null;
  }

  /** A panel button's word, and what it does. */
  private panelButton(
    p: StationPanel,
    kind: StationButton,
  ): { word: string; primary: boolean; press: () => void } {
    switch (kind) {
      case 'work':
        return {
          word: p.lines?.work ?? 'WORK HERE',
          primary: true,
          press: () => {
            if (this.panel?.lines?.working) this.stop();
            else this.work(p.id);
          },
        };
      case 'take':
        return {
          word: 'TAKE ALL',
          primary: false,
          press: () => {
            this.takeAll(p.id);
          },
        };
      case 'rename':
        return {
          word: PLOT_TEXT.RENAME,
          primary: false,
          press: () => {
            this.openPlotPanel(p.id);
          },
        };
      case 'sow':
        return {
          word: PLOT_TEXT.SOW,
          primary: true,
          press: () => {
            this.sow(p.id);
          },
        };
      case 'build':
        return {
          word: BUILD_TEXT.BUILD_HERE,
          primary: false,
          press: () => {
            this.openBuild(p.id);
          },
        };
    }
  }

  /** The panel's lines from the latest answer; its buttons follow the state (WORK HERE / STOP WORKING, SOW, RENAME, none when faded). */
  private syncPanel(): void {
    const p = this.panel;
    if (!p) return;
    const lines = stationLines(p.id, this.response, this.serverNow(), this.inventory);
    p.lines = lines;
    if (!lines) return;
    p.title.setText(lines.title);
    const texts: (string | null)[] = [
      lines.level,
      lines.cycle,
      lines.bonus,
      lines.rate,
      lines.you,
      lines.basket,
      lines.next,
      lines.skill,
      lines.note,
      lines.seeds,
    ];
    texts.forEach((t, i) => {
      p.rows[i]?.setText(t ?? '').setVisible(t !== null);
    });
    // The buttons: rebuilt when their words change (a word changes with the state).
    const want = lines.buttons.map((kind) => `${kind}:${this.panelButton(p, kind).word}`).join('|');
    const have = p.buttons
      .map(
        (b) =>
          `${b.kind}:${b.button.container.list.find((o): o is Text => 'text' in o && typeof (o as Text).text === 'string')?.text ?? ''}`,
      )
      .join('|');
    if (want !== have) {
      for (const b of p.buttons) b.button.container.destroy(true);
      p.buttons = lines.buttons.map((kind) => {
        const spec = this.panelButton(p, kind);
        const b = button(this, 0, 0, spec.word, spec.primary, () => {
          spec.press();
        });
        b.container.setDepth(DEPTH.prompt);
        this.hudLayer.add(b.container);
        return { kind, button: b };
      });
      p.focus = Math.min(p.focus, Math.max(0, p.buttons.length - 1));
    }
    this.placePanel(p);
  }

  /**
   * Lays the panel out over the view's centre: the title (a plot's sentence under it), the lines, a divider, the
   * buttons, and the result line only while one shows (#301): its row grows the panel downward from the top the panel
   * has without it, and without one the panel ends its padding under the buttons, with no blank strip.
   */
  private placePanel(p: StationPanel): void {
    const x = Math.round(this.frame.x + this.frame.w / 2 - PANEL_W / 2);
    const inner = PANEL_W - 2 * PANEL_PAD;
    const letters = p.lines?.letters ?? null;
    const lettersH = letters ? 8 * LETTER_SCALE + 3 : 0;
    const rows = p.rows.filter((t) => t.visible);
    // A row is 11 px, a wrapped note as tall as its lines.
    const rowH = (t: Text): number => Math.max(11, Math.round(t.height) + 3);
    const rowsH = rows.reduce((n, t) => n + rowH(t), 0);
    // The buttons wrap onto as many rows as the panel's width needs, 15 px a row and 4 between.
    const flow = flowButtons(
      p.buttons.map((b) => b.button.width),
      inner,
      6,
      15 + 4,
    );
    const buttonsH = flow.rows > 0 ? 6 + 1 + 6 + flow.rows * 15 + (flow.rows - 1) * 4 : 0;
    const rest = PANEL_PAD + 10 + 2 + lettersH + rowsH + buttonsH + PANEL_PAD;
    const footer = p.resultAt >= 0 || p.waiting;
    const h = rest + (footer ? PANEL_FOOTER : 0);
    const y = footerPanelTop(this.frame, rest, PANEL_FOOTER);
    p.rect = { x, y, w: PANEL_W, h: h + 1 };
    p.g.clear();
    p.face.clear();
    panel(p.g, x, y, PANEL_W, h);
    let ly = y + PANEL_PAD;
    place(p.title, x + PANEL_PAD, ly);
    ly += 12;
    if (letters) {
      if (this.letterSheet)
        plotLetters(p.face, this.letterSheet, letters, x + PANEL_PAD, ly, { scale: LETTER_SCALE });
      ly += lettersH;
    }
    for (const t of rows) {
      place(t, x + PANEL_PAD, ly);
      ly += rowH(t);
    }
    if (p.buttons.length > 0) {
      ly += 6;
      divider(p.g, x + PANEL_PAD, ly, inner);
      ly += 1 + 6;
      p.buttons.forEach((b, i) => {
        const at = flow.at[i] ?? { x: 0, y: 0 };
        b.button.container.setPosition(x + PANEL_PAD + at.x, ly + at.y);
        b.button.setFocused(this.showFocus() && i === p.focus);
      });
      ly += flow.rows * 15 + (flow.rows - 1) * 4;
    }
    if (!footer) return;
    ly += 4;
    place(p.result, x + PANEL_W - PANEL_PAD, ly, 1);
  }

  /** The panel's focus ring shows on the pad, or once the keys moved it. */
  private keyNav = false;
  private showFocus(): boolean {
    return deviceStore.get() === 'gamepad' || this.keyNav;
  }

  private moveFocus(delta: number): void {
    const p = this.panel;
    if (!p || p.buttons.length === 0) return;
    this.keyNav = true;
    p.focus = (((p.focus + delta) % p.buttons.length) + p.buttons.length) % p.buttons.length;
    this.placePanel(p);
  }

  private pressFocused(): void {
    const p = this.panel;
    if (!p) return;
    const b = p.buttons[p.focus];
    if (!b) return;
    // The zone's handler is the button's own: emit the press it listens for.
    const zone = b.button.container.list.find(
      (o): o is Phaser.GameObjects.Zone => o instanceof Phaser.GameObjects.Zone,
    );
    zone?.emit('pointerdown');
  }

  // --- The frame ------------------------------------------------------------

  private followCamera(snap: boolean): void {
    const j = tuningStore.get().juice;
    const view = this.worldFit;
    const p = this.session.position();
    const s = this.session.state;
    // In build mode the camera stays on the plot (its centre), not the Kindled.
    const target = this.buildPlot
      ? {
          x: (this.buildPlot.rect.col + this.buildPlot.rect.cols / 2) * TILE_SIZE_PX,
          y: (this.buildPlot.rect.row + this.buildPlot.rect.rows / 2) * TILE_SIZE_PX,
        }
      : p;
    const tx = worldPx(target.x) - view.w / 2;
    const ty = worldPx(target.y) - view.h / 2;
    const roomW = worldPx(s.room.cols * TILE_PX);
    const roomH = worldPx(s.room.rows * TILE_PX);
    // The camera may scroll `cameraMarginTiles` into the void past every edge, so the HUD's corner panels never
    // cover the shore or Kesh's rock (M2 Task 4b; the margin is data, holding.json).
    const margin = worldPx(HOLDING_CAMERA_MARGIN_TILES * TILE_PX);
    const cx = clampScroll(tx, roomW, view.w, margin, margin);
    const cy = clampScroll(ty, roomH, view.h, margin, margin);
    const k = snap ? 1 : j.cameraLerp;
    this.camX += (cx - this.camX) * k;
    this.camY += (cy - this.camY) * k;
    this.scroll = { x: Math.round(this.camX), y: Math.round(this.camY) };
    this.cameras.main.setScroll(this.scroll.x, this.scroll.y);
  }

  /** The prompt's verb this frame: TALK across the water from Kesh, USE over a station, or nothing (playtests). */
  promptLabel = '';

  /** Where the prompt stands for a station part (world px): over the station's prop, or at an unnamed plot's interact point. */
  private promptTop(
    near: NearStation,
    p: { x: number; y: number },
  ): { x: number; y: number } | null {
    if (near.plot) {
      const top = this.plots.signpostTop(near.plot.id);
      if (top) return top;
      const at = interactPoint(near.part);
      return { x: worldPx(at.x), y: worldPx(at.y) - 8 };
    }
    return this.world.propTop(near.id, p);
  }

  private updatePrompt(): void {
    // No prompt while a panel or the talk box is open, nor over the seal scene.
    const open =
      this.plots.sealing !== null ||
      this.panel !== null ||
      this.writPanel !== null ||
      this.rackPanel !== null ||
      this.nameScreen !== null ||
      this.talkBox !== null ||
      this.plotPanel !== null ||
      this.build !== null ||
      this.away !== null ||
      this.world.sitting !== null;
    const p = this.session.position();
    const talk =
      !open && nearKesh(p.x, p.y, tuningStore.get().juice.promptRangePx, this.session.layout);
    const near = open || talk ? null : this.near();
    if (!near && !talk) {
      this.prompt.setVisible(false);
      this.promptLabel = '';
      return;
    }
    const top = talk ? this.world.keshPrompt() : near ? this.promptTop(near, p) : null;
    const at = top ? { x: simPx(top.x), y: simPx(top.y) } : { x: 0, y: 0 };
    const ui = this.toUi(at.x, at.y);
    this.promptLabel = talk ? TALK_LABEL : USE_LABEL;
    this.prompt
      .setItems([...(this.controls.touchMode ? [] : hintItems(this.controls.hint('interact'))), { text: this.promptLabel }])
      .place(ui.x, ui.y, 0.5, 1)
      .setVisible(true);
  }

  /** Where a station's floats rise from (world px): over its prop nearest the Kindled, or over a plot's signpost. */
  private floatTop(
    stationId: string,
    near: { x: number; y: number },
  ): { x: number; y: number } | null {
    return this.world.propTop(stationId, near) ?? this.plots.signpostTop(stationId);
  }

  /**
   * A float: "+1" as a cycle completes and "+3" as a take-all moves a basket, over the station's part nearest the
   * Kindled (a plot's signpost); "+1" where Kesh's sliver lands. `at` gives the place (sim px) each frame.
   */
  private float(
    text: string,
    at: string | (() => { x: number; y: number } | null),
    below = 0,
  ): void {
    this.addFloater(shadowed(label(this, 0, 0, text, Palette.spark)), at, below);
  }

  /** The word's letters floating where Kesh's tile lands (M2 Task 5), for a float's time; nothing without the sheet. */
  private floatLetters(letters: string, at: () => { x: number; y: number } | null): void {
    if (!this.letterSheet || letters === '') return;
    this.addFloater(new LetterFloat(this, this.letterSheet, letters), at);
  }

  private addFloater(
    t: Shadowed | LetterFloat,
    at: string | (() => { x: number; y: number } | null),
    /** World px under the station's float point (a take-down's second item, a line below the first). */
    below = 0,
  ): void {
    t.setDepth(DEPTH.floaters);
    this.hudLayer.add(t);
    if (typeof at === 'string') {
      const near = this.session.position();
      this.floaters.push({
        text: t,
        at: () => {
          const top = this.floatTop(at, near);
          return top ? { x: top.x, y: top.y + below } : null;
        },
        life: FLOAT_MS,
      });
    } else {
      const feet = at();
      // Over the Kindled who picked it up, as the station floats rise over their props (the thing lands at the feet).
      this.floaters.push({
        text: t,
        at: () => (feet ? { x: worldPx(feet.x), y: worldPx(feet.y) - FLOAT_OVER_KINDLED } : null),
        life: FLOAT_MS,
      });
    }
  }

  /**
   * A "+1" over the station as each cycle of the active action completes, and over a signpost or the nearest tree as a
   * basket cycle lands while watching: predicted from the clocks, render only; the counts come from the server.
   */
  private updateFloaters(delta: number): void {
    const activity = this.response?.activity;
    if (activity) {
      const done = cyclesDone(activity, this.serverNow());
      if (this.lastCycles >= 0 && done > this.lastCycles) {
        this.float('+1', activity.stationId);
        // The panel's "XP to next" follows the cycles (`liveSkill`), like the chip's bar.
        this.syncPanel();
      }
      this.lastCycles = done;
    }
    for (const [id, cycle] of Object.entries(this.response?.cycles ?? {})) {
      const landed = cyclesLanded(cycle, this.serverNow());
      const last = this.lastLanded[id];
      // Only while the Writ has charge: a dark Writ's clocks stand still on the server.
      if (last !== undefined && landed > last && (this.response?.writ.chargeMs ?? 0) > 0) {
        // What one cycle drops into the basket (one item at a time, GAME DESIGN 2026-10-18).
        const n = workplaceDef(id, this.response)?.cycle?.quantity ?? 1;
        this.float(`+${n}`, id);
      }
      this.lastLanded[id] = landed;
    }
    this.floaters = this.floaters.filter((f) => {
      f.life -= delta;
      if (f.life <= 0) {
        f.text.destroy(true);
        return false;
      }
      const top = f.at();
      if (top) {
        const rise = FLOAT_RISE * (1 - f.life / FLOAT_MS);
        const ui = this.toUi(simPx(top.x), simPx(top.y));
        place(f.text, ui.x, ui.y - 4 - rise, 0.5, 1);
      }
      blinkOut(f.text, f.life, FLOAT_BLINK_MS);
      return true;
    });
  }

  private updatePanelResult(): void {
    const p = this.panel;
    if (!p || p.resultAt < 0) return;
    const elapsed = this.time.now - p.resultAt;
    if (elapsed >= REFUSAL_LIFE_MS) {
      p.result.setVisible(false);
      p.resultAt = -1;
      // The line's row goes with it.
      this.placePanel(p);
    } else p.result.setVisible(refusalVisible(elapsed));
  }

  /** What the playtests read: the roam state, the pose, the server's answers and the panel. */
  snapshot(): {
    state: ReturnType<RoamSession['position']> & { gait: string; facing: number; tick: number };
    pose: string;
    /** The pose's sheet facing (S, E, …): the sleep stand-in's is S, its back to the post. */
    facing: string;
    response: HoldingResponse | null;
    panel: string | null;
    /** The station panel's lines as shown. */
    panelLines: StationLines | null;
    result: string;
    /** The station panel's layout while open: whether the result line's row is there, and its height (UI px, without its drop shadow). */
    panelBox: { footer: boolean; height: number } | null;
    /** The floaters alive this frame ("+1", "+3", the tile's letters). */
    floats: string[];
    prompt: boolean;
    chip: ReturnType<typeof chipState>;
    /** Every prop's sheet, frame and depth, and the Kindled's depth, for the draw-order checks. */
    props: ReturnType<HoldingWorld['propFrames']>;
    /** The weapons hung on the rack's pegs (#256): item id, peg, the cell's top-left and depth. */
    hung: ReturnType<HoldingWorld['hungFrames']>;
    playerDepth: number;
    /** The Writ (M2 Task 4a): the HUD's block, the panel and the Name screen while open. */
    writ: WritHud | null;
    writPanel: ReturnType<WritPanel['snapshot']> | null;
    /** The weapon rack's panel while open (M2 Task 8). */
    rackPanel: ReturnType<RackPanel['snapshot']> | null;
    nameScreen: ReturnType<NameScreen['snapshot']> | null;
    writTip: boolean;
    /** The HUD's Writ block (UI px), for the tooltip hover. */
    writRect: ViewRect;
    lettersLoaded: boolean;
    /** Kesh (M2 Task 4b): the prompt's verb, the talk box, his row and frame, the thrown thing in the air. */
    promptLabel: string;
    talk: ReturnType<TalkBox['snapshot']> | null;
    talkRect: ViewRect | null;
    kesh: ReturnType<HoldingWorld['keshState']>;
    /** The camera's scroll (world px). */
    scroll: { x: number; y: number };
    /** The plots (M2 Task 5): as drawn, the seal scene, the plot sentence panel, the seal's tooltip. */
    plots: ReturnType<PlotsLayer['snapshot']>;
    sealing: string | null;
    plotPanel: ReturnType<PlotPanel['snapshot']> | null;
    plotTip: boolean;
    /** The tip as drawn: its panel's corner (UI px), its line and the world point it is asked at; null while hidden. */
    plotTipAt: { x: number; y: number; text: string; world: { x: number; y: number } } | null;
    /** Build mode (M2 Task 6): the side list, the pieces as drawn with the ghost and the building moment, the ghost's placement. */
    build: ReturnType<BuildMode['snapshot']> | null;
    pieces: ReturnType<PiecesLayer['snapshot']>;
    ghost: Ghost | null;
    /** The away card while it is open (M2 Task 7), and its rectangle (UI px). */
    away: ReturnType<AwayCardPanel['snapshot']> | null;
    awayRect: ViewRect | null;
    /** The toasts showing, oldest first. */
    toasts: ReturnType<typeof toastStore.snapshot>;
    /** Sleep's moment at the post: the Kindled sitting (or standing, without a sit row), then lying down where the sheet has the row, before the cut. */
    sitting: boolean;
    /** Touch (M2 Task 10): a tap walk under way, and the touch layer as laid out and whether it shows. */
    walking: boolean;
    touch: { shown: boolean; controls: TouchControls['layout']['controls']; stickRadius: number };
  } {
    const s = this.session.state;
    return {
      state: { ...this.session.position(), gait: s.gait, facing: s.facing, tick: s.tick },
      pose: this.world.pose ? `${this.world.pose.name}/${this.world.pose.frame}` : '',
      facing: this.world.pose?.facing ?? '',
      response: this.response,
      panel: this.panel?.id ?? null,
      panelLines: this.panel?.lines ?? null,
      result: this.panel?.result.visible ? this.panel.result.text : '',
      panelBox: this.panel ? { footer: this.panel.resultAt >= 0 || this.panel.waiting, height: this.panel.rect.h - 1 } : null,
      floats: this.floaters.map((f) => f.text.text),
      prompt: this.prompt.container.visible,
      chip: chipState(this.response, this.serverNow()),
      props: this.world.propFrames(),
      hung: this.world.hungFrames(),
      playerDepth: this.world.playerDepth(),
      writ: this.writHud(),
      writPanel: this.writPanel?.snapshot() ?? null,
      rackPanel: this.rackPanel?.snapshot() ?? null,
      nameScreen: this.nameScreen?.snapshot() ?? null,
      writTip: this.hud.writTipVisible,
      writRect: this.hud.writRect,
      lettersLoaded: this.letterSheet !== null,
      promptLabel: this.promptLabel,
      talk: this.talkBox?.snapshot() ?? null,
      talkRect: this.talkBox?.rect() ?? null,
      kesh: this.world.keshState(),
      scroll: { ...this.scroll },
      plots: this.plots.snapshot(),
      sealing: this.plots.sealing,
      plotPanel: this.plotPanel?.snapshot() ?? null,
      plotTip: this.plotTipVisible,
      plotTipAt: this.plotTipAt,
      build: this.build?.snapshot() ?? null,
      pieces: this.pieces.snapshot(),
      ghost: this.ghost,
      away: this.away?.snapshot() ?? null,
      awayRect: this.away?.rect() ?? null,
      toasts: toastStore.snapshot(),
      sitting: this.world.sitting !== null,
      walking: this.walk !== null,
      touch: { shown: this.touch.shown, controls: this.touch.layout.controls, stickRadius: this.touch.layout.stickRadius },
    };
  }

  override update(_time: number, delta: number): void {
    const refit = this.fitCameras();
    // The input that closed the away card is acted on here, after every handler has yielded to it (M2 Task 7).
    if (this.away && this.awayDismiss) this.closeAway();
    this.session.update(delta);
    if (this.session.pressed & Button.Interact) this.use();
    // A tap walk that ended: its thing is used if the Kindled is in reach of it.
    if (this.arrived) {
      const target = this.arrived;
      this.arrived = null;
      if (!this.modalOpen() && this.inReach(target)) this.useTarget(target);
    }
    this.followCamera(refit || this.session.state.tick <= 1);
    this.world.setKeshTalking(this.talkBox !== null && keshSpeaking(this.talk.step));
    this.world.draw(this.session.state, this.session.position());
    this.plots.update(this.time.now, this.serverNow());
    this.pieces.update(this.time.now);
    this.updateGhost();
    if (this.afterSeal && this.plots.sealing === null) {
      const next = this.afterSeal;
      this.afterSeal = null;
      next();
    }
    this.hud.draw(
      chipState(this.response, this.serverNow()),
      packFill(this.inventory),
      purseGin(this.inventory),
      this.writHud(),
      this.letterSheet,
      this.bodyRects(),
      delta,
      toastStore.rect,
    );
    toastStore.dither = this.hud.toastsDithered;
    // The hand over the pack button and the chip, only where a press on that one would act (ART, #524, #527); before
    // the touch layer's, which does the same for the gear.
    const pointer = this.input.activePointer;
    const cover = this.cover();
    this.hud.updateCursor(
      { pack: holdingHudControlActs('pack', cover), chip: holdingHudControlActs('chip', cover) },
      deviceStore.get(),
      pointer.wasTouch,
      this.uiCam.getWorldPoint(pointer.x, pointer.y),
    );
    this.touch.update(delta);
    this.updateWritToasts();
    this.updatePrompt();
    this.updatePlotTip();
    this.updateFloaters(delta);
    // Before the panels' own updates, so a waiting line and its row are laid out in the frame they come (#544).
    this.wait.tick(this.time.now);
    this.readWait.tick(this.time.now);
    this.updatePanelResult();
    if (this.nameScreen) {
      this.nameScreen.update(this.game.canvas);
      if (this.nameScreen.done) {
        this.closeNameScreen();
        this.afterNaming();
      }
    }
    this.writPanel?.update(this.serverNow());
    this.rackPanel?.update();
    this.plotPanel?.update();
    this.build?.update();
    this.talkBox?.layout();
    this.away?.layout();
    // A plot's panel shows "Next in …" from the clock: refresh its lines once a minute.
    if (
      this.panel?.lines?.next &&
      Math.floor(this.serverNow() / 60_000) !== Math.floor((this.serverNow() - delta) / 60_000)
    )
      this.syncPanel();

    // The pad (#298, #319): Circle and Options back out as Esc does; with something open the D-pad moves the focus and
    // Cross presses it (places, in build mode), whatever the preset binds to them (`HOLDING_OPEN_READS`); with nothing
    // open the interact button (Cross) is Use. The roam never sees the pad's interact (`padInteract: false`), so this is
    // the one place a press is read, and it does one thing: a Cross that opens a panel here does not also press its
    // focus, and a press that is Use is not read by what it opened. No stop binding: the chip and the panel.
    // The `inventory` binding (the Touchpad or Select, button 8; #525, #575) is the I key's press: read here too, after back, confirm and Use.
    const edges = padEdges(this.pad);
    const press = holdingPadPress(
      edges,
      buttonsFor(controlsStore.get(), 'interact', 'calm'),
      this.nameScreen ? 'name' : this.modalOpen(),
      buttonsFor(controlsStore.get(), 'inventory', 'calm'),
    );
    const confirmed = (): boolean => press === 'confirm';
    if (this.away) {
      // A pad button that goes down, or the left stick pushed past the menu threshold from rest, closes the card and
      // does nothing else. A stick already pushed as the card opened must first come back to rest (`awayStickStep`,
      // GAME DESIGN on #616, #617): the card can open under a player who is walking. Rest is the walk's deadzone,
      // not the menu threshold (#623, #625): a tilt the Kindled walks on is never rest.
      const axes = connectedPad()?.axes ?? [];
      const step = awayStickStep(this.awayStick, axes[0] ?? 0, axes[1] ?? 0);
      this.awayStick = step.stick;
      if (edges.length > 0 || step.closes) this.awayDismiss = true;
      return;
    }
    if (this.nameScreen) {
      // The Name screen (#316, #351): Circle or Options closes it, Cross is CONFIRM, Triangle is SLEEP; nothing else
      // is read here (the Name is typed).
      const name = namePadPress(edges);
      if (name === 'back') this.back();
      else if (name === 'confirm') this.nameScreen.press();
      else if (name === 'sleep') this.nameScreen.pressSleep();
    } else if (press === 'back') this.back();
    else if (press === 'use') this.use();
    else if (press === 'inventory') this.inventoryBinding();
    else if (this.build) this.buildPad(edges, confirmed);
    else if (this.talkBox) {
      const axes = connectedPad()?.axes ?? [];
      const sy = Math.abs(axes[1] ?? 0) > MENU_STICK_PUSH ? Math.sign(axes[1] ?? 0) : 0;
      const pushedY = sy !== 0 && sy !== this.stick.y ? sy : 0;
      this.stick = { x: 0, y: sy };
      if (edges.includes(MENU_BUTTONS.up) || pushedY < 0) {
        this.talk.moveFocus(-1);
        this.syncTalk();
      } else if (edges.includes(MENU_BUTTONS.down) || pushedY > 0) {
        this.talk.moveFocus(1);
        this.syncTalk();
      } else if (confirmed()) this.talkAdvance();
    } else if (this.rackPanel) {
      const axes = connectedPad()?.axes ?? [];
      const sy = Math.abs(axes[1] ?? 0) > MENU_STICK_PUSH ? Math.sign(axes[1] ?? 0) : 0;
      const pushedY = sy !== 0 && sy !== this.stick.y ? sy : 0;
      this.stick = { x: 0, y: sy };
      if (edges.includes(MENU_BUTTONS.up) || pushedY < 0) this.rackPanel.moveFocus(-1);
      else if (edges.includes(MENU_BUTTONS.down) || pushedY > 0) this.rackPanel.moveFocus(1);
      else if (confirmed()) this.rackPanel.press();
    } else if (this.writPanel || this.plotPanel) {
      const p = this.writPanel ?? this.plotPanel;
      if (!p) return;
      // The left stick moves the focus like the D-pad: once per push past the menus' threshold (`MENU_STICK_PUSH`).
      const axes = connectedPad()?.axes ?? [];
      const sx = Math.abs(axes[0] ?? 0) > MENU_STICK_PUSH ? Math.sign(axes[0] ?? 0) : 0;
      const sy = Math.abs(axes[1] ?? 0) > MENU_STICK_PUSH ? Math.sign(axes[1] ?? 0) : 0;
      const pushedX = sx !== 0 && sx !== this.stick.x ? sx : 0;
      const pushedY = sy !== 0 && sy !== this.stick.y ? sy : 0;
      this.stick = { x: sx, y: sy };
      if (edges.includes(MENU_BUTTONS.up) || pushedY < 0) p.moveFocus(-1);
      else if (edges.includes(MENU_BUTTONS.down) || pushedY > 0) p.moveFocus(1);
      else if (edges.includes(MENU_BUTTONS.left) || pushedX < 0) p.moveSide(-1);
      else if (edges.includes(MENU_BUTTONS.right) || pushedX > 0) p.moveSide(1);
      else if (confirmed()) p.press();
    } else if (this.panel) {
      if (
        [MENU_BUTTONS.left, MENU_BUTTONS.right, MENU_BUTTONS.up, MENU_BUTTONS.down].some((b) =>
          edges.includes(b),
        )
      )
        this.moveFocus(1);
      else if (confirmed()) this.pressFocused();
    }
  }
}

/** The UI rectangle spanning two projected corners, rounded outwards. */
function outward(a: { x: number; y: number }, b: { x: number; y: number }): UiRect {
  const x0 = Math.floor(Math.min(a.x, b.x));
  const y0 = Math.floor(Math.min(a.y, b.y));
  return {
    x: x0,
    y: y0,
    w: Math.ceil(Math.max(a.x, b.x)) - x0,
    h: Math.ceil(Math.max(a.y, b.y)) - y0,
  };
}

/** A plot of the layout, for the playtests' scripted walks (its id, rectangle and signpost). */
export function layoutPlotFor(id: string): PlotView['id'] | undefined {
  return holdingLayout().plots.find((p) => p.id === id)?.id;
}
