import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Hand,
  MousePointer2,
  Pause,
  PenTool,
  Play,
  Repeat,
  Square,
  Type,
} from 'lucide-react';
import type { Asset, Layer, LayerMask, MaskPoint, ProjectMeta, ToolMode } from '../types/motion';
import { drawLayerForPreview, motionBlurDisplacement } from '../services/exportService';
import { MotionBlurCanvas } from './MotionBlurCanvas';
import { loadGoogleFont } from '../services/fontsService';
import { createNullLayer } from '../engine/demoScene';
import type { EditorAction } from '../state/editorReducer';
import { evaluateLayerTransform, formatTimecode } from '../engine/interpolation';
import { evaluateLayerWithPresets, isMotionBlurActive } from '../engine/presets';
import { groupOf, groupsOf, membersOf, resolveGroups } from '../engine/groups';
import { resolveAnimatedLayer } from '../engine/animatedProps';
import { defaultMask, isMaskActive, maskImageSize, maskSvgDataUrl, matteHiddenIds } from '../engine/mask';
import { measureKerning } from '../engine/kerning';
import { isShapeKind, needsShapeCanvas, resolvePaint } from '../engine/shapeStyle';
import { ShapeFx } from './ShapeFx';
import { VectorCanvas } from './VectorCanvas';
import { evaluateTextUnits } from '../engine/textAnimators';
import { createLayersFromFigmaUrl } from '../engine/demoScene';

interface CanvasStageProps {
  project: ProjectMeta;
  layers: Layer[];
  assets: Asset[];
  selectedLayerId: string | null;
  editingTextLayerId: string | null;
  activeTool: ToolMode;
  canvasPan: { x: number; y: number };
  currentFrame: number;
  timecodeMode?: 'timecode' | 'frames';
  isPlaying: boolean;
  loop: boolean;
  canvasZoom: number;
  isLoadingImport: boolean;
  onOpenFilePicker: () => void;
  onImportFilesAtCanvas: (
    files: FileList | File[],
    position: { x: number; y: number },
  ) => void;
  onDropAssetAtCanvas: (
    assetId: string,
    position: { x: number; y: number },
  ) => void;
  dispatch: React.Dispatch<EditorAction>;
}

const ZOOM_OPTIONS = [
  { label: 'Adjust', value: 0 },
  { label: '50%', value: 0.5 },
  { label: '75%', value: 0.75 },
  { label: '100%', value: 1 },
];

const TOOLBAR_ITEMS: Array<{
  id: ToolMode;
  label: string;
  shortcut: string;
  icon: React.ReactNode;
}> = [
  { id: 'select', label: 'Selection', shortcut: 'V', icon: <MousePointer2 size={15} strokeWidth={1.5} className="ui-icon" /> },
  { id: 'text', label: 'Text', shortcut: 'T', icon: <Type size={15} strokeWidth={1.5} className="ui-icon" /> },
  { id: 'shape', label: 'Shape', shortcut: 'Q', icon: <Square size={15} strokeWidth={1.5} className="ui-icon" /> },
  { id: 'pen', label: 'Pen (mask)', shortcut: 'P', icon: <PenTool size={15} strokeWidth={1.5} className="ui-icon" /> },
  { id: 'hand', label: 'Hand', shortcut: 'H', icon: <Hand size={15} strokeWidth={1.5} className="ui-icon" /> },
];

