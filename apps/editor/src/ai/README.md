# Request → plan

The part of the product that talks to the AI. Overview and precautions: [docs/ai.md](../../../../docs/ai.md). Prompts and tools live in `packages/ai`.

| File | What it does |
|---|---|
| `agent.ts` | The contract: `understand`, `writeScript`, `adjust` |
| `server.ts` | The agent used by the screen: calls `apps/api` and falls back to the sample |
| `sample.ts` | Fake implementation (no network, no cost): questions, script and tests |
| `apply.ts` + `tools/` | Runs a tool on the plan and describes what it did |
| `interpret.ts` | Turns common requests (in English) into tools without calling the AI |

Nothing here draws: the plan becomes a video in [../video](../video/README.md). Tests in `../test/adjustments.test.ts`.
