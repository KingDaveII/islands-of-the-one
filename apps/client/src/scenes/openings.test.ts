import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { accountStore, api, type ApiResult } from '../api.js';
import { encounterPicker } from '../game/encounter.js';
import { controlsStore } from '../game/controlsStore.js';
import { buttonsFor, MENU_BUTTONS } from '../game/gamepad.js';
import { eventKeyFor, keyboardBinding } from '../game/keyboard.js';
import { API_WAITING_LINE_MS } from '@iot/shared';
import type * as ButtonModule from '../render/button.js';
import { anything, wire, type Wired } from '../testing/sceneParts.js';
import type { CreationScene } from './CreationScene.js';
import type { GateScene } from './GateScene.js';
import type { InventoryScene } from './InventoryScene.js';
import type { SleepScene } from './SleepScene.js';
import type { StartScene } from './StartScene.js';

/**
 * An answer lands only in the opening of the scene that asked (#620): the real scenes' own `create()` and their
 * request methods, Phaser stubbed (testing/phaserStub.ts) and the scene's parts handed in (testing/sceneParts.ts).
 * Each case sends a request, stops the scene as Phaser does (its `shutdown` event), opens it again (`create()`,
 * the same object: Phaser reuses it) and only then lets the old answer come. Before #620 the handlers asked only
 * "is the scene up?" (`answerLands`), which is true again by then.
 *
 * Also here, since they need the same stand-ins: an answer that comes while the scene is paused under the portrait
 * line and starts something timed is held for the scene's next `update` (`Landing`: the creation screen's closing
 * line, #618; the inventory's refusal, #620). The clock is the test's: it is moved on by the length of the pause
 * before the first `update`, which is what Phaser's does (`Clock.update` sets `now` to the game's time, and a
 * paused scene is not updated).
 */
vi.mock('phaser', async () => (await import('../testing/phaserStub.js')).phaserStub());
/** The creation screen's Name field is a DOM form: here an input that holds a Name and a form that does nothing. */
vi.mock('../ui/formFields.js', async (original) => {
  const input = { value: 'Iltani', focus: () => undefined, blur: () => undefined };
  return {
    ...(await original<object>()),
    createForm: () => ({ form: { style: {} }, input: () => input, layout: () => undefined, destroy: () => undefined, submit: () => undefined }),
  };
});

/** Every menu button a scene made, by its word: what a click or a tap on it calls (the real `button()` still draws it). */
const clicks = new Map<string, () => void>();
vi.mock('../render/button.js', async (original) => {
  const real = await original<typeof ButtonModule>();
  return {
    ...real,
    button: (...args: Parameters<typeof real.button>) => {
      const [, , , text, , onClick] = args;
      clicks.set(text, () => {
        onClick(anything() as never);
      });
      return real.button(...args);
    },
  };
});

/** A request held until the test answers it. */
function held<T>(): { asked: Promise<T>; answer(value: T): void } {
  let answer: (value: T) => void = () => undefined;
  const asked = new Promise<T>((resolve) => {
    answer = resolve;
  });
  return { asked, answer };
}

/** Let every settled promise's handlers run. */
async function settle(): Promise<void> {
  for (let i = 0; i < 20; i++) await Promise.resolve();
}

const UNREACHABLE = { ok: false, status: 0, error: 'unreachable', message: "Can't reach the server." } as const;
const ME = {
  account: { username: 'mira', createdAt: '2026-10-14T12:00:00.000Z' },
  kindled: { name: 'Iltani', remembrance: 'ash', clayTone: 'clay-grey-ochre' },
} as unknown as NonNullable<typeof accountStore.current>;

beforeEach(() => {
  // The scenes read DOM key events and the pad straight from the page.
  vi.stubGlobal('window', anything());
  vi.stubGlobal('document', anything());
  vi.stubGlobal('navigator', { getGamepads: () => [] });
  vi.spyOn(api, 'health').mockResolvedValue(UNREACHABLE);
  vi.spyOn(api, 'holding').mockResolvedValue(UNREACHABLE);
  encounterPicker.forget();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  accountStore.current = null;
  accountStore.notice = null;
});

