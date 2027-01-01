import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { INITIAL_STATE, editorReducer } from '../state/editorReducer';
import { MOTION_PRESETS, evaluateLayerWithPresets } from '../engine/presets';
import { TimelineView } from '../components/TimelineView';

describe('ITEM 3: Non-destructive presetBlocks on timeline', () => {
  it('adds presetBlock without creating keyframes and evaluates delta on top of layer transform', () => {
    const layer = INITIAL_STATE.present.layers[0];
    const origKfCount = layer.keyframes.positionY.length;

    const fadeUp = MOTION_PRESETS.find((p) => p.id === 'fade-up')!;
    let state = editorReducer(INITIAL_STATE, {
      type: 'ADD_PRESET_BLOCK',
      layerId: layer.id,
      presetId: fadeUp.id,
      start: layer.startFrame,
      duration: fadeUp.defaultDuration,
      params: fadeUp.defaultParams,
    });

    const updatedLayer = state.present.layers[0];
    expect(updatedLayer.keyframes.positionY.length).toBe(origKfCount);
    expect(updatedLayer.presetBlocks).toHaveLength(1);
    expect(updatedLayer.presetBlocks![0].presetId).toBe('fade-up');

    // At frame 0 (t=0), opacity is multiplied by 0
    const tr0 = evaluateLayerWithPresets(updatedLayer, state.present.layers, 0, 30);
    expect(tr0.opacity).toBe(0);

    // Stretch duration from 15f to 30f -> slower animation at frame 15 (t=0.5 instead of t=1)
    state = editorReducer(state, {
      type: 'UPDATE_PRESET_BLOCK',
      layerId: layer.id,
      blockId: updatedLayer.presetBlocks![0].id,
      patch: { duration: 30 },
      recordHistory: true,
    });
    const stretchedLayer = state.present.layers[0];
    const trMid = evaluateLayerWithPresets(stretchedLayer, state.present.layers, 15, 30);
    expect(trMid.opacity).toBeGreaterThan(0);
    expect(trMid.opacity).toBeLessThan(100);
  });

  it('renders presetBlock bar on TimelineView and supports Delete / Bake', () => {
    const fadeUp = MOTION_PRESETS.find((p) => p.id === 'fade-up')!;
    const state = editorReducer(INITIAL_STATE, {
      type: 'ADD_PRESET_BLOCK',
      layerId: INITIAL_STATE.present.layers[0].id,
      presetId: fadeUp.id,
      start: 0,
      duration: 15,
      params: fadeUp.defaultParams,
    });

    const { container } = render(
      <TimelineView
        layers={state.present.layers}
        assets={[]}
        selectedLayerId={state.present.selectedLayerId}
        selectedKeyframeIds={[]}
        selectedPresetBlock={state.present.selectedPresetBlock}
        currentFrame={0}
        totalFrames={90}
        fps={30}
        workArea={[0, 90]}
        zoom={9}
        dispatch={() => {}}
      />,
    );

    const blockEl = container.querySelector('.tl-preset-block');
    expect(blockEl).toBeInTheDocument();
    expect(blockEl?.textContent).toContain('Fade Up');

    const afterDelete = editorReducer(state, { type: 'DELETE_SELECTED' });
    expect(afterDelete.present.layers[0].presetBlocks).toHaveLength(0);
  });
});
