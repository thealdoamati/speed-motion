# Technical decisions

Format: decision → why. Places where the code differs from the original plan are marked with ⚠️.

## Rendering and animation
- **Own engine in Canvas 2D + DOM, not Remotion.** After Effects style easing (`speed/influence`), a graph editor and interactive scrubbing require evaluating any frame synchronously and cheaply; Remotion renders React per frame and does not suit live editing. Export uses WebCodecs ([Mediabunny](https://mediabunny.dev)) in the browser, with no render server.
- ⚠️ DOM/CSS preview and Canvas export are separate paths (technical debt; see [engine.md](engine.md)).
- **Easing `in/out { type, speed, influence }`.** The After Effects model: handles with speed and influence, not free Bézier points. Predictable for people coming from AE and allows Easy Ease (F9).
- **Configurable fps, default 30.** The model stores time in frames; `SET_FPS` rescales frames to keep the seconds (colliding keyframes are merged). Presets and text presets stay defined in 30 fps frames (movement scales by `fps/30` when applied). `migrateProjectTo30Fps` is legacy, used only in tests. ⚠️ The schema accepts any `fps`.
- **Real motion blur on export, approximated in preview.** Export averages sub-frames (0.5 frame shutter; 4 to 40 samples, about one every 2 px). Preview uses a directional SVG `feGaussianBlur`. It is a per layer switch (`layer.motionBlur`), turned on when a preset is applied.
- **Kerning for per unit text:** `engine/kerning.ts` measures each pair with canvas and reapplies it as margin, so animated text does not "open up" compared to static text.

## Presets
- **Non destructive `presetBlocks`.** A timeline block (start, duration, params) is evaluated on top of the keyframes (adds x/y/rotation, multiplies scale/opacity); the user edits or removes it without losing manual animation. "Convert to keyframes" is opt in.
- `bakePreset` samples `evaluate()` per frame, so the baked result matches the block.
- **Text presets = animators with keyframes.** They reuse the interpolation engine and stay editable.

## Model and data
- **The project JSON is the source of truth (Zod).** One schema validates editor, API and a future MCP; agents edit data, not UI. ⚠️ Today the editor does not persist on the server (see [roadmap.md](roadmap.md)).
- **Layers in a JSON column in Postgres.** Editing always covers the whole document, avoiding joins and a migration for every new layer field. Cost: no queries per keyframe.
- **pnpm monorepo** with `schema` and `db` consumed as TypeScript source (`main: ./src/index.ts`), no intermediate build.

## Backend
- ⚠️ **Original plan: NestJS + Prisma. Current code: plain `node:http` + Prisma.** That is enough for a handful of routes. Prisma is kept for typed migrations and the generated client. Move to NestJS only if the API grows (auth, MCP, jobs).
- **S3 (MinIO) for binaries, Postgres for metadata.** Asset URLs go through the API (`/api/assets/file/:key`) to avoid CORS and signed URLs in development.
- **Silent fallbacks (memory and `.local-s3-cache/`).** Development works without Docker. Risk: Postgres/MinIO failures stay invisible (every `catch` is empty).

## Frontend
- ⚠️ **A single `useReducer` instead of Zustand + TanStack Query.** All state (including snapshot undo/redo) lives in `editorReducer.ts` and is testable as a pure function. There is no relevant server state yet.
- **Plain CSS with tokens** (`tokens.css`) instead of Tailwind/shadcn: full control of the quiet UI look, light/dark theme through `data-theme`.
- **Inter + Geist Mono + Lucide.** Mono only for numbers and timecode (tabular alignment).

## Local persistence and presets
- **Project library in IndexedDB + `.motion.json` file** (rather than waiting for the API): save, open and delete without a backend; `blob:` URLs become data URLs on save. The API is still the target for AI and MCP.
- **Fluid presets = pure `evaluate(t, params)` functions with slow in easing** (slow in/out, anticipation, follow through, arcs). Durations and distances are design choices. Text presets use no mask (they start at opacity 0).
- **Shapes: handles change width/height, not scale**, so corner radius is not distorted.

## AI
See [ai.md](ai.md). The AI does **not** drive the UI; it produces and edits validated data.

## Not now
Auth, deploy, transcription, podcast cuts, background video: see "Out of scope" in [roadmap.md](roadmap.md).
