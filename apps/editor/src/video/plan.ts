/**
 * The plan of a video: what the AI (or a person) writes. It picks scene templates, cards,
 * backgrounds and texts; the builder (`build.ts`) draws and animates.
 * Errors are sentences that go straight back to whoever wrote the plan.
 */
import { darkBackground, readCard, BLURS, CARD_ARRIVALS, ENTRANCES, type CardArrival, type Blur, BACKGROUNDS, TEMPLATES, TRANSITIONS, PACES, TONES, type Tone, type Mood, type Entrance, type Transition, type Pace, type Size } from '@speed-motion/ai';
import { CARDS, type Card } from '@speed-motion/ai';
import type { Theme } from './components';
import { IMAGE_LIMIT, MAX_IMAGES, IMAGE_URL, type PlanImage } from './image';

export type { Card as PlanCard, PlanImage as PlanPhoto };

export interface Brand {
  name: string;
  theme: Theme;
  /** base color of the dark background */
  dark: string;
  /** vivid brand color, used in glows and highlights on dark */
  glow: string;
  /** text on the dark background */
  lightOnDark: string;
  /** SVG files, as text */
  logo: { light: string; dark: string; symbol?: string; /** without a logo file: the video writes the brand name */ word?: boolean };
}

const glowOf = (hex: string) => [1, 3, 5].reduce((s, i, n) => s + (parseInt(hex.slice(i, i + 2), 16) / 255) * [0.21, 0.72, 0.07][n], 0);

/** A dark button disappears on a dark background: there it turns light. */
export function buttonColors(brand: Brand, dark: boolean) {
  const { primary, onPrimary } = brand.theme;
  return dark && glowOf(primary) < 0.3 ? { primary: brand.lightOnDark, onPrimary: brand.dark } : { primary, onPrimary };
}

interface Base {
  /** how the scene appears on the timeline and in warnings */
  name: string;
  background: Mood;
  /** requested duration; without it the builder computes from reading time */
  seconds?: number;
  /** Match Cut to the next scene; without it the builder rotates */
  transition?: Transition;
}

/** cards whose surface is not a single box of its size: stack of three notices, two columns and the one that swaps names in place */
const WITHOUT_SINGLE_SURFACE: readonly string[] = ['notifications', 'comparison', 'names'];

/** cards with a whole surface, which the highlight can turn into */
export const WORD_MORPH_CARDS: readonly string[] = CARDS.filter((t) => !WITHOUT_SINGLE_SURFACE.includes(t));

/** The highlight word only becomes the card (the phone does not count: the device is a single drawing, without the box the highlight would become) on a light background, with the highlight in the phrase and a card with a surface. */
export const wordCanBecomeCard = (scene: Scene): boolean =>
  scene.template === 'phrase' && !!scene.highlight && !!scene.card && !scene.noBackground && !darkBackground(String(scene.background)) && WORD_MORPH_CARDS.includes(scene.card.type) && !(scene.card.type === 'image' && scene.card.frame === 'phone');

export type Scene =
  /** phrase in the center; with `card`, the phrase comes first and the card after. `\n` breaks the line. */
  | (Base & { template: 'phrase'; text: string; highlight?: string; card?: Card; noBackground?: boolean; entrance?: Entrance; size?: Size; arrival?: CardArrival })
  | (Base & { template: 'logo' })
  /** logo and a line below: the site address or a short phrase */
  | (Base & { template: 'closing'; address: string });

export interface Plan {
  name: string;
  pace: Pace;
  /** the manner of movement: serious uses only discreet entrances and transitions; without it, balanced */
  tone?: Tone;
  /** how much motion blur; without it, normal */
  blur?: Blur;
  /** requested size, in seconds: the builder stretches or shrinks each scene to get close */
  duration?: number;
  brand: Brand;
  /** photos the person sent or that came from their site; image cards point to them by id */
  images?: Record<string, PlanImage>;
  scenes: Scene[];
}

const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const full = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';

export const wordsOf = (text: string) => text.split(/\s+/).filter(Boolean);

