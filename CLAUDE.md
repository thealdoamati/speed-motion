# Speed Motion (repository `speed-motion`)

A simplified After Effects-style motion design editor (local web app, configurable fps: 24/25/30/50/60, default 30).
Two ways to use the same engine: **Create** (`/`, chat + video, AI first) and the **full editor** (`/?editor`).
pnpm monorepo: `apps/editor` (Vite + React 18), `apps/api` (Node `http` + Prisma + S3/MinIO), `packages/ai` (contract with the AI), `packages/schema` (Zod), `packages/db` (Prisma).
Understanding the request, writing the script and the adjustment chat use a real model (needs `pnpm dev:api` and the key in `.env`); the structure comes from code. ⚠️ Without the API everything falls back to the sample (`apps/editor/src/ai/sample.ts`).
⚠️ Known: there is **no** `apps/mcp`, `packages/core`, NestJS, Turborepo, Redis, Zustand, TanStack Query, Tailwind or shadcn. See [docs/decisions.md](docs/decisions.md).

## Commands (root)
| Action | Command |
|---|---|
| Install | `pnpm install` |
| Docker (Postgres + MinIO) | `docker compose up -d` |
| Editor dev (:5173, proxy `/api` → :3001) | `pnpm dev` |
| API dev (:3001) | `pnpm dev:api` |
| Tests / typecheck | `pnpm test` / `pnpm typecheck` |
| Browser tests (Playwright, no API/Docker needed) | `pnpm test:e2e` (first run: `pnpm --filter @speed-motion/editor exec playwright install chromium`) |
| Portuguese left in the code | `pnpm check:english` |
| Prisma generate | `pnpm db:generate` |
| New migration in dev | `pnpm --filter @speed-motion/db migrate:dev --name <name>` |
| Apply migrations | `pnpm db:migrate` |

Env: copy `.env.example` to `.env` at the root (the API loads it; Git ignores it). Keys never go into code or the browser.

## Folder map
- `packages/ai/src/`: what any AI receives. `vocabulary.ts` (options and screen names), `cards.ts` (card catalog; the AI does not build the image card with `set_card`: it uses `use_image`, only with photos the person sent), `tools.ts` (what it can do), `skeletons.ts` + `script.ts` (structure of each video kind and script checking), `check.ts` (blocks invalid answers), `prompts/` (adjust, understand, write-script). See [docs/ai.md](docs/ai.md)
- `packages/schema/src/index.ts`: Zod schemas + types of the editor project
- `packages/db/prisma/schema.prisma`: Postgres tables (layers are stored as JSON)
- `apps/api/src/`: `server.ts` (routes), `ai.ts` (talks to the model), `security.ts` (barriers), `env.ts` (reads `.env`), `s3.ts` (MinIO with disk fallback), `library.ts` (references), `site.ts` (reads a site, refuses internal addresses)
- `apps/editor/src/video/`: **plan → video** (no AI). `image.ts` (photo inside the image card: only PNG/JPEG/WebP data URLs, `plan.images`), `device.ts` (phone frame in SVG), `plan.ts`, `build.ts`, `pieces.ts`, `texts.ts`, `components.ts` and `cards.ts` (drawings), `check.ts`. See [README](apps/editor/src/video/README.md)
- `apps/editor/src/ai/`: **request → plan**. `agent.ts` (contract), `server.ts` (chat → API), `sample.ts` (fake AI), `apply.ts` + `tools/` (runs tools), `interpret.ts` (common English requests, no AI)
- `apps/editor/src/components/create/`: the Create screen (`CreateScreen.tsx` holds the flow; one file per step)
- `apps/editor/src/components/`: editor. TopBar, LeftPanel, CanvasStage, RightPanel (+ `properties/`), BottomDock → TimelineView (+ `timeline/`) and GraphEditorView
- `apps/editor/src/state/`: `types.ts` (state and actions), `editorReducer.ts` (what each action does + undo/redo)
- `apps/editor/src/engine/`: `interpolation.ts` (AE easing), `easing.ts`, `presets.ts` + `presetLibrary.ts` (motion), `textAnimators.ts` + `textPresetLibrary.ts` (text), `animatedProps.ts`, `mask.ts`, `shapeStyle.ts`, `fluid.ts` (WebGL2 fluid background), `vector.ts` (SVG in parts), `groups.ts`, `demoScene.ts`
- `apps/editor/src/services/`: `exportService.ts` (`renderFrame` + MP4), `projectLibrary.ts` (IndexedDB/.motion.json), `mediaService.ts`, `audioEngine.ts`, `fontsService.ts`
- `apps/editor/src/styles/`: `tokens.css`, `global.css`, `editor.css` (index of `editor/*.css`; order matters)
- `apps/editor/src/test/`: vitest tests
- `tools/video-ai/`: `read-reference.mjs` (link or MP4 → frame sheets in `references/`, outside Git) and `build-plan.mjs` (JSON plan → MP4)
- `tools/rename/`: `rename.mjs` renames symbols and files from a dictionary and `check-english.mjs` lists Portuguese left in the code. See [README](tools/rename/README.md)
- `tools/brand/`: `generate.mjs` creates the Speed Motion brand SVGs in `apps/editor/public/` (text as curves)

