import { describe, expect, it } from 'vitest';
import { PaintSchema } from '@speed-motion/schema';
import { createDemoLayers } from '../engine/demoScene';
import { FLUID_PALETTES, MAX_FLUID_COLORS, defaultFluid, fluidUniforms } from '../engine/fluid';
import { needsShapeCanvas, resolvePaint } from '../engine/shapeStyle';
import type { Layer, Paint } from '../types/motion';

const paint = (extra: Partial<Paint> = {}): Paint => ({
  type: 'fluid',
  angle: 135,
  cx: 0.5,
  cy: 0.5,
  stops: FLUID_PALETTES[0].stops,
  fluid: defaultFluid(),
  ...extra,
});

const shape = (p: Paint): Layer => ({
  ...createDemoLayers().find((l) => l.kind === 'rounded-rect')!,
  paint: p,
  effects: [],
});

describe('fluid background', () => {
  it('the project saves it and refuses impossible values', () => {
    expect(PaintSchema.parse({ type: 'fluid', fluid: {} }).fluid).toEqual(defaultFluid());
    expect(PaintSchema.safeParse({ type: 'fluid', fluid: { speed: 500 } }).success).toBe(false);
  });

  it('there are ready palettes, and without colors or settings it uses the default', () => {
    expect(FLUID_PALETTES.length).toBeGreaterThanOrEqual(4);
    const p = resolvePaint(shape(paint({ stops: [], fluid: undefined })));
    expect(p.stops).toEqual(FLUID_PALETTES[0].stops);
    expect(p.fluid).toEqual(defaultFluid());
    expect(needsShapeCanvas(shape(paint()))).toBe(true);
  });

  it('the same instant always comes out identical, and time moves the drawing', () => {
    const a = fluidUniforms(paint(), 1920, 1080, 1.5);
    expect(fluidUniforms(paint(), 1920, 1080, 1.5)).toEqual(a);
    expect(fluidUniforms(paint(), 1920, 1080, 2).time).not.toBe(a.time);
  });

  it('with speed 0 it stays still', () => {
    const still = paint({ fluid: { ...defaultFluid(), speed: 0 } });
    expect(fluidUniforms(still, 800, 600, 0)).toEqual(fluidUniforms(still, 800, 600, 9));
  });

  it('uses the colors in order, up to the limit', () => {
    const stops = Array.from({ length: 9 }, (_, i) => ({ pos: (8 - i) / 8, color: '#ff0000', opacity: 100 }));
    const u = fluidUniforms(paint({ stops }), 800, 600, 0);
    expect(u.positions).toHaveLength(MAX_FLUID_COLORS);
    expect(u.positions).toEqual([...u.positions].sort((x, y) => x - y));
    expect(u.colors[0]).toEqual([1, 0, 0, 1]);
  });
});
