# Frame guide

The steps the AI (or whoever builds) follows before drawing. General rules for text and movement: [video-style.md](../../../../docs/video-style.md).

**What the AI delivers is a plan** (`plan.ts`), not layers: each scene's template, text, card and background. The builder (`build.ts`) draws, animates and computes timing. If the plan is refused, fix it according to the reason given.

## 1. Before drawing
1. **Study the movement of the references** (see [video-style.md](../../../../docs/video-style.md), "References are movement"): read the `animations` field of the library and choose the techniques of the video.
2. Query the library by the goal of the video (`apps/api/src/library.ts`, `lookUp`) and note **which 2 or 3 references** guide this video and what is copied from each.
3. Build the brand **theme** (`Theme` in `components.ts`): colors, fonts, one glow and one dark tone, taken from the identity.
4. Give each scene a **composition** and a **background** before writing layers.

## 2. Machine made look: never
Each line came from a criticism by the owner. It outranks any other rule here. `check.ts` refuses most of them on its own.

| Never | Instead |
|---|---|
| Giant text (one huge word, a title filling the screen) | Title of 64 to 80 px; emphasis with a highlight, not size |
| Tilted, faded, decoratively stacked or edge cut cards | One straight, whole card in focus |
| Loose tags floating around a phrase | One aligned row, or nothing |
| Badge or label above or below the title | Say it in the text |
| Text and card entering together | **Text alone first; then it moves up and the card enters to support it** (`textAfterCard`) |
| A "done" mark on every line, decorative icons | Only what informs |
| Person card with photo or initials | A list, swapping names or just the text |

## Movement: never a slide deck
| Rule | In the plan |
|---|---|
| Text entrance different from the previous scene | `entrance`: `sweep`, `light_up`, `settle`, `dive`, `typing` (when omitted the builder rotates) |
| Transition different from the previous one, always a Match Cut | `transition`: `up`, `dive`, `down`, `color` (nothing moves sideways) |
| No dead time | Do not ask for more `seconds` than needed |
| A list of names does not stand still | `names` card: one replaces the other in place |
| A call to action has action and reaction | `button` card: the cursor clicks and, with `transition: "color"`, the button color takes the screen |

## 3. Compositions (vary, with simple layout)
| Composition | When |
|---|---|
| Phrase in the center, one highlighted word | Open a chapter |
| Phrase, then a card below | Explain or prove (the most used) |
| Phrase, then a row of 2 to 4 equal items | Team, options, integrations |
| Phrase, then a button | Call to action |
| Logo with a large, discreet symbol behind | Introduce and close |

- Everything centered and stacked, with the same gap (56 px) between text and component.
- Vary by component, background and movement, **not** by tilting, scattering or enlarging.

## 4. Backgrounds (never one flat color for the whole video)
In the plan: `light`, `diagonal`, `halo` and `dark`. They are four moods of a single fluid background that the builder morphs into one another.
- At least 3 moods per video, and one dark chapter when the brand has a dark tone.
- Identity colors only. Soft gradient: it adds depth, it does not become a rainbow.
- If the brand manual forbids gradients, tell the owner first and follow their decision.

## 5. Components
- **Never improvise a card, button, badge, notification or list.** Use `components.ts`.
- Missing a component? Create it there, following shadcn/ui or HeroUI, with a test. Do not copy from shadcncraft (its license forbids use in a generator).
- Realistic content: names, times and labels from the client's world. Numbers and promises only when confirmed.
- Icons: Material Icons Outlined (or what the brand asks for), never emoji.

## 6. Before showing
- Look at the sheet with all frames side by side: if two look like the same slide, change one.
- Run `checkVideo` (the whole video, including the middle of animations). Show it only with an empty list.
