import { beforeAll, describe, expect, it } from 'vitest';
import { sampleAgent } from '../ai/sample';
import { withSiteStyle } from '../video/siteStyle';
import { build, type Assets } from '../video/build';
import type { Plan } from '../video/plan';
import { transparentRatio, MIN_TRANSPARENCY } from '../components/create/images';

const assets: Assets = {
  measure: (s, size, _p, tracking) => [...s].length * size * (0.55 + tracking * 0.01),
  ink: (_s, size) => ({ up: -size * 0.4, down: size * 0.3 }),
};
const assembled = (plan: Plan) => {
  const m = build(plan, assets);
  if (!m.ok) throw new Error(m.errors.join(' | '));
  return m;
};

describe('the site manner in the video', () => {
  let base: Plan;
  beforeAll(async () => {
    const a = sampleAgent(0);
    base = await a.writeScript(await a.understand('finance app', { references: [] }), {});
  });

  it('without a site style nothing changes', () => {
    expect(withSiteStyle(base)).toBe(base);
    expect(withSiteStyle(base, {})).toEqual(base);
  });

  it('the site weight enters the theme, between 300 and 700', () => {
    const p = withSiteStyle(base, { weights: { title: 300, text: 400, button: 500 } });
    expect(p.brand.theme).toMatchObject({ titleWeight: 300, textWeight: 400, buttonWeight: 500 });
    const extremes = withSiteStyle(base, { weights: { title: 100, text: 900 } });
    expect(extremes.brand.theme).toMatchObject({ titleWeight: 300, textWeight: 700 });
    expect(extremes.brand.theme.buttonWeight).toBeUndefined();
  });

  it('the video title uses the site weight; without it, 700', () => {
    const scene = { template: 'phrase' as const, name: 'T', background: 'light' as const, text: 'See now.' };
    const weight = (plan: Plan) => assembled({ ...plan, scenes: [scene] }).layers.find((l) => l.kind === 'text' && l.text!.content === 'See')!.text!.typography.fontWeight;
    expect(weight(base)).toBe(700);
    expect(weight(withSiteStyle(base, { weights: { title: 300 } }))).toBe(300);
  });

  it('the button uses the site button weight', () => {
    const scene = { template: 'phrase' as const, name: 'B', background: 'light' as const, text: 'See.', card: { type: 'button' as const, label: 'Start' } };
    const weight = (plan: Plan) => assembled({ ...plan, scenes: [scene] }).layers.find((l) => l.kind === 'text' && l.text!.content === 'Start')!.text!.typography.fontWeight;
    expect(weight(base)).toBe(600);
    expect(weight(withSiteStyle(base, { weights: { button: 500 } }))).toBe(500);
  });

  it('site without gradient: no gradient background in the video', () => {
    const degrade = new Set(['halo', 'diagonal', 'dark']);
    expect(base.scenes.some((c) => degrade.has(c.background))).toBe(true);
    const p = withSiteStyle(base, { noGradient: true });
    expect(p.scenes.some((c) => degrade.has(c.background))).toBe(false);
    // what was already flat stays, and each scene's light/dark is kept
    base.scenes.forEach((c, i) => expect(/dark/.test(c.background)).toBe(/dark/.test(p.scenes[i].background)));
  });
});

describe('image transparency', () => {
  const board = (side: number, transparent: (x: number, y: number) => boolean) => {
    const px = new Uint8ClampedArray(side * side * 4).fill(255);
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) if (transparent(x, y)) px[(y * side + x) * 4 + 3] = 0;
    return px;
  };

  it('an ordinary photo has none; rounded corners already count as a cutout', () => {
    const side = 64;
    expect(transparentRatio(board(side, () => false))).toBe(0);
    // corners with a radius of 20% of the side (rounded corner photo)
    const r = side * 0.2;
    const corner = (x: number, y: number) => {
      const dx = Math.max(r - x, x - (side - 1 - r), 0);
      const dy = Math.max(r - y, y - (side - 1 - r), 0);
      return dx * dx + dy * dy > r * r;
    };
    expect(transparentRatio(board(side, corner))).toBeGreaterThan(MIN_TRANSPARENCY);
    // a cutout badge, almost all empty around
    expect(transparentRatio(board(side, (x, y) => x < 10 || y < 10))).toBeGreaterThan(0.2);
    // one lost pixel is not enough
    expect(transparentRatio(board(side, (x, y) => x === 3 && y === 3))).toBeLessThan(MIN_TRANSPARENCY);
  });
});
