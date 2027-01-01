import type {
  AnimatableProp,
  EasingSide,
  EasingType,
  GraphChannel,
  Keyframe,
  KeyframeEasing,
  Layer,
  ProjectMeta,
} from '../types/motion';

export const GRAPH_CHANNEL_META: Record<
  GraphChannel,
  {
    label: string;
    color: string;
    primaryProp: AnimatableProp;
    unit: string;
  }
> = {
  position: {
    label: 'Position',
    color: '#7AA7FF',
    primaryProp: 'positionX',
    unit: 'px',
  },
  scale: {
    label: 'Scale',
    color: '#7FD1AE',
    primaryProp: 'scaleX',
    unit: '%',
  },
  rotation: {
    label: 'Rotation',
    color: '#F2B77A',
    primaryProp: 'rotation',
    unit: '°',
  },
  opacity: {
    label: 'Opacity',
    color: '#C9A2F5',
    primaryProp: 'opacity',
    unit: '%',
  },
};

export const PROP_META: Record<
  AnimatableProp,
  { label: string; unit: string; step: number; min?: number; max?: number }
> = {
  anchorX: { label: 'Anchor X', unit: '', step: 1 },
  anchorY: { label: 'Anchor Y', unit: '', step: 1 },
  positionX: { label: 'Position X', unit: 'px', step: 1 },
  positionY: { label: 'Position Y', unit: 'px', step: 1 },
  scaleX: { label: 'Scale X', unit: '%', step: 1, min: 0, max: 5000 },
  scaleY: { label: 'Scale Y', unit: '%', step: 1, min: 0, max: 5000 },
  rotation: { label: 'Rotation', unit: '°', step: 0.5 },
  opacity: { label: 'Opacity', unit: '%', step: 1, min: 0, max: 100 },
  volume: { label: 'Volume', unit: '%', step: 1, min: 0, max: 100 },
};

export function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function cubicAt(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const u = 1 - t;
  return (
    u * u * u * p0 +
    3 * u * u * t * p1 +
    3 * u * t * t * p2 +
    t * t * t * p3
  );
}

function cubicDerivativeAt(
  p0: number,
  p1: number,
  p2: number,
  p3: number,
  t: number,
): number {
  const u = 1 - t;
  return (
    3 * u * u * (p1 - p0) +
    6 * u * t * (p2 - p1) +
    3 * t * t * (p3 - p2)
  );
}

export function solveBezierX(targetX: number, x1: number, x2: number): number {
  const x = clamp(targetX, 0, 1);
  let t = x;
  for (let i = 0; i < 6; i++) {
    const currentX = cubicAt(0, x1, x2, 1, t);
    const err = currentX - x;
    if (Math.abs(err) < 1e-6) return t;
    const dx = cubicDerivativeAt(0, x1, x2, 1, t);
    if (Math.abs(dx) < 1e-6) break;
    t = clamp(t - err / dx, 0, 1);
  }
  let lo = 0;
  let hi = 1;
  t = x;
  for (let i = 0; i < 16; i++) {
    const currentX = cubicAt(0, x1, x2, 1, t);
    if (Math.abs(currentX - x) < 1e-6) return t;
    if (x > currentX) lo = t;
    else hi = t;
    t = 0.5 * (lo + hi);
  }
  return t;
}

export function makeEasingSide(
  type: EasingType = 'bezier',
  speed = 0,
  influence = 33.33,
): EasingSide {
  return {
    type,
    speed,
    influence: clamp(influence, 0.01, 100),
  };
}

export function makeEasing(
  inType: EasingType = 'bezier',
  outType: EasingType = inType,
  inSpeed = 0,
  outSpeed = 0,
  inInfluence = 33.33,
  outInfluence = 33.33,
): KeyframeEasing {
  return {
    in: makeEasingSide(inType, inSpeed, inInfluence),
    out: makeEasingSide(outType, outSpeed, outInfluence),
  };
}

function getEffectiveSideSpeedAndInfluence(
  side: EasingSide,
  avgSpeed: number,
  fps: number,
  prevKf?: Keyframe,
  nextKf?: Keyframe,
): { speed: number; inf: number } {
  if (side.type === 'linear') {
    return { speed: avgSpeed, inf: 1 / 3 };
  }
  if (side.type === 'auto-bezier') {
    if (prevKf && nextKf && nextKf.frame > prevKf.frame) {
      const spanSec = (nextKf.frame - prevKf.frame) / fps;
      return {
        speed: (nextKf.value - prevKf.value) / spanSec,
        inf: clamp(side.influence / 100, 0.01, 0.99),
      };
    }
    return { speed: 0, inf: clamp(side.influence / 100, 0.01, 0.99) };
  }
  return {
    speed: side.speed,
    inf: clamp(side.influence / 100, 0.01, 0.99),
  };
}

