import type { GlassConfig, GlassVariant, GradientStop, Layer, LayerEffect, Paint } from '../types/motion';
import { parseColor } from './color';
import { FLUID_PALETTES, defaultFluid, renderFluid } from './fluid';

export { parseColor };

/**
 * SINGLE renderer of shapes (circle / rectangle / pill) with fill (solid, gradients,
 * liquid glass) and layer effects. Preview and export call `renderShapeCanvas`, so the
 * result is identical in both (same math, same Canvas 2D).
 */

export type ShapeKind = 'circle' | 'rounded-rect' | 'pill';

export function isShapeKind(kind: string): kind is ShapeKind {
  return kind === 'circle' || kind === 'rounded-rect' || kind === 'pill';
}

export const GRADIENT_TYPES = [
  { id: 'linear', label: 'Linear' },
  { id: 'radial', label: 'Radial' },
  { id: 'angular', label: 'Angular' },
  { id: 'diamond', label: 'Diamond' },
] as const;

export const GLASS_VARIANTS: { id: GlassVariant; label: string; preset: Partial<GlassConfig> }[] = [
  { id: 'regular', label: 'Regular', preset: { blur: 12, refraction: 45, depth: 40, glow: 25, saturation: 150, tint: '#FFFFFF', tintOpacity: 10, rim: 70, shadow: 35 } },
  { id: 'clear', label: 'Clear', preset: { blur: 3, refraction: 60, depth: 45, glow: 30, saturation: 120, tint: '#FFFFFF', tintOpacity: 3, rim: 85, shadow: 20 } },
  { id: 'tinted', label: 'Tinted', preset: { blur: 14, refraction: 40, depth: 40, glow: 30, saturation: 170, tint: '#5B6CFF', tintOpacity: 32, rim: 70, shadow: 40 } },
  { id: 'frosted', label: 'Frosted', preset: { blur: 34, refraction: 22, depth: 35, glow: 18, saturation: 140, tint: '#FFFFFF', tintOpacity: 22, rim: 55, shadow: 30 } },
  { id: 'dark', label: 'Dark', preset: { blur: 18, refraction: 40, depth: 40, glow: 12, saturation: 120, tint: '#0B0B10', tintOpacity: 42, rim: 60, shadow: 50 } },
];

export const EFFECT_TYPES: { id: LayerEffect['type']; label: string }[] = [
  { id: 'dropShadow', label: 'Drop shadow' },
  { id: 'innerShadow', label: 'Inner shadow' },
  { id: 'outerGlow', label: 'Outer glow' },
  { id: 'innerGlow', label: 'Inner glow' },
];

export function defaultGlass(variant: GlassVariant = 'regular'): GlassConfig {
  const base = GLASS_VARIANTS.find((v) => v.id === variant)!;
  return {
    variant,
    blur: 12,
    refraction: 45,
    depth: 40,
    glow: 25,
    saturation: 150,
    tint: '#FFFFFF',
    tintOpacity: 10,
    rim: 70,
    shadow: 35,
    ...base.preset,
  };
}

export function defaultStops(layer: Layer): GradientStop[] {
  const a = layer.fill?.startsWith('#') ? layer.fill : '#5B6CFF';
  const b = layer.fillSecondary?.startsWith('#') ? layer.fillSecondary : '#A855F7';
  return [
    { pos: 0, color: a, opacity: 100 },
    { pos: 1, color: b, opacity: 100 },
  ];
}

export function defaultEffect(type: LayerEffect['type'], id: string): LayerEffect {
  switch (type) {
    case 'dropShadow':
      return { id, type, enabled: true, color: '#000000', opacity: 35, x: 0, y: 24, blur: 60, spread: 0 };
    case 'innerShadow':
      return { id, type, enabled: true, color: '#000000', opacity: 30, x: 0, y: 4, blur: 12, spread: 0 };
    case 'outerGlow':
      return { id, type, enabled: true, color: '#7C8CFF', opacity: 70, x: 0, y: 0, blur: 40, spread: 4 };
    case 'innerGlow':
      return { id, type, enabled: true, color: '#FFFFFF', opacity: 60, x: 0, y: 0, blur: 24, spread: 0 };
  }
}

