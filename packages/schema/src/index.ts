import { z } from 'zod';

export const EasingTypeSchema = z.enum(['linear', 'bezier', 'hold', 'auto-bezier']);
export type EasingType = z.infer<typeof EasingTypeSchema>;

export const EasingSideSchema = z.object({
  type: EasingTypeSchema,
  speed: z.number().default(0),
  influence: z.number().min(0.01).max(100).default(33.33),
});
export type EasingSide = z.infer<typeof EasingSideSchema>;

export const KeyframeEasingSchema = z.object({
  in: EasingSideSchema,
  out: EasingSideSchema,
});
export type KeyframeEasing = z.infer<typeof KeyframeEasingSchema>;

export const KeyframeSchema = z.object({
  id: z.string(),
  frame: z.number().int().min(0),
  value: z.number(),
  easing: KeyframeEasingSchema,
});
export type Keyframe = z.infer<typeof KeyframeSchema>;

export const AnimatablePropSchema = z.enum([
  'anchorX',
  'anchorY',
  'positionX',
  'positionY',
  'scaleX',
  'scaleY',
  'rotation',
  'opacity',
  'volume',
]);
export type AnimatableProp = z.infer<typeof AnimatablePropSchema>;

export const KeyframesMapSchema = z.object({
  anchorX: z.array(KeyframeSchema).optional().default([]),
  anchorY: z.array(KeyframeSchema).optional().default([]),
  positionX: z.array(KeyframeSchema).default([]),
  positionY: z.array(KeyframeSchema).default([]),
  scaleX: z.array(KeyframeSchema).default([]),
  scaleY: z.array(KeyframeSchema).default([]),
  rotation: z.array(KeyframeSchema).default([]),
  opacity: z.array(KeyframeSchema).default([]),
  volume: z.array(KeyframeSchema).optional().default([]),
});
export type KeyframesMap = z.infer<typeof KeyframesMapSchema>;

export const BaseTransformSchema = z.object({
  anchorX: z.number().optional().default(0),
  anchorY: z.number().optional().default(0),
  positionX: z.number().default(0),
  positionY: z.number().default(0),
  scaleX: z.number().default(100),
  scaleY: z.number().default(100),
  rotation: z.number().default(0),
  opacity: z.number().min(0).max(100).default(100),
  volume: z.number().min(0).max(100).optional().default(100),
});
export type BaseTransform = z.infer<typeof BaseTransformSchema>;

export const AudioConfigSchema = z.object({
  fadeInFrames: z.number().int().min(0).default(0),
  fadeOutFrames: z.number().int().min(0).default(0),
  muted: z.boolean().default(false),
});
export type AudioConfig = z.infer<typeof AudioConfigSchema>;

export const TypographySchema = z.object({
  fontFamily: z.string().default('Inter'),
  fontSource: z.enum(['google', 'custom', 'system']).default('google'),
  fontAssetId: z.string().optional(),
  fontWeight: z.number().int().min(100).max(900).default(500),
  fontSize: z.number().min(6).max(600).default(64),
  tracking: z.number().default(0),
  leading: z.number().min(0.5).max(4).default(1.15),
  color: z.string().default('#EDEDED'),
  align: z.enum(['left', 'center', 'right']).default('center'),
  styleId: z.string().optional(),
});
export type Typography = z.infer<typeof TypographySchema>;

export const TextStyleSchema = z.object({
  id: z.string(),
  name: z.string(),
  typography: TypographySchema,
});
export type TextStyle = z.infer<typeof TextStyleSchema>;

export const TextAnimatorPropsSchema = z.object({
  positionX: z.array(KeyframeSchema).optional(),
  positionY: z.array(KeyframeSchema).optional(),
  scaleX: z.array(KeyframeSchema).optional(),
  scaleY: z.array(KeyframeSchema).optional(),
  rotation: z.array(KeyframeSchema).optional(),
  opacity: z.array(KeyframeSchema).optional(),
  blur: z.array(KeyframeSchema).optional(),
  tracking: z.array(KeyframeSchema).optional(),
});
export type TextAnimatorProps = z.infer<typeof TextAnimatorPropsSchema>;

