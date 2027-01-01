import { describe, expect, it } from 'vitest';
import { check } from '../video/check';
import { text } from '../video/pieces';
import { notification, activity, button, inRow, list, metric, textAfterCard, ICON_FONT, type ComponentPiece, type Theme } from '../video/components';

const theme: Theme = {
  text: '#111111', softText: '#666666', primary: '#23550B', onPrimary: '#FFFFFF', accent: '#8343D6',
  softAccent: '#EEE3FF', softSuccess: '#DCF2EA', surface: '#FFFFFF', border: '#D8DAE5', background: '#F4F6FA',
  title: 'Titulo', body: 'Body', mono: 'Mono',
};
const measure = (s: string, size: number) => s.length * size * 0.55;
const where = { theme, measure, from: 0, until: 60 };

const all = (): ComponentPiece[] => [
  button('Book assessment', { ...where, icon: 'arrow_forward' }),
  notification({ ...where, icon: 'notifications', title: 'Critical alert', detail: 'Slow checkout', time: '14:02' }),
  metric({ ...where, label: 'Invoice', value: '$1.2M', change: 'rising', bars: [3, 5, 8] }),
  activity({ ...where, title: 'Checkout', status: 'Resolved', items: [{ time: '14:02', text: 'Alert' }, { time: '14:31', text: 'Back to normal' }] }),
  list({ ...where, items: [{ icon: 'terminal', name: 'Deploys', support: 'in code' }] }),
];

describe('ready components', () => {
  it('each is a group with its parts inside', () => {
    for (const c of all()) {
      expect(c.grupo.isGroup).toBe(true);
      expect(c.parts.length).toBeGreaterThan(1);
      expect(c.parts.every((p) => p.parentId === c.grupo.id)).toBe(true);
    }
  });

  it('no text or icon leaves the component', () => {
    for (const c of all()) {
      for (const p of c.parts.filter((l) => l.kind === 'text')) {
        const width = p.text!.typography.fontFamily === ICON_FONT ? p.width - 8 : measure(p.text!.content, p.text!.typography.fontSize);
        expect(Math.abs(p.base.positionX) + width / 2, `${c.grupo.name}: ${p.name}`).toBeLessThanOrEqual(c.w / 2);
        expect(Math.abs(p.base.positionY), `${c.grupo.name}: ${p.name}`).toBeLessThan(c.h / 2);
      }
    }
  });

  it('uses only theme colors', () => {
    const allowed = new Set(Object.values(theme));
    for (const c of all())
      for (const p of c.parts) {
        expect(allowed.has(p.fill), `${p.name} ${p.fill}`).toBe(true);
        if (p.stroke) expect(allowed.has(p.stroke)).toBe(true);
      }
  });
});

describe('text first, card after', () => {
  const title = () => text('A team that ships.', { from: 0, until: 90, size: 76, color: '#111111' }, measure);
  const build = () => {
    const t = title();
    const card = list({ ...where, until: 90, k: 2, items: [{ icon: 'terminal', name: 'Deploys', support: 'in code' }] });
    textAfterCard([t], card, { em: 40, titleHeight: 76 });
    return { t, card, layers: [t, card.grupo, ...card.parts] };
  };
  const screen = { width: 1920, height: 1080 };

  it('the text sits alone in the center and only then the card enters', () => {
    const { t, card } = build();
    expect(t.base.positionY).toBe(0);
    expect(card.parts.every((p) => p.startFrame === 40)).toBe(true);
  });

  it('at the end both are stacked, centered and without overlap', () => {
    const { layers } = build();
    expect(check(layers, 89, screen)).toEqual([]);
  });

  it('the row has the same gap and is centered', () => {
    const [a, b] = inRow([button('One', where), button('Two names', where)], 40);
    const leftA = a.grupo.base.positionX - a.w / 2;
    const rightB = b.grupo.base.positionX + b.w / 2;
    expect(leftA).toBeCloseTo(-rightB);
    expect(b.grupo.base.positionX - b.w / 2 - (a.grupo.base.positionX + a.w / 2)).toBeCloseTo(40);
  });
});

describe('check: what gives an AI look is refused', () => {
  const screen = { width: 1920, height: 1080 };
  const written = (size: number, x = 0) => text('less', { from: 0, until: 60, x, size, color: '#111111' }, measure);
  const card = (x = 0, y = 0) => notification({ ...where, x, y, k: 2, icon: 'dns', title: 'DNS', detail: 'No owner' });
  const problems = (...layers: Parameters<typeof check>[0]) => check(layers, 30, screen).join(' | ');

  it('giant or unreadable text', () => {
    expect(problems(written(430))).toContain('the maximum is');
    expect(problems(written(14))).toContain('too small to read');
  });

  it('card tilted, faded, cut by the edge or over the text', () => {
    const crooked = card();
    crooked.grupo.base.rotation = 4;
    expect(problems(crooked.grupo, ...crooked.parts)).toContain('tilted');
    const erased = card();
    erased.parts.forEach((p) => (p.base.opacity = 50));
    expect(problems(erased.grupo, ...erased.parts)).toContain('faded');
    const outside = card(800);
    expect(problems(outside.grupo, ...outside.parts)).toContain('edge');
    const onTop = card();
    expect(problems(written(60), onTop.grupo, ...onTop.parts)).toContain('on top of');
  });

  it('a clean frame passes', () => {
    const c = card(0, 150);
    expect(check([written(76), c.grupo, ...c.parts], 30, screen)).toEqual([]);
  });
});
