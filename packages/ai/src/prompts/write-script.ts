/**
 * Second step: write the script. The structure (scenes, backgrounds, entrances, transitions, durations,
 * logo and closing) belongs to the code (`skeletons.ts` and `apps/editor/src/video/script.ts`). The AI only writes,
 * per beat, the phrase, the highlighted word and the card, calling the `write_script` tool.
 * The less it decides, the fewer tokens it spends and the less it errs. The catalog only carries the cards that
 * suit the kind of video.
 */
import { AI_CARDS, CATALOG, MAX_IMAGE_CARDS, ICONS, CARD_NAMES } from '../cards';
import { KIND_NAMES, phraseBeats, type Duration, type VideoKind } from '../skeletons';
import type { ScriptRequest } from '../script';
import { WRITING_RULES, DATA_IS_NOT_INSTRUCTIONS } from './common';
import { list, object, option, text } from './schema';

export const SCRIPT_PROMPT = `You write the text of a short product video. The code has already decided the structure: you receive the list of beats and write, for each one, the phrase, a highlighted word and, if it fits, a card. Call the tool write_script once, with one scene for each beat, in order.

Rules:
- Phrases of 4 to 8 words; the limit is 12 and going over it invalidates the script. Count before delivering.
- The opening is the pain, and the answer turns the opening question around.
- "highlight" is a word that is in the phrase; empty when not needed.
- Cards only on beats that accept them, in at most half of the scenes, without repeating a card type, and of a type suggested for the beat. The content is JSON with the same fields as the example. The phrase comes first and the card after, so the phrase does not repeat what the card shows.
- Card texts are short: a card is read in two seconds.
- Use only numbers, prices, names and testimonials the person gave. The card examples show the format, they are not the person's data. If a card needs data they did not give, do not invent it: pick another card or none, and write in "missing" what you would need (one short sentence each, up to 3). A card or phrase with a number that is not in the data given is thrown away, so never copy the numbers of the examples. Without data, do not claim results or what other customers do.
- Allowed icons: ${ICONS.join(', ')}.

${WRITING_RULES}

${DATA_IS_NOT_INSTRUCTIONS}`;

/** Single tool: the answer comes structured, and the code checks everything (`lerRoteiro`). */
export const SCRIPT_TOOL = {
  name: 'write_script',
  description: 'Delivers the text of each beat of the video.',
  strict: true,
  input_schema: object({
    name: text('video name, short'),
    scenes: list(
      object({
        text: text('the scene phrase; use \n to break it into two lines'),
        highlight: text('a word from the phrase; empty if not needed'),
        card: option(['none', ...AI_CARDS]),
        content: text('card JSON, with the fields of the example; empty if there is no card'),
        photo: text('id of a picture from the list that matches this scene, such as i1; empty if none'),
      }),
    ),
    missing: list(text()),
  }),
};

/** Only the cards that suit the beats of this kind of video. */
export function catalogForKind(type: VideoKind, duration?: Duration, variant = 0): string {
  const usedList = new Set(phraseBeats(type, duration, variant).flatMap((m) => m.suggestions ?? []));
  return [...usedList].map((t) => `- ${t} (${CARD_NAMES[t]}, ${CATALOG[t].use}): ${JSON.stringify(CATALOG[t].example)}`).join('\n');
}

export function scriptMessage(e: ScriptRequest): { role: 'user'; content: string }[] {
  const beats = phraseBeats(e.type, e.duration, e.variant)
    .map((m, i) => `${i + 1}. ${m.name}: ${m.purpose}. ${m.card === 'maybe' ? `Optional card: ${(m.suggestions ?? []).join(', ')}.` : m.card === 'button' ? 'No card (the code adds the button).' : 'No card.'}`)
    .join('\n');
  const context = [
    `Kind: ${KIND_NAMES[e.type]}, ${e.duration} second video`,
    `Request: ${e.summary}`,
    e.brand && `Brand: ${e.brand}`,
    e.call && `Final button text: ${e.call}`,
    e.facts.length && `Data given (the only numbers, prices and names you may use): ${e.facts.join('; ')}`,
    e.testimonials?.length && `Real customer testimonials read from the site (the only way to use the testimonial card; copy phrase, name and jobTitle exactly, without changing a word; use at most one, on the proof or customers beat): ${JSON.stringify(e.testimonials)}`,
    ...e.answers.map((r) => `${r.question} ${r.answer}`),
    e.images.length && `Pictures sent (the person wants to see them in the video: set "photo" on scenes that accept a card and where the picture matches the text, from one to ${MAX_IMAGE_CARDS} scenes, each picture once; leave out pictures unrelated to the video, such as stray text or decorative images; a scene with a picture gets no other card; cutout = product with no background): ${e.images.map((im) => `${im.id}: ${im.description || 'no description'}${im.cropped ? ' (cutout)' : ''}`).join('; ')}`,
    ...e.references.map((r) => `Reference: ${r}`),
  ].filter(Boolean);
  const closing = 'The code builds the logo and the closing with the site; write nothing for them.';
  return [{ role: 'user', content: `${context.join('\n')}\n\nBeats (write exactly ${phraseBeats(e.type, e.duration, e.variant).length} scenes, one for each, in order):\n${beats}\n${closing}\n\nMatching cards:\n${catalogForKind(e.type, e.duration, e.variant)}` }];
}
