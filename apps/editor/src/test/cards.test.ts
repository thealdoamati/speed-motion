import { describe, expect, it } from 'vitest';
import { CARDS, CATALOG, ICONS, cardOf, checkCalls, readCard, type Card } from '@speed-motion/ai';
import { LayerSchema } from '@speed-motion/schema';
import { sampleAgent } from '../ai/sample';
import { apply } from '../ai/apply';
import { cardFields } from '../components/create/labels';
import { checkVideo } from '../video/check';
import { build, type Assets } from '../video/build';
import type { PlanImage } from '../video/image';
import type { Scene, Plan } from '../video/plan';

const r: Assets = { measure: (s, size) => s.length * size * 0.5, ink: (_s, size) => ({ up: -size * 0.4, down: size * 0.4 }) };
const base = async (): Promise<Plan> => {
  const agent = sampleAgent(0);
  const plan = await agent.writeScript(await agent.understand('video', { references: [] }), {});
  return plan;
};
const withIt = (plan: Plan, card: Card): Plan => ({ ...plan, scenes: [{ template: 'phrase', name: 'Teste', background: 'light', text: 'All at a glance.', card } as Scene] });
const example = (type: Card['type']) => ({ type, ...CATALOG[type].example }) as Card;

describe('customer quote', () => {
  const photo = (transparent?: boolean): PlanImage => ({ name: 'face.png', url: 'data:image/png;base64,AAAA', width: 200, height: 200, ...(transparent && { transparent }) });
  const testimonial = (f?: string): Card => ({ type: 'testimonial', phrase: 'I closed the month in one afternoon.', name: 'Ana Souza', jobTitle: 'Bakery owner', ...(f && { photo: f }) });

  it('with a photo the circle takes the image; without one or with an unknown id it takes the initials', async () => {
    const plan = { ...(await base()), images: { i1: photo() } };
    const names = (card: Card) => {
      const m = build(withIt(plan, card), r);
      if (!m.ok) throw new Error(m.errors.join(' | '));
      return m.layers.map((l) => l.name);
    };
    expect(names(testimonial('i1'))).toContain('Testimonial photo');
    expect(names(testimonial())).not.toContain('Testimonial photo');
    expect(names(testimonial('i9'))).not.toContain('Testimonial photo');
    // an address in place of the id never becomes an image
    expect(names(testimonial('http://x.example/a.png'))).not.toContain('Testimonial photo');
  });

  it('a cutout logo fits whole in the circle and an ordinary photo fills it', async () => {
    const svgOf = async (img: PlanImage) => {
      const m = build(withIt({ ...(await base()), images: { i1: img } }, testimonial('i1')), r);
      if (!m.ok) throw new Error(m.errors.join(' | '));
      return m.layers.find((l) => l.name === 'Testimonial photo')!.svgMarkup!;
    };
    const imageWidth = async (img: PlanImage) => Number(/<image[^>]* width="([\d.]+)"/.exec(await svgOf(img))![1]);
    expect(await imageWidth(photo(true))).toBeLessThan(await imageWidth(photo()));
  });

  it('the AI only puts a photo that is a video image', async () => {
    const plan = { ...(await base()), images: { i1: photo() } };
    const ask = (f: string) => apply(plan, { name: 'set_card', scene: 1, type: 'testimonial', content: JSON.stringify({ phrase: 'Great', name: 'Ana', photo: f }) } as never);
    const cardOfOne = (p: ReturnType<typeof ask>) => (p.scenes[0] as { card?: { photo?: string } }).card;
    expect(cardOfOne(ask('i1'))?.photo).toBe('i1');
    expect(cardOfOne(ask('i7'))).not.toHaveProperty('photo');
  });
});

describe('card catalog', () => {
  it.each(CARDS)('%s: the example is valid, builds, stays on screen and can be edited by hand', async (type) => {
    const card = example(type);
    expect(readCard(card).errors).toEqual([]);
    const m = build(withIt(await base(), card), r);
    if (!m.ok) throw new Error(m.errors.join(' | '));
    expect(LayerSchema.array().safeParse(m.layers).success).toBe(true);
    expect(checkVideo(m.layers, m.project, m.project.totalFrames, 3).filter((p) => /borda|apagado|inclinado/.test(p))).toEqual([]);
    const fields = cardFields(card);
    expect(fields.length).toBeGreaterThan(0);
    expect(readCard(fields[0].swap(fields[0].value)).errors).toEqual([]);
  });

  it('the example icons are in the allowed list, and an unknown one does not become loose text', () => {
    const usedList = JSON.stringify(Object.values(CATALOG).map((c) => c.example)).match(/"icon":"[a-z_0-9]+"/g)!;
    for (const u of usedList) expect(ICONS).toContain(u.split('"')[3]);
    expect(cardOf('button', '{"label":"Ir","icon":"nao_existe"}')).toEqual({ type: 'button', label: 'Ir', icon: ICONS[0] });
  });

  it('the AI places a card, and broken content is refused', async () => {
    const plan = await base();
    const ask = (type: string, content: string) => checkCalls([{ name: 'set_card', input: { scene: 1, type, content } }], plan.scenes.length);
    const { calls } = ask('steps', JSON.stringify(CATALOG.steps.example));
    expect((apply(plan, calls[0]).scenes[0] as { card?: Card }).card?.type).toBe('steps');
    expect(ask('steps', 'not json').rejected).toBe(1);
    expect(ask('steps', '{"items":[]}').rejected).toBe(1);
    expect(ask('screen', '{}').rejected).toBe(1);
    // an invisible character written as an escape inside the JSON does not reach the video
    expect(cardOf('testimonial', '{"phrase":"Gre\\u202eat","name":"Ana"}')).toMatchObject({ phrase: 'Great' });
    // an extra field does not go into the video
    expect(cardOf('testimonial', '{"phrase":"Great","name":"Ana","url":"http://x.example/a.png"}')).not.toHaveProperty('url');
  });
});

describe('loose card, without the surface', () => {
  it.each(CARDS.filter((t) => !['button', 'names', 'terminal', 'payment'].includes(t)))('%s: without background draws no white box, on light and dark', async (type) => {
    for (const background of ['light', 'dark'] as const) {
      const plan = withIt(await base(), example(type));
      const scene = { ...plan.scenes[0], background, noBackground: true } as Scene;
      const m = build({ ...plan, scenes: [scene] }, r);
      if (!m.ok) throw new Error(m.errors.join(' | '));
      const boxes = m.layers.filter((l) => l.name === 'Background' && l.parentId);
      expect(boxes.length).toBeGreaterThan(0);
      expect(boxes.every((l) => l.fill === 'transparent' && !(l.effects ?? []).length)).toBe(true);
      expect(checkVideo(m.layers, m.project, m.project.totalFrames, 3).filter((p) => /borda|apagado|inclinado/.test(p))).toEqual([]);
    }
  });

  it('the tool turns it on and off, and it leaves with the card', async () => {
    const plan = withIt(await base(), example('metric'));
    const loose = apply(plan, { name: 'change_card_background', scene: 1, background: 'without' });
    expect(loose.scenes[0]).toMatchObject({ noBackground: true });
    expect(apply(loose, { name: 'change_card_background', scene: 1, background: 'with' }).scenes[0]).not.toHaveProperty('noBackground');
    expect(apply(loose, { name: 'remove_card', scene: 1 }).scenes[0]).not.toHaveProperty('noBackground');
    const { calls } = checkCalls([{ name: 'change_card_background', input: { scene: 1, background: 'without' } }], 1);
    expect(calls).toHaveLength(1);
  });
});
