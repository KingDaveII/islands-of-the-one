import { readFileSync } from 'node:fs';
import { defaultTuning, spriteSheets, type SpriteSheet } from '@iot/shared';
import { compileTuning, ENEMY_FAMILIES, ENEMY_FAMILY, ENEMY_KINDS, enemyParams, setHostile, type EnemyState } from '@iot/sim';
import { describe, expect, it } from 'vitest';
import { decodePng } from '../../../../packages/shared/test/png.js';
import { Palette, Tokens } from '../palette.js';
import {
  drawEnemyMark,
  drawSpawnIn,
  drawStandDownMark,
  sheetLifts,
  spawnShowsCore,
  STAND_DOWN_GAP,
  standDownMarkAt,
  standsDown,
  topOpaqueRow,
} from './enemyMarks.js';
import type { Rgba } from './propShadow.js';

type G = Parameters<typeof drawStandDownMark>[0];

/** A Graphics that only remembers what was filled: every rect with the colour and alpha set before it. */
class Recorder {
  rects: { x: number; y: number; w: number; h: number; color: number; alpha: number }[] = [];
  /** The fill style as last set: one value, replaced whole (a fake keeps no alpha of its own to write; the client's alpha lint reads names). */
  private style = { color: -1, alpha: 1 };
  fillStyle(color: number, alpha = 1): this {
    this.style = { color, alpha };
    return this;
  }
  fillRect(x: number, y: number, w: number, h: number): this {
    this.rects.push({ x, y, w, h, ...this.style });
    return this;
  }
  get g(): G {
    return this as unknown as G; // the marks only call fillStyle and fillRect
  }
  colors(): number[] {
    return [...new Set(this.rects.map((r) => r.color))].sort((a, b) => a - b);
  }
  /** The single pixels of one colour, as "x,y", sorted. */
  pixels(color: number): string[] {
    return this.rects
      .filter((r) => r.color === color && r.w === 1 && r.h === 1)
      .map((r) => `${r.x},${r.y}`)
      .sort();
  }
}

function husk(kind: 'peeling' | 'nutshell'): EnemyState {
  const hp = defaultTuning.husks[kind];
  return {
    id: 1,
    kind,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    shell: [...hp.shell],
    core: hp.core,
    action: 'chase',
    t: 0,
    attackDir: 0,
    attackHit: false,
    cooldown: 0,
    hitstop: 0,
    strafe: 1,
    pushX: 0,
    pushY: 0,
    pushT: 0,
    stagger: 0,
    held: null,
    sinceHit: 0,
  };
}

const POS = { x: 100, y: 80 };
const AT = { x: 100, y: 50 };
const RADIUS = 14;
/** The colours a non-hostile enemy's marks may never use (§2d, Forbidden). */
const FORBIDDEN = [Palette.hit, Palette.telegraph, Palette.telegraphDark, Palette.trail, Palette.spark, Palette.uiFocus];
/** The poise bar's own colours. */
const POISE = [Palette.poiseFill, Palette.poiseTrack, Palette.uiOutline];

function draw(h: EnemyState, timeMs = 0): { rec: Recorder; drew: ReturnType<typeof drawEnemyMark> } {
  const rec = new Recorder();
  // The enemies here are Husks (`husk()`): their mark numbers are their kind's row of the `husks` block.
  const drew = drawEnemyMark(rec.g, defaultTuning.husks[h.kind === 'nutshell' ? 'nutshell' : 'peeling'], h, POS, RADIUS, AT, timeMs);
  return { rec, drew };
}

