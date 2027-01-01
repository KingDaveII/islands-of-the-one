/**
 * A run held on a tick, read and shot (#605): what tools/screenshots-591.mjs, -594.mjs and -595.mjs each carried a
 * copy of, and what the e2e smoke uses to look for the Haul guide.
 *
 * - `sourceConst` and the three constants read with it: the numbers the scripts work a line out with are read from
 *   the game's own source (a plain `export const NAME = <whole number>;` line), so a script never keeps a copy that
 *   can fall behind, and no build is needed.
 * - `settle` and `atRest`: the held frame once nothing in it moves any more.
 * - `frozen`: the game's loop asleep around a read and a shot, so both are of one frame.
 * - `aimFrame`, `lineDots`, `readDots`: where the renderer puts the dots of the Haul guide and the aim line
 *   (apps/client/src/render/world.ts), and the colours a shot has there.
 *
 * Each page function takes the Playwright page it reads.
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The repo's root (this file is tools/lib/held-frame.mjs). */
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

/**
 * A whole-number constant of the game's source: the `export const <name> = <digits>;` line of `file` (a path from
 * the repo's root). Throws when the file has no such line, so a renamed or reshaped constant stops the script
 * instead of leaving it to work with nothing. `root` is a parameter only so the test can give it a made-up repo.
 */
export function sourceConst(file, name, root = ROOT) {
  const src = readFileSync(join(root, file), 'utf8');
  const found = new RegExp(`^export const ${name} = (\\d+);`, 'm').exec(src)?.[1];
  if (found === undefined) throw new Error(`no "export const ${name} = <whole number>;" in ${file}`);
  return Number(found);
}

/** The Haul guide and the aim line start this far from the Kindled, sim px (render/world.ts). */
export const guideStart = () => sourceConst('apps/client/src/render/world.ts', 'GUIDE_START');
/** World px to a sim px (the render scale, CLAUDE.md → Render scale). */
export const worldPerSim = () => sourceConst('packages/shared/src/sprites.ts', 'WORLD_PX_PER_UNIT');
/** The sim's units to a sim px. */
export const simSub = () => sourceConst('packages/sim/src/fixed.ts', 'SUB');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Wait for `frames` animation frames of the page. */
export const settle = (page, frames = 40) =>
  page.evaluate(
    (frames) =>
      new Promise((done) => {
        const step = (left) => (left <= 0 ? done() : requestAnimationFrame(() => step(left - 1)));
        step(frames);
      }),
    frames,
  );

/**
 * The held frame once nothing in it moves any more (the camera eases after the tick is held): after `frames`
 * animation frames, `read(page)` is asked every `every` ms until `keyOf` of what it returns is the same over
 * `reads` reads in a row; that last read is returned. A shot is taken, and places on it worked out, only from a
 * frame at rest (#594, #601). `keyOf` names what must stand still (the tick, the Kindled's place, the camera, …).
 * Throws when the frame is still moving after `tries` reads.
 */
export async function atRest(page, read, keyOf, { frames = 40, reads = 5, every = 100, tries = 100 } = {}) {
  await settle(page, frames);
  let last = await read(page);
  for (let same = 0, i = 0; same < reads; i++) {
    if (i > tries) throw new Error('the held frame never came to rest');
    await sleep(every);
    const next = await read(page);
    same = keyOf(next) === keyOf(last) ? same + 1 : 0;
    last = next;
  }
  return last;
}

/**
 * Run `work` while the game's loop sleeps, then wake it (also when `work` throws); returns what `work` returned.
 * Asleep, the game steps and draws nothing, so the canvas keeps the last frame it drew and the scene keeps what
 * that frame was drawn from: a read (`aimFrame`) and a shot taken inside `work` are of one and the same frame, on
 * any machine. `atRest` alone does not give that: it calls a frame at rest when its key stood still over some
 * reads, by the clock, and the camera's ease (a share of what is left per frame, its scroll in whole px) holds its
 * last px but one for 6 frames and more before the last step; on a machine drawing few frames a second those reads
 * all fall before that step, and a shot taken after it is one px off the read (#628's PR: the smoke's guide, 0 of
 * 52 dots). The loop is put to sleep from a task of the page, so between two frames, never inside one.
 */
export async function frozen(page, work) {
  await page.evaluate(() => window.__iot.game.loop.sleep());
  try {
    return await work();
  } finally {
    await page.evaluate(() => window.__iot.game.loop.wake());
  }
}

/**
 * What the frame draws the Haul guide and the aim line from: the run's state, the reticle, the Haul, and the world
 * camera on the canvas; null outside a run.
 */
