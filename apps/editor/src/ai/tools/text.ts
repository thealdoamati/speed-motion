/** Tools for the text of a scene and the video font. */
import type { ToolCall } from '@speed-motion/ai';
import { ENTRANCE_NAMES } from '@speed-motion/ai';
import type { Scene } from '../../video/plan';
import { tiny, releaseEqual } from './helpers';
import { inScene, inPhrase, type Tool } from './types';

type From<N extends ToolCall['name']> = Extract<ToolCall, { name: N }>;

export const change_text = inScene<From<'change_text'>>(
  (current, c) => (current.template === 'phrase' ? { ...current, text: c.text } : current.template === 'closing' ? { ...current, address: c.text } : current),
  (c) => `Text of scene ${c.scene}: "${c.text}"`,
);

const sceneEntrance = inPhrase<From<'change_animation'>>((current, c) => ({ ...current, entrance: c.entrance }), (c) => `Text of scene ${c.scene} appears ${tiny(ENTRANCE_NAMES[c.entrance])}`);

/** The chosen entrance wins; a neighbor using the same one goes back to the builder. */
export const change_animation: Tool<From<'change_animation'>> = {
  summarize: sceneEntrance.summarize,
  apply(plan, c) {
    const next = sceneEntrance.apply(plan, c);
    return next === plan ? plan : { ...next, scenes: releaseEqual(next.scenes, c.scene - 1, 'entrance') };
  },
};

export const change_size = inPhrase<From<'change_size'>>((current, c) => ({ ...current, size: c.size }), (c) => `Text size of scene ${c.scene}: ${c.size}`);

export const highlight_word = inPhrase<From<'highlight_word'>>(
  (current, c) => {
    const { highlight: _, ...rest } = current;
    return c.word ? { ...rest, highlight: c.word } : rest;
  },
  (c) => (c.word ? `Highlight on scene ${c.scene}: ${c.word}` : `Scene ${c.scene} no highlight`),
);

/** Changing the font recalculates scene durations (the text takes a different space). */
export const change_font: Tool<From<'change_font'>> = {
  apply: (plan, c) => ({ ...plan, brand: { ...plan.brand, theme: { ...plan.brand.theme, title: c.font, body: c.font } }, scenes: plan.scenes.map(({ seconds: _, ...x }) => x as Scene) }),
  summarize: (c) => `Video font: ${c.font}`,
};