/** The real scenes, by their own types: a private part is reached by name in brackets, so a rename fails the typecheck (sceneParts.ts). */
type Start = StartScene;

/** What the start screen reads straight from the page: the test presses keys and pad buttons through these. */
interface Page {
  /** A `keydown` on the window, as the scene's own listener gets it. */
  key(key: string, shiftKey?: boolean): void;
  /** The pad's buttons that are down (standard-mapping indices); read by the scene's next `update`. */
  pad(...down: number[]): void;
  /** `performance.now()`: the arrival guard's clock. */
  clock: number;
}

/** A window that keeps its `keydown` listeners, a pad whose buttons the test holds, and the guard's clock. */
function page(): Page {
  const listeners = new Map<string, ((e: unknown) => void)[]>();
  const any = anything() as object;
  const win = new Proxy(
    {
      addEventListener: (type: string, fn: (e: unknown) => void): void => {
        listeners.set(type, [...(listeners.get(type) ?? []), fn]);
      },
      removeEventListener: (type: string, fn: (e: unknown) => void): void => {
        listeners.set(type, (listeners.get(type) ?? []).filter((f) => f !== fn));
      },
    },
    { get: (target, key, receiver): unknown => (key in target ? Reflect.get(target, key, receiver) : Reflect.get(any, key)) },
  );
  vi.stubGlobal('window', win);
  let down: number[] = [];
  vi.stubGlobal('navigator', {
    getGamepads: () => [
      {
        connected: true,
        id: 'pad',
        mapping: 'standard',
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 18 }, (_, i) => ({ pressed: down.includes(i), value: down.includes(i) ? 1 : 0 })),
      },
    ],
  });
  const out: Page = {
    key: (key, shiftKey = false) => {
      for (const fn of listeners.get('keydown') ?? []) fn({ key, shiftKey, repeat: false, ctrlKey: false, metaKey: false, altKey: false });
    },
    pad: (...buttons) => {
      down = buttons;
    },
    clock: 0,
  };
  vi.spyOn(performance, 'now').mockImplementation(() => out.clock);
  return out;
}

async function startScene(): Promise<{ s: Start; w: Wired }> {
  const { StartScene } = await import('./StartScene.js');
  const s = new StartScene();
  const w = wire(s);
  return { s, w };
}

describe('the start screen: START RUN is answered into the opening that pressed it (#620)', () => {
  it('a START RUN answered while the screen is still up starts the run (the test reaches the answer)', async () => {
    accountStore.current = ME;
    const start = held<ApiResult<never>>();
    const runStart = vi.spyOn(api, 'runStart').mockReturnValue(start.asked);
    const { s, w } = await startScene();
    s.create();
    s.seedText = '111';
    s.startRun();
    await settle();
    expect(runStart).toHaveBeenCalledTimes(1);
    start.answer(UNREACHABLE);
    await settle();
    expect(w.started.map((x) => x.key)).toEqual(['game']);
    expect(w.started[0]?.data).toMatchObject({ seed: 111 });
  });

  it('the screen left and reopened while START RUN waits: the late answer starts no run', async () => {
    accountStore.current = ME;
    const start = held<ApiResult<never>>();
    const runStart = vi.spyOn(api, 'runStart').mockReturnValue(start.asked);
    const { s, w } = await startScene();
    s.create();
    s.seedText = '111';
    s.startRun();
    await settle();
    expect(runStart).toHaveBeenCalledTimes(1);
    // The inventory is opened (the INVENTORY button is not held back by a start that waits), then closed again.
    w.shutdown();
    w.status = 'running';
    s.create();
    s.seedText = '222';
    start.answer(UNREACHABLE);
    await settle();
    expect(w.started).toEqual([]);
    // The new opening's own START RUN is taken, and its answer starts its run.
    const again = held<ApiResult<never>>();
    runStart.mockReturnValue(again.asked);
    s.startRun();
    await settle();
    expect(runStart).toHaveBeenCalledTimes(2);
    again.answer(UNREACHABLE);
    await settle();
    expect(w.started.map((x) => x.key)).toEqual(['game']);
    expect(w.started[0]?.data).toMatchObject({ seed: 222 });
  });
});