export const TextRangeSelectorSchema = z.object({
  basedOn: z.enum(['characters', 'words', 'lines']).default('characters'),
  start: z.array(KeyframeSchema).default([]),  // 0..100%
  end: z.array(KeyframeSchema).default([]),    // 0..100%
  offset: z.array(KeyframeSchema).default([]), // -100..100%
  staggerFrames: z.number().min(0).default(1),
});
export type TextRangeSelector = z.infer<typeof TextRangeSelectorSchema>;

export const TextAnimatorSchema = z.object({
  id: z.string(),
  name: z.string(),
  properties: TextAnimatorPropsSchema,
  rangeSelector: TextRangeSelectorSchema,
  reverse: z.boolean().optional(), // plays the animator backwards (entrance <-> exit)
  options: z
    .object({
      maskReveal: z.boolean().optional(),
      cursorBlink: z.boolean().optional(),
      wordHighlight: z
        .object({
          color: z.string(),
          targetWordIndex: z.number().int().min(0).optional(),
        })
        .optional(),
      counter: z
        .object({
          from: z.number(),
          to: z.number(),
          thousands: z.boolean().optional(),
          decimals: z.number().int().min(0).max(4).optional(),
        })
        .optional(),
    })
    .optional(),
});
export type TextAnimator = z.infer<typeof TextAnimatorSchema>;

export const TextConfigSchema = z.object({
  content: z.string(),
  mode: z.enum(['point', 'paragraph']).default('point'),
  boxWidth: z.number().positive().optional(),
  boxHeight: z.number().positive().optional(),
  typography: TypographySchema,
  animators: z.array(TextAnimatorSchema).default([]),
});
export type TextConfig = z.infer<typeof TextConfigSchema>;

export const LayerKindSchema = z.enum([
  'rounded-rect',
  'circle',
  'ring',
  'pill',
  'path',
  'svg',
  'image',
  'audio',
  'precomp',
  'text',
  'null',
]);
export type LayerKind = z.infer<typeof LayerKindSchema>;

export const PresetBlockSchema = z.object({
  id: z.string(),
  presetId: z.string(),
  start: z.number().int().min(0),
  duration: z.number().int().min(1),
  motionBlur: z.boolean().optional().default(true),
  reverse: z.boolean().optional().default(false), // plays the preset backwards (entrance <-> exit)
  params: z.record(z.string(), z.union([z.number(), z.string()])).default({}),
});
export type PresetBlock = z.infer<typeof PresetBlockSchema>;

/** Simple layer mask: rectangle (with radius) or ellipse. `follow` = follows the layer transform; otherwise fixed in the composition. x/y relative to the layer center (follow) or the composition center. */
/** Freeform mask vertex (pen). inX/inY and outX/outY = bezier handles relative to the point. */
export const MaskPointSchema = z.object({
  x: z.number(),
  y: z.number(),
  inX: z.number().default(0),
  inY: z.number().default(0),
  outX: z.number().default(0),
  outY: z.number().default(0),
});
export type MaskPoint = z.infer<typeof MaskPointSchema>;

export const LayerMaskSchema = z.object({
  enabled: z.boolean().default(true),
  shape: z.enum(['rect', 'ellipse', 'path']).default('rect'),
  points: z.array(MaskPointSchema).default([]), // only for shape 'path'
  closed: z.boolean().optional(), // path: false = still open (outline only, does not clip); missing/true = closed
  follow: z.boolean().default(true),
  invert: z.boolean().default(false),
  x: z.number().default(0),
  y: z.number().default(0),
  width: z.number().min(1).default(200),
  height: z.number().min(1).default(200),
  radius: z.number().min(0).default(0),
  feather: z.number().min(0).default(0),
});
export type LayerMask = z.infer<typeof LayerMaskSchema>;

/** Track matte: uses another layer's shape/alpha as a mask (as in After Effects). */
export const LayerMatteSchema = z.object({
  layerId: z.string(),
  mode: z.enum(['alpha', 'alphaInverted']).default('alpha'),
  hide: z.boolean().default(true), // hides the layer used as matte
});
export type LayerMatte = z.infer<typeof LayerMatteSchema>;

/** Gradient stop (pos 0..1). */
export const GradientStopSchema = z.object({
  pos: z.number().min(0).max(1),
  color: z.string(),
  opacity: z.number().min(0).max(100).default(100),
});
export type GradientStop = z.infer<typeof GradientStopSchema>;

/** Liquid Glass variants (Apple style). */
export const GlassVariantSchema = z.enum(['regular', 'clear', 'tinted', 'frosted', 'dark']);
export type GlassVariant = z.infer<typeof GlassVariantSchema>;

