import type { Layer, MaskPoint, VectorGradient, VectorPath, VectorShape } from '../types/motion';
import { parseColor } from './color';

/**
 * Vector shapes: reads an SVG in parts (cubic bezier paths) and draws each part.
 * What cannot be reproduced faithfully produces a reason, and nothing is separated.
 */

export const MAX_PARTS = 120;

// ---------- matriz 2D [a b c d e f] ----------

type Matrix = [number, number, number, number, number, number];
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];

function parseTransform(value: string | null): Matrix {
  let m = IDENTITY;
  for (const [, name, args] of (value ?? '').matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const v = args.split(/[\s,]+/).filter(Boolean).map(Number);
    const rad = ((v[0] ?? 0) * Math.PI) / 180;
    let t: Matrix = IDENTITY;
    if (name === 'matrix' && v.length === 6) t = v as Matrix;
    else if (name === 'translate') t = [1, 0, 0, 1, v[0] ?? 0, v[1] ?? 0];
    else if (name === 'scale') t = [v[0] ?? 1, 0, 0, v[1] ?? v[0] ?? 1, 0, 0];
    else if (name === 'rotate') {
      const [, cx = 0, cy = 0] = v;
      t = multiply([1, 0, 0, 1, cx, cy], multiply([Math.cos(rad), Math.sin(rad), -Math.sin(rad), Math.cos(rad), 0, 0], [1, 0, 0, 1, -cx, -cy]));
    } else if (name === 'skewX') t = [1, 0, Math.tan(rad), 1, 0, 0];
    else if (name === 'skewY') t = [1, Math.tan(rad), 0, 1, 0, 0];
    m = multiply(m, t);
  }
  return m;
}

function transformPoint(m: Matrix, p: MaskPoint): MaskPoint {
  const dx = (x: number, y: number) => m[0] * x + m[2] * y;
  const dy = (x: number, y: number) => m[1] * x + m[3] * y;
  return {
    x: dx(p.x, p.y) + m[4],
    y: dy(p.x, p.y) + m[5],
    inX: dx(p.inX, p.inY),
    inY: dy(p.inX, p.inY),
    outX: dx(p.outX, p.outY),
    outY: dy(p.outX, p.outY),
  };
}

// ---------- `d` attribute ----------

const point = (x: number, y: number): MaskPoint => ({ x, y, inX: 0, inY: 0, outX: 0, outY: 0 });

/** SVG arc → cubic bezier pieces [c1x, c1y, c2x, c2y, x, y]. */
function arcToCubics(x1: number, y1: number, rx: number, ry: number, deg: number, large: number, sweep: number, x2: number, y2: number): number[][] {
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  if (!rx || !ry || (x1 === x2 && y1 === y2)) return [[x1, y1, x2, y2, x2, y2]];
  const phi = (deg * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const px = (cos * (x1 - x2)) / 2 + (sin * (y1 - y2)) / 2;
  const py = (-sin * (x1 - x2)) / 2 + (cos * (y1 - y2)) / 2;
  const lambda = (px * px) / (rx * rx) + (py * py) / (ry * ry);
  if (lambda > 1) {
    rx *= Math.sqrt(lambda);
    ry *= Math.sqrt(lambda);
  }
  const num = rx * rx * ry * ry - rx * rx * py * py - ry * ry * px * px;
  const den = rx * rx * py * py + ry * ry * px * px;
  const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / den));
  const cxp = (k * rx * py) / ry;
  const cyp = (-k * ry * px) / rx;
  const cx = cos * cxp - sin * cyp + (x1 + x2) / 2;
  const cy = sin * cxp + cos * cyp + (y1 + y2) / 2;
  const angle = (ux: number, uy: number) => Math.atan2(uy, ux);
  const start = angle((px - cxp) / rx, (py - cyp) / ry);
  let delta = angle((-px - cxp) / rx, (-py - cyp) / ry) - start;
  if (!sweep && delta > 0) delta -= 2 * Math.PI;
  if (sweep && delta < 0) delta += 2 * Math.PI;
  const n = Math.max(1, Math.ceil(Math.abs(delta) / (Math.PI / 2) - 1e-9));
  const step = delta / n;
  const t = (4 / 3) * Math.tan(step / 4);
  const at = (a: number) => {
    const ex = rx * Math.cos(a);
    const ey = ry * Math.sin(a);
    const tx = -rx * Math.sin(a);
    const ty = ry * Math.cos(a);
    return {
      x: cx + cos * ex - sin * ey,
      y: cy + sin * ex + cos * ey,
      dx: cos * tx - sin * ty,
      dy: sin * tx + cos * ty,
    };
  };
  return Array.from({ length: n }, (_, i) => {
    const a = at(start + i * step);
    const b = at(start + (i + 1) * step);
    const end = i === n - 1 ? [x2, y2] : [b.x, b.y];
    return [a.x + t * a.dx, a.y + t * a.dy, b.x - t * b.dx, b.y - t * b.dy, end[0], end[1]];
  });
}

