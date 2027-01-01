import { describe, expect, it } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import { INITIAL_STATE, editorReducer } from '../state/editorReducer';
import { TimelineView } from '../components/TimelineView';

describe('Item 2: Keyframe selection, marquee, copy/paste, J/K nav', () => {
  it('toggles individual keyframes with Shift+click and selects property keyframes', () => {
    const k0 = INITIAL_STATE.present.layers[0].keyframes.opacity[0].id;
    const k1 = INITIAL_STATE.present.layers[0].keyframes.opacity[1].id;

    let state = editorReducer(INITIAL_STATE, {
      type: 'SELECT_KEYFRAMES',
      ids: [k0],
    });
    expect(state.present.selectedKeyframeIds).toEqual([k0]);

    state = editorReducer(state, {
      type: 'SELECT_KEYFRAMES',
      ids: [k1],
      toggle: true,
    });
    expect(state.present.selectedKeyframeIds).toEqual([k0, k1]);

    state = editorReducer(state, {
      type: 'SELECT_KEYFRAMES',
      ids: [k0],
      toggle: true,
    });
    expect(state.present.selectedKeyframeIds).toEqual([k1]);
  });

  it('copies and pastes keyframes at playhead preserving relative offsets', () => {
    const k0 = INITIAL_STATE.present.layers[0].keyframes.opacity[0]; // frame 0
    const k1 = INITIAL_STATE.present.layers[0].keyframes.opacity[1]; // frame 12

    let state = editorReducer(INITIAL_STATE, {
      type: 'SELECT_KEYFRAMES',
      ids: [k0.id, k1.id],
    });
    state = editorReducer(state, { type: 'COPY_SELECTED_KEYFRAMES' });
    expect(state.clipboardKeyframes).toHaveLength(2);

    state = editorReducer(state, { type: 'SET_FRAME', frame: 60 });
    state = editorReducer(state, { type: 'PASTE_KEYFRAMES_AT_PLAYHEAD' });

    const opFrames = state.present.layers[0].keyframes.opacity.map((k) => k.frame);
    expect(opFrames).toContain(60);
    expect(opFrames).toContain(72);
  });

  it('jumps to previous and next keyframes with J / K', () => {
    let state = editorReducer(INITIAL_STATE, { type: 'SET_FRAME', frame: 24 });
    state = editorReducer(state, { type: 'JUMP_NEAREST_KEYFRAME', direction: 'prev' });
    expect(state.currentFrame).toBe(23);

    state = editorReducer(state, { type: 'JUMP_NEAREST_KEYFRAME', direction: 'next' });
    expect(state.currentFrame).toBe(26);
  });

  it('draws a marquee selection box on timeline empty space and selects keyframes inside', () => {
    const dispatched: Array<{ type: string; ids?: string[] }> = [];
    const { container } = render(
      <TimelineView
        layers={INITIAL_STATE.present.layers}
        assets={[]}
        selectedLayerId="layer_card"
        selectedKeyframeIds={[]}
        currentFrame={24}
        totalFrames={180}
        fps={60}
        workArea={[0, 180]}
        zoom={6.5}
        dispatch={(action) => dispatched.push(action as { type: string; ids?: string[] })}
      />,
    );

    const inner = container.querySelector('.timeline-tracks-inner') as HTMLElement;
    inner.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      right: 1200,
      bottom: 200,
      width: 1200,
      height: 200,
      x: 0,
      y: 0,
      toJSON: () => {},
    });

    fireEvent.mouseDown(inner, { clientX: 5, clientY: 32, button: 0 });
    fireEvent.mouseMove(window, { clientX: 350, clientY: 95 });
    const marquee = container.querySelector('.marquee-rect');
    expect(marquee).toBeInTheDocument();
    fireEvent.mouseUp(window);

    const lastSelect = [...dispatched]
      .reverse()
      .find((a) => a.type === 'SELECT_KEYFRAMES');
    expect(lastSelect?.ids?.length).toBeGreaterThan(2);
  });
});