/** Effective layer paint (compat: fill + fillSecondary → linear 135°). */
export function resolvePaint(layer: Layer): Paint {
  if (layer.paint) {
    if (layer.paint.type === 'glass') return { ...layer.paint, glass: layer.paint.glass ?? defaultGlass() };
    if (layer.paint.type === 'fluid') {
      return {
        ...layer.paint,
        stops: layer.paint.stops.length >= 2 ? layer.paint.stops : FLUID_PALETTES[0].stops,
        fluid: layer.paint.fluid ?? defaultFluid(),
      };
    }
    if (layer.paint.type !== 'solid' && layer.paint.stops.length < 2) {
      return { ...layer.paint, stops: defaultStops(layer) };
    }
    return layer.paint;
  }
  if (layer.fillSecondary) {
    return { type: 'linear', angle: 135, cx: 0.5, cy: 0.5, stops: defaultStops(layer) };
  }
  return { type: 'solid', angle: 135, cx: 0.5, cy: 0.5, stops: [] };
}

/** Effective effects (compat: rounded-rect without `effects` gets the old default shadow). */
export function resolveEffects(layer: Layer): LayerEffect[] {
  if (layer.effects) return layer.effects;
  if (layer.kind === 'rounded-rect') return [defaultEffect('dropShadow', 'legacy-shadow')];
  return [];
}

/** Needs canvas rendering (otherwise the preview uses a plain CSS `background`). */
export function needsShapeCanvas(layer: Layer): boolean {
  if (!isShapeKind(layer.kind)) return false;
  return resolvePaint(layer).type !== 'solid' || resolveEffects(layer).some((e) => e.enabled);
}

/** Margin (px) around the shape to fit outer shadows/glows. */
export function effectsPad(layer: Layer): number {
  let pad = 2;
  const paint = resolvePaint(layer);
  const list = resolveEffects(layer).filter((e) => e.enabled && (e.type === 'dropShadow' || e.type === 'outerGlow'));
  list.forEach((e) => {
    const off = e.type === 'dropShadow' ? Math.max(Math.abs(e.x), Math.abs(e.y)) : 0;
    pad = Math.max(pad, Math.ceil(e.blur * 1.6 + Math.max(0, e.spread) + off) + 2);
  });
  if (paint.type === 'glass') {
    const g = paint.glass ?? defaultGlass();
    if (g.shadow > 0) pad = Math.max(pad, 44);
  }
  return pad;
}

// ---------- color ----------

export function rgba(color: string, opacityPct = 100): string {
  const [r, g, b, a] = parseColor(color);
  return `rgba(${r}, ${g}, ${b}, ${Math.round(a * (opacityPct / 100) * 1000) / 1000})`;
}

function sortedStops(stops: GradientStop[]): GradientStop[] {
  return [...stops].sort((a, b) => a.pos - b.pos);
}

/** Interpolated color (RGBA, not premultiplied) of the gradient at t∈[0,1]. */
function colorAt(stops: GradientStop[], t: number): string {
  const s = sortedStops(stops);
  if (t <= s[0].pos) return rgba(s[0].color, s[0].opacity ?? 100);
  if (t >= s[s.length - 1].pos) return rgba(s[s.length - 1].color, s[s.length - 1].opacity ?? 100);
  for (let i = 1; i < s.length; i++) {
    if (t <= s[i].pos) {
      const a = s[i - 1];
      const b = s[i];
      const k = (t - a.pos) / Math.max(1e-6, b.pos - a.pos);
      const ca = parseColor(a.color);
      const cb = parseColor(b.color);
      const aa = ca[3] * ((a.opacity ?? 100) / 100);
      const ab = cb[3] * ((b.opacity ?? 100) / 100);
      const l = (x: number, y: number) => Math.round(x + (y - x) * k);
      return `rgba(${l(ca[0], cb[0])}, ${l(ca[1], cb[1])}, ${l(ca[2], cb[2])}, ${aa + (ab - aa) * k})`;
    }
  }
  return rgba(s[s.length - 1].color);
}

function addStops(g: CanvasGradient, stops: GradientStop[]) {
  sortedStops(stops).forEach((s) => g.addColorStop(Math.max(0, Math.min(1, s.pos)), rgba(s.color, s.opacity ?? 100)));
}

// ---------- path ----------

