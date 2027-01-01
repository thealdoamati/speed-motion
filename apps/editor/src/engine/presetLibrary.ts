import type { MotionPreset, PresetCategory, PresetDelta } from '../types/motion';
import { clamp } from './interpolation';
import {
  ease70,
  easeCurve,
  hash,
  inBack,
  inQuart,
  outBack,
  outBounce,
  outQuart,
  outQuint,
  smooth,
  springOut,
} from './easing';

/**
 * Library of "fluid" presets (Mister Horse style): families per animated property
 * (position, scale, rotation, fade, blur, squash & stretch) with slow in/out easing.
 *
 * Principles applied (sources: animation principles / inertia):
 * - Slow in / slow out on ~all transitions: entrances decelerate (out), exits accelerate (in).
 * - Anticipation: a small pull back before the main action.
 * - Follow-through / overshoot: goes ~5–8% past and settles (soft back or damped spring).
 * - Squash & stretch preserving volume (scaleX ≈ 1/√scaleY).
 * - Arcs: X and Y axes with different easings create a curved path.
 * - Blur proportional to speed (gone on arrival), added to the layer's real motion blur.
 */

type P = Record<string, number | string>;
const n = (p: P, k: string, d: number) => Number(p[k] ?? d);
const u01 = (t: number) => clamp(t, 0, 1);
/** Fade that ends at `k` (fraction of the preset). */
const fadeIn = (t: number, k = 0.5) => smooth(u01(t / k));
const fadeOut = (t: number, k = 0.5) => 1 - smooth(u01((t - (1 - k)) / k));

const mk = (
  id: string,
  name: string,
  category: PresetCategory,
  description: string,
  defaultDuration: number,
  defaultParams: P,
  evaluate: (t: number, p: P) => PresetDelta,
): MotionPreset => ({ id, name, category, description, defaultDuration, defaultParams, evaluate });

type Dir = 'left' | 'right' | 'up' | 'down';
const DIRS: Array<{ id: Dir; label: string; pt: string; dx: number; dy: number }> = [
  { id: 'left', label: 'Left', pt: 'left', dx: -1, dy: 0 },
  { id: 'right', label: 'Right', pt: 'right', dx: 1, dy: 0 },
  { id: 'up', label: 'Up', pt: 'up', dx: 0, dy: -1 },
  { id: 'down', label: 'Down', pt: 'down', dx: 0, dy: 1 },
];

/** Stretch along the movement axis with volume preserved. */
const stretchAlong = (d: { dx: number; dy: number }, s: number): Pick<PresetDelta, 'scaleX' | 'scaleY'> =>
  d.dx !== 0
    ? { scaleX: 1 + s, scaleY: 1 / Math.sqrt(1 + s) }
    : { scaleY: 1 + s, scaleX: 1 / Math.sqrt(1 + s) };

const list: MotionPreset[] = [];

// ───────────────────────── ENTRANCES (by direction) ─────────────────────────
DIRS.forEach((d) => {
  list.push(
    mk(`glide-${d.id}`, `Glide ${d.label}`, 'Entrances', `Glides from ${d.pt} with a long deceleration (quint) and fade`, 20, { distance: 220, curve: 'quint-out' }, (t, p) => {
      const g = 1 - easeCurve(t, p.curve);
      return { x: d.dx * n(p, 'distance', 220) * g, y: d.dy * n(p, 'distance', 220) * g, opacity: fadeIn(t, 0.55) };
    }),
    mk(`blur-glide-${d.id}`, `Blur Glide ${d.label}`, 'Entrances', `Glides from ${d.pt} blurred and stretched, focusing on arrival`, 20, { distance: 260, blur: 18, stretch: 0.14, curve: 'quint-out' }, (t, p) => {
      const g = 1 - easeCurve(t, p.curve);
      return {
        x: d.dx * n(p, 'distance', 260) * g,
        y: d.dy * n(p, 'distance', 260) * g,
        blur: n(p, 'blur', 18) * g * g,
        ...stretchAlong(d, n(p, 'stretch', 0.14) * g),
        opacity: fadeIn(t, 0.45),
      };
    }),
    mk(`settle-${d.id}`, `Settle ${d.label}`, 'Entrances', `Arrives from ${d.pt}, overshoots a little and settles (follow-through)`, 24, { distance: 180, overshoot: 1.1 }, (t, p) => {
      const g = 1 - outBack(u01(t), n(p, 'overshoot', 1.1));
      return { x: d.dx * n(p, 'distance', 180) * g, y: d.dy * n(p, 'distance', 180) * g, opacity: fadeIn(t, 0.3) };
    }),
    mk(`whip-${d.id}`, `Whip ${d.label}`, 'Entrances', `Fast whip coming from ${d.pt} with stretch and blur`, 14, { distance: 700, blur: 26, stretch: 0.5, curve: 'expo-out' }, (t, p) => {
      const g = 1 - easeCurve(t, p.curve);
      return {
        x: d.dx * n(p, 'distance', 700) * g,
        y: d.dy * n(p, 'distance', 700) * g,
        blur: n(p, 'blur', 26) * g,
        ...stretchAlong(d, n(p, 'stretch', 0.5) * g),
        opacity: fadeIn(t, 0.25),
      };
    }),
    mk(`drift-${d.id}`, `Drift ${d.label}`, 'Entrances', `Short, elegant move from ${d.pt}, slow fade`, 26, { distance: 44, curve: 'quart-out' }, (t, p) => {
      const g = 1 - easeCurve(t, p.curve);
      return { x: d.dx * n(p, 'distance', 44) * g, y: d.dy * n(p, 'distance', 44) * g, opacity: fadeIn(t, 0.8) };
    }),
  );
});

