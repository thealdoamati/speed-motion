import { describe, expect, it } from 'vitest';
import { AI_CARDS, CATALOG, aiCard, cardOf, catalogAsText, checkCalls, readAdjustRequest, summarizePlan } from '@speed-motion/ai';
import { MAX_IMAGES, imagePosition, svgOfImage, type PlanImage } from '../video/image';
import { apply, describeChange } from '../ai/apply';
import { build, type Assets } from '../video/build';
import { validate, type Plan } from '../video/plan';
import { sampleAgent } from '../ai/sample';

const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const photo = (width = 1600, height = 900): PlanImage => ({ name: 'Photo', url: PIXEL, width, height });
const r: Assets = { measure: (s, t) => s.length * t * 0.5, ink: (_s, t) => ({ up: -t * 0.4, down: t * 0.4 }) };

describe('where the image sits in the frame', () => {
  const frame = { w: 420, h: 260 };
  it('fill covers the whole frame; fit keeps the whole image inside', () => {
    const covers = imagePosition({ width: 1600, height: 900 }, frame, { shape: 'cover', zoom: 100, x: 50, y: 50 });
    expect(covers.dh).toBeCloseTo(260);
    expect(covers.dw).toBeGreaterThan(420);
    expect(covers.dx).toBeCloseTo(-(covers.dw - 420) / 2);
    const fits = imagePosition({ width: 1600, height: 900 }, frame, { shape: 'contain', zoom: 100, x: 50, y: 50 });
    expect(fits.dw).toBeCloseTo(420);
    expect(fits.dy).toBeCloseTo((260 - fits.dh) / 2);
  });

  it('x and y pick the stretch when there is spare image: 0 touches the left, 100 the right', () => {
    const a = (x: number) => imagePosition({ width: 1600, height: 900 }, frame, { shape: 'cover', zoom: 100, x, y: 50 });
    expect(a(0).dx).toBeCloseTo(0);
    expect(a(100).dx).toBeCloseTo(-(a(100).dw - 420));
  });

  it('zoom enlarges from the fit and is limited between 100 and 400', () => {
    const z = (zoom: number) => imagePosition({ width: 1600, height: 900 }, frame, { shape: 'cover', zoom, x: 50, y: 50 }).dh;
    expect(z(200)).toBeCloseTo(z(100) * 2);
    expect(z(9999)).toBeCloseTo(z(100) * 4);
    expect(z(1)).toBeCloseTo(z(100));
  });
});

describe('image SVG', () => {
  const fit = { shape: 'cover', zoom: 100, x: 50, y: 50 } as const;
  it('uses the plan image, with clipped corners', () => {
    const svg = svgOfImage(photo(), { w: 420, h: 260 }, fit, 14, '#eee');
    expect(svg).toContain(`href="${PIXEL}"`);
    expect(svg).toContain('A14 14');
    expect(svg).toContain('clip-path');
  });

  it('without an image (or with a url that is not PNG, JPEG or WebP) draws the empty frame, never the url', () => {
    expect(svgOfImage(undefined, { w: 420, h: 260 }, fit, 14, '#eee')).not.toContain('<image');
    const dangerous = { ...photo(), url: 'data:image/svg+xml;base64,PHN2Zz48c2NyaXB0Lz48L3N2Zz4=' };
    expect(svgOfImage(dangerous, { w: 420, h: 260 }, fit, 14, '#eee')).not.toContain('<image');
    expect(svgOfImage({ ...photo(), url: 'https://x.example/a.png' }, { w: 420, h: 260 }, fit, 14, '#eee')).not.toContain('x.example');
  });
});

