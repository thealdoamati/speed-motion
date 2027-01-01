# Engine

Everything is in `apps/editor/src/`. There is no `packages/core`.

## Two render paths
| Path | Where | Technique |
|---|---|---|
| Preview | `components/CanvasStage.tsx` | DOM + CSS `transform` per layer (not Canvas) |
| Export | `services/exportService.ts` → `renderFrame()` | Canvas 2D, frame by frame |

⚠️ Known: these are two implementations and may diverge (see "Export gaps").

## Evaluating a layer
1. `evaluateProperty(keyframes, base, frame, fps)`, per prop (`interpolation.ts`).
2. `evaluateLayerTransform`: the 9 props.
3. `evaluateWorldTransform`: adds the parent recursively (position rotated/scaled by the parent; scale multiplies; rotation adds). Cycle guard through `visited`.
4. `evaluateLayerWithPresets` (`presets.ts`): applies `presetBlocks` on top.

## Transform order (canvas and CSS)
`translate(center + position)` → `rotate` → `scale(%/100)` → `translate(-anchor)`. Covered by `test/item4-transform-panel.test.tsx`.
Layers are drawn back to front (`[...layers].reverse()`; index 0 = front). `solo` filters; `audio` is not drawn.

## Interpolation (AE model)
- Before the first or after the last keyframe: that keyframe's value; without keyframes: `base`.
- Segment k0→k1 (`evaluateSegment`):
  - `out.type === 'hold'` on k0 → constant value.
  - `linear` on both sides → lerp.
  - otherwise a cubic Bézier: `x1 = out.influence`, `x2 = 1 − in.influence`; handle height = `speed × influence × duration`.
  - `auto-bezier`: speed = (next − previous)/Δt.
  - As in After Effects, handles may cross (each influence goes up to 99%); **Smooth 70/70** is `cubic-bezier(0.7, 0, 0.3, 1)`, also available as the `smooth-70` preset curve. `solveBezierX` = Newton (6 iterations) + bisection (16).
- `fps` only matters for speed (units/second). `createKeyframe` rounds values to 2 decimals.

## Presets (`presetBlocks`)
`evaluateLayerWithPresets`: t = (frame − start)/duration, clamped 0 to 1; `preset.evaluate(t, params)` returns a delta:
| Delta | Rule |
|---|---|
| x, y, rotation | **add** |
| scale, opacity | **multiply** (scale applies to X and Y) |
| blur | **adds** (px); preview = SVG `feGaussianBlur` (σ = blur/2, in quadrature with motion blur), export = `ctx.filter`; `bakePreset` ignores it |

Blocks outside their range stay at t=0 (before) or t=1 (after). Details in [presets.md](presets.md).

## Easings (`engine/easing.ts`)
`easeCurve(t, curve)` + functions (`outBack`, `springOut`, `outQuart/Quint`, `inQuart`, `outExpo`…) and `CURVE_OPTIONS`, re-exported by `presets.ts`. The fluid preset library is in `engine/presetLibrary.ts`.

## Motion blur
Exposure per project: `project.shutter`, in frames (default 0.5 = 180°). In Create it comes from the plan: low 0.2, normal 0.5, high 1.2. ⚠️ `ProjectDataSchema` and the database do not store the field yet.
`isMotionBlurActive(layer, frame)` (`presets.ts`): on if `layer.motionBlur`; blocks covering the frame that all set `motionBlur:false` turn it off.
- **A single renderer** (`renderLayerWithMotionBlur`, `exportService.ts`): floating point average of sub-frames (`blurAccumulator.ts`, WebGL2; summing in 8 bits shifted colors and flickered) over `[frame±SHUTTER/2]`; the sample count follows the displacement (`motionBlurDisplacement`, including text units and letter spread).
- **Text and SVG** are rasterized once (`rasterCache.ts`, about 2× the scale) and then transformed; redrawing the vector every frame made slow zooms jump. In preview, text/SVG with changing scale also use that canvas.
- **Export**: up to 64 samples, at composition resolution.
- **Preview** (`MotionBlurCanvas.tsx`): same computation at screen resolution, up to 32 samples, only when displacement exceeds about 0.75 px. Glass layers and text being edited stay in the DOM.

