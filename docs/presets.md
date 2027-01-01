# Presets

## Motion presets: `apps/editor/src/engine/presets.ts` (`MOTION_PRESETS`, plus the fluid library in `engine/presetLibrary.ts`)
Each preset: `{ id, name, category, description, defaultDuration, defaultParams, evaluate(t, params) }`. No keyframes: they are `presetBlocks` evaluated in `evaluateLayerWithPresets`.
- `defaultDuration` (30 fps frames) is multiplied by `DURATION_SCALE = 1.3` (except **Camera**) when `MOTION_PRESETS` is built.
- Params: `distance` px, `intensity`, `curve` (inspector select, `CURVE_OPTIONS`), labels in `PARAM_LABELS`.
- Categories: **Entrances**, **Exits** (group `io`); **Emphasis**, **Camera**, **Transitions** (group `fx`), see `presetGroup(id)`.
- `PresetDelta` (`types/motion.ts`): `x`, `y`, `rotation`, `blur` (px) add; `scale`, `scaleX`, `scaleY`, `opacity` multiply (squash and stretch = independent `scaleX`/`scaleY`).
- Easings in `engine/easing.ts` (`easeCurve`), including `quart-out`, `quint-out`, `expo-in-out`, `circ-out`, `soft-back-out`, `spring`.

### Fluid library (`presetLibrary.ts`, `PRO_PRESETS`)
Families (per direction where it applies): **Glide**, **Blur Glide**, **Settle**, **Whip**, **Drift**, fades, blurs, Zoom, Twist, Unfold/Fold, Stretch, Flip X, Squash Land, Spring, Anticipate, Arc, exits; emphasis (Breathe, Wobble, Blur Pulse, Stomp…); transitions (Whip Pan, Zoom Through, Spin Blur, Flash Cut, Glitch Blur); camera (Push Out, Pan, Rack Focus, Drift Cam).
Principles used: slow in/slow out, anticipation, follow through/overshoot, arcs, squash and stretch preserving volume, blur proportional to speed. Values are design choices.
- **Preset blur** (`delta.blur`): preview = SVG `feGaussianBlur` wrapper (σ = blur/2, combined in quadrature with motion blur); export = `ctx.filter = blur()` in `drawLayerToContext`; thumbnail through CSS filter. ⚠️ `bakePreset` ignores blur. **Liquid glass** layers ignore preset blur and motion blur.

### Match Cut
Pairs `cut-<up|down|left|right|zoom>-out` (Exits) and `-in` (Entrances): a single 70/70 movement split in half. The leaving layer accelerates and disappears in a hard cut at peak speed; the entering one continues from there and decelerates. For the cut to vanish into the movement, the leaving one ends one frame before the other starts, with the **same duration and distance**. Works on groups. In code, `cutPoint()` from `video/pieces.ts` makes the pair.

## How it is applied
| Action | Result |
|---|---|
| Click / drag onto the layer / command palette | `APPLY_PRESET` (non destructive, `presetBlocks`) |
| Mode (Presets tab → In / Out → apply to) | `presetMode`: **Auto** (entrances at the start, exits at the end), **In**, **Out**, **Both** (2 blocks). A preset opposite to the direction plays with `reverse` (`presetPlacements`) |
| `fx` group | always at the playhead, ignores the mode |
| Replacement | a new block only replaces overlapping blocks **of the same group** (`withBlocks`); effects coexist with entrances/exits |
| Side effect | turns on `layer.motionBlur` |
| Block | `motionBlur` (default true), `reverse`; edit in the inspector (start, duration, params, reverse, motion blur) |
| Timeline | end handles resize; drag moves; block menu: "Convert to keyframes" (`bakePreset`, the only path that bakes) |

⚠️ Known: `bakePreset` ignores `PresetDelta.blur`; movement durations scale with fps when applied (`fps/30`).

## Text presets: `engine/textAnimators.ts` (`TEXT_PRESETS`, plus `engine/textPresetLibrary.ts`)
They produce a `TextAnimator` through `buildAnimator(startFrame)` (keyframes in 30 fps frames). Applied with `APPLY_TEXT_PRESET` (same `presetMode`; `def.kind === 'out'` is an exit, the rest entrances; opposite → `animator.reverse`). Overlapping animators are replaced; turns on `layer.motionBlur`.
- They show as blocks on the text layer row (move/resize → `SET_TEXT_ANIMATOR_SPAN`; right click removes; reverse in the inspector).
- Categories (`TextPresetCategory`, chips in the panel): **Typing**, **Characters**, **Words**, **Lines**, **Effects**, **Exits**. Helpers `seg`/`fade`/`settle` in `textPresetLibrary.ts`.

## Creating a motion preset
1. Add an object to `RAW_PRESETS` (`presets.ts`): unique kebab-case `id`, `name`, `category`, `description`, `defaultDuration`, `defaultParams`.
2. `evaluate(t, params)` with `t` ∈ [0,1] → `PresetDelta` (opacity 0 to 1, scale 1 = no change).
3. New param? Add a label in `PARAM_LABELS`. Curve: use `easeCurve`.
4. New category: `PresetCategory` (`types/motion.ts`), `GROUPS` (`LeftPanel.tsx`) and `presetGroup`.
5. The thumbnail (`PresetPreviewShape`) animates through `preset.evaluate`, nothing to do.
6. Test: `test/presets-advanced.test.tsx`, `test/item3-preset-blocks.test.tsx`; `pnpm test`.

## Creating a text preset
Add it in `textPresetLibrary.ts` through `make(id, name, category, description, f => ({ basedOn, stagger, props, options }), kind)` (or an item in `BASE_TEXT_PRESETS` with `buildAnimator(f)`); keyframes are relative to `f`. Schema in [schema.md](schema.md); tests in `test/block2-text.test.tsx`, `test/layer-ops.test.tsx`.

No text preset uses `maskReveal` (entrances start at opacity 0 instead of being clipped by a mask); the option still exists in the schema. **Counter** has start/end value, decimals and separator editable in the animator inspector.
