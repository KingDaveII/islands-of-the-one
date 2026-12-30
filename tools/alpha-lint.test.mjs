import { Linter } from 'eslint';
import tseslint from 'typescript-eslint';
import { describe, expect, it } from 'vitest';
import { ALPHA_PROPERTIES, alphaRules, SHAPE_FACTORY_ALPHAS } from './lib/alpha-lint.mjs';

/**
 * The client's alpha rules (tools/lib/alpha-lint.mjs, used by eslint.config.js) against small pieces of code: what
 * each refuses and what it lets through (#585). The repo's own lint run only shows that today's code passes.
 */
const linter = new Linter({ configType: 'flat' });
const lint = (code, options = {}) =>
  linter
    .verify(code, [{ files: ['**/*.ts'], languageOptions: { parser: tseslint.parser }, rules: { 'no-restricted-syntax': ['error', ...alphaRules(options)] } }], 'x.ts')
    .map((m) => (m.ruleId === 'no-restricted-syntax' ? m.message : `${m.ruleId}: ${m.message}`));
const refused = (code, options) => lint(code, options).length;

describe('the alpha rules', () => {
  it('refuse an alpha tween, setAlpha and .alpha =', () => {
    expect(lint('scene.tweens.add({ targets: t, alpha: 0 });')).toEqual([expect.stringContaining('No alpha tween')]);
    expect(lint('this.tweens.add({ targets: t, alpha: { from: 1, to: 0 } });')).toEqual([expect.stringContaining('No alpha tween')]);
    expect(lint('sprite.setAlpha(0.5);')).toEqual([expect.stringContaining('No setAlpha')]);
    expect(lint('sprite.alpha = 0.5;')).toEqual([expect.stringContaining('No alpha on a game object')]);
    expect(lint('scene.tweens.add({ targets: t, y: 4 }); sprite.setVisible(false);')).toEqual([]);
  });

  it('refuse this.alpha = everywhere but where the option allows it (apps/client/src/game/)', () => {
    const code = 'class A { alpha = 0; f() { this.alpha = 0.5; } }';
    expect(lint(code)).toEqual([expect.stringContaining('No alpha on a game object')]);
    expect(lint(code, { thisAlpha: true })).toEqual([]);
    // The option lets nothing else through.
    expect(refused('class A { f(o) { o.alpha = 0.5; this.o.alpha = 0.5; } }', { thisAlpha: true })).toBe(2);
  });

  it('refuse a tween of, and a write to, every alpha property: a shape\'s fill and stroke, a Grid\'s, the corners (#589)', () => {
    expect(ALPHA_PROPERTIES).toEqual(expect.arrayContaining(['alpha', 'fillAlpha', 'strokeAlpha', 'outlineFillAlpha']));
    for (const name of ALPHA_PROPERTIES) {
      expect(lint(`scene.tweens.add({ targets: t, ${name}: 0 });`), name).toEqual([expect.stringContaining('No alpha tween')]);
      expect(lint(`scene.tweens.add({ targets: t, '${name}': 0 });`), name).toEqual([expect.stringContaining('No alpha tween')]);
      expect(lint(`scene.tweens.add({ targets: t, props: { ${name}: { value: 0, duration: 100 } } });`), name).toEqual([expect.stringContaining('No alpha tween')]);
      for (const write of [`r.${name} = 0.5;`, `r.${name} -= 0.1;`, `r.${name}--;`, `--r.${name};`, `r['${name}'] = 0.5;`, `r["${name}"]++;`, `this.r.${name} = x;`]) {
        expect(lint(write), write).toEqual([expect.stringContaining('No alpha on a game object')]);
        expect(lint(write, { thisAlpha: true }), write).toEqual([expect.stringContaining('No alpha on a game object')]);
      }
      // Reading one is free, and so is a field of another name that holds one.
      expect(lint(`const a = r.${name}; if (r.${name} > 0) f(r['${name}']); const o = { ${name}: 1 }; r.style = { color, alpha };`), name).toEqual([]);
    }
    // Any other key that starts with `alpha` is still a tween's alpha, as before.
    expect(refused('scene.tweens.add({ targets: t, alphaOther: 0 });')).toBe(1);
    // A name that only ends like one is not one.
    expect(lint('r.myAlpha = 0.5; r.alphabet = 1; scene.tweens.add({ targets: t, fill: 0 });')).toEqual([]);
  });

  it('let this.alpha through under the option in every form of write, and no other property of this', () => {
    expect(lint('class A { f() { this.alpha = 0.5; this.alpha += 0.1; this.alpha--; } }', { thisAlpha: true })).toEqual([]);
    expect(refused('class A { f() { this.alpha = 0.5; this.alpha += 0.1; this.alpha--; } }')).toBe(3);
    for (const name of ALPHA_PROPERTIES.filter((n) => n !== 'alpha')) expect(refused(`class A { f() { this.${name} = 0.5; this.${name}--; } }`, { thisAlpha: true }), name).toBe(2);
    expect(refused("class A { f() { this['alpha'] = 0.5; } }", { thisAlpha: true })).toBe(1);
  });

  it("take only the literal 1, or nothing, as a fill's or a line's alpha: a Graphics' styles and a shape's setters", () => {
    for (const [method, lead] of [
      ['fillStyle', 'c'],
      ['setFillStyle', 'c'],
      ['lineStyle', '1, c'],
      ['setStrokeStyle', '1, c'],
      ['setAltFillStyle', 'c'],
      ['setOutlineStyle', 'c'],
      ['lineGradientStyle', '1, a, b, c, d'],
    ]) {
      expect(lint(`g.${method}(${lead});`), method).toEqual([]);
      expect(lint(`g.${method}(${lead}, 1);`), method).toEqual([]);
      for (const alpha of ['0.28', '0', 'ALPHA', 'slow ? 0.28 : 0', '1 * a']) expect(refused(`g.${method}(${lead}, ${alpha});`), `${method} ${alpha}`).toBe(1);
    }
    // The argument before the alpha is free.
    expect(lint('g.fillStyle(on ? Palette.a : Palette.b, 1); g.lineStyle(w / 2, 0x000000, 1);')).toEqual([]);
  });

  it("refuse the slow-mo dim's line as GameScene writes it (its one disable comment is what lets it through)", () => {
    expect(lint('this.tint.setFillStyle(Palette.hollow, scale < 1 ? SLOWMO_DIM_ALPHA : 0);')).toEqual([expect.stringContaining('setFillStyle(color, 1)')]);
  });

  it('take only 1 for each corner alpha of fillGradientStyle', () => {
    expect(lint('g.fillGradientStyle(a, b, c, d);')).toEqual([]);
    expect(lint('g.fillGradientStyle(a, b, c, d, 1, 1, 1, 1);')).toEqual([]);
    expect(refused('g.fillGradientStyle(a, b, c, d, 0.5);')).toBe(1);
    expect(refused('g.fillGradientStyle(a, b, c, d, 1, 1, 1, 0.5);')).toBe(1);
    expect(refused('g.fillGradientStyle(a, b, c, d, 0.5, 0.5, 0.5, 0.5);')).toBe(4);
  });

  it("take 1, nothing or 0 as a shape factory's alpha, at each factory's own place", () => {
    for (const [shape, places] of Object.entries(SHAPE_FACTORY_ALPHAS)) {
      const last = Math.max(...places);
      const args = (alphaAt, alpha) => Array.from({ length: last }, (_, i) => (i + 1 === alphaAt ? alpha : places.includes(i + 1) ? '1' : `a${i}`)).join(', ');
      for (const n of places) {
        for (const ok of ['1', '0']) expect(lint(`this.add.${shape}(${args(n, ok)});`), `${shape} ${ok}`).toEqual([]);
        for (const bad of ['0.5', 'ALPHA']) {
          expect(refused(`this.add.${shape}(${args(n, bad)});`), `${shape} ${bad}`).toBe(1);
          expect(refused(`scene.add.${shape}(${args(n, bad)});`), `${shape} ${bad}`).toBe(1);
        }
        // Left out.
        expect(lint(`this.add.${shape}(${args(n, '1').split(', ').slice(0, n - 1).join(', ')});`), shape).toEqual([]);
      }
    }
    // The client's own three: the dim made at 0, a solid panel, a caret with no alpha given.
    expect(lint('this.add.rectangle(0, 0, 1, 1, Palette.hollow, 0); this.add.rectangle(0, 0, 1, 1, Palette.hollow, 1); this.add.rectangle(0, y, 1, 8, Palette.spark);')).toEqual([]);
    // A Graphics' own `arc` and `strokeCircle` are paths, not factories: `overshoot` at arc's 7th place is no alpha.
    expect(lint('g.arc(x, y, r, a0, a1, false, 0.5); g.fillCircle(x, y, 0.5);')).toEqual([]);
  });

  it('read a destructured add as the factory (#589)', () => {
    expect(refused('const { add } = this; add.rectangle(0, 0, 1, 1, c, 0.5);')).toBe(1);
    expect(refused('add.grid(0, 0, 8, 8, 2, 2, c, 1, c, 0.5);')).toBe(1);
    expect(lint('const { add } = this; add.rectangle(0, 0, 1, 1, c, 1); add.rectangle(0, 0, 1, 1, c, 0); add.rectangle(0, 0, 1, 1, c);')).toEqual([]);
    // Another object's method of the same name is not a factory.
    expect(lint('shapes.rectangle(0, 0, 1, 1, c, 0.5);')).toEqual([]);
  });

  it("take 1, nothing or 0 as the alpha of a shape's constructor, one place after the factory's (#589)", () => {
    for (const [shape, places] of Object.entries(SHAPE_FACTORY_ALPHAS)) {
      if (shape === 'circle') continue; // `add.circle` makes an Arc
      const name = shape[0].toUpperCase() + shape.slice(1);
      const last = Math.max(...places) + 1;
      const args = (alphaAt, alpha) => Array.from({ length: last }, (_, i) => (i === 0 ? 'scene' : i + 1 === alphaAt ? alpha : places.includes(i) ? '1' : `a${i}`)).join(', ');
      for (const n of places) {
        for (const ctor of [`Phaser.GameObjects.${name}`, `GameObjects.${name}`]) {
          for (const ok of ['1', '0']) expect(lint(`new ${ctor}(${args(n + 1, ok)});`), `${ctor} ${ok}`).toEqual([]);
          for (const bad of ['0.5', 'ALPHA']) expect(lint(`new ${ctor}(${args(n + 1, bad)});`), `${ctor} ${bad}`).toEqual([expect.stringContaining(`new GameObjects.${name}`)]);
        }
      }
    }
    expect(refused('new Phaser.GameObjects.Rectangle(scene, 0, 0, 1, 1, c, 0.5);')).toBe(1);
    // The geometry and curve classes of the same names are not shapes: their arguments are free.
    expect(lint('new Phaser.Geom.Rectangle(0, 0, 1, 1); new Phaser.Geom.Triangle(0, 0, 1, 1, 2, 2); new Phaser.Curves.Ellipse(0, 0, 4, 4, 0, 360, false, 0.5);')).toEqual([]);
  });

  it("take only the literal 1 as an alpha key in a Graphics' config and in make.* (#589)", () => {
    for (const bad of [
      'this.add.graphics({ fillStyle: { color, alpha } });',
      'this.add.graphics({ fillStyle: { color: c, alpha: 0.5 } });',
      'this.add.graphics({ lineStyle: { width: 1, color: c, alpha: ALPHA } });',
      "this.add.graphics({ fillStyle: { color: c, 'alpha': 0.5 } });",
      'g.setDefaultStyles({ fillStyle: { color: c, alpha: 0.5 } });',
      'this.make.graphics({ fillStyle: { color: c, alpha: 0.5 } });',
      "this.make.sprite({ key: 'k', alpha: 0.5 });",
      "make.image({ key: 'k', alpha: { randFloat: [0, 1] } });",
    ]) {
      expect(lint(bad), bad).toEqual([expect.stringContaining('No alpha in a config')]);
    }
    expect(lint("this.add.graphics(); this.add.graphics({ fillStyle: { color: c, alpha: 1 }, lineStyle: { width: 1, color: c } }); this.make.sprite({ key: 'k', x: 0.5 });")).toEqual([]);
  });

  it('do not see what the header says they do not see (#589): each of these passes, and none is in the client', () => {
    for (const unseen of [
      // An argument a rule cannot count to.
      'this.add.rectangle(...args);',
      'g.fillStyle(...style);',
      'g.fillStyle.call(g, c, 0.5);',
      // A name a rule cannot follow.
      'const { rectangle } = this.add; rectangle(0, 0, 1, 1, c, 0.5);',
      'const f = this.add; f.rectangle(0, 0, 1, 1, c, 0.5);',
      'new Rectangle(scene, 0, 0, 1, 1, c, 0.5);',
      'r[name] = 0.5;',
      'r[`alpha`] = 0.5;',
      // A write that is not an assignment.
      'Object.assign(r, { alpha: 0.5 });',
      // A tween or a config built elsewhere.
      'const cfg = { targets: t, alpha: 0 }; scene.tweens.add(cfg);',
      'this.add.particles(0, 0, key, { alpha: { start: 1, end: 0 } });',
      // A blend that is not called alpha.
      'this.cameras.main.fadeOut(300);',
      'sprite.setBlendMode(1);',
    ]) {
      expect(lint(unseen), unseen).toEqual([]);
    }
    // A spread standing at the alpha's own place is refused: it is not the literal 1.
    expect(refused('g.fillStyle(c, ...rest);')).toBe(1);
  });
});
