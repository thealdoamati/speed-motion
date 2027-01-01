/** Tool helpers: fix what a change may invalidate and mix colors. */
import { darkBackground, type Target } from '@speed-motion/ai';
import { wordsOf, type Scene, type Brand } from '../../video/plan';

export const tiny = (t: string) => t[0].toLowerCase() + t.slice(1);

/**
 * The person's choice wins: if a neighbor already uses the same entrance or transition (the video does not repeat on
 * consecutive scenes), the neighbor goes back to being picked by the builder, and the request is not refused.
 */
export function releaseEqual(scenes: Scene[], i: number, field: 'entrance' | 'transition'): Scene[] {
  const from = (c: Scene) => c as unknown as Record<string, unknown>;
  const value = from(scenes[i])[field];
  return scenes.map((c, j) => {
    if (Math.abs(j - i) !== 1 || from(c)[field] !== value) return c;
    const { [field]: _, ...rest } = from(c);
    return rest as unknown as Scene;
  });
}

/** Scenes that became neighbors cannot repeat an animation: the second one goes back to the builder. */
export function unique(scenes: Scene[]): Scene[] {
  const result: Scene[] = [];
  for (const original of scenes) {
    const scene = { ...original };
    const before = result[result.length - 1];
    if (before && before.transition === scene.transition) delete scene.transition;
    if (scene.template === 'phrase' && before?.template === 'phrase' && before.entrance === scene.entrance) delete scene.entrance;
    result.push(scene);
  }
  return result;
}

/** New text, background or card may invalidate what depended on the old one. */
export function tidyScene(before: Scene, scene: Scene): Scene {
  const fresh = { ...scene };
  if (fresh.template !== 'phrase' || before.template !== 'phrase') return fresh;
  const contentChanged = fresh.text !== before.text || JSON.stringify(fresh.card) !== JSON.stringify(before.card);
  if (contentChanged && fresh.seconds === before.seconds) delete fresh.seconds;
  if (fresh.highlight && (!fresh.text.includes(fresh.highlight) || (!darkBackground(fresh.background) && wordsOf(fresh.highlight).length > 1))) delete fresh.highlight;
  return fresh;
}

export const mix = (a: string, b: string, q: number) => {
  const read = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [read(a), read(b)];
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * q).toString(16).padStart(2, '0')).join('').toUpperCase();
};

/** A chosen color adjusts the ones derived from it, including the sample logo. */
export function paint(brand: Brand, target: Target, color: string): Brand {
  const { theme } = brand;
  if (target === 'text') return { ...brand, theme: { ...theme, text: color, softText: mix(color, '#FFFFFF', 0.3) } };
  if (target === 'text_on_dark') return { ...brand, lightOnDark: color };
  if (target === 'dark_background') return { ...brand, dark: color };
  if (target === 'highlight_on_dark') return { ...brand, glow: color };
  const next =
    target === 'highlight'
      ? { theme: { accent: color, softAccent: mix(color, '#FFFFFF', 0.84) }, rest: { glow: mix(color, '#FFFFFF', 0.35) } }
      : target === 'primary'
        ? { theme: { primary: color }, rest: { dark: mix(color, '#000000', 0.45) } }
        : // the light background mixes several colors: all pull toward the chosen one, so the change shows
          { theme: { background: color, surface: mix(color, '#FFFFFF', 0.45), softAccent: mix(color, theme.accent, 0.14), softSuccess: mix(color, theme.primary, 0.08) }, rest: {} };
  const swaps: [string, string][] =
    target === 'highlight' ? [[theme.accent, color], [brand.glow, mix(color, '#FFFFFF', 0.35)]] : target === 'primary' ? [[theme.primary, color]] : [];
  const tint = (svg: string) => swaps.reduce((s, [from, to]) => s.split(from).join(to), svg);
  const logo = { light: tint(brand.logo.light), dark: tint(brand.logo.dark), ...(brand.logo.symbol && { symbol: tint(brand.logo.symbol) }) };
  return { ...brand, ...next.rest, theme: { ...theme, ...next.theme }, logo };
}