// ───────────────────────── ENTRANCES (general) ─────────────────────────
list.push(
  mk('fade-cubic-in', 'Fade Cubic In', 'Entrances', 'Fade with cubic acceleration (starts slow)', 16, {}, (t) => ({ opacity: easeCurve(t, 'smooth-in') })),
  mk('fade-linear', 'Fade Linear', 'Entrances', 'Plain linear fade', 14, {}, (t) => ({ opacity: u01(t) })),
  mk('fade-soft', 'Soft Fade', 'Entrances', 'S-shaped fade (slow in / slow out)', 18, {}, (t) => ({ opacity: smooth(u01(t)) })),
  mk('blur-in', 'Blur In', 'Entrances', 'Focuses from blurred to sharp with a fade', 18, { blur: 24, curve: 'quart-out' }, (t, p) => {
    const g = 1 - easeCurve(t, p.curve);
    return { blur: n(p, 'blur', 24) * g, opacity: fadeIn(t, 0.6) };
  }),
  mk('blur-scale-in', 'Blur Scale In', 'Entrances', 'Arrives large and blurred and settles into focus', 20, { blur: 20, intensity: 1.25, curve: 'quart-out' }, (t, p) => {
    const g = 1 - easeCurve(t, p.curve);
    return { scale: 1 + (n(p, 'intensity', 1.25) - 1) * g, blur: n(p, 'blur', 20) * g, opacity: fadeIn(t, 0.5) };
  }),
  mk('zoom-up-in', 'Zoom Up', 'Entrances', 'Grows from 60% to 100% with strong deceleration', 18, { intensity: 0.6, curve: 'quint-out' }, (t, p) => {
    const e = easeCurve(t, p.curve);
    return { scale: n(p, 'intensity', 0.6) + (1 - n(p, 'intensity', 0.6)) * e, opacity: fadeIn(t, 0.4) };
  }),
  mk('rise-scale', 'Rise Scale', 'Entrances', 'Rises and grows slightly together', 22, { distance: 60, intensity: 0.9, curve: 'quart-out' }, (t, p) => {
    const e = easeCurve(t, p.curve);
    return { y: n(p, 'distance', 60) * (1 - e), scale: n(p, 'intensity', 0.9) + (1 - n(p, 'intensity', 0.9)) * e, opacity: fadeIn(t, 0.55) };
  }),
  mk('twist-in', 'Twist In', 'Entrances', 'Turns slightly (clockwise) while growing and focusing', 22, { degrees: 22, blur: 10, curve: 'quart-out' }, (t, p) => {
    const g = 1 - easeCurve(t, p.curve);
    return { rotation: -n(p, 'degrees', 22) * g, scale: 1 - 0.3 * g, blur: n(p, 'blur', 10) * g, opacity: fadeIn(t, 0.5) };
  }),
  mk('twist-in-ccw', 'Twist In CCW', 'Entrances', 'Turns slightly (counterclockwise) while growing and focusing', 22, { degrees: 22, blur: 10, curve: 'quart-out' }, (t, p) => {
    const g = 1 - easeCurve(t, p.curve);
    return { rotation: n(p, 'degrees', 22) * g, scale: 1 - 0.3 * g, blur: n(p, 'blur', 10) * g, opacity: fadeIn(t, 0.5) };
  }),
  mk('rotate-in-cw', 'Rotate In', 'Entrances', 'Half turn with soft deceleration', 26, { degrees: 180, curve: 'quart-out' }, (t, p) => {
    const g = 1 - easeCurve(t, p.curve);
    return { rotation: -n(p, 'degrees', 180) * g, scale: 1 - 0.5 * g, opacity: fadeIn(t, 0.4) };
  }),
  mk('unfold', 'Unfold', 'Entrances', 'Unfolds vertically (scaleY) with a slight rise', 22, { intensity: 0.15, curve: 'quart-out' }, (t, p) => {
    const e = easeCurve(t, p.curve);
    return { scaleY: n(p, 'intensity', 0.15) + (1 - n(p, 'intensity', 0.15)) * e, y: 24 * (1 - e), opacity: fadeIn(t, 0.4) };
  }),
  mk('stretch-in', 'Stretch In', 'Entrances', 'Horizontal stretch that shrinks to normal size', 18, { stretch: 0.7, blur: 12, curve: 'quart-out' }, (t, p) => {
    const g = 1 - easeCurve(t, p.curve);
    const s = n(p, 'stretch', 0.7) * g;
    return { scaleX: 1 + s, scaleY: 1 / Math.sqrt(1 + s), blur: n(p, 'blur', 12) * g, opacity: fadeIn(t, 0.35) };
  }),
  mk('flip-x', 'Flip X', 'Entrances', 'Flips horizontally (scaleX) with a soft overshoot', 20, { overshoot: 1.2 }, (t, p) => ({
    scaleX: Math.max(0, outBack(u01(t), n(p, 'overshoot', 1.2))),
    opacity: fadeIn(t, 0.25),
  })),
  mk('squash-land', 'Squash Land', 'Entrances', 'Falls with stretch and lands with a single damped squash', 26, { distance: 280, squash: 0.2 }, (t, p) => {
    const u = u01(t);
    const split = 0.55;
    const dist = n(p, 'distance', 280);
    if (u < split) {
      const f = u / split;
      return { y: -dist * (1 - f * f), scaleY: 1 + 0.12 * f, scaleX: 1 / Math.sqrt(1 + 0.12 * f), opacity: fadeIn(u, 0.15) };
    }
    const w = (u - split) / (1 - split);
    const s = Math.exp(-5 * w) * Math.cos(w * Math.PI * 2.5);
    const sq = n(p, 'squash', 0.2) * s;
    return { scaleY: 1 - sq, scaleX: 1 + sq * 0.6 };
  }),
  mk('spring-pop', 'Spring Pop', 'Entrances', 'Damped spring scale (physical, settles without excess)', 28, { damping: 0.45, cycles: 2.5 }, (t, p) => ({
    scale: Math.max(0, springOut(u01(t), n(p, 'damping', 0.45), n(p, 'cycles', 2.5))),
    opacity: fadeIn(t, 0.2),
  })),
  mk('spring-rise', 'Spring Rise', 'Entrances', 'Rises on a damped spring', 30, { distance: 120, damping: 0.5, cycles: 2 }, (t, p) => ({
    y: n(p, 'distance', 120) * (1 - springOut(u01(t), n(p, 'damping', 0.5), n(p, 'cycles', 2))),
    opacity: fadeIn(t, 0.25),
  })),
  mk('anticipate-pop', 'Anticipate Pop', 'Entrances', 'Shrinks (anticipation) and bursts to the final size with overshoot', 24, { amount: 0.12, overshoot: 1.5 }, (t, p) => {
    const u = u01(t);
    const k = 0.22;
    const s0 = 0.8;
    const low = s0 - n(p, 'amount', 0.12);
    const s = u < k ? s0 - (s0 - low) * smooth(u / k) : low + (1 - low) * outBack((u - k) / (1 - k), n(p, 'overshoot', 1.5));
    return { scale: Math.max(0, s), opacity: fadeIn(u, 0.25) };
  }),
  ...(['left', 'right'] as const).map((side) =>
    mk(`anticipate-slide-${side}`, `Anticipate Slide ${side === 'left' ? 'Left' : 'Right'}`, 'Entrances', 'Pulls back a little before shooting to the final position', 24, { distance: 300, amount: 0.12 }, (t, p) => {
      const u = u01(t);
      const k = 0.2;
      const a = n(p, 'amount', 0.12);
      const sgn = side === 'left' ? -1 : 1;
      const prog = u < k ? -a * smooth(u / k) : -a + (1 + a) * outQuart((u - k) / (1 - k));
      return { x: sgn * n(p, 'distance', 300) * (1 - prog), opacity: fadeIn(u, 0.35) };
    }),
  ),
  ...(['left', 'right'] as const).map((side) =>
    mk(`arc-in-${side}`, `Arc ${side === 'left' ? 'Left' : 'Right'}`, 'Entrances', 'Enters in an arc: X and Y with different easings draw a curve', 26, { distance: 260, lift: 140, curve: 'quint-out' }, (t, p) => {
      const sgn = side === 'left' ? -1 : 1;
      const u = u01(t);
      return {
        x: sgn * n(p, 'distance', 260) * (1 - easeCurve(u, p.curve)),
        y: n(p, 'lift', 140) * (1 - smooth(Math.pow(u, 0.85))),
        opacity: fadeIn(u, 0.45),
      };
    }),
  ),
);

