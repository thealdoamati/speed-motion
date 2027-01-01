import { describe, expect, it } from 'vitest';
import { INITIAL_STATE, editorReducer } from '../state/editorReducer';
import { motionBlurDisplacement } from '../services/exportService';

describe('motion blur', () => {
  it('toggles per layer and measures displacement only for moving layers', () => {
    const layers = INITIAL_STATE.present.layers;
    const moving = layers.find((l) => l.keyframes.positionX.length > 1 || l.keyframes.positionY.length > 1)!;
    const s = editorReducer(INITIAL_STATE, { type: 'TOGGLE_LAYER_FLAG', id: moving.id, flag: 'motionBlur' });
    expect(s.present.layers.find((l) => l.id === moving.id)!.motionBlur).toBe(true);

    const k = [...moving.keyframes.positionX, ...moving.keyframes.positionY].sort((a, b) => a.frame - b.frame);
    const mid = Math.round((k[0].frame + k[k.length - 1].frame) / 2);
    expect(motionBlurDisplacement(moving, layers, mid, 30)).toBeGreaterThanOrEqual(0);

    const still = { ...moving, keyframes: { ...moving.keyframes, positionX: [], positionY: [], scaleX: [], scaleY: [], rotation: [] } };
    expect(motionBlurDisplacement(still, [still], 10, 30)).toBe(0);
  });
});
