import type { Layer } from '../types/motion';

/**
 * Group = null layer with `isGroup`. Member = layer whose parent is a group, without `parentFrame`
 * (a link made with the parent picker is still ordinary parenting, as in After Effects).
 * A member stores its position in group space and inherits transform, opacity, presets,
 * visibility, lock and duration.
 */

const index = (layers: Layer[]) => new Map(layers.map((l) => [l.id, l]));

/** Groups containing the layer, from closest to outermost. */
export function groupsOf(layers: Layer[], id: string, byId = index(layers)): Layer[] {
  const out: Layer[] = [];
  const seen = new Set([id]);
  let layer = byId.get(id);
  while (layer?.parentId && layer.parentFrame == null) {
    const parent = byId.get(layer.parentId);
    if (!parent?.isGroup || seen.has(parent.id)) break;
    seen.add(parent.id);
    out.push(parent);
    layer = parent;
  }
  return out;
}

export function groupOf(layer: Layer, layers: Layer[]): Layer | undefined {
  if (!layer.parentId || layer.parentFrame != null) return undefined;
  const parent = layers.find((l) => l.id === layer.parentId);
  return parent?.isGroup ? parent : undefined;
}

/** Everything inside the group, at any level, in list order. */
export function membersOf(layers: Layer[], groupId: string): Layer[] {
  const byId = index(layers);
  return layers.filter((l) => groupsOf(layers, l.id, byId).some((g) => g.id === groupId));
}

/** Members inherit from the group what is not transform (that is composed during evaluation). */
export function resolveGroups(layers: Layer[]): Layer[] {
  if (!layers.some((l) => l.isGroup)) return layers;
  const byId = index(layers);
  return layers.map((layer) => {
    const groups = groupsOf(layers, layer.id, byId);
    if (groups.length === 0) return layer;
    return groups.reduce<Layer>(
      (l, g) => ({
        ...l,
        visible: l.visible && g.visible,
        locked: l.locked || g.locked,
        solo: l.solo || g.solo,
        motionBlur: l.motionBlur || g.motionBlur,
        startFrame: Math.max(l.startFrame, g.startFrame),
        endFrame: Math.min(l.endFrame, g.endFrame),
      }),
      layer,
    );
  });
}

/** Each group followed by its members, keeping everyone's relative order. */
export function normalizeGroupOrder(layers: Layer[]): Layer[] {
  if (!layers.some((l) => l.isGroup)) return layers;
  const children = new Map<string, Layer[]>();
  const top: Layer[] = [];
  for (const layer of layers) {
    const group = groupOf(layer, layers);
    if (!group) top.push(layer);
    else children.set(group.id, [...(children.get(group.id) ?? []), layer]);
  }
  const out: Layer[] = [];
  const push = (layer: Layer) => {
    out.push(layer);
    (children.get(layer.id) ?? []).forEach(push);
  };
  top.forEach(push);
  // group cycle (corrupted data): do not lose layers
  if (out.length !== layers.length) return layers;
  return out.every((l, i) => l === layers[i]) ? layers : out;
}

type Placed = {
  anchorX: number;
  anchorY: number;
  positionX: number;
  positionY: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  opacity: number;
  blur?: number;
};

/** Takes a member transform from group space to the group parent's space. */
export function composeWithGroup<T extends Placed>(own: T, group: Placed): T {
  const rad = (group.rotation * Math.PI) / 180;
  const x = (own.positionX - group.anchorX) * (group.scaleX / 100);
  const y = (own.positionY - group.anchorY) * (group.scaleY / 100);
  const blur = (own.blur ?? 0) + (group.blur ?? 0);
  return {
    ...own,
    positionX: group.positionX + x * Math.cos(rad) - y * Math.sin(rad),
    positionY: group.positionY + x * Math.sin(rad) + y * Math.cos(rad),
    scaleX: (own.scaleX * group.scaleX) / 100,
    scaleY: (own.scaleY * group.scaleY) / 100,
    rotation: own.rotation + group.rotation,
    opacity: (own.opacity * group.opacity) / 100,
    ...(blur ? { blur } : null),
  };
}
