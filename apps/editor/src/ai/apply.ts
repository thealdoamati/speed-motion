/**
 * Runs the tools on the plan. Each function returns a new plan; the caller builds the video and
 * only accepts it if the builder does. All code, zero cost. What each tool does is in
 * `tools/` (a registry, with `apply` and `summarize` side by side).
 */
import type { ToolCall, Entrance, Transition } from '@speed-motion/ai';
import { MAX_IMAGES } from '../video/image';
import type { PlanPhoto as PlanImage, Plan } from '../video/plan';
import { EDITOR_TOOLS } from './tools';

export { blend as mix, paint } from './tools';

/** What only the screen does (the AI does not see images): keep and remove an image from the plan. */
export type ScreenCall = { name: 'keep_image'; id: string; image: PlanImage } | { name: 'remove_image'; id: string };

/** A call to any tool in the registry: the type joins each one's name and fields. */
const ofIt = <C extends ToolCall>(c: C) => EDITOR_TOOLS[c.name as C['name']] as unknown as { apply(p: Plan, c: C): Plan; summarize(c: C): string };

export function apply(plan: Plan, c: ToolCall | ScreenCall): Plan {
  if (c.name === 'keep_image') {
    const already = plan.images ?? {};
    return !(c.id in already) && Object.keys(already).length >= MAX_IMAGES ? plan : { ...plan, images: { ...already, [c.id]: c.image } };
  }
  if (c.name === 'remove_image') {
    const { [c.id]: _, ...rest } = plan.images ?? {};
    return { ...plan, images: rest };
  }
  return ofIt(c).apply(plan, c);
}

export const applyAll = (plan: Plan, calls: (ToolCall | ScreenCall)[]) => calls.reduce(apply, plan);

/** What was done, in one line, in the screen's words. */
export function describeChange(c: ToolCall | ScreenCall): string {
  if (c.name === 'keep_image') return `Image saved: ${c.image.name}`;
  if (c.name === 'remove_image') return 'Image removed';
  return ofIt(c).summarize(c);
}

/** Writes into the plan what the builder picked, so adjusting one scene does not shuffle the others. */
export function pin(plan: Plan, builtList: { entrance?: Entrance; transition?: Transition }[]): Plan {
  return {
    ...plan,
    scenes: plan.scenes.map((scene, i) => {
      const { entrance, transition } = builtList[i];
      return { ...scene, ...(transition && { transition }), ...(scene.template === 'phrase' && entrance && { entrance }) };
    }),
  };
}
