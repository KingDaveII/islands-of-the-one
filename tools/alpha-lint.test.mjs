import { Linter } from 'eslint';
import tseslint from 'typescript-eslint';
import { describe, expect, it } from 'vitest';
import { alphaRules, SHAPE_FACTORY_ALPHAS } from './lib/alpha-lint.mjs';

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

  it("take only the literal 1, or nothing, as a fill's or a line's alpha: a Graphics' styles and a shape's setters", () => {
    for (const [method, lead] of [
      ['fillStyle', 'c'],
      ['setFillStyle', 'c'],
      ['lineStyle', '1, c'],
      ['setStrokeStyle', '1, c'],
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
});
