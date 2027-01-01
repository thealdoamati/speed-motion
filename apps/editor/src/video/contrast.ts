/**
 * Ensures brand text and background are never unreadable, whatever the color source.
 * Only what fails is touched (and only what sits on the background: logo and base colors stay as they are).
 * The real backgrounds of each mood are in `build.ts` (`fundo`); the same points go here.
 */
import { contrast, ensureContrast, relativeLuminance, mix } from './colors';
import type { Brand } from './plan';

/** A light background that is not light (brand with a dark background): lightens so dark text fits. */
const lighten = (color: string) => (relativeLuminance(color) < 0.18 ? mix(color, '#FFFFFF', 0.85) : color);
/** A dark background that is not dark: darkens. */
const darken = (color: string) => (relativeLuminance(color) > 0.18 ? mix(color, '#000000', 0.8) : color);

/** Gradient shades of the `halo` scene (the same `build.ts` draws), always light. */
export const halo = (m: Brand) => lighten(mix(m.glow, m.theme.surface, 0.65));
/** Gradient shades of the `escuro` scene, always dark: a vivid color mixed in does not become a light background. */
export const darkMixed = (m: Brand) => [darken(mix(m.dark, m.theme.primary, 0.7)), darken(mix(m.dark, m.theme.accent, 0.4))] as const;

/** Colors that may sit behind text in a light scene. */
export const lightBackgrounds = (m: Brand) => {
  const { theme } = m;
  return [theme.surface, theme.background, theme.softAccent, theme.softSuccess, halo(m)];
};
/** Colors that may sit behind text in a dark scene. */
export const darkBackgrounds = (m: Brand) => [m.dark, ...darkMixed(m)];

export function fixBrand(brand: Brand): Brand {
  const m: Brand = { ...brand, theme: { ...brand.theme } };
  const t = m.theme;
  // 1) backgrounds: "light" must be light and "dark" must be dark, otherwise no text works
  for (const field of ['surface', 'background', 'softAccent', 'softSuccess'] as const) t[field] = lighten(t[field]);
  m.dark = darken(m.dark);
  // the glow goes into mixed backgrounds: fix it before measuring the text
  m.glow = ensureContrast(m.glow, [m.dark], 3);
  // 2) text on light and on dark
  const lights = lightBackgrounds(m);
  t.text = ensureContrast(t.text, lights, 7);
  t.softText = ensureContrast(t.softText, lights, 4.5);
  t.accent = ensureContrast(t.accent, [t.surface, t.background], 3);
  const darks = darkBackgrounds(m);
  m.lightOnDark = ensureContrast(m.lightOnDark, darks, 7);
  // 3) button text on the main color
  t.onPrimary = ensureContrast(t.onPrimary, [t.primary], 4.5);
  return m;
}

/** How much is missing: used in tests to prove nothing passes unreadable. */
export function worstContrast(m: Brand): number {
  const t = m.theme;
  return Math.min(
    ...lightBackgrounds(m).map((f) => contrast(t.text, f)),
    ...darkBackgrounds(m).map((f) => contrast(m.lightOnDark, f)),
    contrast(t.onPrimary, t.primary),
  );
}

const NAMES: Record<string, string> = { black: '#000000', white: '#FFFFFF' };
const comoHex = (color: string): string | undefined => {
  const c = color.trim().toLowerCase();
  if (NAMES[c]) return NAMES[c];
  const h = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(c);
  if (h) return '#' + (h[1].length === 3 ? [...h[1]].map((x) => x + x).join('') : h[1]).toUpperCase();
  const r = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(c);
  return r ? '#' + [r[1], r[2], r[3]].map((n) => Math.min(255, Number(n)).toString(16).padStart(2, '0')).join('').toUpperCase() : undefined;
};

/**
 * The logo the person sent works for one background only (usually light). On the scene background, what does not
 * contrast (dark logo on the dark scene, or light on the light one) is swapped for that background's text color;
 * what contrasts (a colored symbol, for example) stays as is.
 */
export function legibleLogo(svg: string, background: string, brand: Brand): string {
  const overDark = relativeLuminance(background) < 0.4;
  const target = overDark ? brand.lightOnDark : brand.theme.text;
  const color = /\b(fill|stroke|stop-color)(\s*[:=]\s*)(["']?)([^"';}\s>]+(?:\([^)]*\))?)/gi;
  // `currentColor` (a site logo inheriting the CSS color) has no color of its own: becomes that background's readable color
  const withoutOwnColor = (v: string) => /^currentcolor$/i.test(v);
  const ignore = (v: string) => /^(none|transparent|url\()/i.test(v);
  const distinct = new Set<string>();
  for (const m of svg.matchAll(color)) if (!ignore(m[4])) distinct.add(withoutOwnColor(m[4]) ? 'currentcolor' : (comoHex(m[4]) ?? m[4]).toLowerCase());
  // a single color logo, on dark: takes the light color of the background (the site's dark disappears on it)
  const oneColor = distinct.size <= 1;
  const swap = (v: string) => {
    if (withoutOwnColor(v)) return target;
    const h = comoHex(v);
    return h && (contrast(h, background) < 3 || (overDark && oneColor)) ? target : v;
  };
  const result = svg.replace(color, (match, prop: string, sep: string, quotes: string, value: string) => (ignore(value) ? match : `${prop}${sep}${quotes}${swap(value)}`));
  // with no color written, the SVG comes out black: what sits on dark needs a color (without repeating the root `fill`)
  if (!distinct.size && overDark) {
    const rootNode = /^<svg\b[^>]*>/i.exec(result)?.[0] ?? '';
    return /\sfill\s*=/i.test(rootNode) ? result.replace(/^(<svg\b[^>]*?)\sfill\s*=\s*("[^"]*"|'[^']*')/i, `$1 fill="${target}"`) : result.replace(/<svg\b/i, `<svg fill="${target}"`);
  }
  return result;
}
