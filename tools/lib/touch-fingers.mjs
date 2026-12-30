/**
 * Fingers on an emulated phone (#613): what tools/screenshots-m2-10.mjs, -591.mjs and -594.mjs each carried a copy
 * of. The page is a Playwright page of a context made with `hasTouch`; `cdp` is that page's CDP session.
 *
 * Several fingers at once are TouchEvents built in the page on the game's canvas (`changedTouches`, `touches`), so
 * one can lift while the others stay down: CDP's `Input.dispatchTouchEvent` can only end every touch at once. A tap
 * with no finger down goes through CDP, so the browser makes its pointer events and the game's active device
 * becomes touch.
 */

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The id of the finger a tap uses: keep the fingers a script holds down on other ids. */
export const TAP_FINGER = 9;

/**
 * The fingers of one page, by id (CSS px on the page). `down`, `move` (in `steps` moves, a frame apart) and `up`
 * drive one finger; `tap` is a short still touch, awaited until the game has taken it (`tapWait` ms). `fingers` is
 * the map of those down now. `up` or `move` of a finger that is not down throws: a script that lifts the wrong
 * finger should stop there, not send an event the game drops.
 */
export function touchFingers(page, cdp, { canvas = '#game canvas', stepMs = 16, tapWait = 150 } = {}) {
  const fingers = new Map();
  const fire = (type, changed) =>
    page.evaluate(
      ({ type, changed, all, canvas: selector }) => {
        const canvas = document.querySelector(selector);
        const touch = (f) => new Touch({ identifier: f.id, target: canvas, clientX: f.x, clientY: f.y, pageX: f.x + window.scrollX, pageY: f.y + window.scrollY, screenX: f.x, screenY: f.y, radiusX: 4, radiusY: 4, force: 1 });
        const touches = all.map(touch);
        canvas.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, changedTouches: changed.map(touch), touches, targetTouches: touches }));
      },
      { type, changed, all: [...fingers.values()], canvas },
    );
  const held = (id, doing) => {
    const f = fingers.get(id);
    if (!f) throw new Error(`touch-fingers: ${doing} of finger ${id}, which is not down`);
    return f;
  };
  const down = async (id, at) => {
    const f = { id, x: at.x, y: at.y };
    fingers.set(id, f);
    await fire('touchstart', [f]);
  };
  const move = async (id, at, steps = 6) => {
    const f = held(id, 'a move');
    for (let i = 1; i <= steps; i++) {
      const g = { id, x: f.x + ((at.x - f.x) * i) / steps, y: f.y + ((at.y - f.y) * i) / steps };
      fingers.set(id, g);
      await fire('touchmove', [g]);
      await sleep(stepMs);
    }
  };
  const up = async (id) => {
    const f = held(id, 'a lift');
    fingers.delete(id);
    await fire('touchend', [f]);
  };
  /**
   * A tap: with no other finger down, through CDP (its start and end sent together: CDP waits a frame before it
   * answers, so a start awaited first lands as a long press); with fingers down, in the page.
   */
  const tap = async (at) => {
    if (fingers.size > 0) {
      await down(TAP_FINGER, at);
      await up(TAP_FINGER);
    } else {
      const point = { id: TAP_FINGER, x: at.x, y: at.y, radiusX: 4, radiusY: 4, force: 1 };
      await Promise.all([cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] }), cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })]);
    }
    await sleep(tapWait);
  };
  return { fingers, down, move, up, tap };
}

/**
 * A touch control's centre on the page (CSS px), from the touch layer's layout in the scene `key` (the run's by
 * default; `'holding'` for the holding's). Throws when the layout has no such control.
 */
export async function controlAt(page, id, key = 'game') {
  const at = await page.evaluate(
    ({ id, key }) => {
      const s = window.__iot.game.scene.getScene(key);
      const k = s.touch.layout.controls.find((x) => x.id === id);
      if (!k) return null;
      const c = s.game.canvas;
      const r = c.getBoundingClientRect();
      const z = s.fits ? s.fits().ui.zU : s.uiZoom();
      return { x: r.left + (k.cx * z * r.width) / c.width, y: r.top + (k.cy * z * r.height) / c.height };
    },
    { id, key },
  );
  if (!at) throw new Error(`touch-fingers: no control "${id}" in the scene "${key}"`);
  return at;
}
