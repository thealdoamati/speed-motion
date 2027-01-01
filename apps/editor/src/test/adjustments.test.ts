import { beforeAll, describe, expect, it } from 'vitest';
import { sampleAgent } from '../ai/sample';
import { paint, apply, describeChange, pin } from '../ai/apply';
import { begin, undo, change, redo } from '../components/create/history';
import { interpret } from '../ai/interpret';
import { CATALOG, WARNING, QUESTION, TARGETS, TOOLS, variantOf } from '@speed-motion/ai';
import { floatsIfCutout, placeImages } from '../video/photos';
import { WORD_MORPH_CARDS, buttonColors, validate, type Scene, type Plan } from '../video/plan';
import { build, type Assets } from '../video/build';
import { excerpt } from '../components/create/Studio';
import { readResponse } from '../components/create/Questions';

const assets: Assets = {
  measure: (s, size, _p, tracking) => [...s].length * size * (0.55 + tracking * 0.01),
  ink: (_s, size) => ({ up: -size * 0.4, down: size * 0.3 }),
};

const agent = sampleAgent(0);
/** A request that falls on variant 0 (the scene order these tests know): the variant comes from the request text. */
const requestInVariant0 = (() => {
  let p = 'finance app';
  while (variantOf(`Lumo ${p}`) !== 0) p += '.';
  return p;
})();
const planOf = async (answers: Record<string, string> = { duration: '15' }) => agent.writeScript(await agent.understand(requestInVariant0, { references: [] }), answers);

function assembled(plan: Plan) {
  const m = build(plan, assets);
  if (!m.ok) throw new Error(m.errors.join(' | '));
  return m;
}
const withoutIds = (m: ReturnType<typeof assembled>, i: number) => {
  const { from, until } = m.scenes[i];
  return m.layers.filter((l) => l.kind === 'text' && l.startFrame >= from && l.startFrame <= until).map((l) => [l.text!.content, l.startFrame - from]);
};

describe('sample AI', () => {
  it('the chosen colors go into the video, including the logo', async () => {
    const e = await agent.understand('x', { references: [] });
    const plan = await agent.writeScript({ ...e, colors: { ...e.colors, highlight: '#2563EB', primary: '#0F5132' } }, {});
    expect(plan.brand.theme.accent).toBe('#2563EB');
    expect(plan.brand.theme.primary).toBe('#0F5132');
    expect(plan.brand.logo.light).toContain('#2563EB');
    expect(plan.brand.logo.light).not.toContain('#D9531E');
  });

  it('each logo version goes to its place', async () => {
    const e = await agent.understand('x', { references: [] });
    const logos = (['light', 'dark', 'symbol'] as const).map((usage) => ({ name: usage, svg: `<svg id="${usage}"/>`, usage }));
    const plan = await agent.writeScript({ ...e, attachments: { references: [], logos } }, {});
    expect(plan.brand.logo).toEqual({ light: '<svg id="light"/>', dark: '<svg id="dark"/>', symbol: '<svg id="symbol"/>' });
  });

  it('answering by speech or typing marks the options and the color', async () => {
    const e = await agent.understand('x', { references: [] });
    const r = readResponse('I want night, fast pace, for an accountant, in blue color', e, {});
    expect(r.answers).toMatchObject({ style: 'dark', pace: 'fast', audience: 'Accountant' });
    expect(r.e.colors.highlight).toBe('#2563EB');
  });

  it('the code only solves simple requests; what has nuance goes to the AI', async () => {
    const plan = await planOf();
    expect(interpret('make scene 2 more serious and the green darker', plan)).toBeNull();
    expect(interpret('make the blue darker', plan)).toBeNull();
    expect(interpret('this opening is weak', plan, { scene: 1 })).toBeNull();
    expect(interpret('dark background', plan, { scene: 1 })).toEqual([{ name: 'change_background', scene: 1, background: 'dark' }]);
    expect(interpret('change the text of scene 1 to Sun and rain, all good', plan)).toEqual([{ name: 'change_text', scene: 1, text: 'Sun and rain, all good' }]);
  });

  it('creative requests become tools', async () => {
    const plan = await planOf();
    const r = await agent.adjust(plan, undefined, 'shorter phrases', []);
    expect(r.calls.length).toBeGreaterThan(2);
    for (const c of r.calls) expect(TOOLS.map((f) => f.name)).toContain(c.name);
    expect(build(r.calls.reduce(apply, plan), assets).ok).toBe(true);
  });

  it('at most 6 questions, all clickable and with the suggestion among the options', async () => {
    const e = await agent.understand('x', { references: [] });
    expect(e.questions.length).toBeLessThanOrEqual(6);
    for (const p of e.questions) expect(p.options.map((o) => o.id)).toContain(p.suggested);
  });

  it('every combination of answers gives a video the builder accepts', async () => {
    for (const style of ['brand', 'light', 'dark'])
      for (const audience of ['owner', 'gestor', 'contador']) {
        const plan = await planOf({ style, audience, pace: 'fast' });
        expect(validate(plan)).toEqual([]);
        expect(build(plan, assets).ok).toBe(true);
      }
  });
});

