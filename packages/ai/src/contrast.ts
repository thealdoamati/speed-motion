/**
 * Contrast between colors (WCAG rule), without AI. Any color that arrives (from the site, the person, the chat)
 * goes through here before becoming text on a background: what would be unreadable is fixed by the code.
 */
const channel = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16);

/** "#RGB" or "#RRGGBB" into uppercase "#RRGGBB"; an invalid color becomes undefined. */
export function normalizeColor(color: string): string | undefined {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return undefined;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  return `#${h.toUpperCase()}`;
}

/** Relative luminance, from 0 (black) to 1 (white). */
export function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = channel(hex, i) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Contrast ratio, from 1 (equal) to 21 (black on white). */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

const blend = (a: string, b: string, q: number) =>
  '#' +
  [1, 3, 5]
    .map((i) => Math.round(channel(a, i) + (channel(b, i) - channel(a, i)) * q).toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();

/**
 * The color most similar to `color` with at least `minimo` contrast against all `fundos`:
 * walks toward black or white (whichever contrasts more) only until it passes. A color already passing
 * does not change. With no solution (backgrounds too different from each other), returns the best extreme.
 */
export function ensureContrast(color: string, backgrounds: string[], minimum = 4.5): string {
  const worst = (c: string) => Math.min(...backgrounds.map((f) => contrast(c, f)));
  if (worst(color) >= minimum) return color;
  const middle = backgrounds.reduce((s, f) => s + luminance(f), 0) / backgrounds.length;
  const target = middle > 0.18 ? '#000000' : '#FFFFFF';
  for (let q = 0.05; q <= 1.0001; q += 0.05) {
    const c = blend(color, target, q);
    if (worst(c) >= minimum) return c;
  }
  return target;
}
