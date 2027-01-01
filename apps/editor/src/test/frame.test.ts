import { describe, expect, it } from 'vitest';
import { cardOf, readCard } from '@speed-motion/ai';
import { phoneHeight, phoneWidth, phoneSvg, SCREEN } from '../video/device';
import { FIT_MARGIN, photoArea, photoBox, rectPath, svgOfImage, type PlanImage } from '../video/image';
import { MAX_PHOTOS_IN_SCRIPT, placeImages } from '../video/photos';
import { excerpt } from '../components/create/Studio';
import { build, type Assets } from '../video/build';
import { validate, type Plan } from '../video/plan';
import { sampleAgent } from '../ai/sample';

const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const photo: PlanImage = { name: 'App screen', url: PIXEL, width: 1170, height: 2532 };
const r: Assets = { measure: (s, t) => s.length * t * 0.5, ink: (_s, t) => ({ up: -t * 0.4, down: t * 0.4 }) };
const fit = { shape: 'cover', zoom: 100, x: 50, y: 50 } as const;
const base = { type: 'image', file: 'i1', shape: 'cover', zoom: 100, x: 50, y: 50, corner: 'soft' };

describe('image card frame', () => {
  it('plans without a frame stay valid, and what does not exist is ignored', () => {
    expect(readCard(base).errors).toEqual([]);
    const crooked = readCard({ ...base, frame: 'hexagon', position: 'on top', device: 'green' });
    expect(crooked.errors).toEqual([]);
    expect(crooked.card).not.toHaveProperty('frame');
    expect(readCard({ ...base, frame: 'phone', position: 'down', device: 'blue' }).card).toMatchObject({ frame: 'phone', position: 'down', device: 'blue' });
  });

  it('the AI still does not see the card, with or without a frame', () => {
    expect(cardOf('image', JSON.stringify({ ...base, frame: 'phone' }))?.type).toBe('image');
  });

  it('style, entrance and pace only count if known; the screen color only as #rrggbb', () => {
    const good = readCard({ ...base, style: 'glass', entrance: 'slide', pace: 'slow', screen: '#112233', screenUntil: '#AABBCC' }).card;
    expect(good).toMatchObject({ style: 'glass', entrance: 'slide', pace: 'slow', screen: '#112233', screenUntil: '#aabbcc' });
    const crooked = readCard({ ...base, style: 'neon', entrance: 'fly', pace: 'turbo', screen: 'red" onload="x', screenUntil: '#12' });
    expect(crooked.errors).toEqual([]);
    for (const field of ['style', 'entrance', 'pace', 'screen', 'screenUntil']) expect(crooked.card).not.toHaveProperty(field);
  });

  it('rectangle with a radius per corner', () => {
    expect(rectPath(0, 0, 100, 50, [10, 10, 0, 0])).toBe('M10 0H90A10 10 0 0 1 100 10V50A0 0 0 0 1 100 50H0A0 0 0 0 1 0 50V10A10 10 0 0 1 10 0Z');
  });
});