export function shapePath(ctx: CanvasRenderingContext2D, layer: Layer, w: number, h: number, inset = 0): void {
  const iw = Math.max(0, w - inset * 2);
  const ih = Math.max(0, h - inset * 2);
  ctx.beginPath();
  if (layer.kind === 'circle') {
    ctx.ellipse(0, 0, iw / 2, ih / 2, 0, 0, Math.PI * 2);
  } else {
    const r = Math.max(0, Math.min((layer.cornerRadius ?? 20) - inset, iw / 2, ih / 2));
    ctx.roundRect(-iw / 2, -ih / 2, iw, ih, r);
  }
}

/** Stroke inside the shape (like `border` in the preview). */
export function strokeShape(ctx: CanvasRenderingContext2D, layer: Layer, w: number, h: number): void {
  const sw = layer.strokeWidth ?? 0;
  if (!layer.stroke || sw <= 0) return;
  ctx.save();
  shapePath(ctx, layer, w, h, sw / 2);
  ctx.lineWidth = sw;
  ctx.strokeStyle = layer.stroke;
  ctx.stroke();
  ctx.restore();
}

/** Paint gradient over the w×h box centered at 0,0 (same geometry as CSS/Figma). */
function paintFill(ctx: CanvasRenderingContext2D, paint: Paint, w: number, h: number, seconds: number): void {
  if (paint.type === 'fluid') {
    const image = renderFluid(paint, w, h, seconds);
    if (image) {
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(image, -w / 2, -h / 2, w, h);
      return;
    }
    // without WebGL2: shows the colors as a linear gradient
    paintFill(ctx, { ...paint, type: 'linear' }, w, h, seconds);
    return;
  }
  const cx = (paint.cx - 0.5) * w;
  const cy = (paint.cy - 0.5) * h;
  if (paint.type === 'linear') {
    const a = (paint.angle * Math.PI) / 180;
    const dx = Math.sin(a);
    const dy = -Math.cos(a);
    const half = (Math.abs(w * dx) + Math.abs(h * dy)) / 2;
    const g = ctx.createLinearGradient(-dx * half, -dy * half, dx * half, dy * half);
    addStops(g, paint.stops);
    ctx.fillStyle = g;
    ctx.fillRect(-w, -h, w * 2, h * 2);
    return;
  }
  if (paint.type === 'radial') {
    const r = Math.max(1, Math.hypot(Math.max(Math.abs(cx) + w / 2, 1), Math.max(Math.abs(cy) + h / 2, 1)));
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    addStops(g, paint.stops);
    ctx.fillStyle = g;
    ctx.fillRect(-w * 2, -h * 2, w * 4, h * 4);
    return;
  }
  if (paint.type === 'angular') {
    const start = ((paint.angle - 90) * Math.PI) / 180;
    if (typeof ctx.createConicGradient === 'function') {
      const g = ctx.createConicGradient(start, cx, cy);
      addStops(g, paint.stops);
      ctx.fillStyle = g;
      ctx.fillRect(-w * 2, -h * 2, w * 4, h * 4);
    } else {
      ctx.fillStyle = colorAt(paint.stops, 0);
      ctx.fillRect(-w, -h, w * 2, h * 2);
    }
    return;
  }
  // diamond: "L1" rings from outside in
  const rx = Math.abs(cx) + w / 2;
  const ry = Math.abs(cy) + h / 2;
  const N = 72;
  for (let i = N; i >= 0; i--) {
    const t = i / N;
    ctx.fillStyle = colorAt(paint.stops, t);
    const x = rx * t * 2;
    const y = ry * t * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy - y);
    ctx.lineTo(cx + x, cy);
    ctx.lineTo(cx, cy + y);
    ctx.lineTo(cx - x, cy);
    ctx.closePath();
    ctx.fill();
  }
}

// ---------- efeitos ----------

function effectColor(e: LayerEffect): string {
  return rgba(e.color, e.opacity);
}

/** The canvas filter does not follow the transform: converts local blur (CSS px, σ = blur/2) into canvas px. */
function blurFilter(ctx: CanvasRenderingContext2D, blur: number): string {
  const m = ctx.getTransform();
  const s = Math.hypot(m.a, m.b) || 1;
  return blur > 0 ? `blur(${(blur / 2) * s}px)` : 'none';
}

