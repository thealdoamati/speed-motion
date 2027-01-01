import { useEffect, useId, useRef, type CSSProperties, type PointerEvent } from 'react';
import { RUN, REST, SIMPLIFIED_BELOW, path, curve, board, ease } from './geometry';
import './brand.css';

interface Props {
  /** symbol side in px */
  size?: number;
  /** no animation (lists, print) */
  animated?: boolean;
  className?: string;
}

const NAME = 'Speed Motion';
const withoutAnimation = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * The Speed Motion logo. At rest only the symbol and name. On hover (or a tap), the curve tightens,
 * the symbol grows, the name disappears and a dot runs along the curve once. On leave, everything returns.
 * The logo space is fixed (`brand-slot`): the animation happens inside it and does not push the bar.
 * At small sizes the symbol loses its handles (see `SIMPLIFICADO_ABAIXO`).
 */
export function Brand({ size = 32, animated = true, className = '' }: Props) {
  const id = useId().replace(/:/g, '');
  const small = size < SIMPLIFIED_BELOW;
  const rootNode = useRef<HTMLSpanElement>(null);
  const el = useRef<{ symbol: SVGSVGElement; text: HTMLSpanElement; curve: SVGPathElement; handles: SVGElement[]; dot: SVGCircleElement } | null>(null);
  const engine = useRef({ k: 0, from: 0, target: 0, start: 0, run: -1e9, width: 0, board: 0, tap: false });

  const draw = (now: number) => {
    const m = engine.current;
    const a = el.current;
    if (!a) return;
    m.k = ease(m.from, m.target, m.start, now);
    const q = board(m.k, (now - m.run) / RUN.duration);
    a.curve.setAttribute('d', path(q.curve));
    if (!small) {
      const [h1, h2, p1, p2] = a.handles;
      h1.setAttribute('d', `M${q.curve.x0} ${q.curve.y0}H${q.curve.p1}`);
      h2.setAttribute('d', `M${q.curve.x3} ${q.curve.y3}H${q.curve.p2}`);
      p1.setAttribute('cx', String(q.curve.p1));
      p2.setAttribute('cx', String(q.curve.p2));
    }
    // changes the SVG size (not `transform: scale`), so the browser redraws the vector sharp every frame
    const side = size * q.scale;
    a.symbol.style.width = a.symbol.style.height = `${side}px`;
    a.symbol.style.top = `${(size - side) / 2}px`;
    a.text.style.width = `${m.width * q.text}px`;
    a.text.style.opacity = String(q.text * q.text);
    a.text.style.marginLeft = `calc(var(--brand-size) * 0.15 * ${q.text})`;
    a.dot.setAttribute('opacity', String(q.dot?.opacity ?? 0));
    if (q.dot) {
      a.dot.setAttribute('cx', String(q.dot.x));
      a.dot.setAttribute('cy', String(q.dot.y));
    }
    return m.k === m.target && now - m.run >= RUN.duration;
  };

  const run = () => {
    const m = engine.current;
    cancelAnimationFrame(m.board);
    const step = (now: number) => {
      if (!draw(now)) m.board = requestAnimationFrame(step);
    };
    m.board = requestAnimationFrame(step);
  };

  /** Natural width of the name, with loose text. Repeated before animating because the font may arrive later. */
  const measure = () => {
    const t = el.current?.text;
    if (!t) return;
    t.style.width = 'auto';
    engine.current.width = t.offsetWidth;
    t.style.width = '';
  };

  const ir = (target: 0 | 1) => {
    const m = engine.current;
    if (!animated || withoutAnimation() || m.target === target) return;
    if (m.k === 0) measure();
    const now = performance.now();
    m.from = m.k;
    m.target = target;
    m.start = now;
    if (target) m.run = now + RUN.delay;
    rootNode.current?.setAttribute('data-active', String(target === 1));
    run();
  };

  useEffect(() => {
    const r = rootNode.current;
    if (!r) return;
    const q = <T extends Element>(s: string) => r.querySelector<T>(`.brand-live ${s}`)!;
    el.current = {
      symbol: q('.brand-symbol'),
      text: q('.brand-text'),
      curve: q('.brand-curve'),
      handles: [...r.querySelectorAll<SVGElement>('.brand-live .brand-handle')],
      dot: q('.brand-dot'),
    };
    measure();
    const m = engine.current;
    return () => cancelAnimationFrame(m.board);
  }, []);

  const onPointer = (target: 0 | 1) => (e: PointerEvent) => {
    if (e.pointerType === 'touch') return; // on touch the click rules
    ir(target);
  };
  const cloud = (isOpen: boolean) => `url(#${id}${isOpen ? 'a' : 'b'})`;
  const c0 = curve(REST);

  const symbol = (vivid: boolean) => (
    <span className="brand-box">
    <svg className="brand-symbol" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${id}${vivid ? 'a' : 'b'}`} gradientUnits="userSpaceOnUse" x1="22" y1="78" x2="78" y2="22">
          <stop offset="0" style={{ stopColor: 'var(--ai-1)' }} />
          <stop offset=".5" style={{ stopColor: 'var(--ai-2)' }} />
          <stop offset="1" style={{ stopColor: 'var(--ai-3)' }} />
        </linearGradient>
      </defs>
      <rect width="100" height="100" rx="26" style={{ fill: 'var(--brand-square)' }} />
      <rect x=".5" y=".5" width="99" height="99" rx="25.5" fill="none" style={{ stroke: 'var(--brand-border)' }} />
      {!small && (
        <>
          <path className="brand-handle" d={`M${c0.x0} ${c0.y0}H${c0.p1}`} strokeWidth="5" strokeLinecap="round" strokeOpacity=".55" style={{ stroke: 'var(--ai-1)' }} />
          <path className="brand-handle" d={`M${c0.x3} ${c0.y3}H${c0.p2}`} strokeWidth="5" strokeLinecap="round" strokeOpacity=".55" style={{ stroke: 'var(--ai-3)' }} />
        </>
      )}
      <path className="brand-curve" d={path(c0)} fill="none" stroke={cloud(vivid)} strokeWidth={small ? 19 : 15} strokeLinecap="round" />
      {!small && (
        <>
          <circle className="brand-handle" cx={c0.p1} cy={c0.y0} r="6.5" style={{ fill: 'var(--ai-1)' }} />
          <circle className="brand-handle" cx={c0.p2} cy={c0.y3} r="6.5" style={{ fill: 'var(--ai-3)' }} />
        </>
      )}
      {vivid && <circle className="brand-dot" r="6" opacity="0" style={{ fill: 'var(--brand-dot)' }} />}
    </svg>
    </span>
  );

  return (
    <span
      ref={rootNode}
      className={`brand ${className}`.trim()}
      style={{ '--brand-size': `${size}px` } as CSSProperties}
      role="img"
      aria-label={NAME}
      data-active="false"
      onPointerEnter={onPointer(1)}
      onPointerLeave={onPointer(0)}
      onPointerDown={(e) => (engine.current.tap = e.pointerType === 'touch')}
      onClick={() => engine.current.tap && ir(engine.current.target ? 0 : 1)}
    >
      <span className="brand-slot" aria-hidden="true">
        {symbol(false)}
        <span className="brand-text">
          <span className="brand-name">{NAME}</span>
        </span>
      </span>
      <span className="brand-live" aria-hidden="true">
        {symbol(true)}
        <span className="brand-text">
          <span className="brand-name">{NAME}</span>
        </span>
      </span>
    </span>
  );
}