describe('adjustments by code', () => {
  it('after pinning, changing one scene does not shuffle the others', async () => {
    const plain = await planOf();
    const before = assembled(plain);
    const plan = pin(plain, before.scenes);
    const after = assembled(apply(plan, { name: 'change_text', scene: 4, text: 'All in one place.' }));
    after.scenes.forEach((c, i) => {
      expect([c.entrance, c.transition]).toEqual([before.scenes[i].entrance, before.scenes[i].transition]);
      if (i !== 3) expect(withoutIds(after, i)).toEqual(withoutIds(before, i));
    });
  });

  it('removing and reordering does not leave two neighbors with the same animation', async () => {
    const plain = await planOf();
    let plan = pin(plain, assembled(plain).scenes);
    plan = apply(plan, { name: 'remove_scene', scene: 3 });
    plan = apply(plan, { name: 'move_scene', scene: 1, to: 4 });
    expect(validate(plan)).toEqual([]);
  });

  it('text that does not fit is refused with the reason', async () => {
    const plan = await planOf();
    const long = apply(plan, { name: 'change_text', scene: 1, text: 'a phrase far too long to fit in the video all at once right here' });
    const m = build(long, assets);
    expect(m.ok).toBe(false);
    if (!m.ok) expect(m.errors[0]).toContain('text too long');
  });

  it('understands common requests without AI and leaves the rest to it', async () => {
    const plan = await planOf();
    const durations = plan.scenes.map(() => 3);
    const ask = (t: string, scene: number | undefined = 2) => interpret(t, plan, { scene, durations });
    expect(ask('Light background')).toEqual([{ name: 'change_background', scene: 2, background: 'light' }]);
    expect(ask('faster')).toEqual([{ name: 'change_duration', scene: 2, seconds: 2.6 }]);
    expect(ask('slower video')).toEqual([{ name: 'change_pace', pace: 'calm' }]);
    expect(ask('text: No more spreadsheets.')).toEqual([{ name: 'change_text', scene: 2, text: 'No more spreadsheets.' }]);
    expect(ask('change the text of scene 4 to All in one spot', undefined)).toEqual([{ name: 'change_text', scene: 4, text: 'All in one spot' }]);
    expect(ask('remove this scene')).toEqual([{ name: 'remove_scene', scene: 2 }]);
    expect(ask('Remove scene 3', undefined)).toEqual([{ name: 'remove_scene', scene: 3 }]);
    expect(ask('move scene 5 to 2', undefined)).toEqual([{ name: 'move_scene', scene: 5, to: 2 }]);
    expect(ask('add a scene: No fine print', undefined)).toMatchObject([{ name: 'add_scene', text: 'No fine print' }]);
    expect(ask('Blue color')).toEqual([{ name: 'change_color', target: 'highlight', color: '#2563EB' }]);
    expect(ask('make the main color green')).toEqual([{ name: 'change_color', target: 'primary', color: '#15803D' }]);
    expect(ask('Remove the card')).toEqual([{ name: 'remove_card', scene: 2 }]);
    expect(interpret('dark background', plan)).toContain('Which scene');
    expect(ask('make it more exciting')).toBeNull();
  });

  it('the scene named in the request wins over the selected one', async () => {
    const plan = await planOf();
    expect(interpret('remove the card from slide 2', plan, { scene: 7 })).toEqual([{ name: 'remove_card', scene: 2 }]);
    expect(interpret('remove the card of the result', plan, { scene: 1 })).toEqual([{ name: 'remove_card', scene: 5 }]);
    expect(interpret('dark background on all', plan, { scene: 7 })).toBeNull();
  });

  it('every tool works and has a description for the AI', async () => {
    const plain = await planOf();
    const photo = { name: 'Photo', url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', width: 1600, height: 900 };
    const fixed = { ...pin(plain, assembled(plain).scenes), images: { i1: photo } };
    // scene 6 must let the word become the card (light background, highlight, button) so this tool has something to change
    const plan = {
      ...fixed,
      scenes: fixed.scenes.map((c, i) => (i === 5 ? { template: 'phrase' as const, name: 'Button', background: 'light' as const, text: 'See now.', highlight: 'now.', card: { type: 'button' as const, label: 'Start' } } : c)),
    };
    const calls = [
      { name: 'change_text', scene: 1, text: 'Where is the profit?' },
      { name: 'change_background', scene: 4, background: 'diagonal' },
      { name: 'change_animation', scene: 1, entrance: (plan.scenes[0] as { entrance?: string }).entrance === 'settle' ? 'typing' : 'settle' },
      { name: 'change_transition', scene: 1, transition: plan.scenes[0].transition === 'color' ? 'dive' : 'color' },
      { name: 'change_duration', scene: 1, seconds: 3 },
      { name: 'change_pace', pace: 'fast' },
      { name: 'change_color', target: 'background', color: '#EEF2F7' },
      { name: 'change_motion_blur', level: 'high' },
      { name: 'change_tone', tone: 'serious' },
      { name: 'set_card', scene: 5, type: 'lines', content: JSON.stringify(CATALOG.lines.example) },
      { name: 'use_image', scene: 5, photo: 'i1', crop: 'contain', zoom: 150 },
      { name: 'remove_card', scene: 2 },
      { name: 'change_card_background', scene: 5, background: 'without' },
      { name: 'change_card_arrival', scene: 6, arrival: 'word' },
      { name: 'highlight_word', scene: 4, word: 'out' },
      { name: 'change_size', scene: 1, size: 'larger' },
      { name: 'change_font', font: 'Inter' },
      { name: 'add_scene', after: 4, text: 'No fine print.' },
      { name: 'remove_scene', scene: 3 },
      { name: 'move_scene', scene: 4, to: 2 },
    ] as const;
    // the warning does not change the video, so it does not go through apply
    expect(calls.map((c) => c.name).sort()).toEqual(TOOLS.map((f) => f.name).filter((n) => n !== WARNING && n !== QUESTION).sort());
    for (const c of calls) {
      const next = apply(plan, c);
      expect(next, c.name).not.toEqual(plan);
      expect(build(next, assets).ok, c.name).toBe(true);
      expect(describeChange(c)).toBeTruthy();
    }
  });

  it('each adjusted color shows up in the video', async () => {
    const plan = await planOf();
    for (const target of TARGETS) {
      // text over a background must be readable (the builder fixes what is not), so it takes a readable shade
      const color = target === 'text' || target === 'dark_background' ? '#0B3D1E' : target === 'text_on_dark' ? '#C8F5D4' : '#12AB34';
      const next = apply(plan, { name: 'change_color', target, color });
      // the highlight on dark paints the highlight word of a dark scene: make sure the plan has one
      const withDark = target === 'highlight_on_dark' ? { ...next, scenes: [...next.scenes, { template: 'phrase', name: 'Dark', background: 'dark', text: 'All now.', highlight: 'now.' } as Scene] } : next;
      expect(JSON.stringify(assembled(withDark).layers).toUpperCase(), target).toContain(color.toUpperCase());
    }
  });

  it('a dark button turns light on a dark background', async () => {
    const plan = await planOf();
    expect(buttonColors(plan.brand, false).primary).toBe(plan.brand.theme.primary);
    expect(buttonColors(plan.brand, true).primary).toBe(plan.brand.lightOnDark);
    expect(buttonColors(paint(plan.brand, 'primary', '#7CE0A3'), true).primary).toBe('#7CE0A3');
  });

  it('after a change, shows the stretch where it is', async () => {
    const plan = await planOf();
    const video = { ...assembled(plan), plan, images: new Map() };
    const second = video.scenes[1];
    expect(excerpt({ name: 'change_transition', scene: 2, transition: 'color' }, video, 0).until).toBeGreaterThan(second.until);
    expect(excerpt({ name: 'change_animation', scene: 2, entrance: 'typing' }, video, 0).from).toBe(second.from);
    const still = excerpt({ name: 'change_color', target: 'text', color: '#000000' }, video, 1);
    expect(still.from).toBe(still.until);
  });

  it('no scene is left without a transition, whatever the video name', async () => {
    const base = await planOf();
    for (const name of ['Lumo - launch', 'a', 'Nimbus', 'Breeze', 'zzzzzzzz', 'My video 2'])
      expect(assembled({ ...base, name }).scenes.slice(0, -1).filter((c) => !c.transition), name).toEqual([]);
  });

  it('undo and redo', () => {
    let h = change(begin('a'), 'b');
    h = undo(h);
    expect(h.now).toBe('a');
    expect(redo(h).now).toBe('b');
    expect(undo(undo(h)).now).toBe('a');
  });
});

describe('picking the same animation or transition as a neighbor', () => {
  it('the person\'s choice wins: the equal neighbor is picked again and the plan stays valid', async () => {
    const plain = await planOf();
    const plan = pin(plain, assembled(plain).scenes);
    // finds two consecutive scenes with different transitions and asks the second to repeat the first
    const i = plan.scenes.findIndex((c, k) => k > 0 && c.transition && plan.scenes[k - 1].transition && c.transition !== plan.scenes[k - 1].transition);
    expect(i).toBeGreaterThan(0);
    const equal = plan.scenes[i - 1].transition!;
    const next = apply(plan, { name: 'change_transition', scene: i + 1, transition: equal });
    expect(next.scenes[i].transition).toBe(equal);
    expect(next.scenes[i - 1].transition).toBeUndefined();
    expect(validate(next)).toEqual([]);
    expect(build(next, assets).ok).toBe(true);
  });

  it('the same goes for the text entrance, and picking what is already there changes nothing', async () => {
    const plain = await planOf();
    const plan = pin(plain, assembled(plain).scenes);
    const phrases = plan.scenes.map((c, k) => [c, k] as const).filter(([c, k]) => c.template === 'phrase' && plan.scenes[k - 1]?.template === 'phrase' && (c as { entrance?: string }).entrance !== (plan.scenes[k - 1] as { entrance?: string }).entrance);
    const [, k] = phrases[0];
    const neighbor = (plan.scenes[k - 1] as unknown as { entrance: never }).entrance;
    const next = apply(plan, { name: 'change_animation', scene: k + 1, entrance: neighbor });
    expect((next.scenes[k] as { entrance?: string }).entrance).toBe(neighbor);
    expect((next.scenes[k - 1] as { entrance?: string }).entrance).toBeUndefined();
    expect(validate(next)).toEqual([]);
    const current = plan.scenes[k].transition!;
    expect(apply(plan, { name: 'change_transition', scene: k + 1, transition: current }).scenes.map((c) => c.transition)).toEqual(plan.scenes.map((c) => c.transition));
  });
});

describe('how the card arrives', () => {
  const scene = (extra: object = {}) => ({ template: 'phrase' as const, name: 'Button', background: 'light' as const, text: 'See now.', highlight: 'now.', card: { type: 'button' as const, label: 'Start' }, ...extra });
  const empty = (scenes: object[]) => ({ ...base0, scenes }) as never;
  let base0: Plan;
  beforeAll(async () => {
    base0 = await planOf();
  });

  it('the person\'s choice wins; without one the builder alternates among the scenes that can', () => {
    const four = [scene(), scene({ name: 'B' }), scene({ name: 'C' }), scene({ name: 'D' })];
    const auto = assembled(empty(four)).scenes.map((c) => c.arrival);
    expect(auto.every((c) => c === 'word' || c === 'rise')).toBe(true);
    expect(auto.filter((c) => c === 'word')).toHaveLength(2);
    expect(auto[0]).not.toBe(auto[1]);
    const allOnes = assembled(empty(four.map((c) => ({ ...c, arrival: 'word' })))).scenes.map((c) => c.arrival);
    expect(allOnes).toEqual(['word', 'word', 'word', 'word']);
    const none = assembled(empty(four.map((c) => ({ ...c, arrival: 'rise' })))).scenes.map((c) => c.arrival);
    expect(none).toEqual(['rise', 'rise', 'rise', 'rise']);
  });

  it('only where possible: without highlight, on a dark background or with no card background the word does not become the card', () => {
    const plan = empty([scene({ highlight: undefined }), scene({ background: 'dark' }), scene({ noBackground: true })]);
    expect(assembled(plan).scenes.map((c) => c.arrival)).toEqual([undefined, undefined, undefined]);
    const original = empty([scene({ highlight: undefined })]);
    expect(apply(original, { name: 'change_card_arrival', scene: 1, arrival: 'word' })).toBe(original);
  });

  it('every card with a single surface can come from the word: the highlight ends in its box', () => {
    expect(WORD_MORPH_CARDS).not.toContain('notifications');
    expect(WORD_MORPH_CARDS).not.toContain('comparison');
    expect(WORD_MORPH_CARDS).not.toContain('names');
    for (const type of WORD_MORPH_CARDS) {
      const example = { type, ...(CATALOG as Record<string, { example: object }>)[type].example } as never;
      const m = assembled(empty([scene({ arrival: 'word', card: example })]));
      const highlight = m.layers.find((l) => l.name.startsWith('Highlight bar'))!;
      const background = m.layers.find((l) => l.name === 'Background')!;
      const ult = (k: string) => highlight.animated![k][highlight.animated![k].length - 1].value as number;
      expect(Math.abs(ult('width') - background.width), type).toBeLessThan(6);
      expect(Math.abs(ult('height') - background.height), type).toBeLessThan(4);
    }
  });

  const ONE_PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==';
  const photo = { name: 'photo', url: ONE_PIXEL, width: 800, height: 600 };

  it('the image card also comes from the word, in any frame', () => {
    for (const frame of ['plain', 'top', 'side', 'browser', 'full'] as const) {
      const card = { type: 'image', file: 'i1', shape: 'cover', zoom: 100, x: 50, y: 50, corner: 'soft', frame } as never;
      const m = assembled({ ...(empty([scene({ arrival: 'word', card })]) as Plan), images: { i1: photo } } as never);
      const highlight = m.layers.find((l) => l.name.startsWith('Highlight bar'))!;
      const background = m.layers.find((l) => l.name === 'Background')!;
      const ult = (k: string) => highlight.animated![k][highlight.animated![k].length - 1].value as number;
      expect(Math.abs(ult('width') - background.width), frame).toBeLessThan(6);
      expect(Math.abs(ult('height') - background.height), frame).toBeLessThan(4);
    }
    // the phone has no box for the highlight to turn into: stays rising, without breaking
    const phone = { type: 'image', file: 'i1', shape: 'cover', zoom: 100, x: 50, y: 50, corner: 'soft', frame: 'phone' } as never;
    const m = assembled({ ...(empty([scene({ arrival: 'word', card: phone })]) as Plan), images: { i1: photo } } as never);
    expect(m.scenes[0].arrival).toBeUndefined();
  });

  it('a cutout image goes loose; an ordinary photo, with background', () => {
    expect(floatsIfCutout({ transparent: true })).toEqual({ noBackground: true });
    expect(floatsIfCutout({})).toEqual({});
    const free = scene({ card: undefined, highlight: undefined });
    const plan = (transparent: boolean) =>
      placeImages({ ...(empty([scene({ card: undefined }), free, free]) as Plan), images: { i1: { ...photo, transparent } } } as never);
    expect(plan(true).scenes.find((c) => c.template === 'phrase' && c.card?.type === 'image')).toMatchObject({ noBackground: true });
    expect((plan(false).scenes.find((c) => c.template === 'phrase' && c.card?.type === 'image') as { noBackground?: boolean }).noBackground).toBeUndefined();
  });

  it('swapping names follow the background: light on dark, dark on light', () => {
    const names = { type: 'names' as const, names: ['One', 'Two', 'Three'] };
    const color = (background: 'light' | 'dark') => {
      const m = assembled(empty([scene({ background, card: names, highlight: undefined })]));
      return m.layers.filter((l) => l.kind === 'text' && ['One', 'Two', 'Three'].includes(l.text!.content)).map((l) => String(l.text!.typography.color).toLowerCase());
    };
    const light = color('light');
    const dark = color('dark');
    expect(light.length).toBe(3);
    expect(new Set(light).size).toBe(1);
    expect(new Set(dark).size).toBe(1);
    expect(dark[0]).not.toBe(light[0]);
    expect(dark[0]).toBe(String(base0.brand.lightOnDark).toLowerCase());
  });

  it('the highlight on a light background is mostly just color; the shape comes in one scene of three', () => {
    const six = Array.from({ length: 6 }, (_, i) => scene({ name: `S${i}`, card: undefined, arrival: 'rise' }));
    const m = assembled(empty(six));
    expect(m.layers.filter((l) => l.name.startsWith('Highlight bar'))).toHaveLength(2);
    const words = m.layers.filter((l) => l.kind === 'text' && l.text!.content === 'now.');
    // without the shape, the word takes the brand highlight color (when typing, the word becomes loose letters and does not count)
    const accent = (base0.brand.theme.accent as string).toLowerCase();
    const colored = words.filter((l) => String(l.text!.typography.color).toLowerCase() === accent);
    expect(colored.length).toBeGreaterThanOrEqual(3);
    expect(colored.length).toBeLessThanOrEqual(4);
    // on dark it stays color only, and no shape
    const darkList = assembled(empty(six.map((c) => ({ ...c, background: 'dark' }))));
    expect(darkList.layers.filter((l) => l.name.startsWith('Highlight bar'))).toHaveLength(0);
  });

  it('when the highlight leaves, the neighboring words close the gap it left', () => {
    const m = assembled(empty([scene({ text: 'See now or later.', highlight: 'now', arrival: 'word', entrance: 'light_up' })]));
    const advanced = (name: string) => {
      const ks = m.layers.find((l) => l.name === name)!.keyframes.positionX;
      return ks.length ? ks[ks.length - 1].value - ks[0].value : 0;
    };
    // the one before moves right and the ones after move left, by the same amount (the highlight's breathing room)
    expect(advanced('See')).toBeGreaterThan(5);
    expect(advanced('or')).toBeLessThan(-5);
    expect(advanced('later.')).toBeCloseTo(advanced('or'), 0);
    expect(advanced('now')).toBe(0);
    // without the arrival through the word, nothing moves
    const rise = assembled(empty([scene({ text: 'See now or later.', highlight: 'now', arrival: 'rise', entrance: 'light_up' })]));
    expect(rise.layers.find((l) => l.name === 'See')!.keyframes.positionX).toHaveLength(0);
  });

  it('the highlight becomes the card surface: same box on the last frame', () => {
    const m = assembled(empty([scene({ arrival: 'word' })]));
    const highlight = m.layers.find((l) => l.name.startsWith('Highlight bar'))!;
    const background = m.layers.find((l) => l.name === 'Background')!;
    const ult = (l: typeof highlight, k: string) => l.animated![k][l.animated![k].length - 1].value as number;
    expect(Math.abs(ult(highlight, "width") - background.width)).toBeLessThan(6);
    expect(Math.abs(ult(highlight, "height") - background.height)).toBeLessThan(4);
    expect(Math.abs(ult(highlight, 'cornerRadius') - (background.cornerRadius ?? 0))).toBeLessThan(1);
    // the card takes over exactly where the highlight stopped: no position jump on the swap
    const card = m.layers.find((l) => l.name.startsWith('Button'))!;
    const highlightY = highlight.keyframes.positionY[highlight.keyframes.positionY.length - 1].value;
    expect(Math.abs(card.keyframes.positionY[0].value - highlightY)).toBeLessThan(0.5);
    expect(Math.abs(card.base.positionY - highlightY)).toBeLessThan(0.5);
    // the surface only takes over after the highlight arrives, and the click only sinks
    expect(background.keyframes.opacity[0].value).toBe(0);
    expect(background.keyframes.opacity[0].frame).toBeGreaterThan(highlight.animated!.width[highlight.animated!.width.length - 2].frame);
  });
});

describe('video tone', () => {
  const eight = (plan: Plan, tone?: Plan['tone']): Plan => ({
    ...plan,
    ...(tone && { tone }),
    scenes: Array.from({ length: 8 }, (_, i) => ({ template: 'phrase', name: `C${i}`, background: i % 2 ? 'light' : 'flat', text: 'All at a glance.' }) as Scene),
  });
  const names = (plan: Plan) => assembled(plan).layers.map((l) => l.name);

  it('in the serious tone no automatic scene types, dives or goes through color; in the balanced one those exist', async () => {
    const plan = await planOf();
    const serious = names(eight(plan, 'serious'));
    expect(serious).not.toContain('Text cursor');
    expect(serious.filter((n) => n === 'Transition')).toHaveLength(0);
    // without the tone, the whole repertoire still applies
    const before = names(eight(plan));
    expect(before.includes('Text cursor') || before.includes('Transition')).toBe(true);
  });

  it('what the person asked for a scene counts even in the serious tone', async () => {
    const plan = eight(await planOf(), 'serious');
    const scenes = plan.scenes.map((c, i) => (i === 0 ? ({ ...c, entrance: 'typing' } as Scene) : c));
    expect(names({ ...plan, scenes })).toContain('Text cursor');
  });

  it('the tool changes the tone and going back to balanced removes the field', async () => {
    const plan = await planOf();
    const serious = apply(plan, { name: 'change_tone', tone: 'serious' });
    expect(serious.tone).toBe('serious');
    expect(validate(serious)).toEqual([]);
    expect(describeChange({ name: 'change_tone', tone: 'serious' })).toMatch(/serious/);
    expect(apply(serious, { name: 'change_tone', tone: 'balanced' })).not.toHaveProperty('tone');
    expect(validate({ ...plan, tone: 'wild' }).join(' ')).toMatch(/Unknown tone/);
  });

  it('"make it more serious" becomes the tool, without AI', async () => {
    const plan = await planOf();
    expect(interpret('make the video more serious', plan)).toEqual([{ name: 'change_tone', tone: 'serious' }]);
    expect(interpret('I want a corporate tone', plan)).toEqual([{ name: 'change_tone', tone: 'serious' }]);
    expect(interpret('make it more playful', plan)).toEqual([{ name: 'change_tone', tone: 'balanced' }]);
  });

  it('the sample suggests serious for a B2B company request and balanced otherwise', async () => {
    const suggested = async (request: string) => (await agent.understand(request, { references: [] })).questions.find((p) => p.id === 'tone')!.suggested;
    expect(await suggested('video for the board, B2B corporate software')).toBe('serious');
    expect(await suggested('video for my bakery')).toBe('balanced');
  });
});
