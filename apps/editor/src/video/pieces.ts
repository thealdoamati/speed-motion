/**
 * Animation pieces used to build a video: each returns ordinary editor layers,
 * with keyframes and presets that can be adjusted afterwards. All movement uses the 70/70 ease.
 */
import type { AnimatableProp, Layer, Paint, PresetBlock, PropKeyframe } from '../types/motion';
import { createKeyframe, makeEasing } from '../engine/interpolation';

const INFLUENCE = 70;

/** [frame, value] */
export type Step<T = number> = [number, T];

const kf = (frame: number, value: number) => createKeyframe(frame, value, 'bezier', 'bezier', INFLUENCE, INFLUENCE);

let seq = 0;
const nextId = (prefix: string) => `${prefix}_${(++seq).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Transform keyframes (position, scale, rotation, opacity). */
export function move(layer: Layer, prop: AnimatableProp, ...steps: Step[]): Layer {
  layer.keyframes[prop] = steps.map(([f, v]) => kf(f, v));
  if (prop !== 'opacity') layer.motionBlur = true;
  return layer;
}

/**
 * Any curve (gravity, overshoot, squash) becomes one keyframe per frame, linear between them.
 * The 70/70 ease only makes an S; here the curve shape is entirely the function `f(frame)`.
 */
export function bend(layer: Layer, prop: AnimatableProp, from: number, until: number, f: (board: number) => number): Layer {
  const list = [];
  for (let q = Math.round(from); q <= Math.round(until); q++) list.push(createKeyframe(q, f(q), 'linear', 'linear'));
  layer.keyframes[prop] = list;
  if (prop !== 'opacity') layer.motionBlur = true;
  return layer;
}

/** Same as `curvar` for animated properties (blur, color…). */
export function bendAnimated(layer: Layer, path: string, from: number, until: number, f: (board: number) => number): Layer {
  const list: PropKeyframe[] = [];
  for (let q = Math.round(from); q <= Math.round(until); q++) list.push({ id: nextId('pk'), frame: q, value: Math.round(f(q) * 100) / 100, easing: makeEasing('linear') });
  layer.animated = { ...layer.animated, [path]: list };
  return layer;
}

/** Keyframes of the other properties: color, width, height, radius, gradient… */
export function animate(layer: Layer, path: string, ...steps: Step<number | string>[]): Layer {
  const list: PropKeyframe[] = steps.map(([f, value]) => {
    const { easing } = kf(f, 0);
    return { id: nextId('pk'), frame: Math.round(f), value, easing };
  });
  layer.animated = { ...layer.animated, [path]: list };
  return layer;
}

export interface Box {
  name: string;
  type: Layer['kind'];
  from: number;
  until: number;
  /** center, in px from the composition center */
  x?: number;
  y?: number;
  w: number;
  h: number;
}

export function asLayer({ name, type, from, until, x = 0, y = 0, w, h }: Box, extra: Partial<Layer> = {}): Layer {
  return {
    id: nextId('piece'),
    name,
    kind: type,
    visible: true,
    locked: false,
    solo: false,
    motionBlur: false,
    scaleLinked: true,
    startFrame: from,
    endFrame: until,
    startOffset: 0,
    width: w,
    height: h,
    fill: '#000000',
    effects: [],
    base: { anchorX: 0, anchorY: 0, positionX: x, positionY: y, scaleX: 100, scaleY: 100, rotation: 0, opacity: 100, volume: 100 },
    keyframes: { anchorX: [], anchorY: [], positionX: [], positionY: [], scaleX: [], scaleY: [], rotation: [], opacity: [], volume: [] },
    presetBlocks: [],
    ...extra,
  };
}

/** Width in px of a single line text (in the browser, `measureText` with the font loaded). */
export type Measure = (text: string, size: number, weight: number, tracking: number) => number;

export interface Marquee {
  from: number;
  until: number;
  x?: number;
  y?: number;
  size: number;
  color: string;
  weight?: number;
  tracking?: number;
  font?: string;
}

export function text(content: string, o: Marquee, measure: Measure): Layer {
  const { from, until, x = 0, y = 0, size, color, weight = 500, tracking = -2, font = 'Plus Jakarta Sans' } = o;
  const w = Math.ceil(measure(content, size, weight, tracking)) + 8;
  return asLayer(
    { name: content, type: 'text', from, until, x, y, w, h: Math.ceil(size * 1.3) },
    {
      fill: color,
      text: {
        content,
        mode: 'point',
        animators: [],
        typography: { fontFamily: font, fontSource: 'google', fontWeight: weight, fontSize: size, tracking, leading: 1.25, color, align: 'center' },
      },
    },
  );
}

/** Where a text's ink starts and ends, in px from the layer center (`cima` is negative). */
export type Ink = (text: string, size: number, weight: number) => { up: number; down: number };

/**
 * Pill with a round avatar and a text. The avatar is concentric with the end (same margin above,
 * below and on the left). The `x` values are from the pill center.
 */
export function alignPill({ height, avatar, text: textWidth }: { height: number; avatar: number; text: number }) {
  const frameMargin = (height - avatar) / 2;
  const end = height * 0.45;
  const width = frameMargin + avatar + frameMargin + textWidth + end;
  return {
    width,
    avatarCenterX: -width / 2 + frameMargin + avatar / 2,
    textX: width / 2 - end - textWidth / 2,
  };
}

/**
 * Roulette list: the focused item sits in the center, with a faded neighbor above and another below
 * at all times (the list wraps around), so the composition never leans to one side.
 * `trocas` are the frames where focus moves to the next item.
 */
export function wheel(
  items: string[],
  o: Marquee & { swaps: number[]; gap?: number; duration?: number },
  measure: Measure,
): Layer[] {
  const { swaps, y = 0, size, gap = size * 1.6, duration = 12 } = o;
  const n = items.length;
  const lap = (d: number) => {
    const r = ((d % n) + n) % n;
    return r > n / 2 ? r - n : r;
  };
  const alpha = (d: number) => [100, 24][Math.abs(d)] ?? 0;
  const scale = (d: number) => (d === 0 ? 100 : 74);
  return items.map((item, i) => {
    let d = lap(i);
    const tracks: Record<'positionY' | 'opacity' | 'scaleX' | 'scaleY', Step[]> = { positionY: [], opacity: [], scaleX: [], scaleY: [] };
    const mark = (frame: number, position: number, op = alpha(position)) => {
      tracks.positionY.push([frame, y + position * gap]);
      tracks.opacity.push([frame, op]);
      tracks.scaleX.push([frame, scale(position)]);
      tracks.scaleY.push([frame, scale(position)]);
    };
    mark(o.from, d);
    for (const t of swaps) {
      const destination = d - 1;
      const next = lap(destination);
      mark(t, d);
      // what leaves at the top disappears, jumps to the bottom unseen and reappears
      mark(t + duration, destination, next === destination ? alpha(destination) : 0);
      if (next !== destination) {
        mark(t + duration + 1, next, 0);
        if (alpha(next)) mark(t + duration + 7, next);
      }
      d = next;
    }
    const l = text(item, { ...o, y: y + lap(i) * gap }, measure);
    for (const [prop, steps] of Object.entries(tracks)) move(l, prop as AnimatableProp, ...steps);
    return l;
  });
}

/** Pushes whole layers in time (to open room for a new moment before them). */
export function delay(layers: Layer[], frames: number): Layer[] {
  for (const l of layers) {
    l.startFrame += frames;
    l.endFrame += frames;
    for (const list of Object.values(l.keyframes)) for (const k of list) k.frame += frames;
    for (const list of Object.values(l.animated ?? {})) for (const k of list) k.frame += frames;
    for (const b of l.presetBlocks ?? []) b.start += frames;
  }
  return layers;
}

export interface Mood {
  /** when this mood is complete */
  em: number;
  /** as many colors as wanted (up to 6), always the same number in every mood */
  colors: string[];
  angle?: number;
  /** frames spent leaving the previous mood */
  transition?: number;
}

/** A single background for the whole video: fluid colors and direction change seamlessly. */
export function fluidBackground(
  moods: Mood[],
  o: { until: number; w: number; h: number; speed?: number; scale?: number; stretch?: number },
): Layer {
  const { until, w, h, speed = 55, scale = 120, stretch = 62 } = o;
  const [first] = moods;
  const paint: Paint = {
    type: 'fluid',
    angle: first.angle ?? 135,
    cx: 0.5,
    cy: 0.5,
    stops: first.colors.map((color, i) => ({ pos: i / (first.colors.length - 1), color, opacity: 100 })),
    fluid: { speed, scale, stretch, seed: 3 },
  };
  const l = asLayer({ name: 'Fluid background', type: 'rounded-rect', from: 0, until, w: w + 4, h: h + 4 }, { cornerRadius: 0, paint });
  /** holds the previous mood until the transition starts */
  const steps = <T,>(value: (c: Mood) => T): Step<T>[] =>
    moods.flatMap((c, i): Step<T>[] =>
      i === 0 ? [[c.em, value(c)]] : [[Math.max(moods[i - 1].em + 1, c.em - (c.transition ?? 30)), value(moods[i - 1])], [c.em, value(c)]],
    );
  first.colors.forEach((_, i) => animate(l, `paint.stop.${i}.color`, ...steps((c) => c.colors[i])));
  animate(l, 'paint.angle', ...steps((c) => c.angle ?? 135));
  return l;
}

export type Params = PresetBlock['params'];

const block = (presetId: string, start: number, duration: number, params: Params): PresetBlock => ({
  id: nextId('block'),
  presetId,
  start: Math.max(0, Math.round(start)),
  duration,
  motionBlur: true,
  reverse: false,
  params,
});

/** Entrance preset at the start of the layer. */
export function enter(layer: Layer, presetId: string, duration = 20, params: Params = {}): Layer {
  layer.presetBlocks = [...(layer.presetBlocks ?? []), block(presetId, layer.startFrame, duration, params)];
  layer.motionBlur = true;
  return layer;
}

/** Exit preset ending on the last frame of the layer. */
export function leave(layer: Layer, presetId: string, duration = 14, params: Params = {}): Layer {
  layer.presetBlocks = [...(layer.presetBlocks ?? []), block(presetId, layer.endFrame + 1 - duration, duration, params)];
  layer.motionBlur = true;
  return layer;
}

export type Direction = 'up' | 'down' | 'left' | 'right' | 'zoom';

/**
 * Hard cut in the middle of a movement: `saindo` accelerates up to `frame` and `entrando` continues from there.
 * Both sides use the same duration, so the speed matches at the cut.
 */
export function cutPoint(leaving: Layer, entering: Layer, frame: number, direction: Direction, duration = 14): void {
  leaving.endFrame = frame - 1;
  entering.startFrame = frame;
  leave(leaving, `cut-${direction}-out`, duration);
  enter(entering, `cut-${direction}-in`, duration);
}

const edges = (parts: Layer[]) => {
  const x0 = Math.min(...parts.map((p) => p.base.positionX - p.width / 2));
  const x1 = Math.max(...parts.map((p) => p.base.positionX + p.width / 2));
  const y0 = Math.min(...parts.map((p) => p.base.positionY - p.height / 2));
  const y1 = Math.max(...parts.map((p) => p.base.positionY + p.height / 2));
  return { x0, x1, y0, y1, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
};

/** Parts that form a single drawing: one over the other, or stacked like the dot of an "i". */
const sameDrawing = (a: Layer, b: Layer) => {
  const p = edges([a]);
  const q = edges([b]);
  const width = Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0);
  const height = Math.min(p.y1, q.y1) - Math.max(p.y0, q.y0);
  if (width <= 0) return false;
  if (height > 0) return width * height > 0.2 * Math.min(p.w * p.h, q.w * q.h);
  return width > 0.5 * Math.min(p.w, q.w) && -height < 0.25 * Math.max(p.h, q.h);
};

/**
 * Entrance of a logo that came in parts. The drawing is never taken apart: the symbol grows whole
 * and each letter rises, left to right. Returns the blocks that move together.
 */
export function buildBrand(parts: Layer[], o: { from: number; step?: number; duration?: number }): Layer[][] {
  const { from, step = 4, duration = 24 } = o;
  let blocks: Layer[][] = [];
  for (const part of parts) {
    const allTogether = blocks.filter((b) => b.some((another) => sameDrawing(part, another)));
    blocks = [...blocks.filter((b) => !allTogether.includes(b)), [...allTogether.flat(), part]];
  }
  blocks.sort((a, b) => edges(a).x0 - edges(b).x0);

  const boxes = blocks.map(edges);
  const heights = boxes.map((c) => c.h).sort((a, b) => a - b);
  const larger = boxes.reduce((m, c, i) => (c.w * c.h > boxes[m].w * boxes[m].h ? i : m), 0);
  const hasSymbol = blocks.length === 1 || boxes[larger]?.h > 1.3 * heights[Math.floor(heights.length / 2)];

  let letter = 0;
  blocks.forEach((block, i) => {
    const center = boxes[i];
    const symbol = hasSymbol && i === larger;
    const start = symbol ? from : from + (hasSymbol ? 8 : 0) + step * letter++;
    const end = start + duration;
    for (const p of block) {
      const { positionX: x, positionY: y, opacity } = p.base;
      p.startFrame = start;
      if (symbol) {
        // all parts grow around the same center, so the drawing does not separate
        move(p, 'positionX', [start, center.cx + (x - center.cx) * 0.6], [end, x]);
        move(p, 'positionY', [start, center.cy + (y - center.cy) * 0.6], [end, y]);
        move(p, 'scaleX', [start, 60], [end, 100]);
        move(p, 'scaleY', [start, 60], [end, 100]);
      } else {
        move(p, 'positionY', [start, y + center.h * 0.6], [end, y]);
      }
      move(p, 'opacity', [start, 0], [start + Math.round(duration / 2), opacity]);
    }
  });
  return blocks;
}

/**
 * Adds a relative movement to what the layer already does (e.g. a new bubble pushes the
 * previous ones up without erasing their entrance).
 */
export function shift(layer: Layer, prop: 'positionX' | 'positionY', from: number, until: number, delta: number): Layer {
  const list = layer.keyframes[prop];
  const current = list.length ? list[list.length - 1].value : layer.base[prop];
  layer.keyframes[prop] = [...list.filter((k) => k.frame < from), kf(from, current), kf(until, current + delta)];
  layer.motionBlur = true;
  return layer;
}
