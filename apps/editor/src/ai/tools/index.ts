/**
 * The registry: each tool in `packages/ai/src/tools.ts` needs an entry here, and
 * TypeScript enforces it. New tool = a definition there + a function in one of these files.
 */
import type { ToolCall } from '@speed-motion/ai';
import * as cards from './cards';
import * as scenes from './scenes';
import * as text from './text';
import * as video from './video';
import type { Tool } from './types';

export type Registry = { [N in ToolCall['name']]: Tool<Extract<ToolCall, { name: N }>> };

export const EDITOR_TOOLS: Registry = { ...text, ...video, ...scenes, ...cards };
export { mix as blend, paint } from './helpers';
