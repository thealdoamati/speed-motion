# Architecture

## Two screens, one engine
```mermaid
flowchart LR
  P["Request (text or voice)"] --> A["Agent (src/ai)"]
  A -- "Plan" --> M["build (src/video)"]
  A -- "tools" --> AP["apply (src/ai)"] -- "new Plan" --> M
  M -- "editor layers" --> V["renderFrame / MP4"]
  M -- "Open in editor" --> E["editorReducer"]
  C["packages/ai: vocabulary, tools, prompts"] --> A
```
- The **Plan** (`video/plan.ts`) is small (scenes, texts, choices). Code draws and animates it: free and always identical for the same plan.
- The AI never touches layers or keyframes. It writes the plan or asks for tools.
- Dependencies go one way: `components` → `ai` → `video` → `engine`; all may use `packages/`.

## Server and storage
```mermaid
flowchart LR
  subgraph Browser["apps/editor (Vite :5173)"]
    UI["React components"] --> R["editorReducer (state + undo/redo)"]
    R --> ENG["engine/ (interpolation, presets, textAnimators)"]
    R --> EXP["services/exportService (renderFrame + MP4)"]
  end
  Browser -- "/api/*  (Vite proxy)" --> API["apps/api (http :3001)"]
  API -- "Prisma" --> PG[("Postgres :5432")]
  API -- "AWS SDK" --> S3[("MinIO :9000")]
  API -. "fallback" .-> MEM["in memory Map + .local-s3-cache/"]
  SCH["packages/schema (Zod)"] --> Browser
  SCH --> API
  DB["packages/db (Prisma)"] --> API
  MCP["apps/mcp (DOES NOT EXIST)"] -. "planned" .-> API
  Browser -. "PUT /api/projects/:id (NOT used)" .-> API
```

## Real connections
| From → To | How | Where |
|---|---|---|
| Editor → API | `fetch('/api/assets')`, `XHR POST /api/assets/upload` (progress) | `apps/editor/src/services/mediaService.ts` |
| Vite → API | proxy `/api` → `localhost:3001` | `apps/editor/vite.config.ts` |
| API → Postgres | `prisma.asset.*`, `prisma.project/composition.upsert` | `apps/api/src/server.ts` |
| API → MinIO | `PutObject/GetObject` | `apps/api/src/s3.ts` |
| Editor ↔ Schema | types only (`import type` through `types/motion.ts`) | `apps/editor/src/types/motion.ts` |

## API routes (`apps/api/src/server.ts`)
| Method | Route | Purpose |
|---|---|---|
| GET | `/api/health` | `{ ok, bucket }` |
| GET | `/api/assets` | list assets (Postgres; memory fallback) |
| GET | `/api/assets/file/:key` | binary stream (S3; disk fallback) |
| POST | `/api/assets/upload` | binary in the body; metadata in the `x-file-name`, `x-file-mime`, `x-asset-kind`, `x-asset-width/height/duration`, `x-font-family`, `x-waveform-peaks` headers |
| POST | `/api/ai/understand` | reads the request (and site) and returns brand and questions |
| POST | `/api/ai/script` | writes the scene texts |
| POST | `/api/ai/adjust` | adjustment chat → checked tools (see [ai.md](ai.md)) |
| POST | `/api/ai/describe` | one sentence describing an uploaded photo |
| PUT | `/api/projects/:id` | validates `ProjectDataSchema`, upserts Project + Compositions |

## Real time / WebSocket
⚠️ Known: **there is no WebSocket** (nor Redis). Communication is plain HTTP; the editor receives no push from the API.

## Storage
- Bucket: `S3_BUCKET` (default `motion-assets`); key `{kind}/{asset_id}_{name}`.
- The asset URL is relative (`/api/assets/file/<key>`), served by the API itself with a 1 year cache.
- Without MinIO the file goes to `apps/api/.local-s3-cache/` (`storage: 'local'` in the response).

## ⚠️ Known: disconnected parts
- The editor saves **locally** (IndexedDB through `services/projectLibrary.ts`, autosave; `.motion.json` export/import) and **does not call** the API: `PUT /api/projects/:id` has no caller and there is no `GET`.
- `ProjectAsset` (Prisma) is never written; assets are global.
- No login: the API serves only this computer (see [security.md](security.md)).
- Docker Compose starts only Postgres and MinIO.
