import { shiftLayers, staggerLayers } from './timeShift';
import { groupOf, groupsOf, membersOf, normalizeGroupOrder } from '../engine/groups';
import { groupLayers, ungroupLayer } from './groupActions';
import type { AnimatableProp, Asset, AudioConfig, EasingType, Keyframe, Layer, PresetBlock, ToastItem } from '../types/motion';
import { DEFAULT_PROJECT, createDemoLayers } from '../engine/demoScene';
import { defaultMask } from '../engine/mask';
import { splitIntoParts } from '../engine/vector';
import {
  getPath,
  materializePath,
  reconcileAnimatedEdit,
  resolveAnimatedLayer,
  setPath,
  sortPropKeyframes,
  upsertPropKeyframe,
} from '../engine/animatedProps';
import { TEXT_PRESETS, animatorKeyRange, animatorSpan } from '../engine/textAnimators';
import { MOTION_PRESETS, presetGroup, presetPlacements, upgradePresetIds } from '../engine/presets';
import { clamp, createKeyframe, evaluateLayerTransform, makeEasingSide, sortKeyframes } from '../engine/interpolation';
import { EasingCommandMode, EditorSnapshot, ClipboardKeyframeEntry, EditorState, EditorAction } from './types';
export * from './types';

function cloneLayerWithNewIds(src: Layer, name: string): Layer {
  const cloneKfs = (arr: Keyframe[] | undefined): Keyframe[] =>
    (arr ?? []).map((k) => ({
      ...k,
      id: `kf_${Math.random().toString(36).slice(2, 9)}`,
      easing: { in: { ...k.easing.in }, out: { ...k.easing.out } },
    }));

  return {
    ...src,
    id: `layer_${Math.random().toString(36).slice(2, 9)}`,
    name,
    base: { ...src.base },
    audio: src.audio ? { ...src.audio } : undefined,
    text: src.text
      ? {
          ...src.text,
          typography: { ...src.text.typography },
          animators: src.text.animators.map((a) => ({
            ...a,
            id: `anim_${Math.random().toString(36).slice(2, 8)}`,
          })),
        }
      : undefined,
    keyframes: {
      anchorX: cloneKfs(src.keyframes.anchorX),
      anchorY: cloneKfs(src.keyframes.anchorY),
      positionX: cloneKfs(src.keyframes.positionX),
      positionY: cloneKfs(src.keyframes.positionY),
      scaleX: cloneKfs(src.keyframes.scaleX),
      scaleY: cloneKfs(src.keyframes.scaleY),
      rotation: cloneKfs(src.keyframes.rotation),
      opacity: cloneKfs(src.keyframes.opacity),
      volume: cloneKfs(src.keyframes.volume),
    },
  };
}

function makeBlock(
  presetId: string,
  start: number,
  duration: number,
  params: Record<string, number | string>,
  total: number,
  reverse = false,
): PresetBlock {
  return {
    id: `pb_${Math.random().toString(36).slice(2, 9)}`,
    presetId,
    start: clamp(Math.round(start), 0, total - 1),
    duration: Math.max(2, Math.round(duration)),
    motionBlur: true,
    reverse,
    params: { ...params },
  };
}

/** Adds blocks to a layer; each new block replaces existing blocks it overlaps in time. */
function withBlocks(layers: Layer[], layerId: string, blocks: PresetBlock[]): Layer[] {
  return layers.map((l) => {
    if (l.id !== layerId) return l;
    let list = l.presetBlocks ?? [];
    blocks.forEach((b) => {
      const g = presetGroup(b.presetId);
      // only replaces blocks of the same group (entrance/exit x effects)
      list = [
        ...list.filter(
          (o) =>
            presetGroup(o.presetId) !== g ||
            o.start + o.duration <= b.start ||
            o.start >= b.start + b.duration,
        ),
        b,
      ];
    });
    // an applied preset turns on the layer motion blur
    return { ...l, presetBlocks: list, motionBlur: true };
  });
}

/** Marked layers: the primary one and the others. */
const marked = (state: EditorState): string[] =>
  [state.present.selectedLayerId, ...state.multiSelection].filter((id): id is string => !!id);

/** A preset on one of the marked applies to all (ones already inside a marked group are left out). */
function presetTargets(state: EditorState, layerId: string): string[] | null {
  const ids = marked(state);
  if (!state.multiSelection.length || !ids.includes(layerId)) return null;
  const covered = new Set(ids.flatMap((id) => membersOf(state.present.layers, id).map((m) => m.id)));
  return ids.filter((id) => !covered.has(id));
}

/** Repeats the action on each layer, as a single undo step. */
function applyToEach(state: EditorState, ids: string[], apply: (s: EditorState, id: string) => EditorState): EditorState {
  const done = ids.reduce(apply, state);
  if (done.present.layers === state.present.layers) return state;
  return commitSnapshot(state, {
    ...state.present,
    layers: done.present.layers,
    selectedKeyframeIds: [],
    selectedPresetBlock: null,
  });
}

function commitSnapshot(state: EditorState, next: EditorSnapshot): EditorState {
  return {
    ...state,
    past: [...state.past.slice(-39), state.present],
    present: { ...next, layers: normalizeGroupOrder(next.layers) },
    future: [],
  };
}

/** Copy of the layer and, if a group, of everything inside, already relinked to the new ids. */
function cloneWithMembers(layers: Layer[], src: Layer, name: string): Layer[] {
  const root = cloneLayerWithNewIds(src, name);
  const members = src.isGroup ? membersOf(layers, src.id) : [];
  const copies = members.map((m) => cloneLayerWithNewIds(m, m.name));
  const ids = new Map([[src.id, root.id], ...members.map((m, i) => [m.id, copies[i].id] as [string, string])]);
  return [root, ...copies.map((c) => ({ ...c, parentId: ids.get(c.parentId ?? '') ?? c.parentId }))];
}

/** Removes the layer and, if a group, its members. */
function withoutLayer(layers: Layer[], id: string): Layer[] {
  const gone = new Set([id, ...membersOf(layers, id).map((m) => m.id)]);
  return layers.filter((l) => !gone.has(l.id));
}

function applyEasingModeToKf(kf: Keyframe, mode: EasingCommandMode): Keyframe {
  switch (mode) {
    case 'easy-ease':
      return {
        ...kf,
        easing: {
          in: makeEasingSide('bezier', 0, 33.33),
          out: makeEasingSide('bezier', 0, 33.33),
        },
      };
    case 'ease-70':
      return {
        ...kf,
        easing: {
          in: makeEasingSide('bezier', 0, 70),
          out: makeEasingSide('bezier', 0, 70),
        },
      };
    case 'ease-in':
      return {
        ...kf,
        easing: {
          ...kf.easing,
          in: makeEasingSide('bezier', 0, 33.33),
        },
      };
    case 'ease-out':
      return {
        ...kf,
        easing: {
          ...kf.easing,
          out: makeEasingSide('bezier', 0, 33.33),
        },
      };
    case 'linear':
      return {
        ...kf,
        easing: {
          in: makeEasingSide('linear', 0, 33.33),
          out: makeEasingSide('linear', 0, 33.33),
        },
      };
    case 'auto-bezier':
      return {
        ...kf,
        easing: {
          in: makeEasingSide('auto-bezier', 0, 33.33),
          out: makeEasingSide('auto-bezier', 0, 33.33),
        },
      };
    case 'hold': {
      const nextOut = kf.easing.out.type === 'hold' ? 'linear' : 'hold';
      return {
        ...kf,
        easing: {
          ...kf.easing,
          out: makeEasingSide(nextOut, 0, 33.33),
        },
      };
    }
    case 'toggle-linear': {
      const isBothLinear =
        kf.easing.in.type === 'linear' && kf.easing.out.type === 'linear';
      const targetType: EasingType = isBothLinear ? 'auto-bezier' : 'linear';
      return {
        ...kf,
        easing: {
          in: makeEasingSide(targetType, 0, 33.33),
          out: makeEasingSide(targetType, 0, 33.33),
        },
      };
    }
  }
}

/**
 * Drag: steps arrive with `recordHistory: false` and only the last one records. Undo must
 * go back to before the first step, not to the second to last.
 */
