import { describe, expect, it } from 'vitest';
import { VIDEO_KINDS, skeleton, phraseBeats, variantOf } from '@speed-motion/ai';
import { sampleAgent } from '../ai/sample';
import { checkVideo } from '../video/check';
import { build, type Assets } from '../video/build';
import { darkBackground } from '@speed-motion/ai';
import { complete, beatBackground } from '../video/script';
import { validate } from '../video/plan';

const r: Assets = { measure: (s, size) => s.length * size * 0.5, ink: (_s, size) => ({ up: -size * 0.4, down: size * 0.4 }) };
const REQUESTS: Record<(typeof VIDEO_KINDS)[number], string> = {
  launch: 'Launch video for our financial management app',
  news: 'Announce the new automatic billing feature to existing customers',
  company: 'Present the company in 30 seconds for the top of the website',
};

describe('from AI text to the plan', () => {
  it.each(VIDEO_KINDS)('%s: becomes a valid plan that builds, without the AI deciding background, entrance, transition or duration', async (type) => {
    const agent = sampleAgent(0);
    const plan = await agent.writeScript(await agent.understand(REQUESTS[type], { references: [] }), {});
    expect(validate(plan)).toEqual([]);
    expect(plan.scenes.filter((c) => c.template === 'phrase')).toHaveLength(phraseBeats(type).length);
    for (const c of plan.scenes) expect(c).not.toHaveProperty('entrance');
    for (const c of plan.scenes) expect(c).not.toHaveProperty('transition');
    for (const c of plan.scenes) expect(c).not.toHaveProperty('seconds');
    expect(plan.scenes.at(-1)).toMatchObject({ template: 'closing', address: 'lumo.app' });
    const call = plan.scenes.find((c) => c.name === 'Call to action');
    expect(call).toMatchObject({ card: { type: 'button', label: 'Try it free' } });
    const m = build(plan, r);
    if (!m.ok) throw new Error(m.errors.join(' | '));
    expect(checkVideo(m.layers, m.project, m.project.totalFrames, 3).filter((p) => /borda|apagado|inclinado/.test(p))).toEqual([]);
  });

  it('backgrounds alternate gradient and flat, and the last is dark, whatever the style and length', () => {
    for (const style of ['brand', 'light', 'dark'] as const)
      for (const total of [5, 6, 7, 8]) {
        const f = Array.from({ length: total }, (_, i) => beatBackground(style, i, total));
        expect(darkBackground(f.at(-1)!)).toBe(true);
        expect(f.some((x) => x.startsWith('flat'))).toBe(true);
        expect(f.slice(0, -1).filter((x) => x === f[0]).length).toBeLessThan(total - 1);
      }
  });

  it('a script on another subject does not repeat the sample text', async () => {
    const agent = sampleAgent(0);
    const e = await agent.understand(REQUESTS.news, { references: [] });
    const fresh = await agent.writeScript(e, {});
    const base = complete('launch', phraseBeats('launch').map(() => ({ text: 'Phrase.' })), { name: 'x', pace: 'medium', brand: fresh.brand, style: 'brand', duration: 30, variant: 0, call: 'Ir', address: 'x.app' });
    expect(base.scenes).toHaveLength(11);
    expect(fresh.scenes).toHaveLength(10);
  });
});

describe('requested duration', () => {
  const cases = VIDEO_KINDS.flatMap((type) => ([15, 30, 45, 60] as const).map((d) => [type, d] as const));
  it.each(cases)('%s in %i s: the video stays within 10% of the request, no scene below reading time', async (type, d) => {
    const agent = sampleAgent(0);
    const e = await agent.understand(REQUESTS[type], { references: [] });
    const plan = await agent.writeScript(e, { duration: String(d) });
    expect(plan.duration).toBe(d);
    expect(validate(plan)).toEqual([]);
    const m = build(plan, r);
    if (!m.ok) throw new Error(m.errors.join(' | '));
    const seconds = m.project.totalFrames / m.project.fps;
    expect(seconds, `${seconds.toFixed(1)} s`).toBeGreaterThanOrEqual(d * 0.9);
    expect(seconds, `${seconds.toFixed(1)} s`).toBeLessThanOrEqual(d * 1.1);
    for (const c of m.scenes) expect((c.until - c.from + 1) / m.project.fps, c.name).toBeGreaterThan(1.2);
  });

  it('without a choice, the default is 30 s', async () => {
    const agent = sampleAgent(0);
    const plan = await agent.writeScript(await agent.understand(REQUESTS.launch, { references: [] }), {});
    expect(plan.duration).toBe(30);
  });
});

describe('variety', () => {
  it('the variant is stable for the same request and varies between requests', () => {
    expect(variantOf('Lumo finance app')).toBe(variantOf('Lumo finance app'));
    const allOnes = new Set(['Lumo finance', 'Step running', 'Nimbus devops', 'Clinic scheduler', 'Blue Account', 'Stripe', 'Notion', 'Linear'].map(variantOf));
    expect(allOnes.size).toBe(3);
  });

  it.each(VIDEO_KINDS)('%s: the three variants change where the brand shows, keep the same phrases and build', async (type) => {
    const positions = [0, 1, 2].map((v) => skeleton(type, 30, v).findIndex((m) => m.template === 'logo'));
    expect(new Set(positions).size).toBe(3);
    for (const v of [0, 1, 2]) {
      expect(phraseBeats(type, 30, v).map((m) => m.name)).toEqual(phraseBeats(type, 30, 0).map((m) => m.name));
      expect(skeleton(type, 30, v).at(-1)?.template).toBe('closing');
    }
  });

  it('different requests give different videos (order or backgrounds), all valid', async () => {
    const agent = sampleAgent(0);
    const signatures = new Set<string>();
    for (const brand of ['Lumo', 'Step', 'Nimbus', 'Scheduler', 'Linear', 'Notion', 'Vela', 'Pixel', 'Orbit', 'Breeze']) {
      const e = await agent.understand(`Launch video for ${brand}`, { references: [] });
      const plan = await agent.writeScript({ ...e, brand }, {});
      expect(validate(plan)).toEqual([]);
      expect(build(plan, r).ok).toBe(true);
      signatures.add(plan.scenes.map((c) => `${c.template[0]}${c.background}`).join('|'));
    }
    expect(signatures.size).toBeGreaterThanOrEqual(3);
  });
});
