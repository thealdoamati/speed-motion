/**
 * How a tool is defined in the editor: what it does to the plan and how the screen tells what was done,
 * side by side. The schema and value rules live in `packages/ai/src/tools.ts`; the registry
 * (`index.ts`) requires every tool there to have an entry here, and TypeScript enforces it.
 */
import type { Scene, Plan } from '../../video/plan';
import { tidyScene } from './helpers';

export interface Tool<C> {
  apply(plan: Plan, c: C): Plan;
  /** what was done, in one line, in the screen's words */
  summarize(c: C): string;
}

export type Phrase = Extract<Scene, { template: 'phrase' }>;

/** A tool that changes one scene (`c.scene`, from 1); a missing scene changes nothing. */
export function inScene<C extends { scene: number }>(changes: (current: Scene, c: C, plan: Plan) => Scene, describe: (c: C) => string): Tool<C> {
  return {
    summarize: describe,
    apply(plan, c) {
      const current = plan.scenes[c.scene - 1];
      if (!current) return plan;
      const fresh = changes(current, c, plan);
      // nothing changed: the same plan, so whoever compares knows the request did not count
      if (fresh === current) return plan;
      const scenes = [...plan.scenes];
      scenes[c.scene - 1] = tidyScene(current, fresh);
      return { ...plan, scenes };
    },
  };
}

/** Like `naCena`, but only for phrase scenes (others stay as they are). */
export const inPhrase = <C extends { scene: number }>(changes: (current: Phrase, c: C, plan: Plan) => Scene, describe: (c: C) => string) =>
  inScene<C>((current, c, plan) => (current.template === 'phrase' ? changes(current, c, plan) : current), describe);
