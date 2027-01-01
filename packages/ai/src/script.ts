/**
 * The script the AI returns, checked: only phrase, highlight and card of each beat. What does not
 * pass is discarded or returned as an error; none of it reaches the video without the code completing it
 * (`apps/editor/src/video/script.ts`). The route body comes from outside, so it is rebuilt field by field.
 */
import { aiCard, MAX_IMAGE_CARDS, type Card } from './cards';
import { inventedFigures } from './figures';
import { VIDEO_KINDS, readDuration, readVariant, phraseBeats, type Duration, type VideoKind } from './skeletons';

export interface SceneContent {
  text: string;
  /** a word that is in the text */
  highlight?: string;
  card?: Card;
  /** id of an uploaded photo (i1, i2...) that suits the scene; the code picks the card template */
  photo?: string;
}

/** Customer testimonial the site already shows: exact text, never rewritten. */
export interface Testimonial {
  phrase: string;
  name: string;
  jobTitle?: string;
}

export interface ScriptRequest {
  type: VideoKind;
  /** video seconds: decides how many scenes the script has */
  duration: Duration;
  /** 0 to 2: changes the scene order (`skeletons.ts`) */
  variant: number;
  /** what the request and the site say that may go into the video (plans, prices, numbers) */
  facts: string[];
  /** what the video sells and to whom */
  summary: string;
  brand: string;
  call: string;
  /** what the person answered in the questions, in the text they saw */
  answers: { question: string; answer: string }[];
  /** what is worth copying from the reference style */
  references: string[];
  /** real testimonials read from the site: the only way to use the testimonial card without the person providing one */
  testimonials?: Testimonial[];
  /** the uploaded photos: id and a short sentence about each (the image itself never goes to the AI) */
  images: { id: string; description: string; cropped?: boolean }[];
}

export class InvalidScriptRequest extends Error {}

const object = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const brief = (v: unknown, limit: number) => (typeof v === 'string' ? v.replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim().slice(0, limit) : '');
const words = (t: string) => t.split(/\s+/).filter(Boolean);

export function readScriptRequest(raw: unknown): ScriptRequest {
  const c = object(raw);
  const summary = brief(c.summary, 600);
  if (!summary) throw new InvalidScriptRequest('Write what the video needs to sell.');
  const type = (VIDEO_KINDS as readonly unknown[]).includes(c.type) ? (c.type as VideoKind) : 'launch';
  const list = (v: unknown, n: number) => (Array.isArray(v) ? v.slice(0, n) : []);
  return {
    type,
    duration: readDuration(c.duration),
    variant: readVariant(c.variant),
    summary,
    facts: list(c.facts, 8).map((f) => brief(f, 140)).filter(Boolean),
    brand: brief(c.brand, 60),
    call: brief(c.call, 40),
    answers: list(c.answers, 6).flatMap((r) => {
      const o = object(r);
      return brief(o.answer, 200) ? [{ question: brief(o.question, 120), answer: brief(o.answer, 200) }] : [];
    }),
    references: list(c.references, 3).map((r) => brief(r, 200)).filter(Boolean),
    testimonials: list(c.testimonials, 4).flatMap((r) => {
      const o = object(r);
      return brief(o.phrase, 300) && brief(o.name, 60) ? [{ phrase: brief(o.phrase, 300), name: brief(o.name, 60), ...(brief(o.jobTitle, 80) && { jobTitle: brief(o.jobTitle, 80) }) }] : [];
    }),
    images: list(c.images, 8).flatMap((x) => {
      const o = object(x);
      const id = brief(o.id, 4);
      return /^i\d{1,2}$/.test(id) ? [{ id, description: brief(o.description, 80), ...(o.cropped === true && { cropped: true }) }] : [];
    }),
  };
}

