/**
 * Drawing and motion of the catalog cards (`packages/ai/src/cards.ts`), in the language of
 * shadcn/ui and HeroUI: white surface, thin border, round corners, a single accent.
 * Each card returns `animar(em)`: what happens after it lands, and when it ends.
 */
import type { Card } from '@speed-motion/ai';
import type { Layer, MaskPoint } from '../types/motion';
import { component, effect, type ComponentPiece, type Where, type Brush } from './components';
import { phoneWidth, phoneSvg } from './device';
import { IMAGE_AREA, CORNER_RADIUS, photoArea, marginOf, svgOfImage } from './image';
import { styleOrDefault } from './style';
import { animate, asLayer, move } from './pieces';

// ── movements ──────────────────────────────────────────

/** Appears rising. */
function arrive(layers: Layer[], em: number, dy = 14) {
  for (const l of layers) {
    move(l, 'opacity', [em, 0], [em + 9, l.base.opacity]);
    move(l, 'positionY', [em, l.base.positionY + dy], [em + 14, l.base.positionY]);
  }
}

/** Appears growing in place. */
function skip(layers: Layer[], em: number, from = 40) {
  for (const l of layers) {
    move(l, 'opacity', [em, 0], [em + 6, l.base.opacity]);
    for (const prop of ['scaleX', 'scaleY'] as const) move(l, prop, [em, from], [em + 12, 100]);
  }
}

/** The bar grows to the right, with the left end still. */
function fillUp(bar: Layer, em: number, duration: number) {
  const { width: w, height: h } = bar;
  const x = bar.base.positionX;
  const smaller = Math.min(h, w);
  animate(bar, 'width', [em, smaller], [em + duration, w]);
  move(bar, 'positionX', [em, x - w / 2 + smaller / 2], [em + duration, x]);
  move(bar, 'opacity', [em, 0], [em + 3, bar.base.opacity]);
}

/** The column rises, with the base still. */
function goUp(column: Layer, em: number, duration: number) {
  const h = column.height;
  const y = column.base.positionY;
  animate(column, 'height', [em, 1], [em + duration, h]);
  move(column, 'positionY', [em, y + h / 2], [em + duration, y]);
  move(column, 'opacity', [em, 0], [em + 3, column.base.opacity]);
}

/** Reveals left to right: text being typed, line being drawn. */
function reveal(l: Layer, em: number, duration: number) {
  const w = l.width + 8;
  l.mask = { enabled: true, shape: 'rect', follow: true, invert: false, x: -w / 2, y: 0, width: 1, height: l.height * 2 + 8, radius: 0, feather: 0, points: [] };
  animate(l, 'mask.width', [em, 1], [em + duration, w]);
  animate(l, 'mask.x', [em, -w / 2], [em + duration, 0]);
  move(l, 'opacity', [em, 0], [em + 1, l.base.opacity]);
}

const vanish = (l: Layer, em: number) => move(l, 'opacity', [em, l.base.opacity], [em + 6, 0]);

// ── pieces ─────────────────────────────────────────────

const point = (x: number, y: number, outX = 0, outY = 0, inX = 0, inY = 0): MaskPoint => ({ x, y, inX, inY, outX, outY });

/** Free path (line, area, arc), with points relative to its center. */
function path(o: Where, name: string, x: number, y: number, w: number, h: number, points: MaskPoint[], closed: boolean, fill: string, stroke?: string, strokeWidth = 0): Layer {
  return asLayer(
    { name, type: 'path', from: o.from, until: o.until, x, y, w, h },
    { fill, stroke, strokeWidth, vector: { paths: [{ points, closed }], fillRule: 'nonzero', lineCap: 'round', lineJoin: 'round', miterLimit: 4 } },
  );
}

/** Circle arc in curves of at most 90°. Angles in radians, 0 at the top. */
function arc(r: number, from: number, until: number): MaskPoint[] {
  const chunks = Math.max(1, Math.ceil((until - from) / (Math.PI / 2)));
  const step = (until - from) / chunks;
  const c = (4 / 3) * Math.tan(step / 4) * r;
  return Array.from({ length: chunks + 1 }, (_, i) => {
    const a = from + step * i - Math.PI / 2;
    const [tx, ty] = [-Math.sin(a) * c, Math.cos(a) * c];
    return point(Math.cos(a) * r, Math.sin(a) * r, i < chunks ? tx : 0, i < chunks ? ty : 0, i ? -tx : 0, i ? -ty : 0);
  });
}

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('');

type NewItem = Exclude<Card['type'], 'notification' | 'list' | 'activity' | 'metric' | 'button' | 'names'>;
type Drawings = { [T in NewItem]: (card: Extract<Card, { type: T }>, o: Where) => ComponentPiece };

/** Builds a card; `fn` draws and returns the movement. */
function build(name: string, o: Where, w: number, h: number, fn: (d: Brush, u: (n: number) => number, wire: number) => (em: number) => number): ComponentPiece {
  const k = o.k ?? 2.1;
  const u = (n: number) => n * k;
  let motion: (em: number) => number = (em) => em + 16;
  const comp = component(`Card ${name}`, o, w, h, (d) => (motion = fn(d, u, Math.max(1, k * 0.7))));
  return { ...comp, animate: motion };
}

/** Width (in px) of the longest text in a list. */
const larger = (o: Where, texts: string[], size: number, weight = 400) => Math.max(0, ...texts.map((t) => o.measure(t, size, weight, 0, o.theme.body)));

const units = (o: Where) => (n: number) => n * (o.k ?? 2.1);

/** The text in up to `max` lines that fit `largura`; the rest becomes an ellipsis. */
function linesOf(o: Where, text: string, size: number, weight: number, width: number, max = 2): string[] {
  const measures = (s: string) => o.measure(s, size, weight, 0, o.theme.body);
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (let i = 0; i < words.length; i++) {
    const tries = current ? `${current} ${words[i]}` : words[i];
    if (!current || measures(tries) <= width) {
      current = tries;
      continue;
    }
    if (lines.length === max - 1) {
      current = [current, ...words.slice(i)].join(' ');
      break;
    }
    lines.push(current);
    current = words[i];
  }
  if (current) lines.push(current);
  const lastOne = lines.length - 1;
  let s = lines[lastOne] ?? '';
  if (measures(s) > width) {
    while (s.length > 1 && measures(`${s}…`) > width) s = s.slice(0, -1).trimEnd();
    lines[lastOne] = `${s}…`;
  }
  return lines;
}

/** Title and description of the "top" card, up to 2 lines each, and the height they take. */
function topText(o: Where, u: (n: number) => number, phrase: string | undefined, detail: string | undefined, width: number) {
  const free = width - u(36);
  const tit = phrase ? linesOf(o, phrase, u(15), 600, free) : [];
  const det = detail ? linesOf(o, detail, u(12), 400, free) : [];
  const height = tit.length || det.length ? u(28) + tit.length * u(20) + det.length * u(16) + (tit.length && det.length ? u(4) : 0) : 0;
  return { tit, det, height };
}

/** Shrinks the photo, keeping the format, until photo plus `extra` (text, bar) fit in `maximo` px. */
function fitHeight(area: { w: number; h: number }, u: (n: number) => number, maximum: number | undefined, extra: (width: number) => number): [number, number] {
  let [W, H] = [u(area.w), u(area.h)];
  for (let i = 0; i < 3 && maximum; i++) {
    const free = Math.max(u(120), maximum - extra(W));
    if (H <= free) break;
    W *= free / H;
    H = free;
  }
  return [Math.round(W), Math.round(H)];
}

