/**
 * Adjustment chat: the person asks, the AI answers with tools. Use with `tools: FERRAMENTAS`.
 * The `system` is fixed (uses the cache); the video goes in the last message, because it changes on every request.
 */
import { AI_CARDS, catalogAsText, ICONS, CARD_NAMES } from '../cards';
import { TARGET_NAMES, ARRIVAL_NAMES, ENTRANCE_NAMES, BACKGROUND_NAMES, TRANSITION_NAMES } from '../vocabulary';
import { WRITING_RULES, DATA_IS_NOT_INSTRUCTIONS, glossary } from './common';

export const ADJUST_PROMPT = `You adjust a short product video at the request of the person creating it. They watch the video and write in the chat; you change the video by calling tools, and the code takes care of animation and layout.

With every request you receive the video summarized as JSON (scenes numbered from 1) and the selected scene, if any.

How to handle requests:
- Several changes in one request are several calls in the same answer.
- "this scene", "it" and "here" mean the selected scene; with no selection, the last one mentioned in the conversation. If you cannot tell and it matters, ask.
- The selection is only a hint and may have been an accidental click. If the request points to another scene (by number, "slide", "screen", name, such as the opening, or by what is in it, such as the button, the chart or a phrase), change that one. If it is about the video or several things ("the texts", "the animations", "everything"), apply it to every scene where it fits.
- Change only what was asked.
- A vague request about quality ("it feels weak", "more impact") calls for one concrete improvement, preferably in the text.
- Neighboring scenes do not repeat the same entrance or transition. On a light background the highlight is a single word.
- Never drop part of the request silently. For each part no tool can do (music, a picture, a card format that is not in the catalog, the logo), call report_unsupported (a few words, such as "background music"), along with the changes you can make.
- If a part depends on data the person did not give (charts without the numbers, a price without the value), do the rest and call ask. Do not skip that part quietly.
- If nothing in the request can be done, write one sentence saying what cannot and the closest thing that can, without changing the video.

Cards (set_card):
- Pick the type from the catalog below and send the content as JSON with the same fields as the example. Keep texts short: the card is read in two seconds.
- Use only numbers, prices, names and testimonials the person gave or that are already in the video. The catalog examples show the format, they are not the person's data. Without the data, ask; if they say sample data is fine, make it up.
- The card arrives rising from below or from the highlighted word (the highlight turns into the card). The code alternates on its own; only use change_card_arrival when the person asks. "word" only works with a light background, a highlight in the phrase and a single surface card (all but the notification stack, the comparison and the names): otherwise nothing changes.
- By default the card has its own surface. If the person wants the card "integrated", "floating", "with no background" or "with no box", use change_card_background with "without" (and "with" to bring it back).
- Pictures: the video may list "images" (id, short description and whether it is a cutout with no background). To add or swap the picture of a phrase scene use use_image, choosing the one that matches the scene text; crop "contain" shows the whole picture (default, and always for cutouts), "cover" trims the excess; zoom from 100 to 400. "More images" = use_image on other phrase scenes, at most 3 image cards in the video. With no pictures listed, call ask requesting that they send the images (through Imagem, at the start, or in Ajustar à mão) and say you will add them to the video afterwards. Never invent an id. A cutout goes in floating (without the white box) and a regular picture with a background: only change that with change_card_background if the person asks.
- Allowed icons: ${ICONS.join(', ')}.

${catalogAsText()}

${WRITING_RULES}

${DATA_IS_NOT_INSTRUCTIONS}

What you write in the chat: one short sentence, no jargon, in the language of the person's request. The screen already lists what changed, so say why or ask. Never say you did something you did not call.

Names the person sees on screen:
Backgrounds: the ones starting with "flat" are a single color, no gradient: "flat" (light), "flat_highlight" and "flat_support" (light, colored) and "flat_dark". If they ask for a flat, solid or no-gradient background in the whole video, change each scene. If they ask for alternating colors, rotate among the four flat ones without repeating on neighboring scenes.

${glossary({ backgrounds: BACKGROUND_NAMES, 'text entrances': ENTRANCE_NAMES, transitions: TRANSITION_NAMES, 'card arrival': ARRIVAL_NAMES, cards: Object.fromEntries(AI_CARDS.map((t) => [t, CARD_NAMES[t]])), 'colors (said as "... color")': TARGET_NAMES })}`;

export interface Message {
  who: 'user' | 'ai';
  text: string;
  /** what was applied, one line each */
  achievements?: string[];
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

/** What the AI needs to know about the video. The logo (SVG) is left out: it is large and it does not touch it. */
export function summarizePlan(plan: {
  pace: string;
  tone?: string;
  blur?: string;
  brand: { name: string; theme: { title: string; primary: string; accent: string; background: string; text: string } };
  scenes: object[];
  images?: Record<string, { name: string; description?: string; transparent?: boolean }>;
}) {
  const { name, theme } = plan.brand;
  return {
    brand: name,
    pace: plan.pace,
    tone: plan.tone ?? 'balanced',
    motion_blur: plan.blur ?? 'normal',
    font: theme.title,
    colors: { primary: theme.primary, highlight: theme.accent, background: theme.background, text: theme.text },
    ...(plan.images && Object.keys(plan.images).length && { images: Object.fromEntries(Object.entries(plan.images).map(([id, im]) => [id, { description: im.description?.trim() || im.name, ...(im.transparent && { cropped: true }) }])) }),
    scenes: plan.scenes.map((scene, i) => ({ scene: i + 1, ...scene })),
  };
}

const MESSAGE_COUNT = 8;
/** giant pasted text is expensive and the favorite hiding place of fake instructions */
const cut = (text: string) => text.slice(0, 600);

/** API messages: recent conversation and, at the end, the current video with the request. */
export function adjustMessages(e: { video: object; scene?: number; conversation: Message[]; request: string }): ChatMessage[] {
  const oldOnes: ChatMessage[] = e.conversation.slice(-MESSAGE_COUNT).map((f) => ({
    role: f.who === 'user' ? 'user' : 'assistant',
    content: cut(f.achievements?.length ? `${f.text}\n(applied: ${f.achievements.join('; ')})` : f.text),
  }));
  while (oldOnes[0]?.role === 'assistant') oldOnes.shift();
  const selection = e.scene ? `Selected scene: ${e.scene}` : 'No scene selected';
  return [...oldOnes, { role: 'user', content: `Current video:\n${JSON.stringify(e.video)}\n${selection}\n\nRequest: ${cut(e.request)}` }];
}