## Text (`engine/textAnimators.ts`)
`evaluateTextUnits(textConfig, frame, fps)` → units (`characters`/`words`/`lines`) with x, y, scale, rotation, opacity, blur, tracking, maskReveal.
- Without animators: one unit with the whole text.
- Per unit: `unitPct = idx/total*100`; animates only inside `[min(start,end)+offset, max(...)+offset]`.
- Stagger: `evalF = frame − idx × staggerFrames`. An animator with `reverse`: `evalF = 2·min + total − frame − idx·stagger`.
- Timeline span: `animatorSpan(anim, content)` → `{start,end,kfEnd}`; `SET_TEXT_ANIMATOR_SPAN` remaps the keyframes.
- Kerning: `engine/kerning.ts` (`measureKerning`) applied as margin on the units.
- Several animators: x/y/rotation/blur **add**, scale/opacity **multiply**, tracking adds `×0.05`.
- `counter`: ignores splitting; progress = animator opacity (0 to 1) → interpolates `from→to` (optional thousands separator).
- `wordHighlight`: the color shows if `scaleX > 5` on the target word; it does not animate the transform.
- `cursorBlink`/`maskReveal`: flags consumed by the preview.
- Text preview: `CanvasStage.renderLayerContent`; thumbnail: `TextPresetPreviewCanvas.tsx`.