/** Outer shadow/glow: blurred silhouette (with spread); the caller removes the core. */
function drawOuterEffects(ctx: CanvasRenderingContext2D, layer: Layer, w: number, h: number, effects: LayerEffect[]): void {
  effects.forEach((e) => {
    ctx.save();
    ctx.translate(e.type === 'dropShadow' ? e.x : 0, e.type === 'dropShadow' ? e.y : 0);
    ctx.filter = blurFilter(ctx, e.blur);
    ctx.fillStyle = effectColor(e);
    shapePath(ctx, layer, w, h, -e.spread);
    ctx.fill();
    ctx.restore();
  });
}

/** Inner shadow/glow: blurred frame (outside the shape), clipped by the shape. */
function drawInnerEffects(ctx: CanvasRenderingContext2D, layer: Layer, w: number, h: number, effects: LayerEffect[]): void {
  effects.forEach((e) => {
    const big = Math.max(w, h) * 4 + 400;
    ctx.save();
    shapePath(ctx, layer, w, h);
    ctx.clip();
    ctx.translate(e.type === 'innerShadow' ? e.x : 0, e.type === 'innerShadow' ? e.y : 0);
    ctx.filter = blurFilter(ctx, e.blur);
    ctx.fillStyle = effectColor(e);
    shapePath(ctx, layer, w, h, Math.max(0, e.spread));
    ctx.rect(-big, -big, big * 2, big * 2);
    ctx.fill('evenodd');
    ctx.restore();
  });
}

// ---------- liquid glass ----------

/** Width (local px) of the lens edge and maximum refraction displacement. */
export function glassLens(w: number, h: number, g: GlassConfig): { bezel: number; maxDisp: number } {
  const bezel = Math.max(2, (g.depth / 100) * Math.min(w, h) * 0.5);
  const maxDisp = (g.refraction / 100) * bezel * 1.6;
  return { bezel, maxDisp };
}

/** Signed distance (negative inside) and outer normal of the shape at point (px, py), center at 0,0. */
function shapeSdf(layer: Layer, w: number, h: number, px: number, py: number): { d: number; nx: number; ny: number } {
  const hx = w / 2;
  const hy = h / 2;
  if (layer.kind === 'circle') {
    // ellipse (approximation; exact when w = h)
    const k = Math.hypot(px / hx, py / hy);
    const len = Math.hypot(px / (hx * hx), py / (hy * hy)) || 1;
    const d = (k - 1) * Math.min(hx, hy);
    return { d, nx: px / (hx * hx) / len, ny: py / (hy * hy) / len };
  }
  const r = Math.max(0, Math.min(layer.cornerRadius ?? 20, hx, hy));
  const sx = px < 0 ? -1 : 1;
  const sy = py < 0 ? -1 : 1;
  const qx = Math.abs(px) - (hx - r);
  const qy = Math.abs(py) - (hy - r);
  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  const outside = Math.hypot(ox, oy);
  const d = outside + Math.min(Math.max(qx, qy), 0) - r;
  if (outside > 1e-6) return { d, nx: (ox / outside) * sx, ny: (oy / outside) * sy };
  return qx > qy ? { d, nx: sx, ny: 0 } : { d, nx: 0, ny: sy };
}

export interface GlassMap {
  /** displacement (local px) per map pixel, resolution `res` */
  dx: Float32Array;
  dy: Float32Array;
  width: number;
  height: number;
  maxDisp: number;
}

const glassMapCache = new Map<string, GlassMap>();

/**
 * Lens refraction map: near the edge the background is "pulled" from outside into the shape
 * (convex profile). Used the same way in export (direct sampling) and preview (SVG feDisplacementMap).
 */
