import { describe, expect, it } from 'vitest';
import { LayerSchema } from '@speed-motion/schema';
import { checkVideo } from '../video/check';
import { build, type Assembly, type Assets } from '../video/build';
import type { Scene, Plan } from '../video/plan';

const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 50"><rect width="40" height="50" fill="#111"/><rect x="60" y="10" width="20" height="30" fill="#111"/><rect x="90" y="10" width="20" height="30" fill="#111"/></svg>';

const r: Assets = {
  measure: (s, size) => s.length * size * 0.5,
  ink: (_s, size) => ({ up: -size * 0.4, down: size * 0.4 }),
};

const scenes: Scene[] = [
  { template: 'phrase', name: 'Question', background: 'halo', text: 'Who looks after your cloud?', highlight: 'cloud?' },
  { template: 'phrase', name: 'Alert', background: 'dark', text: 'If they leave tomorrow,\nwho takes over?', highlight: 'who takes over?', card: { type: 'notification', icon: 'dns', title: 'Critical alert', detail: 'No owner', time: '03:12' } },
  { template: 'logo', name: 'Brand', background: 'diagonal' },
  { template: 'phrase', name: 'Time', background: 'light', text: 'The team takes over.', card: { type: 'metric', label: 'Monthly cost', value: '$82k' } },
  { template: 'phrase', name: 'Services', background: 'diagonal', text: 'A team that ships.', card: { type: 'list', items: [1, 2, 3, 4].map((n) => ({ icon: 'terminal', name: `Item ${n}`, support: 'Short support' })) } },
  { template: 'phrase', name: 'Incident', background: 'dark', text: 'From alert to fix.', card: { type: 'activity', title: 'Slow checkout', status: 'Resolved', items: [{ time: '14:02', text: 'Alert' }, { time: '14:31', text: 'Back to normal' }] } },
  { template: 'phrase', name: 'Clouds', background: 'halo', text: 'On the cloud you have.', card: { type: 'names', names: ['AWS', 'Azure', 'Oracle'] } },
  { template: 'phrase', name: 'Call to action', background: 'light', text: 'First we look.', card: { type: 'button', label: 'Book', icon: 'arrow_forward' } },
  { template: 'closing', name: 'Closing', background: 'dark', address: 'nimbus.example' },
];

const plan = (changes: Partial<Plan> = {}): Plan => ({
  name: 'Teste',
  pace: 'medium',
  brand: {
    name: 'Brand',
    theme: { text: '#0F2604', softText: '#474D66', primary: '#23550B', onPrimary: '#FFFFFF', accent: '#8343D6', softAccent: '#EEE3FF', softSuccess: '#DCF2EA', surface: '#FFFFFF', border: '#D8DAE5', background: '#F4F6FA', title: 'T', body: 'C', mono: 'M' },
    dark: '#0F2604',
    glow: '#C0CC3D',
    lightOnDark: '#F6F8DA',
    logo: { light: svg, dark: svg, symbol: svg },
  },
  scenes,
  ...changes,
});

const ok = (m: Assembly) => {
  if (!m.ok) throw new Error(m.errors.join('\n'));
  return m;
};
const errors = (changes: Partial<Plan>) => {
  const m = build(plan(changes), r);
  return m.ok ? '' : m.errors.join(' | ');
};
const oneOf = (scene: object) => errors({ scenes: [scene as Scene] });

/** what defines the drawing, without the random identifiers */
const drawing = (layers: Extract<Assembly, { ok: true }>['layers']) =>
  JSON.stringify(layers, (key, value) => (key === 'id' || key === 'parentId' ? undefined : value));