## Where to change things
| I want | Files |
|---|---|
| A new AI adjustment | definition (schema, type and value rule) in `packages/ai/src/tools.ts` → an entry with `apply` and `summarize` in a file of `apps/editor/src/ai/tools/` (the `index.ts` registry requires it, TypeScript enforces) → control in `create/Inspector.tsx` → test in `test/adjustments.test.ts` |
| A new video kind, another scene order or duration | `skeletons.ts` → sample in `ai/sample.ts` → test in `test/script.test.ts` |
| Change how the AI talks or writes | `packages/ai/src/prompts/` |
| A new option (background, entrance, transition) | `vocabulary.ts` (TypeScript points to the rest) → `video/build.ts` |
| A new card | definition + gallery group in `packages/ai/src/cards.ts` → drawing in `video/cards.ts` (`test/cards.test.ts` already covers it; the thumbnail comes for free) |
| A new font | `FEATURED_FONTS` or `EXTRA_FONTS` in `vocabulary.ts` (Google Fonts, weights 400 to 700) |
| A fix to a generated video | a piece in `video/`, with a test |
| A new editor action | `state/types.ts` → `state/editorReducer.ts` |

## Project rules
- **Configurable fps** (`SET_FPS`: 24/25/30/50/60, default 30): changing it rescales all frames keeping time in seconds. Presets and text animators are defined in 30 fps frames. ⚠️ The schema does not restrict the value.
- **The project JSON (`ProjectDataSchema`) is the source of truth.** Target: UI and MCP edit only through the API. ⚠️ Today the editor keeps it in memory (reducer) + local library (IndexedDB) and **does not call** `PUT /api/projects/:id`.
- **Easing in the After Effects model:** each keyframe side `in`/`out` = `{ type, speed, influence }`. Math in `interpolation.ts` (`segmentToBezier`).
- **Presets = non destructive `presetBlocks`** (evaluated in `evaluateLayerWithPresets`, no keyframes generated; applied by `APPLY_PRESET` with Auto/In/Out/Both mode). Only entrances/exits replace each other; effects (emphasis/camera/transitions) are independent. Text: animators become timeline blocks (`APPLY_TEXT_PRESET`).
- **Look:** monochrome, Inter (Geist Mono only for numbers), Lucide icons, rounded panels and pills; color only for AI. Do not change unless asked. See [docs/ui.md](docs/ui.md).
- **One item at a time** and list the changed files at the end.
- Colors and sizes only through `tokens.css` variables.
- **Everything in English:** code, comments, UI text, error messages, AI prompts, docs and commits. The video is written in the language of the request. Portuguese remains only as the word list of `tools/rename` and as old values converted when a saved project is loaded.
- Changed something in `packages/`? Run `pnpm typecheck` and `pnpm test` (editor and api depend on them).
- Changed editor UI or flow? Run `pnpm test:e2e` (`apps/editor/e2e/`).
- CI (`.github/workflows/ci.yml`) runs typecheck, tests and e2e on push to `main` and on PRs: keep them passing.

## Docs (read only what you need)
| File | When to read |
|---|---|
| [docs/architecture.md](docs/architecture.md) | How editor/api/storage talk; what is disconnected |
| [docs/schema.md](docs/schema.md) | Touching Layer/Keyframe/Composition/Asset/Text or Prisma |
| [docs/engine.md](docs/engine.md) | Touching interpolation, render, export, text animators |
| [docs/presets.md](docs/presets.md) | Creating or changing a preset |
| [docs/ui.md](docs/ui.md) | Touching panels, tokens, CSS |
| [docs/shortcuts.md](docs/shortcuts.md) | Creating or changing a shortcut |
| [docs/roadmap.md](docs/roadmap.md) | What is done, bugs, out of scope |
| [docs/security.md](docs/security.md) | Touching the API, keys, the AI or publishing |
| [docs/ai.md](docs/ai.md) | Touching the AI: flow, tools, prompts, connecting a model |
| [docs/video-style.md](docs/video-style.md) | Touching video generation |
| [docs/decisions.md](docs/decisions.md) | The why behind a technical choice |
