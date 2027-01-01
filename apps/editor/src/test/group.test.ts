import { describe, expect, it } from 'vitest';
import { LayerSchema } from '@speed-motion/schema';
import { createSvgLayerFromMarkup } from '../engine/demoScene';
import { membersOf, resolveGroups } from '../engine/groups';
import { evaluateLayerWithPresets } from '../engine/presets';
import { editorReducer, INITIAL_STATE, type EditorState } from '../state/editorReducer';
import type { Layer } from '../types/motion';

const make = (id: string, x: number, y: number, extra: Partial<Layer> = {}): Layer => {
  const layer = createSvgLayerFromMarkup('<svg/>', `${id}.svg`, 90);
  const keyframes = Object.fromEntries(Object.keys(layer.keyframes).map((k) => [k, []])) as unknown as Layer['keyframes'];
  return {
    ...layer,
    id,
    width: 100,
    height: 100,
    presetBlocks: [],
    keyframes,
    base: { ...layer.base, positionX: x, positionY: y, scaleX: 100, scaleY: 100, rotation: 0, opacity: 100 },
    ...extra,
  };
};

const start = (): EditorState =>
  editorReducer(
    { ...INITIAL_STATE, present: { ...INITIAL_STATE.present, layers: [] } },
    { type: 'ADD_LAYERS', layers: [make('a', -100, 0), make('b', 300, 40), make('c', 0, 500)] },
  );

const grouped = () => {
  let s = start();
  s = editorReducer(s, { type: 'SELECT_LAYER', id: 'a' });
  s = editorReducer(s, { type: 'TOGGLE_MULTI_SELECT', id: 'b' });
  s = editorReducer(s, { type: 'GROUP_LAYERS' });
  const group = s.present.layers.find((l) => l.isGroup)!;
  return { s, group };
};

const at = (s: EditorState, id: string, frame = 0) => {
  const layers = resolveGroups(s.present.layers);
  const t = evaluateLayerWithPresets(layers.find((l) => l.id === id)!, layers, frame);
  return [t.positionX, t.positionY, t.scaleX, t.rotation, t.opacity].map((v) => Math.round(v * 100) / 100);
};

const set = (s: EditorState, layerId: string, prop: 'positionX' | 'scaleX' | 'rotation' | 'opacity', value: number) =>
  editorReducer(s, { type: 'SET_PROP_VALUE', layerId, prop, value, recordHistory: true });

describe('group', () => {
  it('grouping moves nothing and puts the members right below the group', () => {
    const { s, group } = grouped();
    expect(s.present.selectedLayerId).toBe(group.id);
    expect(s.present.layers.map((l) => l.id)).toEqual([group.id, 'a', 'b', 'c']);
    expect([group.base.positionX, group.base.positionY, group.width, group.height]).toEqual([100, 20, 500, 140]);
    expect(at(s, 'a')).toEqual([-100, 0, 100, 0, 100]);
    expect(at(s, 'b')).toEqual([300, 40, 100, 0, 100]);
    expect(LayerSchema.safeParse(group).success).toBe(true);
  });

  it('moving, rotating, scaling and fading the group applies to the members', () => {
    const { s, group } = grouped();
    let next = set(s, group.id, 'scaleX', 50);
    next = set(next, group.id, 'rotation', 90);
    next = set(next, group.id, 'opacity', 40);
    // 'a' was at (-200, -20) from the center (100, 20): half and 90° → (10, -100)
    expect(at(next, 'a')).toEqual([110, -80, 50, 90, 40]);
  });

  it('a preset applied to the group animates the members', () => {
    const { s, group } = grouped();
    const next = editorReducer(s, { type: 'APPLY_PRESET', layerId: group.id, presetId: 'fade-up', currentFrame: 0 });
    expect(next.present.layers.find((l) => l.id === group.id)!.presetBlocks!.length).toBeGreaterThan(0);
    expect(at(next, 'a', 0)[4]).toBeLessThan(5);
  });

  it('hiding the group hides the members', () => {
    const { s, group } = grouped();
    const next = editorReducer(s, { type: 'TOGGLE_LAYER_FLAG', id: group.id, flag: 'visible' });
    expect(resolveGroups(next.present.layers).filter((l) => l.visible).map((l) => l.id)).toEqual(['c']);
  });

  it('deleting and duplicating take the whole group', () => {
    const { s, group } = grouped();
    const copy = editorReducer(s, { type: 'DUPLICATE_LAYER', layerId: group.id });
    const copyId = copy.present.selectedLayerId!;
    expect(copy.present.layers).toHaveLength(7);
    expect(membersOf(copy.present.layers, copyId)).toHaveLength(2);
    const gone = editorReducer(s, { type: 'REMOVE_LAYER', id: group.id });
    expect(gone.present.layers.map((l) => l.id)).toEqual(['c']);
  });

  it('copying and pasting the group creates another group with its own members', () => {
    const { s } = grouped();
    const pasted = editorReducer(editorReducer(s, { type: 'COPY_SELECTED_LAYER' }), { type: 'PASTE_LAYER' });
    expect(membersOf(pasted.present.layers, pasted.present.selectedLayerId!)).toHaveLength(2);
    expect(pasted.present.layers).toHaveLength(7);
  });

  it('moving the group bar takes the members', () => {
    const { s, group } = grouped();
    const next = editorReducer(s, { type: 'UPDATE_LAYER_RANGE', id: group.id, startFrame: 0, endFrame: 60, recordHistory: true });
    expect(next.present.layers.filter((l) => l.id !== 'c').map((l) => l.endFrame)).toEqual([60, 60, 60]);
  });

  it('a member does not leave the group on reorder, and the group moves whole', () => {
    const { s, group } = grouped();
    const stay = editorReducer(s, { type: 'MOVE_LAYER', id: 'a', targetId: 'c', after: true });
    expect(stay).toBe(s);
    const moved = editorReducer(s, { type: 'MOVE_LAYER', id: group.id, targetId: 'c', after: true });
    expect(moved.present.layers.map((l) => l.id)).toEqual(['c', group.id, 'a', 'b']);
  });

  it('ungrouping keeps each layer where it was', () => {
    const { s, group } = grouped();
    let next = set(s, group.id, 'scaleX', 50);
    next = set(next, group.id, 'rotation', 30);
    const before = [at(next, 'a'), at(next, 'b')];
    const done = editorReducer(next, { type: 'UNGROUP_LAYER', layerId: group.id });
    expect(done.present.layers.map((l) => l.id)).toEqual(['a', 'b', 'c']);
    expect([at(done, 'a'), at(done, 'b')]).toEqual(before);
  });
});