describe('the start screen: LOG OUT (#620)', () => {
  it('answered into the screen opened again, with nobody signed in since: the session is over, the form opens', async () => {
    accountStore.current = ME;
    const out = held<ApiResult<undefined>>();
    vi.spyOn(api, 'logout').mockImplementation(() => {
      accountStore.current = null;
      return out.asked;
    });
    const { s, w } = await startScene();
    s.create();
    s.logOut();
    w.shutdown();
    w.status = 'running';
    s.create();
    out.answer({ ok: true, value: undefined });
    await settle();
    expect(w.started.map((x) => x.key)).toEqual(['account']);
  });

  it('answered after the player signed in again: an old sign-in\'s answer moves nobody', async () => {
    accountStore.current = ME;
    const out = held<ApiResult<undefined>>();
    vi.spyOn(api, 'logout').mockImplementation(() => {
      accountStore.current = null;
      return out.asked;
    });
    const { s, w } = await startScene();
    s.create();
    s.logOut();
    w.shutdown();
    accountStore.current = ME;
    w.status = 'running';
    s.create();
    out.answer({ ok: true, value: undefined });
    await settle();
    expect(w.started).toEqual([]);
  });
});

describe('the sleep screen: its log-out is answered into the opening that lay down (#620)', () => {
  type Sleep = SleepScene;
  async function sleepScene(): Promise<{ s: Sleep; w: Wired }> {
    const { SleepScene } = await import('./SleepScene.js');
    const s = new SleepScene();
    return { s, w: wire(s) };
  }

  it('answered while the screen is up: the form opens', async () => {
    const out = held<ApiResult<undefined>>();
    vi.spyOn(api, 'logout').mockReturnValue(out.asked);
    const { s, w } = await sleepScene();
    s.create();
    expect(w.delayed).toHaveLength(1);
    w.delayed[0]?.fn();
    out.answer({ ok: true, value: undefined });
    await settle();
    expect(w.started.map((x) => x.key)).toEqual(['account']);
  });

  it('the screen stopped and opened again (a new sign-in lay down): the old answer does not put that player on the form', async () => {
    const out = held<ApiResult<undefined>>();
    vi.spyOn(api, 'logout').mockReturnValue(out.asked);
    const { s, w } = await sleepScene();
    s.create();
    w.delayed[0]?.fn();
    w.shutdown();
    accountStore.current = ME;
    w.status = 'running';
    s.create();
    out.answer({ ok: true, value: undefined });
    await settle();
    expect(w.started).toEqual([]);
    expect(accountStore.current).toBe(ME);
  });
});

describe('the gate: who is signed in is answered into the opening that asked (#620)', () => {
  it('an earlier opening\'s answer neither names the account nor sends this opening on; its own answer does', async () => {
    const first = held<ApiResult<typeof ME>>();
    const second = held<ApiResult<typeof ME>>();
    const me = vi.spyOn(api, 'me').mockReturnValueOnce(first.asked).mockReturnValueOnce(second.asked);
    const { GateScene } = await import('./GateScene.js');
    const s: GateScene = new GateScene();
    const w = wire(s);
    s.create();
    w.shutdown();
    w.status = 'running';
    s.create();
    expect(me).toHaveBeenCalledTimes(2);
    // The first opening's answer: an account with no Kindled yet (it would send the gate to creation).
    first.answer({ ok: true, value: { ...ME, kindled: null } });
    await settle();
    expect(w.started).toEqual([]);
    expect(accountStore.current).toBeNull();
    second.answer({ ok: true, value: ME });
    await settle();
    expect(w.started.map((x) => x.key)).toEqual(['start']);
    expect(accountStore.current).toBe(ME);
  });
});

