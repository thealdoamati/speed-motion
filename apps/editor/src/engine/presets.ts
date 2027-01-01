import type { Keyframe, Layer, MotionPreset } from '../types/motion';
import type { AnimatableProp } from '../types/motion';
import {
  clamp,
  createKeyframe,
  evaluateLayerTransform,
  evaluateWorldTransform,
} from './interpolation';
import { composeWithGroup, groupOf } from './groups';

function mergeKeyframes(existing: Keyframe[], incoming: Keyframe[], from: number, to: number): Keyframe[] {
  const kept = existing.filter((k) => k.frame < from || k.frame > to);
  return [...kept, ...incoming].sort((a, b) => a.frame - b.frame);
}

import { CURVE_OPTIONS, easeCurve, gauss, hash, inBack, inExpo, outBack, outBounce, outElastic, outExpo, smooth } from './easing';
import { PRO_PRESETS } from './presetLibrary';
export { CURVE_OPTIONS, easeCurve };

export const PARAM_LABELS: Record<string, string> = {
  distance: 'Distance',
  intensity: 'Intensity',
  overshoot: 'Overshoot',
  squash: 'Squash',
  stretch: 'Stretch',
  amount: 'Intensity',
  cycles: 'Cycles',
  decay: 'Damping',
  degrees: 'Degrees',
  curve: 'Curve',
  blur: 'Blur',
  lift: 'Lift',
  damping: 'Spring',
};

/** Entrances/exits/transitions/emphasis get slower and readable; camera keeps its pace. */
const DURATION_SCALE = 1.3;