export function glassMap(layer: Layer, g: GlassConfig, res: number): GlassMap {
  const w = layer.width;
  const h = layer.height;
  const key = [layer.kind, w, h, layer.cornerRadius ?? 20, g.refraction, g.depth, res].join('|');
  const hit = glassMapCache.get(key);
  if (hit) return hit;
  const { bezel, maxDisp } = glassLens(w, h, g);
  const mw = Math.max(1, Math.ceil(w * res));
  const mh = Math.max(1, Math.ceil(h * res));
  const dx = new Float32Array(mw * mh);
  const dy = new Float32Array(mw * mh);
  for (let y = 0; y < mh; y++) {
    for (let x = 0; x < mw; x++) {
      const px = (x + 0.5) / res - w / 2;
      const py = (y + 0.5) / res - h / 2;
      const { d, nx, ny } = shapeSdf(layer, w, h, px, py);
      const t = -d; // depth inside the shape
      if (t <= 0 || t >= bezel) continue;
      const s = t / bezel;
      const m = maxDisp * (1 - s) * (1 - s);
      // samples from INSIDE (against the normal): the rim stretches the interior and never reads outside the box,
      // so preview (SVG, which only sees the element box) and export look the same at the edge
      dx[y * mw + x] = -nx * m;
      dy[y * mw + x] = -ny * m;
    }
  }
  if (glassMapCache.size > 24) glassMapCache.clear();
  const map = { dx, dy, width: mw, height: mh, maxDisp };
  glassMapCache.set(key, map);
  return map;
}

/** Map as an image (R = x, G = y, 128 = no displacement) for the preview feDisplacementMap. */
export function glassMapDataUrl(layer: Layer, g: GlassConfig): string {
  const m = glassMap(layer, g, 1);
  const c = document.createElement('canvas');
  c.width = m.width;
  c.height = m.height;
  const ctx = c.getContext('2d');
  if (!ctx) return '';
  const img = ctx.createImageData(m.width, m.height);
  const k = m.maxDisp > 0 ? 127 / m.maxDisp : 0;
  for (let i = 0; i < m.dx.length; i++) {
    img.data[i * 4] = Math.round(128 + m.dx[i] * k);
    img.data[i * 4 + 1] = Math.round(128 + m.dy[i] * k);
    img.data[i * 4 + 2] = 128;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL('image/png');
}

/** CSS `backdrop-filter` of the glass when there is NO refraction. */
export function glassBackdropCss(g: GlassConfig): string {
  return `blur(${g.blur}px) saturate(${g.saturation}%)`;
}

let glassA: HTMLCanvasElement | null = null;
let glassB: HTMLCanvasElement | null = null;

/**
 * Export: draws into `ctx` (with the layer transform) the composed background, blurred, refracted
 * by the lens and clipped by the shape. Same math as the preview (SVG feDisplacementMap).
 */
export function drawGlassBackdrop(ctx: CanvasRenderingContext2D, layer: Layer, g: GlassConfig): void {
  const w = layer.width;
  const h = layer.height;
  const M = ctx.getTransform();
  const scale = Math.hypot(M.a, M.b) || 1;

  if (g.refraction <= 0 || typeof document === 'undefined') {
    ctx.save();
    shapePath(ctx, layer, w, h);
    ctx.clip();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.filter = `blur(${g.blur * scale}px) saturate(${g.saturation}%)`;
    ctx.drawImage(ctx.canvas, 0, 0);
    ctx.restore();
    return;
  }

  const res = Math.min(2, Math.max(0.5, scale));
  const { maxDisp } = glassLens(w, h, g);
  const P = Math.ceil(maxDisp) + Math.ceil(g.blur * 1.5) + 2;
  const tw = Math.max(1, Math.ceil((w + 2 * P) * res));
  const th = Math.max(1, Math.ceil((h + 2 * P) * res));
  glassA ??= document.createElement('canvas');
  glassB ??= document.createElement('canvas');
  glassA.width = tw;
  glassA.height = th;
  const actx = glassA.getContext('2d', { willReadFrequently: true });
  if (!actx) return;
  actx.setTransform(1, 0, 0, 1, 0, 0);
  actx.clearRect(0, 0, tw, th);
  actx.filter = g.blur > 0 ? `blur(${g.blur * res}px)` : 'none';
  actx.setTransform(new DOMMatrix().scale(res).translate(w / 2 + P, h / 2 + P).multiply(M.inverse()));
  actx.drawImage(ctx.canvas, 0, 0);
  actx.setTransform(1, 0, 0, 1, 0, 0);
  actx.filter = 'none';
  const src = actx.getImageData(0, 0, tw, th);

  const map = glassMap(layer, g, res);
  glassB.width = map.width;
  glassB.height = map.height;
  const bctx = glassB.getContext('2d');
  if (!bctx) return;
  const out = bctx.createImageData(map.width, map.height);
  const sd = src.data;
  const od = out.data;
  const off = P * res;
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const i = y * map.width + x;
      const sx = x + off + map.dx[i] * res;
      const sy = y + off + map.dy[i] * res;
      const x0 = Math.max(0, Math.min(tw - 2, Math.floor(sx)));
      const y0 = Math.max(0, Math.min(th - 2, Math.floor(sy)));
      const fx = Math.max(0, Math.min(1, sx - x0));
      const fy = Math.max(0, Math.min(1, sy - y0));
      const p00 = (y0 * tw + x0) * 4;
      const p10 = p00 + 4;
      const p01 = p00 + tw * 4;
      const p11 = p01 + 4;
      const o = i * 4;
      for (let c = 0; c < 4; c++) {
        od[o + c] =
          sd[p00 + c] * (1 - fx) * (1 - fy) +
          sd[p10 + c] * fx * (1 - fy) +
          sd[p01 + c] * (1 - fx) * fy +
          sd[p11 + c] * fx * fy;
      }
    }
  }
  bctx.putImageData(out, 0, 0);

  ctx.save();
  shapePath(ctx, layer, w, h);
  ctx.clip();
  ctx.filter = `saturate(${g.saturation}%)`;
  ctx.drawImage(glassB, -w / 2, -h / 2, w, h);
  ctx.restore();
}