/**
 * Computes AE-exact cubic Bezier control points in both normalized [0..1]
 * and absolute (value) space for segment [k0 -> k1].
 */
export function segmentToBezier(
  k0: Keyframe,
  k1: Keyframe,
  fps = 30,
  prevKf?: Keyframe,
  nextKf?: Keyframe,
): { x1: number; y1: number; x2: number; y2: number; p1Val: number; p2Val: number } {
  const dt = Math.max(1 / fps, (k1.frame - k0.frame) / fps);
  const dv = k1.value - k0.value;
  const avgSpeed = dv / dt;

  const outEff = getEffectiveSideSpeedAndInfluence(
    k0.easing.out,
    avgSpeed,
    fps,
    prevKf,
    k1,
  );
  const inEff = getEffectiveSideSpeedAndInfluence(
    k1.easing.in,
    avgSpeed,
    fps,
    k0,
    nextKf,
  );

  // As in After Effects, handles may cross (e.g. 70/70). The curve stays valid
  // because each x stays between 0 and 1, which keeps time always moving forward.
  const x1 = outEff.inf;
  const x2 = 1 - inEff.inf;

  // Handle height = speed * (influence * segmentDuration)
  const p1Val = k0.value + outEff.speed * (x1 * dt);
  const p2Val = k1.value - inEff.speed * ((1 - x2) * dt);

  const y1 = Math.abs(dv) > 1e-5 ? (p1Val - k0.value) / dv : 0;
  const y2 = Math.abs(dv) > 1e-5 ? (p2Val - k0.value) / dv : 1;

  return { x1, y1, x2, y2, p1Val, p2Val };
}

export function bezierPointToEasingSide(
  k0: Keyframe,
  k1: Keyframe,
  which: 'out' | 'in',
  nx: number,
  ny: number,
  fps = 30,
): EasingSide {
  const dt = Math.max(1 / fps, (k1.frame - k0.frame) / fps);
  const dv = k1.value - k0.value;
  const avgSpeed = dv / dt;

  if (which === 'out') {
    const x1 = clamp(nx, 0.01, 0.99);
    const influence = clamp(x1 * 100, 1, 99);
    const speed = Math.abs(dv) > 1e-5 ? (ny / x1) * avgSpeed : 0;
    return {
      type: 'bezier',
      speed: Math.round(speed * 100) / 100,
      influence: Math.round(influence * 100) / 100,
    };
  }

  const x2 = clamp(nx, 0.01, 0.99);
  const oneMinus = 1 - x2;
  const influence = clamp(oneMinus * 100, 1, 99);
  const speed = Math.abs(dv) > 1e-5 ? ((1 - ny) / oneMinus) * avgSpeed : 0;
  return {
    type: 'bezier',
    speed: Math.round(speed * 100) / 100,
    influence: Math.round(influence * 100) / 100,
  };
}

export function evaluateSegment(
  k0: Keyframe,
  k1: Keyframe,
  frame: number,
  fps = 30,
  prevKf?: Keyframe,
  nextKf?: Keyframe,
): { value: number; speed: number } {
  if (frame <= k0.frame) return { value: k0.value, speed: 0 };
  if (frame >= k1.frame) return { value: k1.value, speed: 0 };

  const dt = Math.max(1 / fps, (k1.frame - k0.frame) / fps);
  const progress = (frame - k0.frame) / (k1.frame - k0.frame);

  if (k0.easing.out.type === 'hold') {
    return { value: k0.value, speed: 0 };
  }

  if (k0.easing.out.type === 'linear' && k1.easing.in.type === 'linear') {
    return {
      value: k0.value + (k1.value - k0.value) * progress,
      speed: (k1.value - k0.value) / dt,
    };
  }

  const { x1, x2, p1Val, p2Val } = segmentToBezier(k0, k1, fps, prevKf, nextKf);
  const t = solveBezierX(progress, x1, x2);
  const value = cubicAt(k0.value, p1Val, p2Val, k1.value, t);
  const dx = Math.max(1e-4, cubicDerivativeAt(0, x1, x2, 1, t));
  const dvDtNorm = cubicDerivativeAt(k0.value, p1Val, p2Val, k1.value, t);
  const speed = dvDtNorm / (dx * dt);

  return { value, speed };
}

export function evaluateProperty(
  keyframes: Keyframe[],
  baseValue: number,
  frame: number,
  fps = 30,
): number {
  if (keyframes.length === 0) return baseValue;
  if (frame <= keyframes[0].frame) return keyframes[0].value;
  const last = keyframes[keyframes.length - 1];
  if (frame >= last.frame) return last.value;

  for (let i = 0; i < keyframes.length - 1; i++) {
    const k0 = keyframes[i];
    const k1 = keyframes[i + 1];
    if (frame >= k0.frame && frame <= k1.frame) {
      return evaluateSegment(k0, k1, frame, fps, keyframes[i - 1], keyframes[i + 2]).value;
    }
  }
  return last.value;
}

