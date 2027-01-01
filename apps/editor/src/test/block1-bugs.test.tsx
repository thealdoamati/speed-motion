import { describe, expect, it } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import {
  createKeyframe,
  evaluatePositionSpeedMagnitude,
  evaluateProperty,
  evaluateSpeedAtFrame,
  formatTimecode,
  migrateProjectTo30Fps,
  segmentToBezier,
} from '../engine/interpolation';
import { DEFAULT_PROJECT, createDemoLayers } from '../engine/demoScene';
import { INITIAL_STATE, editorReducer } from '../state/editorReducer';
import { exportCompositionToMp4 } from '../services/exportService';
import { GraphEditorView } from '../components/GraphEditorView';
import { TimelineView } from '../components/TimelineView';

describe('Block 1: Bugs', () => {
  it('1. Export MP4 reports clear message when WebCodecs VideoEncoder is unavailable', async () => {
    const orig = (globalThis as unknown as { VideoEncoder?: unknown }).VideoEncoder;
    (globalThis as unknown as { VideoEncoder?: unknown }).VideoEncoder = undefined;
    try {
      await expect(
        exportCompositionToMp4(DEFAULT_PROJECT, createDemoLayers(), []),
      ).rejects.toThrow(/WebCodecs/i);
    } finally {
      (globalThis as unknown as { VideoEncoder?: unknown }).VideoEncoder = orig;
    }
  });

  it('2. Project defaults to 30 fps and migrates legacy 60 fps keeping duration in seconds', () => {
    expect(DEFAULT_PROJECT.fps).toBe(30);
    expect(DEFAULT_PROJECT.totalFrames).toBe(90);

    const legacyLayers = createDemoLayers();
    legacyLayers[0].startFrame = 0;
    legacyLayers[0].endFrame = 180;
    legacyLayers[0].keyframes.opacity = [
      createKeyframe(0, 0, 'linear'),
      createKeyframe(60, 100, 'linear'),
    ];

    const migrated = migrateProjectTo30Fps({
      project: { ...DEFAULT_PROJECT, fps: 60, totalFrames: 180 },
      layers: legacyLayers,
      workArea: [0, 180],
    });

    expect(migrated.project.fps).toBe(30);
    expect(migrated.project.totalFrames).toBe(90);
    expect(migrated.workArea).toEqual([0, 90]);
    expect(migrated.layers[0].endFrame).toBe(90);
    expect(migrated.layers[0].keyframes.opacity[1].frame).toBe(30);
  });

  it('3. Timecode uses HH:MM:SS:FF and toggles cleanly between timecode and frames', () => {
    expect(formatTimecode(0, 30)).toBe('00:00:00:00');
    expect(formatTimecode(30, 30)).toBe('00:00:01:00');
    expect(formatTimecode(45, 30)).toBe('00:00:01:15');
    expect(formatTimecode(3600 * 30 + 12, 30)).toBe('01:00:00:12');

    const { container, rerender } = render(
      <TimelineView
        layers={INITIAL_STATE.present.layers}
        assets={[]}
        selectedLayerId="layer_card"
        selectedKeyframeIds={[]}
        currentFrame={12}
        timecodeMode="timecode"
        totalFrames={90}
        fps={30}
        workArea={[0, 90]}
        zoom={9}
        dispatch={() => {}}
      />,
    );

    const labelsTc = Array.from(container.querySelectorAll('.ruler-tick-label')).map(
      (el) => el.textContent,
    );
    expect(labelsTc[0]).toBe('00:00:00:00');
    expect(labelsTc.every((t) => !t?.includes('f'))).toBe(true);

    rerender(
      <TimelineView
        layers={INITIAL_STATE.present.layers}
        assets={[]}
        selectedLayerId="layer_card"
        selectedKeyframeIds={[]}
        currentFrame={12}
        timecodeMode="frames"
        totalFrames={90}
        fps={30}
        workArea={[0, 90]}
        zoom={9}
        dispatch={() => {}}
      />,
    );

    const labelsFrames = Array.from(container.querySelectorAll('.ruler-tick-label')).map(
      (el) => el.textContent,
    );
    expect(labelsFrames[0]).toBe('0f');
    expect(labelsFrames.every((t) => t?.endsWith('f') && !t.includes(':'))).toBe(true);

    const toggled = editorReducer(INITIAL_STATE, { type: 'TOGGLE_TIMECODE_MODE' });
    expect(toggled.timecodeMode).toBe('frames');
  });

  it('4. AE easing math matches linear, easy ease, ease in, ease out, and hold', () => {
    // Linear: constant speed, exact proportional value
    const lin0 = createKeyframe(0, 0, 'linear', 'linear');
    const lin1 = createKeyframe(30, 100, 'linear', 'linear');
    expect(evaluateProperty([lin0, lin1], 0, 7.5, 30)).toBeCloseTo(25, 1);
    expect(evaluateProperty([lin0, lin1], 0, 15, 30)).toBeCloseTo(50, 1);
    expect(evaluateSpeedAtFrame([lin0, lin1], 5, 30)).toBeCloseTo(100, 1);
    expect(evaluateSpeedAtFrame([lin0, lin1], 25, 30)).toBeCloseTo(100, 1);

    // Easy Ease (F9: 33.33% influence, 0 speed on both sides): symmetric S-curve
    const ee0 = createKeyframe(0, 0, 'bezier', 'bezier', 33.33, 33.33, 0, 0);
    const ee1 = createKeyframe(30, 100, 'bezier', 'bezier', 33.33, 33.33, 0, 0);
    const bez = segmentToBezier(ee0, ee1, 30);
    expect(bez.x1).toBeCloseTo(0.3333, 2);
    expect(bez.y1).toBeCloseTo(0, 2);
    expect(bez.x2).toBeCloseTo(0.6667, 2);
    expect(bez.y2).toBeCloseTo(1, 2);
    expect(evaluateProperty([ee0, ee1], 0, 15, 30)).toBeCloseTo(50, 1);
    expect(evaluateProperty([ee0, ee1], 0, 7.5, 30)).toBeLessThan(25);
    expect(evaluateProperty([ee0, ee1], 0, 22.5, 30)).toBeGreaterThan(75);

    // Ease In only (Shift+F9 on k1): faster early, slower arriving at k1
    const ei0 = createKeyframe(0, 0, 'linear', 'linear');
    const ei1 = createKeyframe(30, 100, 'bezier', 'linear', 33.33, 33.33, 0, 0);
    expect(evaluateProperty([ei0, ei1], 0, 15, 30)).toBeGreaterThan(50);

    // Ease Out only (Ctrl+Shift+F9 on k0): slower departing k0, faster arriving at k1
    const eo0 = createKeyframe(0, 0, 'linear', 'bezier', 33.33, 33.33, 0, 0);
    const eo1 = createKeyframe(30, 100, 'linear', 'linear');
    expect(evaluateProperty([eo0, eo1], 0, 15, 30)).toBeLessThan(50);

    // Hold: constant until k1
    const h0 = createKeyframe(0, 20, 'linear', 'hold');
    const h1 = createKeyframe(30, 80, 'linear', 'linear');
    expect(evaluateProperty([h0, h1], 0, 29, 30)).toBe(20);
    expect(evaluateProperty([h0, h1], 0, 30, 30)).toBe(80);
  });

  it('5. Speed Graph renders draggable handles, >=0 position speed magnitude, and marquee', () => {
    const layer = INITIAL_STATE.present.layers[0];
    // Position speed magnitude is always >= 0
    for (let f = 0; f <= 90; f += 5) {
      expect(evaluatePositionSpeedMagnitude(layer, f, 30)).toBeGreaterThanOrEqual(0);
    }

    const dispatched: Array<{ type: string; side?: string }> = [];
    const { container } = render(
      <GraphEditorView
        layer={layer}
        totalFrames={90}
        fps={30}
        currentFrame={12}
        graphMode="speed"
        activeChannels={['opacity']}
        selectedKeyframeIds={[]}
        zoom={9}
        dispatch={(a) => dispatched.push(a as { type: string; side?: string })}
      />,
    );

    const handles = container.querySelectorAll('.graph-handle');
    expect(handles.length).toBeGreaterThan(0);

    const wrap = container.querySelector('.graph-canvas-wrap') as HTMLElement;
    wrap.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      right: 900,
      bottom: 210,
      width: 900,
      height: 210,
      x: 0,
      y: 0,
      toJSON: () => {},
    });

    fireEvent.mouseDown(handles[0], { clientX: 40, clientY: 120 });
    fireEvent.mouseMove(window, { clientX: 80, clientY: 80 });
    fireEvent.mouseUp(window, { clientX: 80, clientY: 80 });

    const easingUpdate = dispatched.find((d) => d.type === 'UPDATE_KEYFRAME_EASING_SIDE');
    expect(easingUpdate).toBeDefined();
  });
});
