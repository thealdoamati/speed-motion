import { groupOf } from '../engine/groups';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  Link,
  Lock,
  Plus,
  Trash2,
  Unlink2,
  X,
} from 'lucide-react';
import type { AnimatableProp, Asset, Layer } from '../types/motion';
import { isShapeKind } from '../engine/shapeStyle';
import type { EditorAction } from '../state/editorReducer';
import { resolveAnimatedLayer } from '../engine/animatedProps';
import { PROP_META, clamp, createKeyframe, evaluateLayerTransform } from '../engine/interpolation';
import { CURVE_OPTIONS, MOTION_PRESETS, PARAM_LABELS } from '../engine/presets';
import type { FontCatalogItem } from '../services/fontsService';
import { FontPicker } from './FontPicker';
import { ScrubNumber, kfBind, KfDiamond, ScrubRow } from './properties/controls';
import { LayerEffectsSection } from './properties/effects';
import { GroupSection, separateSvg, VectorSection } from './properties/group-and-vector';
import { ShapeStyleSection } from './properties/shape';

interface RightPanelProps {
  collapsed: boolean;
  layer: Layer | undefined;
  allLayers?: Layer[];
  /** How many layers are marked (Ctrl/Shift + click); 0 when it is just one. */
  multiCount?: number;
  selectedPresetBlock?: { layerId: string; blockId: string } | null;
  assets: Asset[];
  favoriteFonts: string[];
  recentFonts: string[];
  currentFrame: number;
  totalFrames: number;
  onUploadFontFile: (file: File) => void;
  dispatch: React.Dispatch<EditorAction>;
}

