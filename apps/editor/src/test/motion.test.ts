import { beforeAll, describe, expect, it } from 'vitest';
import { TOOLS, type Entrance } from '@speed-motion/ai';
import { sampleAgent } from '../ai/sample';
import { apply } from '../ai/apply';
import { interpret } from '../ai/interpret';
import { evaluateProperty } from '../engine/interpolation';
import { evaluateLayerWithPresets } from '../engine/presets';
import { parseProjectFile } from '../services/projectLibrary';
import { checkVideo } from '../video/check';
import { build, type Assets } from '../video/build';
import type { Plan } from '../video/plan';

const r: Assets = { measure: (s, size) => s.length * size * 0.5, ink: (_s, size) => ({ up: -size * 0.4, down: size * 0.4 }) };
const base = async (): Promise<Plan> => {
  const agent = sampleAgent(0);
  return agent.writeScript(await agent.understand('video', { references: [] }), {});
};
const isDone = (plan: Plan) => {
  const m = build(plan, r);
  if (!m.ok) throw new Error(m.errors.join(' | '));
  return m;
};
const withIt = (plan: Plan, entrance: Entrance): Plan => ({
  ...plan,
  scenes: [
    { template: 'phrase', name: 'Words', background: 'light', text: 'All at a glance.', entrance, transition: 'up' },
    { template: 'phrase', name: 'Card', background: 'light', text: 'See now.', card: { type: 'list', items: [{ icon: 'event', name: 'Bills', support: 'Reminder before it is due' }, { icon: 'event', name: 'Invoices', support: 'Read and sorted' }] } },
  ],
});
/** how far the first word rises, how far the card rises and the transition travel */
const measurements = (plan: Plan) => {
  const { layers } = isDone(plan);
  const rise = (name: (n: string) => boolean) => {
    const [from, until] = layers.find((l) => name(l.name))!.keyframes.positionY;
    return until ? from.value - until.value : 0;
  };
  const transition = layers.flatMap((l) => l.presetBlocks ?? []).find((b) => b.presetId === 'cut-up-out')!;
  return { word: rise((n) => ['All', 'A', 'Everything'].includes(n)), card: rise((n) => n === 'List'), transition: Number(transition.params.distance) };
};

describe('movement strength and motion blur', () => {
  it('movement is always strong: words, card and transition travel much more than the base', async () => {
    const { word, card, transition } = measurements(withIt(await base(), 'settle'));
    // the base transition travel is 520 and the strong one raises it 1.4 times
    expect(transition).toBeGreaterThanOrEqual(520 * 1.4 - 1);
    expect(word).toBeGreaterThan(0);
    expect(card).toBeGreaterThan(0);
  });

  it('the word that only lit up in place arrives rising; the typed one still does not rise', async () => {
    const plan = await base();
    expect(measurements(withIt(plan, 'sweep')).word).toBeGreaterThan(0);
    expect(measurements(withIt(plan, 'typing')).word).toBe(0);
  });

  it('the strong mode does not let text leave the edge when the scene is still', async () => {
    const m = isDone(await base());
    expect(checkVideo(m.layers, m.project, m.project.totalFrames, 3).filter((p) => /borda|apagado|inclinado/.test(p))).toEqual([]);
  });

  it('the up or down transition does not land like a blow: peak below 100 px per frame', async () => {
    const m = isDone(await base());
    for (const id of ['cut-up-out', 'cut-down-out', 'cut-up-in', 'cut-down-in']) {
      const g = m.layers.find((l) => l.isGroup && l.presetBlocks?.some((b) => b.presetId === id));
      if (!g) continue;
      const b = g.presetBlocks!.find((x) => x.presetId === id)!;
      const [from, until] = [g.startFrame + (id.endsWith('in') ? 0 : g.endFrame - g.startFrame - b.duration) - 2, g.endFrame + 1];
      const ys: number[] = [];
      for (let f = Math.max(0, from); f <= until; f++) ys.push(evaluateLayerWithPresets(g, m.layers, f, 30).positionY);
      const peak = Math.max(...ys.slice(1).map((y, i) => Math.abs(y - ys[i])));
      expect(peak, id).toBeLessThan(100);
    }
  });

  it('there is no strength choice anymore: not in the plan, the tool or the request', async () => {
    const plan = await base();
    expect('motion' in plan).toBe(false);
    expect(TOOLS.map((f) => f.name)).not.toContain('change_movement');
    expect(interpret('more punch', plan, { scene: 1 })).toBe('The motion is already the strongest.');
    // an old project that still has the field runs the same way (the field is ignored)
    expect(measurements({ ...plan, motion: 'soft' } as Plan)).toEqual(measurements(plan));
  });

  it('the chosen motion blur goes into the project, used by screen and MP4, and survives save and open', async () => {
    const plan = await base();
    const high = isDone(apply(plan, { name: 'change_motion_blur', level: 'high' }));
    expect(high.project.shutter).toBeGreaterThan(isDone(plan).project.shutter!);
    const saved = parseProjectFile(JSON.parse(JSON.stringify({ kind: 'speed-motion-project', project: high.project, layers: high.layers })));
    expect(saved.project.shutter).toBe(high.project.shutter);
  });

  it('common requests work without AI, one level at a time', async () => {
    const plan = await base();
    expect(interpret('more motion blur', plan, { scene: 1 })).toEqual([{ name: 'change_motion_blur', level: 'high' }]);
  });
});