describe("the creation screen: CONFIRM's answer (#618, #620)", () => {
  type Creation = CreationScene;
  const KINDLED = { name: 'Iltani', remembrance: 'ash', clayTone: 'clay-grey-ochre' } as unknown as NonNullable<NonNullable<typeof accountStore.current>['kindled']>;

  /** The screen on its Name step with CONFIRM pressed and its answer held. */
  async function confirming(): Promise<{ s: Creation; w: Wired; made: ReturnType<typeof held<ApiResult<typeof KINDLED>>> }> {
    accountStore.current = { ...ME, kindled: null };
    const made = held<ApiResult<typeof KINDLED>>();
    const create = vi.spyOn(api, 'createKindled').mockReturnValue(made.asked);
    const { CreationScene } = await import('./CreationScene.js');
    const s = new CreationScene();
    const w = wire(s);
    w.time.now = 1000;
    s.create();
    s['s'] = { ...s['s'], phase: 'name' };
    s['confirm']();
    expect(create).toHaveBeenCalledTimes(1);
    expect(s['busy']).toBe(true);
    return { s, w, made };
  }

  it('answered while the screen runs: the closing line begins at once', async () => {
    const { s, made } = await confirming();
    made.answer({ ok: true, value: KINDLED });
    await settle();
    expect(s['s'].phase).toBe('closing');
    expect(s['s'].since).toBe(1000);
    expect(accountStore.current?.kindled).toBe(KINDLED);
  });

  it('answered while paused under the portrait line: held, and the closing line begins on the first frame back, timed from it', async () => {
    const { s, w, made } = await confirming();
    w.status = 'paused';
    made.answer({ ok: true, value: KINDLED });
    await settle();
    // Under the line nothing has begun: the step stands, the answer waits.
    expect(s['s'].phase).toBe('name');
    expect(s['landing'].waiting).toBe(1);
    // A minute upright, then the turn back: the scene's clock jumps over the pause on its first frame.
    w.status = 'running';
    w.time.now = 61_000;
    s.update();
    expect(s['s'].phase).toBe('closing');
    expect(s['s'].since).toBe(61_000);
    expect(s['landing'].waiting).toBe(0);
    expect(w.started).toEqual([]);
  });

  it('the screen stopped and opened again: the earlier CONFIRM closes nothing in this opening and names no Kindled', async () => {
    const { s, w, made } = await confirming();
    w.shutdown();
    accountStore.current = { ...ME, kindled: null };
    w.status = 'running';
    s.create();
    made.answer({ ok: true, value: KINDLED });
    await settle();
    s.update();
    expect(s['s'].phase).toBe('opening');
    expect(s['busy']).toBe(false);
    expect(accountStore.current.kindled).toBeNull();
  });

  it('answered under the portrait line, then the screen stopped and opened again before a frame: the held answer is dropped with its opening (#625)', async () => {
    const { s, w, made } = await confirming();
    w.status = 'paused';
    made.answer({ ok: true, value: KINDLED });
    await settle();
    expect(s['landing'].waiting).toBe(1);
    // The screen is stopped while still upright (the session ended: the form opened), then opened again by a new
    // sign-in with no Kindled yet. Its first frame must not name the earlier CONFIRM's Kindled or close this opening.
    w.shutdown();
    accountStore.current = { ...ME, kindled: null };
    w.status = 'running';
    s.create();
    expect(s['landing'].waiting).toBe(0);
    s.update();
    expect(s['s'].phase).toBe('opening');
    expect(accountStore.current.kindled).toBeNull();
  });
});