describe('iPhone in SVG', () => {
  it('draws device, dynamic island and the photo on screen, with nothing from outside', () => {
    const svg = phoneSvg(photo, fit, 'orange', '#eee');
    expect(svg).toContain(`href="${PIXEL}"`);
    expect(svg).toContain('clip-path="url(#tela)"');
    // the mockup frame is embedded, without an outside address
    expect(svg).toContain('data:image/webp;base64,');
    expect(svg.replace('http://www.w3.org/2000/svg', '').replace('http://www.w3.org/1999/xlink', '')).not.toMatch(/https?:/);
  });

  it('the screen background is flat or gradient, goes slightly under the frame and refuses a broken color', () => {
    expect(phoneSvg(photo, fit, 'orange', '#eee')).toContain('fill="#000000"');
    const flat = phoneSvg(photo, fit, 'orange', '#eee', { from: '#112233' });
    expect(flat).toContain('fill="#112233"');
    expect(flat).not.toContain('linearGradient');
    const degrade = phoneSvg(photo, fit, 'orange', '#eee', { from: '#112233', until: '#445566' });
    expect(degrade).toContain('<linearGradient id="fundoDaTela"');
    expect(degrade).toContain('fill="url(#fundoDaTela)"');
    const pie = phoneSvg(photo, fit, 'orange', '#eee', { from: '"/><script>', until: 'javascript:' });
    expect(pie).not.toContain('script');
    // the background covers beyond the screen, without a gap next to the frame
    expect(flat).toContain(`x="${SCREEN.x - 3}"`);
  });

  it('without a photo the screen shows the landscape drawing and the frame stays on top', () => {
    const svg = phoneSvg(undefined, fit, 'orange', '#eee');
    expect(svg).toContain('<circle');
    expect(svg.lastIndexOf('<image')).toBeGreaterThan(svg.indexOf('<circle'));
  });

  it('the screen has the Pro Max proportion (about 1 to 2.2)', () => {
    expect(SCREEN.h / SCREEN.w).toBeGreaterThan(2.1);
    expect(SCREEN.h / SCREEN.w).toBeLessThan(2.3);
  });

  it('height by position: beside 800, leaving the bottom passes the screen, whole fits under the title', () => {
    expect(phoneHeight('side', 76)).toBe(800);
    expect(phoneHeight('down', 76)).toBeGreaterThan(1080);
    const h = phoneHeight('center', 170);
    expect(170 + 56 + h).toBeLessThanOrEqual(1080 - 160);
    expect(phoneWidth(800)).toBeCloseTo(393.4, 0);
  });
});

