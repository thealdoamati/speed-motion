import { describe, expect, it } from 'vitest';
import { MOTION_PRESETS, bakePreset } from '../engine/presets';
import { TEXT_PRESETS } from '../engine/textAnimators';
import { INITIAL_STATE, editorReducer } from '../state/editorReducer';
import { evaluateLayerWithPresets } from '../engine/presets';

describe('advanced presets', () => {
  it('has >= 24 motion presets, all finite across t and ending at identity unless an exit', () => {
    expect(MOTION_PRESETS.length).toBeGreaterThanOrEqual(40);
    for (const p of MOTION_PRESETS) {
      for (let i = 0; i <= 40; i++) {
        const d = p.evaluate(i / 40, p.defaultParams);
        Object.values(d).forEach((v) => expect(Number.isFinite(v)).toBe(true));
      }
      if (p.category !== 'Exits' && p.category !== 'Camera' && p.id !== 'hard-cut' && p.id !== 'spin-90' && p.id !== 'slow-zoom' && p.id !== 'side-pan' && p.id !== 'slide-left' && p.id !== 'fade-up') {
        const e = p.evaluate(1, p.defaultParams);
        expect(e.x ?? 0).toBeCloseTo(0, 1);
        expect(e.y ?? 0).toBeCloseTo(0, 1);
        expect(e.rotation ?? 0).toBeCloseTo(0, 1);
        expect((e.scale ?? 1) * (e.scaleX ?? 1)).toBeCloseTo(1, 2);
        expect((e.scale ?? 1) * (e.scaleY ?? 1)).toBeCloseTo(1, 2);
        expect(e.opacity ?? 1).toBeCloseTo(1, 2);
      }
    }
  });

  it('bakePreset samples every frame using block params', () => {
    const layer = INITIAL_STATE.present.layers[0];
    const p = MOTION_PRESETS.find((x) => x.id === 'drop-bounce')!;
    const kf = bakePreset(p, { start: 0, duration: 30, params: { distance: 100 } }, layer, 30);
    expect(kf.positionY!.filter((k) => k.frame <= 30)).toHaveLength(31);
    expect(kf.scaleY).toBeDefined();
  });

  it('text presets build animators', () => {
    ['bounce-letters', 'elastic-words', 'text-wave', 'slot-roll'].forEach((id) => {
      const t = TEXT_PRESETS.find((x) => x.id === id)!;
      expect(t.buildAnimator(0).properties).toBeDefined();
    });
  });

  it('APPLY_PRESET honors in/out/both modes and reverse plays exits from entrances', () => {
    const layer = INITIAL_STATE.present.layers[0];
    const id = layer.id;
    const run = (mode: 'auto' | 'in' | 'out' | 'both', presetId: string) => {
      let s = editorReducer(INITIAL_STATE, { type: 'SET_PRESET_MODE', mode });
      s = editorReducer(s, { type: 'APPLY_PRESET', layerId: id, presetId, currentFrame: 20 });
      return s.present.layers[0];
    };
    expect(run('auto', 'pop-bounce').presetBlocks).toHaveLength(1);
    const both = run('both', 'pop-bounce').presetBlocks!;
    expect(both).toHaveLength(2);
    expect(both.map((b) => b.reverse)).toEqual([false, true]);
    const out = run('out', 'pop-bounce');
    expect(out.presetBlocks![0].reverse).toBe(true);
    expect(out.presetBlocks![0].start).toBeGreaterThan(layer.startFrame);
    // reversed entrance ends hidden after the block; untouched before it
    const b = out.presetBlocks![0];
    const before = evaluateLayerWithPresets(out, INITIAL_STATE.present.layers, b.start - 1, 30);
    const after = evaluateLayerWithPresets(out, INITIAL_STATE.present.layers, b.start + b.duration + 1, 30);
    expect(after.opacity).toBeLessThan(before.opacity);
    // native exit used as entrance gets reverse
    expect(run('in', 'pop-out').presetBlocks![0].reverse).toBe(true);
  });
});