describe("the inventory: a refusal answered under the portrait line (#620)", () => {
  type Inventory = InventoryScene;
  const REFUSED = { ok: false, status: 409, error: 'bad-request', message: 'Not a consumable.' } as const;

  async function assigning(): Promise<{ s: Inventory; w: Wired; slot: ReturnType<typeof held<ApiResult<never>>> }> {
    vi.spyOn(api, 'inventory').mockResolvedValue(UNREACHABLE);
    const slot = held<ApiResult<never>>();
    const asked = vi.spyOn(api, 'inventorySlot').mockReturnValue(slot.asked);
    const { InventoryScene } = await import('./InventoryScene.js');
    const s = new InventoryScene();
    const w = wire(s);
    w.time.now = 1000;
    s.create();
    await settle();
    s['assign'](0, 'ration');
    expect(asked).toHaveBeenCalledTimes(1);
    return { s, w, slot };
  }

  it('answered while the screen runs: the line shows from that moment', async () => {
    const { s, slot } = await assigning();
    slot.answer(REFUSED);
    await settle();
    expect(s['refusal']).toMatchObject({ text: 'Not a consumable.', at: 1000 });
  });

  it('answered while paused: the line is stamped by the first frame back, so it is there to read after the turn', async () => {
    const { s, w, slot } = await assigning();
    w.status = 'paused';
    slot.answer(REFUSED);
    await settle();
    // A minute upright (far past the line's life), then the turn back.
    w.status = 'running';
    w.time.now = 61_000;
    s.update();
    expect(s['busy']).toBe(false);
    expect(s['refusal']).toMatchObject({ text: 'Not a consumable.', at: 61_000 });
    // And it still goes when its own time is up.
    w.time.now = 61_000 + 60_000;
    s.update();
    expect(s['refusal']).toBeNull();
  });
});

/** The pad buttons the preset binds to the inventory outside a run, as the start screen asks for them. */
function padInventoryBinding(): number[] {
  return buttonsFor(controlsStore.get(), 'inventory', 'calm');
}