## MP4 export (`exportCompositionToMp4`)
[Mediabunny](https://mediabunny.dev): H.264 `CanvasSource` + 192 kbps AAC audio, mixed in a 48 kHz `OfflineAudioContext` (per frame gain through `computeAudioGainAtFrame`). Even dimensions, bitrate proportional to fps, `imageSmoothingQuality = 'high'`. Requires WebCodecs (Chrome/Edge). Cancelable through `AbortSignal`.

## ⚠️ Export gaps (`renderFrame`)
- Precomp needs `compositions`; `App.tsx` does not pass it to `TopBar`, so precomps come out empty.
- Images/SVG only show if already loaded in the cache (`preloadLayerImages`).
- Lottie and animated SVG in the Export menu only show a toast.

## Other utilities (`interpolation.ts`)
`formatTimecode` (HH:MM:SS:FF), `migrateProjectTo30Fps` (legacy, tests only), `GRAPH_CHANNEL_META`, `PROP_META`.

## Vector shapes (`engine/vector.ts`)
`readSvg` converts SVG into cubic bezier parts (transforms, simple CSS classes, holes, linear/radial gradient, outline). Contours whose boxes do not touch become separate parts. What cannot be reproduced (image, text, filter, mask, clip, dashes) returns a `reason` and nothing changes. `splitIntoParts` (action `SEPARATE_SVG`) replaces the layer with a group with the same id, animation and presets, plus one `path` layer per part; `groupSvg` does that on import (2 to 40 parts). `drawVector` is used by preview (`VectorCanvas`) and export. ⚠️ Width/height of a `path` layer do not resize the drawing (use scale).

## Shapes: fill and effects (`engine/shapeStyle.ts`)
**Single renderer**: `renderShapeCanvas(layer, res)` draws the shape (outer effects → fill/glass → inner effects) on a local canvas; **export** (`drawLayerToContext`) and **preview** (`components/ShapeFx.tsx`) use the same function. A solid shape without effects stays in the DOM (`needsShapeCanvas`). `resolvePaint`/`resolveEffects` handle compatibility with `fill`/`fillSecondary`.

- **Fluid background** (`paint.type = 'fluid'`, `engine/fluid.ts`): a WebGL2 shader depending only on settings and time in seconds, so preview and export match. Draws with a longest side of up to 960 px and upscales. Without WebGL2 it becomes a linear gradient. Only `paint.angle` and colors accept keyframes (animating speed would make the drawing jump).
- Gradient: CSS/Figma geometry (linear by angle, radial farthest corner, angular = `createConicGradient`, diamond = L1 rings).
- Effects: canvas blur does not follow the transform, so `blurFilter` multiplies by `res` (σ = blur/2, same as CSS shadow). Outer shadows and glows are punched out under the shape.
- **Liquid glass**: (1) background = blur → **lens refraction** → saturation. The refraction map (`glassMap`, built from the shape SDF) feeds the `feDisplacementMap` of an SVG `backdrop-filter` in preview (`ShapeFx.tsx`, `glassMapDataUrl`) and direct bilinear sampling on export (`drawGlassBackdrop`, in local space, so rotation and scale work). `refraction = 0` falls back to `blur+saturate`. (2) On top: tint, surface shine, edge light, outline shadow, bevel line and specular border on two opposite corners; outside, halo and soft shadow. Variants in `GLASS_VARIANTS`. Chromium only in preview. ⚠️ Glass sees only what is below it on the same canvas: inside mask/matte/motion blur the background disappears (motion blur is ignored on glass layers); in preview, a layer with opacity below 100 becomes a "backdrop root".

## Masks (`engine/mask.ts`)
`layer.mask` (see [schema.md](schema.md)). Preview: `mask-image` with an SVG data URL (`maskSvgDataUrl`, blur = `feather/2`, invert through `<mask>`). `follow` → the mask lives inside the transformed node; fixed → a `.canvas-mask-fixed` container without transform around it. Export: `drawLayerToContext` renders the layer to a temporary canvas (pooled by depth), applies `destination-in`/`destination-out` with the shape and composites. Canvas editing: dashed outline (drag = move, Shift locks the axis; handle = resize).
- **Freeform (pen):** `shape: 'path'`, `points[]` (vertex + relative bezier handles); starts **open** (`closed:false`, outline only) and clips only after being closed by clicking the first point; `maskPathD` builds the SVG path/`Path2D`. With fewer than 3 points it does not clip (`isMaskActive`). Pen tool (`P`): click = vertex, drag = curve, click the first point to close, Enter/Esc ends. Editing: drag vertex/handles, Alt+click removes a vertex, double click toggles corner/smooth, Shift locks the axis.
- **Track matte (`layer.matte`):** uses another layer as a mask (`mode` alpha/alphaInverted, `hide`). Export composites with `destination-in/out`; preview uses a PNG data URL per frame (`matteMaskUrl`, up to 800 px). `matteHiddenIds` hides the matte in preview and export. The matte follows its own animation.

## Animated properties (`engine/animatedProps.ts`)
Color, gradient (angle/center/stops), glass, effects, radius/size and mask use `layer.animated[path]` (see [schema.md](schema.md)). `resolveAnimatedLayer(layer, frame)` applies them at the start of `drawLayerToContext` (export) and in `CanvasStage`/`RightPanel` (preview/inspector). Progress uses the same AE easing (`evaluateSegment` with values 0→1); colors interpolate in RGBA, mask points one by one (same number of points, otherwise a step). Editing: the diamond in the inspector (`TOGGLE_PROP_KEYFRAME`); editing an animated property on a frame writes a keyframe there and keeps the base (`reconcileAnimatedEdit`). ⚠️ Not shown in the graph editor yet.

## Groups (`engine/groups.ts`)
A group is a `null` layer with `isGroup`. A member has `parentId` pointing to the group and **no** `parentFrame` (with `parentFrame` it is ordinary parenting). A member position is in group space. `evaluateLayerWithPresets` composes transform, opacity, blur and presets (`composeWithGroup`); `resolveGroups` passes down visibility, solo, lock, motion blur and duration (preview, export and audio). `commitSnapshot` keeps members right below the group. Group/ungroup: `state/groupActions.ts`.
⚠️ Mask, matte and own effects do not apply to a group. A layer linked to a member follows only its transform, not the group presets.

## Several layers
The marking is `selectedLayerId` + `multiSelection`. Presets (`APPLY_PRESET`/`APPLY_TEXT_PRESET`) and Delete apply to all. Moving a bar uses `MOVE_LAYERS_IN_TIME` (`state/timeShift.ts`): it takes keyframes, `animated`, `presetBlocks` and text animators; trimming an edge does not move animation. `STAGGER_LAYERS` staggers in marking order; with a single group, its pieces from left to right. Drags (`recordHistory: false` until release) undo to before the first step (`dragBase` in `editorReducer`).