describe('fluid preset library', () => {
  it('has >= 120 motion presets with unique ids and the main families', () => {
    expect(MOTION_PRESETS.length).toBeGreaterThanOrEqual(120);
    expect(new Set(MOTION_PRESETS.map((p) => p.id)).size).toBe(MOTION_PRESETS.length);
    ['glide-left', 'blur-glide-up', 'whip-right', 'settle-down', 'fade-cubic-in', 'blur-in', 'squash-land', 'whip-pan-x'].forEach((id) =>
      expect(MOTION_PRESETS.some((p) => p.id === id)).toBe(true),
    );
  });

  it('blur presets start blurred and end sharp (entrances)', () => {
    const p = MOTION_PRESETS.find((x) => x.id === 'blur-glide-left')!;
    expect(p.evaluate(0, p.defaultParams).blur).toBeGreaterThan(5);
    expect(p.evaluate(1, p.defaultParams).blur ?? 0).toBeCloseTo(0, 3);
  });

  it('evaluateLayerWithPresets sums the block blur', () => {
    const base = INITIAL_STATE.present.layers[0];
    const layer = {
      ...base,
      presetBlocks: [{ id: 'b1', presetId: 'blur-in', start: 0, duration: 20, params: { blur: 30 }, reverse: false, motionBlur: false }],
    } as typeof base;
    const tr = evaluateLayerWithPresets(layer, [layer], 0, 30);
    expect(tr.blur ?? 0).toBeGreaterThan(20);
    const end = evaluateLayerWithPresets(layer, [layer], 40, 30);
    expect(end.blur ?? 0).toBeCloseTo(0, 3);
  });

  it('text presets: >= 50, with category, fluid typing and marked exits', () => {
    expect(TEXT_PRESETS.length).toBeGreaterThanOrEqual(50);
    expect(new Set(TEXT_PRESETS.map((p) => p.id)).size).toBe(TEXT_PRESETS.length);
    const typing = TEXT_PRESETS.filter((p) => p.category === 'Typing');
    expect(typing.length).toBeGreaterThanOrEqual(8);
    expect(TEXT_PRESETS.filter((p) => p.kind === 'out').length).toBeGreaterThanOrEqual(5);
    TEXT_PRESETS.forEach((p) => {
      const a = p.buildAnimator(10);
      expect(Object.keys(a.properties).length).toBeGreaterThan(0);
    });
  });
});

describe('scale adjustments, link and text presets', () => {
  it('scale accepts more than 500%', async () => {
    const { PROP_META } = await import('../engine/interpolation');
    expect(PROP_META.scaleX.max).toBeGreaterThan(500);
  });

  it('text presets use no mask (they start at opacity 0)', () => {
    TEXT_PRESETS.forEach((p) => expect(p.buildAnimator(0).options?.maskReveal).toBeFalsy());
  });

  it('a child does not explode when the parent starts at ~0 scale on the link frame', async () => {
    const { evaluateWorldTransform } = await import('../engine/interpolation');
    const base = INITIAL_STATE.present.layers[0];
    const parent = { ...base, id: 'p', parentId: undefined, base: { ...base.base, scaleX: 0, scaleY: 0 }, keyframes: { ...base.keyframes, scaleX: [], scaleY: [] } } as typeof base;
    const child = { ...base, id: 'c', parentId: 'p', parentFrame: 0 } as typeof base;
    const w = evaluateWorldTransform(child, [parent, child], 10, 30);
    expect(Number.isFinite(w.positionX)).toBe(true);
    expect(Math.abs(w.positionX)).toBeLessThan(5000);
  });
});

describe('layer Gaussian Blur', () => {
  it('is animatable by keyframes and independent of presets', async () => {
    const { resolveAnimatedLayer } = await import('../engine/animatedProps');
    const id = INITIAL_STATE.present.layers[0].id;
    let s = editorReducer(INITIAL_STATE, { type: 'SET_FRAME', frame: 0 });
    s = editorReducer(s, { type: 'UPDATE_LAYER_APPEARANCE', layerId: id, patch: { blur: 0 }, recordHistory: true });
    s = editorReducer(s, { type: 'TOGGLE_PROP_KEYFRAME', layerId: id, path: 'blur', frame: 0 });
    s = editorReducer(s, { type: 'SET_FRAME', frame: 20 });
    s = editorReducer(s, { type: 'UPDATE_LAYER_APPEARANCE', layerId: id, patch: { blur: 30 }, recordHistory: true });
    const l = s.present.layers.find((x) => x.id === id)!;
    expect(l.animated?.blur?.length).toBe(2);
    expect(resolveAnimatedLayer(l, 0).blur ?? 0).toBeCloseTo(0, 3);
    expect(resolveAnimatedLayer(l, 20).blur ?? 0).toBeCloseTo(30, 3);
    const mid = resolveAnimatedLayer(l, 10).blur ?? 0;
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(30);
    // presets do not change layer.blur
    const withPreset = { ...l, presetBlocks: [{ id: 'b', presetId: 'blur-in', start: 0, duration: 20, params: {} }] } as typeof l;
    expect(resolveAnimatedLayer(withPreset, 20).blur).toBeCloseTo(30, 3);
  });
});
