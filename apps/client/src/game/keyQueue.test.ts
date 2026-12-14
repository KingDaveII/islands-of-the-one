import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { handleKeyEventsOnce, keyQueueOf, type KeyQueue } from './keyQueue.js';

/**
 * #321: Kesh's talk menu moved more than one row per ArrowDown when the presses came back to back. These run
 * Phaser's own keyboard manager and scene plugin (loaded from its sources: they need no DOM) on a plain
 * EventTarget, with a listener that moves a five-row menu's focus the way the holding scene's does.
 */
const require = createRequire(import.meta.url);

interface Emitter {
  on(event: string, fn: (...args: unknown[]) => void): void;
  emit(event: string, ...args: unknown[]): void;
}
type EmitterClass = new () => Emitter;
type ManagerClass = new (inputManager: unknown) => KeyQueue;
type PluginClass = new (sceneInputPlugin: unknown) => Emitter;

// Untyped CommonJS modules of the phaser package (its types only describe the built bundle).
const EventEmitter = require('phaser/src/events/EventEmitter.js') as EmitterClass;
const KeyboardManager = require('phaser/src/input/keyboard/KeyboardManager.js') as ManagerClass;
const KeyboardPlugin = require('phaser/src/input/keyboard/KeyboardPlugin.js') as PluginClass;

const ARROW_DOWN = 40;
const ROWS = 5;

/** A key event as the browser sends it, as far as Phaser reads it. */
function keyEvent(type: 'keydown' | 'keyup', at: number): Event {
  const event = new Event(type);
  Object.defineProperty(event, 'keyCode', { value: ARROW_DOWN });
  Object.defineProperty(event, 'timeStamp', { value: at });
  return event;
}

/** Phaser's keyboard on `target`, one scene's plugin on it, and a menu whose focus ArrowDown moves. */
function rig(fixed: boolean): { target: EventTarget; step(): void; moves(): number; focus(): number } {
  const target = new EventTarget();
  const gameEvents = new EventEmitter();
  const inputEvents = new EventEmitter();
  const pluginEvents = new EventEmitter();
  const game = { events: gameEvents };
  const inputManager: { game: unknown; events: Emitter; config: unknown; keyboard?: KeyQueue } = {
    game,
    events: inputEvents,
    config: { inputKeyboard: true, inputKeyboardEventTarget: target, inputKeyboardCapture: [] },
  };
  const keyboard = new KeyboardManager(inputManager);
  inputManager.keyboard = keyboard;
  // As main.ts installs it: through the queue Phaser's manager really has. Here it is added before Phaser's own
  // listener (the `boot` below); main.ts adds it after and relies on the capture phase to run first all the same.
  // Node's EventTarget runs listeners in the order they were added, capture or not, so that order can't be proven
  // here: the smoke test's quick-press check proves it in Chrome, on the built client (`tools/e2e-smoke.mjs`, #346).
  const queue = keyQueueOf(keyboard);
  if (!queue) throw new Error("Phaser's keyboard manager has no queue");
  if (fixed) handleKeyEventsOnce(target, queue);
  inputEvents.emit('boot');
  const scene = { sys: { settings: { input: {} }, events: new EventEmitter(), canInput: () => true } };
  const plugin = new KeyboardPlugin({ scene, systems: { game }, manager: inputManager, pluginEvents });
  pluginEvents.emit('boot');
  pluginEvents.emit('start');
  let moves = 0;
  plugin.on('keydown-DOWN', () => {
    moves++;
  });
  return {
    target,
    // The end of a game step: Phaser empties the queue here.
    step: () => {
      gameEvents.emit('poststep');
    },
    moves: () => moves,
    focus: () => moves % ROWS,
  };
}

/** `count` presses of ArrowDown (down, then up), every event with its own time, with no game step between them. */
function pressQuickly(target: EventTarget, count: number): void {
  for (let i = 0; i < count; i++) {
    target.dispatchEvent(keyEvent('keydown', 10 * i + 1));
    target.dispatchEvent(keyEvent('keyup', 10 * i + 2));
  }
}

describe('handleKeyEventsOnce', () => {
  it('the cause: Phaser alone handles a key event again with each later one of the same frame', () => {
    const r = rig(false);
    pressQuickly(r.target, 3);
    // Six events (three downs, three ups): the down listener fires eleven times, not three.
    expect(r.moves()).toBe(11);
  });

  it('three ArrowDowns within one frame move the menu three rows', () => {
    const r = rig(true);
    pressQuickly(r.target, 3);
    expect(r.moves()).toBe(3);
    expect(r.focus()).toBe(3);
  });

  it('one row per press whatever the frames do between them', () => {
    const r = rig(true);
    pressQuickly(r.target, 2);
    r.step();
    r.target.dispatchEvent(keyEvent('keydown', 101));
    r.step();
    r.target.dispatchEvent(keyEvent('keyup', 102));
    pressQuickly(r.target, 4);
    r.step();
    expect(r.moves()).toBe(7);
  });

  it('a held key repeating still moves once per repeat', () => {
    const r = rig(true);
    for (let i = 0; i < 4; i++) r.target.dispatchEvent(keyEvent('keydown', 200 + i));
    expect(r.moves()).toBe(4);
  });

  it('reads a queue only where there is one', () => {
    expect(keyQueueOf(null)).toBeNull();
    expect(keyQueueOf({})).toBeNull();
    expect(keyQueueOf({ queue: 3 })).toBeNull();
    const keyboard = { queue: [] };
    expect(keyQueueOf(keyboard)).toBe(keyboard);
  });

  it('takes its listeners off again', () => {
    const target = new EventTarget();
    const keyboard = { queue: ['a', 'b'] };
    const off = handleKeyEventsOnce(target, keyboard);
    target.dispatchEvent(new Event('keyup'));
    expect(keyboard.queue).toEqual([]);
    off();
    keyboard.queue.push('c');
    target.dispatchEvent(new Event('keydown'));
    expect(keyboard.queue).toEqual(['c']);
  });
});