describe('frames in the scene', () => {
  const plan = async () => {
    const agent = sampleAgent(0);
    return agent.writeScript(await agent.understand('finance app', { references: [] }), { duration: '15' });
  };
  const withIt = (p: Plan, extra: object, caption?: string): Plan => {
    const i = p.scenes.findIndex((c) => c.template === 'phrase');
    const scenes = p.scenes.map((c, n) => (n === i && c.template === 'phrase' ? { ...c, card: { ...base, ...(caption && { caption }), ...extra } as never } : c));
    return { ...p, scenes, images: { i1: photo } };
  };
  const built = (p: Plan) => {
    const m = build(p, r);
    if (!m.ok) throw new Error(m.errors.join());
    return m.layers;
  };
  const grupo = (layers: ReturnType<typeof built>, name: string) => layers.find((l) => l.name === name)!;

  it('top, browser and full screen build, with and without caption', async () => {
    const p = await plan();
    for (const frame of ['top', 'browser', 'full'])
      for (const caption of [undefined, 'goold.shop']) {
        const next = withIt(p, { frame }, caption);
        expect(validate(next)).toEqual([]);
        expect(built(next).some((l) => l.kind === 'svg' && l.svgMarkup?.includes(PIXEL))).toBe(true);
      }
  });

  it('the browser has a bar with three dots and the caption becomes the address', async () => {
    const layers = built(withIt(await plan(), { frame: 'browser' }, 'goold.shop'));
    expect(layers.filter((l) => l.name === 'Dot')).toHaveLength(3);
    expect(layers.some((l) => l.kind === 'text' && l.text?.content === 'goold.shop')).toBe(true);
  });

  it('the card with text never exceeds 55% of the frame, with a big photo or cutout product', async () => {
    const p = await plan();
    const long = 'A long title that has to break into two lines inside the card';
    const detail = 'A description that is also long, wider than the card and has to be cut with an ellipsis at the end';
    for (const img of [{ ...photo, width: 1600, height: 1000 }, { ...photo, width: 400, height: 1000, transparent: true }])
      for (const frame of ['plain', 'top', 'side', 'browser', 'full'])
        for (const shape of ['cover', 'contain']) {
          // only the top one breaks the phrase into lines; in the others the caption is one line, and too long is an error
          const next = { ...withIt(p, { frame, shape, description: detail }, frame === 'top' || frame === 'side' ? long : 'Short caption'), images: { i1: img } };
          const card = built(next).find((l) => l.isGroup && l.name.startsWith('Card '))!;
          expect(card.height, `${frame} ${shape}`).toBeLessThanOrEqual(Math.round(1080 * 0.55) + 1);
        }
  });

  it('title and description of the "top" card stay within 2 lines, inside the card', async () => {
    const long = 'A long title that has to break into two lines inside the card and goes past two';
    const layers = built(withIt(await plan(), { frame: 'top', shape: 'contain', description: 'short' }, long));
    const card = layers.find((l) => l.isGroup && l.name === 'Card Image')!;
    const texts = layers.filter((l) => l.kind === 'text' && l.parentId === card.id);
    const title = texts.filter((l) => l.text!.typography.fontWeight === 600);
    expect(title.length).toBeLessThanOrEqual(2);
    expect(title.length).toBeGreaterThan(1);
    for (const t of texts) expect(Math.abs(t.base.positionX) + t.width / 2).toBeLessThanOrEqual(card.width / 2);
  });

  it('frosted glass uses the engine glass; flat white remains the default', async () => {
    const p = await plan();
    const background = (extra: object) => {
      const layers = built(withIt(p, { frame: 'top', ...extra }, 'Caption'));
      const card = layers.find((l) => l.isGroup && l.name === 'Card Image')!;
      return layers.find((l) => l.name === 'Background' && l.parentId === card.id)!;
    };
    expect(background({}).paint).toBeUndefined();
    expect(background({}).fill).not.toBe('transparent');
    expect(background({ style: 'solid' }).paint).toBeUndefined();
    const glass = background({ style: 'glass' });
    expect(glass.paint?.type).toBe('glass');
    expect(glass.paint?.glass?.blur).toBeGreaterThan(0);
  });

  it('the card entrance changes with the choice and the pace stretches the movement', async () => {
    const p = await plan();
    const grupo = (extra: object) => built(withIt(p, { frame: 'full', ...extra }, 'Caption')).find((l) => l.isGroup && l.name.startsWith('Card '))!;
    const last = (l: ReturnType<typeof grupo>, prop: 'positionX' | 'positionY') => l.keyframes[prop][1].frame - l.keyframes[prop][0].frame;
    const rise = grupo({});
    expect(rise.keyframes.positionY.length).toBeGreaterThanOrEqual(2);
    expect(rise.keyframes.positionY[0].value - rise.keyframes.positionY[1].value).toBeGreaterThan(60);
    const slides = grupo({ entrance: 'slide' });
    expect(slides.keyframes.positionX.length).toBeGreaterThanOrEqual(2);
    expect(slides.keyframes.positionX[0].value).toBeGreaterThan(slides.keyframes.positionX[1].value);
    expect(grupo({ entrance: 'grow' }).keyframes.scaleX[0].value).toBeLessThan(100);
    expect(last(grupo({ pace: 'slow' }), 'positionY')).toBeGreaterThan(last(grupo({ pace: 'fast' }), 'positionY'));
  });

  it('the phone photo enters with the device, without a second jump after landing', async () => {
    const layers = built(withIt(await plan(), { frame: 'phone', position: 'side' }));
    const device = layers.find((l) => l.kind === 'svg' && l.svgMarkup?.includes('screenBackground') === false && l.name === 'Phone')!;
    expect(device.keyframes.scaleX).toHaveLength(0);
    expect(device.keyframes.opacity[0].value).toBe(0);
    const grupo = layers.find((l) => l.isGroup && l.name === 'Card Phone')!;
    // opacity starts when the group starts rising
    expect(device.keyframes.opacity[0].frame).toBe(grupo.keyframes.positionY[0].frame);
  });

  it('side by side: photo on the left, text in up to 2 lines on the right, all inside the card', async () => {
    const p = await plan();
    const long = 'A long title that has to break into two lines inside the card and goes past two';
    const layers = built(withIt(p, { frame: 'side', shape: 'contain', description: 'A description that is also long, wider than the column and cut at the end' }, long));
    const card = layers.find((l) => l.isGroup && l.name === 'Card Image')!;
    const photo = layers.find((l) => l.kind === 'svg' && l.parentId === card.id)!;
    const texts = layers.filter((l) => l.kind === 'text' && l.parentId === card.id);
    expect(texts.length).toBeGreaterThan(1);
    expect(texts.length).toBeLessThanOrEqual(4);
    // the photo on the left and the text on its right
    expect(photo.base.positionX).toBeLessThan(0);
    for (const t of texts) {
      expect(t.base.positionX - t.width / 2).toBeGreaterThan(photo.base.positionX + photo.width / 2);
      expect(t.base.positionX + t.width / 2).toBeLessThanOrEqual(card.width / 2);
    }
    // short and wide: much wider than tall, and below the ceiling
    expect(card.width).toBeGreaterThan(card.height);
    expect(card.height).toBeLessThanOrEqual(Math.round(1080 * 0.55) + 1);
  });

  it('side by side without text shows only the photo', async () => {
    const layers = built(withIt(await plan(), { frame: 'side', shape: 'contain' }));
    const card = layers.find((l) => l.isGroup && l.name === 'Card Image')!;
    expect(layers.filter((l) => l.kind === 'text' && l.parentId === card.id)).toHaveLength(0);
    expect(layers.some((l) => l.kind === 'svg' && l.parentId === card.id && l.svgMarkup?.includes(PIXEL))).toBe(true);
  });

  it('phone beside: the text goes left and the device right, at the center height', async () => {
    const layers = built(withIt(await plan(), { frame: 'phone', position: 'side' }));
    const phone = grupo(layers, 'Card Phone');
    expect(phone.base.positionX).toBeGreaterThan(300);
    expect(phone.keyframes.positionY[1].value).toBe(0);
    const title = layers.filter((l) => l.kind === 'text' && l.text!.typography.fontSize >= 56 && !l.isGroup && l.endFrame === phone.endFrame);
    expect(title.length).toBeGreaterThan(0);
    expect(Math.max(...title.map((l) => l.base.positionX))).toBeLessThan(phone.base.positionX - phone.width / 2);
  });

  it('phone leaving the bottom: the base passes the screen and the top is below the title', async () => {
    const layers = built(withIt(await plan(), { frame: 'phone', position: 'down' }));
    const phone = grupo(layers, 'Card Phone');
    const y = phone.keyframes.positionY[1].value;
    expect(y + phone.height / 2).toBeGreaterThan(540);
    expect(y - phone.height / 2).toBeGreaterThan(-540 + 90);
  });

  it('whole phone: fits entirely on screen, under the title', async () => {
    const layers = built(withIt(await plan(), { frame: 'phone', position: 'center' }));
    const phone = grupo(layers, 'Card Phone');
    const y = phone.keyframes.positionY[1].value;
    expect(y + phone.height / 2).toBeLessThanOrEqual(540 - 70);
    expect(phone.base.positionX).toBe(0);
  });
});