/** Plan problems. Empty list = the builder can work. */
export function validate(raw: unknown): string[] {
  const errors: string[] = [];
  if (!object(raw)) return ['The plan is empty or is not an object.'];
  const { name, pace, brand, scenes } = raw;
  if (!full(name)) errors.push('The video name is missing.');
  if (raw.blur !== undefined && !(BLURS as readonly unknown[]).includes(raw.blur)) errors.push(`Unknown motion blur. Use ${BLURS.join(', ')}.`);
  if (raw.duration !== undefined && !(typeof raw.duration === 'number' && raw.duration >= 5 && raw.duration <= 120)) errors.push('Invalid requested duration (between 5 and 120 seconds).');
  if (!(PACES as readonly unknown[]).includes(pace)) errors.push(`Unknown pace. Use ${PACES.join(', ')}.`);
  if (raw.tone !== undefined && !(TONES as readonly unknown[]).includes(raw.tone)) errors.push(`Unknown tone. Use ${TONES.join(', ')}.`);

  if (!object(brand) || !object(brand.theme) || !object(brand.logo)) errors.push('The brand is missing (colors, fonts and logo).');
  else {
    const colors = ['text', 'softText', 'primary', 'onPrimary', 'accent', 'softAccent', 'softSuccess', 'surface', 'border', 'background', 'title', 'body', 'mono'];
    for (const field of colors) if (!full(brand.theme[field])) errors.push(`Missing "${field}" in the brand theme.`);
    for (const fieldName of ['dark', 'glow', 'lightOnDark']) if (!full(brand[fieldName])) errors.push(`Missing "${fieldName}" in the brand.`);
    for (const side of ['light', 'dark']) if (!full(brand.logo[side])) errors.push(`Missing the logo for background ${side}.`);
  }

  if (raw.images !== undefined) {
    const list = object(raw.images) ? Object.entries(raw.images) : undefined;
    if (!list || list.length > MAX_IMAGES) errors.push(`A plan takes at most ${MAX_IMAGES}.`);
    else
      for (const [id, im] of list) {
        const ok = object(im) && full(im.name) && typeof im.url === 'string' && IMAGE_URL.test(im.url) && im.url.length <= IMAGE_LIMIT && typeof im.width === 'number' && typeof im.height === 'number' && im.width > 0 && im.height > 0 && (im.description === undefined || (typeof im.description === 'string' && im.description.length <= 120));
        if (!ok) errors.push(`The image "${id}" is not valid: only PNG, JPEG or WebP, up to ${Math.round(IMAGE_LIMIT / 1e6 * 10) / 10} MB.`);
      }
  }

  if (!Array.isArray(scenes) || !scenes.length) return [...errors, 'The plan has no scenes.'];
  scenes.forEach((scene: unknown, i) => {
    const where = `Scene ${i + 1}`;
    if (!object(scene)) return void errors.push(`${where}: is not a scene.`);
    if (!full(scene.name)) errors.push(`${where}: the name is missing.`);
    if (!(BACKGROUNDS as readonly unknown[]).includes(scene.background)) errors.push(`${where}: background "${scene.background}" does not exist. Use ${BACKGROUNDS.join(', ')}.`);
    if (scene.seconds !== undefined && !(typeof scene.seconds === 'number' && scene.seconds > 0)) errors.push(`${where}: invalid duration.`);
    if (scene.transition !== undefined && !(TRANSITIONS as readonly unknown[]).includes(scene.transition)) errors.push(`${where}: transition "${scene.transition}" does not exist. Use ${TRANSITIONS.join(', ')}.`);
    if (scene.template === 'phrase' && scene.arrival !== undefined && !(CARD_ARRIVALS as readonly unknown[]).includes(scene.arrival)) errors.push(`${where}: card arrival "${scene.arrival}" does not exist.`);
    if (scene.entrance !== undefined && !(ENTRANCES as readonly unknown[]).includes(scene.entrance)) errors.push(`${where}: text entrance "${scene.entrance}" does not exist. Use ${ENTRANCES.join(', ')}.`);
    const before: unknown = scenes[i - 1];
    for (const field of ['entrance', 'transition'] as const)
      if (scene[field] !== undefined && object(before) && before[field] === scene[field]) errors.push(`${where}: repeats the ${field} of the previous scene ("${scene[field]}"). Vary it.`);
    if (!(TEMPLATES as readonly unknown[]).includes(scene.template)) return void errors.push(`${where}: template "${scene.template}" does not exist. Use ${TEMPLATES.join(', ')}.`);
    if (scene.template === 'closing' && !full(scene.address)) errors.push(`${where}: the closing line is missing (site or phrase).`);
    if (scene.template !== 'phrase') return;

    if (!full(scene.text)) return void errors.push(`${where}: the text is missing.`);
    if (scene.text.split('\n').length > 2) errors.push(`${where}: at most two lines of text.`);
    if (wordsOf(scene.text).length > 12) errors.push(`${where}: text too long (12 words at most). Split it into two scenes.`);
    if (scene.highlight !== undefined) {
      if (!full(scene.highlight) || !scene.text.includes(scene.highlight)) errors.push(`${where}: the highlight "${scene.highlight}" is not in the text.`);
      else if (!darkBackground(String(scene.background)) && wordsOf(scene.highlight).length > 1) errors.push(`${where}: on a light background the highlight is a single word.`);
    }

    if (scene.card !== undefined) for (const error of readCard(scene.card).errors) errors.push(`${where}: ${error}`);
  });
  return errors;
}
