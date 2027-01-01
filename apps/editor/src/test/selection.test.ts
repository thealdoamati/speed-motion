import { describe, expect, it } from 'vitest';
import { createSvgLayerFromMarkup } from '../engine/demoScene';
import { createLayerFromAsset } from '../services/mediaService';
import { editorReducer, INITIAL_STATE, type EditorState } from '../state/editorReducer';
import { shiftBounds } from '../state/timeShift';
import type { Layer } from '../types/motion';

const make = (id: string, startFrame: number): Layer => ({
  ...createSvgLayerFromMarkup('<svg/>', `${id}.svg`, 90, { x: 0, y: 0 }, startFrame),
  id,
  startFrame,
  endFrame: startFrame + 30,
  presetBlocks: [],
});

const start = (): EditorState => {
  const base = { ...INITIAL_STATE, present: { ...INITIAL_STATE.present, layers: [] } };
  const added = editorReducer(base, { type: 'ADD_LAYERS', layers: [make('a', 10), make('b', 20), make('c', 30)] });
  return editorReducer(added, { type: 'SELECT_LAYERS', ids: ['a', 'c'] });
};

const layer = (s: EditorState, id: string) => s.present.layers.find((l) => l.id === id)!;

describe('several layers at once', () => {
  it('moving in time takes bars, keyframes and presets of the marked ones', () => {
    let s = editorReducer(start(), { type: 'APPLY_PRESET', layerId: 'a', presetId: 'fade-up', currentFrame: 0 });
    const before = { kf: layer(s, 'c').keyframes.opacity.map((k) => k.frame), block: layer(s, 'a').presetBlocks![0].start };
    s = editorReducer(s, { type: 'MOVE_LAYERS_IN_TIME', ids: ['a', 'c'], delta: 7, recordHistory: true });
    expect([layer(s, 'a').startFrame, layer(s, 'b').startFrame, layer(s, 'c').startFrame]).toEqual([17, 20, 37]);
    expect(layer(s, 'c').keyframes.opacity.map((k) => k.frame)).toEqual(before.kf.map((f) => f + 7));
    expect(layer(s, 'a').presetBlocks![0].start).toBe(before.block + 7);
  });

  it('the block stops at the composition edge', () => {
    const { layers, project } = start().present;
    expect(shiftBounds(layers, ['a', 'c'], project.totalFrames)).toEqual([-10, project.totalFrames - 34]);
  });

  it('a drag in several steps undoes at once, to before it', () => {
    const initial = start();
    let s = initial;
    for (const delta of [2, 5]) s = editorReducer(s, { type: 'MOVE_LAYERS_IN_TIME', ids: ['a'], delta, recordHistory: false });
    s = editorReducer(s, { type: 'MOVE_LAYERS_IN_TIME', ids: ['a'], delta: 6, recordHistory: true });
    expect(layer(s, 'a').startFrame).toBe(16);
    expect(layer(editorReducer(s, { type: 'UNDO' }), 'a').startFrame).toBe(10);
  });

  it('a preset on one of the marked applies to all, in one step', () => {
    const initial = start();
    const s = editorReducer(initial, { type: 'APPLY_PRESET', layerId: 'a', presetId: 'fade-up', currentFrame: 0 });
    expect(['a', 'b', 'c'].map((id) => layer(s, id).presetBlocks!.length > 0)).toEqual([true, false, true]);
    // each one enters at its own start
    expect([layer(s, 'a').presetBlocks![0].start, layer(s, 'c').presetBlocks![0].start]).toEqual([10, 30]);
    expect(s.multiSelection).toEqual(['c']);
    expect(editorReducer(s, { type: 'UNDO' }).present.layers).toEqual(initial.present.layers);
  });

  it('clicking a keyframe of a marked one keeps the marking', () => {
    const s = editorReducer(start(), { type: 'SELECT_LAYER', id: 'c', keepKeyframes: true });
    expect([s.present.selectedLayerId, s.multiSelection]).toEqual(['a', ['c']]);
  });

  it('Delete removes all marked', () => {
    const s = editorReducer(start(), { type: 'DELETE_SELECTED' });
    expect(s.present.layers.map((l) => l.id)).toEqual(['b']);
  });

  it('importing an image or SVG creates no keyframes', () => {
    const imported = createLayerFromAsset(
      { id: 'x', name: 'logo.svg', kind: 'svg', width: 100, height: 50 } as Parameters<typeof createLayerFromAsset>[0],
      { startFrame: 0, totalFrames: 90, fps: 30 },
    );
    expect(Object.values(imported.keyframes).flat()).toHaveLength(0);
  });

  it('dragging past the end and back does not shorten the layer', () => {
    const initial = start();
    const total = initial.present.project.totalFrames;
    let s = editorReducer(initial, { type: 'MOVE_LAYERS_IN_TIME', ids: ['c'], delta: total - 50, recordHistory: false });
    expect([layer(s, 'c').startFrame, layer(s, 'c').endFrame]).toEqual([total - 20, total]);
    s = editorReducer(s, { type: 'MOVE_LAYERS_IN_TIME', ids: ['c'], delta: 0, recordHistory: true });
    expect([layer(s, 'c').startFrame, layer(s, 'c').endFrame]).toEqual([30, 60]);
  });
});

describe('stagger', () => {
  const starts = (s: EditorState) => ['a', 'b', 'c'].map((id) => layer(s, id).startFrame);
  /** Three layers from frame 0 to the end, like the shapes of a newly imported SVG. */
  const full = (ids: string[]): EditorState => {
    const s = start();
    const total = s.present.project.totalFrames;
    const layers = s.present.layers.map((l) => ({ ...l, startFrame: 0, endFrame: total, keyframes: { ...l.keyframes, scaleX: [], opacity: [] } }));
    return editorReducer({ ...s, present: { ...s.present, layers } }, { type: 'SELECT_LAYERS', ids });
  };
  const stagger = (s: EditorState, direction: 1 | -1) => editorReducer(s, { type: 'STAGGER_LAYERS', direction });

  it('delays each one 2 frames more, in the marking order, and closes back', () => {
    const initial = full(['c', 'a', 'b']);
    const once = stagger(initial, 1);
    expect(starts(once)).toEqual([2, 4, 0]);
    expect(starts(stagger(once, 1))).toEqual([4, 8, 0]);
    expect(stagger(once, -1).present.layers).toEqual(initial.present.layers);
  });

  it('the exit stays glued to the composition end', () => {
    let s = full(['a', 'b']);
    s = editorReducer({ ...s, presetMode: 'out' }, { type: 'APPLY_PRESET', layerId: 'a', presetId: 'fade-up', currentFrame: 0 });
    const before = layer(s, 'b').presetBlocks![0].start;
    expect(layer(stagger(s, 1), 'b').presetBlocks![0].start).toBe(before);
  });

  it('warns when there is nowhere to go', () => {
    const initial = full(['a', 'b']);
    const s = stagger(initial, -1);
    expect(s.present).toBe(initial.present);
    expect(s.toasts.length).toBeGreaterThan(initial.toasts.length);
  });
});