// ───────────────────────── EXITS ─────────────────────────
DIRS.forEach((d) => {
  list.push(
    mk(`glide-out-${d.id}`, `Glide Out ${d.label}`, 'Exits', `Leaves to ${d.pt} accelerating (quart in) with a fade`, 18, { distance: 220 }, (t, p) => {
      const e = inQuart(u01(t));
      return { x: d.dx * n(p, 'distance', 220) * e, y: d.dy * n(p, 'distance', 220) * e, opacity: fadeOut(t, 0.55) };
    }),
    mk(`blur-glide-out-${d.id}`, `Blur Glide Out ${d.label}`, 'Exits', `Leaves to ${d.pt} blurring and stretching`, 18, { distance: 260, blur: 18, stretch: 0.14 }, (t, p) => {
      const e = inQuart(u01(t));
      return {
        x: d.dx * n(p, 'distance', 260) * e,
        y: d.dy * n(p, 'distance', 260) * e,
        blur: n(p, 'blur', 18) * e,
        ...stretchAlong(d, n(p, 'stretch', 0.14) * e),
        opacity: fadeOut(t, 0.5),
      };
    }),
  );
});
list.push(
  mk('fade-cubic-out', 'Fade Cubic Out', 'Exits', 'Fade with cubic acceleration at the end', 16, {}, (t) => ({ opacity: 1 - easeCurve(t, 'smooth-in') })),
  mk('blur-out', 'Blur Out', 'Exits', 'Blurs and vanishes', 18, { blur: 24 }, (t, p) => ({ blur: n(p, 'blur', 24) * inQuart(u01(t)), opacity: fadeOut(t, 0.6) })),
  mk('zoom-blur-out', 'Zoom Blur Out', 'Exits', 'Grows fast, blurs and disappears', 18, { intensity: 1.5, blur: 22 }, (t, p) => {
    const e = inQuart(u01(t));
    return { scale: 1 + (n(p, 'intensity', 1.5) - 1) * e, blur: n(p, 'blur', 22) * e, opacity: fadeOut(t, 0.5) };
  }),
  mk('shrink-fade', 'Shrink Fade', 'Exits', 'Shrinks softly to 70% and disappears', 16, { intensity: 0.7 }, (t, p) => {
    const e = inQuart(u01(t));
    return { scale: 1 - (1 - n(p, 'intensity', 0.7)) * e, opacity: fadeOut(t, 0.6) };
  }),
  mk('twist-out', 'Twist Out', 'Exits', 'Turns slightly and shrinks while blurring', 20, { degrees: 22, blur: 10 }, (t, p) => {
    const e = inQuart(u01(t));
    return { rotation: n(p, 'degrees', 22) * e, scale: 1 - 0.3 * e, blur: n(p, 'blur', 10) * e, opacity: fadeOut(t, 0.5) };
  }),
  mk('unfold-out', 'Fold Out', 'Exits', 'Folds vertically (scaleY) until gone', 18, { intensity: 0.1 }, (t, p) => {
    const e = inQuart(u01(t));
    return { scaleY: 1 - (1 - n(p, 'intensity', 0.1)) * e, y: -20 * e, opacity: fadeOut(t, 0.45) };
  }),
  mk('squash-out', 'Squash Out', 'Exits', 'Squashes and shoots upward', 22, { distance: 320, squash: 0.2 }, (t, p) => {
    const u = u01(t);
    const k = 0.28;
    if (u < k) {
      const s = n(p, 'squash', 0.2) * smooth(u / k);
      return { scaleY: 1 - s, scaleX: 1 + s * 0.6 };
    }
    const f = (u - k) / (1 - k);
    const e = inQuart(f);
    return { y: -n(p, 'distance', 320) * e, scaleY: 1 - 0.2 * (1 - f) + 0.2 * e, scaleX: 1 + 0.12 * (1 - f), opacity: fadeOut(f, 0.5) };
  }),
  mk('float-away', 'Float Away', 'Exits', 'Floats up turning slightly and fades slowly', 30, { distance: 90, degrees: 6 }, (t, p) => {
    const e = easeCurve(t, 'smooth-in-out');
    return { y: -n(p, 'distance', 90) * e, rotation: n(p, 'degrees', 6) * e, opacity: 1 - smooth(u01((t - 0.2) / 0.8)) };
  }),
  mk('spring-out', 'Spring Out', 'Exits', 'Swells a little (spring) and shrinks away', 22, { amount: 0.1 }, (t, p) => {
    const u = u01(t);
    const k = 0.3;
    const a = n(p, 'amount', 0.1);
    const s = u < k ? 1 + a * springOut(u / k, 0.5, 1) : (1 + a) * (1 - inQuart((u - k) / (1 - k)));
    return { scale: Math.max(0, s), opacity: fadeOut(u, 0.35) };
  }),
);