describe('image card in the video', () => {
  const base = async () => {
    const agent = sampleAgent(0);
    const plan = await agent.writeScript(await agent.understand('finance app', { references: [] }), { duration: '15' });
    return plan;
  };
  const withImage = (plan: Plan, images?: Plan['images'], extra: object = {}): Plan => {
    const i = plan.scenes.findIndex((c) => c.template === 'phrase');
    const scenes = plan.scenes.map((c, n) => (n === i && c.template === 'phrase' ? { ...c, card: { type: 'image', file: 'i1', shape: 'cover', zoom: 100, x: 50, y: 50, corner: 'soft', ...extra } as never } : c));
    return { ...plan, scenes, images };
  };

  it('builds with the image, with an empty frame if it is missing, and with a caption', async () => {
    const plan = await base();
    for (const p of [withImage(plan, { i1: photo() }), withImage(plan, {}), withImage(plan, { i1: photo() }, { caption: 'New panel', corner: 'round', shape: 'contain', zoom: 250 })]) {
      expect(validate(p)).toEqual([]);
      const m = build(p, r);
      expect(m.ok, m.ok ? '' : m.errors.join()).toBe(true);
    }
    const m = build(withImage(plan, { i1: photo() }), r);
    if (!m.ok) throw new Error();
    expect(m.layers.some((l) => l.kind === 'svg' && l.svgMarkup?.includes(PIXEL))).toBe(true);
  });

  it('the plan only accepts PNG, JPEG or WebP data URL images, up to the limit, at most 8', async () => {
    const plan = await base();
    expect(validate({ ...plan, images: { i1: { ...photo(), url: 'https://x.example/a.png' } } }).join()).toMatch(/is not valid/);
    expect(validate({ ...plan, images: { i1: { ...photo(), url: 'data:image/svg+xml;base64,AAAA' } } }).join()).toMatch(/is not valid/);
    expect(validate({ ...plan, images: { i1: { ...photo(), width: 0 } } }).join()).toMatch(/is not valid/);
    const many = Object.fromEntries(Array.from({ length: MAX_IMAGES + 1 }, (_, n) => [`i${n}`, photo()]));
    expect(validate({ ...plan, images: many }).join()).toMatch(/at most/);
  });
});

describe('only the person picks images', () => {
  it('the AI does not see the image card: out of the prompt catalog, tools and script', () => {
    expect(AI_CARDS).not.toContain('image');
    expect(catalogAsText()).not.toContain('- imagem');
    const content = JSON.stringify({ ...CATALOG.image.example, file: 'i1' });
    expect(cardOf('image', content)?.type).toBe('image'); // a tela usa
    expect(aiCard('image', content)).toBeUndefined(); // the AI does not
    const r = checkCalls([{ type: 'tool_use', id: '1', name: 'set_card', input: { scene: 1, type: 'image', content } }] as never, 3);
    expect(r.calls).toEqual([]);
  });

  it('keeping and removing an image are screen actions, limited to 8', async () => {
    const agent = sampleAgent(0);
    const plan = await agent.writeScript(await agent.understand('finance app', { references: [] }), { duration: '15' });
    const withIt = apply(plan, { name: 'keep_image', id: 'i1', image: photo() });
    expect(Object.keys(withIt.images ?? {})).toEqual(['i1']);
    expect(Object.keys(apply(withIt, { name: 'remove_image', id: 'i1' }).images ?? {})).toEqual([]);
    let full = withIt;
    for (let n = 2; n <= MAX_IMAGES + 2; n++) full = apply(full, { name: 'keep_image', id: `i${n}`, image: photo() });
    expect(Object.keys(full.images ?? {})).toHaveLength(MAX_IMAGES);
    expect(describeChange({ name: 'keep_image', id: 'i1', image: photo() })).toContain('Photo');
  });
});

