// Per-character animation splits text into separate inline-blocks, which drops the
// font's kerning pairs (e.g. "Te") and makes spacing jump vs. static text.
// We measure the kerning delta with canvas and re-apply it as a margin.

let ctx: CanvasRenderingContext2D | null | undefined;
const cache = new Map<string, number[]>();

function getCtx(): CanvasRenderingContext2D | null {
  if (ctx !== undefined) return ctx;
  try {
    ctx =
      typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
  } catch {
    ctx = null;
  }
  return ctx ?? null;
}

/** Kerning delta in px for each char of `text` relative to the previous one (0 for first). */
export function measureKerning(
  text: string,
  fontFamily: string,
  fontWeight: number,
  fontSize: number,
): number[] {
  const chars = Array.from(text);
  const key = `${fontWeight}|${fontSize}|${fontFamily}|${text}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const c = getCtx();
  const out = chars.map(() => 0);
  if (c) {
    c.font = `${fontWeight} ${fontSize}px "${fontFamily}", sans-serif`;
    let lineStart = 0;
    for (let i = 1; i < chars.length; i++) {
      if (chars[i - 1] === '\n') lineStart = i;
      if (chars[i] === '\n' || i === lineStart) continue;
      const prefix = chars.slice(lineStart, i).join('');
      const pair = c.measureText(prefix + chars[i]).width;
      const kern = pair - c.measureText(prefix).width - c.measureText(chars[i]).width;
      out[i] = Number.isFinite(kern) ? kern : 0;
    }
  }
  // Don't cache measurements taken before the web font finished loading
  const fontReady =
    typeof document === 'undefined' ||
    !document.fonts?.check ||
    document.fonts.check(`${fontWeight} ${fontSize}px "${fontFamily}"`);
  if (fontReady) {
    if (cache.size > 200) cache.clear();
    cache.set(key, out);
  }
  return out;
}