// ───────────────────────── EMPHASIS ─────────────────────────
list.push(
  mk('breathe', 'Breathe', 'Emphasis', 'Slow, continuous breathing in scale', 48, { amount: 0.04 }, (t, p) => ({ scale: 1 + n(p, 'amount', 0.04) * Math.sin(u01(t) * Math.PI * 2) })),
  mk('pop-emphasis', 'Pop Emphasis', 'Emphasis', 'Grows fast with overshoot and eases back', 20, { amount: 0.14 }, (t, p) => {
    const u = u01(t);
    const a = n(p, 'amount', 0.14);
    return { scale: 1 + a * (u < 0.3 ? outBack(u / 0.3, 1.8) : 1 - smooth((u - 0.3) / 0.7)) };
  }),
  mk('squash-bounce', 'Squash Bounce', 'Emphasis', 'Squashes and stretches twice, keeping volume', 22, { amount: 0.18, cycles: 2 }, (t, p) => {
    const u = u01(t);
    const s = n(p, 'amount', 0.18) * Math.sin(u * Math.PI * 2 * n(p, 'cycles', 2)) * (1 - u);
    return { scaleX: 1 + s, scaleY: 1 / (1 + s) };
  }),
  mk('wobble', 'Wobble', 'Emphasis', 'Damped rotational swing with slight scale', 26, { degrees: 7, cycles: 3 }, (t, p) => {
    const u = u01(t);
    const env = Math.exp(-4 * u) * (1 - Math.pow(u, 6));
    return { rotation: n(p, 'degrees', 7) * Math.sin(u * Math.PI * 2 * n(p, 'cycles', 3)) * env, scale: 1 + 0.04 * Math.sin(Math.PI * u) };
  }),
  mk('blur-pulse', 'Blur Pulse', 'Emphasis', 'Scale pulse with a blur that focuses back', 18, { amount: 0.08, blur: 8 }, (t, p) => {
    const w = Math.sin(Math.PI * u01(t));
    return { scale: 1 + n(p, 'amount', 0.08) * w, blur: n(p, 'blur', 8) * w };
  }),
  mk('jitter', 'Jitter', 'Emphasis', 'Short nervous shake that calms down', 16, { distance: 6 }, (t, p) => {
    const u = u01(t);
    const k = Math.floor(u * 18);
    const env = Math.sin(Math.PI * u);
    return { x: (hash(k) - 0.5) * 2 * n(p, 'distance', 6) * env, y: (hash(k + 40) - 0.5) * 2 * n(p, 'distance', 6) * env };
  }),
  mk('swing-soft', 'Soft Swing', 'Emphasis', 'Slow side to side sway', 40, { degrees: 4 }, (t, p) => ({ rotation: n(p, 'degrees', 4) * Math.sin(u01(t) * Math.PI * 2) })),
  mk('float-drift', 'Float Drift', 'Emphasis', 'Organic float (X and Y at different frequencies)', 72, { distance: 14 }, (t, p) => {
    const u = u01(t) * Math.PI * 2;
    return { x: n(p, 'distance', 14) * Math.sin(u), y: n(p, 'distance', 14) * 0.7 * (Math.sin(u * 2 + 1) - Math.sin(1)), rotation: 0.8 * Math.sin(u) };
  }),
  mk('stomp', 'Stomp', 'Emphasis', 'Sinks with a squash and returns with a slight overshoot', 18, { distance: 14, squash: 0.14 }, (t, p) => {
    const u = u01(t);
    const w = u < 0.3 ? smooth(u / 0.3) : 1 - springOut((u - 0.3) / 0.7, 0.5, 1.5);
    return { y: n(p, 'distance', 14) * w, scaleY: 1 - n(p, 'squash', 0.14) * w, scaleX: 1 + n(p, 'squash', 0.14) * 0.6 * w };
  }),
);

