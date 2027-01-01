import { describe, expect, it } from 'vitest';
import { MOTION_PRESETS, upgradePresetIds } from '../engine/presets';
import type { Layer } from '../types/motion';

const old = ['pop-suave', 'pulso', 'flutuar', 'inclinacao', 'encolher', 'zoom-lento', 'pan-lateral', 'giro-90', 'corte-hold', 'corte-up-in', 'corte-zoom-out', 'corte-foco-in'];
const layer = { presetBlocks: old.map((presetId) => ({ presetId, start: 3 })) } as unknown as Layer;

describe('projects saved with Portuguese preset ids', () => {
  it('turns every old id into a preset that exists, keeping the rest of the block', () => {
    const [upgraded] = upgradePresetIds([layer]);
    for (const block of upgraded.presetBlocks!) {
      expect(MOTION_PRESETS.some((p) => p.id === block.presetId)).toBe(true);
      expect(block.start).toBe(3);
    }
  });

  it('returns the same layer when nothing is old', () => {
    const current = { presetBlocks: [{ presetId: 'fade-up' }] } as unknown as Layer;
    expect(upgradePresetIds([current])[0]).toBe(current);
  });
});
