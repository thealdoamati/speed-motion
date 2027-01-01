/** Whole video tools: pace, motion, motion blur and colors. */
import type { ToolCall } from '@speed-motion/ai';
import { TARGET_NAMES } from '@speed-motion/ai';
import type { Scene } from '../../video/plan';
import { paint } from './helpers';
import type { Tool } from './types';

type From<N extends ToolCall['name']> = Extract<ToolCall, { name: N }>;

export const change_motion_blur: Tool<From<'change_motion_blur'>> = { apply: (plan, c) => ({ ...plan, blur: c.level }), summarize: (c) => `Motion blur: ${c.level}` };

/** Another pace, another duration: scenes are measured again by reading time. */
export const change_pace: Tool<From<'change_pace'>> = {
  apply: (plan, c) => ({ ...plan, pace: c.pace, scenes: plan.scenes.map(({ seconds: _, ...x }) => x as Scene) }),
  summarize: (c) => `Video pace: ${c.pace === 'medium' ? 'medium' : c.pace === 'fast' ? 'fast' : 'calm'}`,
};

export const change_tone: Tool<From<'change_tone'>> = {
  apply: (plan, c) => {
    const { tone: _, ...rest } = plan;
    return c.tone === 'serious' ? { ...rest, tone: 'serious' } : rest;
  },
  summarize: (c) => (c.tone === 'serious' ? 'Video tone: serious, discreet motion' : 'Video tone: balanced'),
};

export const change_color: Tool<From<'change_color'>> = { apply: (plan, c) => ({ ...plan, brand: paint(plan.brand, c.target, c.color) }), summarize: (c) => `Color ${TARGET_NAMES[c.target]}: ${c.color}` };
