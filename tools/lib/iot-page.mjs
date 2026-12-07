/**
 * Helpers for scripts that drive the client in a browser through `window.__iot`
 * (CLAUDE.md, Playtesting): the e2e smoke test and the screenshot scripts.
 * Each takes the Playwright page it reads.
 */

/** The scenes running now, by key. */
export const activeScenes = (page) =>
  page.evaluate(() => window.__iot?.game.scene.getScenes(true).map((s) => s.scene.key) ?? []);

/**
 * The centre on the page (CSS px) of a scene's text reading `text` (a button's label), through the camera that
 * draws it; null if the scene shows no such text.
 */
export const labelAt = (page, key, text) =>
  page.evaluate(
    ({ key, text }) => {
      const s = window.__iot.game.scene.getScene(key);
      const find = (list) => {
        for (const o of list) {
          if (o.visible === false) continue;
          if (o.text === text) return o;
          const inner = o.list ? find(o.list) : null;
          if (inner) return inner;
        }
        return null;
      };
      const t = find(s.children.list);
      if (!t) return null;
      const b = t.getBounds();
      const cams = s.cameras.cameras;
      // A menu has one camera; a scene with a world camera draws its UI on the last one.
      const cam = cams[cams.length - 1];
      const c = s.game.canvas;
      const r = c.getBoundingClientRect();
      const sx = (b.centerX - cam.scrollX) * cam.zoom + cam.x;
      const sy = (b.centerY - cam.scrollY) * cam.zoom + cam.y;
      return { x: r.left + (sx * r.width) / c.width, y: r.top + (sy * r.height) / c.height };
    },
    { key, text },
  );
