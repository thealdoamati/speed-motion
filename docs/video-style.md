# Video style

Standard for the pieces produced in the editor (it does not apply to the app interface, which follows [ui.md](ui.md)).

## Font
- Default: **Plus Jakarta Sans** (ships with the app). New text starts at weight 600, tracking −2.

## Letter spacing (tracking, in hundredths of an em)
| Use | Tracking |
|---|---|
| Large title (≥ 90 px) | −3 to −4 |
| Medium title (40 to 89 px) | −2 to −3 |
| Subtitle and label (18 to 39 px) | −1 to −2 |
| Small text (< 18 px) | 0 |
| Small caps | +4 to +8 |

Inside SVG from outside, the font must be embedded in the file itself; otherwise the browser swaps it.

## Script
Rules for writing the video text, before drawing any frame.

- **The pain speaks to the person**, and the product is presented as the solution.
- **The answer flips the question of the pain** ("If this person leaves, who takes over?" → "If someone leaves, the team takes over.").
- **A pain with two parts gets two answers.**
- **A pain that someone who knows the subject cannot dismiss.**
- **Only numbers and promises that can be proven**, confirmed by the brand owner.
- **The first frame is already moving**, and the final call stays on screen for at least 2.5 s.
- **Present it as a story:** named beats (problem, product, invitation), the time of each scene and sentences saying what is seen.

## Never a slide deck
The owner's criticism of the first video from the builder ("looks like animated slides"). It outranks the rules below.

- **No gaps.** The instant one thing leaves, the next is already entering. No empty screen and no waiting pause.
- **Fast even with a calm script.** The calm tone is in the text; the video holds attention through pace. A short phrase assembles in half a second and stays at most one more.
- **Vary the animation in every video.** Two consecutive scenes never share a text entrance or a transition. A video uses at least four entrances and three transitions, and the next video does not repeat the order.
- **A transition is a Match Cut:** the scene leaves accelerating and the next continues the movement (up, down, dive) or a color takes the screen and opens into the new scene. Never "disappear and appear".
- **A single fluid background from start to end,** with colors morphing from scene to scene.
- **Not every background is a gradient:** alternate with flat (a single color), especially behind cards.
- **Realistic typing:** the cursor always comes after the last letter written, never before; spaces are typed too.
- **Nothing slides sideways** (owner feedback): camera, texts and cards do not travel left or right.
- **Movement is always strong:** there is no strength control. Long entrance travel, transitions multiplied by 1.4 (728 px, 12 frames on each side of the cut, peak below 100 px per frame) and a 5% camera zoom (`MOTION` in `video/build.ts`). The edge check applies to the settled frame, not the middle of an entrance.
- **Text entrances with animation principles** (`video/entrances.ts`): `throw`, `anticipate`, `drop` and `chain`. Each word comes from somewhere for a reason, with anticipation, impact and bounce; speed produces stretch and blur. **Opacity starts at 0 and rises during the travel**, reaching 100% near the destination: it is never visible standing at the origin and never appears from nowhere. Curves are one keyframe per frame (a 70/70 ease cannot do gravity or overshoot).
- **Extra transitions:** `depth` (the text travels 60% more than the scene, with blur) and `focus` (the old scene blurs and recedes, the new one arrives close and gains focus). Nothing left/right and no color stripe.
- **The word becomes the card** (`morphIntoCard` in `video/build.ts`): on a light background scene with a highlight and a single surface card (the list is `WORD_MORPH_CARDS` in `video/plan.ts`), the word highlight moves, grows and changes radius and color into the card box; the card surface takes over by cross fade, still, at the same size, and only then the content appears. **Not in every scene:** without a request the builder alternates (half of the scenes that can, starting from a seed of the video); the person's choice (`arrival`: rise or word) wins. The button click only sinks (100, 92, 100).
- **A cutout image goes in loose** (`floatsIfCutout` in `video/photos.ts`): a PNG or WebP with transparent areas (logo, seal, product) already has its own shape; inside a white box it looks like a sticker. An ordinary photo keeps a background. The person can change it in Adjust. Swapping names follow the scene background: light on dark, dark on light.
- **The site manner applies to the video** (`video/siteStyle.ts`, reading code in `apps/api/src/site.ts`): the font weight of each role (title, text, button) comes from the site CSS, between 300 and 700 (`Theme.titleWeight/textWeight/buttonWeight`; without a reading, 700/400/600). A site without a brand gradient (two visible different colors; a shadow over a photo and a single color fade do not count) gets no gradient background at all. A single color logo, or one inheriting `currentColor`, turns light on a dark background. An image with any transparent area (from 0.2% of it, rounded corners included) goes in loose.
- **Highlight: more color than shape.** On a light background the highlighted word is, in most scenes, only the brand highlight color (on dark it is always only color); the shape (a bar) comes in one scene of three, and always where the word becomes the card. **The logo is centered by its drawing, not its box:** `trimLogo` (`video/logoSvg.ts`) swaps the `viewBox` for the drawing bounds when there is more than 3% of spare space.
- **Bitmap logo (PNG, JPEG, WebP):** goes in like the SVG one, whole; on a dark background, with transparency (`data-alpha`, read from the file header) it is painted white keeping the transparency; without transparency it gets a light plate (`logoOnPlate`).
- **Movement tone:** a B2B company video, for executives or high income audiences, uses the serious tone (`plan.tone`): only the discreet entrances and transitions. The full repertoire belongs to the balanced tone.
- **The camera is always moving:** in or out, and in mid movement, never stopped at the start or end.
- **Forbidden:** all text rising the same way, a whole block entering and stopping, identical keyframes everywhere.

