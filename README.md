# Speed Motion

Make a short product video by chatting, or build it by hand in a simplified After Effects-style editor. Runs locally in the browser.

- **Create** (`http://localhost:5173/`): request, questions, script, video. Adjust it by chat or by hand.
- **Editor** (`http://localhost:5173/?editor`): layers, keyframes with After Effects easing, graph editor, non-destructive presets, animated text, motion blur and MP4 export (H.264 + AAC through WebCodecs), 24 to 60 fps.

Projects are saved in the browser (IndexedDB) and can be exported as `.motion.json`.

## Requirements
- [Node.js](https://nodejs.org/) 20 or newer (22 recommended)
- [pnpm](https://pnpm.io/installation) 9.7
- A current Chrome or Edge (MP4 export uses WebCodecs)
- [Docker](https://docs.docker.com/get-docker/), optional (Postgres and MinIO)
- An [Anthropic API key](https://console.anthropic.com/), optional (without it, Create uses a built-in sample)

## Quick start
```bash
pnpm install
cp .env.example .env   # add ANTHROPIC_API_KEY to use the AI
pnpm dev:api           # terminal 1, http://localhost:3001
pnpm dev               # terminal 2, http://localhost:5173
```

The API reads `.env` from the repository root. Git ignores that file: keys never go into the code or the browser.

To store files and projects in a database, before starting the API:
```bash
docker compose up -d
pnpm db:generate
pnpm db:migrate
```
Without Docker the API keeps data in memory and on disk (`apps/api/.local-s3-cache`).

## Commands
| Action | Command |
|---|---|
| Unit tests | `pnpm test` |
| Browser tests | `pnpm test:e2e` (first run: `pnpm --filter @speed-motion/editor exec playwright install chromium`) |
| Typecheck | `pnpm typecheck` |
| Build | `pnpm build` |
| New migration | `pnpm --filter @speed-motion/db migrate:dev --name <name>` |

## Layout
```
apps/editor      Vite + React 18: Create screen, editor, animation engine, export
apps/api         Node http + Prisma + S3: AI calls, assets, project snapshots
packages/ai      Contract with the AI: vocabulary, tools, prompts
packages/schema  Zod schemas of the project model
packages/db      Prisma schema, migrations, client
tools/           Reference video reader, plan to MP4, brand assets
docs/            Technical documentation
```

## Documentation
[Architecture](docs/architecture.md), [data model](docs/schema.md), [animation engine](docs/engine.md), [AI](docs/ai.md), [security](docs/security.md), [decisions](docs/decisions.md). AI agents start at [CLAUDE.md](CLAUDE.md).

## Contributing
See [CONTRIBUTING.md](CONTRIBUTING.md). To report a vulnerability, see [SECURITY.md](SECURITY.md).

## License
[MIT](LICENSE). The sample photos have their own terms: [apps/api/library/photos/LICENSE.md](apps/api/library/photos/LICENSE.md).