describe('the start screen while LOG OUT waits (GAME DESIGN #623, #625)', () => {
  /** Every way off the screen but the log-out: the press, and the scene it starts when nothing is held. */
  const WAYS: { way: string; to: string; press: (p: Page, s: Start) => void }[] = [
    { way: 'HOLDING clicked', to: 'holding', press: () => {
        clicks.get('HOLDING')?.();
      },
    },
    { way: 'START RUN clicked', to: 'game', press: () => {
        clicks.get('START RUN')?.();
      },
    },
    { way: 'INVENTORY clicked', to: 'inventory', press: () => {
        clicks.get('INVENTORY')?.();
      },
    },
    { way: 'CONTROLS clicked', to: 'controls', press: () => {
        clicks.get('CONTROLS')?.();
      },
    },
    { way: 'Enter', to: 'holding', press: (p) => {
        p.key('Enter');
      },
    },
    { way: 'Shift+Enter', to: 'game', press: (p) => {
        p.key('Enter', true);
      },
    },
    { way: 'the controls key', to: 'controls', press: (p) => {
        p.key(eventKeyFor(keyboardBinding('controls')));
      },
    },
    { way: 'the inventory key', to: 'inventory', press: (p) => {
        p.key(eventKeyFor(keyboardBinding('inventory')));
      },
    },
    { way: 'the pad: Cross', to: 'holding', press: (p, s) => {
        p.pad(MENU_BUTTONS.select);
        s.update();
      },
    },
    { way: 'the pad: Options', to: 'game', press: (p, s) => {
        p.pad(MENU_BUTTONS.options);
        s.update();
      },
    },
    { way: 'the pad: Triangle', to: 'controls', press: (p, s) => {
        p.pad(MENU_BUTTONS.controls);
        s.update();
      },
    },
    { way: 'the pad: Square', to: 'inventory', press: (p, s) => {
        p.pad(MENU_BUTTONS.inventory);
        s.update();
      },
    },
    // The preset's own inventory binding (the Touchpad, and View / Select: #525, #575), read beside Square.
    ...padInventoryBinding().map((button) => ({
      way: `the pad: the inventory binding (button ${button})`,
      to: 'inventory',
      press: (p: Page, s: Start): void => {
        p.pad(button);
        s.update();
      },
    })),
  ];

  /** The screen open, signed in, past its arrival guard, with every request the test holds. */
  async function open(): Promise<{
    s: Start;
    w: Wired;
    p: Page;
    out: ReturnType<typeof held<ApiResult<undefined>>>;
    runStart: MockInstance<typeof api.runStart>;
  }> {
    accountStore.current = ME;
    const p = page();
    const out = held<ApiResult<undefined>>();
    vi.spyOn(api, 'logout').mockImplementation(() => {
      accountStore.current = null;
      return out.asked;
    });
    const runStart = vi.spyOn(api, 'runStart').mockResolvedValue(UNREACHABLE);
    clicks.clear();
    const { s, w } = await startScene();
    s.create();
    p.clock = 60_000;
    return { s, w, p, out, runStart };
  }

  it.each(WAYS)('with nothing out, $way leaves the screen (the test reaches the press)', async ({ to, press }) => {
    const { s, w, p } = await open();
    press(p, s);
    await settle();
    expect(w.started.map((x) => x.key)).toEqual([to]);
  });

  it.each(WAYS)('while the log-out is out, $way starts nothing and asks the server for no run', async ({ press }) => {
    const { s, w, p, out, runStart } = await open();
    clicks.get('LOG OUT')?.();
    press(p, s);
    await settle();
    expect(w.started).toEqual([]);
    expect(runStart).not.toHaveBeenCalled();
    // Dropped, not queued: the log-out's answer opens the form and nothing else follows.
    out.answer({ ok: true, value: undefined });
    await settle();
    expect(w.started.map((x) => x.key)).toEqual(['account']);
    expect(runStart).not.toHaveBeenCalled();
  });

  it('LOG OUT gives a waiting START RUN up: its answer starts no run, and the log-out\'s answer opens the form', async () => {
    const { s, w, out, runStart } = await open();
    const start = held<ApiResult<never>>();
    runStart.mockReturnValue(start.asked);
    s.startRun();
    await settle();
    expect(runStart).toHaveBeenCalledTimes(1);
    s.logOut();
    start.answer(UNREACHABLE);
    await settle();
    expect(w.started).toEqual([]);
    out.answer({ ok: true, value: undefined });
    await settle();
    expect(w.started.map((x) => x.key)).toEqual(['account']);
  });

  it('a log-out unanswered for `waitingLineMs` shows the waiting line, and not before', async () => {
    const { s, w } = await open();
    w.time.now = 1000;
    s.logOut();
    w.time.now = 1000 + API_WAITING_LINE_MS - 1;
    s.update();
    expect(s.waitingShown).toBe(false);
    w.time.now = 1000 + API_WAITING_LINE_MS;
    s.update();
    expect(s.waitingShown).toBe(true);
  });

  it("the pad's inventory binding is its own buttons, none of them Square (so the cases above press something else)", () => {
    const binding = padInventoryBinding();
    expect(binding.length).toBeGreaterThan(0);
    expect(binding).not.toContain(MENU_BUTTONS.inventory);
  });

  it('a START RUN pressed while the log-out is out does not take the waiting line over: it still shows 5 s after LOG OUT (#628)', async () => {
    // Held by START RUN's own `held` check alone: without it the press asks for no run that lands (the answer
    // handler's guard), but it begins the wait again, and the line comes 5 s after START RUN, not after LOG OUT.
    const { s, w, runStart } = await open();
    runStart.mockReturnValue(held<ApiResult<never>>().asked);
    w.time.now = 1000;
    s.logOut();
    w.time.now = 1000 + 3000;
    s.startRun();
    await settle();
    expect(runStart).not.toHaveBeenCalled();
    w.time.now = 1000 + API_WAITING_LINE_MS - 1;
    s.update();
    expect(s.waitingShown).toBe(false);
    w.time.now = 1000 + API_WAITING_LINE_MS;
    s.update();
    expect(s.waitingShown).toBe(true);
  });

  it('the wait counts from the LOG OUT press, not from a START RUN already waiting', async () => {
    const { s, w, runStart } = await open();
    runStart.mockReturnValue(held<ApiResult<never>>().asked);
    w.time.now = 1000;
    s.startRun();
    w.time.now = 1000 + API_WAITING_LINE_MS;
    s.update();
    expect(s.waitingShown).toBe(true);
    // The press takes the start's line away and begins its own wait.
    s.logOut();
    expect(s.waitingShown).toBe(false);
    w.time.now = 1000 + 2 * API_WAITING_LINE_MS - 1;
    s.update();
    expect(s.waitingShown).toBe(false);
    w.time.now = 1000 + 2 * API_WAITING_LINE_MS;
    s.update();
    expect(s.waitingShown).toBe(true);
  });
});