export function evaluateSpeedAtFrame(
  keyframes: Keyframe[],
  frame: number,
  fps = 30,
): number {
  if (keyframes.length < 2) return 0;
  for (let i = 0; i < keyframes.length - 1; i++) {
    const k0 = keyframes[i];
    const k1 = keyframes[i + 1];
    if (frame >= k0.frame && frame <= k1.frame) {
      return evaluateSegment(
        k0,
        k1,
        frame,
        fps,
        keyframes[i - 1],
        keyframes[i + 2],
      ).speed;
    }
  }
  return 0;
}

/**
 * Returns AE-style 2D position speed magnitude (>= 0) in px/s.
 */
export function evaluatePositionSpeedMagnitude(
  layer: Layer,
  frame: number,
  fps = 30,
): number {
  const vx = evaluateSpeedAtFrame(layer.keyframes.positionX, frame, fps);
  const vy = evaluateSpeedAtFrame(layer.keyframes.positionY, frame, fps);
  return Math.hypot(vx, vy);
}

export function evaluateLayerTransform(
  layer: Layer,
  frame: number,
  fps = 30,
): Record<AnimatableProp, number> {
  return {
    anchorX: evaluateProperty(layer.keyframes.anchorX ?? [], layer.base.anchorX ?? 0, frame, fps),
    anchorY: evaluateProperty(layer.keyframes.anchorY ?? [], layer.base.anchorY ?? 0, frame, fps),
    positionX: evaluateProperty(layer.keyframes.positionX, layer.base.positionX, frame, fps),
    positionY: evaluateProperty(layer.keyframes.positionY, layer.base.positionY, frame, fps),
    scaleX: evaluateProperty(layer.keyframes.scaleX, layer.base.scaleX, frame, fps),
    scaleY: evaluateProperty(layer.keyframes.scaleY, layer.base.scaleY, frame, fps),
    rotation: evaluateProperty(layer.keyframes.rotation, layer.base.rotation, frame, fps),
    opacity: evaluateProperty(layer.keyframes.opacity, layer.base.opacity, frame, fps),
    volume: evaluateProperty(
      layer.keyframes.volume ?? [],
      layer.base.volume ?? 100,
      frame,
      fps,
    ),
  };
}

/**
 * Formats frame index as HH:MM:SS:FF (frames, not centiseconds).
 */