## References are movement
When the owner sends a reference, what gets studied is **how things move**, not only color and composition.

- Watch frame by frame (the reader's `movement-N.jpg` sheets), not loose frames only.
- Note for each reference the **animation techniques** seen (text entrance, transition, camera, action and reaction) and which ones go into the video.
- A technique that does not exist yet becomes a piece with a test before being promised.

## Composition and pace
Rules for whoever builds the video (person or AI). It is one continuous video, not a sequence of slides.

- **One thing at a time on screen.** The less, the better. Two ideas are two beats.
- **Title before content.** The title appears alone and then moves up for the content to enter.
- **One thing leads to the next.** One background, always moving, and Match Cut transitions.
- **Readable, with nothing to spare:** about 0.2 s per word + 0.4 s. If it does not fit, shorten the phrase, do not hold the screen.
- **Vary composition and background** on every scene, following the [frame guide](../apps/editor/src/video/frame-guide.md). Minimalist does not mean repeating the same frame.
- **Everything small with plenty of empty space** (at 1920×1080): title of 64 to 80 px; logo at most 460 px wide; one interface element at a time, up to half the width.
- **Suggested interface, not copied:** only the part that tells the story (a bubble, a field, a button). No full dashboards or card grids.
- **Delicate:** almost invisible shadows, thin lines, accent color at a single point. Movement is wide, elements stay small and light.

## Movement
Text appearing is not enough. The ready pieces are in `apps/editor/src/video/pieces.ts`.

- **70/70 ease** (speed graph) on every keyframe.
- **Small pieces, animated one by one:** each word, bubble, button, icon and logo letter is a layer with real displacement, rotation or scale, not just opacity.
- **One thing turns into another:** a dot that becomes a field, a button that grows and changes text, a message leaving the field and pushing the others.
- **Action and reaction:** the cursor arrives in an arc, the button sinks, a wave goes out.
- **Hard cuts only in mid movement** (Match Cut): what enters is already visible at the cut and continues at the same speed.
- **A single fluid background for the whole video**, with animated color and direction; the color finishes changing when the new text appears.
- **Nothing stands still:** a slow approach in every scene and at least one thing moving.
- Before delivering, check the frame pair of each cut (last of one side, first of the other).

## Logo
- **The drawing is never taken apart.** The symbol enters whole (grows and appears, without spinning) and the letters rise from left to right. Ready piece: `buildBrand`.

## Layout in motion
Check the start, middle and end of each animation, not only the still frame.

- An element alone on screen stays **in the center**; it only leaves when the next arrives.
- The container comes before the content: nothing shows outside the bubble, card or button holding it.
- A highlight behind a word appears only with the word already still.
- The cursor aims with its **tip**, never covers text and disappears after the click.
- Side by side cards share the same structure (label, number, caption).
- An out of focus item in a list does not touch another element.
- **Word highlight:** a soft cornered rectangle (never a bubble), centered on the letters, same slack on both sides, without reducing the space to the neighbor word. Piece: `highlightedPhrase`.
- **Avatar or icon inside a pill:** same margin on top, bottom and left. Piece: `alignPill`.
- **List in focus:** centered on screen, with one neighbor above and one below. Piece: `wheel`.
- **No card with a person's photo** (owner feedback): who does what becomes a list, names or text.
- **No loose tag:** a section name is a title on its own, before the content, not a badge at the bottom.

Avoid what looks like a presentation: title at the top with content below, several boxes side by side, decorative badges and tags, a huge logo.