describe("the inventory: a move's refusal under the portrait line, and a held answer of an earlier opening (#625)", () => {
  type Inventory = InventoryScene;
  const REFUSED = { ok: false, status: 409, error: 'bad-request', message: 'Not enough of that.' } as const;
  const PACK = { ok: true, value: { purse: [], pack: [{ itemId: 'ration', quantity: 2 }], store: [], baskets: {}, slots: [null, null] } } as const;

  /** The inventory open with two Rations in the pack, and the requests the test holds. */
  async function opened(): Promise<{
    s: Inventory;
    w: Wired;
    moved: ReturnType<typeof held<ApiResult<never>>>;
    slot: ReturnType<typeof held<ApiResult<never>>>;
    move: MockInstance<typeof api.move>;
  }> {
    vi.spyOn(api, 'inventory').mockResolvedValue(PACK as unknown as Awaited<ReturnType<typeof api.inventory>>);
    const moved = held<ApiResult<never>>();
    const slot = held<ApiResult<never>>();
    const move = vi.spyOn(api, 'move').mockReturnValue(moved.asked);
    vi.spyOn(api, 'inventorySlot').mockReturnValue(slot.asked);
    const { InventoryScene } = await import('./InventoryScene.js');
    const s = new InventoryScene();
    const w = wire(s);
    w.time.now = 1000;
    s.create();
    await settle();
    return { s, w, moved, slot, move };
  }

  it('a move answered while the screen runs: the line shows from that moment', async () => {
    const { s, moved, move } = await opened();
    s['move']('pack', 0, false);
    expect(move).toHaveBeenCalledTimes(1);
    expect(s['busy']).toBe(true);
    moved.answer(REFUSED);
    await settle();
    expect(s['busy']).toBe(false);
    expect(s['refusal']).toMatchObject({ text: 'Not enough of that.', at: 1000 });
  });

  it('a move answered while paused: held, then stamped by the first frame back', async () => {
    const { s, w, moved } = await opened();
    s['move']('pack', 0, false);
    w.status = 'paused';
    moved.answer(REFUSED);
    await settle();
    // Under the line nothing has landed: the move is still out, no line is stamped on the stopped clock.
    expect(s['busy']).toBe(true);
    expect(s['refusal']).toBeNull();
    expect(s['landing'].waiting).toBe(1);
    w.status = 'running';
    w.time.now = 61_000;
    s.update();
    expect(s['busy']).toBe(false);
    expect(s['refusal']).toMatchObject({ text: 'Not enough of that.', at: 61_000 });
  });

  it('answered while paused, then the screen stopped and opened again before a frame: the held answer is dropped with its opening', async () => {
    const { s, w, slot } = await opened();
    s['assign'](0, 'ration');
    w.status = 'paused';
    slot.answer(REFUSED);
    await settle();
    expect(s['landing'].waiting).toBe(1);
    w.shutdown();
    w.status = 'running';
    w.time.now = 61_000;
    s.create();
    await settle();
    expect(s['landing'].waiting).toBe(0);
    s.update();
    expect(s['refusal']).toBeNull();
  });
});
