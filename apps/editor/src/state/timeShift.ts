import type { Keyframe, Layer } from '../types/motion';
import { groupOf, membersOf } from '../engine/groups';

/** Layers that move together: the chosen ones (minus locked) and what is inside groups. */
function movingIds(layers: Layer[], ids: string[]): Set<string> {
  const out = new Set<string>();
  for (const id of ids) {
    const layer = layers.find((l) => l.id === id);
    if (!layer || layer.locked) continue;
    out.add(id);
    for (const m of membersOf(layers, id)) out.add(m.id);
  }
  return out;
}

const animatorFrames = (layer: Layer): number[] =>
  (layer.text?.animators ?? []).flatMap((a) => Object.values(a.properties).flatMap((k) => (k ?? []).map((kf) => kf.frame)));

/** Smallest duration a layer may have when the composition end cuts the bar. */
const MIN_SPAN = 4;

/** How far it can move: nothing before frame 0, and the bar start stays inside the composition. */
export function shiftBounds(layers: Layer[], ids: string[], total: number): [number, number] {
  const moving = movingIds(layers, ids);
  let first = Infinity;
  let lastStart = -Infinity;
  for (const l of layers) {
    if (!moving.has(l.id)) continue;
    const frames = [
      l.startFrame,
      ...Object.values(l.keyframes).flatMap((k) => k.map((kf: Keyframe) => kf.frame)),
      ...Object.values(l.animated ?? {}).flatMap((k) => k.map((kf) => kf.frame)),
      ...(l.presetBlocks ?? []).map((b) => b.start),
      ...animatorFrames(l),
    ];
    first = Math.min(first, ...frames);
    lastStart = Math.max(lastStart, l.startFrame);
  }
  return first === Infinity ? [0, 0] : [Math.min(0, -first), Math.max(0, total - MIN_SPAN - lastStart)];
}

/**
 * Moves a layer in time with its animation. The end stops at the composition end, and an exit glued to the
 * layer end follows the end, so it still shows.
 */
function shiftLayer(l: Layer, delta: number, endFrame: number): Layer {
  const move = <T extends { frame: number }>(list: T[]): T[] => list.map((k) => ({ ...k, frame: k.frame + delta }));
  const moveAll = <R extends Record<string, unknown>>(record: R): R =>
    Object.fromEntries(
      Object.entries(record).map(([key, list]) => [key, Array.isArray(list) ? move(list) : list]),
    ) as R;
  return {
    ...l,
    startFrame: l.startFrame + delta,
    endFrame,
    keyframes: moveAll(l.keyframes),
    ...(l.animated ? { animated: moveAll(l.animated) } : null),
    presetBlocks: (l.presetBlocks ?? []).map((b) => {
      const exit = b.start > l.startFrame && b.start + b.duration >= l.endFrame - 1;
      return { ...b, start: Math.max(0, b.start + (exit ? endFrame - l.endFrame : delta)) };
    }),
    ...(l.text
      ? { text: { ...l.text, animators: l.text.animators.map((a) => ({ ...a, properties: moveAll(a.properties) })) } }
      : null),
  };
}

/** Moves layers in time taking everything that is animation: keyframes, presets and text animators. */
export function shiftLayers(layers: Layer[], ids: string[], delta: number, total: number): Layer[] {
  const moving = movingIds(layers, ids);
  return layers.map((l) => (moving.has(l.id) ? shiftLayer(l, delta, Math.min(total, l.endFrame + delta)) : l));
}

/** Stagger order: that of the marked ones; with a single group, pieces from left to right. */
function staggerOrder(layers: Layer[], selection: string[]): string[] {
  const only = selection.length === 1 ? layers.find((l) => l.id === selection[0]) : undefined;
  const picked = only?.isGroup
    ? layers
        .filter((l) => groupOf(l, layers)?.id === only.id)
        .sort((a, b) => a.base.positionX - b.base.positionX || a.base.positionY - b.base.positionY)
    : selection.flatMap((id) => layers.find((l) => l.id === id) ?? []);
  return picked.filter((l) => !l.locked).map((l) => l.id);
}

/**
 * Stagger: the first stays put and each next one moves `step` frames more than the previous.
 * Repeating widens the interval; a negative `step` closes it.
 */
export function staggerLayers(
  layers: Layer[],
  selection: string[],
  step: number,
  total: number,
): { layers?: Layer[]; reason?: string } {
  const order = staggerOrder(layers, selection);
  if (order.length < 2) return { reason: 'Mark two or more layers, or a group.' };
  const deltas = new Map<string, number>();
  for (let i = 1; i < order.length; i++) {
    const delta = i * step;
    const [min, max] = shiftBounds(layers, [order[i]], total);
    if (delta < min || delta > max) {
      return { reason: delta < 0 ? 'Already at the start of the composition.' : 'There is no room left before the end of the composition.' };
    }
    for (const id of movingIds(layers, [order[i]])) deltas.set(id, delta);
  }
  return {
    layers: layers.map((l) => {
      const delta = deltas.get(l.id);
      if (!delta) return l;
      // one that reaches the end keeps reaching it: widening and closing the interval does not shorten the layer
      const end = l.endFrame >= total ? total : Math.min(total, Math.max(l.startFrame + delta + MIN_SPAN, l.endFrame + delta));
      return shiftLayer(l, delta, end);
    }),
  };
}