const RAW_PRESETS: MotionPreset[] = [
  {
    id: 'fade-up',
    name: 'Fade Up',
    category: 'Entrances',
    description: 'Soft entrance with vertical movement and opacity',
    defaultDuration: 15,
    defaultParams: { distance: 36, curve: 'smooth-out' },
    evaluate: (t, params) => {
      const e = easeCurve(t, params.curve);
      const dist = Number(params.distance ?? 36);
      return { y: dist * (1 - e), opacity: e };
    },
  },
  {
    id: 'slide-left',
    name: 'Slide Left',
    category: 'Entrances',
    description: 'Decelerating horizontal slide from the right',
    defaultDuration: 14,
    defaultParams: { distance: 120, curve: 'smooth-out' },
    evaluate: (t, params) => {
      const e = easeCurve(t, params.curve);
      const dist = Number(params.distance ?? 120);
      return { x: dist * (1 - e), opacity: clamp(e * 1.4, 0, 1) };
    },
  },
  {
    id: 'soft-pop',
    name: 'Soft Pop',
    category: 'Entrances',
    description: 'Soft scale and clean focus',
    defaultDuration: 12,
    defaultParams: { intensity: 0.72, curve: 'smooth-out' },
    evaluate: (t, params) => {
      const e = easeCurve(t, params.curve);
      const minScale = Number(params.intensity ?? 0.72);
      return { scale: minScale + (1 - minScale) * e, opacity: clamp(e * 1.5, 0, 1) };
    },
  },
  {
    id: 'pulse',
    name: 'Pulse',
    category: 'Emphasis',
    description: 'Rhythmic breathing in scale to draw attention',
    defaultDuration: 16,
    defaultParams: { intensity: 0.12, curve: 'smooth-in-out' },
    evaluate: (t, params) => {
      const amp = Number(params.intensity ?? 0.12);
      return { scale: 1 + Math.sin(clamp(t, 0, 1) * Math.PI) * amp };
    },
  },
  {
    id: 'float',
    name: 'Float',
    category: 'Emphasis',
    description: 'Continuous low amplitude vertical oscillation',
    defaultDuration: 30,
    defaultParams: { distance: 18, curve: 'smooth-in-out' },
    evaluate: (t, params) => {
      const dist = Number(params.distance ?? 18);
      return { y: -Math.sin(clamp(t, 0, 1) * Math.PI) * dist };
    },
  },
  {
    id: 'tilt',
    name: 'Tilt',
    category: 'Emphasis',
    description: 'Short accent rotation with a damped return',
    defaultDuration: 18,
    defaultParams: { intensity: 10, curve: 'smooth-in-out' },
    evaluate: (t, params) => {
      const deg = Number(params.intensity ?? 10);
      return { rotation: Math.sin(clamp(t, 0, 1) * Math.PI * 2) * deg };
    },
  },
  {
    id: 'fade-down',
    name: 'Fade Down',
    category: 'Exits',
    description: 'Discreet exit moving down 28px to zero opacity',
    defaultDuration: 14,
    defaultParams: { distance: 28, curve: 'smooth-in' },
    evaluate: (t, params) => {
      const e = easeCurve(t, params.curve);
      const dist = Number(params.distance ?? 28);
      return { y: dist * e, opacity: 1 - e };
    },
  },
  {
    id: 'shrink',
    name: 'Shrink',
    category: 'Exits',
    description: 'Quick scale down and fade out',
    defaultDuration: 12,
    defaultParams: { intensity: 0.6, curve: 'smooth-in' },
    evaluate: (t, params) => {
      const e = easeCurve(t, params.curve);
      const targetScale = Number(params.intensity ?? 0.6);
      return { scale: 1 - (1 - targetScale) * e, opacity: 1 - e };
    },
  },
  {
    id: 'slow-zoom',
    name: 'Slow Zoom',
    category: 'Camera',
    description: 'Steady cinematic push in of 12%',
    defaultDuration: 36,
    defaultParams: { intensity: 0.12, curve: 'linear' },
    evaluate: (t, params) => {
      const e = easeCurve(t, params.curve);
      const gain = Number(params.intensity ?? 0.12);
      return { scale: 1 + gain * e };
    },
  },
  {
    id: 'side-pan',
    name: 'Pan Sideways',
    category: 'Camera',
    description: 'Soft horizontal tracking across the composition',
    defaultDuration: 30,
    defaultParams: { distance: 90, curve: 'smooth-in-out' },
    evaluate: (t, params) => {
      const e = easeCurve(t, params.curve);
      const dist = Number(params.distance ?? 90);
      return { x: -dist / 2 + dist * e };
    },
  },
  {
    id: 'spin-90',
    name: 'Turn 90°',
    category: 'Transitions',
    description: 'Precise quarter turn with easing',
    defaultDuration: 15,
    defaultParams: { intensity: 90, curve: 'smooth-in-out' },
    evaluate: (t, params) => {
      const e = easeCurve(t, params.curve);
      const deg = Number(params.intensity ?? 90);
      return { rotation: deg * e };
    },
  },
  {
    id: 'hard-cut',
    name: 'Hard Cut',
    category: 'Transitions',
    description: 'Instant step (Hold) switch with no interpolation',
    defaultDuration: 8,
    defaultParams: { curve: 'linear' },
    evaluate: (t) => ({ opacity: t < 1 ? 0 : 1 }),
  },
  // ---------- Advanced (bounce / squash & stretch / elastic) ----------
  {
    id: 'pop-bounce',
    name: 'Pop Bounce',
    category: 'Entrances',
    description: 'Scale with overshoot and soft return',
    defaultDuration: 18,
    defaultParams: { overshoot: 1.9, curve: 'back-out' },
    evaluate: (t, p) => {
      const e = p.curve === 'back-out' ? outBack(clamp(t, 0, 1), Number(p.overshoot ?? 1.9)) : easeCurve(t, p.curve);
      return { scale: Math.max(0, e), opacity: clamp(t * 6, 0, 1) };
    },
  },
  {
    id: 'drop-bounce',
    name: 'Drop Bounce',
    category: 'Entrances',
    description: 'Falls from above, bounces and squashes on each impact',
    defaultDuration: 30,
    defaultParams: { distance: 260, squash: 0.22 },
    evaluate: (t, p) => {
      const u = clamp(t, 0, 1);
      const dist = Number(p.distance ?? 260);
      const sq = Number(p.squash ?? 0.22);
      const h = 1 - outBounce(u);
      const impacts: Array<[number, number]> = [
        [0.3636, 1],
        [0.7273, 0.45],
        [0.9091, 0.18],
      ];
      const c = impacts.reduce((acc, [ti, a]) => acc + a * Math.exp(-Math.pow((u - ti) / 0.03, 2)), 0);
      return { y: -dist * h, scaleY: 1 - sq * c, scaleX: 1 + sq * 0.6 * c, opacity: clamp(u * 10, 0, 1) };
    },
  },
  {
    id: 'elastic-pop',
    name: 'Elastic Pop',
    category: 'Entrances',
    description: 'Elastic scale that oscillates until it settles',
    defaultDuration: 26,
    defaultParams: { curve: 'elastic-out' },
    evaluate: (t, p) => ({ scale: Math.max(0, easeCurve(t, p.curve)), opacity: clamp(t * 8, 0, 1) }),
  },
  {
    id: 'whip-in',
    name: 'Whip In',
    category: 'Entrances',
    description: 'Fast side entrance with a stretch',
    defaultDuration: 12,
    defaultParams: { distance: 420, stretch: 0.55, curve: 'expo-out' },
    evaluate: (t, p) => {
      const e = easeCurve(t, p.curve);
      const g = 1 - e;
      const st = Number(p.stretch ?? 0.55);
      return {
        x: Number(p.distance ?? 420) * g,
        scaleX: 1 + st * g,
        scaleY: 1 / Math.sqrt(1 + st * g),
        opacity: clamp(t * 6, 0, 1),
      };
    },
  },
  {
    id: 'jelly',
    name: 'Jelly',
    category: 'Emphasis',
    description: 'Oscillating squash and stretch, jelly effect',
    defaultDuration: 26,
    defaultParams: { amount: 0.25, cycles: 3, decay: 4 },
    evaluate: (t, p) => {
      const u = clamp(t, 0, 1);
      const s =
        Number(p.amount ?? 0.25) *
        Math.sin(u * Math.PI * 2 * Number(p.cycles ?? 3)) *
        Math.exp(-Number(p.decay ?? 4) * u) *
        (1 - Math.pow(u, 6));
      return { scaleX: 1 + s, scaleY: 1 - s };
    },
  },
  {
    id: 'heartbeat',
    name: 'Heartbeat',
    category: 'Emphasis',
    description: 'Two quick pulses, like a heartbeat',
    defaultDuration: 24,
    defaultParams: { amount: 0.18 },
    evaluate: (t, p) => {
      const u = clamp(t, 0, 1);
      if (u >= 1) return { scale: 1 };
      const pulse = (c: number) => Math.exp(-Math.pow((u - c) / 0.07, 2));
      return { scale: 1 + Number(p.amount ?? 0.18) * (pulse(0.2) + 0.7 * pulse(0.42)) };
    },
  },
  {
    id: 'wiggle',
    name: 'Wiggle',
    category: 'Emphasis',
    description: 'Rotational shake that calms down',
    defaultDuration: 20,
    defaultParams: { degrees: 8, cycles: 4 },
    evaluate: (t, p) => {
      const u = clamp(t, 0, 1);
      const env = Math.sin(Math.PI * u);
      return { rotation: Math.sin(u * Math.PI * 2 * Number(p.cycles ?? 4)) * Number(p.degrees ?? 8) * env };
    },
  },
  {
    id: 'rubber-band',
    name: 'Rubber Band',
    category: 'Emphasis',
    description: 'Stretches with anticipation and releases like a rubber band',
    defaultDuration: 30,
    defaultParams: { amount: 0.35 },
    evaluate: (t, p) => {
      const u = clamp(t, 0, 1);
      const g = u < 0.25 ? smooth(u / 0.25) : 1 - outElastic((u - 0.25) / 0.75);
      const a = Number(p.amount ?? 0.35);
      return { scaleX: 1 + a * g, scaleY: 1 - a * 0.5 * g };
    },
  },
  {
    id: 'pop-out',
    name: 'Pop Out',
    category: 'Exits',
    description: 'Anticipation (swells) and shrinks away',
    defaultDuration: 14,
    defaultParams: { amount: 0.15 },
    evaluate: (t, p) => {
      const u = clamp(t, 0, 1);
      const a = Number(p.amount ?? 0.15);
      const scale = u < 0.3 ? 1 + a * smooth(u / 0.3) : (1 + a) * (1 - Math.pow((u - 0.3) / 0.7, 3));
      return { scale: Math.max(0, scale), opacity: u > 0.7 ? 1 - (u - 0.7) / 0.3 : 1 };
    },
  },
  {
    id: 'whip-out',
    name: 'Whip Out',
    category: 'Exits',
    description: 'Leaves fast to the side with a stretch',
    defaultDuration: 10,
    defaultParams: { distance: 420, stretch: 0.55 },
    evaluate: (t, p) => {
      const e = inExpo(clamp(t, 0, 1));
      const st = Number(p.stretch ?? 0.55);
      return {
        x: -Number(p.distance ?? 420) * e,
        scaleX: 1 + st * e,
        scaleY: 1 / Math.sqrt(1 + st * e),
        opacity: t > 0.7 ? 1 - (t - 0.7) / 0.3 : 1,
      };
    },
  },
  {
    id: 'slam',
    name: 'Slam',
    category: 'Transitions',
    description: 'Drops large with impact and a slight vibration',
    defaultDuration: 14,
    defaultParams: { amount: 1.2, squash: 0.12 },
    evaluate: (t, p) => {
      const u = clamp(t, 0, 1);
      const e = outExpo(u);
      const big = Number(p.amount ?? 1.2);
      const w = u > 0.55 ? Math.sin(((u - 0.55) / 0.45) * Math.PI) : 0;
      const sq = Number(p.squash ?? 0.12) * w;
      return { scaleX: (1 + big * (1 - e)) * (1 + sq), scaleY: (1 + big * (1 - e)) * (1 - sq), opacity: clamp(u * 8, 0, 1) };
    },
  },
  {
    id: 'spin-in',
    name: 'Spin In',
    category: 'Transitions',
    description: 'Spins in with a scale overshoot',
    defaultDuration: 22,
    defaultParams: { degrees: 360, curve: 'back-out' },
    evaluate: (t, p) => {
      const e = easeCurve(t, p.curve);
      return { rotation: -Number(p.degrees ?? 360) * (1 - e), scale: Math.max(0, e), opacity: clamp(t * 6, 0, 1) };
    },
  },
  // ---------- Pack 2 ----------
  {
    id: 'swing-in',
    name: 'Swing In',
    category: 'Entrances',
    description: 'Swings like a pendulum until it settles',
    defaultDuration: 28,
    defaultParams: { degrees: 40, cycles: 2.5, decay: 4 },
    evaluate: (t, p) => {
      const u = clamp(t, 0, 1);
      return {
        rotation:
          Number(p.degrees ?? 40) * Math.cos(u * Math.PI * 2 * Number(p.cycles ?? 2.5)) * Math.exp(-Number(p.decay ?? 4) * u) * (1 - Math.pow(u, 6)),
        opacity: clamp(u * 8, 0, 1),
      };
    },
  },
  {
    id: 'flip-up',
    name: 'Flip Up',
    category: 'Entrances',
    description: 'Flips upright (scale Y) with overshoot',
    defaultDuration: 20,
    defaultParams: { overshoot: 1.7 },
    evaluate: (t, p) => ({ scaleY: Math.max(0, outBack(clamp(t, 0, 1), Number(p.overshoot ?? 1.7))), opacity: clamp(t * 8, 0, 1) }),
  },
  {
    id: 'rise-overshoot',
    name: 'Rise Overshoot',
    category: 'Entrances',
    description: 'Rises past the spot and settles',
    defaultDuration: 20,
    defaultParams: { distance: 120, overshoot: 2.2 },
    evaluate: (t, p) => ({
      y: Number(p.distance ?? 120) * (1 - outBack(clamp(t, 0, 1), Number(p.overshoot ?? 2.2))),
      opacity: clamp(t * 7, 0, 1),
    }),
  },
  {
    id: 'slide-bounce',
    name: 'Slide Bounce',
    category: 'Entrances',
    description: 'Slides from the side and bounces on arrival',
    defaultDuration: 28,
    defaultParams: { distance: 360 },
    evaluate: (t, p) => ({ x: Number(p.distance ?? 360) * (1 - outBounce(clamp(t, 0, 1))), opacity: clamp(t * 10, 0, 1) }),
  },
  {
    id: 'tilt-in',
    name: 'Tilt In',
    category: 'Entrances',
    description: 'Enters tilted and rises with overshoot',
    defaultDuration: 22,
    defaultParams: { degrees: 18, distance: 80 },
    evaluate: (t, p) => {
      const g = 1 - outBack(clamp(t, 0, 1), 1.9);
      return { rotation: -Number(p.degrees ?? 18) * g, y: Number(p.distance ?? 80) * g, opacity: clamp(t * 7, 0, 1) };
    },
  },
  {
    id: 'shake',
    name: 'Shake',
    category: 'Emphasis',
    description: 'Horizontal shake that damps out',
    defaultDuration: 18,
    defaultParams: { distance: 18, cycles: 6, decay: 3 },
    evaluate: (t, p) => {
      const u = clamp(t, 0, 1);
      return { x: Number(p.distance ?? 18) * Math.sin(u * Math.PI * 2 * Number(p.cycles ?? 6)) * Math.exp(-Number(p.decay ?? 3) * u) * (1 - Math.pow(u, 6)) };
    },
  },
  {
    id: 'hop',
    name: 'Hop',
    category: 'Emphasis',
    description: 'Little hop with a squash on takeoff and landing',
    defaultDuration: 20,
    defaultParams: { distance: 60, squash: 0.2 },
    evaluate: (t, p) => {
      const u = clamp(t, 0, 1);
      const sq = Number(p.squash ?? 0.2);
      const a = u < 0.15 ? Math.sin((Math.PI * u) / 0.15) : 0;
      const b = u > 0.85 ? Math.sin((Math.PI * (u - 0.85)) / 0.15) : 0;
      const c = sq * (a + b);
      const air = 0.1 * Math.sin(Math.PI * u);
      return { y: -Number(p.distance ?? 60) * 4 * u * (1 - u), scaleY: 1 - c + air, scaleX: 1 + c * 0.6 - air * 0.5 };
    },
  },
  {
    id: 'pendulum',
    name: 'Pendulum',
    category: 'Emphasis',
    description: 'Swings like a pendulum and damps',
    defaultDuration: 36,
    defaultParams: { degrees: 20, cycles: 2, decay: 3 },
    evaluate: (t, p) => {
      const u = clamp(t, 0, 1);
      return { rotation: Number(p.degrees ?? 20) * Math.cos(u * Math.PI * 2 * Number(p.cycles ?? 2)) * Math.exp(-Number(p.decay ?? 3) * u) * (1 - Math.pow(u, 6)) };
    },
  },
  {
    id: 'tada',
    name: 'Tada',
    category: 'Emphasis',
    description: 'Shrinks, grows and wobbles, tada style',
    defaultDuration: 28,
    defaultParams: { amount: 0.12, degrees: 4 },
    evaluate: (t, p) => {
      const u = clamp(t, 0, 1);
      const k = 1 - Math.pow(u, 8);
      const a = Number(p.amount ?? 0.12);
      return {
        scale: 1 + (-a * 0.85 * gauss(u, 0.08, 0.06) + a * gauss(u, 0.5, 0.25)) * k,
        rotation: Number(p.degrees ?? 4) * Math.sin(u * Math.PI * 2 * 5) * Math.sin(Math.PI * u),
      };
    },
  },
  {
    id: 'flash',
    name: 'Flash',
    category: 'Emphasis',
    description: 'Flashes the opacity',
    defaultDuration: 14,
    defaultParams: { cycles: 3, amount: 0.8 },
    evaluate: (t, p) => {
      const u = clamp(t, 0, 1);
      const w = 0.5 + 0.5 * Math.cos(u * Math.PI * 2 * Math.round(Number(p.cycles ?? 3)));
      return { opacity: 1 - Number(p.amount ?? 0.8) * (1 - w) };
    },
  },
  {
    id: 'glitch',
    name: 'Glitch',
    category: 'Emphasis',
    description: 'Fast random jumps and cuts',
    defaultDuration: 14,
    defaultParams: { distance: 22 },
    evaluate: (t, p) => {
      const u = clamp(t, 0, 1);
      const env = Math.sin(Math.PI * u);
      const k = Math.floor(u * 14);
      return {
        x: (hash(k) - 0.5) * 2 * Number(p.distance ?? 22) * env,
        scaleX: 1 + (hash(k + 50) - 0.5) * 0.25 * env,
        opacity: hash(k + 99) > 0.78 && env > 0.1 ? 0.35 : 1,
      };
    },
  },
  {
    id: 'drop-out',
    name: 'Drop Out',
    category: 'Exits',
    description: 'Rises a little and plunges (anticipation)',
    defaultDuration: 18,
    defaultParams: { distance: 300 },
    evaluate: (t, p) => {
      const u = clamp(t, 0, 1);
      return { y: Number(p.distance ?? 300) * inBack(u, 2.2), opacity: u > 0.75 ? 1 - (u - 0.75) / 0.25 : 1 };
    },
  },
  {
    id: 'spin-out',
    name: 'Spin Out',
    category: 'Exits',
    description: 'Spins and shrinks until gone',
    defaultDuration: 20,
    defaultParams: { degrees: 270 },
    evaluate: (t, p) => {
      const u = clamp(t, 0, 1);
      return { rotation: Number(p.degrees ?? 270) * inBack(u), scale: Math.max(0, 1 - Math.pow(u, 3)), opacity: u > 0.8 ? 1 - (u - 0.8) / 0.2 : 1 };
    },
  },
  {
    id: 'slide-back-out',
    name: 'Slide Back Out',
    category: 'Exits',
    description: 'Pulls back before shooting out',
    defaultDuration: 16,
    defaultParams: { distance: 420 },
    evaluate: (t, p) => {
      const u = clamp(t, 0, 1);
      return { x: -Number(p.distance ?? 420) * inBack(u, 2.4), opacity: u > 0.8 ? 1 - (u - 0.8) / 0.2 : 1 };
    },
  },
  {
    id: 'zoom-punch',
    name: 'Zoom Punch',
    category: 'Transitions',
    description: 'Quick zoom punch that returns to normal',
    defaultDuration: 10,
    defaultParams: { amount: 0.35 },
    evaluate: (t, p) => {
      const u = clamp(t, 0, 1);
      const g = u < 0.25 ? smooth(u / 0.25) : 1 - smooth((u - 0.25) / 0.75);
      return { scale: 1 + Number(p.amount ?? 0.35) * g };
    },
  },
  {
    id: 'push-in',
    name: 'Push In',
    category: 'Camera',
    description: 'Fast push in that decelerates (expo)',
    defaultDuration: 30,
    defaultParams: { amount: 0.18, curve: 'expo-out' },
    evaluate: (t, p) => ({ scale: 1 + Number(p.amount ?? 0.18) * easeCurve(t, p.curve) }),
  },
  {
    id: 'camera-shake',
    name: 'Camera Shake',
    category: 'Camera',
    description: 'Camera shake that decays',
    defaultDuration: 16,
    defaultParams: { distance: 16 },
    evaluate: (t, p) => {
      const u = clamp(t, 0, 1);
      const k = Math.floor(u * 24);
      const env = Math.pow(1 - u, 1.5);
      const d = Number(p.distance ?? 16);
      return { x: (hash(k) - 0.5) * 2 * d * env, y: (hash(k + 31) - 0.5) * 2 * d * env, rotation: (hash(k + 77) - 0.5) * 2 * env };
    },
  },
  {
    id: 'dutch-tilt',
    name: 'Dutch Tilt',
    category: 'Camera',
    description: 'Tilts the camera slowly with a slight zoom',
    defaultDuration: 36,
    defaultParams: { degrees: 6, curve: 'smooth-in-out' },
    evaluate: (t, p) => {
      const e = easeCurve(t, p.curve);
      return { rotation: Number(p.degrees ?? 6) * e, scale: 1 + 0.05 * e };
    },
  },
];