/** Glass layers INSIDE the shape: tint, surface shine, edge light and specular border. */
function drawGlassSurface(ctx: CanvasRenderingContext2D, layer: Layer, w: number, h: number, g: GlassConfig): void {
  const { bezel } = glassLens(w, h, g);
  const rimK = g.rim / 100;
  ctx.save();
  shapePath(ctx, layer, w, h);
  ctx.clip();

  // tint
  ctx.fillStyle = rgba(g.tint, g.tintOpacity);
  ctx.fillRect(-w, -h, w * 2, h * 2);

  // surface shine: light reflection at the top left corner + veil at the opposite one
  const sheen = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
  const k = g.variant === 'clear' ? 0.55 : 1;
  sheen.addColorStop(0, `rgba(255,255,255,${0.2 * k})`);
  sheen.addColorStop(0.5, 'rgba(255,255,255,0.015)');
  sheen.addColorStop(1, `rgba(255,255,255,${0.09 * k})`);
  ctx.fillStyle = sheen;
  ctx.fillRect(-w, -h, w * 2, h * 2);

  // edge light (the lens "lights up" the rim) + contour shadow on the side opposite the light
  const edge: LayerEffect = { id: 'g1', type: 'innerGlow', enabled: true, color: '#FFFFFF', opacity: 8 + rimK * 26, x: 0, y: 0, blur: Math.max(6, bezel * 1.1), spread: 0 };
  drawInnerEffects(ctx, layer, w, h, [edge]);
  const rimShade: LayerEffect = { id: 'g2', type: 'innerShadow', enabled: true, color: '#000000', opacity: 10 + rimK * 14, x: -1.5, y: -2.5, blur: Math.max(4, bezel * 0.8), spread: 0 };
  drawInnerEffects(ctx, layer, w, h, [rimShade]);
  ctx.restore();

  if (g.rim > 0) {
    ctx.save();
    // outer specular border: strong at two opposite corners, almost none in the middle
    const rim = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
    rim.addColorStop(0, `rgba(255,255,255,${0.95 * rimK})`);
    rim.addColorStop(0.3, `rgba(255,255,255,${0.14 * rimK})`);
    rim.addColorStop(0.7, `rgba(255,255,255,${0.14 * rimK})`);
    rim.addColorStop(1, `rgba(255,255,255,${0.75 * rimK})`);
    ctx.strokeStyle = rim;
    ctx.lineWidth = 1.6;
    shapePath(ctx, layer, w, h, 0.8);
    ctx.stroke();
    ctx.restore();
  }
}

// ---------- render completo ----------

export interface ShapeRender {
  canvas: HTMLCanvasElement;
  /** margin (local px) around the shape */
  pad: number;
  /** pixels per local unit */
  res: number;
}

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/**
 * Draws the whole shape into (ctx already scaled by `res`), origin at the shape center.
 * Order: outer effects → fill / glass → inner effects → border.
 */