// ───────────────────────── TRANSITIONS (at the playhead) ─────────────────────────
(['x', 'y'] as const).forEach((axis) =>
  list.push(
    mk(`whip-pan-${axis}`, `Whip Pan ${axis.toUpperCase()}`, 'Transitions', `Fast sweep along the axis ${axis.toUpperCase()}: leaves blurred on one side and enters from the other`, 18, { distance: 900, blur: 30 }, (t, p) => {
      const u = u01(t);
      const dist = n(p, 'distance', 900);
      const first = u < 0.5;
      const f = first ? u / 0.5 : (u - 0.5) / 0.5;
      const pos = first ? -dist * f * f * f : dist * (1 - outQuint(f));
      const w = first ? f : 1 - f;
      const s = 0.45 * w;
      const out: PresetDelta = {
        blur: n(p, 'blur', 30) * w,
        opacity: first ? 1 - smooth(clamp((f - 0.6) / 0.4, 0, 1)) : smooth(clamp(f / 0.4, 0, 1)),
        ...(axis === 'x' ? { x: pos, scaleX: 1 + s, scaleY: 1 / Math.sqrt(1 + s) } : { y: pos, scaleY: 1 + s, scaleX: 1 / Math.sqrt(1 + s) }),
      };
      return out;
    }),
  ),
);
list.push(
  mk('zoom-through', 'Zoom Through', 'Transitions', 'Goes through the layer: strong zoom with blur, vanishes and reappears from behind', 22, { intensity: 2.2, blur: 24 }, (t, p) => {
    const u = u01(t);
    const big = n(p, 'intensity', 2.2);
    if (u < 0.5) {
      const f = inQuart(u / 0.5);
      return { scale: 1 + (big - 1) * f, blur: n(p, 'blur', 24) * f, opacity: 1 - smooth(clamp((f - 0.5) / 0.5, 0, 1)) };
    }
    const f = outQuart((u - 0.5) / 0.5);
    return { scale: 1 / big + (1 - 1 / big) * f, blur: n(p, 'blur', 24) * (1 - f), opacity: smooth(clamp(f / 0.5, 0, 1)) };
  }),
  mk('spin-blur', 'Spin Blur', 'Transitions', 'Full turn with blur at the peak, strong in-out easing', 24, { degrees: 360, blur: 14 }, (t, p) => {
    const e = easeCurve(t, 'quart-in-out');
    return { rotation: (n(p, 'degrees', 360) * e) % 360, blur: n(p, 'blur', 14) * Math.sin(Math.PI * u01(t)), scale: 1 - 0.12 * Math.sin(Math.PI * u01(t)) };
  }),
  mk('flash-cut', 'Flash Cut', 'Transitions', 'Quick flash with a micro zoom (impact cut)', 8, { amount: 0.06 }, (t, p) => {
    const w = Math.sin(Math.PI * u01(t));
    return { scale: 1 + n(p, 'amount', 0.06) * w, opacity: 1 - 0.85 * Math.pow(w, 3) };
  }),
  mk('glitch-blur', 'Glitch Blur', 'Transitions', 'Position jumps with blur and opacity cuts', 14, { distance: 28, blur: 6 }, (t, p) => {
    const u = u01(t);
    const k = Math.floor(u * 12);
    const env = Math.sin(Math.PI * u);
    return {
      x: (hash(k + 7) - 0.5) * 2 * n(p, 'distance', 28) * env,
      blur: hash(k + 21) > 0.5 ? n(p, 'blur', 6) * env : 0,
      scaleX: 1 + (hash(k + 61) - 0.5) * 0.3 * env,
      opacity: hash(k + 3) > 0.82 && env > 0.1 ? 0.3 : 1,
    };
  }),
);