export function readPath(d: string): VectorPath[] {
  const paths: VectorPath[] = [];
  let i = 0;
  const skip = () => {
    while (/[\s,]/.test(d[i] ?? '')) i++;
  };
  const num = (): number => {
    skip();
    const m = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(d.slice(i));
    if (!m) throw new Error('invalid path');
    i += m[0].length;
    return Number(m[0]);
  };
  // arc flags may come glued together ("0 01 10 10")
  const flag = (): number => {
    skip();
    return d[i++] === '1' ? 1 : 0;
  };

  let current: VectorPath | null = null;
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  let cmd = '';
  let lastCubic: [number, number] | null = null;
  let lastQuad: [number, number] | null = null;

  const open = () => {
    if (!current) {
      current = { points: [point(x, y)], closed: false };
      paths.push(current);
    }
    return current;
  };
  const cubic = (c1x: number, c1y: number, c2x: number, c2y: number, ex: number, ey: number) => {
    const path = open();
    const from = path.points[path.points.length - 1];
    from.outX = c1x - from.x;
    from.outY = c1y - from.y;
    path.points.push({ ...point(ex, ey), inX: c2x - ex, inY: c2y - ey });
    x = ex;
    y = ey;
  };
  const line = (ex: number, ey: number) => {
    open().points.push(point(ex, ey));
    x = ex;
    y = ey;
  };

  for (skip(); i < d.length; skip()) {
    if (/[a-zA-Z]/.test(d[i])) cmd = d[i++];
    else if (!cmd) throw new Error('invalid path');
    const c = cmd.toUpperCase();
    const rel = cmd !== c;
    const ox = rel ? x : 0;
    const oy = rel ? y : 0;
    const smoothCubic: [number, number] | null = lastCubic;
    const smoothQuad: [number, number] | null = lastQuad;
    lastCubic = null;
    lastQuad = null;

    if (c === 'M') {
      x = num() + ox;
      y = num() + oy;
      startX = x;
      startY = y;
      current = null;
      open();
      cmd = rel ? 'l' : 'L'; // following pairs are lines
    } else if (c === 'L') line(num() + ox, num() + oy);
    else if (c === 'H') line(num() + ox, y);
    else if (c === 'V') line(x, num() + oy);
    else if (c === 'C') {
      const a = [num() + ox, num() + oy, num() + ox, num() + oy, num() + ox, num() + oy] as const;
      lastCubic = [a[2], a[3]];
      cubic(...a);
    } else if (c === 'S') {
      const c1: [number, number] = smoothCubic ? [2 * x - smoothCubic[0], 2 * y - smoothCubic[1]] : [x, y];
      const a = [num() + ox, num() + oy, num() + ox, num() + oy] as const;
      lastCubic = [a[0], a[1]];
      cubic(c1[0], c1[1], ...a);
    } else if (c === 'Q' || c === 'T') {
      const q: [number, number] =
        c === 'Q' ? [num() + ox, num() + oy] : smoothQuad ? [2 * x - smoothQuad[0], 2 * y - smoothQuad[1]] : [x, y];
      const ex = num() + ox;
      const ey = num() + oy;
      lastQuad = q;
      cubic(x + (2 / 3) * (q[0] - x), y + (2 / 3) * (q[1] - y), ex + (2 / 3) * (q[0] - ex), ey + (2 / 3) * (q[1] - ey), ex, ey);
    } else if (c === 'A') {
      const rx = num();
      const ry = num();
      const deg = num();
      const large = flag();
      const sweep = flag();
      const ex = num() + ox;
      const ey = num() + oy;
      for (const a of arcToCubics(x, y, rx, ry, deg, large, sweep, ex, ey)) {
        cubic(a[0], a[1], a[2], a[3], a[4], a[5]);
      }
    } else if (c === 'Z') {
      const path = current as VectorPath | null;
      if (path) {
        path.closed = true;
        const first = path.points[0];
        const last = path.points[path.points.length - 1];
        // the last point repeats the first: join the two
        if (path.points.length > 1 && Math.abs(last.x - first.x) < 1e-6 && Math.abs(last.y - first.y) < 1e-6) {
          first.inX = last.inX;
          first.inY = last.inY;
          path.points.pop();
        }
      }
      current = null;
      x = startX;
      y = startY;
      cmd = '';
    } else throw new Error('invalid path');
  }
  return paths.filter((p) => p.points.length > 1);
}