let fxScratch: HTMLCanvasElement | null = null;

export function paintShape(ctx: CanvasRenderingContext2D, layer: Layer, w: number, h: number, seconds = 0): void {
  const paint = resolvePaint(layer);
  const effects = resolveEffects(layer).filter((e) => e.enabled);
  const outer = effects.filter((e) => e.type === 'dropShadow' || e.type === 'outerGlow');
  const inner = effects.filter((e) => e.type === 'innerShadow' || e.type === 'innerGlow');

  // 1) outer effects (on an auxiliary canvas so the shape can be "punched out")
  const glass = paint.type === 'glass' ? paint.glass ?? defaultGlass() : null;
  const outerList: LayerEffect[] = [...outer];
  if (glass && glass.glow > 0) {
    // luminous halo outside (the light the glass "leaks" at the edges)
    outerList.push({
      id: 'glass-halo',
      type: 'outerGlow',
      enabled: true,
      color: '#FFFFFF',
      opacity: glass.glow * 0.55,
      x: 0,
      y: 0,
      blur: 18,
      spread: 1,
    });
  }
  if (glass && glass.shadow > 0) {
    outerList.push({
      id: 'glass-shadow',
      type: 'dropShadow',
      enabled: true,
      color: '#000000',
      opacity: glass.shadow * 0.5,
      x: 0,
      y: 8,
      blur: 24,
      spread: 0,
    });
  }
  if (outerList.length > 0) {
    const sc = (fxScratch ??= makeCanvas(1, 1));
    if (sc.width !== ctx.canvas.width || sc.height !== ctx.canvas.height) {
      sc.width = ctx.canvas.width;
      sc.height = ctx.canvas.height;
    }
    const sctx = sc.getContext('2d')!;
    sctx.setTransform(1, 0, 0, 1, 0, 0);
    sctx.globalCompositeOperation = 'source-over';
    sctx.filter = 'none';
    sctx.clearRect(0, 0, sc.width, sc.height);
    sctx.setTransform(ctx.getTransform());
    drawOuterEffects(sctx, layer, w, h, outerList);
    sctx.globalCompositeOperation = 'destination-out';
    sctx.fillStyle = '#000';
    shapePath(sctx, layer, w, h);
    sctx.fill();
    sctx.globalCompositeOperation = 'source-over';
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(sc, 0, 0);
    ctx.restore();
  }

  // 2) preenchimento
  if (glass) {
    drawGlassSurface(ctx, layer, w, h, glass);
  } else {
    ctx.save();
    shapePath(ctx, layer, w, h);
    ctx.clip();
    if (paint.type === 'solid') {
      ctx.fillStyle = layer.fill;
      ctx.fillRect(-w, -h, w * 2, h * 2);
    } else {
      paintFill(ctx, paint, w, h, seconds);
    }
    ctx.restore();
  }

  // 3) efeitos internos
  if (inner.length > 0) drawInnerEffects(ctx, layer, w, h, inner);
}

/**
 * Renders the shape into a local canvas (without the layer transform). `res` = px per local unit.
 * The result is drawn centered: `drawImage(c, -(w/2+pad), -(h/2+pad), c.width/res, c.height/res)`.
 * `seconds` = composition instant (only the fluid background changes over time).
 */
export function renderShapeCanvas(layer: Layer, res: number, into?: HTMLCanvasElement, seconds = 0): ShapeRender {
  const pad = effectsPad(layer);
  const w = layer.width;
  const h = layer.height;
  const cw = Math.max(1, Math.ceil((w + pad * 2) * res));
  const ch = Math.max(1, Math.ceil((h + pad * 2) * res));
  const c = into ?? makeCanvas(cw, ch);
  if (c.width !== cw || c.height !== ch) {
    c.width = cw;
    c.height = ch;
  }
  const ctx = c.getContext('2d');
  if (!ctx) return { canvas: c, pad, res }; // environment without canvas (tests/SSR)
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
  ctx.clearRect(0, 0, cw, ch);
  ctx.setTransform(res, 0, 0, res, (w / 2 + pad) * res, (h / 2 + pad) * res);
  paintShape(ctx, layer, w, h, seconds);
  strokeShape(ctx, layer, w, h);
  return { canvas: c, pad, res };
}