export const RightPanel: React.FC<RightPanelProps> = ({
  collapsed,
  allLayers = [],
  multiCount = 0,
  selectedPresetBlock = null,
  assets,
  favoriteFonts,
  recentFonts,
  currentFrame,
  totalFrames,
  onUploadFontFile,
  dispatch,
  layer: rawLayer,
}) => {
  // animated properties (color, gradient, effects, mask…) at the current frame
  const layer = rawLayer ? resolveAnimatedLayer(rawLayer, currentFrame) : undefined;
  const [anchorKfMode, setAnchorKfMode] = useState<'insert' | 'adjust-all'>('insert');
  // collapsible inspector sections (click the title); state persisted
  const panelRef = useRef<HTMLElement>(null);
  const [foldedSections, setFoldedSections] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('motion.inspector.folded') ?? '[]');
    } catch {
      return [];
    }
  });
  useLayoutEffect(() => {
    panelRef.current?.querySelectorAll<HTMLElement>('.inspector-section').forEach((sec) => {
      const title = sec.querySelector(
        ':scope > .inspector-section-title, :scope > .inspector-section-header .inspector-section-title',
      );
      const name = title?.textContent?.trim() ?? '';
      sec.dataset.foldable = name ? 'true' : 'false';
      sec.dataset.folded = name && foldedSections.includes(name) ? 'true' : 'false';
    });
  });
  // coming from the timeline (dragging the mask button onto a layer): opens/scrolls to the matte settings
  useEffect(() => {
    const reveal = () => {
      setFoldedSections((prev) => prev.filter((n) => n !== 'Mask'));
      window.setTimeout(() => {
        const t = document.getElementById('inspector-matte');
        const row = document.getElementById('inspector-matte-row');
        t?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        [t, row].forEach((el) => {
          el?.classList.remove('matte-flash');
          void el?.offsetWidth;
          el?.classList.add('matte-flash');
        });
      }, 120);
    };
    window.addEventListener('motion:reveal-matte', reveal);
    return () => window.removeEventListener('motion:reveal-matte', reveal);
  }, []);
  const onPanelClick = (e: React.MouseEvent) => {
    const t = (e.target as HTMLElement).closest('.inspector-section-title');
    if (!t || t.classList.contains('mask-sub-title')) return;
    const name = t.textContent?.trim();
    if (!name) return;
    setFoldedSections((prev) => {
      const next = prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name];
      try {
        localStorage.setItem('motion.inspector.folded', JSON.stringify(next));
      } catch {
        /* no storage */
      }
      return next;
    });
  };
  const customFonts: FontCatalogItem[] = assets
    .filter((a) => a.kind === 'font' && a.fontFamily)
    .map((a) => ({
      family: a.fontFamily!,
      category: 'sans',
      weights: [400, 500, 600, 700],
      source: 'custom',
    }));
  if (collapsed) {
    return <aside className="right-panel is-collapsed" aria-hidden="true" />;
  }

  if (!layer) {
    return (
      <aside className="right-panel" aria-label="Property inspector">
        <div className="inspector-empty">
          Select a layer to edit its properties.
        </div>
      </aside>
    );
  }

  const activeBlock =
    selectedPresetBlock && selectedPresetBlock.layerId === layer.id
      ? (layer.presetBlocks ?? []).find((b) => b.id === selectedPresetBlock.blockId)
      : undefined;

  if (activeBlock) {
    const presetDef = MOTION_PRESETS.find((p) => p.id === activeBlock.presetId);
    return (
      <aside className="right-panel" aria-label="Preset inspector">
        <div className="inspector-header">
          <span className="inspector-title">Preset · {presetDef?.name ?? activeBlock.presetId}</span>
          <button
            type="button"
            className="mini-icon-btn"
            onClick={() => dispatch({ type: 'SELECT_PRESET_BLOCK', ref: null })}
            title="Back to layer properties"
          >
            <X size={12} strokeWidth={1.5} className="ui-icon" />
          </button>
        </div>
        <div className="inspector-section">
          <div className="inspector-section-title">Block on the Timeline</div>
          <ScrubRow
            label="Start"
            unit="f"
            value={activeBlock.start}
            step={1}
            min={0}
            max={totalFrames - 2}
            onChange={(val, commit) =>
              dispatch({
                type: 'UPDATE_PRESET_BLOCK',
                layerId: layer.id,
                blockId: activeBlock.id,
                patch: { start: Math.round(val) },
                recordHistory: commit,
              })
            }
          />
          <ScrubRow
            label="Duration"
            unit="f"
            value={activeBlock.duration}
            step={1}
            min={2}
            max={totalFrames}
            onChange={(val, commit) =>
              dispatch({
                type: 'UPDATE_PRESET_BLOCK',
                layerId: layer.id,
                blockId: activeBlock.id,
                patch: { duration: Math.round(val) },
                recordHistory: commit,
              })
            }
          />
          <div className="prop-row">
            <span className="prop-label">Reverse</span>
            <button
              type="button"
              className={`seg-btn ${activeBlock.reverse ? 'is-active' : ''}`}
              title="Plays the preset backwards (entrance becomes exit and the other way around)"
              onClick={() =>
                dispatch({
                  type: 'UPDATE_PRESET_BLOCK',
                  layerId: layer.id,
                  blockId: activeBlock.id,
                  patch: { reverse: !activeBlock.reverse },
                  recordHistory: true,
                })
              }
            >
              {activeBlock.reverse ? 'Reversed' : 'Normal'}
            </button>
          </div>
          <div className="prop-row">
            <span className="prop-label">Motion blur</span>
            <button
              type="button"
              className={`seg-btn ${activeBlock.motionBlur !== false ? 'is-active' : ''}`}
              onClick={() =>
                dispatch({
                  type: 'UPDATE_PRESET_BLOCK',
                  layerId: layer.id,
                  blockId: activeBlock.id,
                  patch: { motionBlur: activeBlock.motionBlur === false },
                  recordHistory: true,
                })
              }
            >
              {activeBlock.motionBlur !== false ? 'On' : 'Off'}
            </button>
          </div>
        </div>
        <div className="inspector-divider" />
        <div className="inspector-section">
          <div className="inspector-section-title">Parameters</div>
          {Object.entries(activeBlock.params ?? {}).map(([key, val]) =>
            typeof val === 'number' ? (
              <ScrubRow
                key={key}
                label={PARAM_LABELS[key] ?? key}
                unit=""
                value={val}
                step={Math.abs(val) <= 3 ? 0.05 : 1}
                onChange={(nextVal, commit) =>
                  dispatch({
                    type: 'UPDATE_PRESET_BLOCK',
                    layerId: layer.id,
                    blockId: activeBlock.id,
                    patch: { params: { ...activeBlock.params, [key]: nextVal } },
                    recordHistory: commit,
                  })
                }
              />
            ) : (
              <div key={key} className="prop-row">
                <span className="prop-label">Curve</span>
                <select
                  className="prop-select"
                  value={String(val)}
                  onChange={(e) =>
                    dispatch({
                      type: 'UPDATE_PRESET_BLOCK',
                      layerId: layer.id,
                      blockId: activeBlock.id,
                      patch: { params: { ...activeBlock.params, [key]: e.target.value } },
                      recordHistory: true,
                    })
                  }
                >
                  {CURVE_OPTIONS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            ),
          )}
        </div>
      </aside>
    );
  }

  const values = evaluateLayerTransform(layer, currentFrame);

  const jumpKeyframe = (prop: AnimatableProp, dir: -1 | 1) => {
    const list = layer.keyframes[prop] ?? [];
    if (list.length === 0) return;
    if (dir < 0) {
      const prev = [...list].reverse().find((k) => k.frame < currentFrame);
      if (prev) dispatch({ type: 'SET_FRAME', frame: prev.frame });
    } else {
      const next = list.find((k) => k.frame > currentFrame);
      if (next) dispatch({ type: 'SET_FRAME', frame: next.frame });
    }
  };

  return (
    <aside className="right-panel" aria-label="Property inspector" ref={panelRef} onClick={onPanelClick}>
      <div className="inspector-header">
        <span className="inspector-title">{layer.name}</span>
        <div className="inspector-header-meta">
          {layer.parentId && !groupOf(layer, allLayers) && (() => {
            const parent = allLayers.find((l) => l.id === layer.parentId);
            return parent ? (
              <span className="parent-badge" title={`Parented to ${parent.name}`}>
                <span>↳ {parent.name}</span>
                <button
                  type="button"
                  className="mini-icon-btn"
                  onClick={() =>
                    dispatch({ type: 'SET_LAYER_PARENT', layerId: layer.id, parentId: null })
                  }
                  aria-label="Unparent"
                >
                  <X size={10} strokeWidth={1.5} />
                </button>
              </span>
            ) : null;
          })()}
          {layer.locked && (
            <span className="inspector-lock-note">
              <Lock size={12} strokeWidth={1.5} /> Locked
            </span>
          )}
        </div>
      </div>

      <GroupSection layer={layer} layers={allLayers} multiCount={multiCount} dispatch={dispatch} />

      {layer.kind === 'audio' ? (
        <div className="inspector-section">
          <div className="inspector-section-title">Audio</div>
          <ScrubRow
            label="Volume"
            unit="%"
            value={values.volume}
            step={1}
            min={0}
            max={100}
            disabled={layer.locked}
            hasKeyframes={(layer.keyframes.volume ?? []).length > 0}
            atKeyframe={(layer.keyframes.volume ?? []).some((k) => k.frame === currentFrame)}
            onChange={(val, commit) =>
              dispatch({
                type: 'SET_PROP_VALUE',
                layerId: layer.id,
                prop: 'volume',
                value: val,
                recordHistory: commit,
              })
            }
            onToggleKeyframe={() =>
              dispatch({
                type: 'TOGGLE_KEYFRAME_AT_FRAME',
                layerId: layer.id,
                prop: 'volume',
                frame: currentFrame,
              })
            }
            onJumpKeyframe={(dir) => jumpKeyframe('volume', dir)}
          />
          <ScrubRow
            label="Fade In"
            unit="f"
            value={layer.audio?.fadeInFrames ?? 0}
            step={1}
            min={0}
            max={layer.endFrame - layer.startFrame}
            disabled={layer.locked}
            onChange={(val, commit) =>
              dispatch({
                type: 'UPDATE_LAYER_AUDIO',
                layerId: layer.id,
                patch: { fadeInFrames: Math.round(val) },
                recordHistory: commit,
              })
            }
          />
          <ScrubRow
            label="Fade Out"
            unit="f"
            value={layer.audio?.fadeOutFrames ?? 0}
            step={1}
            min={0}
            max={layer.endFrame - layer.startFrame}
            disabled={layer.locked}
            onChange={(val, commit) =>
              dispatch({
                type: 'UPDATE_LAYER_AUDIO',
                layerId: layer.id,
                patch: { fadeOutFrames: Math.round(val) },
                recordHistory: commit,
              })
            }
          />
          <div className="prop-row">
            <span className="prop-label">Mute</span>
            <button
              type="button"
              className={`seg-btn ${layer.audio?.muted ? 'is-active' : ''}`}
              onClick={() =>
                dispatch({
                  type: 'UPDATE_LAYER_AUDIO',
                  layerId: layer.id,
                  patch: { muted: !layer.audio?.muted },
                  recordHistory: true,
                })
              }
            >
              {layer.audio?.muted ? 'Yes' : 'No'}
            </button>
          </div>
        </div>
      ) : (
        <div className="inspector-section">
          <div className="inspector-section-title">Transform</div>

          {/* a group member stores its position relative to the group: aligning to the composition does not apply */}
          <div className="align-row" role="group" aria-label="Align to composition" hidden={!!groupOf(layer, allLayers)}>
            {(
              [
                { icon: AlignStartVertical, label: 'Align left', a: { h: 'left' } },
                { icon: AlignCenterVertical, label: 'Center horizontally', a: { h: 'center' } },
                { icon: AlignEndVertical, label: 'Align right', a: { h: 'right' } },
                { icon: AlignStartHorizontal, label: 'Align top', a: { v: 'top' } },
                { icon: AlignCenterHorizontal, label: 'Center vertically', a: { v: 'middle' } },
                { icon: AlignEndHorizontal, label: 'Align bottom', a: { v: 'bottom' } },
              ] as const
            ).map(({ icon: Icon, label, a }) => (
              <button
                key={label}
                type="button"
                className="align-btn"
                disabled={layer.locked}
                title={label}
                aria-label={label}
                onClick={() => dispatch({ type: 'ALIGN_LAYER', layerId: layer.id, ...a })}
              >
                <Icon size={14} strokeWidth={1.5} className="ui-icon" />
              </button>
            ))}
          </div>

          <div className="prop-row">
            <span className="prop-label">Motion blur</span>
            <button
              type="button"
              className={`seg-btn ${layer.motionBlur ? 'is-active' : ''}`}
              disabled={layer.locked}
              title="Motion blur (preview matches the export)"
              onClick={() => dispatch({ type: 'TOGGLE_LAYER_FLAG', id: layer.id, flag: 'motionBlur' })}
            >
              {layer.motionBlur ? 'On' : 'Off'}
            </button>
          </div>

          {/* 1. Anchor point: X  Y  ◇ */}
          <div className="prop-row">
            <span className="prop-label">Anchor point</span>
            <div className="prop-value-group">
              <ScrubNumber
                unit=""
                value={values.anchorX}
                step={1}
                disabled={layer.locked}
                onChange={(val, commit) =>
                  dispatch({
                    type: 'SET_PROP_VALUE',
                    layerId: layer.id,
                    prop: 'anchorX',
                    value: val,
                    recordHistory: commit,
                  })
                }
              />
              <ScrubNumber
                unit=""
                value={values.anchorY}
                step={1}
                disabled={layer.locked}
                onChange={(val, commit) =>
                  dispatch({
                    type: 'SET_PROP_VALUE',
                    layerId: layer.id,
                    prop: 'anchorY',
                    value: val,
                    recordHistory: commit,
                  })
                }
              />
              <button
                type="button"
                className={`kf-diamond-btn ${
                  (layer.keyframes.anchorX ?? []).some((k) => k.frame === currentFrame) ||
                  (layer.keyframes.anchorY ?? []).some((k) => k.frame === currentFrame)
                    ? 'is-active'
                    : ''
                } ${
                  (layer.keyframes.anchorX ?? []).length > 0 ||
                  (layer.keyframes.anchorY ?? []).length > 0
                    ? 'has-track'
                    : ''
                }`}
                onClick={() =>
                  dispatch({
                    type: 'TOGGLE_PAIR_KEYFRAMES',
                    layerId: layer.id,
                    props: ['anchorX', 'anchorY'],
                    frame: currentFrame,
                  })
                }
                disabled={layer.locked}
                aria-label="Anchor point keyframe"
              >
                <span className="kf-diamond-glyph" />
              </button>
            </div>
          </div>

          {/* 2. Position: X  Y  ◇ */}
          <div className="prop-row">
            <span className="prop-label">Position</span>
            <div className="prop-value-group">
              <ScrubNumber
                unit=""
                value={values.positionX}
                step={1}
                disabled={layer.locked}
                onChange={(val, commit) =>
                  dispatch({
                    type: 'SET_PROP_VALUE',
                    layerId: layer.id,
                    prop: 'positionX',
                    value: val,
                    recordHistory: commit,
                  })
                }
              />
              <ScrubNumber
                unit=""
                value={values.positionY}
                step={1}
                disabled={layer.locked}
                onChange={(val, commit) =>
                  dispatch({
                    type: 'SET_PROP_VALUE',
                    layerId: layer.id,
                    prop: 'positionY',
                    value: val,
                    recordHistory: commit,
                  })
                }
              />
              <button
                type="button"
                className={`kf-diamond-btn ${
                  (layer.keyframes.positionX ?? []).some((k) => k.frame === currentFrame) ||
                  (layer.keyframes.positionY ?? []).some((k) => k.frame === currentFrame)
                    ? 'is-active'
                    : ''
                } ${
                  (layer.keyframes.positionX ?? []).length > 0 ||
                  (layer.keyframes.positionY ?? []).length > 0
                    ? 'has-track'
                    : ''
                }`}
                onClick={() =>
                  dispatch({
                    type: 'TOGGLE_PAIR_KEYFRAMES',
                    layerId: layer.id,
                    props: ['positionX', 'positionY'],
                    frame: currentFrame,
                  })
                }
                disabled={layer.locked}
                aria-label="Position keyframe"
              >
                <span className="kf-diamond-glyph" />
              </button>
            </div>
          </div>

          {/* 3. Scale: 🔗  X%  Y%  ◇ */}
          <div className="prop-row">
            <span className="prop-label">Scale</span>
            <div className="prop-value-group">
              <button
                type="button"
                className={`mini-icon-btn ${layer.scaleLinked !== false ? 'is-flagged' : ''}`}
                onClick={() => dispatch({ type: 'TOGGLE_SCALE_LINK', layerId: layer.id })}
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
              <ScrubNumber
                unit="%"
                value={values.scaleX}
                step={1}
                min={0}
                max={5000}
                disabled={layer.locked}
                onChange={(val, commit) =>
                  dispatch({
                    type: 'SET_PROP_VALUE',
                    layerId: layer.id,
                    prop: 'scaleX',
                    value: val,
                    recordHistory: commit,
                  })
                }
              />
              <ScrubNumber
                unit="%"
                value={values.scaleY}
                step={1}
                min={0}
                max={5000}
                disabled={layer.locked}
                onChange={(val, commit) =>
                  dispatch({
                    type: 'SET_PROP_VALUE',
                    layerId: layer.id,
                    prop: 'scaleY',
                    value: val,
                    recordHistory: commit,
                  })
                }
              />
              <button
                type="button"
                className={`kf-diamond-btn ${
                  (layer.keyframes.scaleX ?? []).some((k) => k.frame === currentFrame) ||
                  (layer.keyframes.scaleY ?? []).some((k) => k.frame === currentFrame)
                    ? 'is-active'
                    : ''
                } ${
                  (layer.keyframes.scaleX ?? []).length > 0 ||
                  (layer.keyframes.scaleY ?? []).length > 0
                    ? 'has-track'
                    : ''
                }`}
                onClick={() =>
                  dispatch({
                    type: 'TOGGLE_PAIR_KEYFRAMES',
                    layerId: layer.id,
                    props: ['scaleX', 'scaleY'],
                    frame: currentFrame,
                  })
                }
                disabled={layer.locked}
                aria-label="Scale keyframe"
              >
                <span className="kf-diamond-glyph" />
              </button>
            </div>
          </div>

          {/* 4. Rotation & 5. Opacity */}
          {(['rotation', 'opacity'] as const).map((prop) => {
            const meta = PROP_META[prop];
            const kfs = layer.keyframes[prop] ?? [];
            const atKf = kfs.some((k) => k.frame === currentFrame);
            return (
              <ScrubRow
                key={prop}
                label={meta.label}
                unit={meta.unit}
                value={values[prop]}
                step={meta.step}
                min={meta.min}
                max={meta.max}
                disabled={layer.locked}
                hasKeyframes={kfs.length > 0}
                atKeyframe={atKf}
                onChange={(val, commit) =>
                  dispatch({
                    type: 'SET_PROP_VALUE',
                    layerId: layer.id,
                    prop,
                    value: val,
                    recordHistory: commit,
                  })
                }
                onToggleKeyframe={() =>
                  dispatch({
                    type: 'TOGGLE_KEYFRAME_AT_FRAME',
                    layerId: layer.id,
                    prop,
                    frame: currentFrame,
                  })
                }
                onJumpKeyframe={(dir) => jumpKeyframe(prop, dir)}
              />
            );
          })}

          {/* Anchor Point Mover (3x3 grid + keyframe mode dropdown) */}
          <div className="anchor-mover-block">
            <span className="inspector-section-title">Move anchor point</span>
            <div className="anchor-mover-grid" role="group" aria-label="Anchor Point Mover">
              {[
                { label: '↖', ax: -0.5, ay: -0.5 },
                { label: '↑', ax: 0, ay: -0.5 },
                { label: '↗', ax: 0.5, ay: -0.5 },
                { label: '←', ax: -0.5, ay: 0 },
                { label: '⊕', ax: 0, ay: 0 },
                { label: '→', ax: 0.5, ay: 0 },
                { label: '↙', ax: -0.5, ay: 0.5 },
                { label: '↓', ax: 0, ay: 0.5 },
                { label: '↘', ax: 0.5, ay: 0.5 },
              ].map((cell) => (
                <button
                  key={cell.label}
                  type="button"
                  className="anchor-cell-btn"
                  disabled={layer.locked}
                  onClick={() =>
                    dispatch({
                      type: 'MOVE_ANCHOR_COMPENSATED',
                      layerId: layer.id,
                      targetAnchorX: Math.round((layer.width || 200) * cell.ax),
                      targetAnchorY: Math.round((layer.height || 200) * cell.ay),
                      keyframeMode: anchorKfMode,
                      recordHistory: true,
                    })
                  }
                  title={`Move anchor (${cell.label})`}
                >
                  {cell.label}
                </button>
              ))}
            </div>
            <div className="anchor-kf-mode-row">
              <span className="muted-meta">If there are keyframes:</span>
              <select
                className="prop-select"
                value={anchorKfMode}
                onChange={(e) =>
                  setAnchorKfMode(e.target.value as 'insert' | 'adjust-all')
                }
              >
                <option value="insert">Insert keyframe</option>
                <option value="adjust-all">Adjust all</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {/* a group has no drawing of its own: the mask belongs on the layers inside */}
      {layer.kind !== 'audio' && !layer.isGroup && (
        <>
          <div className="inspector-divider" />
          <div className="inspector-section">
            <div className="inspector-section-header">
              <span className="inspector-section-title">Mask</span>
              {layer.mask && (
                <button
                  type="button"
                  className="mini-icon-btn"
                  disabled={layer.locked}
                  onClick={() => dispatch({ type: 'SET_LAYER_MASK', layerId: layer.id, mask: null })}
                  title="Remove mask"
                >
                  <Trash2 size={12} strokeWidth={1.5} className="ui-icon" />
                </button>
              )}
            </div>
            {!layer.mask ? (
              <div className="mask-add-row">
                <button
                  type="button"
                  className="seg-btn mask-add-btn"
                  disabled={layer.locked}
                  onClick={() =>
                    dispatch({ type: 'SET_LAYER_MASK', layerId: layer.id, mask: { shape: 'rect' } })
                  }
                >
                  + Rectangle
                </button>
                <button
                  type="button"
                  className="seg-btn mask-add-btn"
                  disabled={layer.locked}
                  onClick={() =>
                    dispatch({ type: 'SET_LAYER_MASK', layerId: layer.id, mask: { shape: 'ellipse' } })
                  }
                >
                  + Elipse
                </button>
                <button
                  type="button"
                  className="seg-btn mask-add-btn"
                  disabled={layer.locked}
                  title="Draw a freeform mask with the pen (P)"
                  onClick={() => dispatch({ type: 'SET_TOOL', tool: 'pen' })}
                >
                  + Caneta
                </button>
              </div>
            ) : (
              (() => {
                const m = layer.mask;
                const set = (patch: Partial<typeof m>, commit = true) =>
                  dispatch({ type: 'SET_LAYER_MASK', layerId: layer.id, mask: patch, recordHistory: commit });
                const num = (
                  label: string,
                  key: 'x' | 'y' | 'width' | 'height' | 'radius' | 'feather',
                  min?: number,
                ) => (
                  <ScrubRow
                    label={label}
                    unit="px"
                    value={m[key]}
                    step={1}
                    min={min}
                    disabled={layer.locked}
                    onChange={(val, commit) => set({ [key]: val }, commit)}
                    {...kfBind(layer, `mask.${key}`, currentFrame, dispatch)}
                  />
                );
                return (
                  <>
                    <div className="prop-row">
                      <span className="prop-label">Active</span>
                      <button
                        type="button"
                        className={`seg-btn ${m.enabled ? 'is-active' : ''}`}
                        disabled={layer.locked}
                        onClick={() => set({ enabled: !m.enabled })}
                      >
                        {m.enabled ? 'Yes' : 'No'}
                      </button>
                    </div>
                    <div className="prop-row">
                      <span className="prop-label">Shape</span>
                      <div className="seg-group">
                        <button
                          type="button"
                          className={`seg-btn ${m.shape === 'rect' ? 'is-active' : ''}`}
                          disabled={layer.locked}
                          onClick={() => set({ shape: 'rect' })}
                        >
                          Rectangle
                        </button>
                        <button
                          type="button"
                          className={`seg-btn ${m.shape === 'ellipse' ? 'is-active' : ''}`}
                          disabled={layer.locked}
                          onClick={() => set({ shape: 'ellipse' })}
                        >
                          Ellipse
                        </button>
                        <button
                          type="button"
                          className={`seg-btn ${m.shape === 'path' ? 'is-active' : ''}`}
                          disabled={layer.locked}
                          onClick={() => {
                            if (m.shape !== 'path' && (m.points?.length ?? 0) < 3) {
                              set({ shape: 'path', points: [] });
                              dispatch({ type: 'SET_TOOL', tool: 'pen' });
                            } else set({ shape: 'path' });
                          }}
                        >
                          Freeform
                        </button>
                      </div>
                    </div>
                    {m.shape === 'path' && (
                      <div className="prop-row">
                        <span className="prop-label">
                          Points: {m.points?.length ?? 0}
                          {m.closed === false ? ' · open' : ''}
                        </span>
                        <KfDiamond bind={kfBind(layer, 'mask.points', currentFrame, dispatch)} disabled={layer.locked} label="Mask shape" />
                        <button
                          type="button"
                          className="seg-btn"
                          disabled={layer.locked}
                          title="Deletes the points and goes back to drawing with the pen. Alt+click a point removes it; double click toggles corner/smooth."
                          onClick={() => {
                            set({ points: [] });
                            dispatch({ type: 'SET_TOOL', tool: 'pen' });
                          }}
                        >
                          Redraw
                        </button>
                      </div>
                    )}
                    <div className="prop-row">
                      <span className="prop-label" title="Follows the layer position/scale/rotation, or stays fixed in the composition">
                        Follows the layer
                      </span>
                      <button
                        type="button"
                        className={`seg-btn ${m.follow ? 'is-active' : ''}`}
                        disabled={layer.locked}
                        onClick={() => set({ follow: !m.follow, x: 0, y: 0 })}
                      >
                        {m.follow ? 'Yes' : 'No (fixed)'}
                      </button>
                    </div>
                    {num('Position X', 'x')}
                    {num('Position Y', 'y')}
                    {m.shape !== 'path' && num('Width', 'width', 1)}
                    {m.shape !== 'path' && num('Height', 'height', 1)}
                    {m.shape === 'rect' && num('Round', 'radius', 0)}
                    {num('Feather', 'feather', 0)}
                    <div className="prop-row">
                      <span className="prop-label">Invert</span>
                      <button
                        type="button"
                        className={`seg-btn ${m.invert ? 'is-active' : ''}`}
                        disabled={layer.locked}
                        onClick={() => set({ invert: !m.invert })}
                      >
                        {m.invert ? 'Yes' : 'No'}
                      </button>
                    </div>
                  </>
                );
              })()
            )}
            <div id="inspector-matte" className="inspector-section-title mask-sub-title sub-title">Use another layer as a mask</div>
            <div className="prop-row" id="inspector-matte-row">
              <span className="prop-label">Layer</span>
              <select
                className="prop-select"
                value={layer.matte?.layerId ?? ''}
                disabled={layer.locked}
                onChange={(e) =>
                  dispatch({
                    type: 'SET_LAYER_MATTE',
                    layerId: layer.id,
                    matte: e.target.value ? { layerId: e.target.value } : null,
                  })
                }
              >
                <option value="">None</option>
                {allLayers
                  .filter((l) => l.id !== layer.id && l.kind !== 'audio' && !l.isGroup)
                  .map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
              </select>
            </div>
            {layer.matte && (
              <>
                <div className="prop-row">
                  <span className="prop-label">Mode</span>
                  <div className="seg-group">
                    <button
                      type="button"
                      className={`seg-btn ${layer.matte.mode === 'alpha' ? 'is-active' : ''}`}
                      disabled={layer.locked}
                      onClick={() => dispatch({ type: 'SET_LAYER_MATTE', layerId: layer.id, matte: { mode: 'alpha' } })}
                    >
                      Alpha
                    </button>
                    <button
                      type="button"
                      className={`seg-btn ${layer.matte.mode === 'alphaInverted' ? 'is-active' : ''}`}
                      disabled={layer.locked}
                      onClick={() =>
                        dispatch({ type: 'SET_LAYER_MATTE', layerId: layer.id, matte: { mode: 'alphaInverted' } })
                      }
                    >
                      Reversed
                    </button>
                  </div>
                </div>
                <div className="prop-row">
                  <span className="prop-label">Hide the layer</span>
                  <button
                    type="button"
                    className={`seg-btn ${layer.matte.hide ? 'is-active' : ''}`}
                    disabled={layer.locked}
                    onClick={() =>
                      dispatch({ type: 'SET_LAYER_MATTE', layerId: layer.id, matte: { hide: !layer.matte!.hide } })
                    }
                  >
                    {layer.matte.hide ? 'Yes' : 'No'}
                  </button>
                </div>
              </>
            )}
          </div>
        </>
      )}

      <div className="inspector-divider" />

      {layer.kind === 'text' && layer.text && (
        <>
          <div className="inspector-section">
            <div className="inspector-section-title">Typography</div>
            <div className="prop-row">
              <span className="prop-label">Font</span>
              <FontPicker
                currentFamily={layer.text.typography.fontFamily}
                favoriteFonts={favoriteFonts}
                recentFonts={recentFonts}
                customFonts={customFonts}
                onSelectFont={(item) => {
                  dispatch({
                    type: 'UPDATE_TYPOGRAPHY',
                    layerId: layer.id,
                    patch: {
                      fontFamily: item.family,
                      fontSource: item.source,
                    },
                    recordHistory: true,
                  });
                  dispatch({ type: 'ADD_RECENT_FONT', family: item.family });
                }}
                onToggleFavorite={(family) =>
                  dispatch({ type: 'TOGGLE_FAVORITE_FONT', family })
                }
                onUploadFontFile={onUploadFontFile}
              />
            </div>

            <div className="prop-row">
              <span className="prop-label">Weight</span>
              <select
                className="prop-select"
                value={layer.text.typography.fontWeight}
                onChange={(e) =>
                  dispatch({
                    type: 'UPDATE_TYPOGRAPHY',
                    layerId: layer.id,
                    patch: { fontWeight: Number(e.target.value) },
                    recordHistory: true,
                  })
                }
              >
                {[300, 400, 500, 600, 700, 800].map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </select>
            </div>

            <ScrubRow
              label="Size"
              unit="px"
              value={layer.text.typography.fontSize}
              step={1}
              min={8}
              max={400}
              disabled={layer.locked}
              onChange={(val, commit) =>
                dispatch({
                  type: 'UPDATE_TYPOGRAPHY',
                  layerId: layer.id,
                  patch: { fontSize: Math.round(val) },
                  recordHistory: commit,
                })
              }
            />
            <ScrubRow
              label="Tracking"
              unit=""
              value={layer.text.typography.tracking}
              step={1}
              min={-50}
              max={300}
              disabled={layer.locked}
              onChange={(val, commit) =>
                dispatch({
                  type: 'UPDATE_TYPOGRAPHY',
                  layerId: layer.id,
                  patch: { tracking: Math.round(val) },
                  recordHistory: commit,
                })
              }
            />
            <ScrubRow
              label="Leading"
              unit=""
              value={layer.text.typography.leading}
              step={0.05}
              min={0.6}
              max={3}
              disabled={layer.locked}
              onChange={(val, commit) =>
                dispatch({
                  type: 'UPDATE_TYPOGRAPHY',
                  layerId: layer.id,
                  patch: { leading: Math.round(val * 100) / 100 },
                  recordHistory: commit,
                })
              }
            />

            <div className="prop-row">
              <span className="prop-label">Color</span>
              <label className="prop-color-wrap">
                <input
                  type="color"
                  className="prop-color-input"
                  value={layer.text.typography.color}
                  onChange={(e) =>
                    dispatch({
                      type: 'UPDATE_TYPOGRAPHY',
                      layerId: layer.id,
                      patch: { color: e.target.value },
                      recordHistory: true,
                    })
                  }
                />
                <span className="mono prop-color-hex">{layer.text.typography.color}</span>
              </label>
            </div>

            <div className="prop-row">
              <span className="prop-label">Alignment</span>
              <div className="segmented-row align-seg">
                {(
                  [
                    { id: 'left', icon: <AlignLeft size={13} strokeWidth={1.5} /> },
                    { id: 'center', icon: <AlignCenter size={13} strokeWidth={1.5} /> },
                    { id: 'right', icon: <AlignRight size={13} strokeWidth={1.5} /> },
                  ] as const
                ).map((al) => (
                  <button
                    key={al.id}
                    type="button"
                    className={`seg-btn ${
                      layer.text!.typography.align === al.id ? 'is-active' : ''
                    }`}
                    onClick={() =>
                      dispatch({
                        type: 'UPDATE_TYPOGRAPHY',
                        layerId: layer.id,
                        patch: { align: al.id },
                        recordHistory: true,
                      })
                    }
                    aria-label={`Align ${al.id}`}
                  >
                    {al.icon}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="inspector-divider" />

          <div className="inspector-section">
            <div className="inspector-section-header">
              <span className="inspector-section-title">Animators</span>
              <button
                type="button"
                className="mini-icon-btn"
                title="Add Animator"
                onClick={() =>
                  dispatch({
                    type: 'ADD_TEXT_ANIMATOR',
                    layerId: layer.id,
                    animator: {
                      id: `anim_${Math.random().toString(36).slice(2, 8)}`,
                      name: `Animator ${layer.text!.animators.length + 1}`,
                      properties: {
                        positionY: [
                          createKeyframe(currentFrame, 18, 'bezier'),
                          createKeyframe(currentFrame + 14, 0, 'bezier'),
                        ],
                        opacity: [
                          createKeyframe(currentFrame, 0, 'bezier'),
                          createKeyframe(currentFrame + 14, 100, 'bezier'),
                        ],
                      },
                      rangeSelector: {
                        basedOn: 'characters',
                        start: [createKeyframe(currentFrame, 0, 'linear')],
                        end: [createKeyframe(currentFrame, 100, 'linear')],
                        offset: [createKeyframe(currentFrame, 0, 'linear')],
                        staggerFrames: 1,
                      },
                    },
                  })
                }
              >
                <Plus size={13} strokeWidth={1.5} className="ui-icon" />
              </button>
            </div>

            {layer.text.animators.length === 0 ? (
              <div className="muted-meta">Use Presets → Text or + above</div>
            ) : (
              layer.text.animators.map((anim) => (
                <div key={anim.id} className="animator-item">
                  <div className="prop-row">
                    <span className="prop-label">{anim.name}</span>
                    <button
                      type="button"
                      className="mini-icon-btn"
                      onClick={() =>
                        dispatch({
                          type: 'REMOVE_TEXT_ANIMATOR',
                          layerId: layer.id,
                          animatorId: anim.id,
                        })
                      }
                      title="Remove Animator"
                    >
                      <Trash2 size={12} strokeWidth={1.5} className="ui-icon" />
                    </button>
                  </div>
                  <div className="prop-row">
                    <span className="prop-label">By</span>
                    <select
                      className="prop-select"
                      value={anim.rangeSelector.basedOn}
                      onChange={(e) =>
                        dispatch({
                          type: 'UPDATE_TEXT_ANIMATOR',
                          layerId: layer.id,
                          animatorId: anim.id,
                          patch: {
                            rangeSelector: {
                              ...anim.rangeSelector,
                              basedOn: e.target.value as 'characters' | 'words' | 'lines',
                            },
                          },
                        })
                      }
                    >
                      <option value="characters">Characters</option>
                      <option value="words">Words</option>
                      <option value="lines">Lines</option>
                    </select>
                  </div>
                  <div className="prop-row">
                    <span className="prop-label">Reverse</span>
                    <button
                      type="button"
                      className={`seg-btn ${anim.reverse ? 'is-active' : ''}`}
                      onClick={() =>
                        dispatch({
                          type: 'UPDATE_TEXT_ANIMATOR',
                          layerId: layer.id,
                          animatorId: anim.id,
                          patch: { reverse: !anim.reverse },
                        })
                      }
                    >
                      {anim.reverse ? 'Reversed' : 'Normal'}
                    </button>
                  </div>
                  <ScrubRow
                    label="Stagger"
                    unit="f"
                    value={anim.rangeSelector.staggerFrames}
                    step={1}
                    min={0}
                    max={30}
                    onChange={(val, commit) => {
                      if (!commit) return;
                      dispatch({
                        type: 'UPDATE_TEXT_ANIMATOR',
                        layerId: layer.id,
                        animatorId: anim.id,
                        patch: {
                          rangeSelector: {
                            ...anim.rangeSelector,
                            staggerFrames: Math.round(val),
                          },
                        },
                      });
                    }}
                  />
                  {anim.properties.tracking?.length ? (() => {
                    const kfs = anim.properties.tracking!;
                    // the "open" keyframe is the highest value one; the engine uses 0.05 of tracking per unit
                    const open = kfs.reduce((a, b) => (Math.abs(b.value) > Math.abs(a.value) ? b : a));
                    return (
                      <ScrubRow
                        label="Letter spread"
                        unit=""
                        value={Math.round(open.value * 0.05)}
                        step={5}
                        min={-20}
                        max={1000}
                        onChange={(val, commit) => {
                          if (!commit) return;
                          dispatch({
                            type: 'UPDATE_TEXT_ANIMATOR',
                            layerId: layer.id,
                            animatorId: anim.id,
                            patch: {
                              properties: {
                                ...anim.properties,
                                tracking: kfs.map((k) => (k.id === open.id ? { ...k, value: val / 0.05 } : k)),
                              },
                            },
                          });
                        }}
                      />
                    );
                  })() : null}
                  {anim.options?.counter && (() => {
                    const c = anim.options!.counter!;
                    const setCounter = (patch: Partial<typeof c>) =>
                      dispatch({
                        type: 'UPDATE_TEXT_ANIMATOR',
                        layerId: layer.id,
                        animatorId: anim.id,
                        patch: { options: { ...anim.options, counter: { ...c, ...patch } } },
                      });
                    return (
                      <>
                        <ScrubRow
                          label="Start value"
                          unit=""
                          value={c.from}
                          step={1}
                          min={-1000000000}
                          max={1000000000}
                          onChange={(val, commit) => commit && setCounter({ from: val })}
                        />
                        <ScrubRow
                          label="End value"
                          unit=""
                          value={c.to}
                          step={10}
                          min={-1000000000}
                          max={1000000000}
                          onChange={(val, commit) => commit && setCounter({ to: val })}
                        />
                        <ScrubRow
                          label="Decimal places"
                          unit=""
                          value={c.decimals ?? 0}
                          step={1}
                          min={0}
                          max={6}
                          onChange={(val, commit) => commit && setCounter({ decimals: Math.round(val) })}
                        />
                        <div className="prop-row">
                          <span className="prop-label">Thousands separator</span>
                          <button
                            type="button"
                            className={`seg-btn ${c.thousands ? 'is-active' : ''}`}
                            onClick={() => setCounter({ thousands: !c.thousands })}
                          >
                            {c.thousands ? 'On' : 'Off'}
                          </button>
                        </div>
                      </>
                    );
                  })()}
                </div>
              ))
            )}
          </div>

          <div className="inspector-divider" />
        </>
      )}

      {(layer.kind === 'rounded-rect' ||
        layer.kind === 'circle' ||
        layer.kind === 'ring' ||
        layer.kind === 'pill') && (
        <>
          <div className="inspector-section">
            <div className="inspector-section-title">Appearance</div>
            {layer.kind !== 'ring' && <ShapeStyleSection layer={layer} dispatch={dispatch} part="fill" currentFrame={currentFrame} />}
            {layer.kind === 'ring' && (
              <div className="prop-row">
                <span className="prop-label">Border color</span>
                <label className="prop-color-wrap">
                  <input
                    type="color"
                    className="prop-color-input"
                    value={layer.stroke && layer.stroke.startsWith('#') ? layer.stroke : '#38BDF8'}
                    onChange={(e) =>
                      dispatch({
                        type: 'UPDATE_LAYER_APPEARANCE',
                        layerId: layer.id,
                        patch: { stroke: e.target.value },
                        recordHistory: true,
                      })
                    }
                  />
                  <span className="mono prop-color-hex">{layer.stroke || '#38BDF8'}</span>
                  <KfDiamond bind={kfBind(layer, 'stroke', currentFrame, dispatch)} disabled={layer.locked} label="Border color" />
                </label>
              </div>
            )}
            <ScrubRow
              label="Width"
              unit="px"
              value={layer.width ?? 240}
              step={1}
              min={1}
              max={20000}
              disabled={layer.locked}
              onChange={(val, commit) =>
                dispatch({
                  type: 'UPDATE_LAYER_APPEARANCE',
                  layerId: layer.id,
                  patch: { width: Math.max(1, Math.round(val)) },
                  recordHistory: commit,
                })
              }
              {...kfBind(layer, 'width', currentFrame, dispatch)}
            />
            <ScrubRow
              label="Height"
              unit="px"
              value={layer.height ?? 160}
              step={1}
              min={1}
              max={20000}
              disabled={layer.locked}
              onChange={(val, commit) =>
                dispatch({
                  type: 'UPDATE_LAYER_APPEARANCE',
                  layerId: layer.id,
                  patch: { height: Math.max(1, Math.round(val)) },
                  recordHistory: commit,
                })
              }
              {...kfBind(layer, 'height', currentFrame, dispatch)}
            />
            {layer.kind === 'rounded-rect' && (
              <ScrubRow
                label="Radius"
                unit="px"
                value={layer.cornerRadius ?? 20}
                step={1}
                min={0}
                max={300}
                disabled={layer.locked}
                onChange={(val, commit) =>
                  dispatch({
                    type: 'UPDATE_LAYER_APPEARANCE',
                    layerId: layer.id,
                    patch: { cornerRadius: Math.round(val) },
                    recordHistory: commit,
                  })
                }
                {...kfBind(layer, 'cornerRadius', currentFrame, dispatch)}
              />
            )}
            {layer.kind !== 'ring' && (
              <>
                <ScrubRow
                  label="Stroke"
                  unit="px"
                  value={layer.strokeWidth ?? 0}
                  step={1}
                  min={0}
                  max={200}
                  disabled={layer.locked}
                  onChange={(val, commit) =>
                    dispatch({
                      type: 'UPDATE_LAYER_APPEARANCE',
                      layerId: layer.id,
                      patch: { strokeWidth: Math.max(0, Math.round(val)), stroke: layer.stroke ?? '#FFFFFF' },
                      recordHistory: commit,
                    })
                  }
                />
                {(layer.strokeWidth ?? 0) > 0 && (
                  <div className="prop-row">
                    <span className="prop-label">Stroke color</span>
                    <label className="prop-color-wrap">
                      <input
                        type="color"
                        className="prop-color-input"
                        value={layer.stroke?.startsWith('#') ? layer.stroke : '#FFFFFF'}
                        onChange={(e) =>
                          dispatch({ type: 'UPDATE_LAYER_APPEARANCE', layerId: layer.id, patch: { stroke: e.target.value }, recordHistory: true })
                        }
                      />
                      <span className="mono prop-color-hex">{layer.stroke || '#FFFFFF'}</span>
                      <KfDiamond bind={kfBind(layer, 'stroke', currentFrame, dispatch)} disabled={layer.locked} label="Stroke color" />
                    </label>
                  </div>
                )}
              </>
            )}
          </div>
          <div className="inspector-divider" />
          {layer.kind !== 'ring' && (
            <>
              <div className="inspector-section">
                <div className="inspector-section-title">Effects</div>
                <ShapeStyleSection layer={layer} dispatch={dispatch} part="effects" currentFrame={currentFrame} />
              </div>
              <div className="inspector-divider" />
            </>
          )}
        </>
      )}

      {layer.kind === 'svg' && (layer.svgMarkup || layer.mediaUrl) && (
        <>
          <div className="inspector-section">
            <div className="inspector-section-title">Parts</div>
            <p className="inspector-hint">Each SVG shape becomes a layer you can color and animate.</p>
            <div className="btn-row">
              <button
                type="button"
                className="btn-ghost"
                disabled={layer.locked}
                onClick={() => separateSvg(layer, dispatch)}
              >
                Split into parts
              </button>
            </div>
          </div>
          <div className="inspector-divider" />
        </>
      )}

      {layer.kind === 'path' && (
        <>
          <VectorSection layer={layer} dispatch={dispatch} currentFrame={currentFrame} />
          <div className="inspector-divider" />
        </>
      )}

      {layer.kind !== 'audio' && !layer.isGroup && !isShapeKind(layer.kind) && (
        <>
          <LayerEffectsSection layer={layer} dispatch={dispatch} currentFrame={currentFrame} />
          <div className="inspector-divider" />
        </>
      )}

      {layer.kind !== 'audio' && !groupOf(layer, allLayers) && (
        <>
          <div className="inspector-section">
            <div className="inspector-section-title">Parenting</div>
            <div className="prop-row">
              <span className="prop-label">Parent</span>
              <select
                className="prop-select"
                value={layer.parentId ?? ''}
                disabled={layer.locked}
                onChange={(e) =>
                  dispatch({ type: 'SET_LAYER_PARENT', layerId: layer.id, parentId: e.target.value || null })
                }
              >
                <option value="">None</option>
                {allLayers
                  .filter((l) => {
                    if (l.id === layer.id || l.kind === 'audio') return false;
                    // does not offer descendants (avoids a cycle)
                    for (let p: Layer | undefined = l, n = 0; p && n < 100; p = allLayers.find((x) => x.id === p!.parentId), n++) {
                      if (p.parentId === layer.id) return false;
                    }
                    return true;
                  })
                  .map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
              </select>
            </div>
          </div>
          <div className="inspector-divider" />
        </>
      )}

      <div className="inspector-section">
        <div className="inspector-section-title">Time</div>
        <ScrubRow
          label="Start"
          unit="f"
          value={layer.startFrame}
          step={1}
          min={0}
          max={layer.endFrame - 4}
          disabled={layer.locked}
          onChange={(val, commit) =>
            dispatch({
              type: 'UPDATE_LAYER_RANGE',
              id: layer.id,
              startFrame: clamp(val, 0, layer.endFrame - 4),
              endFrame: layer.endFrame,
              recordHistory: commit,
            })
          }
        />
        <ScrubRow
          label="Duration"
          unit="f"
          value={layer.endFrame - layer.startFrame}
          step={1}
          min={4}
          max={totalFrames - layer.startFrame}
          disabled={layer.locked}
          onChange={(val, commit) =>
            dispatch({
              type: 'UPDATE_LAYER_RANGE',
              id: layer.id,
              startFrame: layer.startFrame,
              endFrame: clamp(layer.startFrame + val, layer.startFrame + 4, totalFrames),
              recordHistory: commit,
            })
          }
        />
      </div>
    </aside>
  );
};