export function evaluateWorldTransform(
  layer: Layer,
  allLayers: Layer[],
  frame: number,
  fps = 30,
  visited = new Set<string>(),
): Record<AnimatableProp, number> {
  const local = evaluateLayerTransform(layer, frame, fps);
  if (!layer.parentId || visited.has(layer.id)) return local;

  const parent = allLayers.find((l) => l.id === layer.parentId);
  if (!parent) return local;

  const nextVisited = new Set(visited);
  nextVisited.add(layer.id);
  const pWorld = evaluateWorldTransform(parent, allLayers, frame, fps, nextVisited);

  if (layer.parentFrame != null) {
    // Link made at frame f0 (as in After Effects): the child follows the parent on ALL frames
    // (before and after), with offset D = P(f) · P(f0)⁻¹: at the link frame it stays exactly
    // where it was, and on the others it follows the parent's relative movement.
    const f0 = layer.parentFrame;
    const fe = frame;
    const p0 = evaluateWorldTransform(parent, allLayers, f0, fps, new Set(nextVisited));
    const pe = fe === frame ? pWorld : evaluateWorldTransform(parent, allLayers, fe, fps, new Set(nextVisited));
    const r0 = (p0.rotation * Math.PI) / 180;
    const re = (pe.rotation * Math.PI) / 180;
    // M = Re·Se·S0⁻¹·R0⁻¹
    // parent with almost no scale at the link frame (e.g. 0→100% entrance): the ratio would explode, use 100%
    const s0x = Math.abs(p0.scaleX) < 5 ? 1 : p0.scaleX / 100;
    const s0y = Math.abs(p0.scaleY) < 5 ? 1 : p0.scaleY / 100;
    const sx = pe.scaleX / 100 / s0x;
    const sy = pe.scaleY / 100 / s0y;
    const dx = local.positionX - p0.positionX;
    const dy = local.positionY - p0.positionY;
    // R0⁻¹
    const ux = dx * Math.cos(-r0) - dy * Math.sin(-r0);
    const uy = dx * Math.sin(-r0) + dy * Math.cos(-r0);
    // S0⁻¹ then Se (ratio sx, sy) already includes S0⁻¹: apply the ratio on parent axes
    const vx = (ux / s0x) * (pe.scaleX / 100);
    const vy = (uy / s0y) * (pe.scaleY / 100);
    return {
      ...local,
      positionX: pe.positionX + vx * Math.cos(re) - vy * Math.sin(re),
      positionY: pe.positionY + vx * Math.sin(re) + vy * Math.cos(re),
      scaleX: local.scaleX * sx,
      scaleY: local.scaleY * sy,
      rotation: local.rotation + (pe.rotation - p0.rotation),
    };
  }

  const rad = (pWorld.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const sx = pWorld.scaleX / 100;
  const sy = pWorld.scaleY / 100;

  const rx = local.positionX * sx;
  const ry = local.positionY * sy;

  return {
    ...local,
    positionX: pWorld.positionX + rx * cos - ry * sin,
    positionY: pWorld.positionY + rx * sin + ry * cos,
    scaleX: (local.scaleX * pWorld.scaleX) / 100,
    scaleY: (local.scaleY * pWorld.scaleY) / 100,
    rotation: pWorld.rotation + local.rotation,
  };
}
export function formatTimecode(frame: number, fps: number): string {
  const safeFps = Math.max(1, Math.round(fps));
  const safeF = Math.max(0, Math.round(frame));
  const totalSec = Math.floor(safeF / safeFps);
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const remFrames = safeF % safeFps;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(hours)}:${pad(mins)}:${pad(secs)}:${pad(remFrames)}`;
}

export function createKeyframe(
  frame: number,
  value: number,
  inType: EasingType = 'bezier',
  outType: EasingType = inType,
  inInfluence = 33.33,
  outInfluence = 33.33,
  inSpeed = 0,
  outSpeed = 0,
): Keyframe {
  return {
    id: `kf_${Math.random().toString(36).slice(2, 9)}`,
    frame: Math.round(frame),
    value: Math.round(value * 100) / 100,
    easing: makeEasing(inType, outType, inSpeed, outSpeed, inInfluence, outInfluence),
  };
}

export function sortKeyframes(list: Keyframe[]): Keyframe[] {
  return [...list].sort((a, b) => a.frame - b.frame);
}

export function getAllLayerKeyframes(layer: Layer): Array<{
  prop: AnimatableProp;
  kf: Keyframe;
}> {
  const out: Array<{ prop: AnimatableProp; kf: Keyframe }> = [];
  (Object.keys(layer.keyframes) as AnimatableProp[]).forEach((prop) => {
    const arr = layer.keyframes[prop] ?? [];
    arr.forEach((kf) => out.push({ prop, kf }));
  });
  return out;
}

/**
 * Migrates an existing project & layers from any legacy FPS (e.g. 60) to fixed 30 fps,
 * preserving the duration in seconds.
 */
export function migrateProjectTo30Fps(data: {
  project: ProjectMeta;
  layers: Layer[];
  workArea: [number, number];
}): { project: ProjectMeta; layers: Layer[]; workArea: [number, number] } {
  const oldFps = Math.max(1, data.project.fps || 30);
  if (oldFps === 30) return data;
  const ratio = 30 / oldFps;
  const scaleFrame = (f: number) => Math.max(0, Math.round(f * ratio));
  const nextTotal = Math.max(1, Math.round(data.project.totalFrames * ratio));

  const layers = data.layers.map((layer) => {
    const nextKfs = { ...layer.keyframes };
    (Object.keys(nextKfs) as AnimatableProp[]).forEach((prop) => {
      const arr = nextKfs[prop];
      if (arr) {
        nextKfs[prop] = arr.map((k) => ({ ...k, frame: scaleFrame(k.frame) }));
      }
    });
    return {
      ...layer,
      startFrame: scaleFrame(layer.startFrame),
      endFrame: Math.max(scaleFrame(layer.startFrame) + 1, scaleFrame(layer.endFrame)),
      startOffset: scaleFrame(layer.startOffset || 0),
      audio: layer.audio
        ? {
            ...layer.audio,
            fadeInFrames: scaleFrame(layer.audio.fadeInFrames),
            fadeOutFrames: scaleFrame(layer.audio.fadeOutFrames),
          }
        : undefined,
      keyframes: nextKfs,
    };
  });

  return {
    project: {
      ...data.project,
      fps: 30,
      totalFrames: nextTotal,
    },
    layers,
    workArea: [
      scaleFrame(data.workArea[0]),
      Math.max(scaleFrame(data.workArea[0]) + 1, Math.min(nextTotal, scaleFrame(data.workArea[1]))),
    ],
  };
}