describe('the stand-down mark over a non-hostile enemy (readability.md §2d)', () => {
  it('is the 5 px chevron in hollow-deep over its hollow-dusk outline, the notch open, whole pixels, no alpha', () => {
    const rec = new Recorder();
    drawStandDownMark(rec.g, AT);
    expect(Palette.standDown).toBe(Tokens.hollowDeep);
    expect(Palette.standDownOutline).toBe(Tokens.hollowDusk);
    // Not the party's colour and no signal (§2d, Forbidden).
    for (const c of [Tokens.hollowLight, ...FORBIDDEN]) expect([Palette.standDown, Palette.standDownOutline]).not.toContain(c);
    expect(rec.rects.every((r) => r.w === 1 && r.h === 1 && r.alpha === 1)).toBe(true);
    expect(rec.pixels(Palette.standDown)).toEqual(['100,49', '101,48', '102,47', '98,47', '99,48']);
    expect(rec.pixels(Palette.standDownOutline)).toHaveLength(17);
    // Nothing is drawn in the notch: the backing shows through.
    for (const p of ['99,46', '100,46', '101,46', '99,47', '100,47', '101,47', '100,48'])
      expect(rec.rects.map((r) => `${r.x},${r.y}`)).not.toContain(p);
    // 7 × 5 in all, its bottom row on the point's row and centred on its column.
    expect(Math.min(...rec.rects.map((r) => r.x))).toBe(97);
    expect(Math.max(...rec.rects.map((r) => r.x))).toBe(103);
    expect(Math.min(...rec.rects.map((r) => r.y))).toBe(46);
    expect(Math.max(...rec.rects.map((r) => r.y))).toBe(50);
    // The chevron is drawn after its outline (and they share no pixel).
    expect(rec.rects.findIndex((r) => r.color === Palette.standDown)).toBe(17);
  });

  it('sits on the centre line with its bottom row 3 px above the top opaque row', () => {
    expect(STAND_DOWN_GAP).toBe(3);
    // A sprite standing on row 200 whose body rises 19 rows over its origin: top opaque row 181, the mark's bottom row 178.
    expect(standDownMarkAt(64, 200, 19)).toEqual({ x: 64, y: 178 });
  });

  it('a non-hostile enemy shows the mark and no poise bar, damaged or not, in no signal colour', () => {
    for (const kind of ['peeling', 'nutshell'] as const) {
      const h = husk(kind);
      h.shell[0] = 1;
      h.core -= 1;
      setHostile(h, false);
      expect(standsDown(h)).toBe(true);
      // Whatever action a hit left it in, and at any time: the same steady mark.
      const first = draw(h).rec.rects;
      for (const action of ['chase', 'flinch', 'stagger', 'held', 'windup'] as const) {
        for (const timeMs of [0, 150, 1234]) {
          h.action = action;
          const { rec, drew } = draw(h, timeMs);
          expect(drew, `${kind} ${action}`).toBe('standDown');
          expect(rec.colors()).toEqual([Palette.standDownOutline, Palette.standDown].sort((a, b) => a - b));
          for (const c of [...FORBIDDEN, Palette.poiseFill, Palette.uiOutline]) expect(rec.colors()).not.toContain(c);
          expect(rec.rects).toEqual(first);
        }
      }
    }
  });

  it('goes in one frame when the enemy turns hostile, and the poise bar is back; and returns the same way', () => {
    const h = husk('nutshell');
    h.shell[0] = Math.floor((h.shell[0] ?? 0) / 2);
    setHostile(h, false);
    expect(draw(h).drew).toBe('standDown');
    setHostile(h, true);
    const hostile = draw(h);
    expect(hostile.drew).toBe('poise');
    expect(hostile.rec.pixels(Palette.standDown)).toEqual([]);
    expect(hostile.rec.rects.some((r) => r.w > 1)).toBe(true);
    for (const c of POISE) expect(hostile.rec.colors()).toContain(c);
    setHostile(h, false);
    const again = draw(h);
    expect(again.drew).toBe('standDown');
    expect(again.rec.rects.every((r) => r.w === 1 && r.h === 1)).toBe(true);
  });

  it('a hostile enemy never shows the mark; unhurt it shows nothing, and nothing while it spawns in', () => {
    const h = husk('peeling');
    expect(standsDown(h)).toBe(false);
    expect(draw(h)).toMatchObject({ drew: 'poise' });
    expect(draw(h).rec.rects).toEqual([]);
    h.action = 'spawn';
    expect(draw(h).drew).toBe('none');
    setHostile(h, false);
    const spawning = draw(h);
    expect(spawning.drew).toBe('none');
    expect(spawning.rec.rects).toEqual([]);
  });
});

