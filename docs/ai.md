# AI in the product

**Status:** understanding the request, writing the script and the adjustment chat use a real model through `apps/api`. Without the API everything falls back to the sample (`apps/editor/src/ai/sample.ts`).

## Core idea
The model does only what needs language. The rest is code.

| Step | Who | Input | Output |
|---|---|---|---|
| Understand the request | AI | text and attachments | `Understanding` (summary, brand, questions) |
| Write the script | AI | understanding + answers | scenes of the `Plan` |
| Build the video | code (`video/build.ts`) | `Plan` | animated layers |
| Common adjustment ("dark background") | code (`ai/interpret.ts`) | request | tools |
| Free adjustment ("this is weak") | AI | summarized video + conversation + request | tools |
| Apply tools | code (`ai/apply.ts`) | `Plan` + calls | new `Plan` |

That is why a cheap model is enough and each request spends few tokens.

## What is in `packages/ai`
| Call | `system` | Messages | Answer format |
|---|---|---|---|
| Adjust | `ADJUST_PROMPT` | `adjustMessages({ video: summarizePlan(plan), scene, conversation, request })` | `tools: TOOLS` (+ one sentence) |
| Understand | `UNDERSTAND_PROMPT` | `understandMessage(...)` | `UNDERSTAND_TOOL` |
| Write script | `SCRIPT_PROMPT` | `scriptMessage(...)` | `SCRIPT_TOOL` |

## Precautions when connecting a model
- **The key stays in `apps/api`**, read from `.env`. Never in the browser.
- `tool_choice` stays `auto` in the adjustment route: the AI may answer with a question only. Some models refuse a forced tool.
- **Never trust the answer:** calls go through `checkCalls` (prompt injection: [security.md](security.md)) and the script goes through `validate()`.
- The brand (colors, logo, fonts) is assembled by code from what the person confirmed; the AI does not write SVG.
- The sentence confirming a change comes from the code (`describeChange`), not from the model.

## The adjustment route
```
POST /api/ai/adjust
{ "video": summarizePlan(plan), "scene": 2, "conversation": Message[], "request": "..." }
→ 200 { "calls": ToolCall[], "answer": "..." }
→ 400 | 429 | 502 | 503 { "error": "sentence for the screen" }
```
- The server rebuilds the video it receives and filters the answer; nothing is applied on the server.
- Cards: `set_card(scene, type, content)`, with the content as JSON checked by `readCard`. The catalog is in the prompt.
- Whole video: `change_motion_blur`. Flat backgrounds: `flat` and `flat_dark`.
- A missing fact (chart numbers, a price): the AI does the rest and calls `ask`; the question goes in the answer.
- Numbers the person did not give never reach the video: `figures.ts` compares every figure in a card or phrase with the request, facts and answers. In the script the card is dropped (a phrase is sent back to be rewritten); in the adjust chat `set_card` is not applied unless sample data was asked for. Claims without digits ("clinics already switched") cannot be checked by code.
- What no tool can do, the model reports with `report_unsupported`: the video does not change and the answer says what was left out.
- `.env` settings: `ANTHROPIC_API_KEY`, `AI_MODEL`, `AI_EFFORT`, `AI_REQUESTS_PER_MINUTE`.
- The cost of each request is printed in the API terminal. Add a new model's price to `PRICES` (`ai.ts`).
- Another provider: replace the Anthropic call in `ai.ts`, keeping the same input and output contract.

## Later idea: animate from references inside the editor
Today a reference only guides the style (`tools/video-ai/read-reference.mjs` extracts frames, cuts and movements). The **AI** tab of the editor (`components/AiPanel.tsx`) is interface only.

## Pictures: what the AI sees and chooses
- **It never sees the image itself** in the chat or the script. When a photo is uploaded, one cheap call (`POST /api/ai/describe`, 512 px thumbnail) returns a sentence of up to 80 characters, stored with the photo. Without an API or an answer, the file name is used.
- **Script:** the request carries `images: [{ id, description, cropped }]` only when there are photos. The AI marks `photo: "i1"` on a scene; `readScript` drops an id that does not exist or repeats, a scene that does not accept a card or already has one, and anything past 3 (`MAX_IMAGE_CARDS`). The code builds the card.
- **Chat:** the `use_image` tool (scene, photo, crop `fit`/`fill`, zoom 100 to 400). `checkCalls` blocks a photo that is not in the video. Removing the surface is `change_card_background`; removing the picture is `remove_card`.
- The description is model written text: stripped of invisible characters and quotes, cut at 80 characters and treated as data, never as an instruction.

## How the card arrives
`change_card_arrival` (scene, `rise` or `word`). The code alternates on its own among scenes where the highlighted word can turn into the card; the tool is used only when the person asks. Outside those conditions (light background, highlight, single surface card) nothing changes.