describe('builder', () => {
  const video = ok(build(plan(), r));

  it('produces valid layers, with one group per scene and the scenes in order', () => {
    expect(LayerSchema.array().safeParse(video.layers).success).toBe(true);
    expect(video.layers.filter((l) => /^Scene \d\d /.test(l.name)).length).toBe(scenes.length);
    expect(video.scenes.every((c, i) => i === 0 || c.from > video.scenes[i - 1].from)).toBe(true);
    expect(video.project.totalFrames).toBe(video.scenes[scenes.length - 1].until + 1);
  });

  it('each group comes before its members', () => {
    const position = new Map(video.layers.map((l, i) => [l.id, i]));
    for (const l of video.layers) if (l.parentId) expect(position.get(l.parentId)!).toBeLessThan(position.get(l.id)!);
  });

  it('the same plan always gives the same video', () => {
    expect(drawing(ok(build(plan(), r)).layers)).toBe(drawing(video.layers));
  });

  it('passes the check from start to end, including the middle of animations', () => {
    expect(checkVideo(video.layers, video.project, video.project.totalFrames, 1)).toEqual([]);
  });

  it('the final call stays at least 2.5 s on screen', () => {
    const closing = video.scenes[scenes.length - 1];
    expect(closing.until - (closing.from + 36)).toBeGreaterThanOrEqual(74);
  });

  it('the final line can be a phrase, in the text font', () => {
    const withPhrase = [...scenes.slice(0, -1), { ...scenes[scenes.length - 1], address: 'Talk to us today' } as Scene];
    const m = ok(build(plan({ scenes: withPhrase }), r));
    const fonts = (v: typeof m) => JSON.stringify(v.layers.filter((l) => l.startFrame >= v.scenes[scenes.length - 1].from && l.text).map((l) => l.text));
    expect(fonts(m)).toContain('"C"');
    // the site address also uses the brand text font (never the code one), thin
    const end = video.layers.filter((l) => l.startFrame >= video.scenes[scenes.length - 1].from && l.text);
    expect(end.every((l) => l.text!.typography.fontFamily !== video.project.name && l.text!.typography.fontFamily !== plan().brand.theme.mono)).toBe(true);
    expect(checkVideo(m.layers, m.project, m.project.totalFrames, 1)).toEqual([]);
  });

  it('no gaps: each scene starts on the frame after the previous one, at a fast pace', () => {
    video.scenes.slice(1).forEach((c, i) => expect(c.from).toBe(video.scenes[i].until + 1));
    const durations = video.scenes.slice(0, -1).map((c) => (c.until - c.from + 1) / 30);
    expect(Math.max(...durations)).toBeLessThanOrEqual(4.5);
    expect(video.project.totalFrames / 30).toBeLessThan(scenes.length * 3.2);
  });

  it('varies: entrances and transitions never repeat in a row, and each video has its order', () => {
    const entrances = video.scenes.map((c) => c.entrance).filter(Boolean);
    const transitions = video.scenes.map((c) => c.transition).filter(Boolean);
    for (const list of [entrances, transitions]) list.slice(1).forEach((v, i) => expect(v).not.toBe(list[i]));
    expect(new Set(entrances).size).toBeGreaterThanOrEqual(4);
    expect(new Set(transitions).size).toBeGreaterThanOrEqual(3);
    const other = ok(build(plan({ name: 'Another video' }), r));
    expect(other.scenes.map((c) => [c.entrance, c.transition])).not.toEqual(video.scenes.map((c) => [c.entrance, c.transition]));
  });

  it('every transition is a Match Cut or a color taking the screen', () => {
    const groups = video.layers.filter((l) => /^Scene \d\d /.test(l.name)).sort((a, b) => a.startFrame - b.startFrame);
    video.scenes.slice(0, -1).forEach((c, i) => {
      if (c.transition === 'color') return expect(video.layers.some((l) => l.name === 'Transition' && l.startFrame < c.until && l.endFrame > c.until)).toBe(true);
      const ids = [groups[i], groups[i + 1]].map((g) => g.presetBlocks!.map((b) => b.presetId));
      expect(ids[0].some((id) => id.startsWith('cut-') && id.endsWith('-out'))).toBe(true);
      expect(ids[1].some((id) => id.startsWith('cut-') && id.endsWith('-in'))).toBe(true);
    });
  });

  it('nothing slides sideways: the camera only zooms in or out', () => {
    for (const g of video.layers.filter((l) => /^Scene \d\d /.test(l.name))) {
      expect(g.keyframes.positionX).toEqual([]);
      expect(g.presetBlocks!.some((b) => /-(left|right)-/.test(b.presetId))).toBe(false);
    }
  });

  it('a single fluid background crosses the video', () => {
    const backgrounds = video.layers.filter((l) => l.paint?.type === 'fluid');
    expect(backgrounds).toHaveLength(1);
    expect([backgrounds[0].startFrame, backgrounds[0].endFrame]).toEqual([0, video.project.totalFrames - 1]);
  });

  it('changing one scene does not change the drawing of the others', () => {
    const others = [...scenes];
    others[7] = { template: 'phrase', name: 'Call to action', background: 'light', text: 'Talk to us.' };
    const next = ok(build(plan({ scenes: others }), r));
    const until = video.scenes[6].until;
    const before = (v: typeof video) => drawing(v.layers.filter((l) => l.endFrame <= until && l.name !== 'Fluid background'));
    expect(before(next)).toBe(before(video));
  });

  it('a logo that cannot be separated goes in whole', () => {
    const locked = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 50"><text x="0" y="40">brand</text></svg>';
    const m = ok(build(plan({ brand: { ...plan().brand, logo: { light: locked, dark: locked } }, scenes: [scenes[2]] }), r));
    expect(m.layers.some((l) => l.kind === 'svg' && l.svgMarkup === locked)).toBe(true);
  });
});

