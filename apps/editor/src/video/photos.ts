/**
 * Puts the photos the person (or the site) brought into the video, without AI: the AI never picks an image.
 * The code picks scenes that only have text, spreads the photos among them and leaves everything adjustable.
 */
import { MAX_IMAGE_CARDS, type Card, type Frame } from '@speed-motion/ai';
import type { Scene, Plan } from './plan';

/** At most this many image cards, so it does not turn into a photo album. */
export const MAX_PHOTOS_IN_SCRIPT = MAX_IMAGE_CARDS;
/** Frames that rotate among ordinary photos; a cutout product always uses the plain one, which fits whole. */
const ROTATION: Frame[] = ['top', 'full', 'plain'];

/** The image card the code builds for a photo: the template is its choice (cutout uses the plain one; others rotate by `k`). */
export function photoCard(id: string, image: { transparent?: boolean }, k = 0): Extract<Card, { type: 'image' }> {
  const frame = image.transparent ? 'plain' : ROTATION[k % ROTATION.length];
  return { type: 'image', file: id, shape: 'contain', zoom: 100, x: 50, y: 50, corner: 'soft', frame };
}

/**
 * A cutout image (PNG or WebP with transparent areas: logo, badge, product) already has its shape, and inside a white box
 * it looks like a stuck on sticker. It goes loose over the scene background; an ordinary photo keeps a background. The person can change it in Adjust.
 */
export const floatsIfCutout = (image?: { transparent?: boolean }): { noBackground?: true } => (image?.transparent ? { noBackground: true } : {});

export function placeImages(plan: Plan): Plan {
  const ids = Object.keys(plan.images ?? {});
  // if the person already picked image cards, nothing changes
  if (!ids.length || plan.scenes.some((c) => c.template === 'phrase' && c.card?.type === 'image')) return plan;
  // the first scene is the opening: text only
  const free = plan.scenes.map((c, i) => [c, i] as const).filter(([c, i]) => i > 0 && c.template === 'phrase' && !c.card);
  const howMany = Math.min(ids.length, MAX_PHOTOS_IN_SCRIPT, free.length);
  if (!howMany) return plan;
  const chosenList = Array.from({ length: howMany }, (_, k) => free[Math.floor(((k + 0.5) * free.length) / howMany)][1]);
  const scenes = plan.scenes.map((c, i): Scene => {
    const k = chosenList.indexOf(i);
    if (k < 0 || c.template !== 'phrase') return c;
    return { ...c, card: photoCard(ids[k], plan.images![ids[k]], k), ...floatsIfCutout(plan.images![ids[k]]) };
  });
  return { ...plan, scenes };
}