export const GlassConfigSchema = z.object({
  variant: GlassVariantSchema.default('regular'),
  blur: z.number().min(0).max(80).default(12), // background blur (px)
  refraction: z.number().min(0).max(100).default(45), // lens strength at the edges (distorts the background)
  depth: z.number().min(0).max(100).default(40), // width of the lens edge (% of the shorter side)
  glow: z.number().min(0).max(100).default(25), // luminous halo outside
  saturation: z.number().min(0).max(300).default(160), // %
  tint: z.string().default('#FFFFFF'),
  tintOpacity: z.number().min(0).max(100).default(12),
  rim: z.number().min(0).max(100).default(70), // edge shine (specular)
  shadow: z.number().min(0).max(100).default(40), // soft outer shadow
});
export type GlassConfig = z.infer<typeof GlassConfigSchema>;

/** Fluid background: an organic gradient that moves by itself. Colors come from `stops`, direction from `angle`. */
export const FluidConfigSchema = z.object({
  speed: z.number().min(0).max(100).default(35), // 0 = parado
  scale: z.number().min(20).max(300).default(100), // blob size (%)
  stretch: z.number().min(0).max(100).default(55), // how much blobs stretch along the direction
  seed: z.number().int().min(0).default(1), // drawing variation
});
export type FluidConfig = z.infer<typeof FluidConfigSchema>;

/** Fill: solid (uses layer.fill), Figma style gradients, fluid background or liquid glass. */
export const PaintSchema = z.object({
  type: z.enum(['solid', 'linear', 'radial', 'angular', 'diamond', 'fluid', 'glass']).default('solid'),
  angle: z.number().default(135), // degrees, 0 = upwards (CSS convention); linear, angular and fluid
  cx: z.number().default(0.5), // center 0..1 (radial, angular, diamond)
  cy: z.number().default(0.5),
  stops: z.array(GradientStopSchema).default([]),
  glass: GlassConfigSchema.optional(),
  fluid: FluidConfigSchema.optional(),
});
export type Paint = z.infer<typeof PaintSchema>;

/** Layer effect (shape). Glow ignores x/y; "inner*" draw inside the shape. */
export const LayerEffectSchema = z.object({
  id: z.string(),
  type: z.enum(['dropShadow', 'innerShadow', 'outerGlow', 'innerGlow']),
  enabled: z.boolean().default(true),
  color: z.string().default('#000000'),
  opacity: z.number().min(0).max(100).default(35),
  x: z.number().default(0),
  y: z.number().default(0),
  blur: z.number().min(0).default(20),
  spread: z.number().default(0),
});
export type LayerEffect = z.infer<typeof LayerEffectSchema>;

/** Keyframe of a "dynamic" property (color, gradient, glass, effect, mask, size…): numeric value, color (string) or mask points. */
export const PropKeyframeSchema = z.object({
  id: z.string(),
  frame: z.number().int().min(0),
  value: z.union([z.number(), z.string(), z.array(MaskPointSchema)]),
  easing: KeyframeEasingSchema,
});
export type PropKeyframe = z.infer<typeof PropKeyframeSchema>;

/** Gradient of a vector shape; `matrix` takes gradient coordinates to layer coordinates. */
export const VectorGradientSchema = z.object({
  type: z.enum(['linear', 'radial']),
  coords: z.array(z.number()), // linear: x1 y1 x2 y2 · radial: fx fy cx cy r
  matrix: z.array(z.number()).length(6),
  stops: z.array(z.object({ pos: z.number().min(0).max(1), color: z.string() })).min(1),
});
export type VectorGradient = z.infer<typeof VectorGradientSchema>;

/** Cubic bezier contour; points relative to the layer center. */
export const VectorPathSchema = z.object({
  points: z.array(MaskPointSchema).min(2),
  closed: z.boolean().default(true),
});
export type VectorPath = z.infer<typeof VectorPathSchema>;

/** Vector shape (`path` layer). Color in the layer `fill`, outline in `stroke`/`strokeWidth`. */
export const VectorShapeSchema = z.object({
  paths: z.array(VectorPathSchema),
  fillRule: z.enum(['nonzero', 'evenodd']).default('nonzero'),
  lineCap: z.enum(['butt', 'round', 'square']).default('butt'),
  lineJoin: z.enum(['miter', 'round', 'bevel']).default('miter'),
  miterLimit: z.number().default(4),
  gradient: VectorGradientSchema.optional(),
});
export type VectorShape = z.infer<typeof VectorShapeSchema>;

