import type { Layer, LayerEffect, Paint, PropKeyframe } from '../types/motion';
import { createKeyframe, evaluateSegment } from './interpolation';
import { defaultGlass, parseColor, resolveEffects, resolvePaint } from './shapeStyle';

/**
 * Keyframes of "dynamic" properties (color, gradient, glass, effects, mask, size…).
 * Each property is a path in `layer.animated`:
 *   fill | fillSecondary | stroke | width | height | cornerRadius | strokeWidth | blur
 *   paint.angle | paint.cx | paint.cy | paint.stop.<i>.color|pos|opacity
 *   glass.<blur|refraction|depth|glow|saturation|tint|tintOpacity|rim|shadow>
 *   effect.<id>.<color|opacity|x|y|blur|spread>
 *   mask.<x|y|width|height|radius|feather|points>
 * The layer base value stays intact; `resolveAnimatedLayer` applies the keyframes at the frame.
 */
export type AnimValue = PropKeyframe['value'];

const LAYER_KEYS = ['fill', 'fillSecondary', 'stroke', 'width', 'height', 'cornerRadius', 'strokeWidth', 'blur'] as const;

export function getPath(layer: Layer, path: string): AnimValue | undefined {
  const p = path.split('.');
  if (path === 'blur') return layer.blur ?? 0;
  if ((LAYER_KEYS as readonly string[]).includes(path)) return layer[path as (typeof LAYER_KEYS)[number]];
  if (p[0] === 'paint') {
    const paint = resolvePaint(layer);
    if (p[1] === 'stop') return (paint.stops[Number(p[2])] as Record<string, AnimValue> | undefined)?.[p[3]];
    return (paint as unknown as Record<string, AnimValue>)[p[1]];
  }
  if (p[0] === 'glass') {
    const paint = resolvePaint(layer);
    return paint.type === 'glass' ? ((paint.glass ?? defaultGlass()) as unknown as Record<string, AnimValue>)[p[1]] : undefined;
  }
  if (p[0] === 'effect') {
    const e = resolveEffects(layer).find((x) => x.id === p[1]);
    return e ? (e as unknown as Record<string, AnimValue>)[p[2]] : undefined;
  }
  if (p[0] === 'mask') {
    return layer.mask ? (layer.mask as unknown as Record<string, AnimValue>)[p[1]] : undefined;
  }
  return undefined;
}

export function setPath(layer: Layer, path: string, value: AnimValue): Layer {
  const p = path.split('.');
  if ((LAYER_KEYS as readonly string[]).includes(path)) return { ...layer, [path]: value } as Layer;
  if (p[0] === 'paint' || p[0] === 'glass') {
    const paint = resolvePaint(layer);
    let next: Paint;
    if (p[0] === 'glass') {
      if (paint.type !== 'glass') return layer;
      next = { ...paint, glass: { ...(paint.glass ?? defaultGlass()), [p[1]]: value } };
    } else if (p[1] === 'stop') {
      const i = Number(p[2]);
      if (!paint.stops[i]) return layer;
      next = { ...paint, stops: paint.stops.map((s, k) => (k === i ? { ...s, [p[3]]: value } : s)) };
    } else {
      next = { ...paint, [p[1]]: value };
    }
    return { ...layer, paint: next };
  }
  if (p[0] === 'effect') {
    const list = resolveEffects(layer);
    if (!list.some((x) => x.id === p[1])) return layer;
    return { ...layer, effects: list.map((x) => (x.id === p[1] ? ({ ...x, [p[2]]: value } as LayerEffect) : x)) };
  }
  if (p[0] === 'mask' && layer.mask) return { ...layer, mask: { ...layer.mask, [p[1]]: value } };
  return layer;
}

// ---------- interpolation ----------

const hex2 = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');

function mixColor(a: string, b: string, t: number): string {
  const [r0, g0, b0, a0] = parseColor(a);
  const [r1, g1, b1, a1] = parseColor(b);
  const al = a0 + (a1 - a0) * t;
  const base = `#${hex2(r0 + (r1 - r0) * t)}${hex2(g0 + (g1 - g0) * t)}${hex2(b0 + (b1 - b0) * t)}`;
  return al >= 0.999 ? base : `${base}${hex2(al * 255)}`;
}

