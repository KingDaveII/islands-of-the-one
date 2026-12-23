import Phaser from 'phaser';
import type { ClayTone } from '@iot/shared';
import {
  replayRun,
  hashRunState,
  type AutopilotOptions,
  type Params,
  type RunRecord,
  type RunState,
} from '@iot/sim';
import { deviceStore, type Device } from './game/activeDevice.js';
import { connectedPad, padSnapshot } from './game/gamepad.js';
import { eventKeyFor, keyboardBinding } from './game/keyboard.js';
import { handleKeyEventsOnce, keyQueueOf } from './game/keyQueue.js';
import { Palette } from './palette.js';
import { deviceNow, fitCanvasToWindow } from './render/cameras.js';
import { GameScene, type GameData } from './scenes/GameScene.js';
import { AccountScene } from './scenes/AccountScene.js';
import { ControlsScene } from './scenes/ControlsScene.js';
import { CreationScene } from './scenes/CreationScene.js';
import { GateScene } from './scenes/GateScene.js';
import { HoldingScene } from './scenes/HoldingScene.js';
import { InventoryScene } from './scenes/InventoryScene.js';
import { ResultsScene } from './scenes/ResultsScene.js';
import { SleepScene } from './scenes/SleepScene.js';
import { StartScene } from './scenes/StartScene.js';
import { TestScene } from './scenes/TestScene.js';
import { ToastScene, toastStore } from './ui/toasts.js';
import { askFullScreenOnFirstTouch, PortraitScene } from './ui/portrait.js';
import { buildStore } from './game/build.js';
import { choose, encounterField, encounterPicker, startTuning } from './game/encounter.js';
import { afterStart, isRefusal, serverRuns } from './game/serverRun.js';
import { leaveForAccount, scenesUp, type SceneNow, type UpBounds } from './game/sessionEndScenes.js';
import { onSessionEnded } from './api.js';
import type { PlaytestStart } from './game/session.js';
import { tuningStore } from './game/tuningStore.js';
import { debugFlags } from './ui/debugFlags.js';
import { DebugOverlay } from './ui/debugOverlay.js';
import { TuningPanel } from './ui/tuningPanel.js';

const params = new URLSearchParams(window.location.search);

if (params.has('net')) {
  // M0 network smoke test (connects to the game server).
  new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    backgroundColor: Palette.hollow,
    scale: { mode: Phaser.Scale.RESIZE, width: window.innerWidth, height: window.innerHeight },
    scene: [TestScene],
  });
} else {
  startGame();
}

