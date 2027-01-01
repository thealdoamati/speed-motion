# UI

Philosophy: **quiet UI**. Monochrome, hairlines, no shadows outside popovers, [Lucide](https://lucide.dev) icons (`strokeWidth={1.5}`, class `ui-icon`). Do not change the look unless asked.
Actual stack: React 18 + plain CSS (`styles/*.css`) + `useReducer`. ⚠️ No Tailwind, shadcn, Zustand or TanStack Query.

## Screens (`Root.tsx`)
The app opens on the **Create** screen (`components/create/`, own CSS `create.css`): request → questions → script → studio. It has its own style (rounded, inspired by HeroUI, color only for AI) and is AI first. "Full editor" or "Open in editor" goes to the editor; `?editor` goes straight there.

## Layout (`App.tsx`)
```
┌──────────────────────── TopBar (44px) ───────────────────────┐
│ LeftPanel 240px │   CanvasStage (flex)    │ RightPanel 280px │  ← .workspace-middle
├──────────────────────────────────────────────────────────────┤
│ BottomDock (height 280 by default, resizable)                │
└──────────────────────────────────────────────────────────────┘
+ CommandPalette (modal) + ToastContainer + drop overlay
```
Side panels collapse with `[` and `]`.

## Panels → code
| Panel | File | Content |
|---|---|---|
| TopBar | `components/TopBar.tsx` | project name, resolution, menu, Export (real MP4; Lottie/SVG simulated), theme |
| LeftPanel | `LeftPanel.tsx` | `media` / `presets` tabs (category chips, animated thumbnails) |
| CanvasStage | `CanvasStage.tsx` | artboard, V/T/Q/H tools, zoom, handles, anchor, playback pill, Figma import (mock) |
| RightPanel | `RightPanel.tsx` + `properties/` | timeline block, params, audio, transform, typography, animators, appearance, time |
| BottomDock | `BottomDock.tsx` | AI / Timeline / Graph; easing bar |
| TimelineView | `TimelineView.tsx` | layer bars, keyframes, presetBlocks, work area |
| GraphEditorView | `GraphEditorView.tsx` | value/speed curves per channel |
| CommandPalette | `CommandPalette.tsx` | Actions, Layers, Presets, MCP (⚠️ toast only) |
| Helpers | `FontPicker`, `KeyframeGlyph`, `TextPresetPreviewCanvas`, `ToastContainer` | |

## Tokens (`styles/tokens.css`)
Theme through `data-theme="dark|light"` on `<html>` (stored in `localStorage` `speed-motion-theme`).
| Token | Dark | Light |
|---|---|---|
| `--bg` | #0E0E0E | #FAFAF9 |
| `--bg-stage` | #090909 | #F1F1EF |
| `--surface-1` / `-2` | #161616 / #1C1C1C | #FFFFFF / #F4F4F3 |
| `--text-primary` | #EDEDED | #111111 |
| `--text-secondary` | #8A8A8A | #6B6B6B |
| `--text-tertiary` | #5A5A5A | #A1A1A1 |
| `--accent` (selection/focus) | #FFFFFF | #000000 |
| `--border` / `--border-strong` | 7% / 12% white | 7% / 12% black |
| Hover/active | `--surface-hover`, `--surface-active` | same |
| Timeline | `--track-bar(-selected)`, `--keyframe-idle`, `--grid-line(-major)`, `--work-area` | |

Color exception (graph editor only): `--graph-position` #7AA7FF, `--graph-scale` #7FD1AE, `--graph-rotation` #F2B77A, `--graph-opacity` #C9A2F5.
Shadows: only `--shadow-popover`, `--shadow-pill`.

## Typography and measures
| Item | Value |
|---|---|
| Sans | Inter 400/500 (`@fontsource/inter`) |
| Mono (timecode, numbers) | Geist Mono 400/500 (`--font-mono`, `.mono`, `.tabular`) |
| Sizes | `--text-11/12/13/15` (13px base) |
| Radii | `--radius-control` 6, `--radius-panel` 10, `--radius-canvas` 14 |
| Spacing (4px grid) | `--sp-1…8` (4 to 32px) |
| UI motion | `--ease-ui`, `--dur-fast` 120ms, `--dur-ui` 180ms |
| Layout | `--topbar-h` 44, `--left-panel-w` 240, `--right-panel-w` 280 |

## CSS conventions
- `styles/editor.css` imports `editor/*.css` by area (the order matters). Shared classes: `.popover`, `.popover-item`, `.inspector-section(-title)`, `.panel-tabs`, `.btn-ghost-sm`, `.pill-btn`, `.kbd-hint`.
- Focus: `:focus-visible` 2px outline in `--accent`.
- Draggable numeric inputs: `ScrubNumber`/`ScrubRow` in `properties/controls.tsx` (Shift = fine).

## ⚠️ Known
- Literal colors outside tokens: `GRAPH_CHANNEL_META.color` in `interpolation.ts` (duplicates `--graph-*`), default layer color and `word-highlight`.
- `RightPanel.tsx`, `CanvasStage.tsx`, `TimelineView.tsx`, `editorReducer.ts` are over 900 lines; touch with care.
- UI text is in English, no i18n.

## Elements
- Top: the composition popover has resolution, duration (s) and fps (24/25/30/50/60).
- Presets tab: All / In / Out / Effects / Text; "apply to" only on In/Out and Text.
- Timeline: motion blur button next to the layer name; preset/animator blocks with handles; scissors button splits the layer at the playhead; dragging layers reorders.
- Inspector → Transform: align to composition row (`ALIGN_LAYER`), motion blur, anchor, 3×3 anchor mover.
- Projects: ⋯ menu → **Projects…** (`ProjectsModal.tsx`, `services/projectLibrary.ts`): local library in IndexedDB (save, open, new, delete, download/import `.motion.json`); a saved project autosaves and reopens next time.
- Timeline: Position, Scale and Anchor show on one line (X·Y) with the current value in the names column; dynamic properties (`layer.animated`) have their own row. The graph editor opens in speed mode.
- Timeline: the names column is resizable (stored in `motion.tl.namesW`); double click renames (`RENAME_LAYER`); the dot next to the name opens the label color palette (`SET_LAYER_LABEL_COLOR`).
- Inspector system: 12/600 section titles; 28px rows; `.sub-title` groups rows; repeated items (stops, effects, animators) are flat lists with dividers; actions in full width `.btn-ghost` at the end of the group; no cards or loose borders.
- Inspector: collapsible sections (state in `motion.inspector.folded`); Appearance and Effects are separate sections (`ShapeStyleSection part="fill" | "effects"`).
- Pick whip: a spline icon on each timeline row; drag to another layer to set the parent, a simple click unlinks. There is also "Parent" in the inspector.
- Next to it, the **layer mask** whip sets the track matte; the buttons use their own tooltip (`.tl-tip`).
- Inspector → Mask section (+ Rectangle / + Ellipse / + Pen; use another layer as mask; shape, follow layer, position, size, round, feather, invert).

## Shapes (Shape tool)
Rectangle (radius 0), Rounded rectangle, Circle, Ring, Pill and **Solid (background)**: a composition sized rectangle created below all layers. Scale goes up to 5000%.

## Canvas handles
A selected layer shows 4 corner handles (on **shapes** they change width/height, keeping scale and radius; otherwise free X/Y scale; **Shift** = proportional) and a rotation handle above. Constant size through `--hs`. `SET_PROP_VALUE` accepts `independent` to ignore the scale link.

## AI panel (dock)
The **AI** tab (three dots in the `--ai-1..3` colors, `create/Dots.tsx`, the only use of color) comes before Timeline/Graph (`BottomViewMode = 'timeline' | 'graph' | 'ai'`). `components/AiPanel.tsx`: empty state with suggestions, message thread and composer (Enter sends, Shift+Enter breaks a line), "+" button with connectors (Figma and link by URL; file for image/GIF/video), removable reference chips. The panel stays mounted. ⚠️ Interface only: there is no backend for it yet.

## Visual pattern
Editor and Create screen share it: `--create-page` background, loose rounded panels, pill tabs and buttons (`--create-rail` / `--create-raised`). Still monochrome; color belongs to AI. A new panel in the editor follows this pattern.