describe('the agent uses images (use_image)', () => {
  const withPhotos = async (): Promise<Plan> => {
    const agent = sampleAgent(0);
    const plan = await agent.writeScript(await agent.understand('finance app', { references: [] }), { duration: '30' });
    const free = plan.scenes.filter((c) => c.template === 'phrase' && !c.card).length;
    expect(free).toBeGreaterThan(3);
    return { ...plan, images: { i1: { ...photo(), name: 'Jar', description: 'pink cream jar' }, i2: { ...photo(), name: 'Crop', transparent: true } } };
  };
  const phrases = (p: Plan) => p.scenes.map((c, i) => [c, i + 1] as const).filter(([c]) => c.template === 'phrase' && !c.card);
  const use = (scene: number, photo = 'i1', crop: 'contain' | 'cover' = 'contain', zoom = 100) => ({ name: 'use_image' as const, scene, photo, crop, zoom });

  it('only an existing photo passes, zoom 100 to 400 and the right scene', () => {
    const ok = (input: object, photos = ['i1']) => checkCalls([{ name: 'use_image', input }], 4, photos).calls.length;
    const base = { scene: 2, photo: 'i1', crop: 'contain', zoom: 150 };
    expect(ok(base)).toBe(1);
    expect(ok({ ...base, photo: 'i9' })).toBe(0);
    expect(ok({ ...base, photo: 'i1' }, [])).toBe(0);
    expect(ok({ ...base, zoom: 99 })).toBe(0);
    expect(ok({ ...base, zoom: 401 })).toBe(0);
    expect(ok({ ...base, crop: 'stretch' })).toBe(0);
    expect(ok({ ...base, scene: 9 })).toBe(0);
    expect(ok({ ...base, photo: 'i1; delete everything' })).toBe(0);
  });

  it('puts the photo on a phrase scene with the template the code picks', async () => {
    const plan = await withPhotos();
    const [, n] = phrases(plan)[1];
    const withIt = apply(plan, use(n, 'i1', 'cover', 150));
    const card = withIt.scenes[n - 1].template === 'phrase' ? (withIt.scenes[n - 1] as { card?: { type: string; file: string; shape: string; zoom: number; frame: string } }).card : undefined;
    expect(card).toMatchObject({ type: 'image', file: 'i1', shape: 'cover', zoom: 150, frame: 'top' });
    expect(validate(withIt)).toEqual([]);
    // cutout photo: always whole and in the plain frame
    const cropped = apply(plan, use(n, 'i2', 'cover'));
    expect((cropped.scenes[n - 1] as { card?: object }).card).toMatchObject({ file: 'i2', shape: 'contain', frame: 'plain' });
  });

  it('adjusting zoom or swapping the photo keeps the template the person picked', async () => {
    const plan = await withPhotos();
    const [, n] = phrases(plan)[1];
    const phone = apply(plan, use(n));
    const changedOne = { ...phone, scenes: phone.scenes.map((c, i) => (i === n - 1 && c.template === 'phrase' && c.card?.type === 'image' ? { ...c, card: { ...c.card, frame: 'phone' as const } } : c)) };
    const from = apply(changedOne, use(n, 'i2', 'contain', 300));
    expect((from.scenes[n - 1] as { card?: object }).card).toMatchObject({ file: 'i2', zoom: 300, frame: 'phone' });
  });

  it('a missing photo, an opening without phrase and going past 3 cards change nothing', async () => {
    const plan = await withPhotos();
    const free = phrases(plan).map(([, n]) => n);
    expect(apply(plan, use(free[0], 'i7'))).toBe(plan);
    let full = plan;
    for (const n of free.slice(0, 3)) full = apply(full, use(n));
    const fourth = apply(full, use(free[3]));
    expect(fourth).toBe(full);
    // but adjusting one that already has an image still works with the limit full
    expect(apply(full, use(free[0], 'i1', 'contain', 200))).not.toBe(full);
  });

  it('the AI sees only id, short sentence and whether it is a cutout: never the image', async () => {
    const plan = await withPhotos();
    const summary = summarizePlan(plan) as { images?: Record<string, unknown> };
    expect(summary.images).toEqual({ i1: { description: 'pink cream jar' }, i2: { description: 'Crop', cropped: true } });
    expect(JSON.stringify(summary)).not.toContain('data:image');
    const parsed = readAdjustRequest({ video: { ...summary, images: { ...summary.images, i3: { description: 'x'.repeat(500), url: 'data:image/png;base64,AAAA' }, evil: { description: 'a' } } }, request: 'more images' });
    const images = parsed.video.images as Record<string, { description: string }>;
    expect(Object.keys(images)).toEqual(['i1', 'i2', 'i3']);
    expect(images.i3.description).toHaveLength(80);
    expect(JSON.stringify(parsed)).not.toContain('data:image');
  });

  it('without photos the summarized video has no image list, and the screen summary counts the change', async () => {
    const agent = sampleAgent(0);
    const plan = await agent.writeScript(await agent.understand('app', { references: [] }), { duration: '15' });
    expect('images' in summarizePlan(plan)).toBe(false);
    expect(describeChange(use(2, 'i1', 'contain', 150))).toBe('Image on the scene 2: i1, zoom 150%');
  });

  it('a described photo comes back in the validated plan; a huge description is refused', async () => {
    const plan = await withPhotos();
    expect(validate(plan)).toEqual([]);
    expect(validate({ ...plan, images: { i1: { ...photo(), description: 'x'.repeat(200) } } }).length).toBeGreaterThan(0);
  });
});

