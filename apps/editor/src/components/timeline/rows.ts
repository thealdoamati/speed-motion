/** Which property rows each layer shows on the timeline, and the value of each. */
import type { AnimatableProp, Keyframe, Layer, PropKeyframe } from '../../types/motion';
import { getPath, resolveAnimatedLayer } from '../../engine/animatedProps';
import { PROP_META, evaluateLayerTransform } from '../../engine/interpolation';

/** Label palette (user data, not part of the theme). */
export const LABEL_COLORS = [
  '#EF4444', '#F97316', '#F59E0B', '#EAB308', '#84CC16', '#22C55E',
  '#14B8A6', '#06B6D4', '#3B82F6', '#6366F1', '#A855F7', '#EC4899',
];

/** Timeline property rows: X/Y of position, scale and anchor stay together (like After Effects). */
export interface PropRow {
  key: string;
  label: string;
  props: AnimatableProp[];
}

export const PROP_GROUPS: PropRow[] = [
  { key: 'position', label: 'Position', props: ['positionX', 'positionY'] },
  { key: 'scale', label: 'Scale', props: ['scaleX', 'scaleY'] },
  { key: 'anchor', label: 'Anchor', props: ['anchorX', 'anchorY'] },
];

export function propRows(layer: Layer): PropRow[] {
  const rows: PropRow[] = [];
  (Object.keys(layer.keyframes) as AnimatableProp[]).forEach((p) => {
    if ((layer.keyframes[p] ?? []).length === 0) return;
    const group = PROP_GROUPS.find((g) => g.props.includes(p));
    if (group) {
      if (!rows.some((r) => r.key === group.key)) rows.push(group);
    } else {
      rows.push({ key: p, label: PROP_META[p].label, props: [p] });
    }
  });
  return rows;
}

export function rowKeyframes(layer: Layer, row: PropRow): Keyframe[] {
  return row.props.flatMap((p) => layer.keyframes[p] ?? []);
}

export const fmtNum = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',');

export function rowValueText(layer: Layer, row: PropRow, frame: number, fps: number): string {
  const t = evaluateLayerTransform(layer, frame, fps);
  const unit = PROP_META[row.props[0]].unit;
  return `${row.props.map((p) => fmtNum(t[p])).join(' · ')}${unit}`;
}

/** Animated dynamic properties (color, gradient, glass, effects, mask…) — one row per path. */
export interface DynRow {
  path: string;
  label: string;
  kfs: PropKeyframe[];
}

export const DYN_LABELS: Record<string, string> = {
  fill: 'Color',
  fillSecondary: 'Color 2',
  stroke: 'Border color',
  width: 'Width',
  height: 'Height',
  cornerRadius: 'Radius',
  strokeWidth: 'Border width',
  blur: 'Gaussian Blur',
  'paint.angle': 'Gradient · angle',
  'paint.cx': 'Gradient · center X',
  'paint.cy': 'Gradient · center Y',
  'glass.blur': 'Glass · blur',
  'glass.refraction': 'Glass · refraction',
  'glass.depth': 'Glass · thickness',
  'glass.glow': 'Glass · halo',
  'glass.saturation': 'Glass · saturation',
  'glass.tint': 'Glass · tint',
  'glass.tintOpacity': 'Glass · strength',
  'glass.rim': 'Glass · border',
  'glass.shadow': 'Glass · shadow',
  'mask.x': 'Mask · position X',
  'mask.y': 'Mask · position Y',
  'mask.width': 'Mask · width',
  'mask.height': 'Mask · height',
  'mask.radius': 'Mask · radius',
  'mask.feather': 'Mask · feather',
  'mask.points': 'Mask · shape',
};

export const FX_PROP_LABELS: Record<string, string> = {
  color: 'color', opacity: 'opacidade', x: 'X', y: 'Y', blur: 'blurAmount', spread: 'espalhar',
};

export function dynLabel(layer: Layer, path: string): string {
  if (DYN_LABELS[path]) return DYN_LABELS[path];
  const p = path.split('.');
  if (p[0] === 'paint' && p[1] === 'stop') {
    const k = { color: 'color', pos: 'position', opacity: 'opacidade' }[p[3]] ?? p[3];
    return `Stop ${Number(p[2]) + 1} · ${k}`;
  }
  if (p[0] === 'effect') {
    const idx = (layer.effects ?? []).findIndex((e) => e.id === p[1]);
    const t = (layer.effects ?? [])[idx]?.type;
    const name = t ? { dropShadow: 'Shadow', innerShadow: 'Inner shadow', outerGlow: 'Glow', innerGlow: 'Inner glow' }[t] : 'Effect';
    return `${name} · ${FX_PROP_LABELS[p[2]] ?? p[2]}`;
  }
  return path;
}

export function dynRows(layer: Layer): DynRow[] {
  return Object.entries(layer.animated ?? {})
    .filter(([, kfs]) => kfs.length > 0)
    .map(([path, kfs]) => ({ path, label: dynLabel(layer, path), kfs }));
}

export function dynValueText(layer: Layer, path: string, frame: number): string {
  const v = getPath(resolveAnimatedLayer(layer, frame), path);
  if (typeof v === 'number') return fmtNum(v);
  if (typeof v === 'string') return v.toUpperCase();
  if (Array.isArray(v)) return `${v.length} pts`;
  return '';
}
