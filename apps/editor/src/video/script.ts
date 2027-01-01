/**
 * From the AI text to the plan: the code fills in what is a rule. The AI only wrote phrase, highlight and
 * card of each beat (`SceneContent`); here come the structure of the video kind, the call button,
 * the logo, the closing and the backgrounds. Entrances, transitions and durations stay blank: the builder
 * rotates entrances and transitions and computes duration from reading time.
 */
import { skeleton, type SceneContent, type Duration, type VideoKind } from '@speed-motion/ai';
import { photoCard, MAX_PHOTOS_IN_SCRIPT, floatsIfCutout } from './photos';
import type { Scene, Brand, Plan } from './plan';

export type Style = 'brand' | 'light' | 'dark';

/**
 * Gradient and flat alternate (all gradient is tiring); the last beat is always dark. Three
 * cycles per style, chosen by the variant; `liso_destaque` and `liso_apoio` use the brand colors.
 */
const BACKGROUND_CYCLES: Record<Style, Scene['background'][][]> = {
  brand: [
    ['halo', 'flat_dark', 'diagonal', 'flat', 'halo', 'flat'],
    ['dark', 'flat', 'halo', 'flat_highlight', 'flat_dark', 'diagonal'],
    ['diagonal', 'flat_highlight', 'dark', 'halo', 'flat', 'flat_dark'],
  ],
  light: [
    ['halo', 'flat', 'diagonal', 'flat', 'halo', 'flat'],
    ['flat', 'halo', 'flat_highlight', 'diagonal', 'flat', 'flat_support'],
    ['diagonal', 'flat', 'flat_support', 'halo', 'flat_highlight', 'flat'],
  ],
  dark: [
    ['dark', 'flat_dark', 'diagonal', 'flat_dark', 'halo', 'flat_dark'],
    ['flat_dark', 'dark', 'flat_highlight', 'dark', 'flat_dark', 'halo'],
    ['dark', 'diagonal', 'flat_dark', 'halo', 'dark', 'flat_dark'],
  ],
};

export function beatBackground(style: Style, i: number, total: number, variant = 0): Scene['background'] {
  if (i === total - 1) return 'dark';
  const cycle = BACKGROUND_CYCLES[style][variant % BACKGROUND_CYCLES[style].length];
  return cycle[i % cycle.length];
}

export interface Context {
  name: string;
  pace: Plan['pace'];
  tone?: Plan['tone'];
  brand: Brand;
  style: Style;
  duration: Duration;
  variant: number;
  /** call button text */
  call: string;
  /** site or phrase of the last scene */
  address: string;
  /** the uploaded photos: the AI picks a `photo` on a scene and the code builds the card */
  images?: Plan['images'];
}

export function complete(type: VideoKind, content: SceneContent[], c: Context): Plan {
  const beats = skeleton(type, c.duration, c.variant);
  let parsed = 0;
  const photos: string[] = [];
  const scenes = beats.map((m, i): Scene => {
    const background = beatBackground(c.style, i, beats.length, c.variant);
    if (m.template === 'logo') return { template: 'logo', name: m.name, background };
    if (m.template === 'closing') return { template: 'closing', name: m.name, background, address: c.address };
    const { text, highlight, card: fromContent, photo } = content[parsed++];
    // the chosen photo becomes an image card, in the template the code picks and up to the limit
    const image = photo ? c.images?.[photo] : undefined;
    const used = photos.length;
    const card = fromContent ?? (image && m.card === 'maybe' && used < MAX_PHOTOS_IN_SCRIPT ? (photos.push(photo!), photoCard(photo!, image, used)) : undefined);
    return {
      template: 'phrase',
      name: m.name,
      background,
      text,
      ...(highlight && { highlight }),
      ...(card?.type === 'image' && floatsIfCutout(c.images?.[card.file])),
      ...(m.card === 'button' ? { card: { type: 'button' as const, label: c.call, icon: 'arrow_forward' } } : card && { card }),
    };
  });
  return { name: c.name, pace: c.pace, ...(c.tone && c.tone !== 'balanced' && { tone: c.tone }), duration: c.duration, brand: c.brand, scenes, ...(c.images && Object.keys(c.images).length && { images: c.images }) };
}