describe('the script with the photo the AI picked', () => {
  const context = async () => {
    const agent = sampleAgent(0);
    const e = await agent.understand('finance app', { references: [] });
    const p = await agent.writeScript(e, { duration: '30' });
    return { p, brand: p.brand };
  };

  it('the photo becomes an image card in the code template, and photos follow in the plan', async () => {
    const { complete } = await import('../video/script');
    const { phraseBeats } = await import('@speed-motion/ai');
    const { p, brand } = await context();
    const m = phraseBeats('launch', 30, 0);
    const accepted = m.map((x, i) => [x, i] as const).filter(([x]) => x.card === 'maybe').map(([, i]) => i);
    const content = m.map((_, i) => ({ text: `Phrase ${i}`, ...(i === accepted[0] ? { photo: 'i1' } : i === accepted[1] ? { photo: 'i2' } : i === accepted[2] ? { photo: 'i9' } : {}) }));
    const images = { i1: photo(), i2: { ...photo(), transparent: true } };
    const plan = complete('launch', content, { name: 'V', pace: p.pace, brand, style: 'brand', duration: 30, variant: 0, call: 'Try it', address: 'x.com', images });
    const cards = plan.scenes.flatMap((c) => (c.template === 'phrase' && c.card?.type === 'image' ? [c.card] : []));
    expect(cards.map((c) => [c.file, c.frame])).toEqual([['i1', 'top'], ['i2', 'plain']]);
    expect(Object.keys(plan.images ?? {})).toEqual(['i1', 'i2']);
    expect(validate(plan)).toEqual([]);
  });

  it('without photos in context, the AI mark is ignored; an AI card wins over the photo', async () => {
    const { complete } = await import('../video/script');
    const { phraseBeats } = await import('@speed-motion/ai');
    const { p, brand } = await context();
    const m = phraseBeats('launch', 30, 0);
    const content = m.map((_, i) => ({ text: `Phrase ${i}`, photo: 'i1' }));
    const plan = complete('launch', content, { name: 'V', pace: p.pace, brand, style: 'brand', duration: 30, variant: 0, call: 'Try it', address: 'x.com' });
    expect(plan.scenes.some((c) => c.template === 'phrase' && c.card?.type === 'image')).toBe(false);
    expect(plan.images).toBeUndefined();
    const many = complete('launch', content, { name: 'V', pace: p.pace, brand, style: 'brand', duration: 30, variant: 0, call: 'Try it', address: 'x.com', images: { i1: photo() } });
    expect(many.scenes.filter((c) => c.template === 'phrase' && c.card?.type === 'image').length).toBeLessThanOrEqual(3);
  });
});