export function mixValue(a: AnimValue, b: AnimValue, t: number): AnimValue {
  if (typeof a === 'number' && typeof b === 'number') return a + (b - a) * t;
  if (typeof a === 'string' && typeof b === 'string') return mixColor(a, b, t);
  if (Array.isArray(a) && Array.isArray(b) && a.length === b.length) {
    return a.map((p, i) => {
      const q = b[i];
      const l = (x: number, y: number) => x + (y - x) * t;
      return { x: l(p.x, q.x), y: l(p.y, q.y), inX: l(p.inX, q.inX), inY: l(p.inY, q.inY), outX: l(p.outX, q.outX), outY: l(p.outY, q.outY) };
    });
  }
  return t < 1 ? a : b; // incompatible types: step
}

/** Value of a keyframe list (sorted by frame) at the frame; the easing is the same as After Effects (progress 0→1). */
export function evaluateAnimated(kfs: PropKeyframe[], frame: number): AnimValue | undefined {
  if (kfs.length === 0) return undefined;
  if (frame <= kfs[0].frame) return kfs[0].value;
  const last = kfs[kfs.length - 1];
  if (frame >= last.frame) return last.value;
  for (let i = 0; i < kfs.length - 1; i++) {
    const k0 = kfs[i];
    const k1 = kfs[i + 1];
    if (frame >= k0.frame && frame <= k1.frame) {
      const p = evaluateSegment({ ...k0, value: 0 }, { ...k1, value: 1 }, frame, 30).value;
      return mixValue(k0.value, k1.value, p);
    }
  }
  return last.value;
}

export function hasAnimated(layer: Layer): boolean {
  return !!layer.animated && Object.values(layer.animated).some((l) => l.length > 0);
}

/** Applies the dynamic keyframes at the frame (returns the layer itself if there are none). */
export function resolveAnimatedLayer(layer: Layer, frame: number): Layer {
  if (!hasAnimated(layer)) return layer;
  let out = layer;
  for (const [path, kfs] of Object.entries(layer.animated!)) {
    const v = evaluateAnimated(kfs, frame);
    if (v !== undefined) out = setPath(out, path, v);
  }
  return out;
}

// ---------- editing ----------

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export const sortPropKeyframes = (list: PropKeyframe[]) => [...list].sort((a, b) => a.frame - b.frame);

export function upsertPropKeyframe(list: PropKeyframe[], frame: number, value: AnimValue): PropKeyframe[] {
  const f = Math.round(frame);
  if (list.some((k) => k.frame === f)) return list.map((k) => (k.frame === f ? { ...k, value } : k));
  const { easing } = createKeyframe(f, 0, 'bezier');
  return sortPropKeyframes([...list, { id: `pk_${Math.random().toString(36).slice(2, 9)}`, frame: f, value, easing }]);
}

/** Ensures the path exists on the layer base (paint/glass/effects materialized) before animating. */
export function materializePath(layer: Layer, path: string): Layer {
  if (path.startsWith('paint.') || path.startsWith('glass.')) {
    const paint = resolvePaint(layer);
    const next: Layer = layer.paint && same(layer.paint, paint) ? layer : { ...layer, paint };
    return next;
  }
  if (path.startsWith('effect.') && !layer.effects) return { ...layer, effects: resolveEffects(layer) };
  return layer;
}

/**
 * Called after a user edit on a layer with animated properties: what changed against the value
 * resolved at the frame becomes a keyframe on that frame, and the base value is restored.
 */
export function reconcileAnimatedEdit(oldLayer: Layer, newLayer: Layer, frame: number): Layer {
  if (!hasAnimated(oldLayer)) return newLayer;
  const resolvedOld = resolveAnimatedLayer(oldLayer, frame);
  const animated: Record<string, PropKeyframe[]> = { ...oldLayer.animated };
  let out = newLayer;
  for (const path of Object.keys(animated)) {
    const nv = getPath(newLayer, path);
    if (nv === undefined) {
      delete animated[path]; // effect/stop removed
      continue;
    }
    if (!same(nv, getPath(resolvedOld, path))) animated[path] = upsertPropKeyframe(animated[path], frame, nv);
    const baseV = getPath(oldLayer, path);
    if (baseV !== undefined) out = setPath(out, path, baseV);
  }
  return { ...out, animated };
}
