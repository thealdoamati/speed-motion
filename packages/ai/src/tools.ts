/**
 * The tools that change the video. Buttons, requests in words and the AI use the same ones: the AI only
 * picks the tool and parameters (few tokens, a cheap model handles it) and the code does the work
 * (`apps/editor/src/ai/apply.ts`). `FERRAMENTAS` goes as is into the API `tools`.
 */
import { FONT_NAME, TARGETS, BLURS, CARD_ARRIVALS, type CardArrival, ENTRANCES, BACKGROUNDS, CARD_BACKGROUNDS, type CardBackground, TRANSITIONS, PACES, SIZES, TONES, type Tone, type Target, type Blur, type Mood, type Entrance, type Transition, type Pace, type Size } from './vocabulary';
import { AI_CARDS, type CardKind } from './cards';

/** How the photo takes the card: whole or cropping the excess. */
export const CROPS = ['contain', 'cover'] as const;
export type Crop = (typeof CROPS)[number];

/** `scene` and `to` count from 1, as the person sees on screen. */
export type ToolCall =
  | { name: 'change_text'; scene: number; text: string }
  | { name: 'change_background'; scene: number; background: Mood }
  | { name: 'change_animation'; scene: number; entrance: Entrance }
  | { name: 'change_transition'; scene: number; transition: Transition }
  | { name: 'change_duration'; scene: number; seconds: number }
  | { name: 'change_pace'; pace: Pace }
  | { name: 'change_motion_blur'; level: Blur }
  | { name: 'change_tone'; tone: Tone }
  | { name: 'change_color'; target: Target; color: string }
  | { name: 'set_card'; scene: number; type: CardKind; content: string }
  | { name: 'use_image'; scene: number; photo: string; crop: Crop; zoom: number }
  | { name: 'remove_card'; scene: number }
  | { name: 'change_card_background'; scene: number; background: CardBackground }
  | { name: 'change_card_arrival'; scene: number; arrival: CardArrival }
  | { name: 'highlight_word'; scene: number; word: string }
  | { name: 'change_size'; scene: number; size: Size }
  | { name: 'change_font'; font: string }
  | { name: 'add_scene'; after: number; text: string }
  | { name: 'remove_scene'; scene: number }
  | { name: 'move_scene'; scene: number; to: number };

const number = (description: string) => ({ type: 'number', description });
const text = (description: string) => ({ type: 'string', description });
const one = (values: readonly string[]) => ({ type: 'string', enum: [...values] });
const scene = number('scene number, starting at 1');

/** The API accepts at most 20 `strict` tools per request (above that it refuses everything). */
export const MAX_STRICT_TOOLS = 20;

/** `strict: false` for the ones over the limit: the format is still checked by `conferirChamadas`. */
const tool = (name: ToolCall['name'] | 'report_unsupported' | 'ask', description: string, properties: Record<string, object>, strict = true) => ({
  name,
  description,
  strict,
  input_schema: { type: 'object' as const, properties, required: Object.keys(properties), additionalProperties: false },
});

/** Does not change the video: it is how the AI reports what it left out (next to the tools it writes almost nothing). */
export const WARNING = 'report_unsupported';
/** Does not change the video: it is how the AI asks for data only the person has, while doing the rest. */
export const QUESTION = 'ask';