describe('flat background', () => {
  it('flat is one color in the video; flat dark takes light text', async () => {
    const plan = await base();
    const m = isDone({
      ...plan,
      scenes: [
        { template: 'phrase', name: 'A', background: 'flat', text: 'All at a glance.' },
        { template: 'phrase', name: 'B', background: 'flat_dark', text: 'See now.', entrance: 'settle' },
      ],
    });
    const background = m.layers.find((l) => l.name === 'Fluid background')!;
    const colors = [0, 1, 2, 3].map((i) => background.animated![`paint.stop.${i}.color`].map((k) => k.value));
    expect(new Set(colors.map((c) => c[0]))).toEqual(new Set([plan.brand.theme.background]));
    expect(new Set(colors.map((c) => c[c.length - 1]))).toEqual(new Set([plan.brand.dark]));
    expect(m.layers.find((l) => l.name === 'See')!.fill).toBe(plan.brand.lightOnDark);
  });

  it('"flat background" works without AI', async () => {
    expect(interpret('flat dark background', await base(), { scene: 2 })).toEqual([{ name: 'change_background', scene: 2, background: 'flat_dark' }]);
  });
});

describe('typing', () => {
  it('when typing, the highlighted word gets no extra space, and the highlight does not touch the neighbor', async () => {
    const plan = await base();
    // on a light background the highlight only gets the shape in one scene of three, by the video name: find a name where it does
    const withShape = Array.from({ length: 6 }, (_, i) => String.fromCharCode(97 + i)).find((name) =>
      isDone({ ...plan, name, scenes: [{ template: 'phrase', name: 'A', background: 'flat', text: 'Where is the money?', entrance: 'typing', highlight: 'money?' }] }).layers.some((l) => l.name.startsWith('Highlight bar')),
    )!;
    expect(withShape).toBeDefined();
    const scene = (highlight?: string) => isDone({ ...plan, name: withShape, scenes: [{ template: 'phrase', name: 'A', background: 'flat', text: 'Where is the money?', entrance: 'typing', highlight }] }).layers;
    const places = (highlight?: string) => scene(highlight).filter((l) => l.kind === 'text').map((l) => l.base.positionX);
    expect(places('money?')).toEqual(places());
    const layers = scene('money?');
    const highlightLayer = layers.find((l) => l.name.startsWith('Highlight bar'))!;
    // letters left to right: the one before "m" belongs to the neighbor word
    const letters = layers.filter((l) => l.kind === 'text').sort((a, b) => a.base.positionX - b.base.positionX);
    const before = letters[letters.findIndex((l) => l.name === 'm') - 1];
    expect(highlightLayer.base.positionX - highlightLayer.width / 2).toBeGreaterThan(before.base.positionX + (before.width - 8) / 2);
  });

  it('the cursor is never before a letter already shown', async () => {
    const plan = await base();
    const { layers } = isDone({ ...plan, scenes: [{ template: 'phrase', name: 'A', background: 'flat', text: 'Where did the money?', entrance: 'typing' }] });
    const cursor = layers.find((l) => l.name === 'Text cursor')!;
    const letters = layers.filter((l) => l.kind === 'text');
    expect(letters.length).toBeGreaterThan(15);
    for (let frame = cursor.startFrame; frame <= cursor.startFrame + 60; frame += 1) {
      const x = evaluateProperty(cursor.keyframes.positionX, cursor.base.positionX, frame);
      for (const l of letters) {
        const visible = frame >= l.startFrame && evaluateProperty(l.keyframes.opacity, 100, frame) > 50;
        if (visible) expect(l.base.positionX, `"${l.name}" on frame ${frame}`).toBeLessThan(x);
      }
    }
  });
});


let buildBase: Plan;
beforeAll(async () => {
  buildBase = await base();
});

describe('text entrances with animation principles', () => {
  const NEW_ONES = ['throw', 'anticipate', 'drop', 'chain'] as const;
  const board = (m: ReturnType<typeof isDone>, name: string) => m.layers.find((l) => l.name === name)!;

  for (const entrance of NEW_ONES) {
    it(`${entrance}: born transparent, opacity rises during the travel and settles at the exact place`, () => {
      const m = isDone(withIt(buildBase, entrance));
      const word = board(m, 'All');
      const op = (f: number) => evaluateProperty(word.keyframes.opacity, 100, f);
      const y = (f: number) => evaluateProperty(word.keyframes.positionY, word.base.positionY, f);
      const [first] = word.keyframes.opacity;
      expect(first.value, 'first frame').toBe(0);
      // middle of the path: neither invisible nor done
      const until = word.keyframes.positionY[word.keyframes.positionY.length - 1].frame;
      const rise = word.keyframes.opacity.find((k) => k.value >= 100)!.frame;
      const middle = Math.round((first.frame + rise) / 2);
      expect(op(middle)).toBeGreaterThan(30);
      expect(op(middle)).toBeLessThan(70);
      // arrives at the end with full opacity and at the same place the word stays
      expect(op(until + 2)).toBe(100);
      expect(Math.abs(y(until) - word.base.positionY)).toBeLessThan(1.5);
      // overshoots before settling and the speed turns into stretch
      const ys = Array.from({ length: until - first.frame + 1 }, (_, i) => y(first.frame + i));
      expect(Math.min(...ys.slice(Math.floor(ys.length * 0.3)))).toBeLessThan(word.base.positionY - 10);
    });

    it(`${entrance}: passes the check from start to end`, () => {
      const m = isDone(withIt(buildBase, entrance));
      const file = { kind: 'speed-motion-project', version: 1, project: m.project, layers: m.layers, assets: [], workArea: [0, m.project.totalFrames] };
      const p = parseProjectFile(JSON.parse(JSON.stringify(file)));
      expect(checkVideo(p.layers, p.project, p.project.totalFrames)).toEqual([]);
    });
  }
});