// ---------- style ----------

const NAMED: Record<string, string> = {
  black: '#000000', white: '#ffffff', red: '#ff0000', green: '#008000', blue: '#0000ff', yellow: '#ffff00',
  gray: '#808080', grey: '#808080', orange: '#ffa500', purple: '#800080', pink: '#ffc0cb', navy: '#000080',
  silver: '#c0c0c0', lime: '#00ff00', teal: '#008080', maroon: '#800000', aqua: '#00ffff', cyan: '#00ffff',
};

const hex2 = (n: number) => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, '0');

/** SVG color + opacity → "#rrggbb" or "#rrggbbaa". */
function toHex(color: string, opacity = 1): string {
  const named = color.trim().toLowerCase();
  if (named === 'none' || named === 'transparent') return 'transparent';
  const value = named === 'currentcolor' ? '#000000' : NAMED[named] ?? named;
  if (!/^(#|rgb)/.test(value)) throw new Error(`color not recognized (${color})`);
  const [r, g, b, a] = parseColor(value);
  const alpha = a * opacity;
  return `#${hex2(r)}${hex2(g)}${hex2(b)}${alpha < 0.999 ? hex2(alpha * 255) : ''}`;
}

const PROPS = [
  'fill', 'stroke', 'stroke-width', 'fill-rule', 'fill-opacity', 'stroke-opacity', 'stroke-linecap',
  'stroke-linejoin', 'stroke-miterlimit', 'stroke-dasharray', 'visibility', 'color',
] as const;
const LOCAL_PROPS = ['opacity', 'display', 'filter', 'mask', 'clip-path', 'mix-blend-mode'] as const;
type Style = Record<string, string>;

const declarations = (text: string): Style =>
  Object.fromEntries(
    text
      .split(';')
      .map((d) => d.split(':').map((s) => s.trim()))
      .filter((d) => d.length === 2 && d[0])
      .map(([k, v]) => [k.toLowerCase(), v.replace(/\s*!important$/, '')]),
  );

/** Simple <style> rules (tag, .class, #id), like the ones Illustrator and Figma export. */
function readRules(root: Element): { selector: string; style: Style }[] {
  const css = [...root.getElementsByTagName('style')].map((s) => s.textContent ?? '').join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
  const rules: { selector: string; style: Style }[] = [];
  for (const [, selectors, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    for (const selector of selectors.split(',').map((s) => s.trim())) {
      if (!/^(\.|#)?[\w-]+$/.test(selector)) throw new Error('complex styles (CSS)');
      rules.push({ selector, style: declarations(body) });
    }
  }
  const weight = (s: string) => (s[0] === '#' ? 2 : s[0] === '.' ? 1 : 0);
  return rules.sort((a, b) => weight(a.selector) - weight(b.selector));
}

function ownStyle(el: Element, rules: { selector: string; style: Style }[]): Style {
  const style: Style = {};
  for (const key of [...PROPS, ...LOCAL_PROPS]) {
    const v = el.getAttribute(key);
    if (v != null) style[key] = v;
  }
  const classList = (el.getAttribute('class') ?? '').split(/\s+/);
  for (const rule of rules) {
    const name = rule.selector.slice(1);
    const match =
      rule.selector[0] === '.' ? classList.includes(name) : rule.selector[0] === '#' ? el.id === name : el.localName === rule.selector;
    if (match) Object.assign(style, rule.style);
  }
  return Object.assign(style, declarations(el.getAttribute('style') ?? ''));
}

// ---------- gradient ----------

const refId = (value: string) => /url\(\s*['"]?#([^'")]+)['"]?\s*\)/.exec(value)?.[1];

function number(value: string | null | undefined, fallback: number): number {
  if (value == null || value === '') return fallback;
  const n = parseFloat(value);
  return value.trim().endsWith('%') ? n / 100 : n;
}

function readGradient(
  id: string,
  byId: Map<string, Element>,
  rules: { selector: string; style: Style }[],
  opacity: number,
  matrix: Matrix,
  box: [number, number, number, number],
): VectorGradient {
  const chain: Element[] = [];
  for (let el = byId.get(id); el && chain.length < 5; ) {
    chain.push(el);
    const href = el.getAttribute('href') ?? el.getAttribute('xlink:href');
    el = href?.startsWith('#') ? byId.get(href.slice(1)) : undefined;
  }
  const first = chain[0];
  if (!first || !['linearGradient', 'radialGradient'].includes(first.localName)) throw new Error('pattern fill (texture)');
  const attr = (name: string) => chain.find((e) => e.hasAttribute(name))?.getAttribute(name);
  const stopsFrom = chain.find((e) => e.getElementsByTagName('stop').length > 0);
  if (!stopsFrom) throw new Error('a gradient with no colors');
  const stops = [...stopsFrom.getElementsByTagName('stop')].map((s) => {
    const st = { ...Object.fromEntries(['stop-color', 'stop-opacity'].map((k) => [k, s.getAttribute(k) ?? ''])), ...ownStyle(s, rules), ...declarations(s.getAttribute('style') ?? '') };
    return {
      pos: Math.max(0, Math.min(1, number(s.getAttribute('offset'), 0))),
      color: toHex(st['stop-color'] || '#000000', number(st['stop-opacity'], 1) * opacity),
    };
  });
  const type = first.localName === 'linearGradient' ? 'linear' : 'radial';
  const objectUnits = attr('gradientUnits') !== 'userSpaceOnUse';
  let m = matrix;
  if (objectUnits) m = multiply(m, [box[2] - box[0] || 1, 0, 0, box[3] - box[1] || 1, box[0], box[1]]);
  m = multiply(m, parseTransform(attr('gradientTransform') ?? null));
  const cx = number(attr('cx'), 0.5);
  const cy = number(attr('cy'), 0.5);
  const coords =
    type === 'linear'
      ? [number(attr('x1'), 0), number(attr('y1'), 0), number(attr('x2'), 1), number(attr('y2'), 0)]
      : [number(attr('fx'), cx), number(attr('fy'), cy), cx, cy, number(attr('r'), 0.5)];
  return { type, coords, matrix: m, stops };
}

// ---------- elements ----------

const KAPPA = 0.5522847498307936;

function ellipsePath(cx: number, cy: number, rx: number, ry: number): VectorPath {
  const hx = rx * KAPPA;
  const hy = ry * KAPPA;
  return {
    closed: true,
    points: [
      { x: cx + rx, y: cy, inX: 0, inY: -hy, outX: 0, outY: hy },
      { x: cx, y: cy + ry, inX: hx, inY: 0, outX: -hx, outY: 0 },
      { x: cx - rx, y: cy, inX: 0, inY: hy, outX: 0, outY: -hy },
      { x: cx, y: cy - ry, inX: -hx, inY: 0, outX: hx, outY: 0 },
    ],
  };
}

function elementPaths(el: Element): VectorPath[] {
  const n = (name: string) => number(el.getAttribute(name), 0);
  switch (el.localName) {
    case 'path':
      return readPath(el.getAttribute('d') ?? '');
    case 'rect': {
      const [x, y, w, h] = [n('x'), n('y'), n('width'), n('height')];
      if (w <= 0 || h <= 0) return [];
      const rawX = el.getAttribute('rx') ?? el.getAttribute('ry');
      const rx = Math.min(number(rawX, 0), w / 2);
      const ry = Math.min(number(el.getAttribute('ry') ?? rawX, 0), h / 2);
      if (!rx || !ry) return readPath(`M${x} ${y}h${w}v${h}h${-w}z`);
      return readPath(
        `M${x + rx} ${y}h${w - 2 * rx}a${rx} ${ry} 0 0 1 ${rx} ${ry}v${h - 2 * ry}a${rx} ${ry} 0 0 1 ${-rx} ${ry}` +
          `h${2 * rx - w}a${rx} ${ry} 0 0 1 ${-rx} ${-ry}v${2 * ry - h}a${rx} ${ry} 0 0 1 ${rx} ${-ry}z`,
      );
    }
    case 'circle':
      return n('r') > 0 ? [ellipsePath(n('cx'), n('cy'), n('r'), n('r'))] : [];
    case 'ellipse':
      return n('rx') > 0 && n('ry') > 0 ? [ellipsePath(n('cx'), n('cy'), n('rx'), n('ry'))] : [];
    case 'line':
      return readPath(`M${n('x1')} ${n('y1')}L${n('x2')} ${n('y2')}`);
    case 'polyline':
    case 'polygon': {
      const pts = (el.getAttribute('points') ?? '').trim();
      return pts ? readPath(`M${pts}${el.localName === 'polygon' ? 'z' : ''}`) : [];
    }
    default:
      return [];
  }
}

/** Box [x0, y0, x1, y1] of points and handles (never smaller than the curve). */
function bounds(paths: VectorPath[]): [number, number, number, number] {
  const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const path of paths) {
    const pts = path.points;
    pts.forEach((p, i) => {
      // handles at the ends of an open path are not drawn
      const useIn = path.closed || i > 0;
      const useOut = path.closed || i < pts.length - 1;
      for (const [x, y] of [
        [p.x, p.y],
        useIn ? [p.x + p.inX, p.y + p.inY] : [p.x, p.y],
        useOut ? [p.x + p.outX, p.y + p.outY] : [p.x, p.y],
      ]) {
        box[0] = Math.min(box[0], x);
        box[1] = Math.min(box[1], y);
        box[2] = Math.max(box[2], x);
        box[3] = Math.max(box[3], y);
      }
    });
  }
  return box;
}

/** Joins contours whose boxes overlap (holes); loose ones become separate parts. */
function groupContours(paths: VectorPath[], pad: number): VectorPath[][] {
  let groups = paths.map((p) => ({ paths: [p], box: bounds([p]) }));
  const touches = (a: number[], b: number[]) =>
    a[0] - pad < b[2] + pad && b[0] - pad < a[2] + pad && a[1] - pad < b[3] + pad && b[1] - pad < a[3] + pad;
  for (let merged = true; merged; ) {
    merged = false;
    for (let i = 0; i < groups.length && !merged; i++) {
      for (let j = i + 1; j < groups.length && !merged; j++) {
        if (!touches(groups[i].box, groups[j].box)) continue;
        const all = [...groups[i].paths, ...groups[j].paths];
        groups = [...groups.slice(0, i), { paths: all, box: bounds(all) }, ...groups.slice(i + 1, j), ...groups.slice(j + 1)];
        merged = true;
      }
    }
  }
  return groups.map((g) => g.paths);
}

export interface SvgPart extends VectorShape {
  name: string;
  fill: string;
  stroke?: string;
  strokeWidth: number;
}

export interface ParsedSvg {
  viewBox: [number, number, number, number];
  /** in file order (the last one is drawn on top) */
  parts: SvgPart[];
  /** filled when it cannot be separated */
  reason?: string;
}

const IGNORED = new Set(['defs', 'style', 'title', 'desc', 'metadata', 'linearGradient', 'radialGradient', 'clipPath', 'mask', 'filter', 'pattern', 'symbol', 'marker', 'namedview']);
const DRAWABLE = new Set(['path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon']);
const BLOCKED: Record<string, string> = { image: 'an image inside', text: 'text (convert it to curves)', foreignObject: 'HTML content', use: 'repeated elements (<use>)', svg: 'an SVG inside another' };

export function readSvg(markup: string): ParsedSvg {
  const empty: ParsedSvg = { viewBox: [0, 0, 0, 0], parts: [] };
  try {
    const doc = new DOMParser().parseFromString(markup, 'image/svg+xml');
    const root = doc.documentElement;
    if (root.localName !== 'svg') throw new Error('a file that is not a valid SVG');
    const vb = (root.getAttribute('viewBox') ?? '').split(/[\s,]+/).filter(Boolean).map(Number);
    const viewBox: ParsedSvg['viewBox'] =
      vb.length === 4 ? (vb as ParsedSvg['viewBox']) : [0, 0, number(root.getAttribute('width'), 0), number(root.getAttribute('height'), 0)];
    if (!(viewBox[2] > 0 && viewBox[3] > 0)) throw new Error('an undefined size (no viewBox)');
    const rules = readRules(root);
    const byId = new Map([...root.getElementsByTagName('*')].filter((e) => e.id).map((e) => [e.id, e]));
    const parts: SvgPart[] = [];

    /** Figma wraps everything in a clip the size of the screen, which changes nothing. */
    const harmlessClip = (id: string | undefined) => {
      const clip = id ? byId.get(id) : undefined;
      const shapes = clip ? [...clip.children] : [];
      if (shapes.length !== 1 || shapes[0].localName !== 'rect') return false;
      const b = bounds(elementPaths(shapes[0]).map((p) => ({ ...p, points: p.points.map((q) => transformPoint(parseTransform(shapes[0].getAttribute('transform')), q)) })));
      return b[0] <= viewBox[0] + 0.5 && b[1] <= viewBox[1] + 0.5 && b[2] >= viewBox[0] + viewBox[2] - 0.5 && b[3] >= viewBox[1] + viewBox[3] - 0.5;
    };

    const walk = (el: Element, matrix: Matrix, inherited: Style, opacity: number, label: string) => {
      const tag = el.localName;
      if (IGNORED.has(tag)) return;
      if (BLOCKED[tag] && el !== root) throw new Error(BLOCKED[tag]);
      const own = ownStyle(el, rules);
      if (own.display === 'none') return;
      if (own.filter && own.filter !== 'none') throw new Error('a filter (shadow or blur)');
      if (own.mask && own.mask !== 'none') throw new Error('a mask');
      if (own['clip-path'] && own['clip-path'] !== 'none' && !harmlessClip(refId(own['clip-path']))) throw new Error('a clip path');
      if (own['mix-blend-mode'] && own['mix-blend-mode'] !== 'normal') throw new Error('a blend mode');
      const style = { ...inherited };
      for (const key of PROPS) if (own[key] != null && own[key] !== 'inherit') style[key] = own[key];
      const m = el === root ? matrix : multiply(matrix, parseTransform(el.getAttribute('transform')));
      const alpha = opacity * number(own.opacity, 1);
      const name = (el !== root && (el.getAttribute('data-name') || el.id)) || label;

      if (!DRAWABLE.has(tag)) {
        for (const child of el.children) walk(child, m, style, alpha, name);
        return;
      }
      if (style.visibility === 'hidden' || alpha <= 0) return;
      const local = elementPaths(el);
      if (local.length === 0) return;
      const color = (v: string, o: string | undefined) => toHex(v === 'currentColor' ? style.color ?? '#000000' : v, alpha * number(o, 1));

      const fillValue = tag === 'line' ? 'none' : style.fill ?? '#000000';
      const gradientId = refId(fillValue);
      const gradient = gradientId
        ? readGradient(gradientId, byId, rules, alpha * number(style['fill-opacity'], 1), m, bounds(local))
        : undefined;
      const fill = gradient ? gradient.stops[0].color : color(fillValue, style['fill-opacity']);

      const strokeValue = style.stroke ?? 'none';
      if (refId(strokeValue)) throw new Error('a gradient stroke');
      const stroke = strokeValue === 'none' ? 'transparent' : color(strokeValue, style['stroke-opacity']);
      // the stroke follows the transform scale
      const strokeWidth = stroke === 'transparent' ? 0 : number(style['stroke-width'], 1) * Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
      if (strokeWidth > 0 && style['stroke-dasharray'] && style['stroke-dasharray'] !== 'none') throw new Error('dashed stroke');
      if (fill === 'transparent' && !gradient && strokeWidth <= 0) return;

      const paths = local.map((p) => ({ ...p, points: p.points.map((q) => transformPoint(m, q)) }));
      const groups = groupContours(paths, strokeWidth / 2);
      const base = name || `Part ${parts.length + 1}`;
      groups.forEach((group, i) => {
        parts.push({
          name: groups.length > 1 ? `${base} ${i + 1}` : base,
          paths: group,
          fillRule: style['fill-rule'] === 'evenodd' ? 'evenodd' : 'nonzero',
          lineCap: (style['stroke-linecap'] as CanvasLineCap) ?? 'butt',
          lineJoin: (style['stroke-linejoin'] as CanvasLineJoin) ?? 'miter',
          miterLimit: number(style['stroke-miterlimit'], 4),
          ...(gradient ? { gradient } : null),
          fill,
          ...(strokeWidth > 0 ? { stroke } : null),
          strokeWidth,
        });
      });
      if (parts.length > MAX_PARTS) throw new Error(`more than ${MAX_PARTS} formas`);
    };

    walk(root, IDENTITY, {}, 1, '');
    if (parts.length === 0) return { ...empty, reason: 'No shape to split in this SVG.' };
    // repeated names (several shapes in the same group) get a number
    const total = new Map<string, number>();
    parts.forEach((p) => total.set(p.name, (total.get(p.name) ?? 0) + 1));
    const seen = new Map<string, number>();
    for (const p of parts) {
      if (total.get(p.name)! < 2) continue;
      const n = (seen.get(p.name) ?? 0) + 1;
      seen.set(p.name, n);
      p.name = `${p.name} ${n}`;
    }
    return { viewBox, parts };
  } catch (e) {
    return { ...empty, reason: `This SVG has ${e instanceof Error ? e.message : 'something that cannot be split'}, so it stays whole.` };
  }
}

// ---------- layers ----------

const round = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Swaps an SVG layer for a group (same id, position, animation and presets) and one vector
 * layer per part, at the same place as the original drawing.
 */
export function splitIntoParts(layer: Layer, markup: string): { layers?: Layer[]; reason?: string } {
  const svg = readSvg(markup);
  if (svg.reason) return { reason: svg.reason };
  const [vx, vy, vw, vh] = svg.viewBox;
  const scale = Math.min(layer.width / vw, layer.height / vh); // like `object-fit: contain`

  const control: Layer = {
    ...layer,
    kind: 'null',
    isGroup: true,
    svgMarkup: undefined,
    mediaUrl: undefined,
    assetId: undefined,
    mask: undefined,
  };

  const parts = svg.parts.map((part): Layer => {
    const [x0, y0, x1, y1] = bounds(part.paths);
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const place = (p: MaskPoint): MaskPoint => ({
      x: round((p.x - cx) * scale),
      y: round((p.y - cy) * scale),
      inX: round(p.inX * scale),
      inY: round(p.inY * scale),
      outX: round(p.outX * scale),
      outY: round(p.outY * scale),
    });
    const { name, fill, stroke, strokeWidth, gradient, paths, ...vector } = part;
    return {
      id: `layer_${Math.random().toString(36).slice(2, 9)}`,
      name,
      kind: 'path',
      visible: true,
      locked: false,
      solo: false,
      motionBlur: layer.motionBlur,
      scaleLinked: true,
      presetBlocks: [],
      startFrame: layer.startFrame,
      endFrame: layer.endFrame,
      startOffset: layer.startOffset,
      width: round(Math.max(1, (x1 - x0) * scale)),
      height: round(Math.max(1, (y1 - y0) * scale)),
      fill,
      ...(stroke ? { stroke } : null),
      strokeWidth: round(strokeWidth * scale),
      parentId: layer.id,
      vector: {
        ...vector,
        paths: paths.map((p) => ({ closed: p.closed, points: p.points.map(place) })),
        ...(gradient
          ? { gradient: { ...gradient, matrix: multiply([scale, 0, 0, scale, -cx * scale, -cy * scale], gradient.matrix as Matrix) } }
          : null),
      },
      base: {
        ...layer.base,
        anchorX: 0,
        anchorY: 0,
        positionX: round((cx - vx - vw / 2) * scale),
        positionY: round((cy - vy - vh / 2) * scale),
        opacity: 100,
        scaleX: 100,
        scaleY: 100,
        rotation: 0,
      },
      keyframes: {
        anchorX: [],
        anchorY: [],
        positionX: [],
        positionY: [],
        scaleX: [],
        scaleY: [],
        rotation: [],
        opacity: [],
        volume: [],
      },
    };
  });

  return { layers: [control, ...parts.reverse()] };
}

/** Above this the SVG goes in whole: separating is one click away, and the timeline stays light. */
const MAX_PARTS_ON_IMPORT = 40;

/** Newly imported SVG: goes in as a group (one timeline row) when it can be separated. */
export function groupSvg(layer: Layer, markup: string | undefined): Layer[] {
  if (layer.kind !== 'svg' || !markup) return [layer];
  const { layers } = splitIntoParts(layer, markup);
  const parts = layers ? layers.length - 1 : 0;
  return parts >= 2 && parts <= MAX_PARTS_ON_IMPORT ? layers! : [layer];
}

// ---------- drawing ----------

function tracePaths(ctx: CanvasRenderingContext2D, paths: VectorPath[]): void {
  ctx.beginPath();
  for (const { points, closed } of paths) {
    ctx.moveTo(points[0].x, points[0].y);
    const last = closed ? points.length : points.length - 1;
    for (let i = 1; i <= last; i++) {
      const a = points[i - 1];
      const b = points[i % points.length];
      ctx.bezierCurveTo(a.x + a.outX, a.y + a.outY, b.x + b.inX, b.y + b.inY, b.x, b.y);
    }
    if (closed) ctx.closePath();
  }
}

/** Margin (local px) so the stroke is not cut. */
export function vectorPad(layer: Layer): number {
  const sw = layer.strokeWidth ?? 0;
  const miter = layer.vector?.lineJoin === 'miter' ? layer.vector.miterLimit : 1.5;
  return Math.ceil((sw / 2) * Math.max(1.5, miter)) + 2;
}

/** Draws the part with the origin at the layer center. Preview and export use this function. */
export function drawVector(ctx: CanvasRenderingContext2D, layer: Layer): void {
  const v = layer.vector;
  if (!v) return;
  ctx.save();
  tracePaths(ctx, v.paths);
  if (v.gradient) {
    const { type, coords: c, matrix, stops } = v.gradient;
    ctx.save();
    // the path is already traced; the transform now applies only to the gradient
    ctx.transform(...(matrix as Matrix));
    const g =
      type === 'linear'
        ? ctx.createLinearGradient(c[0], c[1], c[2], c[3])
        : ctx.createRadialGradient(c[0], c[1], 0, c[2], c[3], Math.max(0, c[4]));
    for (const s of stops) g.addColorStop(s.pos, s.color);
    ctx.fillStyle = g;
    ctx.fill(v.fillRule);
    ctx.restore();
  } else if (layer.fill !== 'transparent') {
    ctx.fillStyle = layer.fill;
    ctx.fill(v.fillRule);
  }
  const sw = layer.strokeWidth ?? 0;
  if (sw > 0 && layer.stroke) {
    ctx.lineWidth = sw;
    ctx.strokeStyle = layer.stroke;
    ctx.lineCap = v.lineCap;
    ctx.lineJoin = v.lineJoin;
    ctx.miterLimit = v.miterLimit;
    ctx.stroke();
  }
  ctx.restore();
}