export const aimFrame = (page) =>
  page.evaluate(() => {
    const g = window.__iot.scene();
    if (!g) return null;
    const st = g.session.state;
    const cam = g.cameras.main;
    const canvas = g.game.canvas;
    const haul = g.session.run.params.weapon.abilities[0];
    return {
      tick: st.tick,
      action: st.player.action,
      // Where the frame draws the Kindled (sim px): between the last two ticks, as render/world.ts reads it.
      at: g.session.lerp('p', st.player.x, st.player.y),
      cooldown: st.player.cooldowns[0] ?? 0,
      range: haul?.haul?.range ?? 0,
      reticle: g.controls.reticle(),
      device: window.__iot.device(),
      cam: { x: cam.x, y: cam.y, zoom: cam.zoom, scrollX: cam.scrollX, scrollY: cam.scrollY },
      canvas: { w: canvas.width, h: canvas.height },
    };
  });

/** What must stand still in an `aimFrame` for the line's dots to be where the next frame draws them. */
export const aimKey = (n) => JSON.stringify([n.tick, n.at, n.reticle, n.cam]);

/** The renderer's dotted line (render/pixels.ts `pixelLine`, step 4): the world px it fills, first to last. */
export function dots(x0, y0, x1, y1, step = 4) {
  let x = Math.round(x0);
  let y = Math.round(y0);
  const xe = Math.round(x1);
  const ye = Math.round(y1);
  const dx = Math.abs(xe - x);
  const dy = -Math.abs(ye - y);
  const sx = x < xe ? 1 : -1;
  const sy = y < ye ? 1 : -1;
  let err = dx + dy;
  const out = [];
  for (let i = 0; ; i++) {
    if (i % step === 0) out.push({ x, y });
    if (x === xe && y === ye) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
  return out;
}

/**
 * A line's dots in world px, as world.ts draws it from an `aimFrame`: from `GUIDE_START` sim px out along the aim
 * (3 sim px above the Kindled's place) to `lengthWorld` world px further.
 */
export function lineDots(now, lengthWorld) {
  const perSim = worldPerSim();
  const a = (now.reticle.aim / 4096) * 2 * Math.PI;
  const px = Math.round(now.at.x * perSim);
  const py = Math.round(now.at.y * perSim) - 3 * perSim;
  const start = guideStart() * perSim;
  return dots(px + Math.cos(a) * start, py + Math.sin(a) * start, px + Math.cos(a) * (start + lengthWorld), py + Math.sin(a) * (start + lengthWorld));
}

/** The Haul guide's length in world px from its start, when nothing stops it short of the Haul's range. */
export const guideLength = (now) => (now.range / simSub() - guideStart()) * worldPerSim();

/**
 * Read a shot (`png`, a Buffer) at the middle of each dot of `world` (world px through the `aimFrame`'s world
 * camera, then the shot's px), in `bench`, any page that can decode a picture. Returns each colour found with its
 * count, most first (`found`), a crop round the dots with each shot px drawn `zoom` x `zoom` (`crop`, a PNG as
 * base64; the caller saves it) and how many shot px a world px is (`devicePerWorld`). With `zoom` 0 no crop is made
 * (`crop` is null): the e2e smoke only counts, and making the crop is most of the time this takes.
 */
export const readDots = (bench, png, now, world, zoom = 4) =>
  bench.evaluate(
    async ({ b64, now, world, zoom }) => {
      const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
      const src = new OffscreenCanvas(img.width, img.height);
      const sg = src.getContext('2d');
      sg.drawImage(img, 0, 0);
      const d = sg.getImageData(0, 0, img.width, img.height).data;
      const k = img.width / now.canvas.w;
      const at = world.map((p) => ({
        x: Math.floor((now.cam.x + (p.x + 0.5 - now.cam.scrollX) * now.cam.zoom) * k),
        y: Math.floor((now.cam.y + (p.y + 0.5 - now.cam.scrollY) * now.cam.zoom) * k),
      }));
      const found = new Map();
      for (const p of at) {
        const i = (p.y * img.width + p.x) * 4;
        const hex = `#${[d[i], d[i + 1], d[i + 2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
        found.set(hex, (found.get(hex) ?? 0) + 1);
      }
      const sorted = [...found.entries()].sort((a, b) => b[1] - a[1]);
      if (zoom <= 0) return { found: sorted, crop: null, devicePerWorld: now.cam.zoom * k };
      const pad = 24 * k;
      const x0 = Math.max(0, Math.floor(Math.min(...at.map((p) => p.x)) - pad * 2));
      const y0 = Math.max(0, Math.floor(Math.min(...at.map((p) => p.y)) - pad));
      const x1 = Math.min(img.width, Math.ceil(Math.max(...at.map((p) => p.x)) + pad));
      const y1 = Math.min(img.height, Math.ceil(Math.max(...at.map((p) => p.y)) + pad));
      const c = new OffscreenCanvas((x1 - x0) * zoom, (y1 - y0) * zoom);
      const cg = c.getContext('2d');
      cg.imageSmoothingEnabled = false;
      cg.drawImage(img, x0, y0, x1 - x0, y1 - y0, 0, 0, c.width, c.height);
      const bytes = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
      let s = '';
      for (const byte of bytes) s += String.fromCharCode(byte);
      return { found: sorted, crop: btoa(s), devicePerWorld: now.cam.zoom * k };
    },
    { b64: png.toString('base64'), now, world, zoom },
  );
