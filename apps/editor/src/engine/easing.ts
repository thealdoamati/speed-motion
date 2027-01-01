import { clamp, solveBezierX } from './interpolation';

// ---- Easing curves (t in [0,1] -> progress, may overshoot) ----
export const outBack = (t: number, s = 1.70158) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2);
export const inBack = (t: number, s = 1.70158) => (s + 1) * t * t * t - s * t * t;
export const outBounce = (t: number) => {
  const n = 7.5625;
  const d = 2.75;
  if (t < 1 / d) return n * t * t;
  if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
  if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
  return n * (t -= 2.625 / d) * t + 0.984375;
};
export const outElastic = (t: number, period = 0.35) =>
  t <= 0 ? 0 : t >= 1 ? 1 : Math.pow(2, -10 * t) * Math.sin(((t - period / 4) * (2 * Math.PI)) / period) + 1;
export const outExpo = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
export const inExpo = (t: number) => (t <= 0 ? 0 : Math.pow(2, 10 * t - 10));
export const smooth = (t: number) => {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
};

export const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
export const gauss = (u: number, c: number, w: number) => Math.exp(-Math.pow((u - c) / w, 2));

/** Speed graph 70%/70% do After Effects: cubic-bezier(0.7, 0, 0.3, 1). */
export const ease70 = (t: number) => {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const s = solveBezierX(t, 0.7, 0.3);
  return s * s * (3 - 2 * s);
};

export const CURVE_OPTIONS = [
  'smooth-70',
  'smooth-out',
  'smooth-in',
  'smooth-in-out',
  'linear',
  'back-out',
  'back-in',
  'bounce-out',
  'elastic-out',
  'expo-out',
  'expo-in',
  'quart-out',
  'quart-in',
  'quart-in-out',
  'quint-out',
  'expo-in-out',
  'circ-out',
  'soft-back-out',
  'spring',
] as const;


/** Step response of a damped spring (ζ = damping, cycles = oscillations until settling). */
export const springOut = (t: number, zeta = 0.45, cycles = 2.5) => {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const wd = cycles * 2 * Math.PI;
  const root = Math.sqrt(1 - zeta * zeta);
  const w0 = wd / root;
  return 1 - Math.exp(-zeta * w0 * t) * (Math.cos(wd * t) + (zeta / root) * Math.sin(wd * t));
};
export const outQuart = (t: number) => 1 - Math.pow(1 - t, 4);
export const outQuint = (t: number) => 1 - Math.pow(1 - t, 5);
export const inQuart = (t: number) => t * t * t * t;

export function easeCurve(t: number, curve: string | number = 'smooth-out'): number {
  const u = clamp(t, 0, 1);
  switch (curve) {
    case 'smooth-70':
      return ease70(u);
    case 'linear':
      return u;
    case 'smooth-in':
      return u * u * u;
    case 'smooth-in-out':
      return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
    case 'back-out':
      return outBack(u);
    case 'back-in':
      return inBack(u);
    case 'bounce-out':
      return outBounce(u);
    case 'elastic-out':
      return outElastic(u);
    case 'expo-out':
      return outExpo(u);
    case 'expo-in':
      return inExpo(u);
    case 'quart-out':
      return outQuart(u);
    case 'quart-in':
      return inQuart(u);
    case 'quart-in-out':
      return u < 0.5 ? 8 * u * u * u * u : 1 - Math.pow(-2 * u + 2, 4) / 2;
    case 'quint-out':
      return outQuint(u);
    case 'expo-in-out':
      return u <= 0 ? 0 : u >= 1 ? 1 : u < 0.5 ? Math.pow(2, 20 * u - 10) / 2 : (2 - Math.pow(2, -20 * u + 10)) / 2;
    case 'circ-out':
      return Math.sqrt(1 - Math.pow(u - 1, 2));
    case 'soft-back-out':
      return outBack(u, 1.0);
    case 'spring':
      return springOut(u);
    default:
      return 1 - Math.pow(1 - u, 3); // smooth-out
  }
}

