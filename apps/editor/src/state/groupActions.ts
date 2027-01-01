import type { AnimatableProp, Keyframe, Layer } from '../types/motion';
import { evaluateLayerTransform } from '../engine/interpolation';
import { composeWithGroup, groupOf, membersOf } from '../engine/groups';

const round = (n: number) => Math.round(n * 1000) / 1000;

/** Applies `fn` to the base value and all keyframes of a property. */
function mapProp(layer: Layer, prop: AnimatableProp, fn: (v: number) => number): Layer {
  return {
    ...layer,
    base: { ...layer.base, [prop]: round(fn(layer.base[prop] ?? 0)) },
    keyframes: {
      ...layer.keyframes,
      [prop]: (layer.keyframes[prop] ?? []).map((k: Keyframe) => ({ ...k, value: round(fn(k.value)) })),
    },
  };
}

const emptyKeyframes = (): Layer['keyframes'] => ({
  anchorX: [],
  anchorY: [],
  positionX: [],
  positionY: [],
  scaleX: [],
  scaleY: [],
  rotation: [],
  opacity: [],
  volume: [],
});

/**
 * Joins the layers into a new group, centered on them. Nothing changes on the canvas: members now
 * store their position relative to that center.
 */
export function groupLayers(
  layers: Layer[],
  ids: string[],
  frame: number,
  fps: number,
): { layers?: Layer[]; groupId?: string; reason?: string } {
  const marked = new Set(ids);
  // ones already inside a marked group go along with it
  for (const id of ids) for (const m of membersOf(layers, id)) marked.delete(m.id);
  const chosen = layers.filter((l) => marked.has(l.id));
  if (chosen.length === 0) return { reason: 'Select at least one layer.' };
  const outer = groupOf(chosen[0], layers);
  if (chosen.some((l) => groupOf(l, layers)?.id !== outer?.id)) {
    return { reason: 'Pick layers from the same group.' };
  }
  if (chosen.some((l) => l.parentId && !groupOf(l, layers))) {
    return { reason: 'Remove the parent link from the layers before grouping.' };
  }
  if (chosen.some((l) => l.locked)) return { reason: 'There is a locked layer in the selection.' };

  // center of the boxes, at the current position
  const boxes = chosen
    .filter((l) => l.kind !== 'audio')
    .map((l) => {
      const t = evaluateLayerTransform(l, frame, fps);
      const w = (l.width * Math.abs(t.scaleX)) / 200;
      const h = (l.height * Math.abs(t.scaleY)) / 200;
      return [t.positionX - w, t.positionY - h, t.positionX + w, t.positionY + h];
    });
  const edge = (i: number, pick: (...v: number[]) => number) => (boxes.length ? pick(...boxes.map((b) => b[i])) : 0);
  const [x0, y0, x1, y1] = [edge(0, Math.min), edge(1, Math.min), edge(2, Math.max), edge(3, Math.max)];
  const cx = round((x0 + x1) / 2);
  const cy = round((y0 + y1) / 2);

  const count = layers.filter((l) => l.isGroup).length + 1;
  const group: Layer = {
    id: `layer_${Math.random().toString(36).slice(2, 9)}`,
    name: `Group ${count}`,
    kind: 'null',
    isGroup: true,
    visible: true,
    locked: false,
    solo: false,
    motionBlur: false,
    scaleLinked: true,
    presetBlocks: [],
    startFrame: Math.min(...chosen.map((l) => l.startFrame)),
    endFrame: Math.max(...chosen.map((l) => l.endFrame)),
    startOffset: 0,
    width: round(Math.max(1, x1 - x0)),
    height: round(Math.max(1, y1 - y0)),
    fill: '#9CA3AF',
    parentId: outer?.id ?? null,
    base: {
      anchorX: 0,
      anchorY: 0,
      positionX: cx,
      positionY: cy,
      scaleX: 100,
      scaleY: 100,
      rotation: 0,
      opacity: 100,
      volume: 100,
    },
    keyframes: emptyKeyframes(),
  };

  const at = layers.findIndex((l) => marked.has(l.id));
  const next = layers.map((l) => {
    if (!marked.has(l.id)) return l;
    const member = mapProp(mapProp(l, 'positionX', (v) => v - cx), 'positionY', (v) => v - cy);
    return { ...member, parentId: group.id, parentFrame: null };
  });
  next.splice(at, 0, group);
  return { layers: next, groupId: group.id };
}

/**
 * Ungroups: each direct member receives the group transform as it is at the current
 * frame, to stay in the same place. The group's own animation is lost.
 */
export function ungroupLayer(
  layers: Layer[],
  groupId: string,
  frame: number,
  fps: number,
): { layers?: Layer[]; selected?: string; reason?: string; notification?: string } {
  const group = layers.find((l) => l.id === groupId);
  if (!group?.isGroup) return {};
  if (group.locked) return { reason: 'The group is locked.' };
  const members = layers.filter((l) => groupOf(l, layers)?.id === groupId);
  const t = evaluateLayerTransform(group, frame, fps);
  const turned = Math.abs(t.rotation % 360) > 0.001;
  if (turned && members.some((m) => m.keyframes.positionX.length || m.keyframes.positionY.length)) {
    return { reason: 'The group is rotated and a layer has animated position. Reset the group rotation first.' };
  }

  const sx = t.scaleX / 100;
  const sy = t.scaleY / 100;
  const outer = groupOf(group, layers);
  const free = (m: Layer): Layer => {
    // without rotation each axis is independent and keyframes follow
    let out = turned
      ? (() => {
          const p = composeWithGroup(evaluateLayerTransform(m, frame, fps), t);
          return { ...m, base: { ...m.base, positionX: round(p.positionX), positionY: round(p.positionY) } };
        })()
      : mapProp(
          mapProp(m, 'positionX', (v) => t.positionX + (v - t.anchorX) * sx),
          'positionY',
          (v) => t.positionY + (v - t.anchorY) * sy,
        );
    out = mapProp(out, 'scaleX', (v) => v * sx);
    out = mapProp(out, 'scaleY', (v) => v * sy);
    out = mapProp(out, 'rotation', (v) => v + t.rotation);
    out = mapProp(out, 'opacity', (v) => (v * t.opacity) / 100);
    const startFrame = Math.max(m.startFrame, group.startFrame);
    return {
      ...out,
      parentId: outer?.id ?? null,
      parentFrame: null,
      visible: m.visible && group.visible,
      motionBlur: m.motionBlur || group.motionBlur,
      startFrame,
      endFrame: Math.max(startFrame, Math.min(m.endFrame, group.endFrame)),
    };
  };

  const animated = !!group.presetBlocks?.length || Object.values(group.keyframes).some((k) => k.length > 0);
  const direct = new Set(members.map((m) => m.id));
  return {
    layers: layers
      .filter((l) => l.id !== groupId)
      .map((l) => {
        if (direct.has(l.id)) return free(l);
        // layers following the group through the parent picker become free
        return l.parentId === groupId ? { ...l, parentId: null, parentFrame: null } : l;
      }),
    selected: members[0]?.id,
    ...(animated ? { notification: 'The group animation and presets were removed; the layers stay as they were on this frame.' } : null),
  };
}
