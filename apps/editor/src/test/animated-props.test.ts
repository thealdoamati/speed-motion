import { describe, expect, it } from 'vitest';
import { INITIAL_STATE, editorReducer, type EditorState } from '../state/editorReducer';
import { createDemoLayers } from '../engine/demoScene';
import { evaluateAnimated, getPath, resolveAnimatedLayer } from '../engine/animatedProps';
import { isMaskActive } from '../engine/mask';
import type { Layer, PropKeyframe } from '../types/motion';

const easing = {
  in: { type: 'linear' as const, speed: 0, influence: 33 },
  out: { type: 'linear' as const, speed: 0, influence: 33 },
};
const kf = (frame: number, value: PropKeyframe['value']): PropKeyframe => ({ id: `k${frame}`, frame, value, easing });
const rect = (): Layer => ({
  ...createDemoLayers().find((l) => l.kind === 'rounded-rect')!,
  fill: '#000000',
  paint: undefined,
  effects: [{ id: 'fx1', type: 'dropShadow', enabled: true, color: '#000000', opacity: 30, x: 0, y: 0, blur: 10, spread: 0 }],
  animated: undefined,
});

describe('animated properties', () => {
  it('interpolates numbers, colors and mask points', () => {
    expect(evaluateAnimated([kf(0, 0), kf(10, 100)], 5)).toBe(50);
    expect(evaluateAnimated([kf(0, '#000000'), kf(10, '#ffffff')], 5)).toBe('#808080');
    const pt = (x: number) => ({ x, y: 0, inX: 0, inY: 0, outX: 0, outY: 0 });
    expect(evaluateAnimated([kf(0, [pt(0)]), kf(10, [pt(100)])], 5)).toEqual([pt(50)]);
    // before/after the ends: keyframe value
    expect(evaluateAnimated([kf(10, 7), kf(20, 9)], 0)).toBe(7);
  });

  it('resolves color, effect and mask at the frame', () => {
    const l: Layer = {
      ...rect(),
      mask: { enabled: true, shape: 'rect', points: [], follow: true, invert: false, x: 0, y: 0, width: 100, height: 100, radius: 0, feather: 0 },
      animated: { fill: [kf(0, '#000000'), kf(10, '#ffffff')], 'effect.fx1.blur': [kf(0, 0), kf(10, 40)], 'mask.x': [kf(0, 0), kf(10, 100)] },
    };
    const r = resolveAnimatedLayer(l, 5);
    expect(r.fill).toBe('#808080');
    expect(r.effects![0].blur).toBe(20);
    expect(r.mask!.x).toBe(50);
    expect(l.fill).toBe('#000000'); // base intacto
  });

  it('the diamond turns animation on; editing at the frame becomes a keyframe and keeps the base', () => {
    const base = rect();
    let s = { ...INITIAL_STATE, present: { ...INITIAL_STATE.present, layers: [base] }, currentFrame: 0 };
    s = editorReducer(s, { type: 'TOGGLE_PROP_KEYFRAME', layerId: base.id, path: 'fill', frame: 0 });
    expect(s.present.layers[0].animated!.fill).toHaveLength(1);
    s = editorReducer(s, { type: 'SET_FRAME', frame: 20 });
    s = editorReducer(s, { type: 'UPDATE_LAYER_APPEARANCE', layerId: base.id, patch: { fill: '#ff0000' }, recordHistory: true });
    const l = s.present.layers[0];
    expect(l.animated!.fill.map((k) => [k.frame, k.value])).toEqual([[0, '#000000'], [20, '#ff0000']]);
    expect(l.fill).toBe('#000000'); // base does not change
    expect(getPath(resolveAnimatedLayer(l, 20), 'fill')).toBe('#ff0000');
    // removing the last keyframe ends the animation keeping the value
    s = editorReducer(s, { type: 'REMOVE_PROP_KEYFRAME', layerId: base.id, path: 'fill', keyframeId: l.animated!.fill[0].id });
    s = editorReducer(s, { type: 'REMOVE_PROP_KEYFRAME', layerId: base.id, path: 'fill', keyframeId: s.present.layers[0].animated!.fill[0].id });
    expect(s.present.layers[0].animated?.fill).toBeUndefined();
    expect(s.present.layers[0].fill).toBe('#ff0000');
  });

  it('gradient stop: materializes the paint when animating', () => {
    const base = { ...rect(), fillSecondary: '#ffffff' };
    let s: EditorState = { ...INITIAL_STATE, present: { ...INITIAL_STATE.present, layers: [base] }, currentFrame: 0 };
    s = editorReducer(s, { type: 'TOGGLE_PROP_KEYFRAME', layerId: base.id, path: 'paint.stop.1.color', frame: 0 });
    expect(s.present.layers[0].paint?.stops).toHaveLength(2);
    expect(s.present.layers[0].animated!['paint.stop.1.color']).toHaveLength(1);
  });

  it('a pen mask only clips once closed', () => {
    const pts = [0, 1, 2].map((i) => ({ x: i * 10, y: i * 5, inX: 0, inY: 0, outX: 0, outY: 0 }));
    const l: Layer = { ...rect(), mask: { enabled: true, shape: 'path', points: pts, follow: true, invert: false, x: 0, y: 0, width: 100, height: 100, radius: 0, feather: 0, closed: false } };
    expect(isMaskActive(l)).toBe(false);
    expect(isMaskActive({ ...l, mask: { ...l.mask!, closed: true } })).toBe(true);
    expect(isMaskActive({ ...l, mask: { ...l.mask!, closed: undefined } })).toBe(true); // legado
  });
});