// ───────────────────────── CAMERA ─────────────────────────
list.push(
  mk('push-out', 'Push Out', 'Camera', 'Soft camera pull back (starts zoomed and relaxes)', 30, { amount: 0.18, curve: 'expo-out' }, (t, p) => ({
    scale: 1 + n(p, 'amount', 0.18) * (1 - easeCurve(t, p.curve)),
  })),
  mk('pan-right', 'Pan Right', 'Camera', 'Horizontal tracking shot to the right', 36, { distance: 110, curve: 'smooth-in-out' }, (t, p) => ({
    x: n(p, 'distance', 110) * (0.5 - easeCurve(t, p.curve)),
  })),
  mk('pan-up', 'Pan Up', 'Camera', 'Vertical tracking shot upward', 36, { distance: 90, curve: 'smooth-in-out' }, (t, p) => ({
    y: n(p, 'distance', 90) * (0.5 - easeCurve(t, p.curve)),
  })),
  mk('pan-down', 'Pan Down', 'Camera', 'Vertical tracking shot downward', 36, { distance: 90, curve: 'smooth-in-out' }, (t, p) => ({
    y: -n(p, 'distance', 90) * (0.5 - easeCurve(t, p.curve)),
  })),
  mk('rack-focus', 'Rack Focus', 'Camera', 'Rack focus: from very blurred to sharp', 24, { blur: 18, curve: 'quart-out' }, (t, p) => ({
    blur: n(p, 'blur', 18) * (1 - easeCurve(t, p.curve)),
  })),
  mk('drift-cam', 'Drift Cam', 'Camera', 'Slow, organic handheld camera drift', 90, { distance: 26 }, (t, p) => {
    const u = u01(t);
    return { x: n(p, 'distance', 26) * (u - 0.5), y: n(p, 'distance', 26) * 0.4 * Math.sin(u * Math.PI * 2), scale: 1 + 0.03 * u, rotation: 0.6 * Math.sin(u * Math.PI * 2) };
  }),
);

// ───────────────────────── SCALE BOUNCE ─────────────────────────
/** Bounce spring: 0→1 going past and back, envelope (1-u)·e^(-decay·u) → ends exactly at 1. */
const bounceV = (t: number, decay: number, cycles: number) => {
  const u = u01(t);
  return 1 - Math.exp(-decay * u) * (1 - u) * Math.cos(2 * Math.PI * cycles * u);
};
/** Envelope starting at 1 and ending at 0 (emphasis pulses). */
const bounceEnv = (t: number, decay: number) => {
  const u = u01(t);
  return Math.exp(-decay * u) * (1 - u);
};