export const CanvasStage: React.FC<CanvasStageProps> = ({
  project,
  layers: rawLayers,
  assets,
  selectedLayerId,
  editingTextLayerId,
  activeTool,
  canvasPan,
  currentFrame,
  timecodeMode = 'timecode',
  isPlaying,
  loop,
  canvasZoom,
  isLoadingImport,
  onOpenFilePicker,
  onImportFilesAtCanvas,
  onDropAssetAtCanvas,
  dispatch,
}) => {
  // animated properties (color, gradient, effects, mask…) resolved at the current frame
  const layers = useMemo(() => resolveGroups(rawLayers).map((l) => resolveAnimatedLayer(l, currentFrame)), [rawLayers, currentFrame]);
  const stageRef = useRef<HTMLDivElement>(null);
  const artboardRef = useRef<HTMLDivElement>(null);
  const [fitScale, setFitScale] = useState(0.45);
  const [dragOver, setDragOver] = useState(false);
  const [figmaModalOpen, setFigmaModalOpen] = useState(false);
  const [figmaUrl, setFigmaUrl] = useState('');
  const [zoomMenuOpen, setZoomMenuOpen] = useState(false);
  const [shapeKind, setShapeKind] = useState<'rect' | 'rounded-rect' | 'circle' | 'ring' | 'pill' | 'solid'>('rounded-rect');
  const [shapeMenuOpen, setShapeMenuOpen] = useState(false);
  const [panBehindHeld, setPanBehindHeld] = useState(false);
  const [, setFontLoadTick] = useState(0);
  const [maskSel, setMaskSel] = useState<number | null>(null);
  const [pathDraft, setPathDraft] = useState<{ layerId: string; points: MaskPoint[] } | null>(null);
  const matteImages = useRef(new Map<string, HTMLImageElement>());

  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'y' && !e.ctrlKey && !e.metaKey) setPanBehindHeld(true);
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'y') setPanBehindHeld(false);
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
    };
  }, []);

  useEffect(() => {
    if (activeTool !== 'pen') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === 'Escape') dispatch({ type: 'SET_TOOL', tool: 'select' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeTool, dispatch]);

  useEffect(() => {
    if (typeof document === 'undefined' || !document.fonts?.load) return;
    let cancelled = false;
    const textLayers = layers.filter((l) => l.kind === 'text' && l.text);
    if (textLayers.length === 0) return;

    Promise.all(
      textLayers.map((l) => {
        const t = l.text!.typography;
        if (t.fontSource === 'google') loadGoogleFont(t.fontFamily);
        return document.fonts
          .load(`${t.fontWeight} ${t.fontSize}px "${t.fontFamily}"`)
          .catch(() => []);
      }),
    ).then(() => {
      if (!cancelled) setFontLoadTick((n) => n + 1);
    });

    return () => {
      cancelled = true;
    };
  }, [layers]);
  const [textDraftBox, setTextDraftBox] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const updateSize = () => {
      const padX = 72;
      const padY = 112;
      const availW = Math.max(240, el.clientWidth - padX);
      const availH = Math.max(180, el.clientHeight - padY);
      const scale = Math.min(availW / project.width, availH / project.height, 1);
      setFitScale(scale);
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [project.width, project.height]);

  const effectiveScale = canvasZoom === 0 ? fitScale : canvasZoom;

  // Free zoom: Ctrl/⌘ + scroll (or touchpad pinch) zooms at the cursor;
  // with manual zoom, plain scrolling pans the view. "Fit" goes back to the original.
  const view = useRef({ scale: effectiveScale, zoom: canvasZoom, pan: canvasPan });
  view.current = { scale: effectiveScale, zoom: canvasZoom, pan: canvasPan };
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const { scale, zoom, pan } = view.current;
      if ((e.target as HTMLElement).closest('.popover, .canvas-tool-pill, .playback-pill')) return;
      const unit = e.deltaMode === 1 ? 16 : 1;
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault(); // otherwise the browser zooms the whole page
        const rect = artboardRef.current?.getBoundingClientRect();
        if (!rect) return;
        const delta = Math.max(-120, Math.min(120, e.deltaY * unit));
        const next = Math.max(0.05, Math.min(8, scale * Math.exp(-delta * 0.0015)));
        const k = 1 - next / scale;
        const nextPan = {
          x: pan.x + (e.clientX - (rect.left + rect.width / 2)) * k,
          y: pan.y + (e.clientY - (rect.top + rect.height / 2)) * k,
        };
        view.current = { scale: next, zoom: next, pan: nextPan };
        dispatch({ type: 'SET_CANVAS_ZOOM', zoom: next });
        dispatch({ type: 'SET_CANVAS_PAN', pan: nextPan });
      } else if (zoom !== 0) {
        e.preventDefault();
        const dx = (e.shiftKey ? e.deltaY : e.deltaX) * unit;
        const dy = (e.shiftKey ? 0 : e.deltaY) * unit;
        const nextPan = { x: pan.x - dx, y: pan.y - dy };
        view.current = { scale, zoom, pan: nextPan };
        dispatch({ type: 'SET_CANVAS_PAN', pan: nextPan });
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [dispatch]);
  const anySolo = layers.some((l) => l.solo);
  const hiddenMattes = matteHiddenIds(layers);

  const clientPointToCanvasPos = (clientX: number, clientY: number) => {
    const ab = artboardRef.current;
    if (!ab) return { x: 0, y: 0 };
    const rect = ab.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    return {
      x: Math.round((clientX - cx) / effectiveScale),
      y: Math.round((clientY - cy) / effectiveScale),
    };
  };

  const handleArtboardMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;

    if (activeTool === 'hand') {
      e.stopPropagation();
      const startX = e.clientX;
      const startY = e.clientY;
      const orig = { ...canvasPan };
      const onMove = (ev: MouseEvent) => {
        dispatch({
          type: 'SET_CANVAS_PAN',
          pan: { x: orig.x + (ev.clientX - startX), y: orig.y + (ev.clientY - startY) },
        });
      };
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
      return;
    }

    if (activeTool === 'pen') {
      e.stopPropagation();
      e.preventDefault();
      penMouseDown(e);
      return;
    }

    if (activeTool === 'text') {
      e.stopPropagation();
      const startPos = clientPointToCanvasPos(e.clientX, e.clientY);
      const startClient = { x: e.clientX, y: e.clientY };
      let dragged = false;
      let latestBox = { x: startPos.x, y: startPos.y, w: 0, h: 0 };

      const onMove = (ev: MouseEvent) => {
        const dx = ev.clientX - startClient.x;
        const dy = ev.clientY - startClient.y;
        if (!dragged && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
          dragged = true;
        }
        if (!dragged) return;
        const curPos = clientPointToCanvasPos(ev.clientX, ev.clientY);
        latestBox = {
          x: Math.min(startPos.x, curPos.x),
          y: Math.min(startPos.y, curPos.y),
          w: Math.max(40, Math.abs(curPos.x - startPos.x)),
          h: Math.max(40, Math.abs(curPos.y - startPos.y)),
        };
        setTextDraftBox(latestBox);
      };

      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        setTextDraftBox(null);

        const isParagraph = dragged && latestBox.w >= 40;
        const posX = isParagraph ? latestBox.x + latestBox.w / 2 : startPos.x;
        const posY = isParagraph ? latestBox.y + latestBox.h / 2 : startPos.y;
        const newLayer: Layer = {
          id: `layer_${Math.random().toString(36).slice(2, 9)}`,
          name: 'Text',
          kind: 'text',
          motionBlur: false,
          scaleLinked: true,
          presetBlocks: [],
          visible: true,
          locked: false,
          solo: false,
          startFrame: 0,
          endFrame: project.totalFrames,
          startOffset: 0,
          width: isParagraph ? latestBox.w : 400,
          height: isParagraph ? latestBox.h : 100,
          fill: '#EDEDED',
          text: {
            content: 'New text',
            mode: isParagraph ? 'paragraph' : 'point',
            boxWidth: isParagraph ? latestBox.w : undefined,
            boxHeight: isParagraph ? latestBox.h : undefined,
            typography: {
              fontFamily: 'Plus Jakarta Sans',
              fontSource: 'google',
              fontWeight: 600,
              fontSize: 64,
              tracking: -2,
              leading: 1.15,
              color: '#EDEDED',
              align: isParagraph ? 'left' : 'center',
            },
            animators: [],
          },
          base: {
            anchorX: 0,
            anchorY: 0,
            positionX: Math.round(posX),
            positionY: Math.round(posY),
            scaleX: 100,
            scaleY: 100,
            rotation: 0,
            opacity: 100,
            volume: 100,
          },
          keyframes: {
            anchorX: [],
            anchorY: [],
            positionX: [],
            positionY: [],
            scaleX: [],
            scaleY: [],
            rotation: [],
            opacity: [],
            volume: [],
          },
        };
        dispatch({ type: 'ADD_LAYERS', layers: [newLayer] });
        dispatch({ type: 'SET_EDITING_TEXT_LAYER', id: newLayer.id });
        dispatch({ type: 'SET_TOOL', tool: 'select' });
      };

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
      return;
    }

    if (activeTool === 'shape') {
      e.stopPropagation();
      const pos = clientPointToCanvasPos(e.clientX, e.clientY);
      const isSolid = shapeKind === 'solid';
      const shapeNames = {
        rect: 'Rectangle',
        solid: 'Solid',
        'rounded-rect': 'Rounded rectangle',
        circle: 'Circle',
        ring: 'Ring',
        pill: 'Pill',
      };
      const shapeLayer: Layer = {
        id: `layer_${Math.random().toString(36).slice(2, 9)}`,
        name: shapeNames[shapeKind],
        kind: shapeKind === 'rect' || shapeKind === 'solid' ? 'rounded-rect' : shapeKind,
        motionBlur: false,
        presetBlocks: [],
        scaleLinked: true,
        visible: true,
        locked: false,
        solo: false,
        startFrame: 0,
        endFrame: project.totalFrames,
        startOffset: 0,
        width: isSolid ? project.width : shapeKind === 'pill' ? 220 : shapeKind === 'circle' || shapeKind === 'ring' ? 180 : 240,
        height: isSolid ? project.height : shapeKind === 'pill' ? 60 : shapeKind === 'circle' || shapeKind === 'ring' ? 180 : 160,
        fill: shapeKind === 'ring' ? 'transparent' : isSolid ? '#2A2F3F' : '#5B6CFF',
        stroke: shapeKind === 'ring' ? '#38BDF8' : undefined,
        strokeWidth: shapeKind === 'ring' ? 14 : undefined,
        cornerRadius: shapeKind === 'pill' ? 30 : shapeKind === 'rect' || isSolid ? 0 : 20,
        base: {
          anchorX: 0,
          anchorY: 0,
          positionX: isSolid ? 0 : pos.x,
          positionY: isSolid ? 0 : pos.y,
          scaleX: 100,
          scaleY: 100,
          rotation: 0,
          opacity: 100,
          volume: 100,
        },
        keyframes: {
          anchorX: [],
          anchorY: [],
          positionX: [],
          positionY: [],
          scaleX: [],
          scaleY: [],
          rotation: [],
          opacity: [],
          volume: [],
        },
      };
      // solid (color matte / background): covers the whole composition and goes under everything
      dispatch({ type: 'ADD_LAYERS', layers: [shapeLayer], ...(isSolid ? { insertIndex: layers.length } : {}) });
      dispatch({ type: 'SET_TOOL', tool: 'select' });
      return;
    }

    dispatch({ type: 'SELECT_LAYER', id: null });
    dispatch({ type: 'SET_EDITING_TEXT_LAYER', id: null });
  };

  const handleFigmaSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = figmaUrl.trim();
    if (!trimmed) return;
    setFigmaModalOpen(false);
    dispatch({ type: 'SET_LOADING_IMPORT', loading: true });
    window.setTimeout(() => {
      const created = createLayersFromFigmaUrl(trimmed, project.totalFrames);
      dispatch({ type: 'SET_LOADING_IMPORT', loading: false });
      dispatch({ type: 'ADD_LAYERS', layers: created });
      dispatch({
        type: 'ADD_TOAST',
        message: 'Imported Figma frame',
        detail: `${created.length} layers added`,
      });
      setFigmaUrl('');
    }, 700);
  };

  const renderTextLayer = (layer: Layer) => {
    if (!layer.text) return null;
    const typo = layer.text.typography;
    const isEditing = editingTextLayerId === layer.id;

    const baseStyle: React.CSSProperties = {
      fontFamily: `"${typo.fontFamily}", sans-serif`,
      fontWeight: typo.fontWeight,
      fontSize: typo.fontSize,
      lineHeight: typo.leading,
      letterSpacing: `${typo.tracking * 0.01}in`,
      color: typo.color,
      textAlign: typo.align,
      width: layer.text.mode === 'paragraph' ? layer.text.boxWidth ?? 360 : undefined,
      minHeight: layer.text.mode === 'paragraph' ? layer.text.boxHeight : undefined,
      whiteSpace: layer.text.mode === 'paragraph' ? 'pre-wrap' : 'pre',
    };

    if (isEditing) {
      const finishEditing = () => {
        if (layer.text!.content.trim() === '') {
          dispatch({ type: 'REMOVE_LAYER', id: layer.id });
        } else {
          dispatch({
            type: 'UPDATE_TEXT_CONFIG',
            layerId: layer.id,
            patch: { content: layer.text!.content },
            recordHistory: true,
          });
        }
        dispatch({ type: 'SET_EDITING_TEXT_LAYER', id: null });
      };

      return (
        <textarea
          className="canvas-text-editor"
          style={baseStyle}
          value={layer.text.content}
          autoFocus
          onFocus={(e) => e.currentTarget.select()}
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onChange={(e) =>
            dispatch({
              type: 'UPDATE_TEXT_CONFIG',
              layerId: layer.id,
              patch: { content: e.target.value },
              recordHistory: false,
            })
          }
          onBlur={finishEditing}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              finishEditing();
            }
          }}
        />
      );
    }

    const evaluated = evaluateTextUnits(layer.text, currentFrame, project.fps);
    const cursorVisible = evaluated.showCursor && Math.floor(currentFrame / 10) % 2 === 0;
    const kern =
      evaluated.basedOn === 'characters' && evaluated.units.length > 1
        ? measureKerning(
            evaluated.units.map((u) => u.text).join(''),
            typo.fontFamily,
            typo.fontWeight,
            typo.fontSize,
          )
        : null;

    // Preview motion blur for per-unit text animation: directional gaussian per moving unit
    const unitSigma = new Map<number, [number, number]>();
    if (isMotionBlurActive(layer, currentFrame) && layer.text.animators.length > 0) {
      const ua = evaluateTextUnits(layer.text, currentFrame - 0.25, project.fps).units;
      const ub = evaluateTextUnits(layer.text, currentFrame + 0.25, project.fps).units;
      const q = (v: number) => Math.round(Math.abs(v) * 0.29 * 10) / 10;
      ub.forEach((u, i) => {
        const o = ua[i];
        if (!o) return;
        const sg: [number, number] = [q(u.x - o.x), q(u.y - o.y)];
        if (sg[0] + sg[1] >= 0.2) unitSigma.set(u.index, sg);
      });
    }

    return (
      <div className="canvas-text-node" style={baseStyle}>
        {unitSigma.size > 0 && (
          <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
            {[...unitSigma.entries()].map(([idx, sg]) => (
              <filter
                key={idx}
                id={`mbu_${layer.id}_${idx}`}
                x="-50%"
                y="-50%"
                width="200%"
                height="200%"
                colorInterpolationFilters="sRGB"
              >
                <feGaussianBlur stdDeviation={`${sg[0]} ${sg[1]}`} />
              </filter>
            ))}
          </svg>
        )}
        {evaluated.units.map((u, ui) => {
          const kernPx = kern?.[ui] ?? 0;
          const spanStyle: React.CSSProperties = {
            marginLeft: kernPx || undefined,
            backfaceVisibility: 'hidden',
            willChange: 'transform',
            display: evaluated.basedOn === 'lines' ? 'block' : 'inline-block',
            transform: `translate3d(${u.x}px, ${u.y}px, 0) scale(${u.scaleX / 100}, ${
              u.scaleY / 100
            }) rotate(${u.rotation}deg)`,
            opacity: u.opacity / 100,
            filter:
              [
                u.blur > 0.1 ? `blur(${u.blur}px)` : '',
                unitSigma.has(u.index) ? `url(#mbu_${layer.id}_${u.index})` : '',
              ]
                .filter(Boolean)
                .join(' ') || undefined,
            letterSpacing: `${u.tracking * 0.01}in`,
            backgroundColor: u.highlightColor,
            padding: u.highlightColor ? '0 4px' : undefined,
            borderRadius: u.highlightColor ? '4px' : undefined,
          };

          if (u.maskReveal) {
            return (
              <span
                key={u.index}
                style={{
                  display: evaluated.basedOn === 'lines' ? 'block' : 'inline-block',
                  overflow: 'hidden',
                }}
              >
                <span style={spanStyle}>{u.text === ' ' ? '\u00A0' : u.text}</span>
              </span>
            );
          }

          return (
            <span key={u.index} style={spanStyle}>
              {u.text === ' ' ? '\u00A0' : u.text}
            </span>
          );
        })}
        {cursorVisible && <span className="canvas-typewriter-cursor">|</span>}
      </div>
    );
  };

  const startAnchorMoveDrag = (e: React.MouseEvent, layer: Layer) => {
    e.stopPropagation();
    if (layer.locked) return;
    const local = evaluateLayerTransform(layer, currentFrame, project.fps);
    const startX = e.clientX;
    const startY = e.clientY;
    const rad = (-local.rotation * Math.PI) / 180;
    const sx = Math.max(0.05, local.scaleX / 100);
    const sy = Math.max(0.05, local.scaleY / 100);

    const computeTarget = (ev: MouseEvent) => {
      const dxScreen = (ev.clientX - startX) / effectiveScale;
      const dyScreen = (ev.clientY - startY) / effectiveScale;
      const dxLocal = (dxScreen * Math.cos(rad) - dyScreen * Math.sin(rad)) / sx;
      const dyLocal = (dxScreen * Math.sin(rad) + dyScreen * Math.cos(rad)) / sy;
      return {
        targetAnchorX: Math.round(local.anchorX + dxLocal),
        targetAnchorY: Math.round(local.anchorY + dyLocal),
      };
    };

    const onMove = (ev: MouseEvent) => {
      dispatch({
        type: 'MOVE_ANCHOR_COMPENSATED',
        layerId: layer.id,
        ...computeTarget(ev),
        recordHistory: false,
      });
    };
    const onUp = (ev: MouseEvent) => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      dispatch({
        type: 'MOVE_ANCHOR_COMPENSATED',
        layerId: layer.id,
        ...computeTarget(ev),
        recordHistory: true,
      });
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const startLayerMoveDrag = (e: React.MouseEvent, hit: Layer) => {
    if (activeTool !== 'select' || editingTextLayerId === hit.id) return;
    // clicking a member picks the whole group; inside the group already (or double click), the piece
    const root = groupsOf(layers, hit.id).pop();
    const layer = root && !membersOf(layers, root.id).some((m) => m.id === selectedLayerId) ? root : hit;
    if (panBehindHeld) {
      startAnchorMoveDrag(e, layer);
      return;
    }
    e.stopPropagation();
    dispatch({ type: 'SELECT_LAYER', id: layer.id });
    if (layer.locked) return;

    const local = evaluateLayerTransform(layer, currentFrame, project.fps);
    const startX = e.clientX;
    const startY = e.clientY;
    let moved = false;
    // a member stores its position in group space: undo the group rotation and scale while dragging
    const group = groupOf(layer, layers);
    const space = group ? evaluateLayerWithPresets(group, layers, currentFrame, project.fps) : null;

    // Shift locks movement to the dominant axis (straight horizontal/vertical)
    const delta = (ev: MouseEvent) => {
      let dx = (ev.clientX - startX) / effectiveScale;
      let dy = (ev.clientY - startY) / effectiveScale;
      if (ev.shiftKey) {
        if (Math.abs(dx) >= Math.abs(dy)) dy = 0;
        else dx = 0;
      }
      if (space) {
        const rad = (-space.rotation * Math.PI) / 180;
        [dx, dy] = [
          (dx * Math.cos(rad) - dy * Math.sin(rad)) / (space.scaleX / 100 || 1),
          (dx * Math.sin(rad) + dy * Math.cos(rad)) / (space.scaleY / 100 || 1),
        ];
      }
      return { dx, dy };
    };
    const onMove = (ev: MouseEvent) => {
      const { dx, dy } = delta(ev);
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) moved = true;
      if (!moved) return;
      dispatch({
        type: 'SET_PROP_VALUE',
        layerId: layer.id,
        prop: 'positionX',
        value: Math.round(local.positionX + dx),
        recordHistory: false,
      });
      dispatch({
        type: 'SET_PROP_VALUE',
        layerId: layer.id,
        prop: 'positionY',
        value: Math.round(local.positionY + dy),
        recordHistory: false,
      });
    };
    const onUp = (ev: MouseEvent) => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      if (moved) {
        const { dx, dy } = delta(ev);
        dispatch({
          type: 'SET_PROP_VALUE',
          layerId: layer.id,
          prop: 'positionX',
          value: Math.round(local.positionX + dx),
          recordHistory: true,
        });
        dispatch({
          type: 'SET_PROP_VALUE',
          layerId: layer.id,
          prop: 'positionY',
          value: Math.round(local.positionY + dy),
          recordHistory: true,
        });
      }
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  /** Drags/resizes the layer mask (Shift locks the axis while moving). */
  const startMaskDrag = (e: React.MouseEvent, layer: Layer, mode: 'move' | 'resize') => {
    e.stopPropagation();
    e.preventDefault();
    const m0 = layer.mask;
    if (!m0 || layer.locked) return;
    const tr0 = evaluateLayerWithPresets(layer, layers, currentFrame, project.fps);
    const startX = e.clientX;
    const startY = e.clientY;
    const compute = (ev: MouseEvent) => {
      let dx = (ev.clientX - startX) / effectiveScale;
      let dy = (ev.clientY - startY) / effectiveScale;
      if (mode === 'move' && ev.shiftKey) {
        if (Math.abs(dx) >= Math.abs(dy)) dy = 0;
        else dx = 0;
      }
      if (m0.follow) {
        // undo layer rotation and scale to work in local space
        const r = (-tr0.rotation * Math.PI) / 180;
        const lx = dx * Math.cos(r) - dy * Math.sin(r);
        const ly = dx * Math.sin(r) + dy * Math.cos(r);
        dx = lx / Math.max(0.05, tr0.scaleX / 100);
        dy = ly / Math.max(0.05, tr0.scaleY / 100);
      }
      return mode === 'move'
        ? { x: Math.round(m0.x + dx), y: Math.round(m0.y + dy) }
        : {
            width: Math.max(4, Math.round(m0.width + 2 * dx)),
            height: Math.max(4, Math.round(m0.height + 2 * dy)),
          };
    };
    const send = (ev: MouseEvent, commit: boolean) =>
      dispatch({ type: 'SET_LAYER_MASK', layerId: layer.id, mask: compute(ev), recordHistory: commit });
    const onMove = (ev: MouseEvent) => send(ev, false);
    const onUp = (ev: MouseEvent) => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      send(ev, true);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const renderMaskOutline = (layer: Layer, abs: boolean) => {
    if (!isMaskActive(layer)) return null;
    const m = layer.mask;
    const pos: React.CSSProperties = abs
      ? {
          left: project.width / 2 + m.x - m.width / 2,
          top: project.height / 2 + m.y - m.height / 2,
        }
      : { left: `calc(50% + ${m.x - m.width / 2}px)`, top: `calc(50% + ${m.y - m.height / 2}px)` };
    return (
      <div
        className="canvas-mask-outline"
        style={{
          ...pos,
          width: m.width,
          height: m.height,
          borderRadius: m.shape === 'ellipse' ? '50%' : Math.min(m.radius, m.width / 2, m.height / 2),
        }}
        onMouseDown={(e) => startMaskDrag(e, layer, 'move')}
        title="Mask (drag to move, Shift locks the axis)"
      >
        <span
          className="canvas-mask-handle"
          onMouseDown={(e) => startMaskDrag(e, layer, 'resize')}
          title="Drag to resize the mask"
        />
      </div>
    );
  };


  /** Freeform mask geometry: converts between local space (layer or composition) and world (composition center). */
  const maskGeom = (layer: Layer, m: LayerMask) => {
    const tr = evaluateLayerWithPresets(layer, layers, currentFrame, project.fps);
    const rad = (tr.rotation * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const sx = tr.scaleX / 100;
    const sy = tr.scaleY / 100;
    const sxs = Math.max(0.05, Math.abs(sx));
    const sys = Math.max(0.05, Math.abs(sy));
    const ax = tr.anchorX ?? 0;
    const ay = tr.anchorY ?? 0;
    const follow = m.follow;
    return {
      toWorld: (px: number, py: number) => {
        const lx = px + m.x;
        const ly = py + m.y;
        if (!follow) return { x: lx, y: ly };
        const qx = (lx - ax) * sx;
        const qy = (ly - ay) * sy;
        return { x: tr.positionX + qx * cos - qy * sin, y: tr.positionY + qx * sin + qy * cos };
      },
      toLocal: (wx: number, wy: number) => {
        if (!follow) return { x: wx - m.x, y: wy - m.y };
        const dx = wx - tr.positionX;
        const dy = wy - tr.positionY;
        return {
          x: (dx * cos + dy * sin) / sxs + ax - m.x,
          y: (-dx * sin + dy * cos) / sys + ay - m.y,
        };
      },
      vecToWorld: (vx: number, vy: number) =>
        follow
          ? { x: vx * sx * cos - vy * sy * sin, y: vx * sx * sin + vy * sy * cos }
          : { x: vx, y: vy },
      vecToLocal: (wx: number, wy: number) =>
        follow
          ? { x: (wx * cos + wy * sin) / sxs, y: (-wx * sin + wy * cos) / sys }
          : { x: wx, y: wy },
    };
  };

  const clientToWorld = (clientX: number, clientY: number) => {
    const ab = artboardRef.current;
    if (!ab) return { x: 0, y: 0 };
    const rect = ab.getBoundingClientRect();
    return {
      x: (clientX - (rect.left + rect.width / 2)) / effectiveScale,
      y: (clientY - (rect.top + rect.height / 2)) / effectiveScale,
    };
  };

  const commitPath = (layer: Layer, points: MaskPoint[], isNew: boolean) =>
    dispatch({
      type: 'SET_LAYER_MASK',
      layerId: layer.id,
      mask: isNew
        ? { shape: 'path', points, follow: true, x: 0, y: 0, enabled: true, closed: false }
        : { points },
    });

  /** Pen: click adds a vertex; click+drag creates smooth handles; clicking the 1st point closes. */
  const penMouseDown = (e: React.MouseEvent) => {
    const layer = layers.find((l) => l.id === selectedLayerId);
    if (!layer || layer.locked || layer.kind === 'audio') {
      dispatch({ type: 'ADD_TOAST', message: 'Select a layer', detail: 'The pen draws the mask of the selected layer.' });
      return;
    }
    const existing = layer.mask?.shape === 'path' ? layer.mask : null;
    const m = existing ?? { ...defaultMask(layer, 'path'), x: 0, y: 0, follow: true };
    const g = maskGeom(layer, m);
    const pts = existing?.points ?? [];
    const w0 = clientToWorld(e.clientX, e.clientY);
    if (pts.length >= 3) {
      const fw = g.toWorld(pts[0].x, pts[0].y);
      if (Math.hypot(fw.x - w0.x, fw.y - w0.y) < 10 / effectiveScale) {
        if (existing && existing.closed === false) {
          dispatch({ type: 'SET_LAYER_MASK', layerId: layer.id, mask: { closed: true } });
        }
        dispatch({ type: 'SET_TOOL', tool: 'select' });
        return;
      }
    }
    const p0 = g.toLocal(w0.x, w0.y);
    const base: MaskPoint = { x: Math.round(p0.x), y: Math.round(p0.y), inX: 0, inY: 0, outX: 0, outY: 0 };
    let current = [...pts, base];
    setMaskSel(current.length - 1);
    setPathDraft({ layerId: layer.id, points: current });
    const startX = e.clientX;
    const startY = e.clientY;
    const build = (ev: MouseEvent) => {
      const dw = { x: (ev.clientX - startX) / effectiveScale, y: (ev.clientY - startY) / effectiveScale };
      if (Math.hypot(dw.x, dw.y) < 3) return [...pts, base];
      const v = g.vecToLocal(dw.x, dw.y);
      const ox = Math.round(v.x);
      const oy = Math.round(v.y);
      return [...pts, { ...base, outX: ox, outY: oy, inX: -ox, inY: -oy }];
    };
    const onMove = (ev: MouseEvent) => {
      current = build(ev);
      setPathDraft({ layerId: layer.id, points: current });
    };
    const onUp = (ev: MouseEvent) => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      current = build(ev);
      setPathDraft(null);
      commitPath(layer, current, !existing);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  /** Drags a vertex or handle of a freeform mask point (Alt+click on a vertex removes it; Alt on handles splits them). */
  const startPointDrag = (e: React.MouseEvent, layer: Layer, idx: number, kind: 'pt' | 'in' | 'out') => {
    e.stopPropagation();
    e.preventDefault();
    const m = layer.mask;
    if (!m || layer.locked) return;
    // pen: clicking the 1st point of an open path (≥ 3 points) closes the mask
    if (kind === 'pt' && idx === 0 && activeTool === 'pen' && m.shape === 'path' && m.closed === false && m.points.length >= 3) {
      dispatch({ type: 'SET_LAYER_MASK', layerId: layer.id, mask: { closed: true } });
      dispatch({ type: 'SET_TOOL', tool: 'select' });
      return;
    }
    setMaskSel(idx);
    if (kind === 'pt' && e.altKey) {
      commitPath(layer, m.points.filter((_, i) => i !== idx), false);
      setMaskSel(null);
      return;
    }
    const g = maskGeom(layer, m);
    const base = m.points.map((p) => ({ ...p }));
    const startX = e.clientX;
    const startY = e.clientY;
    let latest = base;
    const build = (ev: MouseEvent) => {
      let dx = (ev.clientX - startX) / effectiveScale;
      let dy = (ev.clientY - startY) / effectiveScale;
      if (ev.shiftKey) {
        if (Math.abs(dx) >= Math.abs(dy)) dy = 0;
        else dx = 0;
      }
      const v = g.vecToLocal(dx, dy);
      const pts = base.map((p) => ({ ...p }));
      const p = pts[idx];
      const b = base[idx];
      if (kind === 'pt') {
        p.x = Math.round(b.x + v.x);
        p.y = Math.round(b.y + v.y);
      } else if (kind === 'out') {
        p.outX = Math.round(b.outX + v.x);
        p.outY = Math.round(b.outY + v.y);
        if (!ev.altKey) {
          p.inX = -p.outX;
          p.inY = -p.outY;
        }
      } else {
        p.inX = Math.round(b.inX + v.x);
        p.inY = Math.round(b.inY + v.y);
        if (!ev.altKey) {
          p.outX = -p.inX;
          p.outY = -p.inY;
        }
      }
      return pts;
    };
    const onMove = (ev: MouseEvent) => {
      latest = build(ev);
      setPathDraft({ layerId: layer.id, points: latest });
    };
    const onUp = (ev: MouseEvent) => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      latest = build(ev);
      setPathDraft(null);
      if (Math.abs(ev.clientX - startX) + Math.abs(ev.clientY - startY) > 0) commitPath(layer, latest, false);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  /** Double click on a vertex toggles between corner (no handles) and smooth (automatic handles). */
  const togglePointSmooth = (layer: Layer, idx: number) => {
    const m = layer.mask;
    if (!m || layer.locked) return;
    const pts = m.points.map((p) => ({ ...p }));
    const p = pts[idx];
    if (p.outX !== 0 || p.outY !== 0 || p.inX !== 0 || p.inY !== 0) {
      p.inX = p.inY = p.outX = p.outY = 0;
    } else {
      const prev = pts[(idx - 1 + pts.length) % pts.length];
      const next = pts[(idx + 1) % pts.length];
      p.outX = Math.round((next.x - prev.x) / 6);
      p.outY = Math.round((next.y - prev.y) / 6);
      p.inX = -p.outX;
      p.inY = -p.outY;
    }
    commitPath(layer, pts, false);
  };

  const renderPathOverlay = () => {
    const layer = layers.find((l) => l.id === selectedLayerId);
    if (!layer) return null;
    const hasPath = layer.mask?.shape === 'path';
    const draft = pathDraft && pathDraft.layerId === layer.id ? pathDraft.points : null;
    if (!hasPath && !draft) return null;
    const m = layer.mask?.shape === 'path' ? layer.mask : { ...defaultMask(layer, 'path'), x: 0, y: 0, follow: true };
    const pts = draft ?? m.points ?? [];
    if (pts.length === 0) return null;
    const closed = hasPath ? layer.mask!.closed !== false && pts.length >= 3 : false;
    const g = maskGeom(layer, m);
    const W2 = project.width / 2;
    const H2 = project.height / 2;
    const toA = (x: number, y: number) => {
      const w = g.toWorld(x, y);
      return { x: w.x + W2, y: w.y + H2 };
    };
    const s = 1 / effectiveScale;
    let d = '';
    pts.forEach((p, i) => {
      const a = toA(p.x, p.y);
      if (i === 0) d += `M ${a.x} ${a.y}`;
      const nextP = pts[i + 1] ?? (closed ? pts[0] : null);
      if (!nextP) return;
      const c1 = toA(p.x + p.outX, p.y + p.outY);
      const c2 = toA(nextP.x + nextP.inX, nextP.y + nextP.inY);
      const b = toA(nextP.x, nextP.y);
      d += ` C ${c1.x} ${c1.y} ${c2.x} ${c2.y} ${b.x} ${b.y}`;
    });
    if (closed) d += ' Z';
    const sel = maskSel !== null && maskSel < pts.length ? maskSel : null;
    return (
      <svg
        className="canvas-path-overlay"
        width={project.width}
        height={project.height}
        viewBox={`0 0 ${project.width} ${project.height}`}
      >
        <path
          d={d}
          className={`canvas-path-line ${closed && activeTool !== 'pen' && !layer.locked ? 'is-movable' : ''} ${closed ? '' : 'is-open'}`}
          strokeWidth={1.5 * s}
          strokeDasharray={`${5 * s} ${4 * s}`}
          onMouseDown={closed && activeTool !== 'pen' ? (e) => startMaskDrag(e, layer, 'move') : undefined}
        />
        {sel !== null &&
          (() => {
            const p = pts[sel];
            const a = toA(p.x, p.y);
            const hs = (kind: 'in' | 'out') => {
              const hx = kind === 'out' ? p.outX : p.inX;
              const hy = kind === 'out' ? p.outY : p.inY;
              if (hx === 0 && hy === 0) return null;
              const h = toA(p.x + hx, p.y + hy);
              return (
                <g key={kind}>
                  <line x1={a.x} y1={a.y} x2={h.x} y2={h.y} className="canvas-path-handle-line" strokeWidth={1 * s} />
                  <circle
                    cx={h.x}
                    cy={h.y}
                    r={4 * s}
                    className="canvas-path-handle"
                    onMouseDown={(e) => startPointDrag(e, layer, sel, kind)}
                  />
                </g>
              );
            };
            return (
              <>
                {hs('in')}
                {hs('out')}
              </>
            );
          })()}
        {pts.map((p, i) => {
          const a = toA(p.x, p.y);
          return (
            <rect
              key={i}
              x={a.x - 4 * s}
              y={a.y - 4 * s}
              width={8 * s}
              height={8 * s}
              className={`canvas-path-point ${i === sel ? 'is-selected' : ''} ${i === 0 ? 'is-first' : ''}`}
              onMouseDown={(e) => startPointDrag(e, layer, i, 'pt')}
              onDoubleClick={(e) => {
                e.stopPropagation();
                togglePointSmooth(layer, i);
              }}
            />
          );
        })}
      </svg>
    );
  };

  const ensureImg = (l: Layer) => {
    const cache = matteImages.current;
    const key = l.mediaUrl || (l.svgMarkup ? `svg:${l.id}` : '');
    if (!key || cache.has(key)) return;
    const img = new Image();
    img.onload = () => setFontLoadTick((n) => n + 1);
    img.src = l.mediaUrl || `data:image/svg+xml;utf8,${encodeURIComponent(l.svgMarkup ?? '')}`;
    cache.set(key, img);
  };

  /** Track matte mask (PNG data URL): the matte layer alpha, or its inverse. */
  const matteMaskUrl = (target: Layer, matteLayer: Layer): string | null => {
    if (typeof document === 'undefined') return null;
    const s = Math.min(1, 800 / Math.max(project.width, project.height));
    const cw = Math.max(1, Math.round(project.width * s));
    const ch = Math.max(1, Math.round(project.height * s));
    const c = document.createElement('canvas');
    c.width = cw;
    c.height = ch;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    const cache = matteImages.current;
    ensureImg(matteLayer);
    const inverted = target.matte?.mode === 'alphaInverted';
    if (inverted) {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, cw, ch);
      ctx.globalCompositeOperation = 'destination-out';
    }
    ctx.save();
    ctx.scale(s, s);
    drawLayerForPreview(ctx, { ...matteLayer, visible: true, matte: undefined }, layers, currentFrame, project, [], cache);
    ctx.restore();
    return `url("${c.toDataURL('image/png')}")`;
  };

  /**
   * Corner scaling on the preview. Free by default (X and Y separate); Shift = proportional.
   * The factor is the ratio between the current and initial mouse positions, measured from the layer center.
   */
  const startScaleHandleDrag = (e: React.MouseEvent, layer: Layer) => {
    e.stopPropagation();
    e.preventDefault();
    if (layer.locked) return;
    const node = (e.currentTarget as HTMLElement).closest('.canvas-layer-node') as HTMLElement | null;
    if (!node) return;
    const r = node.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const start = evaluateLayerTransform(layer, currentFrame, project.fps);
    const rot = (evaluateLayerWithPresets(layer, layers, currentFrame, project.fps).rotation * Math.PI) / 180;
    const cos = Math.cos(-rot);
    const sin = Math.sin(-rot);
    const toLocal = (px: number, py: number) => ({
      x: (px - cx) * cos - (py - cy) * sin,
      y: (px - cx) * sin + (py - cy) * cos,
    });
    const p0 = toLocal(e.clientX, e.clientY);
    const d0 = Math.max(1, Math.hypot(p0.x, p0.y));
    const compute = (ev: MouseEvent) => {
      const p = toLocal(ev.clientX, ev.clientY);
      const lim = (v: number) => Math.min(5000, Math.max(1, Math.round(v)));
      if (ev.shiftKey) {
        const f = Math.hypot(p.x, p.y) / d0;
        return { x: lim(start.scaleX * f), y: lim(start.scaleY * f) };
      }
      return {
        x: lim(start.scaleX * (Math.abs(p.x) / Math.max(1, Math.abs(p0.x)))),
        y: lim(start.scaleY * (Math.abs(p.y) / Math.max(1, Math.abs(p0.y)))),
      };
    };
    const isShape = layer.kind === 'rounded-rect' || layer.kind === 'circle' || layer.kind === 'ring' || layer.kind === 'pill';
    if (isShape) {
      // Shapes: handles change Width/Height (scale stays intact, so corner radius does not distort)
      const cur = resolveAnimatedLayer(layer, currentFrame);
      const w0 = cur.width ?? 240;
      const h0 = cur.height ?? 160;
      const applyDims = (ev: MouseEvent, commit: boolean) => {
        const p = toLocal(ev.clientX, ev.clientY);
        const lim = (v: number) => Math.min(20000, Math.max(1, Math.round(v)));
        let fw: number;
        let fh: number;
        if (ev.shiftKey) {
          fw = fh = Math.hypot(p.x, p.y) / d0;
        } else {
          fw = Math.abs(p.x) / Math.max(1, Math.abs(p0.x));
          fh = Math.abs(p.y) / Math.max(1, Math.abs(p0.y));
        }
        dispatch({
          type: 'UPDATE_LAYER_APPEARANCE',
          layerId: layer.id,
          patch: { width: lim(w0 * fw), height: lim(h0 * fh) },
          recordHistory: commit,
        });
      };
      const mv = (ev: MouseEvent) => applyDims(ev, false);
      const up = (ev: MouseEvent) => {
        window.removeEventListener('mousemove', mv);
        window.removeEventListener('mouseup', up);
        applyDims(ev, true);
      };
      window.addEventListener('mousemove', mv);
      window.addEventListener('mouseup', up);
      return;
    }
    const apply = (ev: MouseEvent, commit: boolean) => {
      const v = compute(ev);
      dispatch({ type: 'SET_PROP_VALUE', layerId: layer.id, prop: 'scaleX', value: v.x, recordHistory: false, independent: true });
      dispatch({ type: 'SET_PROP_VALUE', layerId: layer.id, prop: 'scaleY', value: v.y, recordHistory: commit, independent: true });
    };
    const onMove = (ev: MouseEvent) => apply(ev, false);
    const onUp = (ev: MouseEvent) => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      apply(ev, true);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const startRotateHandleDrag = (e: React.MouseEvent, layer: Layer) => {
    e.stopPropagation();
    if (layer.locked) return;
    const local = evaluateLayerTransform(layer, currentFrame, project.fps);
    const startX = e.clientX;

    const onMove = (ev: MouseEvent) => {
      const nextRot = Math.round(local.rotation + (ev.clientX - startX) * 0.6);
      dispatch({
        type: 'SET_PROP_VALUE',
        layerId: layer.id,
        prop: 'rotation',
        value: nextRot,
        recordHistory: false,
      });
    };
    const onUp = (ev: MouseEvent) => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      const nextRot = Math.round(local.rotation + (ev.clientX - startX) * 0.6);
      dispatch({
        type: 'SET_PROP_VALUE',
        layerId: layer.id,
        prop: 'rotation',
        value: nextRot,
        recordHistory: true,
      });
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const renderLayerContent = (layer: Layer) => {
    if (layer.kind === 'null') {
      // group: only the box (handles when selected), without the null cross
      if (layer.isGroup) return <div style={{ width: layer.width, height: layer.height }} />;
      return (
        <div className="canvas-null-box">
          <span className="canvas-null-cross" />
        </div>
      );
    }
    if (layer.kind === 'text') {
      return renderTextLayer(layer);
    }

    const linkedAsset = layer.assetId
      ? assets.find((a) => a.id === layer.assetId)
      : undefined;
    const isUploading =
      linkedAsset?.uploadProgress !== undefined && linkedAsset.uploadProgress < 100;

    if (layer.kind === 'image' && layer.mediaUrl) {
      return (
        <div
          className="canvas-image-wrap"
          style={{ width: layer.width, height: layer.height }}
        >
          <img
            src={layer.mediaUrl}
            alt={layer.name}
            className="canvas-image-el"
            draggable={false}
          />
          {isUploading && (
            <div className="canvas-upload-bar">
              <div
                className="canvas-upload-fill"
                style={{ width: `${linkedAsset?.uploadProgress ?? 20}%` }}
              />
            </div>
          )}
        </div>
      );
    }

    if (layer.kind === 'svg') {
      // same image and fit as the export: the SVG fills the layer box, still or moving
      if (layer.mediaUrl || layer.svgMarkup) {
        return (
          <div
            className="canvas-image-wrap"
            style={{ width: layer.width, height: layer.height }}
          >
            <img
              src={layer.mediaUrl || `data:image/svg+xml;utf8,${encodeURIComponent(layer.svgMarkup ?? '')}`}
              alt={layer.name}
              className="canvas-image-el"
              draggable={false}
            />
          </div>
        );
      }
    }

    if (layer.kind === 'path') {
      const tr = evaluateLayerWithPresets(layer, layers, currentFrame, project.fps);
      const res =
        effectiveScale *
        (typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1) *
        Math.max(1, Math.abs(tr.scaleX) / 100, Math.abs(tr.scaleY) / 100);
      return <VectorCanvas layer={layer} res={res} />;
    }

    if (layer.kind === 'ring') {
      return (
        <svg
          width={layer.width}
          height={layer.height}
          viewBox={`0 0 ${layer.width} ${layer.height}`}
        >
          <circle
            cx={layer.width / 2}
            cy={layer.height / 2}
            r={(layer.width - (layer.strokeWidth ?? 14)) / 2}
            fill="none"
            stroke={layer.stroke ?? '#38BDF8'}
            strokeWidth={layer.strokeWidth ?? 14}
            strokeDasharray="160 40"
            strokeLinecap="round"
          />
        </svg>
      );
    }

    if (needsShapeCanvas(layer)) {
      const tr = evaluateLayerWithPresets(layer, layers, currentFrame, project.fps);
      const res =
        effectiveScale *
        (typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1) *
        Math.max(1, Math.abs(tr.scaleX) / 100, Math.abs(tr.scaleY) / 100);
      return (
        <ShapeFx layer={layer} res={res} seconds={currentFrame / project.fps} />
      );
    }

    return (
      <div
        className="canvas-shape"
        style={{
          width: layer.width,
          height: layer.height,
          background: layer.fill,
          borderRadius:
            layer.kind === 'circle'
              ? '9999px'
              : `${layer.cornerRadius ?? 20}px`,
          boxSizing: 'border-box',
          border: layer.stroke && layer.strokeWidth ? `${layer.strokeWidth}px solid ${layer.stroke}` : undefined,
        }}
      />
    );
  };

  const orderedLayers = [...layers].reverse();

  return (
    <main
      ref={stageRef}
      className={`canvas-stage ${dragOver ? 'is-drag-over' : ''} tool-${activeTool}`}
      onDragOver={(e) => {
        if (
          e.dataTransfer.types.includes('Files') ||
          e.dataTransfer.types.includes('application/x-motion-asset')
        ) {
          e.preventDefault();
          e.stopPropagation();
          setDragOver(true);
        }
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setDragOver(false);
        const pos = clientPointToCanvasPos(e.clientX, e.clientY);
        const assetId = e.dataTransfer.getData('application/x-motion-asset');
        if (assetId) {
          onDropAssetAtCanvas(assetId, pos);
          return;
        }
        if (e.dataTransfer.files?.length) {
          onImportFilesAtCanvas(e.dataTransfer.files, pos);
        }
      }}
      aria-label="Preview canvas"
    >
      {/* Floating minimal tool pill at top of canvas */}
      <div className="canvas-tool-pill" role="toolbar" aria-label="Tools">
        {TOOLBAR_ITEMS.map((item) => (
          <div key={item.id} className="popover-anchor">
            <button
              type="button"
              className={`pill-btn ${activeTool === item.id ? 'is-active' : ''}`}
              onClick={() => {
                dispatch({ type: 'SET_TOOL', tool: item.id });
                if (item.id === 'shape') {
                  setShapeMenuOpen((v) => !v);
                } else {
                  setShapeMenuOpen(false);
                }
              }}
              title={`${item.label} (${item.shortcut})`}
              aria-pressed={activeTool === item.id}
              aria-label={item.label}
            >
              {item.icon}
            </button>

            {item.id === 'shape' && shapeMenuOpen && (
              <div className="popover ui-popover-enter shape-popover" role="menu">
                {(
                  [
                    { id: 'rect', label: 'Rectangle' },
                    { id: 'rounded-rect', label: 'Rounded rectangle' },
                    { id: 'circle', label: 'Circle' },
                    { id: 'ring', label: 'Ring' },
                    { id: 'pill', label: 'Pill' },
                    { id: 'solid', label: 'Solid (background)' },
                  ] as const
                ).map((sk) => (
                  <button
                    key={sk.id}
                    type="button"
                    className={`popover-item ${shapeKind === sk.id ? 'is-active' : ''}`}
                    onClick={() => {
                      setShapeKind(sk.id);
                      setShapeMenuOpen(false);
                      dispatch({ type: 'SET_TOOL', tool: 'shape' });
                    }}
                  >
                    <span>{sk.label}</span>
                  </button>
                ))}
                <button
                  type="button"
                  className="popover-item"
                  title="Invisible layer to move or scale several layers together (parent them to it on the timeline)"
                  onClick={() => {
                    setShapeMenuOpen(false);
                    dispatch({ type: 'ADD_LAYERS', layers: [createNullLayer(project.totalFrames)] });
                    dispatch({ type: 'SET_TOOL', tool: 'select' });
                  }}
                >
                  <span>Null (control)</span>
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      <div
        className="canvas-viewport"
        style={{
          width: project.width * effectiveScale,
          height: project.height * effectiveScale,
          transform: `translate(${canvasPan.x}px, ${canvasPan.y}px)`,
        }}
      >
        <div
          ref={artboardRef}
          className="canvas-artboard"
          style={{
            width: project.width,
            height: project.height,
            transform: `scale(${effectiveScale})`,
            background: layers.length > 0 ? project.background : 'var(--surface-1)',
          }}
          onMouseDown={handleArtboardMouseDown}
        >
          {isLoadingImport ? (
            <div className="canvas-loading-skeleton">
              <div className="skeleton-line" style={{ width: 220, height: 18 }} />
              <div className="skeleton-line" style={{ width: 320, height: 160 }} />
              <div className="skeleton-line" style={{ width: 160, height: 14 }} />
            </div>
          ) : layers.length === 0 && activeTool === 'select' ? (
            <div
              className="canvas-empty"
              style={{ transform: `scale(${1 / effectiveScale})` }}
              onMouseDown={(e) => e.stopPropagation()}
            >
              <p className="empty-title">Drag an SVG or paste a Figma link</p>
              <div className="empty-actions">
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={onOpenFilePicker}
                >
                  Import file
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => setFigmaModalOpen(true)}
                >
                  Paste Figma link
                </button>
              </div>
              {figmaModalOpen && (
                <form className="figma-inline-form ui-popover-enter" onSubmit={handleFigmaSubmit}>
                  <input
                    type="url"
                    className="figma-url-input"
                    placeholder="https://www.figma.com/design/..."
                    value={figmaUrl}
                    onChange={(e) => setFigmaUrl(e.target.value)}
                    autoFocus
                    required
                  />
                  <button type="submit" className="btn-ghost-sm">
                    Import
                  </button>
                </form>
              )}
            </div>
          ) : (
            orderedLayers.map((layer) => {
              if (layer.kind === 'audio') return null;
              if (hiddenMattes.has(layer.id)) return null;
              const active = anySolo ? layer.solo : layer.visible;
              const inRange =
                currentFrame >= layer.startFrame && currentFrame <= layer.endFrame;
              if (!active || !inRange) return null;

              const tr = evaluateLayerWithPresets(layer, layers, currentFrame, project.fps);
              const isSelected = layer.id === selectedLayerId;

              // Preview-only motion blur approximation: directional gaussian along the
              // layer's local velocity (export does real sub-frame sampling).
              let mbSigma: [number, number] | null = null;
              const mbActive = isMotionBlurActive(layer, currentFrame);
              if (mbActive) {
                const a = evaluateLayerWithPresets(layer, layers, currentFrame - 0.25, project.fps);
                const b = evaluateLayerWithPresets(layer, layers, currentFrame + 0.25, project.fps);
                const dx = b.positionX - a.positionX;
                const dy = b.positionY - a.positionY;
                const r = (tr.rotation * Math.PI) / 180;
                const sx = Math.max(0.05, Math.abs(tr.scaleX) / 100);
                const sy = Math.max(0.05, Math.abs(tr.scaleY) / 100);
                const lx = (dx * Math.cos(r) + dy * Math.sin(r)) / sx;
                const ly = (-dx * Math.sin(r) + dy * Math.cos(r)) / sy;
                const q = (v: number) => Math.round(Math.abs(v) * 0.29 * 10) / 10;
                const sig: [number, number] = [q(lx), q(ly)];
                if (sig[0] + sig[1] >= 0.2) mbSigma = sig;
              }

              const maskOn = isMaskActive(layer);
              const maskFollow = maskOn && layer.mask!.follow;
              const maskStyle = (size: number): React.CSSProperties => {
                const url = maskSvgDataUrl(layer.mask!, size);
                return {
                  WebkitMaskImage: url,
                  maskImage: url,
                  WebkitMaskRepeat: 'no-repeat',
                  maskRepeat: 'no-repeat',
                  WebkitMaskPosition: 'center',
                  maskPosition: 'center',
                  WebkitMaskSize: `${size}px ${size}px`,
                  maskSize: `${size}px ${size}px`,
                };
              };

              // Stable structure while motion blur is on: only `filter` changes per frame.
              // (Swapping the tree every frame remounted the content — canvas/ShapeFx/images — and flickered.)
              // Blur coming from presets (delta.blur): added in quadrature to the motion blur one.
              // Liquid glass has its own blur (backdrop-filter): a `filter` around it would become a "backdrop root"
              // and the glass would lose its background when the animation blur turns on/off, so no filtering.
              const isGlass = isShapeKind(layer.kind) && resolvePaint(layer).type === 'glass';
              const hasPresetBlocks =
                !isGlass && [layer, ...groupsOf(layers, layer.id)].some((l) => (l.presetBlocks?.length ?? 0) > 0);
              const presetBlur = tr.blur ?? 0;
              if (isGlass) mbSigma = null; // preset blur / motion blur do not apply to glass
              // Layer Gaussian Blur (its own animatable property; presets do not touch it)
              const layerBlur = Math.max(0, layer.blur ?? 0);
              const hasBlurProp = layer.blur !== undefined || !!layer.animated?.blur?.length;
              const extraBlur = (isGlass ? 0 : presetBlur) * 0.5;
              if (extraBlur > 0.025 || layerBlur > 0.05) {
                const m = mbSigma ?? [0, 0];
                const s = Math.hypot(extraBlur, layerBlur * 0.5);
                mbSigma = [Math.hypot(m[0], s), Math.hypot(m[1], s)].map((v) => Math.round(v * 10) / 10) as [number, number];
              }
              const layerContent = (!isGlass && (mbActive || hasPresetBlocks)) || hasBlurProp ? (
                <>
                  <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
                    <filter
                      id={`mb_${layer.id}`}
                      x="-50%"
                      y="-50%"
                      width="200%"
                      height="200%"
                      colorInterpolationFilters="sRGB"
                    >
                      <feGaussianBlur stdDeviation={mbSigma ? `${mbSigma[0]} ${mbSigma[1]}` : '0 0'} />
                    </filter>
                  </svg>
                  <div style={mbSigma ? { filter: `url(#mb_${layer.id})` } : undefined}>
                    {renderLayerContent(layer)}
                  </div>
                </>
              ) : (
                renderLayerContent(layer)
              );

              // Motion blur: draws with the SAME code as the export (canvas at screen resolution).
              // The DOM layer stays invisible but still clickable.
              const previewScale = Math.min(1, effectiveScale * (window.devicePixelRatio || 1));
              // Zooming text/SVG also go to the canvas: slow zoom jitters in the DOM.
              const zooming =
                (layer.kind === 'text' || layer.kind === 'svg') &&
                Math.abs(
                  evaluateLayerWithPresets(layer, layers, currentFrame + 0.5, project.fps).scaleX -
                    evaluateLayerWithPresets(layer, layers, currentFrame - 0.5, project.fps).scaleX,
                ) > 0.001;
              const blurCanvas =
                !isGlass &&
                !layer.isGroup &&
                editingTextLayerId !== layer.id &&
                (zooming ||
                  (mbActive && motionBlurDisplacement(layer, layers, currentFrame, project.fps, project.shutter) * previewScale >= 0.75));
              if (blurCanvas) {
                ensureImg(layer);
                const matteLayer = layer.matte && layers.find((l) => l.id === layer.matte!.layerId);
                if (matteLayer) ensureImg(matteLayer);
              }

              const nodeEl = (
                <div
                  className={`canvas-layer-node ${isSelected ? 'is-selected' : ''}`}
                  data-layer-id={layer.id}
                  style={{
                    // a group has no drawing: it only takes the mouse when selected
                    pointerEvents: layer.isGroup && !isSelected ? 'none' : 'auto',
                    opacity: Math.max(0, Math.min(1, tr.opacity / 100)),
                    transform: `translate(-50%, -50%) translate3d(${tr.positionX}px, ${tr.positionY}px, 0) rotate(${tr.rotation}deg) scale(${
                      tr.scaleX / 100
                    }, ${tr.scaleY / 100}) translate3d(${-(tr.anchorX ?? 0)}px, ${-(tr.anchorY ?? 0)}px, 0)`,
                  }}
                  onMouseDown={(e) => startLayerMoveDrag(e, layer)}
                  onDoubleClick={(e) => {
                    // double click enters the group: selects the piece under the cursor
                    const inGroup = layer.isGroup
                      ? new Set(membersOf(layers, layer.id).map((m) => m.id))
                      : new Set(groupsOf(layers, layer.id).length ? [layer.id] : []);
                    const piece = document
                      .elementsFromPoint(e.clientX, e.clientY)
                      .map((el) => el.closest<HTMLElement>('[data-layer-id]')?.dataset.layerId)
                      .find((id) => id && inGroup.has(id));
                    if (piece && piece !== selectedLayerId) {
                      e.stopPropagation();
                      dispatch({ type: 'SELECT_LAYER', id: piece });
                      return;
                    }
                    if (layer.kind === 'text') {
                      e.stopPropagation();
                      dispatch({ type: 'SET_EDITING_TEXT_LAYER', id: layer.id });
                    }
                  }}
                >
                  <div style={blurCanvas ? { opacity: 0 } : undefined}>
                    {maskFollow ? (
                      <div style={maskStyle(maskImageSize(layer.mask!, layer))}>{layerContent}</div>
                    ) : (
                      layerContent
                    )}
                  </div>
                  {isSelected && maskFollow && layer.mask!.shape !== 'path' && renderMaskOutline(layer, false)}
                  {isSelected && (
                    <div
                      className="canvas-selection-outline"
                      style={
                        {
                          // constant handle size, regardless of zoom and layer scale
                          '--hs': 1 / (effectiveScale * Math.max(0.01, Math.sqrt(Math.abs(tr.scaleX * tr.scaleY)) / 100)),
                        } as React.CSSProperties
                      }
                    >
                      <span
                        className="canvas-anchor-glyph"
                        style={{
                          left: `calc(50% + ${tr.anchorX ?? 0}px)`,
                          top: `calc(50% + ${tr.anchorY ?? 0}px)`,
                        }}
                        onMouseDown={(e) => startAnchorMoveDrag(e, layer)}
                        title="Anchor point (drag or hold Y)"
                      />
                      <span
                        className="canvas-handle handle-nw"
                        onMouseDown={(e) => startScaleHandleDrag(e, layer)}
                        title="Drag to scale (Shift = proportional)"
                      />
                      <span
                        className="canvas-handle handle-ne"
                        onMouseDown={(e) => startScaleHandleDrag(e, layer)}
                        title="Drag to scale (Shift = proportional)"
                      />
                      <span
                        className="canvas-handle handle-sw"
                        onMouseDown={(e) => startScaleHandleDrag(e, layer)}
                        title="Drag to scale (Shift = proportional)"
                      />
                      <span
                        className="canvas-handle handle-se"
                        onMouseDown={(e) => startScaleHandleDrag(e, layer)}
                        title="Drag to scale (Shift = proportional)"
                      />
                      <span
                        className="canvas-handle handle-rot"
                        onMouseDown={(e) => startRotateHandleDrag(e, layer)}
                        title="Drag to rotate"
                      />
                    </div>
                  )}
                </div>
              );

              let out: React.ReactNode = nodeEl;
              if (maskOn && !maskFollow) {
                // mask fixed to the composition: a container without transform around the node (which moves)
                const size = Math.max(project.width, project.height, maskImageSize(layer.mask!, layer));
                out = (
                  <div className="canvas-mask-fixed" style={{ ...maskStyle(size), pointerEvents: 'none' }}>
                    {out}
                  </div>
                );
              }
              const matteLayer = layer.matte
                ? layers.find((l) => l.id === layer.matte!.layerId && l.id !== layer.id)
                : undefined;
              const matteUrl = matteLayer ? matteMaskUrl(layer, matteLayer) : null;
              if (matteUrl) {
                out = (
                  <div
                    className="canvas-mask-fixed"
                    style={{
                      WebkitMaskImage: matteUrl,
                      maskImage: matteUrl,
                      WebkitMaskRepeat: 'no-repeat',
                      maskRepeat: 'no-repeat',
                      WebkitMaskPosition: '0 0',
                      maskPosition: '0 0',
                      WebkitMaskSize: `${project.width}px ${project.height}px`,
                      maskSize: `${project.width}px ${project.height}px`,
                      pointerEvents: 'none',
                    }}
                  >
                    {out}
                  </div>
                );
              }
              return (
                <React.Fragment key={layer.id}>
                  {blurCanvas && (
                    <MotionBlurCanvas
                      layer={layer}
                      layers={layers}
                      frame={currentFrame}
                      project={project}
                      scale={previewScale}
                      motionBlur={mbActive}
                      imageCache={matteImages.current}
                    />
                  )}
                  {out}
                </React.Fragment>
              );
            })
          )}

          {renderPathOverlay()}

          {layers.map((l) =>
            l.id === selectedLayerId && isMaskActive(l) && l.mask.shape !== 'path' && !l.mask.follow ? (
              <React.Fragment key={`mo_${l.id}`}>{renderMaskOutline(l, true)}</React.Fragment>
            ) : null,
          )}

          {textDraftBox && (
            <div
              className="canvas-text-draft-box"
              style={{
                left: project.width / 2 + textDraftBox.x,
                top: project.height / 2 + textDraftBox.y,
                width: textDraftBox.w,
                height: textDraftBox.h,
              }}
            />
          )}
        </div>
      </div>

      <div className="playback-pill" role="toolbar" aria-label="Playback controls">
        <button
          type="button"
          className="pill-btn"
          onClick={() => dispatch({ type: 'STEP_FRAME', delta: -1 })}
          title="Previous frame (←)"
          aria-label="Previous frame"
        >
          <ChevronLeft size={16} strokeWidth={1.5} className="ui-icon" />
        </button>
        <button
          type="button"
          className="pill-btn"
          onClick={() => dispatch({ type: 'TOGGLE_PLAY' })}
          title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
          aria-label={isPlaying ? 'Pause' : 'Play'}
        >
          {isPlaying ? (
            <Pause size={16} strokeWidth={1.5} className="ui-icon" />
          ) : (
            <Play size={16} strokeWidth={1.5} className="ui-icon" />
          )}
        </button>
        <button
          type="button"
          className="pill-btn"
          onClick={() => dispatch({ type: 'STEP_FRAME', delta: 1 })}
          title="Next frame (→)"
          aria-label="Next frame"
        >
          <ChevronRight size={16} strokeWidth={1.5} className="ui-icon" />
        </button>

        <span className="pill-divider" />

        <button
          type="button"
          className="pill-timecode mono"
          onClick={() => dispatch({ type: 'TOGGLE_TIMECODE_MODE' })}
          title={`Frame ${currentFrame} (click to switch HH:MM:SS:FF / Frames)`}
        >
          {timecodeMode === 'timecode'
            ? formatTimecode(currentFrame, project.fps)
            : `${currentFrame}f`}
        </button>

        <span className="pill-divider" />

        <button
          type="button"
          className={`pill-btn ${loop ? 'is-active' : ''}`}
          onClick={() => dispatch({ type: 'TOGGLE_LOOP' })}
          title="Loop playback"
          aria-pressed={loop}
          aria-label="Toggle loop"
        >
          <Repeat size={15} strokeWidth={1.5} className="ui-icon" />
        </button>

        <div className="popover-anchor">
          <button
            type="button"
            className="pill-zoom-btn tabular"
            onClick={() => setZoomMenuOpen((v) => !v)}
            aria-expanded={zoomMenuOpen}
            title="Canvas zoom"
          >
            {Math.round(effectiveScale * 100)}%
          </button>
          {zoomMenuOpen && (
            <div className="popover ui-popover-enter zoom-popover" role="menu">
              {ZOOM_OPTIONS.map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  className={`popover-item ${canvasZoom === opt.value ? 'is-active' : ''}`}
                  onClick={() => {
                    dispatch({ type: 'SET_CANVAS_ZOOM', zoom: opt.value });
                    setZoomMenuOpen(false);
                  }}
                >
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </main>
  );
};