export const MOTION_PRESETS: MotionPreset[] = [...RAW_PRESETS, ...PRO_PRESETS].map((p) =>
  p.category === 'Camera'
    ? p
    : { ...p, defaultDuration: Math.max(10, Math.round(p.defaultDuration * DURATION_SCALE)) },
);

/** Preset ids used before the code moved to English. Saved projects still carry them. */
const OLD_PRESET_IDS: Record<string, string> = {
  'pop-suave': 'soft-pop',
  'pulso': 'pulse',
  'flutuar': 'float',
  'inclinacao': 'tilt',
  'encolher': 'shrink',
  'zoom-lento': 'slow-zoom',
  'pan-lateral': 'side-pan',
  'giro-90': 'spin-90',
  'corte-hold': 'hard-cut',
};

const currentId = (id: string): string => OLD_PRESET_IDS[id] ?? id.replace(/^corte-foco-/, 'cut-focus-').replace(/^corte-/, 'cut-');

export function upgradePresetIds(layers: Layer[]): Layer[] {
  return layers.map((layer) =>
    layer.presetBlocks?.some((b) => currentId(b.presetId) !== b.presetId)
      ? { ...layer, presetBlocks: layer.presetBlocks.map((b) => ({ ...b, presetId: currentId(b.presetId) })) }
      : layer,
  );
}

