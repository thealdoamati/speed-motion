/** Tools for the cards of a phrase scene, including the photo (`use_image`). */
import type { ToolCall } from '@speed-motion/ai';
import { CARD_NAMES, cardOf } from '@speed-motion/ai';
import { MAX_PHOTOS_IN_SCRIPT, floatsIfCutout } from '../../video/photos';
import { wordCanBecomeCard } from '../../video/plan';
import { tiny } from './helpers';
import { inPhrase } from './types';

type From<N extends ToolCall['name']> = Extract<ToolCall, { name: N }>;

export const set_card = inPhrase<From<'set_card'>>(
  (current, c, plan) => {
    const card = cardOf(c.type, c.content);
    if (!card) return current;
    // the testimonial photo only counts if it is a video image (an id, never an address)
    if (card.type === 'testimonial' && card.photo && !plan.images?.[card.photo]) delete card.photo;
    return { ...current, card };
  },
  (c) => `Scene card ${c.scene}: ${tiny(CARD_NAMES[c.type])}`,
);

export const remove_card = inPhrase<From<'remove_card'>>(
  (current) => {
    const { card: _, noBackground: __, ...rest } = current;
    return rest;
  },
  (c) => `Card removed from the scene ${c.scene}`,
);

/**
 * How the card arrives. "word" only works where the word can become the card (light background, highlight, card with
 * a surface): otherwise nothing changes and the person is told the video stays as it was.
 */
export const change_card_arrival = inPhrase<From<'change_card_arrival'>>(
  (current, c) => (c.arrival === 'word' && !wordCanBecomeCard(current) ? current : { ...current, arrival: c.arrival }),
  (c) => (c.arrival === 'word' ? `Scene card ${c.scene} comes from the highlighted word` : `Scene card ${c.scene} rises from below`),
);

export const change_card_background = inPhrase<From<'change_card_background'>>(
  (current, c) => {
    if (!current.card) return current;
    const { noBackground: _, ...rest } = current;
    return c.background === 'without' ? { ...rest, noBackground: true } : rest;
  },
  (c) => (c.background === 'without' ? `Scene card ${c.scene} floating, no background` : `Scene card ${c.scene} with background`),
);

/**
 * Puts an uploaded photo on the scene or adjusts the one there. The code picks the template (a cutout uses the
 * plain one; a scene that already has an image keeps the person's) and blocks a missing photo and a 4th image card.
 */
export const use_image = inPhrase<From<'use_image'>>(
  (current, c, plan) => {
    const image = plan.images?.[c.photo];
    const already = current.card?.type === 'image' ? current.card : undefined;
    const inUse = plan.scenes.filter((x) => x.template === 'phrase' && x.card?.type === 'image').length;
    if (!image || (!already && inUse >= MAX_PHOTOS_IN_SCRIPT)) return current;
    // a cutout always fits whole
    const shape = image.transparent ? 'contain' : c.crop;
    if (already) return { ...current, card: { ...already, file: c.photo, shape, zoom: c.zoom } };
    // new card: a cutout image goes loose (no white box); an ordinary photo, with background
    return { ...current, ...floatsIfCutout(image), card: { type: 'image', file: c.photo, shape, zoom: c.zoom, x: 50, y: 50, corner: 'soft', frame: image.transparent ? 'plain' : 'top' } };
  },
  (c) => `Image on the scene ${c.scene}: ${c.photo}, zoom ${c.zoom}%`,
);
