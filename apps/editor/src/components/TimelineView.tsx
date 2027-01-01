import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  CircleDot,
  Eye,
  EyeOff,
  Folder,
  Blend,
  Link,
  Lock,
  Type,
  Unlink2,
  Unlock,
  Spline,
  Wind,
} from 'lucide-react';
import type { Asset, Keyframe, Layer, PresetBlock, PropKeyframe, TextAnimator } from '../types/motion';
import { animatorSpan } from '../engine/textAnimators';
import type { EditorAction } from '../state/editorReducer';
import { clamp, formatTimecode, getAllLayerKeyframes } from '../engine/interpolation';
import { MOTION_PRESETS, bakePreset } from '../engine/presets';
import { KeyframeGlyph } from './KeyframeGlyph';
import { PathThumb } from './PathThumb';
import { groupOf, groupsOf } from '../engine/groups';
import { shiftBounds } from '../state/timeShift';
import { LABEL_COLORS, propRows, rowKeyframes, rowValueText, dynRows, dynValueText } from './timeline/rows';

interface TimelineViewProps {
  layers: Layer[];
  assets: Asset[];
  selectedLayerId: string | null;
  multiSelection?: string[];
  selectedKeyframeIds: string[];
  selectedPresetBlock?: { layerId: string; blockId: string } | null;
  currentFrame: number;
  timecodeMode?: 'timecode' | 'frames';
  totalFrames: number;
  fps: number;
  workArea: [number, number];
  zoom: number;
  onImportFilesAtTimeline?: (
    files: FileList | File[],
    frame: number,
    insertIndex: number,
  ) => void;
  onDropAssetAtTimeline?: (
    assetId: string,
    frame: number,
    insertIndex: number,
  ) => void;
  dispatch: React.Dispatch<EditorAction>;
}

