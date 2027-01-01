export type {
  AnimatableProp,
  Asset,
  AssetKind,
  AudioConfig,
  BaseTransform,
  Composition,
  EasingSide,
  EasingType,
  FluidConfig,
  Keyframe,
  KeyframeEasing,
  GlassConfig,
  GlassVariant,
  GradientStop,
  KeyframesMap,
  Layer,
  LayerEffect,
  LayerKind,
  Paint,
  LayerMask,
  LayerMatte,
  MaskPoint,
  PresetBlock,
  PropKeyframe,
  ProjectData,
  TextAnimator,
  TextAnimatorProps,
  TextConfig,
  TextRangeSelector,
  TextStyle,
  VectorGradient,
  VectorPath,
  VectorShape,
  Typography,
} from '@speed-motion/schema';

export type ThemeMode = 'dark' | 'light';

export type GraphChannel = 'position' | 'scale' | 'rotation' | 'opacity';

export type PresetCategory =
  | 'Entrances'
  | 'Emphasis'
  | 'Exits'
  | 'Camera'
  | 'Transitions'
  | 'Text';

export interface ProjectMeta {
  name: string;
  width: number;
  height: number;
  fps: number;
  totalFrames: number;
  background: string;
  /** motion blur exposure, in frames (without it, 0.5 = 180° shutter) */
  shutter?: number;
}

export interface PresetDelta {
  x?: number;
  y?: number;
  scale?: number;   // uniform multiplier, e.g. 1.0 = no change
  scaleX?: number;  // extra X-only multiplier (squash/stretch)
  scaleY?: number;  // extra Y-only multiplier (squash/stretch)
  rotation?: number;
  opacity?: number; // multiplier, e.g. 1.0 = no change
  blur?: number;
}

export interface MotionPreset {
  id: string;
  name: string;
  category: PresetCategory;
  description: string;
  defaultDuration: number;
  defaultParams: Record<string, number | string>;
  evaluate: (t: number, params: Record<string, number | string>) => PresetDelta;
}

export interface ToastItem {
  id: string;
  message: string;
  detail?: string;
}

export type BottomViewMode = 'timeline' | 'graph' | 'ai';
export type GraphMode = 'value' | 'speed';
export type LeftTab = 'media' | 'presets';
export type ToolMode = 'select' | 'text' | 'shape' | 'hand' | 'pen';
