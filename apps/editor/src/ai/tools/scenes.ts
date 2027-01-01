/** Structure tools: background, transition and duration of a scene; create, remove and move scenes. */
import type { ToolCall } from '@speed-motion/ai';
import { BACKGROUND_NAMES, TRANSITION_NAMES } from '@speed-motion/ai';
import { tiny, unique, releaseEqual } from './helpers';
import { inScene, type Tool } from './types';

type From<N extends ToolCall['name']> = Extract<ToolCall, { name: N }>;

export const change_background = inScene<From<'change_background'>>((current, c) => ({ ...current, background: c.background }), (c) => `Background of scene ${c.scene}: ${tiny(BACKGROUND_NAMES[c.background])}`);

const sceneSwap = inScene<From<'change_transition'>>((current, c) => ({ ...current, transition: c.transition }), (c) => `Transition after scene ${c.scene}: ${tiny(TRANSITION_NAMES[c.transition])}`);

/** The chosen transition wins; a neighbor using the same one goes back to the builder. */
export const change_transition: Tool<From<'change_transition'>> = {
  summarize: sceneSwap.summarize,
  apply(plan, c) {
    const next = sceneSwap.apply(plan, c);
    return next === plan ? plan : { ...next, scenes: releaseEqual(next.scenes, c.scene - 1, 'transition') };
  },
};

export const change_duration = inScene<From<'change_duration'>>((current, c) => ({ ...current, seconds: c.seconds }), (c) => `Scene ${c.scene} with ${c.seconds} s`);

export const add_scene: Tool<From<'add_scene'>> = {
  apply(plan, c) {
    const scenes = [...plan.scenes];
    const neighbor = scenes[Math.max(0, c.after - 1)];
    scenes.splice(c.after, 0, { template: 'phrase', name: 'New scene', background: neighbor.background === 'light' ? 'halo' : 'light', text: c.text });
    return { ...plan, scenes: unique(scenes) };
  },
  summarize: (c) => `New scene after ${c.after}`,
};

/** The video is never left without scenes: the last one stays. */
export const remove_scene: Tool<From<'remove_scene'>> = {
  apply(plan, c) {
    if (!plan.scenes[c.scene - 1]) return plan;
    const scenes = [...plan.scenes];
    if (scenes.length > 1) scenes.splice(c.scene - 1, 1);
    return { ...plan, scenes: unique(scenes) };
  },
  summarize: (c) => `Scene ${c.scene} removida`,
};

export const move_scene: Tool<From<'move_scene'>> = {
  apply(plan, c) {
    if (!plan.scenes[c.scene - 1]) return plan;
    const scenes = [...plan.scenes];
    scenes.splice(Math.max(0, c.to - 1), 0, ...scenes.splice(c.scene - 1, 1));
    return { ...plan, scenes: unique(scenes) };
  },
  summarize: (c) => `Scene ${c.scene} is now ${c.to}`,
};