/** What the person gave: the only source of the numbers shown in the video. */
export const givenData = (r: ScriptRequest): string[] => [
  r.summary,
  r.brand,
  r.call,
  ...r.facts,
  // the chosen duration is a setting, not a figure of the product
  ...r.answers.map((a) => a.answer).filter((a) => !/^\d+\s*(s|sec|secs|seconds?)?$/i.test(a)),
  ...(r.testimonials ?? []).flatMap((t) => [t.phrase, t.name, t.jobTitle ?? '']),
];

export type ParsedScript = { ok: true; name: string; scenes: SceneContent[]; missing: string[]; discarded: string[] } | { ok: false; errors: string[] };

/** Checks the AI answer against the skeleton. Error = a sentence for a second attempt. */
export function readScript(
  raw: unknown,
  type: VideoKind,
  duration?: Duration,
  variant = 0,
  photos: readonly string[] = [],
  /** from `givenData`; without it numbers are not checked */
  given?: readonly string[],
  /** last attempt: extra scenes are cut instead of refused */
  lastTry = false,
): ParsedScript {
  const r = object(raw);
  const beats = phraseBeats(type, duration, variant);
  let scenes = Array.isArray(r.scenes) ? r.scenes : [];
  if (lastTry && scenes.length > beats.length) scenes = scenes.slice(0, beats.length);
  if (scenes.length !== beats.length) return { ok: false, errors: [`Write exactly ${beats.length} scenes, one for each beat, in order, with no scene for the logo or closing. You wrote ${scenes.length}.`] };

  const errors: string[] = [];
  const discarded: string[] = [];
  const used = new Set<string>();
  const written = scenes.map((rawOne, i): SceneContent => {
    const c = object(rawOne);
    const beat = beats[i];
    const where = `Scene ${i + 1} (${beat.name})`;
    const text = typeof c.text === 'string' ? c.text.replace(/\r/g, '').split('\n').map((l) => brief(l, 120)).filter(Boolean).join('\n') : '';
    if (!text) errors.push(`${where}: the text is missing.`);
    else if (text.split('\n').length > 2) errors.push(`${where}: at most two lines.`);
    else if (words(text).length > 12) errors.push(`${where}: text too long (12 words at most).`);

    const made = given ? inventedFigures(text, given) : [];
    if (made.length) errors.push(`${where}: the person did not give the number ${made.join(', ')}. Rewrite the phrase without it.`);

    const content: SceneContent = { text };
    const highlight = brief(c.highlight, 40);
    if (highlight) {
      if (words(highlight).length === 1 && text.includes(highlight)) content.highlight = highlight;
      else discarded.push(`${where}: highlight "${highlight}" is not a word of the text.`);
    }
    const cardKind = typeof c.card === 'string' ? c.card : 'none';
    if (cardKind !== 'none') {
      const card = beat.card === 'maybe' ? aiCard(cardKind, c.content) : undefined;
      const invented = card && given ? inventedFigures(card, given) : [];
      if (card && !invented.length) content.card = card;
      else if (card) discarded.push(`${where}: card "${cardKind}" discarded (numbers not given: ${invented.join(', ')}).`);
      else discarded.push(`${where}: card "${cardKind}" discarded (${beat.card === 'maybe' ? 'invalid content' : 'this beat takes no card'}).`);
    }
    // photo: only an existing id, once each, on a beat that accepts a card and has no other, up to the limit
    const photo = typeof c.photo === 'string' ? c.photo.trim() : '';
    if (photo && !content.card && beat.card === 'maybe' && photos.includes(photo) && !used.has(photo) && used.size < MAX_IMAGE_CARDS) {
      used.add(photo);
      content.photo = photo;
    } else if (photo) discarded.push(`${where}: picture "${photo}" discarded.`);
    return content;
  });
  if (errors.length) return { ok: false, errors };
  const missing = (Array.isArray(r.missing) ? r.missing : []).map((f) => brief(f, 140)).filter(Boolean).slice(0, 3);
  return { ok: true, name: brief(r.name, 80), scenes: written, missing, discarded };
}