function startGame(): void {
  // The canvas is the window: backing store in device px, CSS size the window (render/cameras.ts).
  // Each scene puts its cameras on whole device pixels per world or UI pixel (game/view.ts).
  const device = deviceNow();
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    backgroundColor: Palette.hollow,
    pixelArt: true,
    roundPixels: true,
    // Three touch pointers: two thumbs and one more (M2 Task 10, controls.md §6).
    input: { gamepad: false, activePointers: 3 },
    scale: { mode: Phaser.Scale.NONE, width: device.w, height: device.h, zoom: 1 / device.dpr },
    // The gate asks the server who is signed in (GET /api/me) and opens the
    // account, creation or start screen.
    scene: [
      GateScene,
      AccountScene,
      CreationScene,
      StartScene,
      HoldingScene,
      GameScene,
      ResultsScene,
      ControlsScene,
      InventoryScene,
      SleepScene,
      // Last, so the toast strip draws above everything, the inventory included (M2 Task 7).
      ToastScene,
      // Over all of them: the portrait line on a phone held upright (M2 Task 10).
      PortraitScene,
    ],
  });
  game.scene.start('portrait');
  // Each key event reaches the scenes once, however many arrive within a frame (#321, game/keyQueue.ts).
  const keyQueue = keyQueueOf(game.input.keyboard);
  if (keyQueue) handleKeyEventsOnce(window, keyQueue);
  // Also fires when the browser zoom (and so the device pixel ratio) changes.
  window.addEventListener('resize', () => {
    fitCanvasToWindow(game);
  });
  // A phone turned sideways can fire its resize (or orientationchange) while the window still reports the old,
  // upright size (iOS Safari), which left the canvas taller than the screen and the game pushed down (David's
  // playtest, 2026-10-21). The window's size is checked again every frame; the fit only acts on a change.
  game.events.on(Phaser.Core.Events.PRE_STEP, () => {
    fitCanvasToWindow(game);
  });
  // Moving the window to a display with another pixel ratio may not resize it: watch the ratio too.
  const watchRatio = (): void => {
    window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener(
      'change',
      () => {
        fitCanvasToWindow(game);
        watchRatio();
      },
      { once: true },
    );
  };
  watchRatio();

  // The active device (keyboard+mouse, gamepad or touch): any key or mouse button, mouse motion past a
  // few px, any pad button or stick, a finger on the screen. Everything that shows bindings follows it live.
  // Pointer events, so the mouse events a browser makes up after a tap never count as the mouse.
  // A key typed into a form input is the phone's own keyboard as often as a real one: it never changes the device.
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    deviceStore.key();
  });
  window.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType === 'touch') deviceStore.touch();
      else if (e.pointerType === 'mouse') deviceStore.key();
    },
    true,
  );
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') deviceStore.mouseMove(e.movementX, e.movementY);
  });
  const parent = document.getElementById('game');
  if (parent) askFullScreenOnFirstTouch(parent);
  game.events.on(Phaser.Core.Events.PRE_STEP, () => {
    deviceStore.pad(padSnapshot(connectedPad()));
  });

  const panel = new TuningPanel();
  const debug = new DebugOverlay();
  const tuningKey = eventKeyFor(keyboardBinding('tuning'));
  const debugKey = eventKeyFor(keyboardBinding('debug'));
  window.addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() === tuningKey.toLowerCase()) {
      e.preventDefault();
      panel.toggle();
    } else if (e.key.toLowerCase() === debugKey.toLowerCase()) {
      // F3: the stats overlay, and the old hitbox shapes drawn over the sprites.
      e.preventDefault();
      debug.toggle();
      debugFlags.shapes = !debugFlags.shapes;
    }
  });

  const activeGame = (): GameScene | null => {
    const scene = game.scene.getScene('game') as GameScene | null;
    return scene && game.scene.isActive('game') ? scene : null;
  };
  const activeHolding = (): HoldingScene | null => {
    const scene = game.scene.getScene('holding') as HoldingScene | null;
    return scene && (game.scene.isActive('holding') || game.scene.isPaused('holding')) ? scene : null;
  };
  game.events.on(Phaser.Core.Events.POST_RENDER, () => {
    debug.update(activeGame(), game.loop.actualFps);
  });

  // A session that ended under the open page (api.ts `watched`; #488, #506): whatever screen asked, every scene
  // that is up is stopped (game/sessionEndScenes.ts: running, paused under another as the holding under its
  // inventory, asleep, and one still loading or creating, which would otherwise finish and run beside the form), and
  // with it its timers, its polls and the text typed into it and not sent; then the sign-in form, which shows the
  // server's line. A run in play is no exception. The portrait notice stays: it is over every screen.
  const upBounds: UpBounds = { START: Phaser.Scenes.START, SLEEPING: Phaser.Scenes.SLEEPING };
  const scenesNow = (): SceneNow[] => game.scene.getScenes(false).map((s) => ({ key: s.scene.key, status: s.sys.getStatus() }));
  onSessionEnded(() => {
    leaveForAccount(
      {
        scenes: scenesNow,
        // Phaser's stop takes a loading scene's "load complete" listener off before shutting it down.
        stop: (key) => game.scene.stop(key),
        start: (key) => game.scene.start(key),
        // A start a scene had queued for the next frame is played in that frame's step: looked at right after it.
        afterStep: (fn) => game.events.once(Phaser.Core.Events.POST_STEP, fn),
      },
      upBounds,
    );
  });

  /** Hooks for headless playtests and debugging from the console. */
  const hooks = {
    game,
    scene: activeGame,
    /** Every scene that is up, by key: starting, loading, creating, running, paused or asleep (the portrait notice too). */
    scenesUp(): string[] {
      return scenesUp(scenesNow(), upBounds);
    },
    /**
     * Start a run; `rooms` keeps it to those templates of rooms.json, by name (screenshots of one room), and
     * `encounter` picks one of tuning.json's `run.encounters` (EF-6; it stays the picker's choice, as on the start
     * screen), and is refused while the server's encounter picker is off (#330). Signed in, the server starts it first
     * (the slots filled from the pack); resolves once the run's scene is started. `playtest` sets the autopilot, the speed
     * and the hold on the run's session as it is made, so they are in place before its first step whatever frame
     * the scene starts on (#346): `setAutopilot` and `setHold` after this resolves may come a few ticks in.
     */
    async startRun(seed: number, weapon = 'hookblade', rooms?: string[], encounter?: string, playtest?: PlaytestStart): Promise<void> {
      // Stopping a run's scene sends its log to the server; the start below waits its turn behind it.
      game.scene.getScenes(true).forEach((s) => game.scene.stop(s.scene.key));
      // The picker is the server's to turn on (#330): off, no encounter is picked here either, and the run plays the default.
      await encounterPicker.ask();
      const picker = encounterPicker.on();
      if (encounter !== undefined && !picker) throw new Error('run start refused: the encounter picker is off on this server');
      if (encounter !== undefined) tuningStore.set(choose(tuningStore.get(), encounter));
      const tuning = startTuning(tuningStore.get(), picker);
      if (tuning !== tuningStore.get()) tuningStore.set(tuning);
      // The default encounter is not sent (the server plays it for an absent one, and an older server's guard takes that).
      const begun = await serverRuns.begin({ seed, weapon, ...encounterField(tuning, picker), ...(rooms ? { rooms } : {}) });
      // The server refused the start (#272, #351): no run plays, and the playtest fails loudly.
      if (isRefusal(begun)) throw new Error(`run start refused: ${begun.refused}`);
      const next = afterStart(begun);
      if (next.to !== 'game') throw new Error('run start refused');
      // The server did not answer: the run plays on its own and its results screen says why (#333).
      const data: GameData = {
        seed,
        weapon,
        ...(rooms ? { rooms } : {}),
        ...(playtest ? { playtest } : {}),
        ...next.run,
      };
      game.scene.start('game', data);
    },
    /** Whether the server's encounter picker is on (#330; false until its /health has answered). */
    encounterPicker(): boolean {
      return encounterPicker.on();
    },
    /** The latest run the server settled: its replay's status, ticks and hash, and what it settled (null before one). */
    runSettle() {
      return serverRuns.last();
    },
    /** The tile room at 1× (its pieces and doors as drawn now) as a PNG data URL, or null outside a run. */
    roomImage(): Promise<string | null> {
      return activeGame()?.world.tiles.snapshot() ?? Promise.resolve(null);
    },
    /** The tile room texture's size and its GPU target's, or null outside a run (playtests: --room-changes). */
    roomTextureSize() {
      return activeGame()?.world.tiles.textureSize() ?? null;
    },
    /** The tile room's door frames this render frame (empty outside a run). */
    doorFrames(): string[] {
      return activeGame()?.world.tiles.doorFrames() ?? [];
    },
    /** The chests' frames this render frame, in sim order (empty outside a run). */
    chestFrames(): string[] {
      return activeGame()?.world.chests.frames() ?? [];
    },
    /** What draws the Sparkglass pickups (`sheet` once prop-sparkglass is on disk, else `fallback`), and their frames this render frame. */
    pickups(): { renderer: 'sheet' | 'fallback'; frames: string[] } | null {
      const w = activeGame()?.world;
      return w ? { renderer: w.pickups.renderer, frames: w.pickups.frames() } : null;
    },
    /** The placed Pickups as drawn this frame (the Shell or its bare cell, the shadow), the prompt's word and the tip over the thing (#377); null outside a run. */
    placed() {
      const g = activeGame();
      return g ? { things: g.world.placed.frames(), prompt: g.promptShown(), tip: g.tipShown() } : null;
    },
    setAutopilot(opts: AutopilotOptions | null): void {
      const s = activeGame();
      if (s) s.session.autopilot = opts;
    },
    /** Scripted input for playtests: a packed input per tick from the state (null restores the controls). */
    setInputSource(fn: ((state: RunState, params: Params) => number) | null): void {
      const s = activeGame();
      if (s) s.session.inputSource = fn;
    },
    /** Real-time pacing (1 = normal; 0.25 plays at quarter speed for screenshots). */
    setSpeed(speed: number): void {
      const s = activeGame();
      if (s) s.session.speed = Math.max(0, speed);
    },
    /**
     * Hold the run while `fn` says so of the state (asked before every step; null lets it go): a playtest stops it on
     * an exact tick, whatever the frame rate. Pacing only, never part of the record.
     */
    setHold(fn: ((state: RunState) => boolean) | null): void {
      const s = activeGame();
      if (s) s.session.holdWhen = fn;
    },
    record(): RunRecord | null {
      return activeGame()?.session.run.record ?? null;
    },
    hash(): number | null {
      const s = activeGame();
      return s ? hashRunState(s.session.state) : null;
    },
    replayHash(record: RunRecord): number {
      return hashRunState(replayRun(record).state);
    },
    /** The Kindled's animation this frame (name, facing, frame), for playtests. */
    pose() {
      return activeGame()?.world.characters.pose ?? null;
    },
    /** The Husks' animations this frame, in sim order, for playtests. */
    huskPoses() {
      return activeGame()?.world.characters.huskPoses ?? [];
    },
    /** Swap the Kindled to another clay tone (a palette swap built at load). */
    setClayTone(tone: ClayTone): void {
      activeGame()?.world.characters.setTone(tone);
    },
    /** Draw the old hitbox shapes over the sprites (also toggled by F3 with the overlay). */
    setDebugShapes(on: boolean): void {
      debugFlags.shapes = on;
    },
    /** The holding scene (M2 Task 3b) as the playtests read it: the roam state, the pose, the server's answers, the panel; null outside it. */
    holding() {
      return activeHolding()?.snapshot() ?? null;
    },
    /** The holding scene itself (playtests: scripted roam input, the view frame). */
    holdingScene: activeHolding,
    /** The roam state's hash on the holding (the same inputs give the same hash). */
    roamHash(): number | null {
      return activeHolding()?.session.hash() ?? null;
    },
    /** The toasts showing (M2 Task 7), oldest first: the newest is the bottom line. */
    toasts() {
      return toastStore.snapshot();
    },
    /** The sleep screen while it shows (M2 Task 7): its line; null otherwise. */
    sleeping(): { line: string } | null {
      const scene = game.scene.getScene('sleep') as SleepScene | null;
      return scene && game.scene.isActive('sleep') ? { line: scene.line } : null;
    },
    /** The active device the hints and the reticle follow. */
    device(): Device {
      return deviceStore.get();
    },
    /** The client's build, the server's once /health answered, and the label the menus show (game/build.ts). */
    get build() {
      return buildStore.snapshot();
    },
    panel,
    debug,
    /** The live tuning (playtests set a value, say a slower toss for a screenshot, as the F2 panel would). */
    tuning: tuningStore,
  };
  (window as unknown as { __iot: typeof hooks }).__iot = hooks;
}
