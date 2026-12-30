import Phaser from 'phaser';
import { roomTemplates, RUN_MAX_TICKS, runItems, type InteractableType, type RunStartResponse } from '@iot/shared';
import { enemyParams, SUB, TICK_HZ, TILE_PX, type RunResults, type SimEvent, type Tuning } from '@iot/sim';
import { Controls } from '../game/controls.js';
import { interactables, promptTarget, type Interactable } from '../game/interact.js';
import { AnswerLine, GoneAsk, PickupWorld, placedPickups, promptable, TAKE_FLOAT_DRAW, tipNow } from '../game/pickupView.js';
import { api } from '../api.js';
import { serverRuns } from '../game/serverRun.js';
import { Session, type PlaytestStart } from '../game/session.js';
import { tuningStore } from '../game/tuningStore.js';
import { fitUi, fitWorldView, viewInUi, type Rect as ViewRect, type UiFit, type WorldFit } from '../game/view.js';
import { Palette } from '../palette.js';
import { chargeStage } from '../render/charge.js';
import { Fx } from '../render/fx.js';
import { hintItems, HintRow } from '../render/hint.js';
import { Hud, type BodyRect, type Corner, type Rect } from '../render/hud.js';
import { bannerLine, floorUnder, freeOnScreen, uiRectToWorld, type BannerView } from '../render/bannerLine.js';
import { clampScroll } from '../render/camera.js';
import { DEPTH } from '../render/depth.js';
import { simPx, worldPx } from '../render/scale.js';
import { preloadSheets, registerSheetFrames } from '../render/sheets.js';
import { preloadTileSheet } from '../render/roomTiles.js';
import { preloadSpriteSheets, registerSpriteSheets } from '../render/spriteSheets.js';
import { blinkOut, body, place, preloadFonts, registerFonts, worldWord, type Text } from '../render/text.js';
import { panel } from '../render/ui.js';
import { drawReticle, rad, WorldRenderer } from '../render/world.js';
import { TouchControls, type TouchButtonState } from '../ui/touchControls.js';
import { ABILITY_CONTROLS, type TouchControlId } from '../game/touchLayout.js';
import { leaveRunView, LEAVE_CONFIRM_MS, TapAgain, type LeaveInput } from '../game/tapAgain.js';
import { deviceStore } from '../game/activeDevice.js';
import { MENU_BUTTONS, padEdges, padEdgeState } from '../game/gamepad.js';
import { eventKeyFor, keyboardKeys } from '../game/keyboard.js';

const END_DELAY_MS = 1900;
/**
 * The room banner's usual line, UI px below the top of the world view (M1's 84 of 270). Where something other than
 * floor lies under the banner there, it stands on the nearest line over floor instead (`chooseBannerLine`, #595).
 */
const BANNER_Y = 84;
/** The banner's sub line, UI px below its word's line. */
const BANNER_SUB_DROP = 22;
/** The banner blinks out over its last 300 ms (no alpha fade: readability.md §4). */
const BANNER_BLINK_MS = 300;
/** The prompt's foot, sim px above the thing's point (the centre of its cell). */
const PROMPT_RISE = 12;
/** The tip over a thing (its tooltip, a refused Take's answer), UI px: the widest line of its text, its padding, its gap over the prompt. */
const TIP_WRAP = 168;
const TIP_PAD = 4;
const TIP_GAP = 2;
/**
 * The alpha of the perfect dodge's slow-mo dim: `hollow-deep` over the world view and under the HUD while the slow-mo
 * runs, there and gone in one frame. One of the client's two alphas (docs/design/readability.md §2, "The client has
 * two alphas"; the other is F3's overlay in render/world.ts), kept as built (ART, #583); nothing else takes it as a
 * precedent.
 */
const SLOWMO_DIM_ALPHA = 0.28;

export interface ResultsData {
  seed: number;
  weapon: string;
  results: RunResults;
  /** How many rooms the run's encounter has (EF-6: not always 3); absent, the screen shows the rooms cleared alone. */
  rooms?: number;
  /** The permille of the carried Sparkglass a death keeps in this run (its tuning's `run.sparkglassKeptOnDeath`): the KEPT row's percentage (#505). */
  keptOnDeath: number;
  /** The server's run, when there is one: the results screen shows a refusal of its end. */
  runId?: string;
  /** Why the server refused the run's start (signed in; #333): the screen says the run was not counted. */
  notCounted?: string;
}

export interface GameData {
  seed: number;
  /** One weapon per run, picked on the start screen. */
  weapon: string;
  /** Playtests and screenshots only: run in these templates of rooms.json, by name (default: all of them). */
  rooms?: string[];
  /** The server's start of this run (its id and the slots filled from the pack); absent when signed out. */
  serverRun?: RunStartResponse;
  /** Signed in, why the server refused the run's start (#333): it plays on its own, and the results screen says so. */
  notCounted?: string;
  /** Playtests only (`window.__iot.startRun`): the autopilot, the speed and the hold the session starts with (#346). */
  playtest?: PlaytestStart;
}

export class GameScene extends Phaser.Scene {
  session!: Session;
  controls!: Controls;
  world!: WorldRenderer;
  private fx!: Fx;
  private hud!: Hud;
  private worldLayer!: Phaser.GameObjects.Layer;
  private hudLayer!: Phaser.GameObjects.Layer;
  /** The UI camera (the main camera is the world's). */
  private uiCam!: Phaser.Cameras.Scene2D.Camera;
  /** The world view and the UI grid for the current canvas, and the view in UI px. */
  private worldFit: WorldFit = { zW: 1, w: 960, h: 540, x: 0, y: 0 };
  private uiFit: UiFit = { zU: 1, w: 480, h: 270 };
  private frame: ViewRect = { x: 0, y: 0, w: 480, h: 270 };
  private fitKey = '';
  /** The world camera's scroll this frame, whole world px (shake included). */
  private scroll = { x: 0, y: 0 };