export const TOOLS = [
  tool('change_text', 'Changes the phrase of a scene (up to 12 words). On the last scene (closing), changes the line under the logo, which can be the site address or a short phrase.', { scene, text: text('the new phrase') }),
  tool('change_background', 'Changes the background mood of a scene.', { scene, background: one(BACKGROUNDS) }),
  tool('change_animation', 'Changes how the text of a scene enters.', { scene, entrance: one(ENTRANCES) }),
  tool('change_transition', 'Changes how a scene moves to the next one.', { scene, transition: one(TRANSITIONS) }),
  tool('change_duration', 'Sets how many seconds a scene stays.', { scene, seconds: number('duration') }),
  tool('change_pace', 'Changes the pace of the whole video (how long each scene stays on screen).', { pace: one(PACES) }),
  tool('change_motion_blur', 'How much motion blur moving things leave, in the whole video.', { level: one(BLURS) }),
  tool('change_color', 'Changes a brand color in the whole video.', { target: one(TARGETS), color: text('hexadecimal, e.g. #2563EB') }),
  tool('set_card', 'Adds or swaps the card of a phrase scene. To edit a card, send the whole content with the change.', { scene, type: one(AI_CARDS), content: text('JSON with the fields of the type, as in the examples') }),
  tool('use_image', 'Puts one of the sent pictures on a phrase scene, or swaps/adjusts the one already there. The code picks the card template and blocks the excess. A card with no background is change_card_background; removing the picture is remove_card. Use only pictures from the "images" list of the video.', { scene, photo: text('id of the picture in the images list, such as i1'), crop: one(CROPS), zoom: number('zoom in %, from 100 to 400 (100 = whole picture in the card)') }, false),
  tool('remove_card', 'Removes the card of a scene.', { scene }),
  tool('change_card_background', 'Removes or adds the card surface. "without" = the card floats, blended with the video background; "with" = the card with its own surface.', { scene, background: one(CARD_BACKGROUNDS) }),
  // beyond the API limit of 20 strict tools (the code check applies the same way)
  tool('change_tone', 'Changes the motion tone of the whole video: "serious" = only discreet entrances and transitions (B2B company, executives, high income); "balanced" = more movement and variety. What was asked for a single scene does not change.', { tone: one(TONES) }, false),
  tool('change_card_arrival', 'Changes how the card of a scene arrives: "rise" = rises from below; "word" = the highlighted word turns into the card (only with a light background, a highlight in the phrase and a button, notification, metric, list or activity card).', { scene, arrival: one(CARD_ARRIVALS) }, false),
  tool('highlight_word', 'Highlights a word of the phrase; empty removes the highlight.', { scene, word: text('word that is in the phrase') }),
  tool('change_size', 'Changes the text size of a scene.', { scene, size: one(SIZES) }),
  tool('change_font', 'Changes the font of the whole video. Any Google Fonts family, with the exact name (e.g. Montserrat, DM Sans).', { font: { type: 'string' } }),
  tool('add_scene', 'Creates a phrase scene.', { after: number('after which scene (0 = at the start)'), text: text('the phrase') }),
  tool('remove_scene', 'Removes a scene.', { scene }),
  tool('move_scene', 'Moves a scene to another position.', { scene, to: number('new position') }),
  tool(WARNING, 'Call once for each part of the request that no other tool can do.', { what: text('what was left out, in a few words. E.g. background music') }),
  tool(QUESTION, 'Call when a part of the request depends on data only the person has (chart numbers, a price, a client name).', { question: text('a short direct question saying what the person needs to provide') }),
];

const HEXADECIMAL = /^#[0-9a-fA-F]{6}$/;

/**
 * What is valid in each numeric field, by name. It sits next to the schema: a tool with a new field declares
 * the rule here. `scene`, `to` and `after` are positions; "after" 0 is the start.
 */
export function numberRule(name: string, value: number, scenes: number): boolean {
  if (name === 'seconds') return value >= 0.5 && value <= 15;
  if (name === 'zoom') return value >= 100 && value <= 400;
  return Number.isInteger(value) && value >= (name === 'after' ? 0 : 1) && value <= scenes;
}

/** What is valid in each free text field, by name. Card content is checked whole, together with the type. */
export function textRule(name: string, value: string): boolean {
  if (name === 'content') return value.length <= 2000;
  if (name === 'color') return HEXADECIMAL.test(value);
  if (name === 'photo') return /^i\d{1,2}$/.test(value);
  if (name === 'word') return value.length <= 40;
  if (name === 'font') return FONT_NAME.test(value);
  // the warning does not go into the video: it fits an explanation, shortened in the answer
  if (name === 'what' || name === 'question') return value.trim() !== '' && value.length <= 600;
  return value.trim() !== '' && value.length <= 120 && value.split('\n').length <= 2 && value.split(/\s+/).filter(Boolean).length <= 12;
}
