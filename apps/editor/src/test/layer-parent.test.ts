import { describe, expect, it } from 'vitest';
import { INITIAL_STATE, editorReducer } from '../state/editorReducer';
import { evaluateWorldTransform } from '../engine/interpolation';

describe('SET_LAYER_PARENT', () => {
  const [a, b, c] = INITIAL_STATE.present.layers;

  it('sets the parent, prevents cycles and unlinks', () => {
    let s = editorReducer(INITIAL_STATE, { type: 'SET_LAYER_PARENT', layerId: b.id, parentId: a.id });
    expect(s.present.layers.find((l) => l.id === b.id)!.parentId).toBe(a.id);
    s = editorReducer(s, { type: 'SET_LAYER_PARENT', layerId: c.id, parentId: b.id });
    // a → child of c would close the cycle a → c → b → a
    const blocked = editorReducer(s, { type: 'SET_LAYER_PARENT', layerId: a.id, parentId: c.id });
    expect(blocked).toBe(s);
    // a missing parent is ignored
    expect(editorReducer(s, { type: 'SET_LAYER_PARENT', layerId: a.id, parentId: 'nope' })).toBe(s);
    s = editorReducer(s, { type: 'SET_LAYER_PARENT', layerId: b.id, parentId: null });
    expect(s.present.layers.find((l) => l.id === b.id)!.parentId).toBeNull();
  });

  it('link at frame (as in AE): no jump there, follows the parent before and after', () => {
    const kf = (frame: number, value: number) => ({
      id: `k${frame}`,
      frame,
      value,
      easing: { in: { type: 'linear' as const, speed: 0, influence: 33 }, out: { type: 'linear' as const, speed: 0, influence: 33 } },
    });
    const parent = { ...a, keyframes: { ...a.keyframes, positionX: [kf(0, 0), kf(60, 600)], positionY: [], rotation: [], scaleX: [], scaleY: [] }, base: { ...a.base, positionX: 0, positionY: 0, rotation: 0, scaleX: 100, scaleY: 100 } };
    const child = { ...b, parentId: parent.id, parentFrame: 30, keyframes: { ...b.keyframes, positionX: [], positionY: [], rotation: [] }, base: { ...b.base, positionX: 200, positionY: 50, rotation: 0 } };
    const at = (f: number) => evaluateWorldTransform(child, [parent, child], f, 30);
    expect(at(10).positionX).toBeCloseTo(0); // before the link: follows the parent (100 at frame 10 vs 300 at frame 30 → -200)
    expect(at(30).positionX).toBeCloseTo(200); // at the link frame: no jump
    expect(at(30).positionY).toBeCloseTo(50);
    expect(at(60).positionX).toBeCloseTo(500); // segue o deslocamento do pai (+300)
  });

  it('SET_LAYER_PARENT records the current frame; RENAME_LAYER and label color', () => {
    let s = editorReducer({ ...INITIAL_STATE, currentFrame: 24 }, { type: 'SET_LAYER_PARENT', layerId: b.id, parentId: a.id });
    expect(s.present.layers.find((l) => l.id === b.id)!.parentFrame).toBe(24);
    s = editorReducer(s, { type: 'RENAME_LAYER', layerId: b.id, name: '  New name ' });
    expect(s.present.layers.find((l) => l.id === b.id)!.name).toBe('New name');
    expect(editorReducer(s, { type: 'RENAME_LAYER', layerId: b.id, name: '   ' })).toBe(s);
    s = editorReducer(s, { type: 'SET_LAYER_LABEL_COLOR', layerId: b.id, color: '#22C55E' });
    expect(s.present.layers.find((l) => l.id === b.id)!.labelColor).toBe('#22C55E');
    s = editorReducer(s, { type: 'SET_LAYER_LABEL_COLOR', layerId: b.id, color: null });
    expect(s.present.layers.find((l) => l.id === b.id)!.labelColor).toBeUndefined();
  });

  it('the child inherits position, rotation and scale from the parent', () => {
    const parent = { ...a, keyframes: { ...a.keyframes, positionX: [], positionY: [], rotation: [], scaleX: [], scaleY: [] }, base: { ...a.base, positionX: 100, positionY: 0, rotation: 90, scaleX: 100, scaleY: 100 } };
    const child = { ...b, parentId: parent.id, keyframes: { ...b.keyframes, positionX: [], positionY: [], rotation: [] }, base: { ...b.base, positionX: 50, positionY: 0, rotation: 0 } };
    const w = evaluateWorldTransform(child, [parent, child], 0, 30);
    expect(w.positionX).toBeCloseTo(100, 5);
    expect(w.positionY).toBeCloseTo(50, 5); // 50 px rotated 90° become the Y axis
    expect(w.rotation).toBe(90);
  });
});