  private banner!: Text;
  private bannerSub!: Text;
  private bannerLife = 0;
  /** The line the banner stands on, UI px below the top of the view: chosen once per banner (render/bannerLine.ts). */
  private bannerY = BANNER_Y;
  /** A banner started (or the canvas changed under one): its line is chosen at the end of this frame's update, before it is first drawn. */
  private bannerPending = false;
  private tint!: Phaser.GameObjects.Rectangle;
  /** The mouse reticle: the cursor in a run, on the UI grid at the pointer. */
  private cursor!: Phaser.GameObjects.Graphics;
  /** The interact prompt (Calm only) over the nearest interactable in reach (game/interact.ts). */
  private prompt!: HintRow;
  /** The tip over a thing (UI grid): the prompted thing's tooltip, or a refused Take's answer line in its place. */
  private tipG!: Phaser.GameObjects.Graphics;
  private tip!: Text;
  /** The placed pickups of this Kindled's world: what is gone, the Takes on their way (game/pickupView.ts, #377). */
  private pickupWorld = new PickupWorld();
  /** The question of what is gone, asked on every room entered until it is answered; null without a server run. */
  private goneAsk: GoneAsk | null = null;
  /**
   * What an accepted interact press does, by the type of the prompted thing. A type with no entry has no prompt
   * (`promptNow`), so no prompt is ever shown whose press does nothing (#464).
   */
  private readonly presses: Partial<Record<InteractableType, (target: Interactable) => void>> = {
    pickup: (target) => {
      this.take(target);
    },
  };
  /** The answer to a refused Take ("Your pack is full."): one line, replaced by the next. */
  private readonly answerLine = new AnswerLine();
  private seed = 0;
  private weapon = 'hookblade';
  private rooms: string[] | undefined;
  private serverRun: RunStartResponse | undefined;
  /** Why the server refused this run's start, when it did: the results screen's "Not counted: …" (#333). */
  private notCounted: string | undefined;
  private playtest: PlaytestStart | undefined;
  /** The input log went to the server (once: at the end of the run, or when the scene shuts down first). */
  private settled = false;
  /** The touch layer (M2 Task 10): the stick, LIGHT, HEAVY, DODGE, the Haul's arc, the item slots, USE and the gear. */
  touch!: TouchControls;
  /**
   * Leaving the run: the gear (tap or click), Esc and the pad's Options, on a second press of the same kind within
   * `ui.leaveConfirmMs` (GAME DESIGN, 2026-10-21; Esc and Options 2026-12-10, #281 and #284).
   */
  private readonly leaveRun = new TapAgain(LEAVE_CONFIRM_MS);
  /** The pad's buttons last frame, for Options' press (one already held when the run starts waits for its release). */
  private pad: { prev: boolean[] } = { prev: [] };
  private endAt = -1;
  private camX = 0;
  private camY = 0;
  private lastRoom = -1;
  fps = 0;

  constructor() {
    super('game');
  }

  init(data: GameData): void {
    this.seed = data.seed;
    this.weapon = data.weapon;
    this.rooms = data.rooms;
    this.serverRun = data.serverRun;
    this.notCounted = data.notCounted;
    this.playtest = data.playtest;
    this.settled = false;
    this.endAt = -1;
    this.lastRoom = -1;
    // A run left mid-banner (the gear, a new run) must not hand its banner's life to this one (#601). Here and not in
    // `create()`, with the run's other state: `init` runs without a browser, so the reset is tested (#605).
    this.bannerLife = 0;
    this.bannerPending = false;
  }

  preload(): void {
    preloadSheets(this);
    preloadSpriteSheets(this);
    preloadTileSheet(this);
    preloadFonts(this);
  }