describe("a sheet's body height over its origin, for the mark", () => {
  const png = (name: string): Rgba => {
    const d = decodePng(readFileSync(new URL(`../../../../packages/shared/assets/sprites/${name}.png`, import.meta.url)));
    return { width: d.width, height: d.height, data: d.rgba };
  };

  it('finds the first opaque row of a frame, from the frame\'s top', () => {
    const img: Rgba = { width: 4, height: 6, data: new Uint8Array(4 * 6 * 4) };
    const frame = { x: 0, y: 1, w: 4, h: 5 };
    expect(topOpaqueRow(img, frame)).toBeNull();
    (img.data as Uint8Array)[(4 * 4 + 2) * 4 + 3] = 255;
    expect(topOpaqueRow(img, frame)).toBe(3);
    // A pixel above the frame is another frame's.
    (img.data as Uint8Array)[(0 * 4 + 1) * 4 + 3] = 255;
    expect(topOpaqueRow(img, frame)).toBe(3);
  });

  it('one height an animation: the highest row of its frames, so the mark holds still while it plays', () => {
    const sheet = {
      frames: {
        a: { frame: { x: 0, y: 0, w: 4, h: 4 } },
        b: { frame: { x: 4, y: 0, w: 4, h: 4 } },
        c: { frame: { x: 8, y: 0, w: 4, h: 4 } },
      },
      meta: { origin: { x: 2, y: 4 } },
      anims: { idle: { frames: ['a', 'b'] }, empty: { frames: ['c'] } },
    } as unknown as SpriteSheet; // only the fields sheetLifts reads
    const img: Rgba = { width: 12, height: 4, data: new Uint8Array(12 * 4 * 4) };
    (img.data as Uint8Array)[(2 * 12 + 1) * 4 + 3] = 255; // frame a: row 2
    (img.data as Uint8Array)[(1 * 12 + 5) * 4 + 3] = 255; // frame b: row 1
    expect([...sheetLifts(sheet, img)]).toEqual([['idle', 3]]);
  });

  it('the shipped Husk sheets: every resting animation has a height, inside the cell', () => {
    for (const [name, rest] of [
      ['husk-peeling', ['idle', 'chipped']],
      ['husk-nutshell', ['idle', 'chipped_outer', 'chipped_inner']],
    ] as const) {
      const sheet = spriteSheets[name];
      const lifts = sheetLifts(sheet, png(name));
      for (const anim of rest) {
        const lift = lifts.get(anim);
        expect(lift, `${name} ${anim}`).toBeDefined();
        expect(lift, `${name} ${anim}`).toBeGreaterThan(0);
        expect(lift, `${name} ${anim}`).toBeLessThanOrEqual(sheet.meta.origin.y);
      }
      // A chipped body is no taller than the whole one: the mark only ever comes down with the shell.
      for (const anim of rest) expect(lifts.get(anim) ?? 0).toBeLessThanOrEqual(lifts.get('idle') ?? 0);
    }
  });
});

