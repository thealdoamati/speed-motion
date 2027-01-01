/**
 * Trimming the logo: many site SVGs have the drawing loose inside a larger box (e.g. `viewBox="0 0 56 40"`
 * and the drawing only spans x=12 to 56). Centered by the box, the logo looks off. Here the `viewBox` becomes the drawing's.
 * Pure: reads the shapes (`path`, `rect`, `circle`, `ellipse`, `line`, `polygon`, `polyline`) without rendering.
 */

type Box = { x0: number; y0: number; x1: number; y1: number };

const joint = (c: Box | undefined, x: number, y: number): Box => (c ? { x0: Math.min(c.x0, x), y0: Math.min(c.y0, y), x1: Math.max(c.x1, x), y1: Math.max(c.y1, y) } : { x0: x, y0: y, x1: x, y1: y });

/** Box of the points of a `d` (includes curve control points: never cuts). Undefined if it has an arc or something unreadable. */
function pathBounds(d: string): Box | undefined {
  const pieces = [...d.matchAll(/([MmLlHhVvCcSsQqTtAaZz])|(-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)/gi)];
  let box: Box | undefined;
  let [x, y, sx, sy] = [0, 0, 0, 0];
  let i = 0;
  const number = () => {
    const p = pieces[i];
    if (!p || p[1]) return undefined;
    i++;
    return parseFloat(p[2]);
  };
  const point = (px: number, py: number) => (box = joint(box, px, py));
  while (i < pieces.length) {
    const cmd = pieces[i][1];
    if (!cmd) return undefined;
    i++;
    const rel = cmd === cmd.toLowerCase();
    const k = cmd.toUpperCase();
    if (k === 'A') return undefined;
    if (k === 'Z') {
      [x, y] = [sx, sy];
      continue;
    }
    const size = { M: 2, L: 2, T: 2, H: 1, V: 1, S: 4, Q: 4, C: 6 }[k as 'M']!;
    let firstOne = true;
    for (;;) {
      const n: number[] = [];
      for (let j = 0; j < size; j++) {
        const v = number();
        if (v === undefined) break;
        n.push(v);
      }
      if (n.length === 0 && !firstOne) break;
      if (n.length < size) return undefined;
      firstOne = false;
      const [ox, oy] = rel ? [x, y] : [0, 0];
      if (k === 'H') x = rel ? x + n[0] : n[0];
      else if (k === 'V') y = rel ? y + n[0] : n[0];
      else {
        for (let j = 0; j + 1 < n.length - 2 + 2; j += 2) {
          // all pairs, the last one is the end point
          if (j + 1 < n.length) point(ox + n[j], oy + n[j + 1]);
        }
        x = ox + n[n.length - 2];
        y = oy + n[n.length - 1];
      }
      point(x, y);
      if (k === 'M') {
        [sx, sy] = [x, y];
        // pairs following an M are lines
      }
      if (pieces[i]?.[1] || i >= pieces.length) break;
    }
  }
  return box;
}

const nums = (t: string) => (t.match(/-?(?:\d+\.?\d*|\.\d+)/g) ?? []).map(Number);
const attribute = (tag: string, name: string) => {
  const v = new RegExp(`\\s${name}\\s*=\\s*"([^"]*)"`, 'i').exec(tag)?.[1];
  return v === undefined ? undefined : parseFloat(v);
};

/** The box of the whole SVG drawing; undefined when it cannot be known for sure (transform, arc, thick stroke style...). */
export function drawingBounds(svg: string): Box | undefined {
  if (/\stransform\s*=|<(?:use|image|text|mask|clipPath|filter)\b/i.test(svg)) return undefined;
  let box: Box | undefined;
  const addUp = (c: Box | undefined) => {
    if (!c) throw new Error('unreadable');
    box = joint(joint(box, c.x0, c.y0), c.x1, c.y1);
  };
  try {
    for (const m of svg.matchAll(/<path\b[^>]*>/gi)) {
      const d = /\sd\s*=\s*"([^"]*)"/i.exec(m[0])?.[1];
      if (d) addUp(pathBounds(d));
    }
    for (const m of svg.matchAll(/<rect\b[^>]*>/gi)) {
      const [x, y, w, h] = [attribute(m[0], 'x') ?? 0, attribute(m[0], 'y') ?? 0, attribute(m[0], 'width'), attribute(m[0], 'height')];
      if (w === undefined || h === undefined) throw new Error('unreadable');
      addUp({ x0: x, y0: y, x1: x + w, y1: y + h });
    }
    for (const m of svg.matchAll(/<circle\b[^>]*>/gi)) {
      const [cx, cy, r] = [attribute(m[0], 'cx') ?? 0, attribute(m[0], 'cy') ?? 0, attribute(m[0], 'r')];
      if (r === undefined) throw new Error('unreadable');
      addUp({ x0: cx - r, y0: cy - r, x1: cx + r, y1: cy + r });
    }
    for (const m of svg.matchAll(/<ellipse\b[^>]*>/gi)) {
      const [cx, cy, rx, ry] = [attribute(m[0], 'cx') ?? 0, attribute(m[0], 'cy') ?? 0, attribute(m[0], 'rx'), attribute(m[0], 'ry')];
      if (rx === undefined || ry === undefined) throw new Error('unreadable');
      addUp({ x0: cx - rx, y0: cy - ry, x1: cx + rx, y1: cy + ry });
    }
    for (const m of svg.matchAll(/<(?:polygon|polyline)\b[^>]*>/gi)) {
      const n = nums(/\spoints\s*=\s*"([^"]*)"/i.exec(m[0])?.[1] ?? '');
      if (n.length < 4) throw new Error('unreadable');
      for (let j = 0; j + 1 < n.length; j += 2) addUp({ x0: n[j], y0: n[j + 1], x1: n[j], y1: n[j + 1] });
    }
    for (const m of svg.matchAll(/<line\b[^>]*>/gi)) {
      const [a, b, c, d] = ['x1', 'y1', 'x2', 'y2'].map((k) => attribute(m[0], k));
      if ([a, b, c, d].some((v) => v === undefined)) throw new Error('unreadable');
      addUp({ x0: Math.min(a!, c!), y0: Math.min(b!, d!), x1: Math.max(a!, c!), y1: Math.max(b!, d!) });
    }
  } catch {
    return undefined;
  }
  return box;
}