/** 'io' = entrances/exits (replace each other); 'fx' = emphasis, camera, transitions (independent). */
export function presetGroup(presetId: string): 'io' | 'fx' {
  const cat = MOTION_PRESETS.find((p) => p.id === presetId)?.category;
  return cat === 'Entrances' || cat === 'Exits' ? 'io' : 'fx';
}

/**
 * Bakes a preset block into keyframes by sampling evaluate() every frame, using the
 * block's own params/duration (so the baked result matches what the block shows).
 */
export function bakePreset(
  preset: MotionPreset,
  block: { start: number; duration: number; reverse?: boolean; params: Record<string, number | string> },
  layer: Layer,
  fps: number,
): Partial<Record<AnimatableProp, Keyframe[]>> {
  const out: Partial<Record<AnimatableProp, Keyframe[]>> = {};
  const from = block.start;
  const to = block.start + block.duration;
  const push = (prop: AnimatableProp, f: number, v: number) => {
    (out[prop] ??= []).push(createKeyframe(f, v, 'linear'));
  };
  for (let f = from; f <= to; f++) {
    const t = (f - from) / Math.max(1, block.duration);
    const d = preset.evaluate(block.reverse ? 1 - t : t, { ...preset.defaultParams, ...block.params });
    const cur = evaluateLayerTransform(layer, f, fps);
    if (d.x !== undefined) push('positionX', f, cur.positionX + d.x);
    if (d.y !== undefined) push('positionY', f, cur.positionY + d.y);
    if (d.rotation !== undefined) push('rotation', f, cur.rotation + d.rotation);
    if (d.scale !== undefined || d.scaleX !== undefined) {
      push('scaleX', f, cur.scaleX * (d.scale ?? 1) * (d.scaleX ?? 1));
    }
    if (d.scale !== undefined || d.scaleY !== undefined) {
      push('scaleY', f, cur.scaleY * (d.scale ?? 1) * (d.scaleY ?? 1));
    }
    if (d.opacity !== undefined) push('opacity', f, cur.opacity * d.opacity);
  }
  (Object.keys(out) as AnimatableProp[]).forEach((prop) => {
    out[prop] = mergeKeyframes(layer.keyframes[prop] ?? [], out[prop]!, from, to);
  });
  return out;
}

