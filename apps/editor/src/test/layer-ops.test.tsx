import { describe, expect, it } from 'vitest';
import { INITIAL_STATE, editorReducer } from '../state/editorReducer';
import { evaluateLayerTransform } from '../engine/interpolation';

const add = (state: typeof INITIAL_STATE, layerId: string, presetId: string, start: number, duration: number) =>
  editorReducer(state, { type: 'ADD_PRESET_BLOCK', layerId, presetId, start, duration, params: {} });

describe('preset replace, layer reorder, layer split', () => {
  it('new preset block replaces overlapping blocks, keeps non-overlapping', () => {
    const id = INITIAL_STATE.present.layers[0].id;
    let s = add(INITIAL_STATE, id, 'fade-up', 0, 15);
    s = add(s, id, 'slide-left', 10, 16); // entrance overlaps entrance -> replaces
    expect(s.present.layers[0].presetBlocks!.map((b) => b.presetId)).toEqual(['slide-left']);
    s = add(s, id, 'fade-down', 40, 10); // no overlap -> kept
    expect(s.present.layers[0].presetBlocks).toHaveLength(2);
  });

  it('effects (emphasis) do not replace entrances/exits and turn on layer motion blur', () => {
    const id = INITIAL_STATE.present.layers[0].id;
    let s = add(INITIAL_STATE, id, 'fade-up', 0, 15);
    s = add(s, id, 'pulse', 5, 16);
    expect(s.present.layers[0].presetBlocks!.map((b) => b.presetId)).toEqual(['fade-up', 'pulse']);
    expect(s.present.layers[0].motionBlur).toBe(true);
  });

  it('ALIGN_LAYER centers and touches the composition edges', () => {
    const l0 = INITIAL_STATE.present.layers[0];
    const fps = INITIAL_STATE.present.project.fps;
    let s = editorReducer(INITIAL_STATE, { type: 'ALIGN_LAYER', layerId: l0.id, h: 'center', v: 'middle' });
    const c = evaluateLayerTransform(s.present.layers[0], s.currentFrame, fps);
    const off = -(c.anchorX ?? 0) * (c.scaleX / 100);
    expect(c.positionX + off * Math.cos((c.rotation * Math.PI) / 180)).toBeCloseTo(0, 0);
    s = editorReducer(INITIAL_STATE, { type: 'ALIGN_LAYER', layerId: l0.id, h: 'left' });
    expect(evaluateLayerTransform(s.present.layers[0], s.currentFrame, fps).positionX).toBeLessThan(0);
    expect(s.past.length).toBe(INITIAL_STATE.past.length + 1);
  });

  it('MOVE_LAYER reorders (before/after target) and supports undo', () => {
    const ids = INITIAL_STATE.present.layers.map((l) => l.id);
    let s = editorReducer(INITIAL_STATE, { type: 'MOVE_LAYER', id: ids[0], targetId: ids[2], after: true });
    expect(s.present.layers.map((l) => l.id)).toEqual([ids[1], ids[2], ids[0], ids[3]]);
    s = editorReducer(s, { type: 'UNDO' });
    expect(s.present.layers.map((l) => l.id)).toEqual(ids);
  });

  it('SPLIT_LAYER cuts into two contiguous layers keeping keyframes', () => {
    const src = INITIAL_STATE.present.layers.find((l) => l.endFrame - l.startFrame > 20)!;
    const f = src.startFrame + 10;
    const s = editorReducer(INITIAL_STATE, { type: 'SPLIT_LAYER', layerId: src.id, frame: f });
    expect(s.present.layers).toHaveLength(INITIAL_STATE.present.layers.length + 1);
    const a = s.present.layers.find((l) => l.id === src.id)!;
    const b = s.present.layers.find((l) => l.id === s.present.selectedLayerId)!;
    expect(a.endFrame).toBe(f - 1);
    expect(b.startFrame).toBe(f);
    expect(b.endFrame).toBe(src.endFrame);
    expect(b.keyframes.positionX.length).toBe(src.keyframes.positionX.length);
    // invalid cut (at start) is a no-op
    expect(editorReducer(INITIAL_STATE, { type: 'SPLIT_LAYER', layerId: src.id, frame: src.startFrame })).toBe(INITIAL_STATE);
  });
});

