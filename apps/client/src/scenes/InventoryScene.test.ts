import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MENU_STICK_PUSH } from '../game/stick.js';
import type { InventoryScene } from './InventoryScene.js';

/**
 * The inventory's left stick as a D-pad (#628): it steps the focus only past the menus' threshold
 * (`MENU_STICK_PUSH`, half travel), as the holding's panels do. Until #628 it stepped at half travel exactly; the
 * edge moved with no test, and putting `<` back kept `pnpm check` green.
 *
 * The real scene's `stick()` (its part of `update`), Phaser stubbed (testing/phaserStub.ts); `create()` is not run.
 * The pad comes in as the scene reads it, from `navigator.getGamepads()`; the focus move it asks for is recorded in
 * place of the scene's own `moveFocusBy` (which needs the drawn panes). The scene is reached by its own class, its
 * private parts by name in brackets (testing/sceneParts.ts). What a real pad reports at rest is a browser's.
 */
vi.mock('phaser', async () => (await import('../testing/phaserStub.js')).phaserStub());

/** The pad as the page reports it: the left stick at (x, y), no button down. */
let axes = { x: 0, y: 0 };
function pads(): unknown[] {
  const buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }));
  return [{ id: 'test pad', index: 0, connected: true, mapping: 'standard', buttons, axes: [axes.x, axes.y, 0, 0], timestamp: 0 }];
}

/** The scene with its focus moves recorded; `at(x, y, now)` is one frame with the stick there. */
async function inventory(): Promise<{ moved: string[]; at: (x: number, y: number, now: number) => void }> {
  const { InventoryScene } = await import('./InventoryScene.js');
  const s: InventoryScene = new InventoryScene();
  const moved: string[] = [];
  s['moveFocusBy'] = (dir): void => {
    moved.push(dir);
  };
  return {
    moved,
    at: (x, y, now) => {
      axes = { x, y };
      s['stick'](now);
    },
  };
}

beforeEach(() => {
  axes = { x: 0, y: 0 };
  vi.stubGlobal('navigator', { getGamepads: pads });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the inventory's left stick", () => {
  it('at half travel exactly steps nothing, on either axis and either way', async () => {
    const { moved, at } = await inventory();
    at(MENU_STICK_PUSH, 0, 0);
    at(-MENU_STICK_PUSH, 0, 16);
    at(0, MENU_STICK_PUSH, 32);
    at(0, -MENU_STICK_PUSH, 48);
    at(MENU_STICK_PUSH, MENU_STICK_PUSH, 64);
    // Held there past the repeat's delay: still nothing.
    at(MENU_STICK_PUSH, 0, 5000);
    expect(moved).toEqual([]);
  });

  it('past half travel steps the focus once, the way of the longer axis', async () => {
    const { moved, at } = await inventory();
    const past = MENU_STICK_PUSH + 0.01;
    at(past, 0, 0);
    at(past, 0, 16);
    expect(moved).toEqual(['right']);
    at(0, 0, 32);
    at(-past, 0, 48);
    at(0, 0, 64);
    at(0, past, 80);
    at(0, 0, 96);
    at(0.2, -past, 112);
    expect(moved).toEqual(['right', 'left', 'down', 'up']);
  });

  it('held past it, the step repeats after the delay and then at the repeat rate', async () => {
    const { moved, at } = await inventory();
    at(0.9, 0, 0);
    at(0.9, 0, 319);
    expect(moved).toEqual(['right']);
    at(0.9, 0, 320);
    at(0.9, 0, 439);
    expect(moved).toEqual(['right', 'right']);
    at(0.9, 0, 440);
    expect(moved).toEqual(['right', 'right', 'right']);
  });
});
