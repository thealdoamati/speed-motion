import { describe, expect, it } from 'vitest';
import { LayerSchema } from '@speed-motion/schema';
import { createSvgLayerFromMarkup } from '../engine/demoScene';
import { readSvg, readPath, splitIntoParts } from '../engine/vector';
import { editorReducer, INITIAL_STATE } from '../state/editorReducer';

const svg = (body: string, viewBox = '0 0 100 100') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${body}</svg>`;

const LOGO = svg(
  '<style>.brand{fill:#ff3c00}</style>' +
    '<g id="simbolo" transform="translate(10 20)"><rect class="brand" width="20" height="20" rx="4"/></g>' +
    '<path id="nome" fill="#111" d="M50 20h10v20h-10z M70 20h10v20h-10z"/>',
);

const bbox = (points: { x: number; y: number }[]) => [
  Math.min(...points.map((p) => p.x)),
  Math.min(...points.map((p) => p.y)),
  Math.max(...points.map((p) => p.x)),
  Math.max(...points.map((p) => p.y)),
];

describe('reading SVG in parts', () => {
  it('reads relative commands, curves and closing', () => {
    const [sub] = readPath('M10,10 l10 0 0 10 h-10 z');
    expect(sub.closed).toBe(true);
    expect(sub.points.map((p) => [p.x, p.y])).toEqual([[10, 10], [20, 10], [20, 20], [10, 20]]);
    const [q] = readPath('M0 0 Q 15 30 30 0 T 60 0');
    expect(q.points).toHaveLength(3);
    expect(q.points[0].outY).toBeCloseTo(20);
    expect(q.points[2].inY).toBeCloseTo(-20);
  });

  it('the arc arrives at the right point and passes through the top', () => {
    const [sub] = readPath('M0 0 A 10 10 0 0 1 20 0');
    const last = sub.points[sub.points.length - 1];
    expect([last.x, last.y]).toEqual([20, 0]);
    expect(Math.min(...sub.points.map((p) => p.y))).toBeCloseTo(-10);
  });

  it('applies transforms, style classes and separates letters that do not touch', () => {
    const r = readSvg(LOGO);
    expect(r.reason).toBeUndefined();
    expect(r.parts.map((p) => p.name)).toEqual(['simbolo', 'nome 1', 'nome 2']);
    expect(r.parts[0].fill).toBe('#ff3c00');
    expect(r.parts[1].fill).toBe('#111111');
    expect(bbox(r.parts[0].paths[0].points)).toEqual([10, 20, 30, 40]);
  });

  it('a hole stays in the same part', () => {
    const r = readSvg(svg('<path d="M10 10h40v40h-40z M20 20v20h20v-20z"/>'));
    expect(r.parts).toHaveLength(1);
    expect(r.parts[0].paths).toHaveLength(2);
  });

  it('keeps the linear gradient', () => {
    const r = readSvg(
      svg(
        '<defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="100" y2="0">' +
          '<stop offset="0" stop-color="#000"/><stop offset="100%" stop-color="white" stop-opacity="0.5"/></linearGradient></defs>' +
          '<circle cx="50" cy="50" r="40" fill="url(#g)"/>',
      ),
    );
    expect(r.parts[0].gradient).toMatchObject({
      type: 'linear',
      coords: [0, 0, 100, 0],
      stops: [{ pos: 0, color: '#000000' }, { pos: 1, color: '#ffffff80' }],
    });
  });

  it('accepts the full screen clip Figma adds', () => {
    const r = readSvg(
      svg(
        '<g clip-path="url(#c)"><rect width="10" height="10"/></g>' +
          '<defs><clipPath id="c"><rect width="100" height="100"/></clipPath></defs>',
      ),
    );
    expect(r.parts).toHaveLength(1);
  });

  it.each([
    ['<image href="a.png" width="10" height="10"/>', /image/],
    ['<text x="0" y="10">Oi</text>', /text/],
    ['<rect width="10" height="10" filter="url(#f)"/>', /filter/],
    ['<g mask="url(#m)"><rect width="10" height="10"/></g>', /mask/],
    ['', /No shape/],
  ])('explains what cannot be separated: %s', (body, reason) => {
    const r = readSvg(svg(body));
    expect(r.reason).toMatch(reason);
    expect(r.parts).toEqual([]);
  });
});

describe('separating the layer', () => {
  const layer = () => ({ ...createSvgLayerFromMarkup(LOGO, 'logo.svg', 90), width: 400, height: 400 });

  it('creates a group with the parts at the same place as the original', () => {
    const r = splitIntoParts(layer(), LOGO);
    expect(r.reason).toBeUndefined();
    const [control, ...parts] = r.layers!;
    expect(control.kind).toBe('null');
    expect(control.isGroup).toBe(true);
    expect(control.keyframes.scaleX).toHaveLength(2);
    // the last SVG shape sits on top
    expect(parts.map((p) => p.name)).toEqual(['nome 2', 'nome 1', 'simbolo']);
    const symbol = parts[2];
    // viewBox 100 in a 400 box: scale 4; symbol center (20,30) → (-120,-80)
    expect([symbol.width, symbol.height]).toEqual([80, 80]);
    expect([symbol.base.positionX, symbol.base.positionY]).toEqual([-120, -80]);
    expect(symbol.parentId).toBe(control.id);
    // the animation (opacity included) stays on the group
    expect(control.keyframes.opacity).toHaveLength(2);
    expect(symbol.keyframes.opacity).toHaveLength(0);
    expect(r.layers!.every((l) => LayerSchema.safeParse(l).success)).toBe(true);
  });

  it('separating is a single undo step', () => {
    const original = layer();
    const start = editorReducer(INITIAL_STATE, { type: 'ADD_LAYERS', layers: [original] });
    const done = editorReducer(start, { type: 'SEPARATE_SVG', layerId: original.id, markup: LOGO });
    expect(done.present.layers.filter((l) => l.kind === 'path')).toHaveLength(3);
    expect(done.present.layers.find((l) => l.id === original.id)!.kind).toBe('null');
    const undone = editorReducer(done, { type: 'UNDO' });
    expect(undone.present.layers).toEqual(start.present.layers);
  });

  it('when it cannot be separated, the layer stays as it is and warns', () => {
    const original = { ...layer(), svgMarkup: svg('<text>Oi</text>') };
    const start = editorReducer(INITIAL_STATE, { type: 'ADD_LAYERS', layers: [original] });
    const done = editorReducer(start, { type: 'SEPARATE_SVG', layerId: original.id, markup: original.svgMarkup });
    expect(done.present).toBe(start.present);
    expect(done.toasts.length).toBeGreaterThan(start.toasts.length);
  });
});