describe('fps and text animators', () => {
  it('SET_FPS keeps time in seconds', () => {
    const before = INITIAL_STATE.present;
    const s = editorReducer(INITIAL_STATE, { type: 'SET_FPS', fps: 60 });
    expect(s.present.project.fps).toBe(60);
    expect(s.present.project.totalFrames).toBe(before.project.totalFrames * 2);
    expect(s.present.layers[0].endFrame).toBe(before.layers[0].endFrame * 2);
    const k0 = before.layers[0].keyframes.positionX?.[1]?.frame;
    if (k0 !== undefined) expect(s.present.layers[0].keyframes.positionX?.[1]?.frame).toBe(k0 * 2);
    const back = editorReducer(s, { type: 'SET_FPS', fps: 30 });
    expect(back.present.project.totalFrames).toBe(before.project.totalFrames);
  });

  it('APPLY_TEXT_PRESET creates a reverse animator on exit and SET_TEXT_ANIMATOR_SPAN resizes it', () => {
    let s = INITIAL_STATE;
    const textLayer = s.present.layers.find((l) => l.kind === 'text');
    if (!textLayer) return;
    s = editorReducer(s, { type: 'SET_PRESET_MODE', mode: 'out' });
    s = editorReducer(s, { type: 'APPLY_TEXT_PRESET', layerId: textLayer.id, presetId: 'text-fade-up' });
    const anims = s.present.layers.find((l) => l.id === textLayer.id)!.text!.animators;
    const a = anims[anims.length - 1];
    expect(a.reverse).toBe(true);
    s = editorReducer(s, { type: 'SET_TEXT_ANIMATOR_SPAN', layerId: textLayer.id, animatorId: a.id, start: 10, end: 40, recordHistory: true });
    const moved = s.present.layers.find((l) => l.id === textLayer.id)!.text!.animators.find((x) => x.id === a.id)!;
    const frames = Object.values(moved.properties).flatMap((arr) => (arr ?? []).map((k) => k.frame));
    expect(Math.min(...frames)).toBe(10);
    expect(Math.max(...frames)).toBe(40);
  });
});

describe('layer mask', () => {
  it('SET_LAYER_MASK creates, updates and removes', () => {
    const id = INITIAL_STATE.present.layers[0].id;
    let s = editorReducer(INITIAL_STATE, { type: 'SET_LAYER_MASK', layerId: id, mask: { shape: 'ellipse' } });
    const m = s.present.layers[0].mask!;
    expect(m.shape).toBe('ellipse');
    expect(m.follow).toBe(true);
    s = editorReducer(s, { type: 'SET_LAYER_MASK', layerId: id, mask: { follow: false, feather: 12, width: -5 } });
    expect(s.present.layers[0].mask).toMatchObject({ follow: false, feather: 12, width: 1 });
    s = editorReducer(s, { type: 'SET_LAYER_MASK', layerId: id, mask: null });
    expect(s.present.layers[0].mask).toBeUndefined();
  });
});

describe('freeform mask and track matte', () => {
  it('a path mask only clips with 3+ points; a matte references another layer', async () => {
    const { isMaskActive, maskPathD } = await import('../engine/mask');
    const [a, b] = INITIAL_STATE.present.layers;
    const pt = (x: number, y: number) => ({ x, y, inX: 0, inY: 0, outX: 0, outY: 0 });
    let s = editorReducer(INITIAL_STATE, {
      type: 'SET_LAYER_MASK',
      layerId: a.id,
      mask: { shape: 'path', points: [pt(0, 0), pt(10, 0)] },
    });
    expect(isMaskActive(s.present.layers[0])).toBe(false);
    s = editorReducer(s, { type: 'SET_LAYER_MASK', layerId: a.id, mask: { points: [pt(0, 0), pt(10, 0), pt(5, 8)] } });
    expect(isMaskActive(s.present.layers[0])).toBe(true);
    expect(maskPathD(s.present.layers[0].mask!.points)).toMatch(/^M 0 0 C .* Z$/);

    s = editorReducer(s, { type: 'SET_LAYER_MATTE', layerId: a.id, matte: { layerId: b.id } });
    expect(s.present.layers[0].matte).toMatchObject({ layerId: b.id, mode: 'alpha', hide: true });
    s = editorReducer(s, { type: 'SET_LAYER_MATTE', layerId: a.id, matte: { layerId: a.id } }); // self reference removes
    expect(s.present.layers[0].matte).toBeUndefined();
  });
});