list.push(
  mk('scale-bounce', 'Scale Bounce', 'Entrances', 'Grows from 0 past its size and bounces until it settles (2 cycles)', 26, { decay: 5, cycles: 2 }, (t, p) => ({
    scale: Math.max(0, bounceV(t, n(p, 'decay', 5), n(p, 'cycles', 2))),
    opacity: fadeIn(t, 0.15),
  })),
  mk('scale-bounce-soft', 'Scale Bounce Soft', 'Entrances', 'Short soft bounce, 1 and a half cycles', 22, { decay: 6, cycles: 1.5 }, (t, p) => ({
    scale: Math.max(0, bounceV(t, n(p, 'decay', 6), n(p, 'cycles', 1.5))),
    opacity: fadeIn(t, 0.2),
  })),
  mk('scale-bounce-hard', 'Scale Bounce Big', 'Entrances', 'Strong long bounce, 3 cycles', 32, { decay: 3.5, cycles: 3 }, (t, p) => ({
    scale: Math.max(0, bounceV(t, n(p, 'decay', 3.5), n(p, 'cycles', 3))),
    opacity: fadeIn(t, 0.12),
  })),
  mk('scale-ball-bounce', 'Scale Ball Bounce', 'Entrances', 'Scale like a bouncing ball: rises to 100% and rebounds downward (never past its size)', 28, {}, (t) => ({
    scale: Math.max(0, outBounce(u01(t))),
    opacity: fadeIn(t, 0.12),
  })),
  mk('scale-bounce-x', 'Scale Bounce X', 'Entrances', 'Width bounces, height arrives fast (horizontal squash)', 26, { decay: 5, cycles: 2 }, (t, p) => ({
    scaleX: Math.max(0, bounceV(t, n(p, 'decay', 5), n(p, 'cycles', 2))),
    scaleY: smooth(u01(t / 0.4)),
    opacity: fadeIn(t, 0.15),
  })),
  mk('scale-bounce-y', 'Scale Bounce Y', 'Entrances', 'Height bounces, width arrives fast (vertical stretch)', 26, { decay: 5, cycles: 2 }, (t, p) => ({
    scaleY: Math.max(0, bounceV(t, n(p, 'decay', 5), n(p, 'cycles', 2))),
    scaleX: smooth(u01(t / 0.4)),
    opacity: fadeIn(t, 0.15),
  })),
  mk('scale-bounce-down', 'Scale Bounce Down', 'Entrances', 'Starts large and bounces to the final size', 26, { intensity: 1.6, decay: 5, cycles: 2 }, (t, p) => ({
    scale: 1 + (n(p, 'intensity', 1.6) - 1) * (1 - bounceV(t, n(p, 'decay', 5), n(p, 'cycles', 2))),
    opacity: fadeIn(t, 0.2),
  })),
  mk('scale-bounce-twist', 'Scale Bounce Twist', 'Entrances', 'Scale bounce with a slight turn that settles with it', 28, { degrees: 14, decay: 5, cycles: 2 }, (t, p) => {
    const v = bounceV(t, n(p, 'decay', 5), n(p, 'cycles', 2));
    return { scale: Math.max(0, v), rotation: -n(p, 'degrees', 14) * (1 - v), opacity: fadeIn(t, 0.15) };
  }),
  mk('scale-bounce-blur', 'Scale Bounce Blur', 'Entrances', 'Scale bounce that leaves the blur as it settles', 26, { blur: 16, decay: 5, cycles: 2 }, (t, p) => ({
    scale: Math.max(0, bounceV(t, n(p, 'decay', 5), n(p, 'cycles', 2))),
    blur: n(p, 'blur', 16) * Math.pow(1 - u01(t), 2),
    opacity: fadeIn(t, 0.2),
  })),
  mk('scale-bounce-squash', 'Scale Bounce Squash', 'Entrances', 'X and Y bounce in opposition (squash & stretch, volume preserved)', 28, { amount: 0.35, decay: 5, cycles: 2.5 }, (t, p) => {
    const g = u01(t);
    const s = n(p, 'amount', 0.35) * bounceEnv(g, n(p, 'decay', 5)) * Math.sin(2 * Math.PI * n(p, 'cycles', 2.5) * g);
    const e = outBack(u01(t / 0.5), 1.2);
    return { scale: Math.max(0, e), scaleX: 1 + s, scaleY: 1 / (1 + s), opacity: fadeIn(t, 0.15) };
  }),
  mk('scale-bounce-out', 'Scale Bounce Out', 'Exits', 'Swells a little (anticipation) and bounces inward until gone', 22, { amount: 0.18 }, (t, p) => {
    const u = u01(t);
    const k = 0.3;
    const a = 1 + n(p, 'amount', 0.18);
    const s = u < k ? 1 + (a - 1) * smooth(u / k) : a * (1 - inBack((u - k) / (1 - k)));
    return { scale: Math.max(0, s), opacity: fadeOut(u, 0.25) };
  }),
  mk('scale-bounce-emph', 'Scale Bounce Emphasis', 'Emphasis', 'Scale pulse that bounces and calms down', 26, { amount: 0.25, decay: 4, cycles: 2 }, (t, p) => ({
    scale: 1 + n(p, 'amount', 0.25) * bounceEnv(t, n(p, 'decay', 4)) * Math.sin(2 * Math.PI * n(p, 'cycles', 2) * u01(t)),
  })),
  mk('scale-hit', 'Scale Hit', 'Emphasis', 'Jumps larger at once and bounces back to normal', 24, { amount: 0.3, decay: 4, cycles: 2 }, (t, p) => ({
    scale: 1 + n(p, 'amount', 0.3) * bounceEnv(t, n(p, 'decay', 4)) * Math.cos(2 * Math.PI * n(p, 'cycles', 2) * u01(t)),
  })),
  mk('scale-bounce-jelly', 'Scale Jelly Bounce', 'Emphasis', 'Jelly: X and Y bounce in opposition keeping volume', 26, { amount: 0.3, decay: 4, cycles: 2.5 }, (t, p) => {
    const s = n(p, 'amount', 0.3) * bounceEnv(t, n(p, 'decay', 4)) * Math.sin(2 * Math.PI * n(p, 'cycles', 2.5) * u01(t));
    return { scaleX: 1 + s, scaleY: 1 / (1 + s) };
  }),
);