export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  const next = reduce(state, action);
  if ('recordHistory' in action && action.recordHistory === false) {
    return state.dragBase || next.present === state.present ? next : { ...next, dragBase: state.present };
  }
  if (!state.dragBase || next.past === state.past) return next;
  const committed = next.past[next.past.length - 1] === state.present;
  return {
    ...next,
    past: committed ? [...next.past.slice(0, -1), state.dragBase] : next.past,
    dragBase: null,
  };
}

function reduce(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case 'SET_THEME':
      return { ...state, theme: action.theme };
    case 'TOGGLE_THEME':
      return { ...state, theme: state.theme === 'dark' ? 'light' : 'dark' };
    case 'TOGGLE_LEFT_PANEL':
      return { ...state, leftCollapsed: !state.leftCollapsed };
    case 'TOGGLE_RIGHT_PANEL':
      return { ...state, rightCollapsed: !state.rightCollapsed };
    case 'SET_LEFT_TAB':
      return { ...state, leftTab: action.tab, leftCollapsed: false };
    case 'SET_BOTTOM_HEIGHT':
      return { ...state, bottomHeight: clamp(action.height, 180, 520) };
    case 'SET_BOTTOM_VIEW':
      return { ...state, bottomView: action.view };
    case 'SET_GRAPH_MODE':
      return { ...state, graphMode: action.mode };
    case 'TOGGLE_GRAPH_CHANNEL': {
      const exists = state.activeGraphChannels.includes(action.channel);
      if (exists && state.activeGraphChannels.length === 1) return state;
      return {
        ...state,
        activeGraphChannels: exists
          ? state.activeGraphChannels.filter((c) => c !== action.channel)
          : [...state.activeGraphChannels, action.channel],
      };
    }
    case 'ISOLATE_GRAPH_CHANNEL': {
      const isAlreadySolo =
        state.activeGraphChannels.length === 1 &&
        state.activeGraphChannels[0] === action.channel;
      return {
        ...state,
        activeGraphChannels: isAlreadySolo
          ? ['position', 'scale', 'rotation', 'opacity']
          : [action.channel],
      };
    }
    case 'SET_TIMELINE_ZOOM':
      return { ...state, timelineZoom: clamp(action.zoom, 2.5, 24) };
    case 'SET_CANVAS_ZOOM':
      // 0 = fit: also recenters
      return { ...state, canvasZoom: action.zoom, canvasPan: action.zoom === 0 ? { x: 0, y: 0 } : state.canvasPan };
    case 'SET_CANVAS_PAN':
      return { ...state, canvasPan: action.pan };
    case 'SET_TOOL':
      return { ...state, activeTool: action.tool };
    case 'SET_EDITING_TEXT_LAYER':
      return { ...state, editingTextLayerId: action.id };
    case 'TOGGLE_TIMECODE_MODE':
      return {
        ...state,
        timecodeMode: state.timecodeMode === 'timecode' ? 'frames' : 'timecode',
      };
    case 'SET_FRAME': {
      const max = state.present.project.totalFrames;
      return { ...state, currentFrame: clamp(Math.round(action.frame), 0, max) };
    }
    case 'STEP_FRAME': {
      const [ws, we] = state.present.workArea;
      const next = state.currentFrame + action.delta;
      if (state.isPlaying) {
        if (next > we) {
          return state.loop
            ? { ...state, currentFrame: ws }
            : { ...state, currentFrame: we, isPlaying: false };
        }
        return { ...state, currentFrame: next };
      }
      return {
        ...state,
        currentFrame: clamp(next, 0, state.present.project.totalFrames),
      };
    }
    case 'TOGGLE_PLAY': {
      const [ws, we] = state.present.workArea;
      const shouldReset = !state.isPlaying && state.currentFrame >= we;
      return {
        ...state,
        isPlaying: !state.isPlaying,
        currentFrame: shouldReset ? ws : state.currentFrame,
      };
    }
    case 'SET_PLAYING':
      return { ...state, isPlaying: action.isPlaying };
    case 'TOGGLE_LOOP':
      return { ...state, loop: !state.loop };
    case 'SET_COMMAND_PALETTE':
      return { ...state, commandPaletteOpen: action.open };
    case 'SET_LOADING_IMPORT':
      return { ...state, isLoadingImport: action.loading };
    case 'ADD_TOAST': {
      const toast: ToastItem = {
        id: `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        message: action.message,
        detail: action.detail,
      };
      return { ...state, toasts: [...state.toasts.slice(-2), toast] };
    }
    case 'REMOVE_TOAST':
      return {
        ...state,
        toasts: state.toasts.filter((t) => t.id !== action.id),
      };
    case 'SELECT_LAYER':
      return {
        ...state,
        // clicking a keyframe of one of the marked does not clear the marking
        multiSelection:
          action.keepKeyframes && action.id && marked(state).includes(action.id) ? state.multiSelection : [],
        present: {
          ...state.present,
          selectedLayerId:
            action.keepKeyframes && action.id && state.multiSelection.length && marked(state).includes(action.id)
              ? state.present.selectedLayerId
              : action.id,
          selectedKeyframeIds: action.keepKeyframes ? state.present.selectedKeyframeIds : [],
        },
      };
    case 'SELECT_KEYFRAMES': {
      let nextIds: string[];
      if (action.toggle) {
        const cur = new Set(state.present.selectedKeyframeIds);
        action.ids.forEach((id) => {
          if (cur.has(id)) cur.delete(id);
          else cur.add(id);
        });
        nextIds = Array.from(cur);
      } else if (action.append) {
        nextIds = Array.from(new Set([...state.present.selectedKeyframeIds, ...action.ids]));
      } else {
        nextIds = action.ids;
      }
      return {
        ...state,
        present: { ...state.present, selectedKeyframeIds: nextIds },
      };
    }
    case 'UPDATE_PROJECT': {
      const nextProject = { ...state.present.project, ...action.patch, fps: state.present.project.fps };
      nextProject.totalFrames = Math.max(1, Math.round(nextProject.totalFrames));
      const prevTotal = state.present.project.totalFrames;
      // a work area covering the whole composition follows the new duration
      const endWasFull = state.present.workArea[1] >= prevTotal;
      const nextWork: [number, number] = [
        clamp(state.present.workArea[0], 0, nextProject.totalFrames - 1),
        endWasFull ? nextProject.totalFrames : clamp(state.present.workArea[1], 1, nextProject.totalFrames),
      ];
      const next = commitSnapshot(state, {
        ...state.present,
        project: nextProject,
        workArea: nextWork,
      });
      return { ...next, currentFrame: clamp(state.currentFrame, 0, nextProject.totalFrames) };
    }
    case 'SET_FPS': {
      const oldFps = Math.max(1, state.present.project.fps);
      const newFps = clamp(Math.round(action.fps), 1, 120);
      if (newFps === oldFps) return state;
      // keeps times in seconds: all frames are rescaled by the fps ratio
      const ratio = newFps / oldFps;
      const sf = (f: number) => Math.max(0, Math.round(f * ratio));
      const scaleKfs = (arr?: Keyframe[]) => {
        if (!arr) return arr;
        const byFrame = new Map<number, Keyframe>();
        arr.forEach((k) => byFrame.set(sf(k.frame), { ...k, frame: sf(k.frame) }));
        return sortKeyframes(Array.from(byFrame.values()));
      };
      const total = Math.max(1, Math.round(state.present.project.totalFrames * ratio));
      const layers = state.present.layers.map((layer) => {
        const keyframes = { ...layer.keyframes };
        (Object.keys(keyframes) as AnimatableProp[]).forEach((p) => {
          keyframes[p] = scaleKfs(keyframes[p]) ?? [];
        });
        const start = sf(layer.startFrame);
        const next: Layer = {
          ...layer,
          keyframes,
          startFrame: start,
          endFrame: Math.max(start + 1, sf(layer.endFrame)),
          startOffset: sf(layer.startOffset || 0),
          audio: layer.audio
            ? {
                ...layer.audio,
                fadeInFrames: sf(layer.audio.fadeInFrames),
                fadeOutFrames: sf(layer.audio.fadeOutFrames),
              }
            : layer.audio,
          presetBlocks: (layer.presetBlocks ?? []).map((b) => ({
            ...b,
            start: sf(b.start),
            duration: Math.max(2, Math.round(b.duration * ratio)),
          })),
        };
        if (layer.text) {
          next.text = {
            ...layer.text,
            animators: layer.text.animators.map((a) => {
              const props = { ...a.properties };
              (Object.keys(props) as Array<keyof typeof props>).forEach((p) => {
                props[p] = scaleKfs(props[p]);
              });
              const st = a.rangeSelector.staggerFrames ?? 0;
              return {
                ...a,
                properties: props,
                rangeSelector: {
                  ...a.rangeSelector,
                  start: scaleKfs(a.rangeSelector.start) ?? [],
                  end: scaleKfs(a.rangeSelector.end) ?? [],
                  offset: scaleKfs(a.rangeSelector.offset) ?? [],
                  staggerFrames: st > 0 ? Math.max(1, Math.round(st * ratio)) : 0,
                },
              };
            }),
          };
        }
        return next;
      });
      const wa = state.present.workArea;
      const w0 = Math.min(sf(wa[0]), total - 1);
      const next = commitSnapshot(state, {
        ...state.present,
        project: { ...state.present.project, fps: newFps, totalFrames: total },
        layers,
        workArea: [w0, Math.max(w0 + 1, Math.min(total, sf(wa[1])))],
      });
      return { ...next, currentFrame: clamp(sf(state.currentFrame), 0, total) };
    }
    case 'SET_WORK_AREA': {
      const max = state.present.project.totalFrames;
      const start = clamp(Math.round(action.range[0]), 0, max - 4);
      const end = clamp(Math.round(action.range[1]), start + 4, max);
      return {
        ...state,
        present: { ...state.present, workArea: [start, end] },
      };
    }
    case 'TOGGLE_LAYER_FLAG': {
      const layers = state.present.layers.map((layer) =>
        layer.id === action.id ? { ...layer, [action.flag]: !layer[action.flag] } : layer,
      );
      return commitSnapshot(state, { ...state.present, layers });
    }
    case 'TOGGLE_PAIR_KEYFRAMES': {
      const [pA, pB] = action.props;
      const layers = state.present.layers.map((layer) => {
        if (layer.id !== action.layerId || layer.locked) return layer;
        const listA = layer.keyframes[pA] ?? [];
        const listB = layer.keyframes[pB] ?? [];
        const hasAtFrame =
          listA.some((k) => k.frame === action.frame) ||
          listB.some((k) => k.frame === action.frame);
        if (hasAtFrame) {
          return {
            ...layer,
            keyframes: {
              ...layer.keyframes,
              [pA]: listA.filter((k) => k.frame !== action.frame),
              [pB]: listB.filter((k) => k.frame !== action.frame),
            },
          };
        }
        const cur = evaluateLayerTransform(layer, action.frame, state.present.project.fps);
        return {
          ...layer,
          keyframes: {
            ...layer.keyframes,
            [pA]: sortKeyframes([...listA, createKeyframe(action.frame, cur[pA], 'bezier')]),
            [pB]: sortKeyframes([...listB, createKeyframe(action.frame, cur[pB], 'bezier')]),
          },
        };
      });
      return commitSnapshot(state, { ...state.present, layers });
    }
    case 'UPDATE_LAYER_RANGE': {
      const max = state.present.project.totalFrames;
      const s = clamp(Math.round(action.startFrame), 0, max - 4);
      const e = clamp(Math.round(action.endFrame), s + 4, max);
      // group: moving takes the members; trimming takes the ones that started or ended together
      const target = state.present.layers.find((l) => l.id === action.id);
      const members = new Set(target?.isGroup ? membersOf(state.present.layers, target.id).map((m) => m.id) : []);
      const moved = !!target && s - target.startFrame === e - target.endFrame;
      const layers = state.present.layers.map((layer) => {
        if (layer.id === action.id) return { ...layer, startFrame: s, endFrame: e };
        if (!target || !members.has(layer.id)) return layer;
        const start = moved ? layer.startFrame + s - target.startFrame : layer.startFrame === target.startFrame ? s : layer.startFrame;
        const end = moved ? layer.endFrame + e - target.endFrame : layer.endFrame === target.endFrame ? e : layer.endFrame;
        const startFrame = clamp(start, 0, max - 4);
        return { ...layer, startFrame, endFrame: clamp(end, startFrame + 4, max) };
      });
      const next = { ...state.present, layers };
      return action.recordHistory ? commitSnapshot(state, next) : { ...state, present: next };
    }
    case 'SET_PROP_VALUE': {
      const frame = state.currentFrame;
      const layers = state.present.layers.map((layer) => {
        if (layer.id !== action.layerId || layer.locked) return layer;
        const linkedScale = layer.scaleLinked !== false && !action.independent;
        const propsToUpdate: AnimatableProp[] =
          linkedScale && action.prop === 'scaleX'
            ? ['scaleX', 'scaleY']
            : linkedScale && action.prop === 'scaleY'
              ? ['scaleY', 'scaleX']
              : [action.prop];

        let nextBase = { ...layer.base };
        const nextKfs = { ...layer.keyframes };

        propsToUpdate.forEach((p, idx) => {
          let targetVal = action.value;
          if (idx === 1 && linkedScale) {
            const curPrimary = evaluateLayerTransform(layer, frame, state.present.project.fps)[
              action.prop
            ];
            const curOther = evaluateLayerTransform(layer, frame, state.present.project.fps)[p];
            if (Math.abs(curPrimary) > 1e-3) {
              targetVal = Math.round(((curOther * action.value) / curPrimary) * 100) / 100;
            }
          }
          const list = nextKfs[p] ?? [];
          if (list.length === 0) {
            nextBase = { ...nextBase, [p]: targetVal };
          } else {
            const atFrame = list.find((k) => k.frame === frame);
            nextKfs[p] = atFrame
              ? list.map((k) => (k.id === atFrame.id ? { ...k, value: targetVal } : k))
              : sortKeyframes([...list, createKeyframe(frame, targetVal, 'bezier')]);
          }
        });

        return { ...layer, base: nextBase, keyframes: nextKfs };
      });
      const next = { ...state.present, layers };
      return action.recordHistory ? commitSnapshot(state, next) : { ...state, present: next };
    }
    case 'SET_LAYER_MASK': {
      const layers = state.present.layers.map((layer) => {
        if (layer.id !== action.layerId || layer.locked) return layer;
        if (action.mask === null) {
          const { mask: _removed, ...rest } = layer;
          void _removed;
          return rest as Layer;
        }
        const base = layer.mask ?? defaultMask(layer, action.mask.shape ?? 'rect');
        const next = { ...base, ...action.mask };
        next.width = Math.max(1, next.width);
        next.height = Math.max(1, next.height);
        next.feather = Math.max(0, next.feather);
        next.radius = Math.max(0, next.radius);
        return reconcileAnimatedEdit(layer, { ...layer, mask: next }, state.currentFrame);
      });
      const next = { ...state.present, layers };
      return action.recordHistory === false ? { ...state, present: next } : commitSnapshot(state, next);
    }
    case 'SET_LAYER_MATTE': {
      const layers = state.present.layers.map((layer) => {
        if (layer.id !== action.layerId || layer.locked) return layer;
        if (action.matte === null) {
          const { matte: _m, ...rest } = layer;
          void _m;
          return rest as Layer;
        }
        const base = layer.matte ?? { layerId: '', mode: 'alpha' as const, hide: true };
        const next = { ...base, ...action.matte };
        if (!next.layerId || next.layerId === layer.id) {
          const { matte: _m, ...rest } = layer;
          void _m;
          return rest as Layer;
        }
        return { ...layer, matte: next };
      });
      return commitSnapshot(state, { ...state.present, layers });
    }
    case 'ALIGN_LAYER': {
      const layer = state.present.layers.find((l) => l.id === action.layerId);
      if (!layer || layer.locked) return state;
      const { width: W, height: H, fps } = state.present.project;
      const cur = evaluateLayerTransform(layer, state.currentFrame, fps);
      const w = (layer.width || 200) * (cur.scaleX / 100);
      const h = (layer.height || 200) * (cur.scaleY / 100);
      const rad = (cur.rotation * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      // visual center = position + rotation(scale(-anchor)); rotated bounding box
      const ax = -(cur.anchorX ?? 0) * (cur.scaleX / 100);
      const ay = -(cur.anchorY ?? 0) * (cur.scaleY / 100);
      const offX = ax * cos - ay * sin;
      const offY = ax * sin + ay * cos;
      const halfW = (Math.abs(cos) * w + Math.abs(sin) * h) / 2;
      const halfH = (Math.abs(sin) * w + Math.abs(cos) * h) / 2;
      let next = state;
      const setProp = (prop: 'positionX' | 'positionY', value: number) => {
        next = editorReducer(next, {
          type: 'SET_PROP_VALUE',
          layerId: layer.id,
          prop,
          value: Math.round(value),
          recordHistory: false,
        });
      };
      if (action.h) {
        const centerX = action.h === 'left' ? -W / 2 + halfW : action.h === 'right' ? W / 2 - halfW : 0;
        setProp('positionX', centerX - offX);
      }
      if (action.v) {
        const centerY = action.v === 'top' ? -H / 2 + halfH : action.v === 'bottom' ? H / 2 - halfH : 0;
        setProp('positionY', centerY - offY);
      }
      if (next === state) return state;
      return { ...next, past: [...state.past.slice(-39), state.present], future: [] };
    }
    case 'TOGGLE_KEYFRAME_AT_FRAME': {
      const layers = state.present.layers.map((layer) => {
        if (layer.id !== action.layerId || layer.locked) return layer;
        const list = layer.keyframes[action.prop] ?? [];
        const existing = list.find((k) => k.frame === action.frame);
        if (existing) {
          return {
            ...layer,
            keyframes: {
              ...layer.keyframes,
              [action.prop]: list.filter((k) => k.id !== existing.id),
            },
          };
        }
        const curVal = evaluateLayerTransform(layer, action.frame, state.present.project.fps)[
          action.prop
        ];
        return {
          ...layer,
          keyframes: {
            ...layer.keyframes,
            [action.prop]: sortKeyframes([
              ...list,
              createKeyframe(action.frame, curVal, 'bezier'),
            ]),
          },
        };
      });
      return commitSnapshot(state, { ...state.present, layers });
    }
    case 'MOVE_ANCHOR_COMPENSATED': {
      const frame = state.currentFrame;
      const fps = state.present.project.fps;
      const mode = action.keyframeMode ?? 'insert';
      const layers = state.present.layers.map((layer) => {
        if (layer.id !== action.layerId || layer.locked) return layer;
        const cur = evaluateLayerTransform(layer, frame, fps);
        const dx = action.targetAnchorX - cur.anchorX;
        const dy = action.targetAnchorY - cur.anchorY;
        const rad = (cur.rotation * Math.PI) / 180;
        const rx = dx * (cur.scaleX / 100);
        const ry = dy * (cur.scaleY / 100);
        const compX = Math.round((rx * Math.cos(rad) - ry * Math.sin(rad)) * 100) / 100;
        const compY = Math.round((rx * Math.sin(rad) + ry * Math.cos(rad)) * 100) / 100;

        const nextBase = { ...layer.base };
        const nextKfs = { ...layer.keyframes };

        const applyDelta = (prop: AnimatableProp, targetVal: number, delta: number) => {
          const list = nextKfs[prop] ?? [];
          if (list.length === 0) {
            nextBase[prop] = Math.round(targetVal * 100) / 100;
          } else if (mode === 'adjust-all') {
            nextKfs[prop] = list.map((k) => ({
              ...k,
              value: Math.round((k.value + delta) * 100) / 100,
            }));
          } else {
            const atF = list.find((k) => k.frame === frame);
            nextKfs[prop] = atF
              ? list.map((k) =>
                  k.id === atF.id ? { ...k, value: Math.round(targetVal * 100) / 100 } : k,
                )
              : sortKeyframes([
                  ...list,
                  createKeyframe(frame, Math.round(targetVal * 100) / 100, 'bezier'),
                ]);
          }
        };

        applyDelta('anchorX', action.targetAnchorX, dx);
        applyDelta('anchorY', action.targetAnchorY, dy);
        applyDelta('positionX', cur.positionX + compX, compX);
        applyDelta('positionY', cur.positionY + compY, compY);

        return { ...layer, base: nextBase, keyframes: nextKfs };
      });
      const next = { ...state.present, layers };
      return action.recordHistory ? commitSnapshot(state, next) : { ...state, present: next };
    }
    case 'MOVE_KEYFRAMES': {
      const map = new Map(action.deltas.map((d) => [d.id, d.frame]));
      const max = state.present.project.totalFrames;
      const layers = state.present.layers.map((layer) => {
        const nextKfs = { ...layer.keyframes };
        (Object.keys(nextKfs) as AnimatableProp[]).forEach((prop) => {
          const arr = nextKfs[prop] ?? [];
          let changed = false;
          const updated = arr.map((k) => {
            const target = map.get(k.id);
            if (target === undefined) return k;
            changed = true;
            return { ...k, frame: clamp(Math.round(target), 0, max) };
          });
          if (changed) nextKfs[prop] = sortKeyframes(updated);
        });
        return { ...layer, keyframes: nextKfs };
      });
      const next = { ...state.present, layers };
      return action.recordHistory ? commitSnapshot(state, next) : { ...state, present: next };
    }
    case 'APPLY_KEYFRAME_EASING': {
      const idSet = new Set(action.ids);
      if (idSet.size === 0) return state;
      const layers = state.present.layers.map((layer) => {
        const nextKfs = { ...layer.keyframes };
        (Object.keys(nextKfs) as AnimatableProp[]).forEach((prop) => {
          const arr = nextKfs[prop] ?? [];
          nextKfs[prop] = arr.map((k) =>
            idSet.has(k.id) ? applyEasingModeToKf(k, action.mode) : k,
          );
        });
        return { ...layer, keyframes: nextKfs };
      });
      return commitSnapshot(state, { ...state.present, layers });
    }
    case 'UPDATE_KEYFRAME_EASING_SIDE': {
      const layers = state.present.layers.map((layer) => {
        if (layer.id !== action.layerId) return layer;
        const arr = layer.keyframes[action.prop] ?? [];
        const nextList = arr.map((k) => {
          if (k.id !== action.keyframeId) return k;
          const nextSide = makeEasingSide(
            action.easingType ?? 'bezier',
            action.speed,
            action.influence,
          );
          return {
            ...k,
            easing: {
              ...k.easing,
              [action.side]: nextSide,
            },
          };
        });
        return {
          ...layer,
          keyframes: { ...layer.keyframes, [action.prop]: nextList },
        };
      });
      const next = { ...state.present, layers };
      return action.recordHistory ? commitSnapshot(state, next) : { ...state, present: next };
    }
    case 'UPDATE_KEYFRAME_VALUE': {
      const max = state.present.project.totalFrames;
      const layers = state.present.layers.map((layer) => {
        if (layer.id !== action.layerId) return layer;
        const arr = layer.keyframes[action.prop] ?? [];
        const nextList = sortKeyframes(
          arr.map((k) =>
            k.id === action.keyframeId
              ? {
                  ...k,
                  frame: clamp(Math.round(action.frame), 0, max),
                  value: Math.round(action.value * 100) / 100,
                }
              : k,
          ),
        );
        return {
          ...layer,
          keyframes: { ...layer.keyframes, [action.prop]: nextList },
        };
      });
      const next = { ...state.present, layers };
      return action.recordHistory ? commitSnapshot(state, next) : { ...state, present: next };
    }
    case 'DELETE_SELECTED': {
      if (state.present.selectedPresetBlock) {
        const { layerId, blockId } = state.present.selectedPresetBlock;
        const layers = state.present.layers.map((l) =>
          l.id === layerId
            ? { ...l, presetBlocks: (l.presetBlocks ?? []).filter((b) => b.id !== blockId) }
            : l,
        );
        return commitSnapshot(state, {
          ...state.present,
          layers,
          selectedPresetBlock: null,
        });
      }
      if (state.present.selectedKeyframeIds.length > 0) {
        const idSet = new Set(state.present.selectedKeyframeIds);
        const layers = state.present.layers.map((layer) => {
          const nextKfs = { ...layer.keyframes };
          (Object.keys(nextKfs) as AnimatableProp[]).forEach((prop) => {
            nextKfs[prop] = (nextKfs[prop] ?? []).filter((k) => !idSet.has(k.id));
          });
          return { ...layer, keyframes: nextKfs };
        });
        return commitSnapshot(state, {
          ...state.present,
          layers,
          selectedKeyframeIds: [],
        });
      }
      if (state.present.selectedLayerId) {
        const remaining = marked(state).reduce(withoutLayer, state.present.layers);
        return {
          ...commitSnapshot(state, {
            ...state.present,
            layers: remaining,
            selectedLayerId: remaining[0]?.id ?? null,
          }),
          multiSelection: [],
        };
      }
      return state;
    }
    case 'ADD_PRESET_BLOCK': {
      const block = makeBlock(
        action.presetId,
        action.start,
        action.duration,
        action.params,
        state.present.project.totalFrames,
      );
      return commitSnapshot(state, {
        ...state.present,
        layers: withBlocks(state.present.layers, action.layerId, [block]),
        selectedLayerId: action.layerId,
        selectedPresetBlock: { layerId: action.layerId, blockId: block.id },
      });
    }
    case 'SET_PRESET_MODE':
      return { ...state, presetMode: action.mode };
    case 'APPLY_PRESET': {
      const several = presetTargets(state, action.layerId);
      if (several) return applyToEach(state, several, (s, layerId) => reduce({ ...s, multiSelection: [] }, { ...action, layerId }));
      const layer = state.present.layers.find((l) => l.id === action.layerId);
      const preset = MOTION_PRESETS.find((p) => p.id === action.presetId);
      if (!layer || !preset || layer.locked) return state;
      const total = state.present.project.totalFrames;
      const blocks = presetPlacements(preset, layer, state.presetMode, action.currentFrame).map((pl) =>
        makeBlock(preset.id, pl.start, (preset.defaultDuration * state.present.project.fps) / 30, preset.defaultParams, total, pl.reverse),
      );
      return commitSnapshot(state, {
        ...state.present,
        layers: withBlocks(state.present.layers, action.layerId, blocks),
        selectedLayerId: action.layerId,
        selectedPresetBlock: { layerId: action.layerId, blockId: blocks[blocks.length - 1].id },
      });
    }
    case 'SELECT_PRESET_BLOCK':
      return {
        ...state,
        present: {
          ...state.present,
          selectedPresetBlock: action.ref,
          selectedLayerId: action.ref?.layerId ?? state.present.selectedLayerId,
          selectedKeyframeIds: [],
        },
      };
    case 'UPDATE_PRESET_BLOCK': {
      const max = state.present.project.totalFrames;
      const layers = state.present.layers.map((l) => {
        if (l.id !== action.layerId) return l;
        return {
          ...l,
          presetBlocks: (l.presetBlocks ?? []).map((b) =>
            b.id === action.blockId
              ? {
                  ...b,
                  ...action.patch,
                  start:
                    action.patch.start !== undefined
                      ? clamp(Math.round(action.patch.start), 0, max - 2)
                      : b.start,
                  duration:
                    action.patch.duration !== undefined
                      ? Math.max(2, Math.round(action.patch.duration))
                      : b.duration,
                }
              : b,
          ),
        };
      });
      const next = { ...state.present, layers };
      return action.recordHistory ? commitSnapshot(state, next) : { ...state, present: next };
    }
    case 'REMOVE_PRESET_BLOCK': {
      const layers = state.present.layers.map((l) =>
        l.id === action.layerId
          ? { ...l, presetBlocks: (l.presetBlocks ?? []).filter((b) => b.id !== action.blockId) }
          : l,
      );
      return commitSnapshot(state, {
        ...state.present,
        layers,
        selectedPresetBlock: null,
      });
    }
    case 'BAKE_PRESET_BLOCK': {
      const layers = state.present.layers.map((l) => {
        if (l.id !== action.layerId) return l;
        return {
          ...l,
          keyframes: { ...l.keyframes, ...action.patch },
          presetBlocks: (l.presetBlocks ?? []).filter((b) => b.id !== action.blockId),
        };
      });
      return commitSnapshot(state, {
        ...state.present,
        layers,
        selectedPresetBlock: null,
      });
    }
    case 'APPLY_KEYFRAMES_PATCH': {
      const layers = state.present.layers.map((layer) => {
        if (layer.id !== action.layerId) return layer;
        return {
          ...layer,
          keyframes: { ...layer.keyframes, ...action.patch },
        };
      });
      return commitSnapshot(state, { ...state.present, layers });
    }
    case 'ADD_LAYERS': {
      const idx =
        action.insertIndex !== undefined
          ? clamp(action.insertIndex, 0, state.present.layers.length)
          : 0;
      const nextLayers = [
        ...state.present.layers.slice(0, idx),
        ...action.layers,
        ...state.present.layers.slice(idx),
      ];
      return commitSnapshot(state, {
        ...state.present,
        layers: nextLayers,
        selectedLayerId: action.layers[0]?.id ?? state.present.selectedLayerId,
        selectedKeyframeIds: [],
      });
    }
    case 'REMOVE_LAYER': {
      const remaining = withoutLayer(state.present.layers, action.id);
      return commitSnapshot(state, {
        ...state.present,
        layers: remaining,
        selectedLayerId:
          !remaining.some((l) => l.id === state.present.selectedLayerId)
            ? remaining[0]?.id ?? null
            : state.present.selectedLayerId,
        selectedKeyframeIds: [],
      });
    }
    case 'SPLIT_LAYER': {
      const idx = state.present.layers.findIndex((l) => l.id === action.layerId);
      const src = state.present.layers[idx];
      const f = Math.round(action.frame);
      if (!src || src.locked || f <= src.startFrame || f > src.endFrame) return state;
      if (src.isGroup) {
        return editorReducer(state, { type: 'ADD_TOAST', message: 'A group cannot be split', detail: 'Ungroup it or split the layers inside.' });
      }
      // Keyframes are absolute-time, so both halves keep them and stay continuous at the cut.
      const blocks = src.presetBlocks ?? [];
      const second: Layer = {
        ...cloneLayerWithNewIds(src, `${src.name} (2)`),
        startFrame: f,
        startOffset: (src.startOffset || 0) + (f - src.startFrame),
        presetBlocks: blocks
          .filter((b) => b.start + b.duration > f)
          .map((b) => ({ ...b, id: `pb_${Math.random().toString(36).slice(2, 9)}` })),
      };
      const first: Layer = {
        ...src,
        endFrame: f - 1,
        presetBlocks: blocks.filter((b) => b.start < f),
      };
      const layers = [...state.present.layers];
      layers.splice(idx, 1, second, first);
      return commitSnapshot(state, {
        ...state.present,
        layers,
        selectedLayerId: second.id,
        selectedKeyframeIds: [],
        selectedPresetBlock: null,
      });
    }
    case 'MOVE_LAYER': {
      const all = state.present.layers;
      const src = all.find((l) => l.id === action.id);
      let target = all.find((l) => l.id === action.targetId);
      if (!src || !target || src === target) return state;
      const inside = groupOf(src, all);
      if (inside) {
        // a member only changes order within its own group
        const chain = [target, ...groupsOf(all, target.id)];
        target = chain.find((l) => groupOf(l, all)?.id === inside.id);
      } else {
        target = groupsOf(all, target.id).pop() ?? target;
      }
      if (!target || target === src) return state;
      const blockOf = (l: Layer) => new Set([l.id, ...membersOf(all, l.id).map((m) => m.id)]);
      const moving = blockOf(src);
      const anchor = blockOf(target);
      const block = all.filter((l) => moving.has(l.id));
      const rest = all.filter((l) => !moving.has(l.id));
      const positions = rest.flatMap((l, i) => (anchor.has(l.id) ? [i] : []));
      const at = action.after ? positions[positions.length - 1] + 1 : positions[0];
      const next = [...rest.slice(0, at), ...block, ...rest.slice(at)];
      if (next.every((l, i) => l === all[i])) return state;
      return commitSnapshot(state, { ...state.present, layers: next });
    }
    case 'SET_ASSETS': {
      const merged = new Map<string, Asset>();
      state.assets.forEach((a) => merged.set(a.id, a));
      action.assets.forEach((a) => merged.set(a.id, a));
      return { ...state, assets: Array.from(merged.values()) };
    }
    case 'ADD_ASSET':
      return {
        ...state,
        assets: [action.asset, ...state.assets.filter((a) => a.id !== action.asset.id)],
      };
    case 'UPDATE_ASSET': {
      const nextAssets = state.assets.map((a) =>
        a.id === action.localId ? { ...a, ...action.patch } : a,
      );
      const nextId = action.patch.id ?? action.localId;
      const nextUrl = action.patch.url;
      const nextLayers =
        nextId !== action.localId || nextUrl
          ? state.present.layers.map((l) =>
              l.assetId === action.localId
                ? {
                    ...l,
                    assetId: nextId,
                    mediaUrl: nextUrl ?? l.mediaUrl,
                  }
                : l,
            )
          : state.present.layers;
      return {
        ...state,
        assets: nextAssets,
        present: { ...state.present, layers: nextLayers },
      };
    }
    case 'UPDATE_LAYER_AUDIO': {
      const layers = state.present.layers.map((layer) => {
        if (layer.id !== action.layerId) return layer;
        const currentAudio: AudioConfig = layer.audio ?? {
          fadeInFrames: 0,
          fadeOutFrames: 0,
          muted: false,
        };
        return {
          ...layer,
          audio: { ...currentAudio, ...action.patch },
        };
      });
      const next = { ...state.present, layers };
      return action.recordHistory ? commitSnapshot(state, next) : { ...state, present: next };
    }
    case 'UPDATE_TEXT_CONFIG': {
      const layers = state.present.layers.map((layer) => {
        if (layer.id !== action.layerId || !layer.text) return layer;
        return {
          ...layer,
          name:
            action.patch.content !== undefined
              ? action.patch.content.trim().slice(0, 24) || 'Text'
              : layer.name,
          text: { ...layer.text, ...action.patch },
        };
      });
      const next = { ...state.present, layers };
      return action.recordHistory ? commitSnapshot(state, next) : { ...state, present: next };
    }
    case 'UPDATE_TYPOGRAPHY': {
      const layers = state.present.layers.map((layer) => {
        if (layer.id !== action.layerId || !layer.text) return layer;
        return {
          ...layer,
          text: {
            ...layer.text,
            typography: { ...layer.text.typography, ...action.patch },
          },
        };
      });
      const next = { ...state.present, layers };
      return action.recordHistory ? commitSnapshot(state, next) : { ...state, present: next };
    }
    case 'ADD_TEXT_ANIMATOR': {
      const layers = state.present.layers.map((layer) => {
        if (layer.id !== action.layerId || !layer.text) return layer;
        return {
          ...layer,
          text: {
            ...layer.text,
            animators: [...layer.text.animators, action.animator],
          },
        };
      });
      return commitSnapshot(state, { ...state.present, layers });
    }
    case 'REMOVE_TEXT_ANIMATOR': {
      const layers = state.present.layers.map((layer) => {
        if (layer.id !== action.layerId || !layer.text) return layer;
        return {
          ...layer,
          text: {
            ...layer.text,
            animators: layer.text.animators.filter((a) => a.id !== action.animatorId),
          },
        };
      });
      return commitSnapshot(state, { ...state.present, layers });
    }
    case 'UPDATE_TEXT_ANIMATOR': {
      const layers = state.present.layers.map((layer) => {
        if (layer.id !== action.layerId || !layer.text) return layer;
        return {
          ...layer,
          text: {
            ...layer.text,
            animators: layer.text.animators.map((a) =>
              a.id === action.animatorId ? { ...a, ...action.patch } : a,
            ),
          },
        };
      });
      return commitSnapshot(state, { ...state.present, layers });
    }
    case 'TOGGLE_FAVORITE_FONT': {
      const exists = state.favoriteFonts.includes(action.family);
      return {
        ...state,
        favoriteFonts: exists
          ? state.favoriteFonts.filter((f) => f !== action.family)
          : [action.family, ...state.favoriteFonts],
      };
    }
    case 'ADD_RECENT_FONT': {
      return {
        ...state,
        recentFonts: [
          action.family,
          ...state.recentFonts.filter((f) => f !== action.family),
        ].slice(0, 6),
      };
    }
    case 'TOGGLE_SCALE_LINK': {
      const layers = state.present.layers.map((l) =>
        l.id === action.layerId ? { ...l, scaleLinked: l.scaleLinked === false } : l,
      );
      return commitSnapshot(state, { ...state.present, layers });
    }
    case 'UPDATE_LAYER_APPEARANCE': {
      const layers = state.present.layers.map((l) =>
        l.id === action.layerId ? reconcileAnimatedEdit(l, { ...l, ...action.patch }, state.currentFrame) : l,
      );
      const next = { ...state.present, layers };
      return action.recordHistory ? commitSnapshot(state, next) : { ...state, present: next };
    }
    case 'SET_LAYER_BLUR_EFFECT': {
      // Gaussian Blur as an effect: add (initial value) or remove (also clears keyframes)
      const layers = state.present.layers.map((l) => {
        if (l.id !== action.layerId || l.locked) return l;
        if (action.enabled) return l.blur !== undefined ? l : { ...l, blur: 10 };
        const { blur: _b, ...rest } = l;
        void _b;
        const animated = { ...(l.animated ?? {}) };
        delete animated.blur;
        return { ...rest, animated } as Layer;
      });
      return commitSnapshot(state, { ...state.present, layers });
    }
    case 'TOGGLE_PROP_KEYFRAME':
    case 'REMOVE_PROP_KEYFRAME':
    case 'MOVE_PROP_KEYFRAME': {
      const layers = state.present.layers.map((layer) => {
        if (layer.id !== action.layerId || layer.locked) return layer;
        const list = layer.animated?.[action.path] ?? [];
        const withList = (l: Layer, next: typeof list): Layer => {
          const animated = { ...(l.animated ?? {}) };
          if (next.length === 0) delete animated[action.path];
          else animated[action.path] = sortPropKeyframes(next);
          return { ...l, animated };
        };
        if (action.type === 'MOVE_PROP_KEYFRAME') {
          const f = Math.max(0, Math.round(action.frame));
          if (list.some((k) => k.id !== action.keyframeId && k.frame === f)) return layer;
          return withList(layer, list.map((k) => (k.id === action.keyframeId ? { ...k, frame: f } : k)));
        }
        const existing =
          action.type === 'REMOVE_PROP_KEYFRAME'
            ? list.find((k) => k.id === action.keyframeId)
            : list.find((k) => k.frame === action.frame);
        // value resolved at the reference frame (becomes the base value if the animation ends)
        const refFrame = existing ? existing.frame : (action as { frame: number }).frame ?? state.currentFrame;
        const cur = getPath(resolveAnimatedLayer(layer, refFrame), action.path);
        if (existing) {
          const rest = list.filter((k) => k.id !== existing.id);
          const l = withList(layer, rest);
          return rest.length === 0 && cur !== undefined ? setPath(l, action.path, cur) : l;
        }
        if (cur === undefined) return layer;
        const mat = materializePath(layer, action.path);
        return withList(mat, upsertPropKeyframe(list, refFrame, cur));
      });
      const next = { ...state.present, layers };
      return action.type === 'MOVE_PROP_KEYFRAME' && action.recordHistory === false
        ? { ...state, present: next }
        : commitSnapshot(state, next);
    }
    case 'SEPARATE_SVG': {
      const layers = state.present.layers;
      const index = layers.findIndex((l) => l.id === action.layerId);
      const layer = layers[index];
      if (!layer || layer.kind !== 'svg' || layer.locked) return state;
      const usedAsMatte = layers.some((l) => l.matte?.layerId === layer.id);
      const result =
        layer.mask || layer.matte || usedAsMatte
          ? { reason: 'Remove the mask from this layer before splitting.' }
          : splitIntoParts(layer, action.markup);
      if (!result.layers) {
        return editorReducer(state, { type: 'ADD_TOAST', message: 'Could not split', detail: result.reason });
      }
      const next = commitSnapshot(state, {
        ...state.present,
        layers: [...layers.slice(0, index), ...result.layers, ...layers.slice(index + 1)],
        selectedLayerId: layer.id,
        selectedKeyframeIds: [],
      });
      return editorReducer(next, {
        type: 'ADD_TOAST',
        message: `Split into ${result.layers.length - 1} parts`,
        detail: 'Open the group on the timeline to animate each part.',
      });
    }

    case 'SET_LAYER_PARENT': {
      if (action.layerId === action.parentId) return state;
      const child = state.present.layers.find((l) => l.id === action.layerId);
      // parenting a member to something else would pull it out of the group with a jump
      if (child && groupOf(child, state.present.layers)) {
        return editorReducer(state, { type: 'ADD_TOAST', message: 'Layer inside a group', detail: 'Ungroup before parenting it to another layer.' });
      }
      if (action.parentId) {
        const byId = new Map(state.present.layers.map((l) => [l.id, l]));
        if (!byId.has(action.parentId)) return state;
        // prevents cycles: the new parent cannot be a descendant of this layer
        for (let p = byId.get(action.parentId), n = 0; p && n < 100; p = p.parentId ? byId.get(p.parentId) : undefined, n++) {
          if (p.id === action.layerId) return state;
        }
      }
      const layers = state.present.layers.map((l) =>
        l.id === action.layerId
          ? {
              ...l,
              parentId: action.parentId,
              // the link applies from the current frame (no "jump" and without following the parent's past)
              parentFrame: action.parentId ? Math.max(0, Math.round(action.frame ?? state.currentFrame)) : null,
            }
          : l,
      );
      return commitSnapshot(state, { ...state.present, layers });
    }
    case 'RENAME_LAYER': {
      const name = action.name.trim();
      if (!name) return state;
      const layers = state.present.layers.map((l) => (l.id === action.layerId ? { ...l, name } : l));
      return commitSnapshot(state, { ...state.present, layers });
    }
    case 'SET_LAYER_LABEL_COLOR': {
      const layers = state.present.layers.map((l) =>
        l.id === action.layerId ? { ...l, labelColor: action.color ?? undefined } : l,
      );
      return commitSnapshot(state, { ...state.present, layers });
    }
    case 'DUPLICATE_LAYER': {
      const idx = state.present.layers.findIndex((l) => l.id === action.layerId);
      if (idx === -1) return state;
      const src = state.present.layers[idx];
      const copies = cloneWithMembers(state.present.layers, src, `${src.name} Copy`);
      const nextLayers = [
        ...state.present.layers.slice(0, idx),
        ...copies,
        ...state.present.layers.slice(idx),
      ];
      return commitSnapshot(state, {
        ...state.present,
        layers: nextLayers,
        selectedLayerId: copies[0].id,
        selectedKeyframeIds: [],
      });
    }
    case 'COPY_SELECTED_LAYER': {
      const src = state.present.layers.find((l) => l.id === state.present.selectedLayerId);
      if (!src) return state;
      const [copied, ...children] = cloneWithMembers(state.present.layers, src, `${src.name} Copy`);
      if (action.cut) {
        const remaining = withoutLayer(state.present.layers, src.id);
        return {
          ...commitSnapshot(state, {
            ...state.present,
            layers: remaining,
            selectedLayerId: remaining[0]?.id ?? null,
            selectedKeyframeIds: [],
          }),
          clipboardLayer: { layer: copied, cut: true, children },
        };
      }
      return { ...state, clipboardLayer: { layer: copied, cut: false, children } };
    }
    case 'PASTE_LAYER': {
      if (!state.clipboardLayer) return state;
      const { layer: held, cut, children = [] } = state.clipboardLayer;
      const [pasted, ...rest] = cloneWithMembers(
        [held, ...children],
        held,
        cut ? held.name.replace(/ Copy$/, '') : held.name,
      );
      // pasted outside any group
      const root = groupOf(held, state.present.layers) ? { ...pasted, parentId: null } : pasted;
      const nextLayers = [root, ...rest, ...state.present.layers];
      return {
        ...commitSnapshot(state, {
          ...state.present,
          layers: nextLayers,
          selectedLayerId: root.id,
          selectedKeyframeIds: [],
        }),
        clipboardLayer: cut ? null : state.clipboardLayer,
      };
    }
    case 'SELECT_LAYERS': {
      const [first = null, ...extra] = action.ids;
      return {
        ...state,
        multiSelection: extra,
        present: { ...state.present, selectedLayerId: first, selectedKeyframeIds: [], selectedPresetBlock: null },
      };
    }
    case 'MOVE_LAYERS_IN_TIME': {
      // always from before the drag: going past the end and back does not shorten the layer
      const from = state.dragBase ?? state.present;
      const layers = shiftLayers(from.layers, action.ids, Math.round(action.delta), from.project.totalFrames);
      const next = { ...state.present, layers };
      return action.recordHistory ? commitSnapshot(state, next) : { ...state, present: next };
    }
    case 'STAGGER_LAYERS': {
      const { fps, totalFrames } = state.present.project;
      const step = action.direction * Math.max(1, Math.round((2 * fps) / 30));
      const result = staggerLayers(state.present.layers, marked(state), step, totalFrames);
      if (!result.layers) {
        return editorReducer(state, { type: 'ADD_TOAST', message: 'Could not stagger', detail: result.reason });
      }
      return commitSnapshot(state, { ...state.present, layers: result.layers, selectedKeyframeIds: [] });
    }
    case 'TOGGLE_MULTI_SELECT': {
      const primary = state.present.selectedLayerId;
      const marked = primary ? [primary, ...state.multiSelection] : [];
      const next = marked.includes(action.id) ? marked.filter((id) => id !== action.id) : [...marked, action.id];
      const [first = null, ...extra] = next;
      return {
        ...state,
        multiSelection: extra,
        present: { ...state.present, selectedLayerId: first, selectedKeyframeIds: [] },
      };
    }
    case 'GROUP_LAYERS': {
      const result = groupLayers(
        state.present.layers,
        [state.present.selectedLayerId, ...state.multiSelection].filter((id): id is string => !!id),
        state.currentFrame,
        state.present.project.fps,
      );
      if (!result.layers) {
        return editorReducer(state, { type: 'ADD_TOAST', message: 'Could not group', detail: result.reason });
      }
      return {
        ...commitSnapshot(state, {
          ...state.present,
          layers: result.layers,
          selectedLayerId: result.groupId!,
          selectedKeyframeIds: [],
        }),
        multiSelection: [],
      };
    }
    case 'UNGROUP_LAYER': {
      const picked = state.present.layers.find((l) => l.id === (action.layerId ?? state.present.selectedLayerId));
      const groupId = picked?.isGroup ? picked.id : picked && groupOf(picked, state.present.layers)?.id;
      if (!groupId) return state;
      const result = ungroupLayer(state.present.layers, groupId, state.currentFrame, state.present.project.fps);
      if (!result.layers) {
        return result.reason
          ? editorReducer(state, { type: 'ADD_TOAST', message: 'Could not ungroup', detail: result.reason })
          : state;
      }
      const next = commitSnapshot(state, {
        ...state.present,
        layers: result.layers,
        selectedLayerId: result.selected ?? null,
        selectedKeyframeIds: [],
        selectedPresetBlock: null,
      });
      return result.notification
        ? editorReducer(next, { type: 'ADD_TOAST', message: 'Group removed', detail: result.notification })
        : next;
    }
    case 'APPLY_TEXT_PRESET': {
      const several = presetTargets(state, action.layerId);
      if (several) return applyToEach(state, several, (s, layerId) => reduce({ ...s, multiSelection: [] }, { ...action, layerId }));
      const layer = state.present.layers.find((l) => l.id === action.layerId);
      const def = TEXT_PRESETS.find((p) => p.id === action.presetId);
      if (!layer || !layer.text || !def || layer.locked) return state;
      const content = layer.text.content;
      const baseSpan = animatorSpan(def.buildAnimator(0), content);
      const len = baseSpan ? baseSpan.end - baseSpan.start : 0;
      const nat: 'in' | 'out' = def.kind === 'out' ? 'out' : 'in';
      const inStart = layer.startFrame;
      const outStart = Math.max(layer.startFrame, layer.endFrame - len);
      const mode = state.presetMode;
      const places: Array<{ start: number; reverse: boolean }> =
        mode === 'both'
          ? [
              { start: inStart, reverse: nat === 'out' },
              { start: outStart, reverse: nat === 'in' },
            ]
          : mode === 'in'
            ? [{ start: inStart, reverse: nat === 'out' }]
            : mode === 'out'
              ? [{ start: outStart, reverse: nat === 'in' }]
              : [nat === 'in' ? { start: inStart, reverse: false } : { start: outStart, reverse: false }];
      const created = places.map((pl) => ({ ...def.buildAnimator(pl.start), reverse: pl.reverse }));
      let list = layer.text.animators;
      created.forEach((a) => {
        const sa = animatorSpan(a, content);
        list = list.filter((o) => {
          const so = animatorSpan(o, content);
          if (!sa || !so) return true;
          return so.end < sa.start || so.start > sa.end;
        });
        list = [...list, a];
      });
      const layers = state.present.layers.map((l) =>
        l.id === layer.id && l.text
          ? { ...l, motionBlur: true, text: { ...l.text, animators: list } }
          : l,
      );
      return commitSnapshot(state, { ...state.present, layers, selectedLayerId: layer.id });
    }
    case 'SET_TEXT_ANIMATOR_SPAN': {
      const layers = state.present.layers.map((layer) => {
        if (layer.id !== action.layerId || !layer.text || layer.locked) return layer;
        const animators = layer.text.animators.map((anim) => {
          if (anim.id !== action.animatorId) return anim;
          const r = animatorKeyRange(anim);
          if (!r) return anim;
          const total = state.present.project.totalFrames;
          const newStart = clamp(Math.round(action.start), 0, total);
          const newEnd = clamp(Math.max(Math.round(action.end), newStart + (r.max > r.min ? 1 : 0)), 0, total);
          const nextProps = { ...anim.properties };
          (Object.keys(nextProps) as Array<keyof typeof nextProps>).forEach((p) => {
            const arr = nextProps[p];
            if (!arr) return;
            nextProps[p] = arr.map((k) => ({
              ...k,
              frame:
                r.max > r.min
                  ? Math.round(newStart + ((k.frame - r.min) * (newEnd - newStart)) / (r.max - r.min))
                  : newStart,
            }));
          });
          return { ...anim, properties: nextProps };
        });
        return { ...layer, text: { ...layer.text, animators } };
      });
      const next = { ...state.present, layers };
      return action.recordHistory ? commitSnapshot(state, next) : { ...state, present: next };
    }
    case 'MOVE_TEXT_ANIMATOR_FRAMES': {
      const layers = state.present.layers.map((layer) => {
        if (layer.id !== action.layerId || !layer.text) return layer;
        const animators = layer.text.animators.map((anim) => {
          if (anim.id !== action.animatorId) return anim;
          const allFrames: number[] = [];
          Object.values(anim.properties).forEach((arr) => {
            arr?.forEach((k) => allFrames.push(k.frame));
          });
          if (allFrames.length === 0) return anim;
          const minF = Math.min(...allFrames);
          const maxF = Math.max(...allFrames);
          const nextProps = { ...anim.properties };
          (Object.keys(nextProps) as Array<keyof typeof nextProps>).forEach((p) => {
            const arr = nextProps[p];
            if (!arr) return;
            nextProps[p] = arr.map((k) => {
              if (action.edge === 'start') {
                const ratio = maxF > minF ? (maxF - k.frame) / (maxF - minF) : 1;
                return {
                  ...k,
                  frame: clamp(Math.round(k.frame + action.deltaFrames * ratio), 0, state.present.project.totalFrames),
                };
              }
              if (action.edge === 'end') {
                const ratio = maxF > minF ? (k.frame - minF) / (maxF - minF) : 1;
                return {
                  ...k,
                  frame: clamp(Math.round(k.frame + action.deltaFrames * ratio), 0, state.present.project.totalFrames),
                };
              }
              return {
                ...k,
                frame: clamp(k.frame + action.deltaFrames, 0, state.present.project.totalFrames),
              };
            });
          });
          return { ...anim, properties: nextProps };
        });
        return { ...layer, text: { ...layer.text, animators } };
      });
      return commitSnapshot(state, { ...state.present, layers });
    }
    case 'LOAD_PROJECT':
      // opens another project: clears selection, history and playback
      const layers = upgradePresetIds(action.layers);
      return {
        ...state,
        assets: action.assets,
        currentFrame: 0,
        isPlaying: false,
        past: [],
        future: [],
        present: {
          project: action.project,
          layers,
          selectedLayerId: layers[0]?.id ?? null,
          selectedKeyframeIds: [],
          selectedPresetBlock: null,
          workArea: action.workArea,
        },
      };
    case 'CLEAR_SCENE':
      return commitSnapshot(state, {
        ...state.present,
        layers: [],
        selectedLayerId: null,
        selectedKeyframeIds: [],
      });
    case 'LOAD_DEMO_SCENE': {
      const demo = createDemoLayers();
      return commitSnapshot(state, {
        ...state.present,
        project: DEFAULT_PROJECT,
        layers: demo,
        selectedLayerId: demo[0].id,
        selectedKeyframeIds: [],
        workArea: [0, DEFAULT_PROJECT.totalFrames],
      });
    }
    case 'COPY_SELECTED_KEYFRAMES': {
      const idSet = new Set(state.present.selectedKeyframeIds);
      if (idSet.size === 0) return state;
      const entries: ClipboardKeyframeEntry[] = [];
      let minFrame = Infinity;
      state.present.layers.forEach((layer) => {
        (Object.keys(layer.keyframes) as AnimatableProp[]).forEach((prop) => {
          (layer.keyframes[prop] ?? []).forEach((kf) => {
            if (idSet.has(kf.id)) {
              if (kf.frame < minFrame) minFrame = kf.frame;
              entries.push({ layerId: layer.id, prop, offsetFrame: kf.frame, kf });
            }
          });
        });
      });
      if (entries.length === 0) return state;
      return {
        ...state,
        clipboardKeyframes: entries.map((e) => ({
          ...e,
          offsetFrame: e.offsetFrame - minFrame,
        })),
      };
    }
    case 'PASTE_KEYFRAMES_AT_PLAYHEAD': {
      if (state.clipboardKeyframes.length === 0) return state;
      const max = state.present.project.totalFrames;
      const targetLayerFallback = state.present.selectedLayerId;
      const newSelectedIds: string[] = [];

      const layers = state.present.layers.map((layer) => {
        const matching = state.clipboardKeyframes.filter(
          (item) =>
            item.layerId === layer.id ||
            (targetLayerFallback === layer.id &&
              !state.present.layers.some((l) => l.id === item.layerId)),
        );
        if (matching.length === 0 || layer.locked) return layer;

        const nextKfs = { ...layer.keyframes };
        matching.forEach((item) => {
          const targetFrame = clamp(state.currentFrame + item.offsetFrame, 0, max);
          const cloned: Keyframe = {
            ...item.kf,
            id: `kf_${Math.random().toString(36).slice(2, 9)}`,
            frame: targetFrame,
            easing: {
              in: { ...item.kf.easing.in },
              out: { ...item.kf.easing.out },
            },
          };
          newSelectedIds.push(cloned.id);
          const existing = (nextKfs[item.prop] ?? []).filter((k) => k.frame !== targetFrame);
          nextKfs[item.prop] = sortKeyframes([...existing, cloned]);
        });
        return { ...layer, keyframes: nextKfs };
      });

      if (newSelectedIds.length === 0) return state;
      return commitSnapshot(state, {
        ...state.present,
        layers,
        selectedKeyframeIds: newSelectedIds,
      });
    }
    case 'JUMP_NEAREST_KEYFRAME': {
      const framesSet = new Set<number>();
      state.present.layers.forEach((layer) => {
        if (!layer.visible) return;
        (Object.keys(layer.keyframes) as AnimatableProp[]).forEach((prop) => {
          (layer.keyframes[prop] ?? []).forEach((kf) => framesSet.add(kf.frame));
        });
      });
      const frames = Array.from(framesSet).sort((a, b) => a - b);
      if (frames.length === 0) return state;
      if (action.direction === 'prev') {
        const prev = [...frames].reverse().find((f) => f < state.currentFrame);
        return prev !== undefined ? { ...state, currentFrame: prev } : state;
      }
      const next = frames.find((f) => f > state.currentFrame);
      return next !== undefined ? { ...state, currentFrame: next } : state;
    }
    case 'UNDO': {
      if (state.past.length === 0) return state;
      const previous = state.past[state.past.length - 1];
      return {
        ...state,
        past: state.past.slice(0, -1),
        present: previous,
        future: [state.present, ...state.future],
      };
    }
    case 'REDO': {
      if (state.future.length === 0) return state;
      const next = state.future[0];
      return {
        ...state,
        past: [...state.past, state.present],
        present: next,
        future: state.future.slice(1),
      };
    }
    default:
      return state;
  }
}