describe('whole photo (cutout product)', () => {
  const bottle = { width: 400, height: 1000 };
  const area = { w: 420, h: 260 };

  it('fill keeps the area; fit adjusts the card to the photo format, with margin', () => {
    expect(photoArea(area, bottle, 'cover')).toEqual(area);
    const a = photoArea(area, bottle, 'contain');
    expect(a.h).toBeGreaterThan(a.w); // portrait photo, portrait card
    expect(a.w).toBeLessThan(area.w);
    expect(photoArea(area, undefined, 'contain')).toEqual(area);
    // wide photo takes the whole width
    expect(photoArea(area, { width: 1600, height: 400 }, 'contain').w).toBe(area.w);
  });

  it('the margin only exists when the photo fits whole', () => {
    expect(photoBox(area, 'cover', FIT_MARGIN)).toEqual({ x: 0, y: 0, w: 420, h: 260 });
    expect(photoBox(area, 'contain', FIT_MARGIN)).toEqual({ x: FIT_MARGIN, y: FIT_MARGIN, w: 420 - 2 * FIT_MARGIN, h: 260 - 2 * FIT_MARGIN });
    const svg = svgOfImage({ ...photo, width: 400, height: 1000 }, { w: 200, h: 300 }, { shape: 'contain', zoom: 100, x: 50, y: 50 }, 10, '#eee', 28);
    // the photo does not touch the card edge
    const [, x, y] = /<image[^>]* x="([\d.-]+)" y="([\d.-]+)"/.exec(svg)!.map(Number) as unknown as [string, number, number];
    expect(x).toBeGreaterThanOrEqual(28);
    expect(y).toBeGreaterThanOrEqual(28);
  });

  it('the cutout product card builds with the whole photo', async () => {
    const agent = sampleAgent(0);
    const p = await agent.writeScript(await agent.understand('finance app', { references: [] }), { duration: '15' });
    const i = p.scenes.findIndex((c) => c.template === 'phrase');
    const scenes = p.scenes.map((c, n) => (n === i && c.template === 'phrase' ? { ...c, card: { ...base, shape: 'contain', frame: 'plain' } as never } : c));
    const m = build({ ...p, scenes, images: { i1: { ...photo, width: 400, height: 1000, transparent: true } } }, r);
    if (!m.ok) throw new Error(m.errors.join());
    const card = m.layers.find((l) => l.name === 'Card Image')!;
    expect(card.height).toBeGreaterThan(card.width);
  });
});