// ───────────────────────── CUT ON MOTION ─────────────────────────
// A single 70/70 movement split in half: the outgoing layer does the first half and is cut
// at peak speed; the incoming one does the second. With the same duration and distance, the hard cut
// disappears inside the movement.
/** Speed of the 70/70 curve at x, from 0 to 1 (1 = middle of the movement). */
const speed70 = (x: number) => {
  const slope = (v: number) => ease70(Math.min(1, v + 0.002)) - ease70(Math.max(0, v - 0.002));
  return slope(x) / slope(0.5);
};

DIRS.forEach((d) => {
  const params = { distance: 700, blur: 18 };
  const move = (p: P, offset: number, x: number): PresetDelta => ({
    x: d.dx * n(p, 'distance', 700) * offset,
    y: d.dy * n(p, 'distance', 700) * offset,
    blur: n(p, 'blur', 18) * speed70(x),
  });
  list.push(
    mk(`cut-${d.id}-out`, `Match Cut ${d.label} Out`, 'Exits', `Accelerates to ${d.pt} and cuts in the middle of the movement (pairs with Match Cut ${d.label} In)`, 12, params, (t, p) => {
      const x = u01(t) / 2;
      return move(p, ease70(x), x);
    }),
    mk(`cut-${d.id}-in`, `Match Cut ${d.label} In`, 'Entrances', `Continues the movement to ${d.pt} after the cut and decelerates`, 12, params, (t, p) => {
      const x = 0.5 + u01(t) / 2;
      return move(p, ease70(x) - 1, x);
    }),
  );
});

// on zoom the continuity is in logarithmic scale (same sense of speed on both sides)
const zoomCut = (p: P, offset: number, x: number): PresetDelta => ({
  scale: Math.exp(n(p, 'intensity', 1.4) * offset),
  blur: n(p, 'blur', 14) * speed70(x),
});
list.push(
  mk('cut-zoom-out', 'Match Cut Zoom Out', 'Exits', 'Dives inward and cuts in the middle of the zoom (pairs with Match Cut Zoom In)', 12, { intensity: 1.4, blur: 14 }, (t, p) => {
    const x = u01(t) / 2;
    return zoomCut(p, ease70(x), x);
  }),
  mk('cut-zoom-in', 'Match Cut Zoom In', 'Entrances', 'Continues the zoom after the cut and settles', 12, { intensity: 1.4, blur: 14 }, (t, p) => {
    const x = 0.5 + u01(t) / 2;
    return zoomCut(p, ease70(x) - 1, x);
  }),
  // focus change: the old subject blurs and recedes, the new one arrives from close and gains focus (both ends overlap)
  mk('cut-focus-out', 'Rack Focus Out', 'Exits', 'Blurs and recedes while fading (pairs with Rack Focus In)', 12, { intensity: 0.1, blur: 26 }, (t, p) => {
    const e = ease70(u01(t));
    return { scale: 1 - n(p, 'intensity', 0.1) * e, blur: n(p, 'blur', 26) * e, opacity: 1 - smooth(u01((u01(t) - 0.35) / 0.65)) };
  }),
  mk('cut-focus-in', 'Rack Focus In', 'Entrances', 'Arrives close and blurred and gains focus (pairs with Rack Focus Out)', 12, { intensity: 0.22, blur: 28 }, (t, p) => {
    const g = 1 - ease70(u01(t));
    return { scale: 1 + n(p, 'intensity', 0.22) * g, blur: n(p, 'blur', 28) * g, opacity: smooth(u01(u01(t) / 0.5)) };
  }),
);

export const PRO_PRESETS: MotionPreset[] = list;