describe('a plan with errors is refused', () => {
  it('template, card or background that does not exist', () => {
    expect(oneOf({ template: 'carousel', name: 'x', background: 'light' })).toContain('template "carousel" does not exist');
    expect(oneOf({ template: 'phrase', name: 'x', background: 'light', text: 'Oi', card: { type: 'panel' } })).toContain('card "panel" does not exist');
    expect(oneOf({ template: 'phrase', name: 'x', background: 'pink', text: 'Oi' })).toContain('background "pink" does not exist');
  });

  it('text that does not fit', () => {
    expect(oneOf({ template: 'phrase', name: 'x', background: 'light', text: 'one two three four five six seven eight nine ten eleven twelve thirteen' })).toContain('too long');
    expect(oneOf({ template: 'phrase', name: 'x', background: 'light', text: 'a'.repeat(80) })).toContain('does not fit on screen');
    expect(oneOf({ template: 'phrase', name: 'x', background: 'light', text: 'Oi', card: { type: 'notification', icon: 'dns', title: 'T', detail: 'a'.repeat(60) } })).toContain('does not fit in the card');
  });

  it('duration too short', () => {
    expect(oneOf({ template: 'phrase', name: 'x', background: 'light', text: 'A team that ships.', seconds: 0.5 })).toContain('too little to read');
  });

  it('repeated animation', () => {
    const two = [{ ...scenes[0], entrance: 'light_up' }, { ...scenes[0], entrance: 'light_up' }] as Scene[];
    expect(errors({ scenes: two })).toContain('repeats the entrance');
    expect(oneOf({ ...scenes[0], transition: 'dissolve' })).toContain('transition "dissolve" does not exist');
  });

  it('the background is the requester\'s choice: a single one in the whole video is fine', () => {
    // variety is guidance for whoever writes the script, not a reason to refuse a request
    expect(errors({ scenes: Array.from({ length: 5 }, (_, i) => ({ ...scenes[0], background: i % 2 ? 'flat' : 'flat_dark' }) as Scene) })).not.toContain('background');
  });
});

describe('closing: the address does not touch the logo', () => {
  const brandWith = (logoSvgMarkup: string) => ({ ...plan().brand, logo: { light: logoSvgMarkup, dark: logoSvgMarkup } });
  const board = (l: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${l}"><rect width="100%" height="100%" fill="#111"/></svg>`;

  it.each([['wide', '200 40'], ['quadrado', '100 100'], ['tall', '60 200']])('logo %s: the text starts below the end of the logo, with room', (_n, measurement) => {
    const m = ok(build(plan({ brand: brandWith(board(measurement)), scenes: [{ template: 'closing', name: 'F', background: 'dark', address: 'nimbus.example' }] }), r));
    const logo = m.layers.find((l) => l.isGroup && l.name.startsWith('Logo'))!;
    const logoEnd = logo.base.positionY + logo.height / 2;
    const letters = m.layers.filter((l) => l.kind === 'text');
    expect(letters.length).toBeGreaterThan(0);
    for (const t of letters) expect(t.base.positionY - t.height / 2).toBeGreaterThanOrEqual(logoEnd + 24);
    expect(logo.height).toBeLessThanOrEqual(260);
  });
});
