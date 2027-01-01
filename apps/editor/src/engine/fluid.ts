import type { FluidConfig, GradientStop, Paint } from '../types/motion';
import { parseColor } from './color';

/**
 * Fluid background: an organic gradient that moves by itself. Drawn in a shader (WebGL2) from
 * only the configuration and the time in seconds, so the same frame always comes out identical and
 * preview and export use exactly the same code.
 */

export const MAX_FLUID_COLORS = 6;

/** Longest side (px) of the drawn texture; the rest is upscaled (the drawing has no fine detail). */
const MAX_SIDE = 960;

const stops = (...colors: string[]): GradientStop[] =>
  colors.map((color, i) => ({ pos: i / (colors.length - 1), color, opacity: 100 }));

export const FLUID_PALETTES: { id: string; label: string; stops: GradientStop[] }[] = [
  { id: 'ceu', label: 'Sky', stops: stops('#0B4C86', '#2C7BB4', '#8FBBCB', '#E6E4DD') },
  { id: 'field', label: 'Field', stops: stops('#12702E', '#68AA62', '#C6CFD8', '#8F8DC9') },
  { id: 'pink', label: 'Pink', stops: stops('#1B060F', '#8E1B54', '#D0729C', '#E2D3CD') },
  { id: 'grafite', label: 'Graphite', stops: stops('#0D0D0F', '#222227', '#4A4A52', '#85858D') },
];

export function defaultFluid(): FluidConfig {
  return { speed: 35, scale: 100, stretch: 55, seed: 1 };
}

export interface FluidUniforms {
  /** drawing time (already multiplied by speed) */
  time: number;
  /** shape sides divided by the longest side */
  aspect: [number, number];
  angle: number;
  zoom: number;
  stretch: number;
  seed: number;
  colors: [number, number, number, number][];
  positions: number[];
}

export function fluidUniforms(paint: Paint, w: number, h: number, seconds: number): FluidUniforms {
  const f = paint.fluid ?? defaultFluid();
  const list = [...(paint.stops.length >= 2 ? paint.stops : FLUID_PALETTES[0].stops)]
    .sort((a, b) => a.pos - b.pos)
    .slice(0, MAX_FLUID_COLORS);
  const side = Math.max(w, h, 1);
  return {
    time: seconds * (f.speed / 100) * 0.6,
    aspect: [w / side, h / side],
    angle: (paint.angle * Math.PI) / 180,
    zoom: 100 / f.scale,
    stretch: f.stretch / 100,
    seed: f.seed,
    colors: list.map((s) => {
      const [r, g, b, a] = parseColor(s.color);
      return [r / 255, g / 255, b / 255, a * ((s.opacity ?? 100) / 100)];
    }),
    positions: list.map((s) => s.pos),
  };
}

const VERTEX = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
precision highp int;

uniform vec2 uSize;
uniform vec2 uAspect;
uniform float uTime;
uniform float uAngle;
uniform float uZoom;
uniform float uStretch;
uniform float uSeed;
uniform vec4 uColors[${MAX_FLUID_COLORS}];
uniform float uPositions[${MAX_FLUID_COLORS}];
uniform int uCount;
out vec4 outColor;

// 3D noise from an integer hash: identical on any graphics card
float hash(ivec3 c) {
  uvec3 q = uvec3(c) * uvec3(1597334673u, 3812015801u, 2798796415u);
  uint n = (q.x ^ q.y ^ q.z) * 1597334673u;
  return float(n >> 8u) / 16777215.0;
}

float noise(vec3 p) {
  ivec3 i = ivec3(floor(p));
  vec3 f = fract(p);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = mix(hash(i), hash(i + ivec3(1, 0, 0)), u.x);
  float b = mix(hash(i + ivec3(0, 1, 0)), hash(i + ivec3(1, 1, 0)), u.x);
  float c = mix(hash(i + ivec3(0, 0, 1)), hash(i + ivec3(1, 0, 1)), u.x);
  float d = mix(hash(i + ivec3(0, 1, 1)), hash(i + ivec3(1, 1, 1)), u.x);
  return mix(mix(a, b, u.y), mix(c, d, u.y), u.z);
}