describe('photos in the script, without AI', () => {
  const images = (n: number, extra: Partial<PlanImage> = {}) => Object.fromEntries(Array.from({ length: n }, (_, k) => [`i${k + 1}`, { ...photo, ...extra }]));
  const script = async () => {
    const agent = sampleAgent(0);
    return agent.writeScript(await agent.understand('finance app', { references: [] }), { duration: '30' });
  };
  const imageCards = (p: Plan) => p.scenes.flatMap((c, i) => (c.template === 'phrase' && c.card?.type === 'image' ? [[i, c.card] as const] : []));

  it('without photos, nothing changes', async () => {
    const p = await script();
    expect(placeImages(p)).toBe(p);
  });

  it('with photos, puts image cards on text only scenes, never the opening, at most 3', async () => {
    const p = await script();
    const loose = p.scenes.flatMap((c, i) => (i > 0 && c.template === 'phrase' && !c.card ? [i] : []));
    const next = placeImages({ ...p, images: images(6) });
    const cards = imageCards(next);
    expect(cards.length).toBe(Math.min(MAX_PHOTOS_IN_SCRIPT, loose.length));
    expect(cards.length).toBeGreaterThan(0);
    for (const [i] of cards) {
      expect(i).toBeGreaterThan(0);
      expect(loose).toContain(i);
    }
    expect(new Set(cards.map(([, c]) => (c as { file: string }).file)).size).toBe(cards.length);
    expect(validate(next)).toEqual([]);
    const m = build(next, r);
    expect(m.ok, m.ok ? '' : m.errors.join()).toBe(true);
  });

  it('a cutout product uses the plain frame and fits whole; ordinary photos rotate frames', async () => {
    const p = await script();
    const croppedList = imageCards(placeImages({ ...p, images: images(3, { transparent: true }) }));
    expect(croppedList.every(([, c]) => (c as { frame?: string; shape: string }).frame === 'plain' && (c as { shape: string }).shape === 'contain')).toBe(true);
    const common = imageCards(placeImages({ ...p, images: images(3) })).map(([, c]) => (c as { frame?: string }).frame);
    expect(new Set(common).size).toBeGreaterThan(1);
  });

  it('if the person already picked an image card, the code leaves it', async () => {
    const p = await script();
    const i = p.scenes.findIndex((c) => c.template === 'phrase');
    const isDone = { ...p, images: images(2), scenes: p.scenes.map((c, n) => (n === i && c.template === 'phrase' ? { ...c, card: base as never } : c)) };
    expect(placeImages(isDone)).toBe(isDone);
  });
});

describe('manual adjustment does not replay the scene', () => {
  it('changing the card background or adjusting a card shows the still frame, without replaying the scene', async () => {
    const agent = sampleAgent(0);
    const p = await agent.writeScript(await agent.understand('finance app', { references: [] }), { duration: '15' });
    const m = build(p, r);
    if (!m.ok) throw new Error();
    const video = { plan: p, project: m.project, layers: m.layers, scenes: m.scenes, images: new Map() };
    const still = (c: Parameters<typeof excerpt>[0]) => {
      const t = excerpt(c, video, 1);
      return t.from === t.until;
    };
    expect(still({ name: 'change_card_background', scene: 2, background: 'without' })).toBe(true);
    expect(still(undefined)).toBe(true);
    expect(still({ name: 'change_animation', scene: 2, entrance: 'typing' })).toBe(false);
  });
});
