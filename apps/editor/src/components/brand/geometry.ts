/**
 * Geometry and timing of the Speed Motion logo.
 * The symbol is a 70/70 curve with handles; the animation tightens the curve by pulling the handles.
 * Everything here is pure math, without React, so it can be tested and the tools/brand SVGs use the same numbers.
 */
import { ease70 } from '../../engine/easing';

/** Handle influence at rest and with the curve tightened (fraction of the curve width). */
export const REST = 0.52;
export const TIGHT = 0.86;
/** How much the symbol grows on hover. */
export const GROWTH = 1.4;
/** Below this (px) the symbol loses its handles and thickens the stroke: otherwise it turns into a smudge. */
export const SIMPLIFIED_BELOW = 32;

/** Times in ms. The dot runs once, shortly after the curve starts tightening. */
export const DURATION = 560;
export const RUN = { delay: 140, duration: 620 };

const P0 = { x: 22, y: 78 };
const P3 = { x: 78, y: 22 };

export interface Curve {
  x0: number;
  y0: number;
  x3: number;
  y3: number;
  p1: number;
  p2: number;
}

/** The curve in a square of 100, with the handles at the given influence. */
export function curve(influence: number): Curve {
  const width = P3.x - P0.x;
  return { x0: P0.x, y0: P0.y, x3: P3.x, y3: P3.y, p1: P0.x + influence * width, p2: P3.x - influence * width };
}

const n = (v: number) => Math.round(v * 100) / 100;
export const path = (c: Curve) => `M${c.x0} ${c.y0}C${n(c.p1)} ${c.y0} ${n(c.p2)} ${c.y3} ${c.x3} ${c.y3}`;

/** Point on the curve (t from 0 to 1, along the path). */
export function point(c: Curve, t: number): [number, number] {
  const u = 1 - t;
  return [u * u * u * c.x0 + 3 * u * u * t * c.p1 + 3 * u * t * t * c.p2 + t * t * t * c.x3, u * u * u * c.y0 + 3 * u * u * t * c.y0 + 3 * u * t * t * c.y3 + t * t * t * c.y3];
}

export interface FrameState {
  curve: Curve;
  /** 1 at rest, `CRESCE` with the logo active */
  scale: number;
  /** 1 with the whole text, 0 without text */
  text: number;
  /** exists only during the run; opacity from 0 to 1 */
  dot: { x: number; y: number; opacity: number } | null;
}

/**
 * One instant of the animation.
 * @param k   0 (rest) to 1 (active), already eased
 * @param run  dot progress, from 0 to 1; outside that it does not show
 */
export function board(k: number, run: number): FrameState {
  const c = curve(REST + (TIGHT - REST) * k);
  const running = run > 0 && run < 1;
  const [x, y] = point(c, ease70(Math.min(1, Math.max(0, run))));
  return {
    curve: c,
    scale: 1 + (GROWTH - 1) * k,
    text: 1 - k,
    dot: running ? { x, y, opacity: Math.min(1, run * 10, (1 - run) * 10) } : null,
  };
}

/** Advances `k` toward the target: leaves `de` at `inicio` and reaches `alvo` after `DURACAO`, with a 70/70 ease. */
export const ease = (from: number, target: number, start: number, now: number) =>
  from + (target - from) * ease70(Math.min(1, Math.max(0, (now - start) / DURATION)));
