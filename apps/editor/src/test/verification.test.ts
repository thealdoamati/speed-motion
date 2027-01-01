import { checkCalls } from '@speed-motion/ai';
import { describe, expect, it } from 'vitest';
import { sampleAgent } from '../ai/sample';

describe('checking the answers on the Create screen', () => {
  it('blocks nothing the sample AI answers', async () => {
    const agent = sampleAgent(0);
    const understanding = await agent.understand('app for clinics', { references: [] });
    const plan = await agent.writeScript(understanding, {});
    let checkedList = 0;
    for (const request of ['shorter phrases', 'more impact', 'it is weak', 'more direct']) {
      const { calls } = await agent.adjust(plan, undefined, request, []);
      const r = checkCalls(calls.map(({ name, ...input }) => ({ name, input })), plan.scenes.length);
      expect(r.rejected, request).toBe(0);
      checkedList += r.calls.length;
    }
    expect(checkedList).toBeGreaterThan(0);
  });
});