interface MarqueeBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const TimelineView: React.FC<TimelineViewProps> = ({
  layers,
  assets,
  selectedLayerId,
  multiSelection = [],
  selectedKeyframeIds,
  selectedPresetBlock = null,
  currentFrame,
  timecodeMode = 'timecode',
  totalFrames,
  fps,
  workArea,
  zoom,
  onImportFilesAtTimeline,
  onDropAssetAtTimeline,
  dispatch,
}) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const tracksScrollRef = useRef<HTMLDivElement>(null);
  const tracksInnerRef = useRef<HTMLDivElement>(null);
  const [expandedLayers, setExpandedLayers] = useState<Record<string, boolean>>({});
  // closed group = a single row; members appear when opening the arrow
  const rows = layers.filter((l) => groupsOf(layers, l.id).every((g) => expandedLayers[g.id]));
  // piece picked on the canvas: open groups down to it
  useEffect(() => {
    const groups = selectedLayerId ? groupsOf(layers, selectedLayerId) : [];
    if (groups.length === 0) return;
    setExpandedLayers((prev) => ({ ...prev, ...Object.fromEntries(groups.map((g) => [g.id, true])) }));
    // only when the selection changes: closing the group afterwards stays possible
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedLayerId]);
  const [layerReorder, setLayerReorder] = useState<{ overId: string; after: boolean } | null>(null);
  const [dragOverLayerId, setDragOverLayerId] = useState<string | null>(null);
  // pick whip: dragging from the icon to another layer sets the parent
  // own tooltip (the native `title` does not show everywhere)
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null);
  const tipProps = (text: string) => ({
    onMouseEnter: (e: React.MouseEvent) => {
      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
      setTip({ x: r.left + r.width / 2, y: r.bottom + 6, text });
    },
    onMouseLeave: () => setTip(null),
    'aria-label': text,
  });
  const [whip, setWhip] = useState<{ x1: number; y1: number; x2: number; y2: number; overId: string | null } | null>(null);

  // name column width (draggable, persisted)
  const [namesW, setNamesW] = useState<number>(() => {
    const v = Number(typeof localStorage !== 'undefined' ? localStorage.getItem('motion.tl.namesW') : NaN);
    return Number.isFinite(v) && v >= 140 ? Math.min(520, v) : 240;
  });
  const startNamesResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = namesW;
    let w = startW;
    const onMove = (ev: MouseEvent) => {
      w = Math.max(140, Math.min(520, startW + ev.clientX - startX));
      setNamesW(w);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      try {
        localStorage.setItem('motion.tl.namesW', String(w));
      } catch {
        /* no storage */
      }
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // rename (double click) and label color
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [colorMenu, setColorMenu] = useState<{ layerId: string; x: number; y: number } | null>(null);
  const commitRename = (layerId: string, value: string) => {
    setRenamingId(null);
    const cur = layers.find((l) => l.id === layerId);
    if (cur && value.trim() && value.trim() !== cur.name) {
      dispatch({ type: 'RENAME_LAYER', layerId, name: value });
    }
  };
  useEffect(() => {
    if (!colorMenu) return;
    const close = () => setColorMenu(null);
    const t = setTimeout(() => window.addEventListener('mousedown', close), 0);
    return () => {
      clearTimeout(t);
      window.removeEventListener('mousedown', close);
    };
  }, [colorMenu]);

  const startWhip = (e: React.MouseEvent, layerId: string, kind: 'parent' | 'matte' = 'parent') => {
    e.stopPropagation();
    e.preventDefault();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const x1 = r.left + r.width / 2;
    const y1 = r.top + r.height / 2;
    const startX = e.clientX;
    const startY = e.clientY;
    let moved = false;
    const targetAt = (cx: number, cy: number) => {
      const el = document.elementFromPoint(cx, cy)?.closest('[data-layer-id]') as HTMLElement | null;
      const id = el?.dataset.layerId ?? null;
      return id && id !== layerId ? id : null;
    };
    const onMove = (ev: MouseEvent) => {
      if (Math.hypot(ev.clientX - startX, ev.clientY - startY) > 4) moved = true;
      setWhip({ x1, y1, x2: ev.clientX, y2: ev.clientY, overId: targetAt(ev.clientX, ev.clientY) });
    };
    const onUp = (ev: MouseEvent) => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      setWhip(null);
      if (!moved) {
        // single click: unparents
        if (kind === 'matte') dispatch({ type: 'SET_LAYER_MATTE', layerId, matte: null });
        else dispatch({ type: 'SET_LAYER_PARENT', layerId, parentId: null });
        return;
      }
      const target = targetAt(ev.clientX, ev.clientY);
      if (target && kind === 'matte') {
        const tl = layers.find((l) => l.id === target);
        if (tl?.kind === 'audio' || tl?.isGroup) return;
        dispatch({ type: 'SELECT_LAYER', id: layerId });
        dispatch({ type: 'SET_LAYER_MATTE', layerId, matte: { layerId: target } });
        // opens the matte settings in the inspector
        window.dispatchEvent(new CustomEvent('motion:reveal-matte'));
      } else if (target) {
        dispatch({ type: 'SET_LAYER_PARENT', layerId, parentId: target });
      } else {
        // dropping nowhere: keeps the current parent
      }
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };
  const [timelineDropOver, setTimelineDropOver] = useState(false);
  const [marquee, setMarquee] = useState<MarqueeBox | null>(null);
  const [blockMenu, setBlockMenu] = useState<{
    x: number;
    y: number;
    layer: Layer;
    block: PresetBlock;
  } | null>(null);

  const selectedSet = new Set(selectedKeyframeIds);
  const trackWidth = Math.max(600, totalFrames * zoom + 140);

  const frameFromClientX = (clientX: number): number => {
    const el = tracksScrollRef.current;
    if (!el) return currentFrame;
    const rect = el.getBoundingClientRect();
    const x = clientX - rect.left + el.scrollLeft - 12;
    return clamp(Math.round(x / zoom), 0, totalFrames);
  };

  const handleRulerMouseDown = (e: React.MouseEvent) => {
    const update = (cx: number) => {
      dispatch({ type: 'SET_FRAME', frame: frameFromClientX(cx) });
    };
    update(e.clientX);
    const onMove = (ev: MouseEvent) => update(ev.clientX);
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleWorkAreaDrag = (
    e: React.MouseEvent,
    mode: 'start' | 'end' | 'move',
  ) => {
    e.stopPropagation();
    const startX = e.clientX;
    const initial: [number, number] = [...workArea];
    const onMove = (ev: MouseEvent) => {
      const df = Math.round((ev.clientX - startX) / zoom);
      if (mode === 'start') {
        dispatch({
          type: 'SET_WORK_AREA',
          range: [clamp(initial[0] + df, 0, initial[1] - 4), initial[1]],
        });
      } else if (mode === 'end') {
        dispatch({
          type: 'SET_WORK_AREA',
          range: [initial[0], clamp(initial[1] + df, initial[0] + 4, totalFrames)],
        });
      } else {
        const span = initial[1] - initial[0];
        const nextStart = clamp(initial[0] + df, 0, totalFrames - span);
        dispatch({
          type: 'SET_WORK_AREA',
          range: [nextStart, nextStart + span],
        });
      }
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  /** Click on a layer (name or bar): Shift marks the range, Ctrl/⌘ marks or unmarks one. */
  const selectFromClick = (e: React.MouseEvent, id: string): boolean => {
    if (e.shiftKey && selectedLayerId) {
      const from = rows.findIndex((l) => l.id === selectedLayerId);
      const to = rows.findIndex((l) => l.id === id);
      if (from >= 0 && to >= 0) {
        // in order from the first clicked to the last: the order Stagger delays them
        const range = rows.slice(Math.min(from, to), Math.max(from, to) + 1).map((l) => l.id);
        if (to < from) range.reverse();
        dispatch({ type: 'SELECT_LAYERS', ids: range });
        return true;
      }
    }
    if (e.ctrlKey || e.metaKey || e.shiftKey) {
      dispatch({ type: 'TOGGLE_MULTI_SELECT', id });
      return true;
    }
    return false;
  };

  const handleDurationBarDrag = (
    e: React.MouseEvent,
    layer: Layer,
    mode: 'move' | 'left' | 'right',
  ) => {
    e.stopPropagation();
    if (mode === 'move' && selectFromClick(e, layer.id)) return;
    if (layer.locked) return;
    const selection = [selectedLayerId, ...multiSelection].filter((id): id is string => !!id);
    const several = mode === 'move' && multiSelection.length > 0 && selection.includes(layer.id);
    if (!several) dispatch({ type: 'SELECT_LAYER', id: layer.id });
    const startX = e.clientX;
    if (mode === 'move') {
      // moving takes the animation along (keyframes and presets) for every marked one
      const ids = several ? selection : [layer.id];
      const [min, max] = shiftBounds(layers, ids, totalFrames);
      const wanted = (cx: number) => clamp(Math.round((cx - startX) / zoom), min, max);
      let applied = 0;
      const send = (to: number, recordHistory: boolean) => {
        dispatch({ type: 'MOVE_LAYERS_IN_TIME', ids, delta: to, recordHistory });
        applied = to;
      };
      let moved = false;
      const onMove = (ev: MouseEvent) => {
        const to = wanted(ev.clientX);
        if (to === applied) return;
        moved = true;
        send(to, false);
      };
      const onUp = (ev: MouseEvent) => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        if (moved) send(wanted(ev.clientX), true);
        // click without drag on a marked one: only it stays
        else if (several) dispatch({ type: 'SELECT_LAYER', id: layer.id });
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
      return;
    }
    const origStart = layer.startFrame;
    const origEnd = layer.endFrame;

    const computeRange = (cx: number): [number, number] => {
      const df = Math.round((cx - startX) / zoom);
      if (mode === 'left') {
        return [clamp(origStart + df, 0, origEnd - 4), origEnd];
      }
      return [origStart, clamp(origEnd + df, origStart + 4, totalFrames)];
    };

    const onMove = (ev: MouseEvent) => {
      const [s, en] = computeRange(ev.clientX);
      dispatch({
        type: 'UPDATE_LAYER_RANGE',
        id: layer.id,
        startFrame: s,
        endFrame: en,
        recordHistory: false,
      });
    };
    const onUp = (ev: MouseEvent) => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      const [s, en] = computeRange(ev.clientX);
      dispatch({
        type: 'UPDATE_LAYER_RANGE',
        id: layer.id,
        startFrame: s,
        endFrame: en,
        recordHistory: true,
      });
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleKeyframeMouseDown = (
    e: React.MouseEvent,
    layer: Layer,
    targetKfs: Keyframe[],
  ) => {
    e.stopPropagation();
    const targetIds = targetKfs.map((k) => k.id);

    if (e.ctrlKey || e.metaKey) {
      dispatch({ type: 'SELECT_LAYER', id: layer.id, keepKeyframes: true });
      dispatch({ type: 'SELECT_KEYFRAMES', ids: targetIds });
      if (!layer.locked) {
        dispatch({ type: 'APPLY_KEYFRAME_EASING', ids: targetIds, mode: 'toggle-linear' });
      }
      return;
    }

    if (e.shiftKey) {
      dispatch({ type: 'SELECT_KEYFRAMES', ids: targetIds, toggle: true });
      return;
    }

    const activeIds = targetIds.some((id) => selectedSet.has(id))
      ? selectedKeyframeIds
      : targetIds;
    dispatch({ type: 'SELECT_LAYER', id: layer.id, keepKeyframes: true });
    dispatch({ type: 'SELECT_KEYFRAMES', ids: activeIds });

    if (layer.locked) return;

    // Collect all selected keyframes across all unlocked layers
    const activeSet = new Set(activeIds);
    const moving: Array<{ id: string; frame: number }> = [];
    layers.forEach((l) => {
      if (l.locked) return;
      getAllLayerKeyframes(l).forEach(({ kf }) => {
        if (activeSet.has(kf.id)) {
          moving.push({ id: kf.id, frame: kf.frame });
        }
      });
    });

    if (moving.length === 0) return;

    const primaryOrigFrame = targetKfs[0].frame;
    const minOrigFrame = Math.min(...moving.map((m) => m.frame));
    const maxOrigFrame = Math.max(...moving.map((m) => m.frame));
    const startX = e.clientX;
    let moved = false;

    const computeDeltas = (ev: MouseEvent) => {
      let df = Math.round((ev.clientX - startX) / zoom);

      // Alt+drag: proportional stretch/compress in time
      if (ev.altKey && maxOrigFrame > minOrigFrame) {
        const anchor =
          primaryOrigFrame === minOrigFrame ? maxOrigFrame : minOrigFrame;
        const denom = primaryOrigFrame - anchor;
        if (denom !== 0) {
          const nextPrimary = clamp(primaryOrigFrame + df, 0, totalFrames);
          const ratio = Math.max(0.05, (nextPrimary - anchor) / denom);
          return moving.map((m) => ({
            id: m.id,
            frame: Math.round(anchor + (m.frame - anchor) * ratio),
          }));
        }
      }

      // Shift+drag: snap primary keyframe to playhead if within 2 frames
      if (ev.shiftKey) {
        const candidate = primaryOrigFrame + df;
        if (Math.abs(candidate - currentFrame) <= 2) {
          df = currentFrame - primaryOrigFrame;
        }
      }

      // the whole block stops at the edge, without piling keyframes up
      df = clamp(df, -minOrigFrame, Math.max(0, totalFrames - maxOrigFrame));
      return moving.map((o) => ({ id: o.id, frame: o.frame + df }));
    };

    const onMove = (ev: MouseEvent) => {
      if (Math.abs(ev.clientX - startX) > 2) moved = true;
      if (!moved) return;
      dispatch({
        type: 'MOVE_KEYFRAMES',
        deltas: computeDeltas(ev),
        recordHistory: false,
      });
    };
    const onUp = (ev: MouseEvent) => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      if (moved) {
        dispatch({
          type: 'MOVE_KEYFRAMES',
          deltas: computeDeltas(ev),
          recordHistory: true,
        });
      }
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  /** Dynamic property keyframe: click = go to frame, drag = move, Alt+click = remove. */
  const handleDynKeyframeMouseDown = (e: React.MouseEvent, layer: Layer, path: string, kf: PropKeyframe) => {
    e.stopPropagation();
    e.preventDefault();
    if (e.button !== 0) return;
    dispatch({ type: 'SELECT_LAYER', id: layer.id, keepKeyframes: true });
    if (e.altKey) {
      dispatch({ type: 'REMOVE_PROP_KEYFRAME', layerId: layer.id, path, keyframeId: kf.id });
      return;
    }
    const startX = e.clientX;
    let moved = false;
    const frameAt = (ev: MouseEvent) => Math.max(0, Math.round(kf.frame + (ev.clientX - startX) / zoom));
    const onMove = (ev: MouseEvent) => {
      if (Math.abs(ev.clientX - startX) > 2) moved = true;
      if (moved)
        dispatch({ type: 'MOVE_PROP_KEYFRAME', layerId: layer.id, path, keyframeId: kf.id, frame: frameAt(ev), recordHistory: false });
    };
    const onUp = (ev: MouseEvent) => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      if (moved) dispatch({ type: 'MOVE_PROP_KEYFRAME', layerId: layer.id, path, keyframeId: kf.id, frame: frameAt(ev) });
      else dispatch({ type: 'SET_FRAME', frame: kf.frame });
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Compute vertical geometry of visible rows for marquee hit-testing
  const getVisibleKeyframePositions = () => {
    const positions: Array<{ id: string; x: number; y: number }> = [];
    let y = 28; // ruler height

    rows.forEach((layer) => {
      const rowMidY = y + 14;
      getAllLayerKeyframes(layer).forEach(({ kf }) => {
        positions.push({ id: kf.id, x: 12 + kf.frame * zoom, y: rowMidY });
      });
      y += 28;

      if (expandedLayers[layer.id]) {
        propRows(layer).forEach((row) => {
          const propMidY = y + 12;
          rowKeyframes(layer, row).forEach((kf) => {
            positions.push({ id: kf.id, x: 12 + kf.frame * zoom, y: propMidY });
          });
          y += 24;
        });
        y += dynRows(layer).length * 24;
      }
    });

    return positions;
  };

  const handleTracksMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    const inner = tracksInnerRef.current;
    if (!inner) return;
    const rect = inner.getBoundingClientRect();
    const startX = e.clientX - rect.left;
    const startY = e.clientY - rect.top;
    if (startY < 28) return; // ruler area handled separately

    const shiftKeep = e.shiftKey ? [...selectedKeyframeIds] : [];
    const kfPositions = getVisibleKeyframePositions();
    let dragging = false;

    const onMove = (ev: MouseEvent) => {
      const curX = ev.clientX - rect.left;
      const curY = ev.clientY - rect.top;
      if (!dragging && (Math.abs(curX - startX) > 3 || Math.abs(curY - startY) > 3)) {
        dragging = true;
      }
      if (!dragging) return;

      const x = Math.min(startX, curX);
      const y = Math.min(startY, curY);
      const w = Math.abs(curX - startX);
      const h = Math.abs(curY - startY);
      setMarquee({ x, y, w, h });

      const insideIds = kfPositions
        .filter((p) => p.x >= x && p.x <= x + w && p.y >= y && p.y <= y + h)
        .map((p) => p.id);

      dispatch({
        type: 'SELECT_KEYFRAMES',
        ids: ev.shiftKey ? Array.from(new Set([...shiftKeep, ...insideIds])) : insideIds,
      });
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      if (!dragging && !e.shiftKey) {
        dispatch({ type: 'SELECT_KEYFRAMES', ids: [] });
      }
      setMarquee(null);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handlePresetBlockDrag = (
    e: React.MouseEvent,
    layer: Layer,
    block: PresetBlock,
    mode: 'move' | 'left' | 'right',
  ) => {
    e.stopPropagation();
    setBlockMenu(null);
    dispatch({
      type: 'SELECT_PRESET_BLOCK',
      ref: { layerId: layer.id, blockId: block.id },
    });
    if (layer.locked) return;

    const startX = e.clientX;
    const origStart = block.start;
    const origDur = block.duration;
    const origEnd = origStart + origDur;

    const computePatch = (ev: MouseEvent) => {
      let df = Math.round((ev.clientX - startX) / zoom);
      if (mode === 'move') {
        let nextStart = clamp(origStart + df, 0, totalFrames - origDur);
        if (ev.shiftKey && Math.abs(nextStart - currentFrame) <= 2) {
          nextStart = currentFrame;
        }
        return { start: nextStart, duration: origDur };
      }
      if (mode === 'left') {
        let nextStart = clamp(origStart + df, 0, origEnd - 2);
        if (ev.shiftKey && Math.abs(nextStart - currentFrame) <= 2) {
          nextStart = currentFrame;
        }
        return { start: nextStart, duration: Math.max(2, origEnd - nextStart) };
      }
      let nextEnd = clamp(origEnd + df, origStart + 2, totalFrames);
      if (ev.shiftKey && Math.abs(nextEnd - currentFrame) <= 2) {
        nextEnd = currentFrame;
      }
      return { start: origStart, duration: Math.max(2, nextEnd - origStart) };
    };

    const onMove = (ev: MouseEvent) => {
      dispatch({
        type: 'UPDATE_PRESET_BLOCK',
        layerId: layer.id,
        blockId: block.id,
        patch: computePatch(ev),
        recordHistory: false,
      });
    };
    const onUp = (ev: MouseEvent) => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      dispatch({
        type: 'UPDATE_PRESET_BLOCK',
        layerId: layer.id,
        blockId: block.id,
        patch: computePatch(ev),
        recordHistory: true,
      });
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Text animators as blocks: moving/resizing remaps the keyframes (start/end)
  const handleTextAnimatorDrag = (
    e: React.MouseEvent,
    layer: Layer,
    anim: TextAnimator,
    mode: 'move' | 'left' | 'right',
  ) => {
    e.stopPropagation();
    e.preventDefault();
    if (layer.locked || !layer.text) return;
    dispatch({ type: 'SELECT_LAYER', id: layer.id });
    const span = animatorSpan(anim, layer.text.content);
    if (!span) return;
    const startX = e.clientX;
    const { start: s0, kfEnd: e0 } = span;
    const compute = (ev: MouseEvent) => {
      const df = Math.round((ev.clientX - startX) / zoom);
      if (mode === 'move') return { start: s0 + df, end: e0 + df };
      if (mode === 'left') return { start: Math.min(s0 + df, e0 - 1), end: e0 };
      return { start: s0, end: Math.max(e0 + df, s0 + 1) };
    };
    const send = (ev: MouseEvent, commit: boolean) =>
      dispatch({
        type: 'SET_TEXT_ANIMATOR_SPAN',
        layerId: layer.id,
        animatorId: anim.id,
        ...compute(ev),
        recordHistory: commit,
      });
    const onMove = (ev: MouseEvent) => send(ev, false);
    const onUp = (ev: MouseEvent) => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      send(ev, true);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Ctrl/Cmd/Alt + scroll = zoom anchored at the cursor. Native non passive listener so it can
  // cancel browser zoom; zoomRef avoids recreating the listener on every step.
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const zoomAnchor = useRef<{ frame: number; offsetX: number } | null>(null);
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey || e.altKey)) return;
      e.preventDefault();
      const el = tracksScrollRef.current;
      const cur = zoomRef.current;
      const next = clamp(cur * (e.deltaY > 0 ? 0.88 : 1.12), 2.5, 24);
      if (el && next !== cur) {
        const rect = el.getBoundingClientRect();
        const offsetX = e.clientX - rect.left;
        zoomAnchor.current = { frame: (offsetX + el.scrollLeft - 12) / cur, offsetX };
      }
      dispatch({ type: 'SET_TIMELINE_ZOOM', zoom: next });
    };
    root.addEventListener('wheel', onWheel, { passive: false });
    return () => root.removeEventListener('wheel', onWheel);
  }, [dispatch]);
  useLayoutEffect(() => {
    const a = zoomAnchor.current;
    const el = tracksScrollRef.current;
    if (!a || !el) return;
    zoomAnchor.current = null;
    el.scrollLeft = Math.max(0, 12 + a.frame * zoom - a.offsetX);
  }, [zoom]);

  const namesBodyRef = useRef<HTMLDivElement>(null);

  const handleTracksDrop = (e: React.DragEvent) => {
    const hasFiles = e.dataTransfer.files?.length > 0;
    const assetId = e.dataTransfer.getData('application/x-motion-asset');
    if (!hasFiles && !assetId) return;
    e.preventDefault();
    e.stopPropagation();
    setTimelineDropOver(false);

    const dropFrame = frameFromClientX(e.clientX);
    const inner = tracksInnerRef.current;
    let insertIndex = 0;
    if (inner) {
      const rect = inner.getBoundingClientRect();
      const relY = e.clientY - rect.top - 28;
      if (relY > 0) {
        // visible row → position in the list; in the middle of a group, goes before it
        const row = rows[Math.floor(relY / 28)];
        const target = row && (groupsOf(layers, row.id).pop() ?? row);
        insertIndex = target ? layers.indexOf(target) : layers.length;
      }
    }

    if (assetId) {
      onDropAssetAtTimeline?.(assetId, dropFrame, insertIndex);
    } else if (hasFiles) {
      onImportFilesAtTimeline?.(e.dataTransfer.files, dropFrame, insertIndex);
    }
  };

  const stepFrames = Math.max(1, Math.round(zoom < 4 ? fps : zoom < 8 ? fps / 2 : fps / 3));
  const ticks: number[] = [];
  for (let f = 0; f <= totalFrames; f += stepFrames) {
    ticks.push(f);
  }

  return (
    <div className="timeline-root" ref={rootRef}>
      {tip && !whip && (
        <div className="tl-tip" style={{ left: tip.x, top: tip.y }}>
          {tip.text}
        </div>
      )}
      {whip && (
        <svg className="tl-whip-svg" aria-hidden="true">
          <line x1={whip.x1} y1={whip.y1} x2={whip.x2} y2={whip.y2} className="tl-whip-line" />
          <circle cx={whip.x2} cy={whip.y2} r={3.5} className="tl-whip-dot" />
        </svg>
      )}
      {colorMenu && (
        <div
          className="tl-color-menu"
          style={{ left: colorMenu.x, top: colorMenu.y }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="tl-color-grid">
            {LABEL_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                className="tl-color-swatch"
                style={{ background: c }}
                aria-label={`Color ${c}`}
                onClick={() => {
                  dispatch({ type: 'SET_LAYER_LABEL_COLOR', layerId: colorMenu.layerId, color: c });
                  setColorMenu(null);
                }}
              />
            ))}
          </div>
          <div className="tl-color-actions">
            <label className="tl-color-custom">
              Custom
              <input
                type="color"
                onChange={(e) =>
                  dispatch({ type: 'SET_LAYER_LABEL_COLOR', layerId: colorMenu.layerId, color: e.target.value })
                }
              />
            </label>
            <button
              type="button"
              className="seg-btn"
              onClick={() => {
                dispatch({ type: 'SET_LAYER_LABEL_COLOR', layerId: colorMenu.layerId, color: null });
                setColorMenu(null);
              }}
            >
              Default
            </button>
          </div>
        </div>
      )}
      <div className="timeline-names-col" style={{ width: namesW }}>
        <div className="tl-names-resizer" onMouseDown={startNamesResize} title="Drag to adjust the width" />
        <div className="timeline-corner-spacer">
          <span className="timeline-corner-label">Layers</span>
        </div>
        <div
          className="timeline-names-body"
          ref={namesBodyRef}
          onWheel={(e) => {
            // the name column does not scroll on its own: forwards to the tracks (synced vertical scroll)
            if (!(e.ctrlKey || e.metaKey || e.altKey) && tracksScrollRef.current) {
              tracksScrollRef.current.scrollTop += e.deltaY;
            }
          }}
        >
          {rows.map((layer) => {
            const expanded = !!expandedLayers[layer.id];
            const hasRows = layer.isGroup || propRows(layer).length > 0 || dynRows(layer).length > 0;
            const selected = layer.id === selectedLayerId || multiSelection.includes(layer.id);
            const depth = groupsOf(layers, layer.id).length;
            // a group member does not show "↳": the indent already says where it is
            const linked = !!layer.parentId && !groupOf(layer, layers) && layers.some((l) => l.id === layer.parentId);

            return (
              <React.Fragment key={layer.id}>
                <div
                  data-layer-id={layer.id}
                  className={`tl-name-row ${selected ? 'is-selected' : ''} ${whip?.overId === layer.id ? 'is-whip-target' : ''} ${
                    dragOverLayerId === layer.id ? 'is-drop-target' : ''
                  } ${
                    layerReorder?.overId === layer.id
                      ? layerReorder.after
                        ? 'is-drop-after'
                        : 'is-drop-before'
                      : ''
                  }`}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('application/x-motion-layer', layer.id);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onDragEnd={() => setLayerReorder(null)}
                  style={depth ? { paddingLeft: `calc(var(--sp-2) + ${depth} * var(--sp-4))` } : undefined}
                  onClick={(e) => {
                    if (!selectFromClick(e, layer.id)) dispatch({ type: 'SELECT_LAYER', id: layer.id });
                  }}
                  onDragOver={(e) => {
                    if (e.dataTransfer.types.includes('application/x-motion-layer')) {
                      e.preventDefault();
                      const r = e.currentTarget.getBoundingClientRect();
                      const after = e.clientY > r.top + r.height / 2;
                      if (layerReorder?.overId !== layer.id || layerReorder.after !== after) {
                        setLayerReorder({ overId: layer.id, after });
                      }
                      return;
                    }
                    if (e.dataTransfer.types.includes('application/x-motion-preset')) {
                      e.preventDefault();
                      setDragOverLayerId(layer.id);
                    }
                  }}
                  onDragLeave={() => setDragOverLayerId(null)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOverLayerId(null);
                    const movedId = e.dataTransfer.getData('application/x-motion-layer');
                    if (movedId) {
                      const r = e.currentTarget.getBoundingClientRect();
                      dispatch({
                        type: 'MOVE_LAYER',
                        id: movedId,
                        targetId: layer.id,
                        after: e.clientY > r.top + r.height / 2,
                      });
                      setLayerReorder(null);
                      return;
                    }
                    const presetId = e.dataTransfer.getData('application/x-motion-preset');
                    const preset = MOTION_PRESETS.find((p) => p.id === presetId);
                    if (preset && !layer.locked) {
                      dispatch({
                        type: 'APPLY_PRESET',
                        layerId: layer.id,
                        presetId: preset.id,
                        currentFrame,
                      });
                      dispatch({
                        type: 'ADD_TOAST',
                        message: `Preset "${preset.name}" aplicado`,
                        detail:
                          multiSelection.length && selected ? `In ${multiSelection.length + 1} layers` : `In ${layer.name}`,
                      });
                    }
                  }}
                >
                  <button
                    type="button"
                    className="tl-expand-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      setExpandedLayers((prev) => ({
                        ...prev,
                        [layer.id]: !prev[layer.id],
                      }));
                    }}
                    disabled={!hasRows}
                    aria-label={
                      layer.isGroup
                        ? expanded ? 'Close group' : 'Open group'
                        : expanded ? 'Collapse properties' : 'Expand properties'
                    }
                  >
                    {hasRows &&
                      (expanded ? (
                        <ChevronDown size={12} strokeWidth={1.5} className="ui-icon" />
                      ) : (
                        <ChevronRight size={12} strokeWidth={1.5} className="ui-icon" />
                      ))}
                  </button>
                  {layer.kind === 'text' && (
                    <Type size={12} strokeWidth={1.5} className="ui-icon" />
                  )}
                  {layer.isGroup && <Folder size={12} strokeWidth={1.5} className="ui-icon" />}
                  {layer.vector && <PathThumb layer={layer} />}
                  <button
                    type="button"
                    className="tl-label-dot"
                    style={{ background: layer.labelColor ?? undefined }}
                    title="Layer color"
                    aria-label="Layer color"
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      const r = e.currentTarget.getBoundingClientRect();
                      setColorMenu({ layerId: layer.id, x: r.left, y: r.bottom + 4 });
                    }}
                  />
                  {renamingId === layer.id ? (
                    <input
                      className="tl-rename-input"
                      defaultValue={layer.name}
                      autoFocus
                      onFocus={(e) => e.currentTarget.select()}
                      onClick={(e) => e.stopPropagation()}
                      onMouseDown={(e) => e.stopPropagation()}
                      onKeyDown={(e) => {
                        e.stopPropagation();
                        if (e.key === 'Enter') commitRename(layer.id, e.currentTarget.value);
                        if (e.key === 'Escape') setRenamingId(null);
                      }}
                      onBlur={(e) => commitRename(layer.id, e.currentTarget.value)}
                      draggable={false}
                    />
                  ) : (
                    <span
                      className="tl-layer-title"
                      title={`${layer.name} (double click to rename)`}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        if (!layer.locked) setRenamingId(layer.id);
                      }}
                    >
                      {layer.name}
                    </span>
                  )}
                  {linked && (
                    <span className="tl-parent-tag" title={`Parent: ${layers.find((l) => l.id === layer.parentId)?.name}`}>
                      ↳ {layers.find((l) => l.id === layer.parentId)?.name}
                    </span>
                  )}
                  <button
                    type="button"
                    className={`mini-icon-btn tl-whip-btn ${linked ? 'is-on' : ''}`}
                    // a group piece cannot be parented to another layer
                    hidden={!!groupOf(layer, layers)}
                    onMouseDown={(e) => {
                      setTip(null);
                      if (!layer.locked) startWhip(e, layer.id);
                    }}
                    onClick={(e) => e.stopPropagation()}
                    {...tipProps(
                      linked
                        ? 'Parented to another layer. Click to unparent'
                        : 'Parent: drag to the layer it should follow',
                    )}
                  >
                    <Spline size={12} strokeWidth={1.5} className="ui-icon" />
                  </button>
                  <button
                    type="button"
                    className={`mini-icon-btn tl-whip-btn ${layer.matte ? 'is-on' : ''}`}
                    // a group has no drawing to clip; without the button there is spare room in the row
                    hidden={layer.isGroup}
                    onMouseDown={(e) => {
                      setTip(null);
                      if (!layer.locked) startWhip(e, layer.id, 'matte');
                    }}
                    onClick={(e) => e.stopPropagation()}
                    {...tipProps(
                      layer.matte
                        ? 'Uses another layer as a mask. Click to remove'
                        : 'Use another layer as a mask: drag to it',
                    )}
                  >
                    <Blend size={12} strokeWidth={1.5} className="ui-icon" />
                  </button>
                  <button
                    type="button"
                    className={`mini-icon-btn tl-mb-btn ${layer.motionBlur ? 'is-on' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      dispatch({ type: 'TOGGLE_LAYER_FLAG', id: layer.id, flag: 'motionBlur' });
                    }}
                    aria-pressed={!!layer.motionBlur}
                    {...tipProps(layer.motionBlur ? 'Motion blur: on (click to turn off)' : 'Motion blur: off (click to turn on)')}
                  >
                    <Wind size={12} strokeWidth={1.5} className="ui-icon" />
                  </button>
                  <div className="tl-row-hover-actions">
                    <button
                      type="button"
                      className={`mini-icon-btn ${!layer.visible ? 'is-flagged' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        dispatch({ type: 'TOGGLE_LAYER_FLAG', id: layer.id, flag: 'visible' });
                      }}
                      title="Visibility"
                    >
                      {layer.visible ? (
                        <Eye size={12} strokeWidth={1.5} className="ui-icon" />
                      ) : (
                        <EyeOff size={12} strokeWidth={1.5} className="ui-icon" />
                      )}
                    </button>
                    <button
                      type="button"
                      className={`mini-icon-btn ${layer.locked ? 'is-flagged' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        dispatch({ type: 'TOGGLE_LAYER_FLAG', id: layer.id, flag: 'locked' });
                      }}
                      title="Lock"
                    >
                      {layer.locked ? (
                        <Lock size={12} strokeWidth={1.5} className="ui-icon" />
                      ) : (
                        <Unlock size={12} strokeWidth={1.5} className="ui-icon" />
                      )}
                    </button>
                    <button
                      type="button"
                      className={`mini-icon-btn ${layer.solo ? 'is-flagged' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        dispatch({ type: 'TOGGLE_LAYER_FLAG', id: layer.id, flag: 'solo' });
                      }}
                      title="Solo"
                    >
                      <CircleDot size={12} strokeWidth={1.5} className="ui-icon" />
                    </button>
                  </div>
                </div>

                {expanded &&
                  propRows(layer).map((row) => {
                    const hasKfHere = rowKeyframes(layer, row).some((k) => k.frame === currentFrame);
                    return (
                      <div
                        key={`${layer.id}_${row.key}`}
                        role="button"
                        tabIndex={0}
                        className="tl-prop-name-row"
                        onClick={(e) => {
                          const propIds = rowKeyframes(layer, row).map((k) => k.id);
                          dispatch({ type: 'SELECT_LAYER', id: layer.id, keepKeyframes: true });
                          dispatch({
                            type: 'SELECT_KEYFRAMES',
                            ids: propIds,
                            append: e.shiftKey,
                          });
                        }}
                        title="Click to select every keyframe of this property"
                      >
                        <span>{row.label}</span>
                        {row.key === 'scale' && (
                          <button
                            type="button"
                            className={`mini-icon-btn ${layer.scaleLinked !== false ? 'is-flagged' : ''}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              dispatch({ type: 'TOGGLE_SCALE_LINK', layerId: layer.id });
                            }}
                            title={
                              layer.scaleLinked !== false
                                ? 'Proportional scale on (click to turn off)'
                                : 'Independent scale (click to link)'
                            }
                            aria-label="Toggle proportional scale lock"
                          >
                            {layer.scaleLinked !== false ? (
                              <Link size={12} strokeWidth={1.5} className="ui-icon" />
                            ) : (
                              <Unlink2 size={12} strokeWidth={1.5} className="ui-icon" />
                            )}
                          </button>
                        )}
                        <span className="tl-prop-value">
                          {rowValueText(layer, row, currentFrame, fps)}
                        </span>
                        <button
                          type="button"
                          className={`kf-diamond-btn has-track ${hasKfHere ? 'is-active' : ''}`}
                          disabled={layer.locked}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (row.props.length === 2) {
                              dispatch({
                                type: 'TOGGLE_PAIR_KEYFRAMES',
                                layerId: layer.id,
                                props: [row.props[0], row.props[1]],
                                frame: currentFrame,
                              });
                            } else {
                              dispatch({
                                type: 'TOGGLE_KEYFRAME_AT_FRAME',
                                layerId: layer.id,
                                prop: row.props[0],
                                frame: currentFrame,
                              });
                            }
                          }}
                          title={hasKfHere ? 'Remove keyframe' : 'Add keyframe'}
                          aria-label={`Keyframe of ${row.label}`}
                        >
                          <span className="kf-diamond-glyph" />
                        </button>
                      </div>
                    );
                  })}
                {expanded &&
                  dynRows(layer).map((row) => {
                    const hasKfHere = row.kfs.some((k) => k.frame === currentFrame);
                    return (
                      <div
                        key={`${layer.id}_${row.path}`}
                        role="button"
                        tabIndex={0}
                        className="tl-prop-name-row"
                        onClick={() => dispatch({ type: 'SELECT_LAYER', id: layer.id, keepKeyframes: true })}
                        title="Animated property"
                      >
                        <span>{row.label}</span>
                        <span className="tl-prop-value">{dynValueText(layer, row.path, currentFrame)}</span>
                        <button
                          type="button"
                          className={`kf-diamond-btn has-track ${hasKfHere ? 'is-active' : ''}`}
                          disabled={layer.locked}
                          onClick={(e) => {
                            e.stopPropagation();
                            dispatch({ type: 'TOGGLE_PROP_KEYFRAME', layerId: layer.id, path: row.path, frame: currentFrame });
                          }}
                          title={hasKfHere ? 'Remove keyframe' : 'Add keyframe'}
                          aria-label={`Keyframe of ${row.label}`}
                        >
                          <span className="kf-diamond-glyph" />
                        </button>
                      </div>
                    );
                  })}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      <div
        className={`timeline-tracks-scroll ${timelineDropOver ? 'is-drop-target' : ''}`}
        ref={tracksScrollRef}
        onScroll={(e) => {
          if (namesBodyRef.current) namesBodyRef.current.scrollTop = e.currentTarget.scrollTop;
        }}
        onDragOver={(e) => {
          if (
            e.dataTransfer.types.includes('Files') ||
            e.dataTransfer.types.includes('application/x-motion-asset')
          ) {
            e.preventDefault();
            e.stopPropagation();
            setTimelineDropOver(true);
          }
        }}
        onDragLeave={() => setTimelineDropOver(false)}
        onDrop={handleTracksDrop}
      >
        <div
          className="timeline-tracks-inner"
          ref={tracksInnerRef}
          style={{ width: trackWidth }}
          onMouseDown={handleTracksMouseDown}
        >
          <div className="timeline-ruler" onMouseDown={handleRulerMouseDown}>
            <div
              className="work-area-bar"
              style={{
                left: 12 + workArea[0] * zoom,
                width: Math.max(12, (workArea[1] - workArea[0]) * zoom),
              }}
              onMouseDown={(e) => handleWorkAreaDrag(e, 'move')}
              title={`Work area: ${workArea[0]}f – ${workArea[1]}f`}
            >
              <div
                className="work-area-handle is-left"
                onMouseDown={(e) => handleWorkAreaDrag(e, 'start')}
              />
              <div
                className="work-area-handle is-right"
                onMouseDown={(e) => handleWorkAreaDrag(e, 'end')}
              />
            </div>

            {ticks.map((f) => (
              <div key={f} className="ruler-tick" style={{ left: 12 + f * zoom }}>
                <button
                  type="button"
                  className="ruler-tick-label mono"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={() => dispatch({ type: 'TOGGLE_TIMECODE_MODE' })}
                  title="Click to switch Timecode / Frames"
                >
                  {timecodeMode === 'timecode' ? formatTimecode(f, fps) : `${f}f`}
                </button>
                <span className="ruler-tick-mark" />
              </div>
            ))}
          </div>

          <div className="timeline-tracks-body">
            {rows.map((layer) => {
              const expanded = !!expandedLayers[layer.id];
              const selected = layer.id === selectedLayerId || multiSelection.includes(layer.id);

              const byFrame = new Map<number, Keyframe[]>();
              getAllLayerKeyframes(layer).forEach(({ kf }) => {
                const arr = byFrame.get(kf.frame) ?? [];
                arr.push(kf);
                byFrame.set(kf.frame, arr);
              });

              return (
                <React.Fragment key={layer.id}>
                  <div className={`tl-track-row ${selected ? 'is-selected' : ''}`}>
                    <div
                      className={`tl-duration-bar ${selected ? 'is-selected' : ''} ${
                        layer.kind === 'audio' ? 'is-audio-bar' : ''
                      }`}
                      style={{
                        left: 12 + layer.startFrame * zoom,
                        width: Math.max(12, (layer.endFrame - layer.startFrame) * zoom),
                        ...(layer.labelColor && layer.kind !== 'audio'
                          ? {
                              background: selected
                                ? layer.labelColor
                                : `color-mix(in srgb, ${layer.labelColor} 62%, transparent)`,
                            }
                          : null),
                      }}
                      onMouseDown={(e) => handleDurationBarDrag(e, layer, 'move')}
                    >
                      {layer.kind === 'audio' && (() => {
                        const linkedAsset = layer.assetId
                          ? assets.find((a) => a.id === layer.assetId)
                          : undefined;
                        const peaks = linkedAsset?.waveformPeaks ?? [
                          0.3, 0.7, 0.5, 0.9, 0.4, 0.65, 0.8, 0.35, 0.6, 0.75, 0.45, 0.55,
                        ];
                        return (
                          <svg
                            className="tl-waveform-svg"
                            viewBox={`0 0 ${peaks.length * 4} 18`}
                            preserveAspectRatio="none"
                            aria-hidden="true"
                          >
                            {peaks.map((pk, idx) => {
                              const h = Math.max(2, pk * 14);
                              return (
                                <rect
                                  key={idx}
                                  x={idx * 4 + 0.5}
                                  y={(18 - h) / 2}
                                  width={2.5}
                                  height={h}
                                  rx="0.5"
                                  fill="currentColor"
                                  opacity={layer.audio?.muted ? 0.25 : 0.7}
                                />
                              );
                            })}
                          </svg>
                        );
                      })()}
                      <div
                        className="tl-trim-handle is-left"
                        onMouseDown={(e) => handleDurationBarDrag(e, layer, 'left')}
                      />
                      <div
                        className="tl-trim-handle is-right"
                        onMouseDown={(e) => handleDurationBarDrag(e, layer, 'right')}
                      />
                    </div>

                    {Array.from(byFrame.entries()).map(([frame, group]) => {
                      const isAnySelected = group.some((k) => selectedSet.has(k.id));
                      return (
                        <div
                          key={frame}
                          className="tl-kf-anchor"
                          style={{ left: 12 + frame * zoom }}
                        >
                          <KeyframeGlyph
                            inType={group[0].easing.in.type}
                            outType={group[0].easing.out.type}
                            selected={isAnySelected}
                            onMouseDown={(e) => handleKeyframeMouseDown(e, layer, group)}
                            title={`Frame ${frame} (${group[0].easing.in.type} → ${group[0].easing.out.type})`}
                          />
                        </div>
                      );
                    })}

                    {(layer.presetBlocks ?? []).map((block) => {
                      const preset = MOTION_PRESETS.find((p) => p.id === block.presetId);
                      const isBlockSel =
                        selectedPresetBlock?.layerId === layer.id &&
                        selectedPresetBlock?.blockId === block.id;
                      return (
                        <div
                          key={block.id}
                          className={`tl-preset-block ${isBlockSel ? 'is-selected' : ''}`}
                          style={{
                            left: 12 + block.start * zoom,
                            width: Math.max(30, block.duration * zoom),
                          }}
                          onMouseDown={(e) => handlePresetBlockDrag(e, layer, block, 'move')}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setBlockMenu({ x: e.clientX, y: e.clientY, layer, block });
                          }}
                          title={`${preset?.name ?? block.presetId} (${block.start}f · ${block.duration}f)`}
                        >
                          <div
                            className="tl-preset-edge is-left"
                            onMouseDown={(e) => handlePresetBlockDrag(e, layer, block, 'left')}
                          >
                            <span className="tl-preset-grip" />
                          </div>
                          <span className="tl-preset-label">{preset?.name ?? block.presetId}</span>
                          <div
                            className="tl-preset-edge is-right"
                            onMouseDown={(e) => handlePresetBlockDrag(e, layer, block, 'right')}
                          >
                            <span className="tl-preset-grip" />
                          </div>
                        </div>
                      );
                    })}
                    {(layer.text?.animators ?? []).map((anim) => {
                      const span = layer.text ? animatorSpan(anim, layer.text.content) : null;
                      if (!span) return null;
                      return (
                        <div
                          key={anim.id}
                          className="tl-preset-block is-text"
                          style={{
                            left: 12 + span.start * zoom,
                            width: Math.max(30, (span.end - span.start) * zoom),
                          }}
                          onMouseDown={(e) => handleTextAnimatorDrag(e, layer, anim, 'move')}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            dispatch({
                              type: 'REMOVE_TEXT_ANIMATOR',
                              layerId: layer.id,
                              animatorId: anim.id,
                            });
                          }}
                          title={`${anim.name}${anim.reverse ? ' (invertido)' : ''} · ${span.start}f–${span.end}f · right click removes`}
                        >
                          <div
                            className="tl-preset-edge is-left"
                            onMouseDown={(e) => handleTextAnimatorDrag(e, layer, anim, 'left')}
                          >
                            <span className="tl-preset-grip" />
                          </div>
                          <span className="tl-preset-label">{anim.name}</span>
                          <div
                            className="tl-preset-edge is-right"
                            onMouseDown={(e) => handleTextAnimatorDrag(e, layer, anim, 'right')}
                          >
                            <span className="tl-preset-grip" />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {expanded &&
                    propRows(layer).map((row) => {
                      const rowByFrame = new Map<number, Keyframe[]>();
                      rowKeyframes(layer, row).forEach((kf) => {
                        const arr = rowByFrame.get(kf.frame) ?? [];
                        arr.push(kf);
                        rowByFrame.set(kf.frame, arr);
                      });
                      return (
                        <div key={`${layer.id}_${row.key}_track`} className="tl-prop-track-row">
                          {[...rowByFrame.entries()].map(([frame, kfs]) => (
                            <div
                              key={frame}
                              className="tl-kf-anchor"
                              style={{ left: 12 + frame * zoom }}
                            >
                              <KeyframeGlyph
                                inType={kfs[0].easing.in.type}
                                outType={kfs[0].easing.out.type}
                                selected={kfs.every((k) => selectedSet.has(k.id))}
                                onMouseDown={(e) => handleKeyframeMouseDown(e, layer, kfs)}
                                title={`${row.label} @ ${frame}f: ${rowValueText(layer, row, frame, fps)} (${kfs[0].easing.in.type} / ${kfs[0].easing.out.type})`}
                              />
                            </div>
                          ))}
                        </div>
                      );
                    })}
                  {expanded &&
                    dynRows(layer).map((row) => (
                      <div key={`${layer.id}_${row.path}_track`} className="tl-prop-track-row">
                        {row.kfs.map((kf) => (
                          <div key={kf.id} className="tl-kf-anchor" style={{ left: 12 + kf.frame * zoom }}>
                            <KeyframeGlyph
                              inType={kf.easing.in.type}
                              outType={kf.easing.out.type}
                              selected={kf.frame === currentFrame}
                              onMouseDown={(e) => handleDynKeyframeMouseDown(e, layer, row.path, kf)}
                              title={`${row.label} @ ${kf.frame}f — drag to move, Alt+click removes`}
                            />
                          </div>
                        ))}
                      </div>
                    ))}
                </React.Fragment>
              );
            })}
          </div>

          {marquee && (
            <div
              className="marquee-rect"
              style={{
                left: marquee.x,
                top: marquee.y,
                width: marquee.w,
                height: marquee.h,
              }}
              aria-hidden="true"
            />
          )}

          <div
            className="timeline-playhead"
            style={{ left: 12 + currentFrame * zoom }}
            aria-hidden="true"
          >
            <div className="playhead-head" />
            <div className="playhead-line" />
          </div>
        </div>
      </div>

      {blockMenu && (
        <div
          className="popover ui-popover-enter block-context-menu"
          style={{ position: 'fixed', left: blockMenu.x, top: blockMenu.y, zIndex: 120 }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="popover-item"
            onClick={() => {
              const preset = MOTION_PRESETS.find((p) => p.id === blockMenu.block.presetId);
              if (preset) {
                const patch = bakePreset(preset, blockMenu.block, blockMenu.layer, fps);
                dispatch({
                  type: 'BAKE_PRESET_BLOCK',
                  layerId: blockMenu.layer.id,
                  blockId: blockMenu.block.id,
                  patch,
                });
                dispatch({
                  type: 'ADD_TOAST',
                  message: 'Preset converted to keyframes',
                  detail: preset.name,
                });
              }
              setBlockMenu(null);
            }}
          >
            Convert to keyframes
          </button>
          <button
            type="button"
            className="popover-item"
            onClick={() => {
              dispatch({
                type: 'REMOVE_PRESET_BLOCK',
                layerId: blockMenu.layer.id,
                blockId: blockMenu.block.id,
              });
              setBlockMenu(null);
            }}
          >
            Remove
          </button>
        </div>
      )}
    </div>
  );
};
