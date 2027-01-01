# Schema

Source: `packages/schema/src/index.ts` (Zod, v3). Types are re-exported in `apps/editor/src/types/motion.ts`.
Persistence: `packages/db/prisma/schema.prisma` (see the end). Docs: [Zod](https://zod.dev).

## Hierarchy
`ProjectData` → `compositions[]` → `layers[]` → `keyframes{prop: Keyframe[]}` + `presetBlocks[]` + `text?`

## ProjectData
| Field | Type | Note |
|---|---|---|
| id, name | string | |
| mainCompositionId | string | |
| compositions | Composition[] (min 1) | |
| textStyles | TextStyle[] = [] | ⚠️ unused by the UI |
| favoriteFonts, recentFonts | string[] = [] | |

## Composition
| Field | Type | Default |
|---|---|---|
| id, name | string | |
| width / height | int > 0 | 1920 / 1080 |
| fps | int > 0 | 30; the UI offers 24/25/30/50/60 (⚠️ not restricted by the schema) |
| totalFrames | int > 0 | 90 |
| background | string | `#111318` |
| workArea | [int ≥0, int ≥1] | [0, 90] |
| layers | Layer[] | top of the list = front |

## Layer
| Field | Type | Note |
|---|---|---|
| id, name | string | |
| kind | enum | rounded-rect, circle, ring, pill, path, svg, image, audio, precomp, text, null |
| parentId | string? \| null | parenting (`SET_LAYER_PARENT` rejects cycles and records `parentFrame` = current frame). With `parentFrame` the child stays where it was on that frame and follows the parent before and after, as in After Effects (D = P(f)·P(f0)⁻¹, no jump on the link frame). Without `parentFrame` (old projects) it inherits position/rotation/scale from the start. Opacity is never inherited |
| parentFrame | int? \| null | link frame (see `parentId`) |
| isGroup | boolean? | a `null` layer that groups; members have `parentId` pointing to it and no `parentFrame` (they also inherit opacity and presets, see engine.md) |
| labelColor | string? | layer label color on the timeline |
| scaleLinked | bool = true | |
| visible / locked / solo | bool | true / false / false |
| startFrame / endFrame | int | layer range (end inclusive when rendering) |
| startOffset | int = 0 | media/precomp offset |
| width / height | number = 200 | |
| fill, fillSecondary, stroke, strokeWidth, cornerRadius | color / number? | |
| svgMarkup, assetId, mediaUrl, compositionId | string? | by kind |
| audio | AudioConfig? | |
| text | TextConfig? | |
| base | BaseTransform | static value of the properties |
| keyframes | KeyframesMap | |
| animated | Record<path, PropKeyframe[]>? | keyframes of dynamic properties (`PropKeyframe`: id, frame, value number/color/`MaskPoint[]`, easing). Paths: `fill`, `fillSecondary`, `stroke`, `width`, `height`, `cornerRadius`, `strokeWidth`, `paint.angle/cx/cy`, `paint.stop.<i>.color/pos/opacity`, `glass.<field>`, `effect.<id>.<field>`, `mask.x/y/width/height/radius/feather/points`. The layer base value is untouched |
| presetBlocks | PresetBlock[] = [] | |
| motionBlur | boolean = false | per layer motion blur switch |
| paint | Paint? | `type` solid/linear/radial/angular/diamond/fluid/glass, `fluid` (`speed` 0..100, `scale` 20..300, `stretch` 0..100, `seed`; colors in `stops`, direction in `angle`), `angle` (degrees, 0 = up), `cx/cy` (0..1), `stops[]` (`pos, color, opacity`), `glass` (`variant` regular/clear/tinted/frosted/dark, `blur, refraction, depth, glow, saturation, tint, tintOpacity, rim, shadow`). Absent ⇒ `fill` (+ `fillSecondary` = linear 135°) |
| vector | VectorShape? | `path` layers only: `paths[]` (`points` = `MaskPoint`, relative to the center; `closed`), `fillRule`, `lineCap`, `lineJoin`, `miterLimit`, `gradient?` (`type` linear/radial, `coords`, `matrix`, `stops`). Color in `fill`, outline in `stroke`/`strokeWidth` |
| effects | LayerEffect[]? | `type` dropShadow/innerShadow/outerGlow/innerGlow, `enabled, color, opacity, x, y, blur, spread`. Absent ⇒ rounded-rect uses the default shadow; `[]` ⇒ no effects. Circle/rectangle/pill only |
| mask | LayerMask? | `enabled, shape (rect/ellipse/path), closed? (path: false = open, outline only, no clipping; absent = closed), points[] (MaskPoint: x, y, inX/inY, outX/outY), follow, invert, x, y, width, height, radius, feather` (px; x/y relative to the layer center if `follow`, otherwise to the composition) |

## Keyframe / Easing
| Entity | Fields |
|---|---|
| Keyframe | `id`, `frame` (int ≥0), `value` (number), `easing` |
| KeyframeEasing | `in: EasingSide`, `out: EasingSide` |
| EasingSide | `type` (`linear`\|`bezier`\|`hold`\|`auto-bezier`), `speed` (units/s, =0), `influence` (0.01 to 100, =33.33) |
| BaseTransform | anchorX/Y=0, positionX/Y=0, scaleX/Y=100, rotation=0, opacity=100 (0 to 100), volume=100 |
| KeyframesMap | one Keyframe list per prop: anchorX/Y, positionX/Y, scaleX/Y, rotation, opacity, volume |
| AnimatableProp | enum of the 9 props above |

## PresetBlock
`id`, `presetId` (id in `MOTION_PRESETS`), `start` (int ≥0), `duration` (int ≥1), `params` (`Record<string, number|string>`).

## Text
| Entity | Fields |
|---|---|
| Typography | fontFamily='Inter', fontSource (google/custom/system), fontAssetId?, fontWeight 100 to 900=500, fontSize 6 to 600=64, tracking=0, leading 0.5 to 4=1.15, color='#EDEDED', align (left/center/right), styleId? (⚠️ unused) |
| TextConfig | content, mode (point/paragraph), boxWidth?, boxHeight?, typography, animators[] |
| TextAnimator | id, name, `reverse?`, properties (positionX/Y, scaleX/Y, rotation, opacity, blur, tracking → Keyframe[]), rangeSelector, options? |
| TextRangeSelector | basedOn (characters/words/lines), start/end/offset (Keyframe[] in %), staggerFrames=1 |
| animator.options | maskReveal, cursorBlink, wordHighlight{color, targetWordIndex}, counter{from,to,thousands,decimals} |
| TextStyle | id, name, typography (⚠️ unused) |

## Audio and Asset
| Entity | Fields |
|---|---|
| AudioConfig | fadeInFrames=0, fadeOutFrames=0, muted=false |
| Asset | id, name, kind (svg/image/audio/font), mimeType, sizeBytes, s3Key, url, width?, height?, durationSec?, waveformPeaks?, fontFamily?, uploadProgress? (client only), createdAt? |

## Prisma (`packages/db/prisma/schema.prisma`)
| Model | Key fields |
|---|---|
| Project | id (cuid), name, mainCompositionId, favoriteFonts/recentFonts (Json) |
| Composition | projectId, width, height, fps, totalFrames, background, workStart, workEnd, **layers (Json)** |
| Asset | uppercase kind enum (SVG/IMAGE/AUDIO/FONT), s3Bucket, s3Key (unique), url, … |
| ProjectAsset | PK (projectId, assetId), ⚠️ never written |
| TextStyle | projectId, name, typography (Json), ⚠️ never written |

⚠️ Known:
- Layers, keyframes and presetBlocks live in a single JSON per composition (no `Layer`/`Keyframe` tables).
- The editor keeps its own model: `project` (`ProjectMeta`) + `layers` + `workArea` in one snapshot (`EditorSnapshot`), **not** `ProjectData`. `ProjectMeta` has no `id`/`compositions`.
- There is a single migration (`0001_init_motion_schema`).

## Layer Gaussian Blur
`layer.blur` (px, ≥ 0, optional; applied σ = blur/2) is its own animatable property (`animated.blur`); it shows as the **Gaussian Blur** effect in the inspector (`SET_LAYER_BLUR_EFFECT` adds or removes it). It is **independent** of preset blur (`delta.blur`) and motion blur; preview = SVG `feGaussianBlur`, export = `ctx.filter`. On liquid glass only this explicit blur applies.