  create(): void {
    registerSheetFrames(this);
    registerSpriteSheets(this);
    registerFonts(this);
    this.cameras.main.setBackgroundColor(Palette.hollow);
    this.worldLayer = this.add.layer();
    this.hudLayer = this.add.layer();
    const juice = () => tuningStore.get().juice;
    // The pointer is read through the world camera, in sim px (aim, the reticle).
    this.controls = new Controls(this, (p) => {
      const w = this.cameras.main.getWorldPoint(p.x, p.y);
      return { x: simPx(w.x), y: simPx(w.y) };
    });
    const rooms = this.rooms;
    const templates = rooms ? roomTemplates.filter((t) => rooms.includes(t.name)) : roomTemplates;
    const items = this.serverRun ? runItems(this.serverRun.slots) : undefined;
    this.session = new Session(this.seed, this.weapon, this.controls, templates.length ? templates : roomTemplates, items, this.playtest);
    this.world = new WorldRenderer(this, this.worldLayer, juice, () => tuningStore.get().anim);
    this.fx = new Fx(this, this.worldLayer, this.hudLayer, juice, (x, y) => this.toUi(x, y));
    // Words over the world are UI px, placed at their projected world position (readability.md §4).
    this.prompt = new HintRow(this, { backdrop: true }).setVisible(false);
    this.prompt.container.setDepth(DEPTH.prompt);
    this.hudLayer.add(this.prompt.container);
    this.tipG = this.add.graphics().setDepth(DEPTH.prompt).setVisible(false);
    this.tip = body(this, 0, 0, '', Palette.uiInk, TIP_WRAP).setDepth(DEPTH.prompt).setVisible(false);
    this.hudLayer.add([this.tipG, this.tip]);
    // The placed pickups: with a server run, ask what has left this Kindled's world, on every room entered until it
    // is answered (`roomEnter`, the first room's included); until then, and without a server run (signed out, a run
    // not counted: no Kindled, no open run for a Take), nothing of a pickup shows.
    const pickupWorld = new PickupWorld();
    this.pickupWorld = pickupWorld;
    this.answerLine.clear();
    this.goneAsk = this.serverRun ? new GoneAsk(pickupWorld, () => api.pickups()) : null;
    // The slow-mo dim over the world view, under the HUD (`SLOWMO_DIM_ALPHA`); at alpha 0 it draws nothing.
    this.tint = this.add.rectangle(0, 0, 1, 1, Palette.hollow, 0).setOrigin(0, 0);
    this.hudLayer.add(this.tint);
    const tuning: Tuning = tuningStore.get();
    const weaponName = tuning.weapons[this.weapon]?.name ?? this.weapon;
    this.hud = new Hud(this, this.hudLayer, this.session.run, weaponName, this.controls);

    // Words over the world: dark ink, no panel, no shadow (readability.md §4).
    this.banner = worldWord(this, 0, 0, '', 16).setVisible(false);
    this.bannerSub = worldWord(this, 0, 0, '').setVisible(false);
    this.hudLayer.add([this.banner, this.bannerSub]);
    this.cursor = this.add.graphics().setDepth(DEPTH.cursor);
    this.hudLayer.add(this.cursor);
    this.touch = new TouchControls(this, {
      mode: 'run',
      layer: this.hudLayer,
      // In a run the OS cursor is always hidden and the reticle is the cursor (controls.md §2): no hand over the gear (#283).
      handCursor: false,
      uiZoom: () => this.uiFit.zU,
      avoid: () => Object.values(this.hud.panelRects()),
      // With a mouse or a pad the gear sits left of the room counter, top right (#244).
      gearAnchor: () => this.hud.panelRects().tr,
      // Only the unlocked abilities show on touch; the arc grows as they unlock (GAME DESIGN, 2026-10-21).
      abilities: ABILITY_CONTROLS.filter((_, i) => {
        const a = this.session.run.params.weapon.abilities[i];
        return a !== undefined && !a.locked;
      }),
      // USE only while a prompt is up (Calm, a thing in reach).
      showing: (id) => id !== 'use' || this.prompt.container.visible,
      // A tap on a thing is Interact; on the ground of a run's room, nothing (tap to walk is the holding's).
      onTap: (x, y) => {
        this.tapAt(x, y);
      },
      onControl: (id, via) => {
        // The gear (a tap, or a click on every device) is the menu: a run has no pause yet, so it leaves for the start
        // screen, on a second tap or click within `ui.leaveConfirmMs` (GAME DESIGN, 2026-10-21: a stray thumb never ends a run).
        if (id === 'gear') this.pressLeave(via);
      },
      state: (id) => this.touchState(id),
    });
    this.controls.touch = this.touch.input;
    // A click on the gear is the gear's, never LIGHT (the left mouse button).
    this.controls.pointerTaken = (p) => this.touch.hits(p);

    // Two cameras on two grids (game/view.ts): the world's (main) at zW, the UI's over it at zU.
    this.uiCam = this.cameras.add(0, 0, this.scale.width, this.scale.height);
    this.uiCam.ignore(this.worldLayer);
    this.cameras.main.ignore(this.hudLayer);
    this.cameras.main.setOrigin(0, 0);
    this.uiCam.setOrigin(0, 0);
    this.fitKey = '';
    this.fitCameras();
    this.input.setDefaultCursor('none');

    // Esc (the `menu` binding) feeds the same leave rule as the gear (GAME DESIGN, 2026-12-10, #284). A held key's
    // repeats are not presses, so holding Esc never confirms; Esc is bound to nothing else in a run, never the sim's.
    const menuKeys = keyboardKeys('menu').map((k) => eventKeyFor(k).toLowerCase());
    const onKey = (e: KeyboardEvent): void => {
      if (!e.repeat && menuKeys.includes(e.key.toLowerCase())) this.pressLeave('press');
    };
    const kb = this.input.keyboard;
    kb?.on('keydown', onKey);
    this.pad = padEdgeState();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      kb?.off('keydown', onKey);
      // Left before the end (the gear, a new run): the server still replays what was played and settles it.
      this.settle();
      this.touch.destroy();
      this.session.dispose();
      this.controls.dispose();
      this.input.setDefaultCursor('default');
    });
  }

  /**
   * Fit the cameras to the canvas (every frame; it only acts on a change,
   * which a window resize or a browser zoom makes): the world camera on the
   * centred world view at zW, the UI camera over the whole canvas at zU, the
   * HUD on the view's edges in UI px.
   */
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
    this.cameras.main.setViewport(w.x, w.y, w.w * w.zW, w.h * w.zW).setZoom(w.zW);
    this.uiCam.setViewport(0, 0, Wd, Hd).setZoom(this.uiFit.zU).setScroll(0, 0);
    this.hud.setFrame(this.frame);
    this.tint.setPosition(this.frame.x, this.frame.y).setSize(this.frame.w, this.frame.h);
    // A new canvas under a banner that is up: its line was a line of the old view, so it is chosen again.
    if (this.bannerLife > 0) this.bannerPending = true;
    if (this.banner.visible) this.placeBanner();
    return true;
  }

  /** A press of the leave rule (the gear, Esc, Options): the second of the same kind within the window leaves the run. */
  private pressLeave(via: LeaveInput): void {
    if (this.leaveRun.tap(this.time.now, via)) this.scene.start('start');
  }

  /** A point of the world (sim px) on the UI grid (UI px, unrounded): through the world camera, then into UI px. */
  toUi(x: number, y: number): { x: number; y: number } {
    const w = this.worldFit;
    const z = this.uiFit.zU;
    return {
      x: (w.x + (worldPx(x) - this.scroll.x) * w.zW) / z,
      y: (w.y + (worldPx(y) - this.scroll.y) * w.zW) / z,
    };
  }

  /** The world view in UI px (playtests, the HUD). */
  viewFrame(): Readonly<ViewRect> {
    return this.frame;
  }

  /** The cameras' fits (playtests and screenshots read them). */
  fits(): { world: Readonly<WorldFit>; ui: Readonly<UiFit> } {
    return { world: this.worldFit, ui: this.uiFit };
  }

  private showBanner(text: string, sub = '', ms = 1400): void {
    this.banner.setText(text).setVisible(true);
    this.bannerSub.setText(sub).setVisible(sub !== '');
    this.bannerY = BANNER_Y;
    this.bannerPending = true;
    this.placeBanner();
    this.bannerLife = ms;
  }

  /** The banner over the top of the view, centred, on its line (UI px). */
  private placeBanner(): void {
    const cx = this.frame.x + this.frame.w / 2;
    place(this.banner, cx, this.frame.y + this.bannerY, 0.5);
    place(this.bannerSub, cx, this.frame.y + this.bannerY + BANNER_SUB_DROP, 0.5);
  }

  /**
   * The line for the banner that just started (docs/design/readability.md §4, "A banner stands over floor"; #595):
   * `BANNER_Y` while floor lies under its word and its sub line, else the nearest line where it does, on the screen
   * and under no HUD panel or touch control; `BANNER_Y` when the view has none (`bannerLine`). Read once, at the end
   * of the update the banner started in, so the HUD's panels are laid out (a run's first frame included) and the
   * room is the one entered. The room is read where the camera is going (`cameraTarget`), not where it is this
   * frame: on a run's first frame, and while it eases after the Kindled, that is where the banner is read.
   */
  private chooseBannerLine(): number {
    const s = this.session.state;
    const w = this.worldFit;
    const f = this.frame;
    const target = this.cameraTarget();
    const view: BannerView = { x: w.x, y: w.y, zW: w.zW, zU: this.uiFit.zU, scrollX: Math.round(target.x), scrollY: Math.round(target.y) };
    const room = { name: this.session.run.templates[s.room.template]?.name ?? String(s.room.template), tiles: s.room.tiles };
    const cx = f.x + f.w / 2;
    const texts = this.bannerSub.text ? [this.banner, this.bannerSub] : [this.banner];
    const blocked = [...Object.values(this.hud.panelRects()), ...this.touch.drawnRects()];
    return bannerLine({
      usual: BANNER_Y,
      last: f.h,
      // Each text's box where `placeBanner` would put it on that line.
      boxes: (line) => texts.map((t, i) => ({ x: Math.round(cx - t.width * 0.5), y: Math.round(f.y + line + i * BANNER_SUB_DROP), w: t.width, h: t.height })),
      floor: (box) => floorUnder(room, uiRectToWorld(box, view)),
      free: (box) => freeOnScreen(box, f, blocked),
    });
  }

  /**
   * The banner's part of a frame, at the end of the update, once the HUD and the touch controls are laid out and
   * before anything is drawn: a banner that started this frame takes its line (`chooseBannerLine`), and one that is
   * up lives `delta` ms less and blinks out over its last `BANNER_BLINK_MS`. Its own method so the line's hookup is
   * tested without a browser (GameScene.test.ts, #601); that `update()` calls it, the e2e smoke sees (#605).
   */
  private stepBanner(delta: number): void {
    if (this.bannerPending) {
      this.bannerPending = false;
      this.bannerY = this.chooseBannerLine();
      this.placeBanner();
    }
    if (this.bannerLife > 0) {
      this.bannerLife -= delta;
      blinkOut(this.banner, this.bannerLife, BANNER_BLINK_MS);
      if (this.bannerSub.text) blinkOut(this.bannerSub, this.bannerLife, BANNER_BLINK_MS);
    }
  }

  private onEvents(events: SimEvent[]): void {
    const j = tuningStore.get().juice;
    const P = this.session.run.params;
    for (const e of events) {
      switch (e.type) {
        case 'hit': {
          const x = e.x / SUB;
          const y = e.y / SUB;
          this.fx.shake(e.shake);
          // Hit flash: the struck target turns signal-hit white for 1-2 frames, then its hit frame for 100 ms.
          this.fx.flash(`h${e.id}`, j.hitFlashFrames);
          this.world.characters.hit(`h${e.id}`);
          this.fx.chips(x, y, rad(e.dir), e.shell ? Math.ceil(j.chipParticles / 2) : j.chipParticles);
          if (e.shell) this.fx.burst(x, y, 3, Palette.shell, j.particleSpeed * 1.5, { dir: rad(e.dir) + Math.PI, spread: 1.4, life: 160 });
          if (e.broke >= 0) {
            this.fx.chips(x, y, rad(e.dir), j.shellBreakParticles);
            // The hit ring: the one 2 px ring (ART 2026-10-17).
            this.fx.ring(x, y, 4, 16, 260, Palette.shellCrack, 2);
            this.fx.float(x, y - 10, e.broke === 0 && enemyParams(P, e.kind).shell.length > 1 ? 'CRACK' : 'BREAK', 600);
          }
          break;
        }
        case 'playerHurt':
          this.fx.shake(e.shake);
          this.fx.flash('p', j.hitFlashFrames);
          this.world.characters.hit('p');
          this.fx.burst(e.x / SUB, e.y / SUB, 10, Palette.hurt, j.particleSpeed, { dir: rad(e.dir), spread: 2 });
          this.fx.float(e.x / SUB, e.y / SUB - 14, `-${e.damage}`, 650, Palette.hurtInk);
          if (e.armored) this.fx.ring(e.x / SUB, e.y / SUB - 4, 6, 12, 200, Palette.uiBevel, 1);
          break;
        case 'held': {
          // Pinned on the hook: a tight ring that snaps shut around the husk.
          const h = this.session.state.enemies.find((x) => x.id === e.id);
          if (h) this.fx.ring(h.x / SUB, h.y / SUB, 10, 3, e.ms, Palette.blade, 1);
          break;
        }
        case 'haulHit':
          this.fx.shake(e.pull === 'player' ? 2 : 1);
          this.fx.burst(e.x / SUB, e.y / SUB, 4, Palette.blade, 60, { life: 200 });
          break;
        case 'haulMiss':
          this.fx.burst(e.x / SUB, e.y / SUB, 3, Palette.floorEdge, 30, { life: 180 });
          break;
        case 'itemUsed': {
          const p = this.session.state.player;
          // The health panel lights the frame of the slot eaten from while the heal lasts (#608); a use that starts
          // a heal (none ran on the tick before) puts out the frames of the heal before it (#605).
          this.hud.itemUsed(e.slot, this.session.startsHeal(e));
          this.fx.float(p.x / SUB, p.y / SUB - 16, e.id.toUpperCase(), 700);
          this.fx.ring(p.x / SUB, p.y / SUB, 2, 12, 300, Palette.healthFill, 1);
          break;
        }
        case 'chestOpened':
          this.fx.burst(e.x / SUB, e.y / SUB - 4, 8, Palette.spark, 60, { dir: -Math.PI / 2, spread: 1.2, life: 400 });
          if (e.count > 0) this.fx.float(e.x / SUB, e.y / SUB - 14, `+${e.count} ${e.item.toUpperCase()}`, 900, Palette.spark);
          break;
        case 'shellRegrow': {
          const h = this.session.state.enemies.find((x) => x.id === e.id);
          if (h) this.fx.ring(h.x / SUB, h.y / SUB, 2, 10, 260, Palette.shell, 1);
          this.world.characters.regrow(e.id);
          break;
        }
        case 'dodge':
          this.fx.burst(e.x / SUB, e.y / SUB + 5, 5, Palette.floorEdge, 40, { dir: rad(e.dir) + Math.PI, spread: 1.6, life: 260 });
          break;
        case 'perfectDodge':
          this.world.perfectDodge();
          this.fx.ring(e.x / SUB, e.y / SUB, 4, 34, 420, Palette.spark, 1);
          this.fx.burst(e.x / SUB, e.y / SUB, 18, Palette.spark, j.particleSpeed * 1.2, { shape: 'plus' });
          this.fx.float(e.x / SUB, e.y / SUB - 16, `PERFECT +${e.bonus}`, 900, Palette.spark);
          break;
        case 'enemyAttack':
          if (e.kind === 'nutshell') {
            const h = this.session.state.enemies.find((x) => x.id === e.id);
            if (h) {
              const r = P.husks.nutshell.slamRadius / SUB;
              const cx = h.x / SUB + Math.cos(rad(h.attackDir)) * (P.husks.nutshell.slamOffset / SUB);
              const cy = h.y / SUB + Math.sin(rad(h.attackDir)) * (P.husks.nutshell.slamOffset / SUB);
              this.fx.ring(cx, cy, r * 0.4, r, 260, Palette.shellCrack, 1);
              this.fx.burst(cx, cy, 10, Palette.floorEdge, 70, { life: 300 });
              this.fx.shake(2);
            }
          }
          break;
        case 'enemyDeath':
          this.world.characters.huskDied(e.id, e.kind, e.x, e.y);
          this.fx.coreFlare(e.x / SUB, e.y / SUB);
          this.fx.shake(e.kind === 'nutshell' ? 5 : 2);
          break;
        case 'spawn':
          this.fx.ring(e.x / SUB, e.y / SUB, 14, 2, 400, Palette.floorEdge, 1);
          break;
        case 'steal':
          // A thief took Sparkglass (UN-1): the loss over the Kindled as the HUD's count drops, slivers flying off it.
          this.fx.float(e.x / SUB, e.y / SUB - 22, `-${e.count} SPARKGLASS`, 900, Palette.spark);
          this.fx.burst(e.x / SUB, e.y / SUB, 4 * e.count, Palette.spark, 60, { life: 260 });
          break;
        case 'enemyLeft':
          // Gone through an exit (EF-5): the spawn ring played in reverse; its sprite drops with the state.
          this.fx.ring(e.x / SUB, e.y / SUB, 2, 14, 400, Palette.floorEdge, 1);
          if (e.carried > 0) this.fx.float(e.x / SUB, e.y / SUB - 16, `${e.carried} STOLEN`, 900, Palette.spark);
          break;
        case 'interact':
          // The sim took the press (Calm only): the client sends the intent for the thing the prompt is for.
          this.interact();
          break;
        case 'pickup':
          this.fx.burst(e.x / SUB, e.y / SUB, 4, Palette.spark, 50, { life: 220 });
          break;
        case 'roomEnter':
          this.goneAsk?.want();
          this.showBanner(`ROOM ${e.index + 1}/${P.run.rooms.length}`);
          break;
        case 'roomCleared':
          if (e.index < P.run.rooms.length - 1) this.showBanner('CLEARED', 'THE DOOR IS OPEN');
          break;
        case 'runEnd':
          this.showBanner(e.status === 'cleared' ? 'SHARD CLEARED' : 'YOU FELL', '', END_DELAY_MS);
          this.endAt = this.time.now + END_DELAY_MS;
          break;
        default:
          break;
      }
    }
  }

  /** What a touch button shows (M2 Task 10): a cooldown as the run HUD's slots (dodge, the abilities), a locked slot, an item and its count, HEAVY's charge stage. */
  private touchState(id: TouchControlId): TouchButtonState {
    const s = this.session.state;
    const p = s.player;
    const P = this.session.run.params;
    if (id === 'dodge') {
      const cd = p.action === 'dodge' ? 0 : P.dodge.cooldown > 0 ? p.dodgeCooldown / P.dodge.cooldown : 0;
      return { cooldown: cd, seconds: p.dodgeCooldown > 0 ? Math.ceil(p.dodgeCooldown / TICK_HZ) : 0 };
    }
    const slot = id === 'ability1' ? 0 : id === 'ability2' ? 1 : id === 'ability3' ? 2 : -1;
    if (slot >= 0) {
      const a = P.weapon.abilities[slot];
      if (!a) return { locked: true };
      const cd = p.cooldowns[slot] ?? 0;
      return { locked: a.locked, cooldown: a.cooldown > 0 ? cd / a.cooldown : 0, seconds: cd > 0 ? Math.ceil(cd / TICK_HZ) : 0 };
    }
    if (id === 'heavy') return { charge: p.action === 'charge' ? chargeStage(p.charge, P.weapon.heavy) : 0 };
    if (id === 'item1' || id === 'item2') {
      // The layer shows the slot's square only while the count is at least one (#604). The sim clears a used-up slot's
      // id (`useItem`, packages/sim/src/player.ts), so such a slot reads like one never filled: id '' and count 0.
      const item = p.items[id === 'item1' ? 0 : 1];
      return { item: item ? { id: item.id, count: item.count } : null };
    }
    return {};
  }

  /** A tap on the world (UI px) in a run: Interact when it lands on the prompted thing (Calm); the ground does nothing. */
  private tapAt(x: number, y: number): void {
    const s = this.session.state;
    if (s.context !== 'calm' || !this.prompt.container.visible) return;
    const target = this.promptNow();
    if (!target) return;
    const at = this.toUi(target.x / SUB, target.y / SUB);
    const reach = this.touch.layout.tapMove + 16;
    if (Math.hypot(at.x - x, at.y - y) <= reach) this.touch.input.pressInteract();
  }

  /** The interactables placed in the room being played (interactables.json, by the room template's name). */
  private roomThings(): readonly Interactable[] {
    const template = this.session.run.templates[this.session.state.room.template];
    return template ? interactables(template.name) : [];
  }

  /**
   * The thing the prompt is for right now, or null: the nearest interactable placed in the room being played within
   * the prompt's range, in Calm only. A thing counts only when its type's press does something (`presses`); a pickup
   * only while it stands in this Kindled's world (not gone, and the server has said so) and the server's run is
   * still open (a Take needs one). The range is a sim distance (sim units); only the drawing is in world and UI px.
   */
  private promptNow(): Interactable | null {
    if (this.settled) return null;
    const things = promptable(this.roomThings(), this.pickupWorld, (type) => this.presses[type] !== undefined);
    return promptTarget(this.session.state, tuningStore.get().juice.promptRangePx * SUB, things);
  }

  /** An interact press the sim accepted: what the prompted thing's type does with it (`presses`). */
  private interact(): void {
    const target = this.promptNow();
    if (target) this.presses[target.type]?.(target);
  }

  /**
   * The Take of the prompted pickup (docs/design/inventory.md "Pickups"). The
   * client sends only the definition's id; the server decides. On its answer: granted, the thing leaves in that frame
   * (its bare cell shows) under the float `+1 <ITEM NAME>` (readability.md §2f point 7: dark ink like every word
   * over the world, no colour and no shadow, 900 ms, leaving by blinkOut; `TAKE_FLOAT_DRAW`); a full pack, LORE's line over the thing, on every refused press, no float
   * and no flash; a spent claim or a thing that is not here, out quietly.
   */
  private take(target: Interactable): void {
    const world = this.pickupWorld;
    if (!world.begin(target.id)) return;
    void api.pickupTake({ pickupId: target.id }).then((res) => {
      const outcome = world.answer(target.id, res);
      // The scene moved on to another run (or stopped) before the answer: the next run reads `gone` afresh. Paused
      // (the portrait line) the drop is right and loses only the float or the full-pack line: `answer` above has
      // already recorded the Take, and the effects' clock stands still under the pause (#618).
      if (world !== this.pickupWorld || !this.scene.isActive()) return;
      if (outcome.kind === 'taken') {
        this.answerLine.clear();
        const draw = TAKE_FLOAT_DRAW;
        this.fx.float(target.x / SUB, target.y / SUB - draw.rise, outcome.float, draw.ms, draw.color);
      } else if (outcome.kind === 'full') this.answerLine.show(outcome.line, target.x, target.y);
    });
  }

  /**
   * The interact prompt: the interact glyph and the target's word over the
   * nearest interactable within reach, in Calm only (docs/design/controls.md).
   * Chests, loot and traces open on contact and never prompt. The word is the
   * verb of the target's type (TAKE for a Pickup). Over the prompt, the tip:
   * the thing's tooltip (LORE's line), or the answer to a refused Take in its
   * place while that holds.
   */
  private updatePrompt(delta: number): void {
    const target = this.promptNow();
    let top: number | null = null;
    if (!target) this.prompt.setVisible(false);
    else {
      const at = this.toUi(target.x / SUB, target.y / SUB - PROMPT_RISE);
      this.prompt
        .setItems([...(this.controls.touchMode ? [] : hintItems(this.controls.hint('interact'))), { text: target.label }])
        .place(at.x, at.y, 0.5, 1)
        .setVisible(true);
      top = Math.round(at.y) - this.prompt.height;
    }
    this.answerLine.update(delta);
    const tip = tipNow(target, this.answerLine);
    this.tipG.setVisible(tip !== null);
    this.tip.setVisible(tip !== null);
    if (!tip) return;
    if (this.tip.text !== tip.text) this.tip.setText(tip.text);
    this.tip.setTint(tip.kind === 'answer' ? Palette.talkHint : Palette.uiInk);
    // A plain panel over the prompt (or where the prompt would be), centred on the thing, kept inside the view.
    const at = this.toUi(tip.x / SUB, tip.y / SUB - PROMPT_RISE);
    const w = Math.round(this.tip.width) + 2 * TIP_PAD;
    const h = Math.round(this.tip.height) + 2 * TIP_PAD;
    const bottom = (target && top !== null && target.x === tip.x && target.y === tip.y ? top : Math.round(at.y)) - TIP_GAP;
    const x = Math.round(Math.max(this.frame.x + 2, Math.min(this.frame.x + this.frame.w - w - 2, at.x - w / 2)));
    const y = Math.max(this.frame.y + 2, bottom - h);
    this.tipG.clear();
    panel(this.tipG, x, y, w, h, { plain: true });
    place(this.tip, x + TIP_PAD, y + TIP_PAD);
  }

  /** What the tip over a thing shows now (playtests): the tooltip or the answer line, null when none. */
  tipShown(): { text: string; visible: boolean } | null {
    return this.tip.visible ? { text: this.tip.text, visible: this.tipG.visible } : null;
  }

  /** Whether the interact prompt shows, and its word (playtests). */
  promptShown(): string | null {
    return this.prompt.container.visible ? (this.promptNow()?.label ?? null) : null;
  }

  /**
   * The camera follows the player (led toward the aim) and may scroll past
   * the room's edges by the HUD's safe margins (the corner panels' extents),
   * so a player standing in a room corner is always in the clear area. A
   * room that fits the area the HUD leaves free is centered in it. All in
   * world px, over the current view (sim px and `aimLeadPx` ×2; the margins
   * from UI px through the two zooms).
   */
  private followCamera(snap: boolean): void {
    const { x: cx, y: cy } = this.cameraTarget();
    const k = snap ? 1 : tuningStore.get().juice.cameraLerp;
    this.camX += (cx - this.camX) * k;
    this.camY += (cy - this.camY) * k;
    this.scroll = {
      x: Math.round(this.camX) + this.fx.shakeOffset.x,
      y: Math.round(this.camY) + this.fx.shakeOffset.y,
    };
    this.cameras.main.setScroll(this.scroll.x, this.scroll.y);
  }

  /** Where the camera is going (its scroll, world px, unrounded): what `followCamera` eases to, with the HUD's margins as they are now. */
  private cameraTarget(): { x: number; y: number } {
    const s = this.session.state;
    const j = tuningStore.get().juice;
    const view = this.worldFit;
    const p = this.session.lerp('p', s.player.x, s.player.y);
    const aim = rad(s.player.aim);
    const tx = worldPx(p.x + Math.cos(aim) * j.aimLeadPx) - view.w / 2;
    const ty = worldPx(p.y + Math.sin(aim) * j.aimLeadPx) - view.h / 2;
    const roomW = worldPx(s.room.cols * TILE_PX);
    const roomH = worldPx(s.room.rows * TILE_PX);
    const m = this.marginsInWorld();
    return { x: clampScroll(tx, roomW, view.w, m.left, m.right), y: clampScroll(ty, roomH, view.h, m.top, m.bottom) };
  }

  /** The HUD's safe margins (UI px from the edges of the view's UI rectangle) as world px from the view's edges, rounded up. */
  private marginsInWorld(): { left: number; right: number; top: number; bottom: number } {
    const m = this.hud.safeMargins();
    const w = this.worldFit;
    const z = this.uiFit.zU;
    const f = this.frame;
    const right = w.x + w.w * w.zW;
    const bottom = w.y + w.h * w.zW;
    // Device px from the view's own edge to the panel's inner edge, then world px.
    const toWorld = (device: number): number => Math.max(0, Math.ceil(device / w.zW));
    return {
      left: toWorld((f.x + m.left) * z - w.x),
      right: toWorld(right - (f.x + f.w - m.right) * z),
      top: toWorld((f.y + m.top) * z - w.y),
      bottom: toWorld(bottom - (f.y + f.h - m.bottom) * z),
    };
  }

  /** The HUD's panel rectangles (playtests check what the camera keeps clear). */
  hudRects(): Readonly<Record<Corner, Rect>> {
    return this.hud.panelRects();
  }

  /** The mouse reticle where the pointer is (UI px: canvas px over zU); the pad's is drawn in the world. */
  private drawCursor(): void {
    this.cursor.clear();
    const reticle = this.controls.reticle();
    if (reticle?.kind !== 'mouse') return;
    const p = this.input.activePointer;
    drawReticle(this.cursor, p.x / this.uiFit.zU, p.y / this.uiFit.zU);
  }

  /** A box of the world (sim px) on the UI grid, its corners projected and rounded outwards. */
  private boxToUi(x: number, y: number, w: number, h: number): BodyRect {
    const a = this.toUi(x, y);
    const b = this.toUi(x + w, y + h);
    const x0 = Math.floor(a.x);
    const y0 = Math.floor(a.y);
    return { x: x0, y: y0, w: Math.ceil(b.x) - x0, h: Math.ceil(b.y) - y0 };
  }

  /** UI rectangles of the player and every enemy that has spawned and still has core, hostile or not (a HUD panel one is behind is dithered), through the projection. */
  private bodyRects(): BodyRect[] {
    const s = this.session.state;
    const rects: BodyRect[] = [];
    const p = this.session.lerp('p', s.player.x, s.player.y);
    rects.push(this.boxToUi(Math.round(p.x) - 8, Math.round(p.y) - 14, 16, 24));
    for (const h of s.enemies) {
      if (h.action === 'spawn' || h.core <= 0) continue;
      const r = enemyParams(this.session.run.params, h.kind).radius / SUB;
      const pos = this.session.lerp(`h${h.id}`, h.x, h.y);
      rects.push(this.boxToUi(Math.round(pos.x) - r - 2, Math.round(pos.y) - r - 4, 2 * r + 4, 2 * r + 6));
    }
    return rects;
  }

  /** Send the run's input log to the server once; it replays it and settles the consumables (docs/design/inventory.md "Runs"). */
  private settle(): void {
    if (this.settled || !this.serverRun) return;
    this.settled = true;
    void serverRuns.end(this.serverRun.runId, this.session.run.record.inputs);
  }

  override update(_time: number, delta: number): void {
    this.fps = this.game.loop.actualFps;
    // The pad's Options feeds the leave rule like Esc (#284); no preset binds it, so it never reaches the sim.
    if (padEdges(this.pad).includes(MENU_BUTTONS.options)) this.pressLeave('press');
    const events = this.session.update(delta);
    this.onEvents(events);
    if (this.session.isEnded()) this.settle();
    else if (this.serverRun && !this.settled && this.session.state.tick >= RUN_MAX_TICKS) {
      // 20 minutes: the server takes no longer log. It gets the run up to here, settled as left; the rest counts for nothing.
      this.settle();
      this.showBanner('TIME', 'ONLY THE FIRST 20 MINUTES COUNT', 4000);
    }
    const s = this.session.state;
    const refit = this.fitCameras();
    this.followCamera(refit || this.lastRoom !== s.roomIndex);
    this.lastRoom = s.roomIndex;
    const scale = this.session.timeScale();
    // eslint-disable-next-line no-restricted-syntax -- "No fill alpha: setFillStyle(color, 1)": the slow-mo dim, one of the client's two stated alphas (SLOWMO_DIM_ALPHA)
    this.tint.setFillStyle(Palette.hollow, scale < 1 ? SLOWMO_DIM_ALPHA : 0);
    // World time slows with the perfect-dodge slow-mo and with the playtest pacing (`setSpeed`), so the
    // effects, corpses and trail keep step with the sim when a screenshot slows or freezes it.
    const dtWorld = delta * scale * this.session.speed;
    this.world.placedThings = placedPickups(this.roomThings(), this.pickupWorld);
    this.world.draw(this.session, this.fx, this.time.now, dtWorld, delta, this.controls.reticle());
    this.fx.update(dtWorld, delta);
    this.updatePrompt(delta);
    this.drawCursor();
    // The gear's tap-again line, on every device; on touch it covers the room counter's row, so the counter hides exactly while it shows
    // (ART on #136). `touch.update` below reads the same device this frame, so the two never disagree.
    const leaving = leaveRunView(this.leaveRun, this.time.now, deviceStore.get() === 'touch');
    this.hud.roomHidden = leaving.roomHidden;
    this.hud.draw(this.session.run, delta, this.bodyRects());
    this.touch.setNote('gear', leaving.note);
    this.touch.update(delta);

    this.stepBanner(delta);
    if (this.endAt >= 0 && this.time.now >= this.endAt) {
      this.endAt = -1;
      const data: ResultsData = {
        seed: this.seed,
        weapon: this.weapon,
        results: this.session.results(),
        rooms: this.session.run.params.run.rooms.length,
        keptOnDeath: this.session.run.params.run.keptOnDeath,
        ...(this.serverRun ? { runId: this.serverRun.runId } : {}),
        ...(this.notCounted !== undefined ? { notCounted: this.notCounted } : {}),
      };
      this.scene.start('results', data);
    }
  }
}
