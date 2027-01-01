import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Brand } from '../components/brand/Brand';
import { TIGHT, RUN, GROWTH, REST, curve, point, board } from '../components/brand/geometry';

describe('logo geometry', () => {
  it('the handles at rest and tightened leave the ends at the right fraction of the width', () => {
    const a = curve(REST);
    expect(a.p1).toBeCloseTo(22 + 0.52 * 56, 5);
    expect(a.p2).toBeCloseTo(78 - 0.52 * 56, 5);
    expect(curve(TIGHT).p1).toBeGreaterThan(a.p1);
  });

  it('the dot only exists during the run, going from one end to the other', () => {
    const c = curve(TIGHT);
    expect(board(1, 0).dot).toBeNull();
    expect(board(1, 1).dot).toBeNull();
    expect(board(1, -3).dot).toBeNull();
    const middle = board(1, 0.5).dot!;
    expect(middle.opacity).toBe(1);
    const [x, y] = point(c, 0.001);
    expect(x).toBeCloseTo(22, 0);
    expect(y).toBeCloseTo(78, 0);
    expect(board(1, 0.999).dot!.x).toBeCloseTo(78, 0);
  });

  it('at rest the logo is the whole symbol and text; active, the symbol grows and the text disappears', () => {
    expect(board(0, 0)).toMatchObject({ scale: 1, text: 1, dot: null });
    expect(board(1, 0)).toMatchObject({ scale: GROWTH, text: 0 });
  });
});

const reducedMotion = (shrink: boolean) => {
  window.matchMedia = ((q: string) => ({ matches: shrink, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
};

describe('<Brand>', () => {
  let nameWidth = 120;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(() => nameWidth);
    reducedMotion(false);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const vivid = (rootNode: HTMLElement) => ({
    text: rootNode.querySelector<HTMLElement>('.brand-live .brand-text')!,
    dot: rootNode.querySelector<SVGCircleElement>('.brand-live .brand-dot')!,
    h1: rootNode.querySelector<SVGPathElement>('.brand-live path.brand-handle')!,
    symbol: rootNode.querySelector<SVGElement>('.brand-live .brand-symbol') as unknown as HTMLElement,
  });
  const step = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
  const pass = (el: Element, type: 'pointerenter' | 'pointerleave') => (type === 'pointerenter' ? fireEvent.pointerEnter(el) : fireEvent.pointerLeave(el));

  it('still: name and symbol showing, no dot', () => {
    const { container } = render(<Brand />);
    const rootNode = container.querySelector<HTMLElement>('.brand')!;
    expect(rootNode).toHaveAttribute('aria-label', 'Speed Motion');
    expect(vivid(rootNode).dot.getAttribute('opacity')).toBe('0');
    expect(rootNode.querySelector('.brand-slot')).toHaveAttribute('aria-hidden', 'true');
    expect(rootNode.getAttribute('data-active')).toBe('false');
  });

  it('on hover: the curve tightens, the symbol grows, the text disappears and the dot runs once', () => {
    const { container } = render(<Brand />);
    const rootNode = container.querySelector<HTMLElement>('.brand')!;
    const a = vivid(rootNode);
    const handleBefore = a.h1.getAttribute('d');
    pass(rootNode, 'pointerenter');
    expect(rootNode.getAttribute('data-active')).toBe('true');

    const views: number[] = [];
    for (let t = 0; t < 1400; t += 16) {
      step(16);
      views.push(Number(a.dot.getAttribute('opacity')));
    }
    expect(Math.max(...views)).toBe(1);
    expect(views.at(-1)).toBe(0);
    const wentUp = views.findIndex((v) => v > 0);
    const wentDown = views.length - 1 - [...views].reverse().findIndex((v) => v > 0);
    expect(views.slice(wentUp, wentDown + 1).every((v) => v > 0)).toBe(true); // a single run, no repeat

    expect(a.h1.getAttribute('d')).not.toBe(handleBefore);
    expect(a.text.style.width).toBe('0px');
    expect(a.symbol.style.width).toBe(`${32 * GROWTH}px`);
    expect(a.symbol.style.transform).toBe(''); // no scale: the vector is redrawn, not stretched
  });

  it('leaving the mouse everything returns', () => {
    const { container } = render(<Brand />);
    const rootNode = container.querySelector<HTMLElement>('.brand')!;
    const a = vivid(rootNode);
    pass(rootNode, 'pointerenter');
    step(1500);
    pass(rootNode, 'pointerleave');
    step(1500);
    expect(a.text.style.width).toBe('120px');
    expect(a.symbol.style.width).toBe('32px');
    expect(a.dot.getAttribute('opacity')).toBe('0');
    expect(rootNode.getAttribute('data-active')).toBe('false');
  });

  it('the logo space does not change: only the top layer moves', () => {
    const { container } = render(<Brand />);
    const rootNode = container.querySelector<HTMLElement>('.brand')!;
    const reserve = rootNode.querySelector<HTMLElement>('.brand-slot')!;
    const before = [rootNode.getAttribute('style'), reserve.innerHTML];
    pass(rootNode, 'pointerenter');
    step(1500);
    expect([rootNode.getAttribute('style'), reserve.innerHTML]).toEqual(before);
  });

  it('a tap toggles the animation by click, but a mouse click does not (hover rules)', () => {
    const { container } = render(<Brand />);
    const rootNode = container.querySelector<HTMLElement>('.brand')!;
    const type = (pointerType: string) => fireEvent(rootNode, Object.assign(new Event('pointerdown', { bubbles: true }), { pointerType }));
    type('mouse');
    fireEvent.click(rootNode);
    expect(rootNode.getAttribute('data-active')).toBe('false');
    type('touch');
    fireEvent.click(rootNode);
    expect(rootNode.getAttribute('data-active')).toBe('true');
    type('touch');
    fireEvent.click(rootNode);
    expect(rootNode.getAttribute('data-active')).toBe('false');
  });

  it('with "reduce motion" on, nothing animates', () => {
    reducedMotion(true);
    const { container } = render(<Brand />);
    const rootNode = container.querySelector<HTMLElement>('.brand')!;
    pass(rootNode, 'pointerenter');
    fireEvent(rootNode, Object.assign(new Event('pointerdown', { bubbles: true }), { pointerType: 'touch' }));
    fireEvent.click(rootNode);
    step(1500);
    expect(rootNode.getAttribute('data-active')).toBe('false');
    expect(vivid(rootNode).dot.getAttribute('opacity')).toBe('0');
  });

  it('with animated={false} nothing animates', () => {
    const { container } = render(<Brand animated={false} />);
    const rootNode = container.querySelector<HTMLElement>('.brand')!;
    pass(rootNode, 'pointerenter');
    step(1500);
    expect(rootNode.getAttribute('data-active')).toBe('false');
  });

  it('small (favicon, tabs): no handles and a thicker stroke', () => {
    const big = render(<Brand size={40} />).container;
    const small = render(<Brand size={24} />).container;
    expect(big.querySelectorAll('.brand-live .brand-handle')).toHaveLength(4);
    expect(small.querySelectorAll('.brand-live .brand-handle')).toHaveLength(0);
    expect(small.querySelector('.brand-curve')!.getAttribute('stroke-width')).toBe('19');
    expect(big.querySelector('.brand-curve')!.getAttribute('stroke-width')).toBe('15');
  });

  it('the dot run lasts the agreed time', () => {
    expect(RUN.duration).toBeGreaterThan(400);
  });
});