/**
 * Evaluates layer transform including non-destructive presetBlocks on top of keyframes.
 * x, y, rotation SUM; scale and opacity MULTIPLY.
 */
export function evaluateLayerWithPresets(
  layer: Layer,
  allLayers: Layer[],
  frame: number,
  fps = 30,
): ReturnType<typeof evaluateWorldTransform> & { blur?: number } {
  // group member: evaluates in group space and composes with the group (with its presets)
  const group = groupOf(layer, allLayers);
  if (group) {
    const own = evaluateLayerWithPresets({ ...layer, parentId: null }, allLayers, frame, fps);
    return composeWithGroup(own, evaluateLayerWithPresets(group, allLayers, frame, fps));
  }
  const tr = evaluateWorldTransform(layer, allLayers, frame, fps);
  const blocks = layer.presetBlocks ?? [];
  if (blocks.length === 0) return tr;

  /** `blur` = blur (px) added by presets; on top of the layer motion blur. */
  const out: typeof tr & { blur?: number } = { ...tr };
  blocks.forEach((block) => {
    const preset = MOTION_PRESETS.find((p) => p.id === block.presetId);
    if (!preset) return;
    const t =
      frame < block.start
        ? 0
        : frame >= block.start + block.duration
          ? 1
          : (frame - block.start) / Math.max(1, block.duration);
    const delta = preset.evaluate(block.reverse ? 1 - t : t, { ...preset.defaultParams, ...(block.params ?? {}) });
    if (delta.x) out.positionX += delta.x;
    if (delta.y) out.positionY += delta.y;
    if (delta.rotation) out.rotation += delta.rotation;
    if (delta.scale !== undefined) {
      out.scaleX *= delta.scale;
      out.scaleY *= delta.scale;
    }
    if (delta.scaleX !== undefined) out.scaleX *= delta.scaleX;
    if (delta.scaleY !== undefined) out.scaleY *= delta.scaleY;
    if (delta.opacity !== undefined) {
      out.opacity *= delta.opacity;
    }
    if (delta.blur) out.blur = (out.blur ?? 0) + delta.blur;
  });
  return out;
}