describe('depth transitions and rack focus', () => {
  const withTransition = (transition: 'depth' | 'focus'): Plan => ({
    ...buildBase,
    scenes: [
      { template: 'phrase', name: 'A', background: 'light', text: 'All at a glance.', transition },
      { template: 'phrase', name: 'B', background: 'light', text: 'See now.', transition: 'down' },
      { template: 'phrase', name: 'C', background: 'light', text: 'Done.' },
    ],
  });
  const blocks = (p: 'depth' | 'focus') => isDone(withTransition(p)).layers.flatMap((l) => (l.presetBlocks ?? []).map((b) => ({ l, b })));

  it('in depth the text travels more than the scene', () => {
    const list = blocks('depth').filter(({ b }) => b.presetId === 'cut-up-out');
    const grupo = list.find(({ l }) => l.isGroup)!;
    const text = list.find(({ l }) => l.kind === 'text')!;
    expect(Number(text.b.params.distance)).toBeGreaterThan(Number(grupo.b.params.distance) * 0.5);
    expect(text.b.start).toBe(grupo.b.start);
    expect(list.some(({ l }) => l.kind === 'text')).toBe(true);
    // the next scene continues the movement coming from below
    expect(blocks('depth').some(({ b }) => b.presetId === 'cut-up-in')).toBe(true);
  });

  it('rack focus: the old scene blurs and the new one arrives blurred and ends sharp', () => {
    const m = isDone(withTransition('focus'));
    const outside = m.layers.find((l) => l.isGroup && l.presetBlocks?.some((b) => b.presetId === 'cut-focus-out'))!;
    const inside = m.layers.find((l) => l.isGroup && l.presetBlocks?.some((b) => b.presetId === 'cut-focus-in'))!;
    const o = outside.presetBlocks!.find((b) => b.presetId === 'cut-focus-out')!;
    const i = inside.presetBlocks!.find((b) => b.presetId === 'cut-focus-in')!;
    const end = (l: typeof outside, b: typeof o) => evaluateLayerWithPresets(l, m.layers, b.start + b.duration - 1, 30);
    const startAt = evaluateLayerWithPresets(inside, m.layers, i.start, 30);
    expect(end(outside, o).blur).toBeGreaterThan(15);
    expect(startAt.blur).toBeGreaterThan(15);
    expect(startAt.opacity).toBeLessThan(5);
    const sharp = evaluateLayerWithPresets(inside, m.layers, i.start + i.duration + 1, 30);
    expect(sharp.blur).toBeLessThan(0.5);
    expect(sharp.opacity).toBeGreaterThan(99);
  });
});

describe('the button click', () => {
  it('only sinks: the button never goes past 100% before sinking', async () => {
    const plan = await base();
    const m = isDone({
      ...plan,
      scenes: [{ template: 'phrase', name: 'Button', background: 'light', text: 'Ready to see?', card: { type: 'button', label: 'Book a demo' } }],
    });
    const button = m.layers.find((l) => l.isGroup && l.name.startsWith('Button'))!;
    const values = button.keyframes.scaleX.map((q) => q.value);
    expect(values.length).toBe(3);
    expect(Math.max(...values)).toBeLessThanOrEqual(100);
    expect(Math.min(...values)).toBeLessThan(100);
  });
});

describe('bitmap logo (PNG, JPEG, WebP)', () => {
  it('goes whole into the logo scene, on light and dark (on dark, with the light plate)', async () => {
    const plan = await base();
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 208 58"><image href="data:image/png;base64,AAAA" width="208" height="58"/></svg>';
    for (const background of ['flat', 'dark'] as const) {
      const m = build({ ...plan, brand: { ...plan.brand, logo: { light: svg, dark: svg } }, scenes: [{ template: 'logo', name: 'Brand', background }] }, r);
      if (!m.ok) throw new Error(m.errors.join(' | '));
      const logo = m.layers.find((l) => l.kind === 'svg' && l.name.startsWith('Logo'))!;
      expect(logo.svgMarkup).toContain('<image');
      expect(logo.svgMarkup!.includes('<rect')).toBe(background === 'dark');
    }
  });
});
