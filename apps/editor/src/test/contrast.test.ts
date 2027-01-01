import { describe, expect, it } from 'vitest';
import { contrast, ensureContrast, normalizeColor } from '@speed-motion/ai';
import { sampleAgent } from '../ai/sample';
import { paint } from '../ai/apply';
import { fixBrand, legibleLogo, worstContrast } from '../video/contrast';
import { build, type Assets } from '../video/build';

const r: Assets = { measure: (s, t) => s.length * t * 0.5, ink: (_s, t) => ({ up: -t * 0.4, down: t * 0.4 }) };

/** seeded generator: the test is the same every time */
const draftPick = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const color = (a: () => number) => '#' + [0, 0, 0].map(() => Math.floor(a() * 256).toString(16).padStart(2, '0')).join('').toUpperCase();

describe('contrast', () => {
  it('measures like the WCAG rule', () => {
    expect(contrast('#000000', '#FFFFFF')).toBeCloseTo(21, 0);
    expect(contrast('#777777', '#777777')).toBe(1);
    expect(normalizeColor('#abc')).toBe('#AABBCC');
    expect(normalizeColor('blue')).toBeUndefined();
  });

  it('a color already passing does not change; a failing one walks only until it passes', () => {
    expect(ensureContrast('#111111', ['#FFFFFF'])).toBe('#111111');
    const c = ensureContrast('#CCCCCC', ['#FFFFFF']);
    expect(c).not.toBe('#CCCCCC');
    expect(contrast(c, '#FFFFFF')).toBeGreaterThanOrEqual(4.5);
  });

  it('dark text on a dark background turns light', () => {
    expect(contrast(ensureContrast('#101010', ['#0A0A14', '#15121C']), '#15121C')).toBeGreaterThanOrEqual(4.5);
  });

  it('20 random color combinations never leave text unreadable, on any scene', async () => {
    const a = sampleAgent(0);
    const e = await a.understand('App launch', { references: [] });
    const base = await a.writeScript(e, {});
    const sort = draftPick(42);
    for (let i = 0; i < 20; i++) {
      let brand = base.brand;
      for (const target of ['primary', 'highlight', 'background', 'text', 'text_on_dark', 'dark_background'] as const) brand = paint(brand, target, color(sort));
      expect(worstContrast(fixBrand(brand)), JSON.stringify(brand.theme)).toBeGreaterThanOrEqual(4.5);
      const m = build({ ...base, brand }, r);
      expect(m.ok).toBe(true);
    }
  });

  it('a brand with a dark background on light scenes and dark text is fixed', async () => {
    const a = sampleAgent(0);
    const base = await a.writeScript(await a.understand('Launch', { references: [] }), {});
    const bad = { ...base.brand, theme: { ...base.brand.theme, background: '#101018', surface: '#14141C', text: '#1A1A22' }, dark: '#E8E8EE', lightOnDark: '#F0F0F5' };
    expect(worstContrast(bad)).toBeLessThan(2);
    expect(worstContrast(fixBrand(bad))).toBeGreaterThanOrEqual(4.5);
  });

  it('a well chosen brand does not change', async () => {
    const a = sampleAgent(0);
    const base = await a.writeScript(await a.understand('Launch', { references: [] }), {});
    expect(fixBrand(base.brand).theme.text).toBe(base.brand.theme.text);
    expect(fixBrand(base.brand).logo).toEqual(base.brand.logo);
  });
});

describe('uploaded logo over the scene background', () => {
  const brand = { theme: { text: '#171412' }, lightOnDark: '#F8F3EE' } as Parameters<typeof legibleLogo>[2];
  const dark = '#15121C';
  const light = '#F6F3EF';

  it('a dark logo on a dark scene turns light; the colored symbol stays', () => {
    const svg = '<svg viewBox="0 0 10 10"><path fill="#111111" d="M0 0"/><path fill="#D9531E" d="M1 1"/><path style="fill:rgb(10,10,10)" d="M2 2"/></svg>';
    const fresh = legibleLogo(svg, dark, brand);
    expect(fresh).not.toContain('#111111');
    expect(fresh).toContain('#D9531E');
    expect(fresh).toContain('fill:#F8F3EE');
    expect(fresh.match(/#F8F3EE/g)).toHaveLength(2);
  });

  it('a light logo on a light scene turns dark; what already contrasts does not change', () => {
    const svg = '<svg><path fill="white" d="M0 0"/><path fill="#171412" d="M1 1"/></svg>';
    const fresh = legibleLogo(svg, light, brand);
    expect(fresh).toContain('fill="#171412"');
    expect(fresh).not.toContain('white');
    expect(legibleLogo('<svg><path fill="#171412"/></svg>', light, brand)).toBe('<svg><path fill="#171412"/></svg>');
  });

  it('a site logo with currentColor (inherits the CSS color) gets an explicit color, on dark and light', () => {
    const svg = '<svg viewBox="0 0 56 40" fill="none"><path d="M1 1" fill="currentColor"/><path d="M2 2" fill="currentColor"/></svg>';
    const onDark = legibleLogo(svg, dark, brand);
    expect(onDark).not.toMatch(/currentColor/i);
    expect(onDark.match(/fill="#F8F3EE"/g)).toHaveLength(2);
    expect(onDark.match(/fill=/g)).toHaveLength(3);
    expect(legibleLogo(svg, light, brand)).toContain('fill="#171412"');
  });

  it('a single color logo, even colored, turns light on a dark background; a multicolor one stays', () => {
    const magenta = '<svg><path fill="#BE0380" d="M0 0"/><path fill="#BE0380" d="M1 1"/></svg>';
    const darkMagenta = '#1A0614';
    expect(legibleLogo(magenta, darkMagenta, brand)).not.toContain('#BE0380');
    expect(legibleLogo(magenta, light, brand)).toContain('#BE0380');
    const two = '<svg><path fill="#BE0380" d="M0 0"/><path fill="#2563EB" d="M1 1"/></svg>';
    expect(legibleLogo(two, darkMagenta, brand)).toContain('#2563EB');
  });

  it('an SVG without a written color (comes out black) gets a light color on dark, and nothing changes on light', () => {
    expect(legibleLogo('<svg><path d="M0 0"/></svg>', dark, brand)).toContain('<svg fill="#F8F3EE"');
    expect(legibleLogo('<svg><path d="M0 0"/></svg>', light, brand)).toBe('<svg><path d="M0 0"/></svg>');
  });
});
