/**
 * Text and SVG become an image once and only then receive the transform.
 * Redrawing every frame, the browser snaps letters to the pixel grid: on a slow zoom
 * they sit still for a few frames and then jump (looks like a skipped frame).
 */

const MAX_PIXELS = 48_000_000;
const sprites = new Map<string, HTMLCanvasElement>();
let totalPixels = 0;

/** Image resolution relative to the composition: ~2× the current scale, in steps, to not swap during the zoom. */
export function rasterScale(ctx: CanvasRenderingContext2D): number {
  const m = typeof ctx.getTransform === 'function' ? ctx.getTransform() : null;
  const device = m ? Math.max(Math.hypot(m.a, m.b), Math.hypot(m.c, m.d)) : 1;
  return Math.min(8, 2 ** Math.ceil(Math.log2(Math.max(0.25, device) * 1.5)));
}

function remember(key: string, canvas: HTMLCanvasElement) {
  const pixels = canvas.width * canvas.height;
  if (totalPixels + pixels > MAX_PIXELS) {
    sprites.clear();
    totalPixels = 0;
  }
  sprites.set(key, canvas);
  totalPixels += pixels;
}

/** Draws a text run (left aligned at `x`, middle at y=0) from an image. */
export function drawTextSprite(ctx: CanvasRenderingContext2D, text: string, x: number, fontSize: number, letterSpacing: number): void {
  // context without drawImage (e.g. fake canvas in tests): write directly
  if (typeof ctx.drawImage !== 'function') {
    if ('letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${letterSpacing}px`;
    ctx.fillText(text, x, 0);
    return;
  }
  const k = rasterScale(ctx);
  const font = ctx.font;
  const color = String(ctx.fillStyle);
  // a font still loading produces another image when it arrives
  const ready = document.fonts?.check?.(font, text) ?? true;
  const key = `${font}|${color}|${letterSpacing}|${k}|${ready}|${text}`;
  const pad = Math.ceil(fontSize * 0.5);
  let sprite = sprites.get(key);
  if (!sprite) {
    sprite = document.createElement('canvas');
    const advance = ctx.measureText(text).width + Math.abs(letterSpacing) * Array.from(text).length;
    sprite.width = Math.max(1, Math.ceil((advance + pad * 2) * k));
    sprite.height = Math.max(1, Math.ceil(fontSize * 2 * k));
    const g = sprite.getContext('2d')!;
    g.scale(k, k);
    g.font = font;
    g.fillStyle = color;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    if ('letterSpacing' in g) (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${letterSpacing}px`;
    g.fillText(text, pad, fontSize);
    remember(key, sprite);
  }
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sprite, x - pad, -fontSize, sprite.width / k, sprite.height / k);
}

const svgSprites = new WeakMap<HTMLImageElement, Map<string, HTMLCanvasElement>>();

const EDGE = 2; // transparent margin: without it the image edge moves pixel by pixel

/** Draws an SVG centered at the origin, at w×h, from an image rasterized once. */
export function drawSvgSprite(ctx: CanvasRenderingContext2D, img: HTMLImageElement, w: number, h: number): void {
  const k = rasterScale(ctx);
  const key = `${Math.round(w)}x${Math.round(h)}@${k}`;
  let bySize = svgSprites.get(img);
  if (!bySize) svgSprites.set(img, (bySize = new Map()));
  let sprite = bySize.get(key);
  if (!sprite) {
    const sw = Math.max(1, Math.min(8192, Math.round(w * k)));
    const sh = Math.max(1, Math.min(8192, Math.round(h * k)));
    sprite = document.createElement('canvas');
    sprite.width = sw + EDGE * 2;
    sprite.height = sh + EDGE * 2;
    sprite.getContext('2d')!.drawImage(img, EDGE, EDGE, sw, sh);
    bySize.set(key, sprite);
  }
  const px = w / (sprite.width - EDGE * 2); // composition width per image pixel
  const py = h / (sprite.height - EDGE * 2);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sprite, -w / 2 - EDGE * px, -h / 2 - EDGE * py, sprite.width * px, sprite.height * py);
}
