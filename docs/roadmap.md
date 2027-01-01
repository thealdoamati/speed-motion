# Roadmap

## Done
- Create screen: request → questions → script → video, with chat (text and voice), manual adjustments, undo and export
- AI understanding the request, writing the script and handling the adjustment chat
- Editor: layers (shapes, SVG, image, audio, precomp, text, null), motion parenting (`evaluateWorldTransform`)
- Keyframes with AE easing (`speed/influence`, hold, auto bezier), Easy Ease F9, copy/paste, move, snap
- Timeline + graph editor (value/speed)
- Transform with compensated anchor (`MOVE_ANCHOR_COMPENSATED`)
- Motion presets as `presetBlocks` (see [presets.md](presets.md)) and text presets; In/Out/Both/Auto modes and "Reverse"
- Preset and text animator blocks on the timeline (move/resize)
- Per layer motion blur (real on export, approximated in preview)
- Split at playhead, reorder layers by drag, align to composition, Shift axis lock
- Configurable composition duration and fps (`SET_FPS`)
- Text: typography, Google Fonts, custom fonts, per character/word/line animators
- Audio: waveform, fades, volume; mixed on export
- Asset upload → MinIO/Postgres (with local fallback)
- MP4 export (H.264 + AAC) with progress and cancel
- Undo/redo, light/dark theme, command palette
- Layer masks (rectangle/ellipse, pen), track matte
- Gradients, Liquid Glass and layer effects on shapes; shared preview/export rendering
- Animatable properties (`layer.animated`): color, gradient, glass, effects, mask, size and radius
- Local project library (IndexedDB + `.motion.json`, autosave)

## In progress
- The graph editor does not show the dynamic properties (color, gradient, effects, mask); only the timeline does

## ⚠️ Known bugs and gaps
| # | Problem | Where |
|---|---|---|
| 1 | Persistence is local only; `PUT /api/projects/:id` has no caller and there is no `GET` | `server.ts`, editor |
| 2 | There is no MCP server (`apps/mcp`); "Send prompt to MCP" only shows a toast | `CommandPalette.tsx` |
| 3 | Export: precomps come out empty; no `maskReveal` | `exportService.ts`, `App.tsx` |
| 4 | Lottie/SVG in the Export menu are simulated (toast) | `TopBar.tsx` |
| 5 | Reducer actions without UI: `COPY_SELECTED_LAYER`, `PASTE_LAYER`, `DUPLICATE_LAYER`, `SET_LAYER_PARENT` | `editorReducer.ts` |
| 6 | `TextStyle`/`textStyles`/`styleId`, `ProjectAsset` unused | schema / prisma |
| 7 | Figma import is a mock | `demoScene.ts` |
| 8 | `bakePreset` ignores `PresetDelta.blur`; text presets do not scale with fps | engine |
| 9 | `fps` is not constrained by the schema | `schema` |
| 10 | Large components: `CanvasStage.tsx`, `TimelineView.tsx`, `RightPanel.tsx`, `editorReducer.ts` | editor |
| 11 | jsdom tests print "getContext not implemented" (they pass) | tests |
| 12 | No login or per person limits: see [security.md](security.md) before publishing | `apps/api` |

## Out of scope (do not start unless asked)
- Transcription
- Podcast cuts
- Background video
- Auth / multi user
- Deploy

## Suggested next steps
1. Server persistence: editor ↔ `PUT/GET /api/projects` with `ProjectDataSchema`
2. Unify preview and export rendering and close the export gaps
3. Multiple masks; dynamic properties in the graph editor
4. Create `apps/mcp` on top of the API