/** Color between two `#rrggbb` colors (t from 0 to 1). If one is not like that, takes the closest. */
function blend(a: string, b: string, t: number): string {
  const read = (s: string) => {
    const m = /^#?([0-9a-f]{6})$/i.exec(s);
    const n = m ? parseInt(m[1], 16) : NaN;
    return Number.isNaN(n) ? undefined : [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const [A, B] = [read(a), read(b)];
  if (!A || !B) return t > 0.5 ? b : a;
  return `#${A.map((x, i) => Math.round(x + (B[i] - x) * t).toString(16).padStart(2, '0')).join('')}`;
}

/** Five point star, upright, centered at (x, y). */
function star(o: Where, name: string, x: number, y: number, r: number, fill: string): Layer {
  const points = Array.from({ length: 10 }, (_, i) => {
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const radius = i % 2 ? r * 0.46 : r;
    return point(Math.cos(a) * radius, Math.sin(a) * radius);
  });
  return path(o, name, x, y, 2 * r, 2 * r, points, true, fill);
}

export const DRAWINGS: Drawings = {
  image(c, o0) {
    const o = { ...o0, style: styleOrDefault(c.style) };
    const { theme } = o;
    const u = units(o);
    const frame = c.frame ?? 'plain';
    const image = o.images?.[c.file];
    const radius = (CORNER_RADIUS[c.corner] / 14) * u(12);
    // whole photo: the card follows its format and leaves a margin around
    const area = frame === 'phone' ? IMAGE_AREA.phone : photoArea(IMAGE_AREA[frame], image, c.shape);
    const margin = c.shape === 'contain' ? u(marginOf(image)) : 0;

    if (frame === 'phone') {
      const h = o.height ?? 760;
      const w = phoneWidth(h);
      return build('Phone', o, w, h, (d) => {
        const device = asLayer(
          { name: 'Phone', type: 'svg', from: o.from, until: o.until, x: 0, y: 0, w, h },
          { svgMarkup: phoneSvg(image, c, c.device ?? 'orange', theme.softAccent, { from: c.screen, until: c.screenUntil }), effects: [effect(theme.text, 22, h * 0.03, h * 0.05)] },
        );
        d.enters(device);
        return (em) => {
          return em + 20;
        };
      });
    }

    const [frameMargin, empty] = [u(8), theme.softAccent];
    const phrase = c.caption;
    const extra = (width: number) =>
      frame === 'top' ? topText(o, u, phrase, c.description, width).height : frame === 'browser' ? u(32) : frame === 'side' ? 2 * u(8) : frame === 'plain' ? 2 * frameMargin + (phrase ? u(44) : 0) : 0;
    const [W, H] = fitHeight(area, u, o.maxHeight, extra);

    if (frame === 'top') {
      const { tit, det, height: textHeight } = topText(o, u, phrase, c.description, W);
      const [w, h] = [W, H + textHeight];
      return build('Image', o, w, h, (d) => {
        d.surface('Background', 0, 0, w, h, radius);
        const board = asLayer(
          { name: 'Image', type: 'svg', from: o.from, until: o.until, x: 0, y: -h / 2 + H / 2, w: W, h: H },
          { svgMarkup: svgOfImage(image, { w: W, h: H }, c, textHeight ? [radius, radius, 0, 0] : radius, empty, margin) },
        );
        d.enters(board);
        const [lhT, lhD] = [u(20), u(16)];
        const texts: Layer[] = [];
        let top = h / 2 - textHeight + u(14);
        for (const l of tit) {
          texts.push(d.write(l, { left: -w / 2 + u(18), y: top + lhT / 2, size: u(15), weight: 600 }));
          top += lhT;
        }
        if (tit.length && det.length) top += u(4);
        for (const l of det) {
          texts.push(d.write(l, { left: -w / 2 + u(18), y: top + lhD / 2, size: u(12), color: theme.softText, weight: 400 }));
          top += lhD;
        }
        return (em) => {
          if (texts.length) arrive(texts, em + 6, u(6));
          return em + 22;
        };
      });
    }

    if (frame === 'side') {
      // photo on the left; title and description on the right, in a fixed column, vertically centered
      const [columnWidth, gap, end] = [u(220), u(18), u(16)];
      const detail = c.description;
      const tit = phrase ? linesOf(o, phrase, u(15), 600, columnWidth) : [];
      const det = detail ? linesOf(o, detail, u(12), 400, columnWidth) : [];
      const withText = tit.length > 0 || det.length > 0;
      const [w, h] = [frameMargin + W + (withText ? gap + columnWidth + end : frameMargin), H + 2 * frameMargin];
      return build('Image', o, w, h, (d) => {
        d.surface('Background', 0, 0, w, h, radius + frameMargin);
        const board = asLayer(
          { name: 'Image', type: 'svg', from: o.from, until: o.until, x: -w / 2 + frameMargin + W / 2, y: 0, w: W, h: H },
          { svgMarkup: svgOfImage(image, { w: W, h: H }, c, radius, empty, margin) },
        );
        d.enters(board);
        const [lhT, lhD, between] = [u(20), u(16), u(4)];
        const texts: Layer[] = [];
        const left = -w / 2 + frameMargin + W + gap;
        let top = -(tit.length * lhT + det.length * lhD + (tit.length && det.length ? between : 0)) / 2;
        for (const l of tit) {
          texts.push(d.write(l, { left, y: top + lhT / 2, size: u(15), weight: 600 }));
          top += lhT;
        }
        if (tit.length && det.length) top += between;
        for (const l of det) {
          texts.push(d.write(l, { left, y: top + lhD / 2, size: u(12), color: theme.softText, weight: 400 }));
          top += lhD;
        }
        return (em) => {
          if (texts.length) arrive(texts, em + 6, u(6));
          return em + 22;
        };
      });
    }

    if (frame === 'browser') {
      const bar = u(32);
      const [w, h] = [W, H + bar];
      const barRadius = Math.max(radius, u(10));
      return build('Browser', o, w, h, (d, _u, wire) => {
        d.surface('Background', 0, 0, w, h, barRadius);
        const barY = -h / 2 + bar / 2;
        const points = [0, 1, 2].map((i) => d.ball('Dot', -w / 2 + u(20) + i * u(14), barY, u(8), theme.border));
        const width = Math.min(w - u(130), Math.max(u(200), phrase ? larger(o, [phrase], u(11), 500) + u(40) : 0));
        const address = d.box('Address', u(24), barY, width, u(20), theme.background, u(10));
        const text = phrase ? d.write(phrase, { x: u(24), y: barY, size: u(11), color: theme.softText, weight: 500 }) : undefined;
        const divider = d.box('Divider', 0, -h / 2 + bar, w, wire, theme.border, 0);
        const board = asLayer(
          { name: 'Image', type: 'svg', from: o.from, until: o.until, x: 0, y: -h / 2 + bar + H / 2, w: W, h: H },
          { svgMarkup: svgOfImage(image, { w: W, h: H }, c, [0, 0, barRadius, barRadius], empty, margin) },
        );
        d.enters(board);
        return (em) => {
          arrive([...points, address, ...(text ? [text] : []), divider], em, u(4));
          return em + 22;
        };
      });
    }

    if (frame === 'full') {
      const [w, h] = [W, H];
      return build('Image', o, w, h, (d) => {
        d.surface('Background', 0, 0, w, h, radius);
        const board = asLayer(
          { name: 'Image', type: 'svg', from: o.from, until: o.until, x: 0, y: 0, w: W, h: H },
          { svgMarkup: svgOfImage(image, { w: W, h: H }, c, radius, empty, margin) },
        );
        d.enters(board);
        let pill: Layer[] = [];
        if (phrase) {
          const width = larger(o, [phrase], u(16), 600) + u(40);
          const y = h / 2 - u(40);
          pill = [d.box('Caption', 0, y, width, u(40), theme.surface, u(20)), d.write(phrase, { x: 0, y, size: u(16), weight: 600 })];
        }
        return (em) => {
          if (pill.length) arrive(pill, em + 6, u(6));
          return em + 22;
        };
      });
    }

    // plain: the photo inside a card, with the caption below
    const captionHeight = phrase ? u(44) : 0;
    const [w, h] = [W + 2 * frameMargin, H + 2 * frameMargin + captionHeight];
    return build('Image', o, w, h, (d) => {
      d.surface('Background', 0, 0, w, h, radius + frameMargin);
      const board = asLayer(
        { name: 'Image', type: 'svg', from: o.from, until: o.until, x: 0, y: -h / 2 + frameMargin + H / 2, w: W, h: H },
        { svgMarkup: svgOfImage(image, { w: W, h: H }, c, radius, empty, margin) },
      );
      d.enters(board);
      const caption = phrase ? d.write(phrase, { x: 0, y: h / 2 - captionHeight / 2 - frameMargin / 2, size: u(14), color: theme.softText, weight: 500 }) : undefined;
      return (em) => {
        if (caption) arrive([caption], em + 6, u(6));
        return em + 22;
      };
    });
  },
  notifications(c, o) {
    const { theme } = o;
    const u = units(o);
    const [w, tall, gap] = [u(320), u(66), u(10)];
    const h = c.items.length * (tall + gap) - gap;
    return build('Notification stack', o, w, h, (d) => {
      const lines = c.items.map((item, i) => {
        const y = -h / 2 + tall / 2 + i * (tall + gap);
        return [
          d.surface('Background', 0, y, w, tall, u(16)),
          d.box('Icon background', -w / 2 + u(34), y, u(40), u(40), theme.softAccent, u(12)),
          d.icon(item.icon, -w / 2 + u(34), y, u(20), theme.accent),
          d.write(item.title, { left: -w / 2 + u(66), y: y - u(10), size: u(14), weight: 600 }),
          d.write(item.detail, { left: -w / 2 + u(66), y: y + u(11), size: u(12), color: theme.softText }),
        ];
      });
      return (em) => {
        lines.forEach((l, i) => arrive(l, em + i * 10, -u(18)));
        return em + lines.length * 10 + 12;
      };
    });
  },

  lines(c, o) {
    const { theme } = o;
    const u = units(o);
    const [w, h] = [u(340), u(c.captions ? 224 : 200)];
    const top = -h / 2;
    const left = -w / 2 + u(22);
    return build('Line chart', o, w, h, (d, _, wire) => {
      d.surface('Background', 0, 0, w, h, u(16));
      d.write(c.label, { left, y: top + u(26), size: u(13), color: theme.softText });
      d.write(c.value, { left, y: top + u(58), size: u(28), weight: 600, font: theme.title, tracking: -2 });
      if (c.change) d.write(c.change, { left, y: top + u(86), size: u(12), color: theme.accent, weight: 500 });
      const [wide, tall] = [w - u(44), u(76)];
      const cy = top + u(104) + tall / 2;
      [0, 0.5, 1].forEach((q, i) => d.box(`Grid ${i + 1}`, 0, cy - tall / 2 + tall * q, wide, wire, theme.border, 0));
      const [min, max] = [Math.min(...c.points), Math.max(...c.points)];
      const step = wide / (c.points.length - 1);
      const xy = c.points.map((v, i) => [-wide / 2 + step * i, tall / 2 - ((v - min) / (max - min || 1)) * tall * 0.86 - tall * 0.07] as const);
      const curve = xy.map(([x, y], i) => point(x, y, i < xy.length - 1 ? step / 3 : 0, 0, i ? -step / 3 : 0, 0));
      const area = d.enters(path(o, 'Area', 0, cy, wide, tall, [...curve, point(wide / 2, tall / 2), point(-wide / 2, tall / 2)], true, theme.softAccent));
      const row = d.enters(path(o, 'Line', 0, cy, wide, tall, curve, false, 'transparent', theme.accent, u(2.5)));
      const [fx, fy] = xy[xy.length - 1];
      const end = d.ball('End point', fx, cy + fy, u(9), theme.accent, { stroke: theme.surface, strokeWidth: u(2) });
      const captions = (c.captions ?? []).map((t, i, allOnes) => d.write(t, { x: -wide / 2 + u(12) + ((wide - u(24)) / (allOnes.length - 1)) * i, y: h / 2 - u(18), size: u(11.5), color: theme.softText }));
      return (em) => {
        reveal(area, em, 28);
        reveal(row, em, 28);
        skip([end], em + 26);
        captions.forEach((l, i) => arrive([l], em + i * 3, u(6)));
        return em + 38;
      };
    });
  },

  columns(c, o) {
    const { theme } = o;
    const u = units(o);
    const step = Math.max(u(52), larger(o, c.items.map((i) => i.name), u(12)) + u(14));
    const [w, h] = [Math.max(u(320), step * c.items.length + u(44)), u(216)];
    const top = -h / 2;
    return build('Bar chart', o, w, h, (d, _, wire) => {
      d.surface('Background', 0, 0, w, h, u(16));
      d.write(c.label, { left: -w / 2 + u(22), y: top + u(28), size: u(14), weight: 600 });
      const base = h / 2 - u(38);
      d.box('Base', 0, base, w - u(44), wire, theme.border, 0);
      const each = (w - u(44)) / c.items.length;
      const ceiling = Math.max(1, ...c.items.map((i) => i.value));
      const bars = c.items.map((item, i) => {
        const x = -w / 2 + u(22) + each * i + each / 2;
        const tall = Math.max(u(8), (item.value / ceiling) * u(100));
        const bar = d.box(`Bar ${i + 1}`, x, base - tall / 2, Math.min(u(40), each * 0.6), tall, item.value === ceiling ? theme.accent : theme.softAccent, u(5));
        const value = d.write(String(item.value), { x, y: base - tall - u(13), size: u(12), weight: 600 });
        d.write(item.name, { x, y: base + u(18), size: u(12), color: theme.softText });
        return { bar, value };
      });
      return (em) => {
        bars.forEach(({ bar, value }, i) => {
          goUp(bar, em + i * 4, 18);
          arrive([value], em + i * 4 + 12, u(6));
        });
        return em + bars.length * 4 + 28;
      };
    });
  },

  donut(c, o) {
    const { theme } = o;
    const u = units(o);
    const [r, stroke] = [u(54), u(17)];
    const caption = larger(o, c.items.map((i) => i.name), u(13)) + u(78);
    const [w, h] = [u(180) + caption, u(196)];
    const left = -w / 2 + u(28);
    const colors = [theme.accent, theme.primary, theme.softText, theme.border];
    return build('Donut chart', o, w, h, (d) => {
      d.surface('Background', 0, 0, w, h, u(16));
      d.write(c.label, { left: -w / 2 + u(22), y: -h / 2 + u(28), size: u(14), weight: 600 });
      const sum = c.items.reduce((s, i) => s + i.value, 0) || 1;
      const [cx, cy] = [left + r + stroke / 2, u(16)];
      let a = 0;
      const slices = c.items.map((item, i) => {
        const lap = (item.value / sum) * Math.PI * 2;
        const slice = d.enters(path(o, `Slice ${i + 1}`, cx, cy, 2 * r, 2 * r, arc(r, a + 0.03, a + Math.max(0.06, lap - 0.03)), false, 'transparent', colors[i], stroke));
        slice.vector!.lineCap = 'butt';
        a += lap;
        return slice;
      });
      const center = d.write(c.total, { x: cx, y: cy, size: u(13), weight: 600, font: theme.title });
      const x = cx + r + stroke / 2 + u(24);
      const lines = c.items.map((item, i) => {
        const y = cy + (i - (c.items.length - 1) / 2) * u(28);
        return [
          d.ball(`Color ${i + 1}`, x + u(4), y, u(9), colors[i]),
          d.write(item.name, { left: x + u(16), y, size: u(13) }),
          d.write(`${Math.round((item.value / sum) * 100)}%`, { right: w / 2 - u(20), y, size: u(12), color: theme.softText, font: theme.mono }),
        ];
      });
      return (em) => {
        slices.forEach((f, i) => skip([f], em + i * 7, 78));
        lines.forEach((l, i) => arrive(l, em + i * 7 + 4, u(8)));
        skip([center], em + 10, 70);
        return em + slices.length * 7 + 18;
      };
    });
  },

  progress(c, o) {
    const { theme } = o;
    const u = units(o);
    const [w, row] = [u(340), u(46)];
    const head = u(c.title ? 50 : 18);
    const h = head + c.items.length * row + u(8);
    const wide = w - u(44);
    return build('Progress bars', o, w, h, (d) => {
      d.surface('Background', 0, 0, w, h, u(16));
      if (c.title) d.write(c.title, { left: -wide / 2, y: -h / 2 + u(28), size: u(15), weight: 600, font: theme.title });
      const bars = c.items.map((item, i) => {
        const y = -h / 2 + head + row * i + u(12);
        const q = Math.min(100, item.value) / 100;
        d.write(item.name, { left: -wide / 2, y, size: u(13) });
        const value = d.write(`${Math.round(item.value)}%`, { right: wide / 2, y, size: u(12), color: theme.softText, font: theme.mono });
        d.box(`Track ${i + 1}`, 0, y + u(18), wide, u(8), theme.softAccent);
        const full = Math.max(u(8), wide * q);
        return { bar: d.box(`Filled ${i + 1}`, -wide / 2 + full / 2, y + u(18), full, u(8), theme.accent), value };
      });
      return (em) => {
        bars.forEach(({ bar, value }, i) => {
          fillUp(bar, em + i * 6, 22);
          arrive([value], em + i * 6 + 14, u(5));
        });
        return em + bars.length * 6 + 28;
      };
    });
  },

  indicators(c, o) {
    const { theme } = o;
    const u = units(o);
    const each = Math.max(u(140), larger(o, c.items.map((i) => i.label), u(12)) + u(30), larger(o, c.items.map((i) => i.value), u(32), 600) + u(30));
    const [w, h] = [each * c.items.length, u(112)];
    return build('Numbers side by side', o, w, h, (d, _, wire) => {
      d.surface('Background', 0, 0, w, h, u(16));
      const groups = c.items.map((item, i) => {
        const x = -w / 2 + each * i + each / 2;
        if (i) d.box(`Divider ${i}`, x - each / 2, 0, wire, h - u(36), theme.border, 0);
        return [
          d.write(item.value, { x, y: -u(12), size: u(32), weight: 600, font: theme.title, tracking: -2 }),
          d.write(item.label, { x, y: u(26), size: u(12), color: theme.softText }),
        ];
      });
      return (em) => {
        groups.forEach((g, i) => arrive(g, em + i * 7, u(18)));
        return em + groups.length * 7 + 14;
      };
    });
  },

  steps(c, o) {
    const { theme } = o;
    const u = units(o);
    const each = Math.max(u(124), larger(o, c.items.map((i) => i.name), u(13), 600) + u(26), larger(o, c.items.map((i) => i.support ?? ''), u(12)) + u(22));
    const [w, h] = [each * c.items.length + u(16), u(132)];
    return build('Step by step', o, w, h, (d) => {
      d.surface('Background', 0, 0, w, h, u(16));
      const x = (i: number) => -w / 2 + u(8) + each * i + each / 2;
      const y = -u(24);
      const excerpts = c.items.slice(1).map((_, i) => {
        d.box(`Track ${i + 1}`, (x(i) + x(i + 1)) / 2, y, each - u(40), u(3), theme.border);
        return d.box(`Progress ${i + 1}`, (x(i) + x(i + 1)) / 2, y, each - u(40), u(3), theme.accent);
      });
      const items = c.items.map((item, i) => ({
        ball: [d.ball(`Step ${i + 1}`, x(i), y, u(30), theme.primary), d.write(String(i + 1), { x: x(i), y, size: u(13), color: theme.onPrimary, weight: 600 })],
        texts: [
          d.write(item.name, { x: x(i), y: y + u(36), size: u(13), weight: 600 }),
          ...(item.support ? [d.write(item.support, { x: x(i), y: y + u(56), size: u(12), color: theme.softText })] : []),
        ],
      }));
      return (em) => {
        items.forEach(({ ball, texts }, i) => {
          skip(ball, em + i * 11);
          arrive(texts, em + i * 11 + 3, u(8));
          if (i) fillUp(excerpts[i - 1], em + i * 11 - 8, 9);
        });
        return em + items.length * 11 + 14;
      };
    });
  },

  tasks(c, o) {
    const { theme } = o;
    const u = units(o);
    const w = Math.max(u(320), larger(o, c.items, u(13)) + u(90));
    const row = u(38);
    const h = u(54) + c.items.length * row + u(10);
    return build('Task list', o, w, h, (d, _, wire) => {
      d.surface('Background', 0, 0, w, h, u(16));
      d.write(c.title, { left: -w / 2 + u(22), y: -h / 2 + u(30), size: u(15), weight: 600, font: theme.title });
      const items = c.items.map((t, i) => {
        const y = -h / 2 + u(54) + row * i + row / 2;
        const x = -w / 2 + u(32);
        const empty = d.box(`Box ${i + 1}`, x, y, u(19), u(19), theme.surface, u(6), { stroke: theme.border, strokeWidth: wire * 1.6 });
        const marked = [d.box(`Checked ${i + 1}`, x, y, u(19), u(19), theme.primary, u(6)), d.icon('check', x, y, u(14), theme.onPrimary)];
        const text = d.write(t, { left: x + u(20), y, size: u(13) });
        return { empty, marked, text };
      });
      return (em) => {
        items.forEach(({ empty, marked, text }, i) => {
          arrive([empty, text], em + i * 4, u(10));
          skip(marked, em + 16 + i * 9);
        });
        return em + 16 + items.length * 9 + 12;
      };
    });
  },

  toggles(c, o) {
    const { theme } = o;
    const u = units(o);
    const w = Math.max(u(340), larger(o, c.items.flatMap((i) => [i.name, i.support ?? '']), u(14), 600) + u(110));
    const row = u(56);
    const head = u(c.title ? 50 : 8);
    const h = head + c.items.length * row + u(8);
    return build('Toggles', o, w, h, (d, _, wire) => {
      d.surface('Background', 0, 0, w, h, u(16));
      if (c.title) d.write(c.title, { left: -w / 2 + u(22), y: -h / 2 + u(28), size: u(15), weight: 600, font: theme.title });
      const keys = c.items.map((item, i) => {
        const y = -h / 2 + head + row * i + row / 2;
        if (i || c.title) d.box(`Divider ${i}`, 0, y - row / 2, w - u(36), wire, theme.border, 0);
        d.write(item.name, { left: -w / 2 + u(22), y: item.support ? y - u(9) : y, size: u(14), weight: 600 });
        if (item.support) d.write(item.support, { left: -w / 2 + u(22), y: y + u(11), size: u(12), color: theme.softText });
        const x = w / 2 - u(42);
        return { track: d.box(`Switch ${i + 1}`, x, y, u(40), u(23), theme.primary), ball: d.ball(`Pin ${i + 1}`, x + u(8.5), y, u(18), theme.surface) };
      });
      return (em) => {
        keys.forEach(({ track, ball }, i) => {
          const t = em + 6 + i * 9;
          animate(track, 'fill', [t, theme.border], [t + 8, theme.primary]);
          move(ball, 'positionX', [t, ball.base.positionX - u(17)], [t + 8, ball.base.positionX]);
        });
        return em + 6 + keys.length * 9 + 14;
      };
    });
  },

  conversation(c, o) {
    const { theme } = o;
    const u = units(o);
    const w = Math.max(u(340), larger(o, c.messages.map((m) => m.text), u(13)) + u(90));
    const row = u(46);
    const h = c.messages.length * row + u(22);
    return build('Chat', o, w, h, (d) => {
      d.surface('Background', 0, 0, w, h, u(18));
      const bubbles = c.messages.map((m, i) => {
        const y = -h / 2 + u(11) + row * i + row / 2;
        const wide = d.width(m.text, u(13), 400, theme.body) + u(30);
        const brand = m.from === 'brand';
        const x = brand ? w / 2 - u(16) - wide / 2 : -w / 2 + u(16) + wide / 2;
        return [d.box(`Bubble ${i + 1}`, x, y, wide, u(36), brand ? theme.primary : theme.softAccent, u(18)), d.write(m.text, { x, y, size: u(13), color: brand ? theme.onPrimary : theme.text })];
      });
      return (em) => {
        bubbles.forEach((b, i) => arrive(b, em + i * 14, u(16)));
        return em + bubbles.length * 14 + 12;
      };
    });
  },

  search(c, o) {
    const { theme } = o;
    const u = units(o);
    const w = Math.max(u(360), larger(o, [c.typed, ...c.results.flatMap((r) => [r.name, r.support ?? ''])], u(14), 600) + u(100));
    const row = u(54);
    const h = u(60) + c.results.length * row + u(10);
    const top = -h / 2;
    return build('Search', o, w, h, (d, _, wire) => {
      d.surface('Background', 0, 0, w, h, u(18));
      d.icon('search', -w / 2 + u(30), top + u(30), u(20), theme.softText);
      const typed = d.write(c.typed, { left: -w / 2 + u(50), y: top + u(30), size: u(14) });
      const cursor = d.box('Cursor', -w / 2 + u(52) + typed.width - 8, top + u(30), u(2), u(20), theme.accent, 0);
      d.box('Divider', 0, top + u(60), w, wire, theme.border, 0);
      const results = c.results.map((r, i) => {
        const y = top + u(64) + row * i + row / 2;
        const background = i === 0 ? [d.box('Selected', 0, y, w - u(16), row - u(6), theme.softAccent, u(11))] : [];
        return {
          background,
          row: [
            d.icon(r.icon, -w / 2 + u(30), y, u(19), theme.accent),
            d.write(r.name, { left: -w / 2 + u(50), y: r.support ? y - u(9) : y, size: u(13), weight: 600 }),
            ...(r.support ? [d.write(r.support, { left: -w / 2 + u(50), y: y + u(11), size: u(12), color: theme.softText })] : []),
          ],
        };
      });
      return (em) => {
        const duration = Math.min(30, 8 + c.typed.length);
        reveal(typed, em, duration);
        move(cursor, 'positionX', [em, -w / 2 + u(50)], [em + duration, cursor.base.positionX]);
        results.forEach((r, i) => arrive(r.row, em + duration + i * 5, u(10)));
        for (const r of results) if (r.background.length) skip(r.background, em + duration + results.length * 5 + 6, 94);
        return em + duration + results.length * 5 + 22;
      };
    });
  },

  form(c, o) {
    const { theme } = o;
    const u = units(o);
    const w = Math.max(u(320), larger(o, c.fields.map((f) => f.value), u(13)) + u(80));
    const field = u(66);
    const h = u(52) + c.fields.length * field + u(62);
    const top = -h / 2;
    const wide = w - u(44);
    return build('Form', o, w, h, (d, _, wire) => {
      d.surface('Background', 0, 0, w, h, u(18));
      d.write(c.title, { left: -wide / 2, y: top + u(30), size: u(16), weight: 600, font: theme.title });
      const values = c.fields.map((f, i) => {
        const y = top + u(52) + field * i;
        d.write(f.label, { left: -wide / 2, y: y + u(10), size: u(12), weight: 500 });
        d.box(`Field ${i + 1}`, 0, y + u(40), wide, u(38), theme.surface, u(10), { stroke: theme.border, strokeWidth: wire * 1.4 });
        return d.write(f.value, { left: -wide / 2 + u(14), y: y + u(40), size: u(13) });
      });
      const button = [d.box('Send', 0, h / 2 - u(34), wide, u(40), theme.primary), d.write(c.button, { x: 0, y: h / 2 - u(34), size: u(14), color: theme.onPrimary, weight: 600 })];
      return (em) => {
        values.forEach((v, i) => reveal(v, em + i * 16, 14));
        const click = em + values.length * 16 + 6;
        for (const l of button) for (const prop of ['scaleX', 'scaleY'] as const) move(l, prop, [click, 100], [click + 4, 94], [click + 12, 100]);
        return click + 18;
      };
    });
  },

  comparison(c, o) {
    const { theme } = o;
    const u = units(o);
    const column = Math.max(u(214), larger(o, [...c.before, ...c.after], u(13)) + u(62));
    const row = u(34);
    const h = u(54) + Math.max(c.before.length, c.after.length) * row + u(14);
    const [gap, top] = [u(14), -h / 2];
    const w = column * 2 + gap;
    return build('Before and after', o, w, h, (d, _, wire) => {
      const side = (title: string, items: string[], x: number, after: boolean) => {
        const background = d.surface('Background', x, 0, column, h, u(16));
        if (after) {
          background.stroke = theme.accent;
          background.strokeWidth = wire * 2;
        }
        const head = d.write(title, { left: x - column / 2 + u(20), y: top + u(30), size: u(15), weight: 600, color: after ? theme.text : theme.softText, font: theme.title });
        const lines = items.map((t, i) => {
          const y = top + u(54) + row * i + row / 2;
          return [d.icon(after ? 'check' : 'close', x - column / 2 + u(28), y, u(16), after ? theme.accent : theme.softText), d.write(t, { left: x - column / 2 + u(44), y, size: u(13), color: after ? theme.text : theme.softText })];
        });
        return { background, head, lines };
      };
      const before = side(c.beforeTitle, c.before, -(column + gap) / 2, false);
      const next = side(c.afterTitle, c.after, (column + gap) / 2, true);
      return (em) => {
        before.lines.forEach((l, i) => arrive(l, em + i * 5, u(8)));
        const turn = em + before.lines.length * 5 + 8;
        skip([next.background], turn, 86);
        arrive([next.head], turn + 3, u(8));
        next.lines.forEach((l, i) => arrive(l, turn + 6 + i * 6, u(10)));
        return turn + 6 + next.lines.length * 6 + 14;
      };
    });
  },

  table(c, o) {
    const { theme } = o;
    const u = units(o);
    const col = Math.max(u(84), larger(o, [c.column1, c.column2], u(13), 600) + u(24));
    const w = Math.max(u(340), larger(o, c.lines.map((l) => l.name), u(13)) + col * 2 + u(60));
    const row = u(40);
    const h = u(48) + c.lines.length * row + u(8);
    const top = -h / 2;
    const [x1, x2] = [w / 2 - u(12) - col * 1.5, w / 2 - u(12) - col * 0.5];
    return build('Comparison table', o, w, h, (d, _, wire) => {
      d.surface('Background', 0, 0, w, h, u(16));
      d.box('Brand column', x1, 0, col - u(6), h - u(14), theme.softAccent, u(12));
      d.write(c.column1, { x: x1, y: top + u(28), size: u(13), weight: 600 });
      d.write(c.column2, { x: x2, y: top + u(28), size: u(13), weight: 600, color: theme.softText });
      const brand = (tem: boolean, x: number, y: number) => d.icon(tem ? 'check' : 'remove', x, y, u(18), tem ? theme.accent : theme.softText);
      const lines = c.lines.map((l, i) => {
        const y = top + u(48) + row * i + row / 2;
        d.box(`Divider ${i}`, 0, y - row / 2, w - u(28), wire, theme.border, 0);
        return { name: d.write(l.name, { left: -w / 2 + u(20), y, size: u(13) }), brands: [brand(l.has1, x1, y), brand(l.has2, x2, y)] };
      });
      return (em) => {
        lines.forEach(({ name, brands }, i) => {
          arrive([name], em + i * 7, u(8));
          skip(brands, em + i * 7 + 5);
        });
        return em + lines.length * 7 + 18;
      };
    });
  },

  price(c, o) {
    const { theme } = o;
    const u = units(o);
    const w = Math.max(u(270), larger(o, c.items, u(13)) + u(80));
    const row = u(28);
    const h = u(104) + c.items.length * row + u(66);
    const top = -h / 2;
    const left = -w / 2 + u(24);
    return build('Price', o, w, h, (d, _, wire) => {
      d.surface('Background', 0, 0, w, h, u(20));
      d.write(c.plan, { left, y: top + u(30), size: u(13), weight: 600, color: theme.accent });
      const value = d.write(c.value, { left, y: top + u(66), size: u(34), weight: 600, font: theme.title, tracking: -2 });
      if (c.period) d.write(c.period, { left: left + value.width, y: top + u(72), size: u(12), color: theme.softText });
      d.box('Divider', 0, top + u(96), w - u(48), wire, theme.border, 0);
      const items = c.items.map((t, i) => {
        const y = top + u(104) + row * i + row / 2;
        return [d.icon('check', left + u(8), y, u(16), theme.accent), d.write(t, { left: left + u(22), y, size: u(13) })];
      });
      const button = [d.box('Subscribe', 0, h / 2 - u(36), w - u(48), u(40), theme.primary), d.write(c.button, { x: 0, y: h / 2 - u(36), size: u(14), color: theme.onPrimary, weight: 600 })];
      return (em) => {
        items.forEach((l, i) => arrive(l, em + 4 + i * 6, u(8)));
        skip(button, em + 8 + items.length * 6, 70);
        return em + items.length * 6 + 26;
      };
    });
  },

  testimonial(c, o) {
    const { theme } = o;
    const u = units(o);
    const w = u(380);
    const limit = w - u(52);
    const lines = c.phrase.split(/\s+/).reduce<string[]>((l, word) => {
      const together = l.length ? `${l[l.length - 1]} ${word}` : word;
      if (l.length && o.measure(together, u(18), 500, 0, theme.title) <= limit) l[l.length - 1] = together;
      else l.push(word);
      return l;
    }, []);
    const h = lines.length * u(28) + u(122);
    const top = -h / 2;
    const left = -w / 2 + u(26);
    const photo = c.photo ? o.images?.[c.photo] : undefined;
    return build('Testimonial', o, w, h, (d) => {
      d.surface('Background', 0, 0, w, h, u(18));
      // large discreet quotes, like in a product testimonial
      const quotes = d.write('“', { left, y: top + u(32), size: u(42), weight: 700, color: theme.accent, font: theme.title });
      const phrase = lines.map((t, i) => d.write(t, { left, y: top + u(58) + i * u(28), size: u(18), weight: 500, font: theme.title }));
      const rowY = h / 2 - u(66);
      d.box('Line', 0, rowY, w - u(52), Math.max(1, u(1)), theme.border);
      const y = h / 2 - u(36);
      const dia = u(40);
      const [ax, label] = [left + dia / 2, left + dia + u(12)];
      const face: Layer[] = [d.ball('Avatar', ax, y, dia, theme.softAccent)];
      if (photo) {
        // a cutout logo fits whole in the circle; an ordinary photo fills it
        const side = photo.transparent ? dia * 0.64 : dia;
        const fit = { shape: photo.transparent ? ('contain' as const) : ('cover' as const), zoom: 100, x: 50, y: 50 };
        face.push(d.enters(asLayer({ name: 'Testimonial photo', type: 'svg', from: o.from, until: o.until, x: ax, y, w: side, h: side }, { svgMarkup: svgOfImage(photo, { w: side, h: side }, fit, photo.transparent ? 0 : side / 2, theme.softAccent) })));
      } else face.push(d.write(initials(c.name), { x: ax, y, size: u(14), weight: 600, color: theme.accent }));
      const who = [
        ...face,
        d.write(c.name, { left: label, y: c.jobTitle ? y - u(9) : y, size: u(13.5), weight: 600 }),
        ...(c.jobTitle ? [d.write(c.jobTitle, { left: label, y: y + u(11), size: u(12), color: theme.softText })] : []),
      ];
      return (em) => {
        reveal(quotes, em, 14);
        phrase.forEach((l, i) => reveal(l, em + 4 + i * 12, 14));
        arrive(who, em + phrase.length * 12 + 8, u(10));
        return em + phrase.length * 12 + 24;
      };
    });
  },

  calendar(c, o) {
    const { theme } = o;
    const u = units(o);
    const [w, cel] = [u(300), u(36)];
    const week = u(32);
    const h = u(52) + week + 5 * week + u(c.caption ? 36 : 10);
    const top = -h / 2;
    const x = (i: number) => -3 * cel + i * cel;
    return build('Calendar', o, w, h, (d) => {
      d.surface('Background', 0, 0, w, h, u(18));
      d.write(c.month, { x: 0, y: top + u(28), size: u(15), weight: 600, font: theme.title });
      [...'DSTQQSS'].forEach((letter, i) => d.write(letter, { x: x(i), y: top + u(62), size: u(11.5), color: theme.softText }));
      const selected: Layer[][] = [];
      for (let dia = 1; dia <= 31; dia++) {
        const [col, lin] = [(dia - 1) % 7, Math.floor((dia - 1) / 7)];
        const y = top + u(52) + week * (lin + 1) + week / 2;
        d.write(String(dia), { x: x(col), y, size: u(12) });
        if (c.days.includes(dia)) selected.push([d.ball(`Day ${dia}`, x(col), y, u(28), theme.primary), d.write(String(dia), { x: x(col), y, size: u(12), color: theme.onPrimary, weight: 600 })]);
      }
      if (c.caption) d.write(c.caption, { x: 0, y: h / 2 - u(20), size: u(12), color: theme.softText });
      return (em) => {
        selected.forEach((m, i) => skip(m, em + 4 + i * 6));
        return em + selected.length * 6 + 22;
      };
    });
  },

  board(c, o) {
    const { theme } = o;
    const u = units(o);
    const column = Math.max(u(132), larger(o, c.columns.flatMap((k) => k.items), u(12)) + u(36), larger(o, c.columns.map((k) => k.name), u(12), 600) + u(30));
    const [gap, item] = [u(10), u(44)];
    const w = column * c.columns.length + gap * (c.columns.length - 1) + u(24);
    const h = u(50) + Math.max(...c.columns.map((k) => k.items.length)) * item + u(20);
    const top = -h / 2;
    return build('Task board', o, w, h, (d, _, wire) => {
      d.surface('Background', 0, 0, w, h, u(18));
      const columns = c.columns.map((k, i) => {
        const x = -w / 2 + u(12) + column / 2 + i * (column + gap);
        d.box(`Column ${i + 1}`, x, 0, column, h - u(24), theme.background, u(12));
        d.write(k.name, { left: x - column / 2 + u(12), y: top + u(30), size: u(12), weight: 600, color: theme.softText });
        return k.items.map((t, n) => {
          const y = top + u(50) + item * n + item / 2;
          return [d.box(`Item ${i + 1}.${n + 1}`, x, y, column - u(12), item - u(8), theme.surface, u(9), { stroke: theme.border, strokeWidth: wire }), d.write(t, { left: x - column / 2 + u(16), y, size: u(12) })];
        });
      });
      return (em) => {
        const items = columns.flat();
        items.forEach((l, i) => arrive(l, em + i * 5, u(14)));
        return em + items.length * 5 + 14;
      };
    });
  },

  file(c, o) {
    const { theme } = o;
    const u = units(o);
    const w = Math.max(u(340), larger(o, [c.name, c.detail, c.status], u(14), 600) + u(130));
    const h = u(96);
    const left = -w / 2 + u(68);
    return build('File upload', o, w, h, (d) => {
      d.surface('Background', 0, 0, w, h, u(16));
      d.box('Icon background', -w / 2 + u(36), -u(8), u(40), u(40), theme.softAccent, u(12));
      d.icon('description', -w / 2 + u(36), -u(8), u(20), theme.accent);
      d.write(c.name, { left, y: -u(18), size: u(14), weight: 600 });
      const detail = d.write(c.detail, { left, y: u(3), size: u(12), color: theme.softText });
      const status = d.write(c.status, { left, y: u(3), size: u(12), color: theme.accent, weight: 600 });
      const isDone = [d.ball('Done', w / 2 - u(30), -u(8), u(24), theme.primary), d.icon('check', w / 2 - u(30), -u(8), u(16), theme.onPrimary)];
      const wide = w - u(36);
      d.box('Track', 0, h / 2 - u(16), wide, u(6), theme.softAccent);
      const bar = d.box('Filled', 0, h / 2 - u(16), wide, u(6), theme.accent);
      return (em) => {
        fillUp(bar, em, 30);
        vanish(detail, em + 28);
        arrive([status], em + 32, u(8));
        skip(isDone, em + 32);
        return em + 46;
      };
    });
  },

  terminal(c, o) {
    const { theme } = o;
    const u = units(o);
    const w = Math.max(u(380), Math.max(...c.lines.map((l) => o.measure(l, u(13), 400, 0, theme.mono))) + u(52));
    const row = u(28);
    const h = u(44) + c.lines.length * row + u(14);
    const top = -h / 2;
    return build('Terminal', o, w, h, (d) => {
      d.box('Background', 0, 0, w, h, theme.text, u(14));
      for (let i = 0; i < 3; i++) d.ball(`Window button ${i + 1}`, -w / 2 + u(20) + i * u(15), top + u(20), u(8), theme.softText);
      const lines = c.lines.map((t, i) => d.write(t, { left: -w / 2 + u(22), y: top + u(44) + row * i + row / 2, size: u(13), color: t.startsWith('$') ? theme.surface : theme.border, font: theme.mono }));
      return (em) => {
        let t = em;
        for (const l of lines) {
          const typing = l.text!.content.startsWith('$');
          const duration = typing ? Math.min(20, 6 + l.text!.content.length / 2) : 3;
          reveal(l, t, Math.round(duration));
          t += Math.round(duration) + 5;
        }
        return t + 8;
      };
    });
  },

  toast(c, o) {
    const { theme } = o;
    const u = units(o);
    const w = Math.max(u(360), larger(o, [c.title], u(14), 600) + larger(o, [c.action], u(13), 600) + u(150), larger(o, [c.detail], u(12)) + u(150));
    const h = u(76);
    return build('Notification with action', o, w, h, (d) => {
      d.surface('Background', 0, 0, w, h, u(16));
      const icon = [d.ball('Icon background', -w / 2 + u(36), 0, u(38), theme.softAccent), d.icon(c.icon, -w / 2 + u(36), 0, u(20), theme.accent)];
      const texts = [
        d.write(c.title, { left: -w / 2 + u(64), y: -u(10), size: u(14), weight: 600 }),
        d.write(c.detail, { left: -w / 2 + u(64), y: u(12), size: u(12), color: theme.softText }),
      ];
      const actionWidth = d.width(c.action, u(13), 600, theme.body) + u(24);
      const action = [d.box('Action background', w / 2 - u(18) - actionWidth / 2, 0, actionWidth, u(32), theme.softAccent), d.write(c.action, { x: w / 2 - u(18) - actionWidth / 2, y: 0, size: u(13), weight: 600, color: theme.accent })];
      return (em) => {
        skip(icon, em);
        arrive(texts, em + 4, u(8));
        arrive(action, em + 12, u(8));
        return em + 30;
      };
    });
  },

  profile(c, o) {
    const { theme } = o;
    const u = units(o);
    const w = Math.max(u(320), larger(o, [c.name], u(17), 600) + u(130), larger(o, [c.button], u(13), 600) + u(80));
    const h = u(168);
    const top = -h / 2;
    return build('Profile', o, w, h, (d) => {
      d.surface('Background', 0, 0, w, h, u(18));
      const avatar = [d.ball('Avatar', -w / 2 + u(50), top + u(48), u(60), theme.softAccent), d.write(initials(c.name), { x: -w / 2 + u(50), y: top + u(48), size: u(20), weight: 600, color: theme.accent, font: theme.title })];
      const texts = [
        d.write(c.name, { left: -w / 2 + u(92), y: top + u(38), size: u(17), weight: 600, font: theme.title }),
        d.write(c.role, { left: -w / 2 + u(92), y: top + u(60), size: u(12), color: theme.softText }),
      ];
      const state = [d.ball('Status dot', -w / 2 + u(98), top + u(86), u(8), theme.accent), d.write(c.state, { left: -w / 2 + u(110), y: top + u(86), size: u(11), color: theme.softText })];
      const wide = w - u(40);
      const button = [d.box('Button', 0, h / 2 - u(30), wide, u(38), theme.primary, u(19)), d.write(c.button, { x: 0, y: h / 2 - u(30), size: u(13), weight: 600, color: theme.onPrimary })];
      return (em) => {
        skip(avatar, em);
        arrive(texts, em + 5, u(8));
        arrive(state, em + 11, u(8));
        arrive(button, em + 17, u(10));
        return em + 36;
      };
    });
  },

  team(c, o) {
    const { theme } = o;
    const u = units(o);
    const [d0, step] = [u(48), u(34)];
    const howMany = c.names.length + (c.more ? 1 : 0);
    const queue = d0 + step * (howMany - 1);
    const w = Math.max(u(320), queue + u(56));
    const h = u(132);
    const colors = [theme.softAccent, theme.softSuccess, theme.border, theme.background, theme.softAccent];
    return build('Team', o, w, h, (d, _, wire) => {
      d.surface('Background', 0, 0, w, h, u(18));
      const title = d.write(c.title, { left: -w / 2 + u(24), y: -h / 2 + u(32), size: u(15), weight: 600, font: theme.title });
      const x0 = -queue / 2 + d0 / 2;
      const circles = c.names.map((name, i) => {
        const x = x0 + step * i;
        return [d.ball(`Person ${i + 1}`, x, u(14), d0, colors[i % colors.length], { stroke: theme.surface, strokeWidth: u(3) }), d.write(initials(name), { x, y: u(14), size: u(14), weight: 600, color: theme.text, font: theme.title })];
      });
      if (c.more) {
        const x = x0 + step * c.names.length;
        circles.push([d.ball('More people', x, u(14), d0, theme.primary, { stroke: theme.surface, strokeWidth: u(3) }), d.write(c.more, { x, y: u(14), size: u(13), weight: 600, color: theme.onPrimary, font: theme.mono })]);
      }
      void wire;
      return (em) => {
        arrive([title], em, u(8));
        circles.forEach((p, i) => skip(p, em + 6 + i * 6, 30));
        return em + circles.length * 6 + 20;
      };
    });
  },

  payment(c, o) {
    const { theme } = o;
    const u = units(o);
    // real card proportion (85.6 × 54 mm), graphite and without network brand
    const [w, h] = [u(340), u(214)];
    const [e, top] = [-w / 2 + u(26), -h / 2];
    const light = '#eceef2';
    const stop = (pos: number, color: string) => ({ pos, color, opacity: 100 });
    return build('Payment card', o, w, h, (d, _, wire) => {
      d.box('Background', 0, 0, w, h, '#1b1d22', u(18), {
        paint: { type: 'linear', angle: 135, cx: 0.5, cy: 0.5, stops: [stop(0, '#3b3e46'), stop(0.55, '#1d1f24'), stop(1, '#0e0f12')] },
        stroke: '#4b4e57',
        strokeWidth: wire,
        effects: [{ id: 'card_shadow', type: 'dropShadow', enabled: true, color: '#000000', opacity: 28, x: 0, y: u(16), blur: u(34), spread: 0 }],
      });
      const bank = c.bank ? d.write(c.bank, { left: e, y: top + u(34), size: u(14), weight: 600, color: light, font: theme.title, tracking: -1 }) : undefined;
      // golden chip, with the grooves
      const [cx, cy] = [e + u(23), top + u(84)];
      const chip = [
        d.box('Chip', cx, cy, u(46), u(35), '#c9a14a', u(7), { paint: { type: 'linear', angle: 135, cx: 0.5, cy: 0.5, stops: [stop(0, '#f0d98a'), stop(0.5, '#c9a14a'), stop(1, '#9a7428')] } }),
        d.box('Horizontal groove 1', cx, cy - u(7), u(46), wire, '#7d5d1e', 0),
        d.box('Horizontal groove 2', cx, cy + u(7), u(46), wire, '#7d5d1e', 0),
        d.box('Vertical groove', cx, cy, wire, u(35), '#7d5d1e', 0),
        d.box('Chip center', cx, cy, u(18), u(14), '#c9a14a', u(3), { stroke: '#7d5d1e', strokeWidth: wire }),
      ];
      // contactless: four arcs opening to the right
      const [ax, ay] = [w / 2 - u(34), top + u(36)];
      const waves = [5, 9.5, 14, 18.5].map((r, i) => {
        const l = d.enters(path(o, `Wave ${i + 1}`, ax - u(8), ay, 2 * u(r), 2 * u(r), arc(u(r), Math.PI * 0.28, Math.PI * 0.72), false, 'transparent', light, u(2)));
        l.vector!.lineCap = 'round';
        return l;
      });
      const number = d.write(`••••  ••••  ••••  ${c.final}`, { left: e, y: top + u(140), size: u(20), weight: 500, color: light, font: theme.mono, tracking: 3 });
      const expiry = d.write(c.expiry, { right: w / 2 - u(26), y: h / 2 - u(28), size: u(12), weight: 500, color: light, font: theme.mono });
      const name = d.write(c.name.toUpperCase(), { left: e, y: h / 2 - u(28), size: u(12), weight: 500, color: light, tracking: 8 });
      return (em) => {
        arrive([...(bank ? [bank] : []), ...chip], em, u(10));
        waves.forEach((l, i) => arrive([l], em + 6 + i * 3, u(0)));
        reveal(number, em + 8, 24);
        arrive([name, expiry], em + 26, u(8));
        return em + 42;
      };
    });
  },

  receipt(c, o) {
    const { theme } = o;
    const u = units(o);
    const row = u(32);
    const w = Math.max(u(340), larger(o, c.items.map((i) => i.name), u(13)) + larger(o, c.items.map((i) => i.value), u(13), 500) + u(90));
    const h = u(62) + c.items.length * row + u(78);
    const top = -h / 2;
    const [e, dir] = [-w / 2 + u(24), w / 2 - u(24)];
    return build('Receipt', o, w, h, (d, _, wire) => {
      d.surface('Background', 0, 0, w, h, u(16));
      const head = [d.icon('receipt_long', e + u(10), top + u(32), u(20), theme.accent), d.write(c.title, { left: e + u(30), y: top + u(32), size: u(15), weight: 600, font: theme.title })];
      d.box('Top line', 0, top + u(56), w - u(48), wire, theme.border, 0);
      const items = c.items.map((item, i) => {
        const y = top + u(62) + row * i + row / 2;
        return [d.write(item.name, { left: e, y, size: u(13), color: theme.softText }), d.write(item.value, { right: dir, y, size: u(13), weight: 500, font: theme.mono })];
      });
      const yBase = top + u(62) + row * c.items.length + u(10);
      d.box('Bottom line', 0, yBase, w - u(48), wire, theme.border, 0);
      const total = [d.write('Total', { left: e, y: yBase + u(30), size: u(14), weight: 600 }), d.write(c.total, { right: dir, y: yBase + u(30), size: u(20), weight: 600, font: theme.title, tracking: -1 })];
      return (em) => {
        arrive(head, em, u(8));
        items.forEach((l, i) => arrive(l, em + 6 + i * 6, u(10)));
        arrive(total, em + 10 + items.length * 6, u(10));
        return em + items.length * 6 + 30;
      };
    });
  },

  active_plan(c, o) {
    const { theme } = o;
    const u = units(o);
    const [w, h] = [u(340), u(176)];
    const top = -h / 2;
    const [e, dir] = [-w / 2 + u(24), w / 2 - u(24)];
    const q = Math.min(100, c.usage) / 100;
    const wide = w - u(48);
    return build('Active plan', o, w, h, (d) => {
      d.surface('Background', 0, 0, w, h, u(18));
      const name = d.write(c.plan, { left: e, y: top + u(34), size: u(18), weight: 600, font: theme.title, tracking: -1 });
      const badgeWidth = d.width(c.status, u(11), 600, theme.body) + u(22);
      const badge = [d.box('Badge background', dir - badgeWidth / 2, top + u(34), badgeWidth, u(24), theme.softAccent), d.write(c.status, { x: dir - badgeWidth / 2, y: top + u(34), size: u(11), weight: 600, color: theme.accent })];
      const renews = d.write(c.renewal, { left: e, y: top + u(62), size: u(12), color: theme.softText });
      d.box('Line', 0, top + u(86), wide, 1, theme.border, 0);
      d.write(c.label, { left: e, y: top + u(110), size: u(12), color: theme.softText });
      const value = d.write(`${Math.round(c.usage)}%`, { right: dir, y: top + u(110), size: u(12), weight: 500, font: theme.mono });
      d.box('Track', 0, top + u(134), wide, u(8), theme.softAccent);
      const full = Math.max(u(8), wide * q);
      const bar = d.box('Filled', -wide / 2 + full / 2, top + u(134), full, u(8), theme.accent);
      return (em) => {
        arrive([name, ...badge], em, u(8));
        arrive([renews], em + 6, u(8));
        fillUp(bar, em + 12, 26);
        arrive([value], em + 24, u(5));
        return em + 44;
      };
    });
  },

  tabs(c, o) {
    const { theme } = o;
    const u = units(o);
    const each = Math.max(u(86), larger(o, c.items, u(13), 500) + u(30));
    const range = each * c.items.length + u(8);
    const w = Math.max(u(340), range + u(48), larger(o, [c.content], u(15), 500) + u(48));
    const h = u(132);
    const top = -h / 2;
    const active = Math.min(c.items.length - 1, Math.max(0, Math.round(c.active)));
    const tabX = (i: number) => -range / 2 + u(4) + each * i + each / 2;
    const tabY = top + u(34);
    return build('Tabs', o, w, h, (d) => {
      d.surface('Background', 0, 0, w, h, u(18));
      d.box('Tab bar', 0, tabY, range, u(36), theme.background, u(18));
      const pill = d.box('Selected tab', tabX(0), tabY, each, u(28), theme.surface, u(14), { stroke: theme.border, strokeWidth: Math.max(1, u(0.7)) });
      const smooth = c.items.map((t, i) => d.write(t, { x: tabX(i), y: tabY, size: u(13), weight: 500, color: theme.softText }));
      const strong = c.items.map((t, i) => d.write(t, { x: tabX(i), y: tabY, size: u(13), weight: 500 }));
      const content = d.write(c.content, { x: 0, y: top + u(88), size: u(15), weight: 500, font: theme.title });
      return (em) => {
        const [from, until] = [em + 8, em + 24];
        if (active !== 0) move(pill, 'positionX', [from, tabX(0)], [until, tabX(active)]);
        strong.forEach((l, i) => {
          if (i === 0 && active !== 0) move(l, 'opacity', [from, 1], [from + 6, 0]);
          else if (i === active && active !== 0) move(l, 'opacity', [until - 8, 0], [until, 1]);
          else if (i !== active) move(l, 'opacity', [em, 0], [em + 1, 0]);
        });
        smooth.forEach((l) => arrive([l], em, u(6)));
        arrive([content], active !== 0 ? until : em + 10, u(10));
        return until + 16;
      };
    });
  },

  command(c, o) {
    const { theme } = o;
    const u = units(o);
    const row = u(44);
    const w = Math.max(u(420), larger(o, c.results.map((r) => r.name), u(14)) + u(170));
    const h = u(62) + c.results.length * row + u(18);
    const top = -h / 2;
    const [e, dir] = [-w / 2 + u(22), w / 2 - u(22)];
    return build('Command bar', o, w, h, (d, _, wire) => {
      d.surface('Background', 0, 0, w, h, u(18));
      d.icon('search', e + u(9), top + u(32), u(20), theme.softText);
      const typed = d.write(c.typed, { left: e + u(30), y: top + u(32), size: u(15) });
      const kbdWidth = d.width('Ctrl K', u(11), 500, theme.mono) + u(18);
      d.box('Key', dir - kbdWidth / 2, top + u(32), kbdWidth, u(24), theme.background, u(7), { stroke: theme.border, strokeWidth: wire });
      d.write('Ctrl K', { x: dir - kbdWidth / 2, y: top + u(32), size: u(11), weight: 500, color: theme.softText, font: theme.mono });
      d.box('Line', 0, top + u(60), w, wire, theme.border, 0);
      const lines = c.results.map((r, i) => {
        const y = top + u(62) + row * i + row / 2 + u(4);
        const parts: Layer[] = [];
        if (i === 0) parts.push(d.box('Selected', 0, y, w - u(20), row - u(6), theme.softAccent, u(11)));
        parts.push(d.icon(r.icon, e + u(9), y, u(18), i === 0 ? theme.accent : theme.softText), d.write(r.name, { left: e + u(30), y, size: u(14), weight: i === 0 ? 600 : 400 }));
        const wide = d.width(r.shortcut, u(11), 500, theme.mono) + u(16);
        parts.push(d.box(`Shortcut ${i + 1}`, dir - wide / 2, y, wide, u(22), theme.surface, u(7), { stroke: theme.border, strokeWidth: wire }), d.write(r.shortcut, { x: dir - wide / 2, y, size: u(11), weight: 500, color: theme.softText, font: theme.mono }));
        return parts;
      });
      return (em) => {
        reveal(typed, em, Math.round(Math.min(22, 6 + c.typed.length * 2)));
        const end = em + Math.round(Math.min(22, 6 + c.typed.length * 2)) + 4;
        lines.forEach((l, i) => arrive(l, end + i * 6, u(8)));
        return end + lines.length * 6 + 14;
      };
    });
  },

  code(c, o) {
    const { theme } = o;
    const u = units(o);
    const row = u(26);
    const wide = Math.max(...c.lines.map((l) => o.measure(l, u(13), 400, 0, theme.mono)));
    const w = Math.max(u(380), wide + u(86));
    const h = u(52) + c.lines.length * row + u(18);
    const top = -h / 2;
    const marked = Math.round(c.highlight);
    return build('Code snippet', o, w, h, (d, _, wire) => {
      d.surface('Background', 0, 0, w, h, u(16));
      const tab = d.width(c.file, u(12), 500, theme.mono) + u(40);
      d.box('File tab', -w / 2 + u(18) + tab / 2, top + u(26), tab, u(28), theme.background, u(9));
      d.icon('code', -w / 2 + u(34), top + u(26), u(15), theme.accent);
      d.write(c.file, { left: -w / 2 + u(48), y: top + u(26), size: u(12), weight: 500, font: theme.mono });
      d.box('Line', 0, top + u(48), w, wire, theme.border, 0);
      if (marked >= 1 && marked <= c.lines.length) d.box('Highlighted line', 0, top + u(52) + row * (marked - 1) + row / 2, w - u(20), row, theme.softAccent, u(8));
      const texts = c.lines.map((t, i) => {
        const y = top + u(52) + row * i + row / 2;
        d.write(String(i + 1), { right: -w / 2 + u(44), y, size: u(12), color: theme.softText, font: theme.mono });
        return d.write(t, { left: -w / 2 + u(60), y, size: u(13), font: theme.mono });
      });
      return (em) => {
        let t = em;
        for (const l of texts) {
          const duration = Math.round(Math.min(18, 4 + l.text!.content.length / 3));
          reveal(l, t, duration);
          t += duration + 3;
        }
        return t + 10;
      };
    });
  },

  timeline(c, o) {
    const { theme } = o;
    const u = units(o);
    const step = u(56);
    const w = Math.max(u(340), larger(o, c.items.map((i) => i.text), u(14), 500) + u(120));
    const h = u(58) + c.items.length * step + u(8);
    const top = -h / 2;
    const dotX = -w / 2 + u(88);
    const y0 = top + u(66) + u(2);
    const gap = step * (c.items.length - 1);
    return build('Timeline', o, w, h, (d) => {
      d.surface('Background', 0, 0, w, h, u(18));
      const title = d.write(c.title, { left: -w / 2 + u(24), y: top + u(32), size: u(15), weight: 600, font: theme.title });
      const wire = d.box('Vertical line', dotX, y0 + gap / 2, u(2), gap, theme.border, 0);
      const items = c.items.map((item, i) => {
        const y = y0 + step * i;
        const last = i === c.items.length - 1;
        return [
          d.write(item.data, { right: dotX - u(18), y, size: u(12), color: theme.softText, font: theme.mono }),
          d.ball(`Dot ${i + 1}`, dotX, y, u(14), last ? theme.accent : theme.surface, { stroke: theme.accent, strokeWidth: u(2) }),
          d.write(item.text, { left: dotX + u(22), y, size: u(14), weight: last ? 600 : 400 }),
        ];
      });
      return (em) => {
        arrive([title], em, u(8));
        const each = 9;
        animate(wire, 'height', [em + 4, 1], [em + 4 + each * (items.length - 1), gap]);
        move(wire, 'positionY', [em + 4, y0], [em + 4 + each * (items.length - 1), y0 + gap / 2]);
        move(wire, 'opacity', [em + 4, 0], [em + 7, 1]);
        items.forEach((p, i) => {
          skip([p[1]], em + 4 + each * i, 30);
          arrive([p[0], p[2]], em + 6 + each * i, u(6));
        });
        return em + each * items.length + 18;
      };
    });
  },

  rating(c, o) {
    const { theme } = o;
    const u = units(o);
    const w = Math.max(u(330), larger(o, [c.phrase], u(14), 500) + u(52));
    const h = u(170);
    const top = -h / 2;
    const e = -w / 2 + u(26);
    const filled = Math.round(Math.min(5, Math.max(0, c.score)));
    return build('Rating', o, w, h, (d) => {
      d.surface('Background', 0, 0, w, h, u(18));
      const score = d.write(c.score.toFixed(1).replace('.', ','), { left: e, y: top + u(48), size: u(38), weight: 600, font: theme.title, tracking: -3 });
      const x0 = e + u(96);
      const stars = Array.from({ length: 5 }, (_, i) => star(o, `Star ${i + 1}`, x0 + u(12) + i * u(27), top + u(40), u(11), i < filled ? theme.accent : theme.border)).map((l) => d.enters(l));
      const summary = d.write(c.summary, { left: x0, y: top + u(66), size: u(11.5), color: theme.softText });
      const phrase = d.write(`“${c.phrase}”`, { left: e, y: h / 2 - u(40), size: u(14), weight: 500 });
      return (em) => {
        arrive([score], em, u(10));
        stars.forEach((s, i) => skip([s], em + 4 + i * 5, 20));
        arrive([summary], em + 26, u(6));
        arrive([phrase], em + 32, u(8));
        return em + 52;
      };
    });
  },

  meta(c, o) {
    const { theme } = o;
    const u = units(o);
    const [w, h] = [u(320), u(204)];
    const top = -h / 2;
    const [r, stroke] = [u(82), u(16)];
    const [cx, cy] = [0, top + u(52) + r];
    const q = Math.min(100, Math.max(0, c.progress)) / 100;
    return build('Goal gauge', o, w, h, (d) => {
      d.surface('Background', 0, 0, w, h, u(18));
      d.write(c.label, { left: -w / 2 + u(24), y: top + u(30), size: u(14), weight: 600 });
      const track = d.enters(path(o, 'Track', cx, cy, 2 * r, 2 * r, arc(r, -Math.PI / 2, Math.PI / 2), false, 'transparent', theme.softAccent, stroke));
      const full = d.enters(path(o, 'Filled', cx, cy, 2 * r, 2 * r, arc(r, -Math.PI / 2, -Math.PI / 2 + Math.max(0.05, Math.PI * q)), false, 'transparent', theme.accent, stroke));
      track.vector!.lineCap = full.vector!.lineCap = 'round';
      const value = d.write(c.value, { x: cx, y: cy - u(14), size: u(30), weight: 600, font: theme.title, tracking: -2 });
      const meta = d.write(c.meta, { x: cx, y: cy + u(18), size: u(12), color: theme.softText });
      return (em) => {
        reveal(full, em, 30);
        arrive([value], em + 10, u(10));
        arrive([meta], em + 18, u(6));
        return em + 46;
      };
    });
  },

  funnel(c, o) {
    const { theme } = o;
    const u = units(o);
    const row = u(46);
    const names = larger(o, c.stages.map((e) => e.name), u(13)) + u(12);
    const values = larger(o, c.stages.map((e) => e.value), u(13), 500) + u(12);
    const bar = u(170);
    const w = names + values + bar + u(76);
    const h = u(56) + c.stages.length * row + u(10);
    const top = -h / 2;
    const barX = -w / 2 + u(24) + names + u(8) + bar / 2;
    return build('Funnel', o, w, h, (d) => {
      d.surface('Background', 0, 0, w, h, u(18));
      const title = d.write(c.title, { left: -w / 2 + u(24), y: top + u(30), size: u(15), weight: 600, font: theme.title });
      const lines = c.stages.map((e, i) => {
        const y = top + u(56) + row * i + row / 2;
        const wide = Math.max(u(34), (bar * Math.min(100, e.pct)) / 100);
        return [
          d.write(e.name, { left: -w / 2 + u(24), y, size: u(13), color: theme.softText }),
          d.box(`Stage ${i + 1}`, barX, y, wide, u(26), blend(theme.accent, theme.softAccent, i / Math.max(1, c.stages.length)), u(8)),
          d.write(e.value, { right: w / 2 - u(24), y, size: u(13), weight: 500, font: theme.mono }),
        ];
      });
      return (em) => {
        arrive([title], em, u(8));
        lines.forEach((l, i) => {
          skip([l[1]], em + 4 + i * 7, 30);
          arrive([l[0], l[2]], em + 6 + i * 7, u(6));
        });
        return em + lines.length * 7 + 22;
      };
    });
  },

  heatmap(c, o) {
    const { theme } = o;
    const u = units(o);
    const [cel, gap] = [u(30), u(6)];
    const weeks = Math.ceil(c.values.length / 7);
    const grid = 7 * (cel + gap) - gap;
    const w = grid + u(52);
    const h = u(52) + u(24) + weeks * (cel + gap) - gap + u(24);
    const top = -h / 2;
    const x = (i: number) => -grid / 2 + cel / 2 + i * (cel + gap);
    return build('Heat map', o, w, h, (d) => {
      d.surface('Background', 0, 0, w, h, u(18));
      const title = d.write(c.title, { left: -w / 2 + u(26), y: top + u(30), size: u(14), weight: 600 });
      [...'DSTQQSS'].forEach((l, i) => d.write(l, { x: x(i), y: top + u(64), size: u(11), color: theme.softText }));
      const cells = c.values.map((v, i) => {
        const [col, lin] = [i % 7, Math.floor(i / 7)];
        return d.box(`Day ${i + 1}`, x(col), top + u(86) + lin * (cel + gap) + cel / 2, cel, cel, blend(theme.background, theme.accent, 0.12 + 0.88 * (Math.min(100, v) / 100)), u(8));
      });
      return (em) => {
        arrive([title], em, u(8));
        cells.forEach((l, i) => skip([l], em + 4 + (i % 7) * 2 + Math.floor(i / 7) * 4, 30));
        return em + 4 + 12 + weeks * 4 + 18;
      };
    });
  },

  status(c, o) {
    const { theme } = o;
    const u = units(o);
    const row = u(40);
    const w = Math.max(u(340), larger(o, c.items.map((i) => i.name), u(14)) + larger(o, c.items.map((i) => i.state), u(12)) + u(100));
    const h = u(92) + c.items.length * row + u(10);
    const top = -h / 2;
    return build('System status', o, w, h, (d, _, wire) => {
      d.surface('Background', 0, 0, w, h, u(18));
      d.box('Summary bar', 0, top + u(40), w - u(28), u(44), theme.softSuccess, u(12));
      const summary = [d.icon('check_circle', -w / 2 + u(40), top + u(40), u(20), theme.accent), d.write(c.summary, { left: -w / 2 + u(60), y: top + u(40), size: u(14), weight: 600 })];
      const items = c.items.map((item, i) => {
        const y = top + u(82) + row * i + row / 2;
        if (i) d.box(`Line ${i}`, 0, y - row / 2, w - u(48), wire, theme.border, 0);
        return [d.ball(`Dot ${i + 1}`, -w / 2 + u(30), y, u(9), theme.accent), d.write(item.name, { left: -w / 2 + u(46), y, size: u(14) }), d.write(item.state, { right: w / 2 - u(26), y, size: u(12), color: theme.softText })];
      });
      return (em) => {
        skip(summary, em, 70);
        items.forEach((l, i) => arrive(l, em + 8 + i * 6, u(8)));
        return em + items.length * 6 + 26;
      };
    });
  },

  date_range(c, o) {
    const { theme } = o;
    const u = units(o);
    const [cel, row] = [u(38), u(36)];
    const startsOn = Math.min(6, Math.max(0, Math.round(c.startsOn)));
    const weeks = Math.ceil((startsOn + 30) / 7);
    const w = 7 * cel + u(40);
    const h = u(54) + u(28) + weeks * row + u(16);
    const top = -h / 2;
    const x = (i: number) => -3 * cel + i * cel;
    const [ini, end] = [Math.min(c.start, c.end), Math.max(c.start, c.end)];
    return build('Date picker', o, w, h, (d) => {
      d.surface('Background', 0, 0, w, h, u(18));
      d.write(c.month, { x: 0, y: top + u(30), size: u(15), weight: 600, font: theme.title });
      [...'DSTQQSS'].forEach((l, i) => d.write(l, { x: x(i), y: top + u(66), size: u(11), color: theme.softText }));
      const range: Layer[] = [];
      const tips: Layer[][] = [];
      const position = (dia: number) => {
        const k = startsOn + dia - 1;
        return { col: k % 7, y: top + u(54) + u(28) + row * Math.floor(k / 7) + row / 2 };
      };
      for (let dia = 1; dia <= 30; dia++) {
        const { col, y } = position(dia);
        const tip = dia === ini || dia === end;
        if (dia >= ini && dia <= end && !tip) range.push(d.box(`Period ${dia}`, x(col), y, cel, u(30), theme.softAccent, 0));
        if (dia >= ini && dia <= end && tip) tips.push([d.ball(`Tip ${dia}`, x(col), y, u(32), theme.primary), d.write(String(dia), { x: x(col), y, size: u(12), weight: 600, color: theme.onPrimary })]);
        else d.write(String(dia), { x: x(col), y, size: u(12) });
      }
      return (em) => {
        skip(tips[0] ?? [], em, 40);
        range.forEach((l, i) => arrive([l], em + 6 + i * 3, 0));
        if (tips[1]) skip(tips[1], em + 6 + range.length * 3, 40);
        return em + 6 + range.length * 3 + 22;
      };
    });
  },
};