/** Default start frame for a new preset block: entrances at layer start, exits at layer end, else playhead. */
export function defaultPresetStart(preset: MotionPreset, layer: Layer, currentFrame: number): number {
  if (preset.category === 'Entrances') return layer.startFrame;
  if (preset.category === 'Exits') {
    return Math.max(layer.startFrame, layer.endFrame - preset.defaultDuration);
  }
  return currentFrame;
}

/**
 * Motion blur follows the layer switch (like After Effects). While preset blocks cover the
 * frame and all of them opted out of blur, it is skipped.
 */
export function isMotionBlurActive(layer: Layer, frame: number): boolean {
  if (!layer.motionBlur) return false;
  const covering = (layer.presetBlocks ?? []).filter(
    (b) => frame >= b.start - 1 && frame <= b.start + b.duration + 1,
  );
  return covering.length === 0 || covering.some((b) => b.motionBlur !== false);
}

export type PresetApplyMode = 'auto' | 'in' | 'out' | 'both';

/** Natural direction of a preset, from its category (null = neutral, e.g. emphasis/camera). */
function naturalDirection(preset: MotionPreset): 'in' | 'out' | null {
  if (preset.category === 'Entrances') return 'in';
  if (preset.category === 'Exits') return 'out';
  return null;
}

/**
 * Where/how to place a preset on a layer for the chosen mode.
 * Entrance presets used as exit (and vice versa) are played in reverse.
 */
export function presetPlacements(
  preset: MotionPreset,
  layer: Layer,
  mode: PresetApplyMode,
  currentFrame: number,
): Array<{ start: number; reverse: boolean }> {
  const nat = naturalDirection(preset);
  // Emphasis/camera/transitions are neither entrance nor exit: always at the playhead, ignoring the mode
  if (presetGroup(preset.id) === 'fx') return [{ start: currentFrame, reverse: false }];
  const inStart = layer.startFrame;
  const outStart = Math.max(layer.startFrame, layer.endFrame - preset.defaultDuration);
  switch (mode) {
    case 'in':
      return [{ start: inStart, reverse: nat === 'out' }];
    case 'out':
      return [{ start: outStart, reverse: nat === 'in' }];
    case 'both':
      return nat === null
        ? [
            { start: inStart, reverse: false },
            { start: outStart, reverse: false },
          ]
        : [
            { start: inStart, reverse: nat === 'out' },
            { start: outStart, reverse: nat === 'in' },
          ];
    default:
      return [{ start: defaultPresetStart(preset, layer, currentFrame), reverse: false }];
  }
}
