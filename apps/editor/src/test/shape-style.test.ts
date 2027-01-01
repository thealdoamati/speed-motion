import { describe, expect, it } from 'vitest';
import { createDemoLayers } from '../engine/demoScene';
import {
  defaultEffect,
  defaultGlass,
  effectsPad,
  glassLens,
  glassMap,
  needsShapeCanvas,
  parseColor,
  resolveEffects,
  resolvePaint,
  rgba,
} from '../engine/shapeStyle';
import type { Layer } from '../types/motion';

const rect = (): Layer => ({
  ...createDemoLayers().find((l) => l.kind === 'rounded-rect')!,
  fillSecondary: undefined,
  paint: undefined,
  effects: undefined,
});

describe('shapeStyle', () => {
  it('compat: fillSecondary becomes linear 135° and rounded-rect keeps the default shadow', () => {
    const l = { ...rect(), fillSecondary: '#A855F7' };
    const p = resolvePaint(l);
    expect(p.type).toBe('linear');
    expect(p.angle).toBe(135);
    expect(p.stops).toHaveLength(2);
    expect(resolveEffects(l)[0]).toMatchObject({ type: 'dropShadow', y: 24, blur: 60 });
  });

  it('explicit effects (even empty) replace the default shadow', () => {
    expect(resolveEffects({ ...rect(), effects: [] })).toHaveLength(0);
    expect(needsShapeCanvas({ ...rect(), effects: [] })).toBe(false);
  });

  it('needsShapeCanvas: gradient, glass or effect turn on canvas rendering', () => {
    const base = { ...rect(), effects: [] as Layer['effects'] };
    expect(needsShapeCanvas({ ...base, paint: { type: 'radial', angle: 0, cx: 0.5, cy: 0.5, stops: [] } })).toBe(true);
    expect(needsShapeCanvas({ ...base, paint: { type: 'glass', angle: 0, cx: 0.5, cy: 0.5, stops: [], glass: defaultGlass('clear') } })).toBe(true);
    expect(needsShapeCanvas({ ...base, effects: [defaultEffect('outerGlow', 'g')] })).toBe(true);
    expect(needsShapeCanvas({ ...base, effects: [{ ...defaultEffect('outerGlow', 'g'), enabled: false }] })).toBe(false);
  });

  it('effectsPad covers blur, spread and offset', () => {
    const l = { ...rect(), effects: [{ ...defaultEffect('dropShadow', 's'), blur: 50, y: 30, spread: 10 }] };
    expect(effectsPad(l)).toBeGreaterThanOrEqual(50 * 1.6 + 10 + 30);
  });

  it('colors: hex, rgba and opacity', () => {
    expect(parseColor('#fff')).toEqual([255, 255, 255, 1]);
    expect(parseColor('#FF000080')[3]).toBeCloseTo(0.5, 1);
    expect(rgba('#000000', 35)).toBe('rgba(0, 0, 0, 0.35)');
  });

  it('refraction map: zero in the core, samples from inside near the edge, gone with refraction 0', () => {
    const l = { ...rect(), width: 200, height: 120, cornerRadius: 30, effects: [] as Layer['effects'] };
    const g = defaultGlass('regular');
    const m = glassMap(l, g, 1);
    const at = (x: number, y: number) => y * m.width + x;
    expect(m.dx[at(100, 60)]).toBe(0);
    expect(m.dy[at(100, 60)]).toBe(0);
    expect(m.dx[at(1, 60)]).toBeGreaterThan(1); // left edge: reads further inward (right)
    expect(m.dx[at(198, 60)]).toBeLessThan(-1);
    expect(m.dy[at(100, 1)]).toBeGreaterThan(1); // top edge: reads downward
    expect(Math.max(...m.dx.map(Math.abs))).toBeLessThanOrEqual(glassLens(200, 120, g).maxDisp + 1e-6);
    const none = glassMap(l, { ...g, refraction: 0 }, 1);
    expect(Math.max(...none.dx.map(Math.abs))).toBe(0);
  });

  it('glass variants have distinct presets', () => {
    expect(defaultGlass('clear').blur).toBeLessThan(defaultGlass('frosted').blur);
    expect(defaultGlass('tinted').tintOpacity).toBeGreaterThan(defaultGlass('regular').tintOpacity);
  });
});