/**
 * The same SVG with the drawing's `viewBox`. Only trims when there is real spare room (more than 3% of the box on a side) and
 * the drawing is certain; a `stroke` thickens the drawing, so the box gets half the width as slack.
 */
export function trimLogo(svg: string): string {
  const rootNode = /^<svg\b[^>]*>/i.exec(svg)?.[0];
  const vb = rootNode && /\sviewBox\s*=\s*"\s*([-\d.]+)[\s,]+([-\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*"/i.exec(rootNode);
  if (!rootNode || !vb) return svg;
  const [vx, vy, vw, vh] = [Number(vb[1]), Number(vb[2]), Number(vb[3]), Number(vb[4])];
  const c = drawingBounds(svg);
  if (!c || !(vw > 0 && vh > 0)) return svg;
  const stroke = /\sstroke\s*=\s*"(?!none)[^"]+"/i.test(svg) ? Math.max(0, ...[...svg.matchAll(/stroke-width\s*=\s*"([\d.]+)"/gi)].map((m) => Number(m[1]))) / 2 || 1 : 0;
  const [x0, y0, x1, y1] = [Math.max(vx, c.x0 - stroke), Math.max(vy, c.y0 - stroke), Math.min(vx + vw, c.x1 + stroke), Math.min(vy + vh, c.y1 + stroke)];
  if (x1 <= x0 || y1 <= y0) return svg;
  const leftover = Math.max(x0 - vx, vx + vw - x1) / vw;
  const leftoverY = Math.max(y0 - vy, vy + vh - y1) / vh;
  if (leftover < 0.03 && leftoverY < 0.03) return svg;
  const f = (n: number) => String(Math.round(n * 1000) / 1000);
  return svg.replace(/(\sviewBox\s*=\s*)"[^"]*"/i, `$1"${f(x0)} ${f(y0)} ${f(x1 - x0)} ${f(y1 - y0)}"`);
}

/**
 * A bitmap logo (PNG, JPEG, WebP) does not change color by itself. On a dark background: with transparency (`data-alpha`) it is
 * painted white, keeping the transparency; without it, it gets a light plate so it does not disappear.
 */
export function logoOnPlate(svg: string): string {
  const rootNode = /^<svg\b[^>]*>/i.exec(svg)?.[0];
  const vb = rootNode && /\sviewBox\s*=\s*"\s*([-\d.]+)[\s,]+([-\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*"/i.exec(rootNode);
  if (!rootNode || !vb || !/<image\b/i.test(svg)) return svg;
  if (/\sdata-alpha="1"/.test(rootNode)) {
    const filter = '<filter id="white" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 1 0"/></filter>';
    return svg.replace(/<image\b/i, '<image filter="url(#white)"').replace(/^(<svg\b[^>]*>)/i, `$1<defs>${filter}</defs>`);
  }
  const [x, y, w, h] = [Number(vb[1]), Number(vb[2]), Number(vb[3]), Number(vb[4])];
  const p = Math.max(w, h) * 0.12;
  const core = svg.replace(/^<svg\b[^>]*>/i, '').replace(/<\/svg>\s*$/i, '');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x - p} ${y - p} ${w + 2 * p} ${h + 2 * p}"><rect x="${x - p}" y="${y - p}" width="${w + 2 * p}" height="${h + 2 * p}" rx="${p}" fill="#ffffff"/>${core}</svg>`;
}
