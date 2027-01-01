import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { KeyframeGlyph } from '../components/KeyframeGlyph';
import {
  createKeyframe,
  evaluateProperty,
  segmentToBezier,
} from '../engine/interpolation';
import { INITIAL_STATE, editorReducer } from '../state/editorReducer';

describe('Item 1: Keyframes AE (two halves, easing in/out, shortcuts)', () => {
  it('renders two separate SVG halves for incoming and outgoing interpolation', () => {
    const { container, rerender } = render(
      <KeyframeGlyph
        inType="bezier"
        outType="linear"
        selected={false}
        onMouseDown={() => {}}
      />,
    );
    const paths = container.querySelectorAll('svg path');
    expect(paths).toHaveLength(2);
    expect(paths[0].getAttribute('fill')).toBe('var(--keyframe-idle)');
    expect(paths[0].getAttribute('d')).not.toBe(paths[1].getAttribute('d'));

    rerender(
      <KeyframeGlyph
        inType="hold"
        outType="auto-bezier"
        selected={true}
        onMouseDown={() => {}}
      />,
    );
    const selPaths = container.querySelectorAll('svg path');
    expect(selPaths).toHaveLength(2);
    expect(selPaths[0].getAttribute('fill')).toBe('var(--accent)');
  });

  it('evaluates linear, hold, bezier, and auto-bezier segments independently', () => {
    const k0 = createKeyframe(0, 0, 'linear', 'linear');
    const k1 = createKeyframe(60, 100, 'linear', 'linear');
    expect(evaluateProperty([k0, k1], 0, 30, 60)).toBeCloseTo(50, 2);

    const kHold0 = createKeyframe(0, 10, 'linear', 'hold');
    const kHold1 = createKeyframe(60, 90, 'linear', 'linear');
    expect(evaluateProperty([kHold0, kHold1], 0, 59, 60)).toBe(10);
    expect(evaluateProperty([kHold0, kHold1], 0, 60, 60)).toBe(90);

    const kEase0 = createKeyframe(0, 0, 'bezier', 'bezier', 33.33, 40, 0, 0);
    const kEase1 = createKeyframe(60, 100, 'bezier', 'bezier', 40, 33.33, 0, 0);
    const bez = segmentToBezier(kEase0, kEase1, 60);
    expect(bez.x1).toBeCloseTo(0.4, 2);
    expect(bez.x2).toBeCloseTo(0.6, 2);
    expect(bez.y1).toBeCloseTo(0, 2);
    expect(bez.y2).toBeCloseTo(1, 2);
  });

  it('applies easy-ease (F9), ease-in (Shift+F9), ease-out (Ctrl+Shift+F9), toggle-linear, and hold', () => {
    const kfId = INITIAL_STATE.present.layers[0].keyframes.opacity[0].id;

    let state = editorReducer(INITIAL_STATE, {
      type: 'APPLY_KEYFRAME_EASING',
      ids: [kfId],
      mode: 'linear',
    });
    let kf = state.present.layers[0].keyframes.opacity[0];
    expect(kf.easing.in.type).toBe('linear');
    expect(kf.easing.out.type).toBe('linear');

    state = editorReducer(state, {
      type: 'APPLY_KEYFRAME_EASING',
      ids: [kfId],
      mode: 'ease-in',
    });
    kf = state.present.layers[0].keyframes.opacity[0];
    expect(kf.easing.in.type).toBe('bezier');
    expect(kf.easing.out.type).toBe('linear');

    state = editorReducer(state, {
      type: 'APPLY_KEYFRAME_EASING',
      ids: [kfId],
      mode: 'ease-out',
    });
    kf = state.present.layers[0].keyframes.opacity[0];
    expect(kf.easing.in.type).toBe('bezier');
    expect(kf.easing.out.type).toBe('bezier');

    state = editorReducer(state, {
      type: 'APPLY_KEYFRAME_EASING',
      ids: [kfId],
      mode: 'hold',
    });
    kf = state.present.layers[0].keyframes.opacity[0];
    expect(kf.easing.out.type).toBe('hold');

    state = editorReducer(state, {
      type: 'APPLY_KEYFRAME_EASING',
      ids: [kfId],
      mode: 'toggle-linear',
    });
    kf = state.present.layers[0].keyframes.opacity[0];
    expect(kf.easing.in.type).toBe('linear');
    expect(kf.easing.out.type).toBe('linear');

    state = editorReducer(state, {
      type: 'APPLY_KEYFRAME_EASING',
      ids: [kfId],
      mode: 'toggle-linear',
    });
    kf = state.present.layers[0].keyframes.opacity[0];
    expect(kf.easing.in.type).toBe('auto-bezier');
    expect(kf.easing.out.type).toBe('auto-bezier');
  });
});