float fbm(vec3 p) {
  return noise(p) * 0.76 + noise(p * 2.03 + 11.7) * 0.19 + noise(p * 4.01 + 23.1) * 0.05;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  uv.y = 1.0 - uv.y;
  vec2 p = (uv - 0.5) * uAspect;
  // rotates to the trail direction and stretches the blobs along that axis
  vec2 dir = vec2(sin(uAngle), -cos(uAngle));
  p = vec2(dot(p, dir), dot(p, vec2(-dir.y, dir.x)));
  p.x *= 1.0 - uStretch * 0.8;
  p *= 1.7 * uZoom;
  p += vec2(uSeed * 7.31, uSeed * 3.17);

  vec2 warp = vec2(
    fbm(vec3(p * 0.9, uTime * 0.7)),
    fbm(vec3(p * 0.9 + 5.2, uTime * 0.7 + 9.4))
  ) - 0.5;
  float v = fbm(vec3(p + warp * 1.4, uTime * 0.45 + 3.1));
  // thin trails that follow the direction
  v += (noise(vec3(p.x * 0.9, p.y * 6.0 + warp.y * 2.0, uTime * 0.5)) - 0.5) * 0.14 * uStretch;
  v = clamp((v - 0.5) * 2.0 + 0.5, 0.0, 1.0);

  vec4 color = uColors[0];
  for (int i = 1; i < ${MAX_FLUID_COLORS}; i++) {
    if (i >= uCount) break;
    float k = clamp((v - uPositions[i - 1]) / max(1e-4, uPositions[i] - uPositions[i - 1]), 0.0, 1.0);
    k = mix(k, smoothstep(0.0, 1.0, k), 0.35);
    color = mix(color, uColors[i], k);
  }
  // light dithering against color banding
  float dither = (hash(ivec3(gl_FragCoord.xy, 7)) - 0.5) * (2.5 / 255.0);
  outColor = vec4((color.rgb + dither) * color.a, color.a);
}`;

interface Gpu {
  canvas: HTMLCanvasElement;
  gl: WebGL2RenderingContext;
  loc: (name: string) => WebGLUniformLocation | null;
}

let gpu: Gpu | null | undefined;

function createGpu(): Gpu | null {
  if (typeof document === 'undefined' || typeof WebGL2RenderingContext === 'undefined') return null;
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false });
  if (!gl) return null;
  const program = gl.createProgram()!;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.warn('Fluid background: shader did not compile', gl.getShaderInfoLog(shader));
      return null;
    }
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  const cache = new Map<string, WebGLUniformLocation | null>();
  const loc = (name: string) => {
    if (!cache.has(name)) cache.set(name, gl.getUniformLocation(program, name));
    return cache.get(name)!;
  };
  canvas.addEventListener('webglcontextlost', () => (gpu = undefined));
  return { canvas, gl, loc };
}

/**
 * Draws the background for a `w`×`h` px shape at instant `seconds`. Returns a shared
 * canvas (copy it before the next call), or `null` without WebGL2.
 */
export function renderFluid(paint: Paint, w: number, h: number, seconds: number): HTMLCanvasElement | null {
  if (gpu === undefined) gpu = createGpu();
  if (!gpu) return null;
  const { canvas, gl, loc } = gpu;
  const shrink = Math.min(1, MAX_SIDE / Math.max(w, h, 1));
  const cw = Math.max(2, Math.round(w * shrink));
  const ch = Math.max(2, Math.round(h * shrink));
  if (canvas.width !== cw || canvas.height !== ch) {
    canvas.width = cw;
    canvas.height = ch;
  }
  const u = fluidUniforms(paint, w, h, seconds);
  gl.viewport(0, 0, cw, ch);
  gl.uniform2f(loc('uSize'), cw, ch);
  gl.uniform2f(loc('uAspect'), u.aspect[0], u.aspect[1]);
  gl.uniform1f(loc('uTime'), u.time);
  gl.uniform1f(loc('uAngle'), u.angle);
  gl.uniform1f(loc('uZoom'), u.zoom);
  gl.uniform1f(loc('uStretch'), u.stretch);
  gl.uniform1f(loc('uSeed'), u.seed);
  gl.uniform4fv(loc('uColors[0]'), u.colors.flat());
  gl.uniform1fv(loc('uPositions[0]'), u.positions);
  gl.uniform1i(loc('uCount'), u.colors.length);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  return canvas;
}