export const LayerSchema = z.object({
  id: z.string(),
  name: z.string(),
  kind: LayerKindSchema,
  parentId: z.string().nullable().optional(),
  /** Null layer that groups: whoever has this id as parent (without `parentFrame`) is a member. */
  isGroup: z.boolean().optional(),
  /** Frame where the link was made: the child only follows the parent's movement from there on. */
  parentFrame: z.number().int().min(0).nullable().optional(),
  /** Label color (bar and marker on the timeline). */
  labelColor: z.string().optional(),
  scaleLinked: z.boolean().optional().default(true),
  visible: z.boolean().default(true),
  locked: z.boolean().default(false),
  solo: z.boolean().default(false),
  motionBlur: z.boolean().optional().default(false),
  mask: LayerMaskSchema.optional(),
  matte: LayerMatteSchema.optional(),
  startFrame: z.number().int().min(0),
  endFrame: z.number().int().min(1),
  startOffset: z.number().int().min(0).default(0),
  width: z.number().min(0).default(200),
  height: z.number().min(0).default(200),
  fill: z.string().default('#5B6CFF'),
  fillSecondary: z.string().optional(),
  paint: PaintSchema.optional(), // se ausente: fill (+ fillSecondary = linear 135°)
  effects: z.array(LayerEffectSchema).optional(), // if missing: rounded-rect has the default shadow
  stroke: z.string().optional(),
  strokeWidth: z.number().optional(),
  cornerRadius: z.number().optional(),
  blur: z.number().min(0).optional(), // layer Gaussian Blur (px), animatable through `animated.blur`
  svgMarkup: z.string().optional(),
  vector: VectorShapeSchema.optional(), // `path` layer
  assetId: z.string().optional(),
  mediaUrl: z.string().optional(),
  compositionId: z.string().optional(),
  audio: AudioConfigSchema.optional(),
  text: TextConfigSchema.optional(),
  base: BaseTransformSchema,
  keyframes: KeyframesMapSchema,
  /** Keyframes by property path: fill, stroke, width, paint.angle, paint.stop.0.color, glass.blur, effect.<id>.blur, mask.x, mask.points… */
  animated: z.record(z.string(), z.array(PropKeyframeSchema)).optional(),
  presetBlocks: z.array(PresetBlockSchema).optional().default([]),
});
export type Layer =z.infer<typeof LayerSchema>;

export const CompositionSchema = z.object({
  id: z.string(),
  name: z.string(),
  width: z.number().int().positive().default(1920),
  height: z.number().int().positive().default(1080),
  fps: z.number().int().positive().default(30),
  totalFrames: z.number().int().positive().default(90),
  background: z.string().default('#111318'),
  workArea: z.tuple([z.number().int().min(0), z.number().int().min(1)]).default([0, 90]),
  layers: z.array(LayerSchema),
});
export type Composition = z.infer<typeof CompositionSchema>;

export const AssetKindSchema = z.enum(['svg', 'image', 'audio', 'font']);
export type AssetKind = z.infer<typeof AssetKindSchema>;

export const AssetSchema = z.object({
  id: z.string(),
  name: z.string(),
  kind: AssetKindSchema,
  mimeType: z.string(),
  sizeBytes: z.number().int().nonnegative(),
  s3Key: z.string(),
  url: z.string(),
  width: z.number().int().positive().nullable().optional(),
  height: z.number().int().positive().nullable().optional(),
  durationSec: z.number().nonnegative().nullable().optional(),
  waveformPeaks: z.array(z.number()).nullable().optional(),
  fontFamily: z.string().nullable().optional(),
  uploadProgress: z.number().min(0).max(100).optional(),
  createdAt: z.string().optional(),
});
export type Asset = z.infer<typeof AssetSchema>;

export const ProjectDataSchema = z.object({
  id: z.string(),
  name: z.string(),
  mainCompositionId: z.string(),
  compositions: z.array(CompositionSchema).min(1),
  textStyles: z.array(TextStyleSchema).default([]),
  favoriteFonts: z.array(z.string()).default([]),
  recentFonts: z.array(z.string()).default([]),
});
export type ProjectData = z.infer<typeof ProjectDataSchema>;
