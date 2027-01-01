# Plan → video

Goal: with as little information as possible, the person gets an editable, high quality video. There is no AI here: a `Plan` goes in, ordinary editor layers come out. The plan is written by [../ai](../ai/README.md).

## Read before changing anything
1. [Video style](../../../../docs/video-style.md): composition, movement, logo, layout.

## What is here
- `plan.ts`: the plan format and `validate()`.
- `build.ts`: plan → video. Rotates text entrances and transitions (Match Cut or a color taking the screen) over a single fluid background. Tests in `../test/build.test.ts`.
- `texts.ts`: the text entrances. `components.ts`: the base cards (button, notification, number, list, activity), tests in `../test/components.test.ts`.
- `cards.ts`: the other cards, each with its own movement. The catalog (fields and examples) is in `packages/ai/src/cards.ts`, tests in `../test/cards.test.ts`.
- `check.ts`: refuses frames that look machine made (giant text, tilted or faded card, overlap, edge).
- [frame-guide.md](frame-guide.md): how to design the frames.
- `tools/video-ai/build-plan.mjs <plan.json>`: builds, checks and writes the project, the frame sheet and the MP4.
- `apps/api/src/library.ts`: reference library by goal (data in `apps/api/library/`).

`pieces.ts` returns ordinary editor layers (nothing special in the project format). Tests in `../test/motion.test.ts`.

| For | Piece |
|---|---|
| Layer, text, keyframes at 70/70 | `asLayer`, `text`, `move`, `animate` |
| Phrase with one of five entrances (sweep, light up, settle, dive, typing) | `phrase` in `texts.ts` |
| Phrase with one highlighted word | `highlightedPhrase` in `texts.ts` |
| Pill with avatar | `alignPill` |
| List with one item in focus | `wheel` |
| Logo entrance (SVG in parts) | `buildBrand` |
| One background that changes mood | `fluidBackground` |
| Entrances, exits and Match Cut | `enter`, `leave`, `cutPoint` |
| Move something already moving; delay scenes | `shift`, `delay` |

## What does not exist yet
- The saved project does not keep the plan: opened in the editor, the video becomes layers.
- Client plans stay out of Git (`references/<client>/plan.json`).

## Rule
Fixed something in one video? The fix goes into a piece, with a test. A change made only in a script does not count.