describe('the spawn-in (readability.md §2e rule 5)', () => {
  const PARAMS = compileTuning(defaultTuning, 'hookblade');
  /** The spawn-in of a kind as world.ts asks for it: the family from the kind's row of the enemy table. */
  const spawnIn = (kind: (typeof ENEMY_KINDS)[number], f: number): Recorder => {
    const rec = new Recorder();
    drawSpawnIn(rec.g, enemyParams(PARAMS, kind).family, f, { x: 40, y: 30 }, 12, 16);
    return rec;
  };
  const coreAtCentre = (rec: Recorder) =>
    rec.rects.filter((r) => r.color === Palette.core && r.x <= 40 && 40 < r.x + r.w && r.y <= 30 && 30 < r.y + r.h).length;

  it('only the Husk family shows the core dot', () => {
    expect(ENEMY_FAMILIES.filter(spawnShowsCore)).toEqual(['husk']);
  });

  it("the Husks' core dot is thirteen pixels: the husk-core plus in a closed hollow-deep ring, solid, from the half on", () => {
    expect(Palette.core).toBe(Tokens.huskCore);
    expect(Palette.coreRing).toBe(Tokens.hollowDeep);
    const at = (offsets: readonly (readonly [number, number])[]) => offsets.map(([x, y]) => `${40 + x},${30 + y}`).sort();
    const PLUS = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]] as const;
    const TIPS = [[0, -2], [0, 2], [-2, 0], [2, 0]] as const;
    const DIAGONALS = [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const;
    // The rest of the 5 × 5 box round the centre: the diamond is 5 px across and fills none of it.
    const OUTSIDE = ['38,28', '39,28', '41,28', '42,28', '38,29', '42,29', '38,31', '42,31', '38,32', '39,32', '41,32', '42,32'];
    for (const kind of ENEMY_KINDS.filter((k) => ENEMY_FAMILY[k] === 'husk')) {
      for (const f of [0.51, 0.75, 1]) {
        const rec = spawnIn(kind, f);
        const dot = rec.rects.filter((r) => r.color !== Palette.floorEdge);
        // Whole world px, no alpha; the centre is (40, 30).
        expect(dot.every((r) => r.w === 1 && r.h === 1 && r.alpha === 1), `${kind} at ${f}`).toBe(true);
        // 13 px, each drawn once: 5 of the core, 8 of its ring.
        expect(dot, `${kind} at ${f}`).toHaveLength(13);
        expect(new Set(dot.map((r) => `${r.x},${r.y}`)).size, `${kind} at ${f}`).toBe(13);
        expect(rec.pixels(Palette.core), `${kind} at ${f}`).toEqual(at(PLUS));
        // The ring is the plus's 8 outside neighbours: the four tips two px out, and the four diagonals.
        expect(rec.pixels(Palette.coreRing), `${kind} at ${f}`).toEqual(at([...TIPS, ...DIAGONALS]));
        for (const tip of at(TIPS)) expect(rec.pixels(Palette.coreRing), `${kind} at ${f}`).toContain(tip);
        const drawn = rec.rects.map((r) => `${r.x},${r.y}`);
        for (const p of OUTSIDE) expect(drawn, `${kind} at ${f}`).not.toContain(p);
        // The spawn ring keeps its colour, and nothing else is drawn.
        expect(rec.colors(), `${kind} at ${f}`).toEqual([Palette.floorEdge, Palette.core, Palette.coreRing].sort((a, b) => a - b));
      }
      // The first half is the ring alone.
      for (const f of [0, 0.25, 0.5]) expect(spawnIn(kind, f).colors(), `${kind} at ${f}`).toEqual([Palette.floorEdge]);
    }
    // A kind of another family gets none of the thirteen pixels, at any point of its spawn.
    for (const kind of ENEMY_KINDS.filter((k) => ENEMY_FAMILY[k] !== 'husk')) {
      for (const f of [0, 0.5, 0.51, 0.75, 1]) expect(spawnIn(kind, f).colors(), `${kind} at ${f}`).toEqual([Palette.floorEdge]);
    }
  });

  it('a spawning Peeling and Nutshell show the core dot in the second half, a Scratcher never', () => {
    for (const kind of ['peeling', 'nutshell'] as const) {
      expect(spawnIn(kind, 0.5).colors(), kind).toEqual([Palette.floorEdge]);
      expect(spawnIn(kind, 0.75).colors(), kind).toEqual([Palette.floorEdge, Palette.core, Palette.coreRing].sort((a, b) => a - b));
      expect(coreAtCentre(spawnIn(kind, 0.75)), kind).toBe(1);
      expect(spawnIn(kind, 0.75).pixels(Palette.core), kind).toHaveLength(5);
      expect(spawnIn(kind, 0.75).pixels(Palette.coreRing), kind).toHaveLength(8);
    }
    for (const f of [0, 0.25, 0.5, 0.51, 0.75, 1]) {
      expect(spawnIn('scratcher', f).colors(), `scratcher at ${f}`).toEqual([Palette.floorEdge]);
    }
  });

  it('every kind of another family than the Husks gets the ring alone, and the same ring', () => {
    for (const kind of ENEMY_KINDS) {
      const rec = spawnIn(kind, 0.75);
      expect(rec.colors().includes(Palette.core), kind).toBe(ENEMY_FAMILY[kind] === 'husk');
      expect(rec.pixels(Palette.floorEdge), kind).toEqual(spawnIn('peeling', 0.75).pixels(Palette.floorEdge));
    }
  });

  it('the ring shrinks onto the body as the spawn runs', () => {
    const width = (f: number) => {
      const xs = spawnIn('scratcher', f).rects.map((r) => r.x);
      return Math.max(...xs) - Math.min(...xs);
    };
    expect(width(0)).toBe(2 * 28);
    expect(width(1)).toBe(2 * 12);
  });
});
