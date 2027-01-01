/**
 * Text entrances with animation principles (anticipation, impact, bounce, motion blur), one word at a time.
 * Curves are designed in seconds and
 * become one keyframe per frame (`curvar`). Rules for all:
 *  - the word starts at opacity 0 and it rises DURING the path, reaching 100% near the destination;
 *  - speed generates stretch and a light blur, besides the layer motion blur;
 *  - the travel is already the strong one: `dosar` (build.ts) does not touch these layers.
 */
import type { Layer } from '../types/motion';
import { bend, bendAnimated } from './pieces';

export const WORD_ENTRANCES = ['throw', 'anticipate', 'drop', 'chain'] as const;
export type WordEntrance = (typeof WORD_ENTRANCES)[number];
export const byWord = (e: string): e is WordEntrance => (WORD_ENTRANCES as readonly string[]).includes(e);

/** layers whose travel is already final size */
export const ALREADY_STRONG = new WeakSet<Layer>();

const FPS = 30;
/** the preview was designed at 960 px wide; the video is 1920 */
const S = 2;

type Curve = (t: number) => number;
type Ease = 'out' | 'in' | 'io' | 'back' | 'lin';
const EASE: Record<Ease, (t: number) => number> = {
  out: (t) => 1 - Math.pow(1 - t, 3),
  in: (t) => t * t * t,
  io: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  back: (t) => 1 + 3.4 * Math.pow(t - 1, 3) + 2.4 * Math.pow(t - 1, 2),
  lin: (t) => t,
};
const track =
  (keys: [number, number, Ease?][]): Curve =>
  (t) => {
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) {
      if (t <= keys[i][0]) {
        const [t0, v0] = keys[i - 1];
        const [t1, v1, e] = keys[i];
        return v0 + (v1 - v0) * EASE[e ?? 'io']((t - t0) / (t1 - t0));
      }
    }
    return keys[keys.length - 1][1];
  };
const between = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export interface WordPlan {
  /** seconds, from the start of the phrase */
  b: number;
  /** when it finishes settling (the rest is the impact swing) */
  end: number;
  /** when it is readable: scene and highlight count from here */
  readable: number;
  /** when it hits the floor (drop and chain) */
  landing?: number;
  /** opacity window, in seconds after `b`: rises linearly during the path */
  opacity: [number, number];
  /** vertical offset in px (0 = final place) */
  y: Curve;
  /** squash and stretch, 1 = normal */
  sy?: Curve;
}

export function plansOf(mode: WordEntrance, n: number): WordPlan[] {
  return Array.from({ length: n }, (_, i): WordPlan => {
    switch (mode) {
      case 'throw': {
        const b = i * 0.085;
        return { b, end: b + 0.68, readable: b + 0.42, opacity: [0, 0.3], y: track([[b, 260 * S], [b + 0.4, -28 * S, 'out'], [b + 0.68, 0, 'io']]) };
      }
      case 'anticipate': {
        const b = i * 0.085;
        return {
          b,
          end: b + 0.76,
          readable: b + 0.46,
          opacity: [0.1, 0.38],
          y: track([[b, 120 * S], [b + 0.14, 150 * S, 'io'], [b + 0.42, -36 * S, 'out'], [b + 0.68, 0, 'io']]),
          sy: track([[b, 1], [b + 0.14, 0.84, 'io'], [b + 0.24, 1, 'out'], [b + 0.42, 1], [b + 0.5, 0.88, 'io'], [b + 0.76, 1, 'back']]),
        };
      }
      case 'drop': {
        const b = i * 0.102;
        return {
          b,
          end: b + 0.76,
          readable: b + 0.42,
          landing: b + 0.34,
          opacity: [0, 0.28],
          y: track([[b, -240 * S], [b + 0.34, 0, 'in'], [b + 0.46, -32 * S, 'out'], [b + 0.6, 0, 'in'], [b + 0.68, -7 * S, 'out'], [b + 0.76, 0, 'in']]),
          sy: track([[b + 0.33, 1], [b + 0.385, 0.78, 'out'], [b + 0.55, 1, 'back']]),
        };
      }
      case 'chain': {
        const step = between(0.9 / Math.max(1, n - 1), 0.1, 0.3);
        const b = i * step;
        return {
          b,
          end: b + 0.52,
          readable: b + 0.33,
          landing: b + 0.3,
          opacity: [0, 0.26],
          y: track([[b, -240 * S], [b + 0.3, 0, 'in'], [b + 0.4, -22 * S, 'out'], [b + 0.52, 0, 'in']]),
          sy: track([[b + 0.29, 1], [b + 0.34, 0.82, 'out'], [b + 0.5, 1, 'back']]),
        };
      }
    }
  });
}

/** What other landings do to this word: jolt on a drop, hop on a chain. */
function reaction(mode: WordEntrance, i: number, plans: WordPlan[]): Curve {
  if (mode === 'drop') {
    return (t) => plans.reduce((a, o) => {
      const dt = t - (o.landing ?? 0);
      return dt > 0 && dt < 0.5 ? a + 3 * S * Math.exp(-dt * 10) * Math.sin(dt * 40) : a;
    }, 0);
  }
  if (mode === 'chain') {
    return (t) => plans.slice(i + 1).reduce((a, o) => {
      const dt = t - (o.landing ?? 0);
      return dt > 0 && t > (plans[i].landing ?? 0) + 0.1 ? a - 16 * S * Math.exp(-dt * 9) * Math.abs(Math.sin(dt * 26)) : a;
    }, 0);
  }
  return () => 0;
}

/** Writes a word's keyframes. `de` is the frame where the phrase starts; `y` the word's final place. */
export function animateWord(l: Layer, mode: WordEntrance, i: number, plans: WordPlan[], from: number, y: number): number {
  const p = plans[i];
  const dy = reaction(mode, i, plans);
  const tail = plans.reduce((m, o) => Math.max(m, o.landing !== undefined && (mode === 'drop' || (mode === 'chain' && plans.indexOf(o) > i)) ? o.landing + 0.5 : 0), 0);
  const start = Math.round(from + p.b * FPS);
  const end = Math.round(from + Math.max(p.end, tail) * FPS);
  const t = (q: number) => (q - from) / FPS;
  const total = (s: number) => p.y(s) + dy(s);
  const veloc = (s: number) => (total(s + 0.016) - total(s - 0.016)) / 0.032;
  const stretches = (q: number) => between(Math.abs(veloc(t(q))) / (6500 * S), 0, 0.24);
  const sy = (q: number) => (p.sy ? p.sy(t(q)) : 1) * (1 + stretches(q));
  const sx = (q: number) => (p.sy ? 1 + (1 - p.sy(t(q))) * 0.7 : 1) * (1 - stretches(q) * 0.35);

  bend(l, 'positionY', start, end, (q) => y + total(t(q)));
  bend(l, 'scaleY', start, end, (q) => 100 * sy(q));
  bend(l, 'scaleX', start, end, (q) => 100 * sx(q));
  const [o0, o1] = p.opacity;
  bend(l, 'opacity', start, Math.round(from + (p.b + o1) * FPS) + 1, (q) => 100 * between((t(q) - (p.b + o0)) / (o1 - o0), 0, 1));
  bendAnimated(l, 'blur', start, end, (q) => between(Math.abs(veloc(t(q))) / (190 * S), 0, 16));
  ALREADY_STRONG.add(l);
  return Math.round(from + p.readable * FPS);
}
