import React, { useMemo, useRef, useState } from 'react';
import type {
  AnimatableProp,
  GraphChannel,
  GraphMode,
  Keyframe,
  Layer,
} from '../types/motion';
import type { EditorAction } from '../state/editorReducer';
import {
  GRAPH_CHANNEL_META,
  bezierPointToEasingSide,
  clamp,
  evaluatePositionSpeedMagnitude,
  evaluateProperty,
  evaluateSpeedAtFrame,
  segmentToBezier,
} from '../engine/interpolation';

interface GraphEditorViewProps {
  layer: Layer | undefined;
  totalFrames: number;
  fps: number;
  currentFrame: number;
  graphMode: GraphMode;
  activeChannels: GraphChannel[];
  selectedKeyframeIds: string[];
  zoom: number;
  dispatch: React.Dispatch<EditorAction>;
}

const CHANNEL_ORDER: GraphChannel[] = ['position', 'scale', 'rotation', 'opacity'];

interface DragTooltip {
  x: number;
  y: number;
  speed: string;
  influence: string;
}

interface MarqueeBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const GraphEditorView: React.FC<GraphEditorViewProps> = ({
  layer,
  totalFrames,
  fps,
  currentFrame,
  graphMode,
  activeChannels,
  selectedKeyframeIds,
  zoom,
  dispatch,
}) => {
  const svgWrapRef = useRef<HTMLDivElement>(null);
  const [tooltip, setTooltip] = useState<DragTooltip | null>(null);
  const [marquee, setMarquee] = useState<MarqueeBox | null>(null);
  const selectedSet = new Set(selectedKeyframeIds);

  const width = Math.max(680, totalFrames * zoom + 140);
  const height = 210;
  const padTop = 20;
  const padBottom = 22;
  const plotH = height - padTop - padBottom;

  const visibleSeries = useMemo(() => {
    if (!layer) return [];
    return CHANNEL_ORDER.filter((ch) => activeChannels.includes(ch)).map((ch) => {
      const meta = GRAPH_CHANNEL_META[ch];
      const prop = meta.primaryProp;
      const kfs = layer.keyframes[prop] ?? [];
      return { ch, prop, meta, kfs };
    });
  }, [layer, activeChannels]);

  const sampleSpeed = (ch: GraphChannel, kfs: Keyframe[], f: number) => {
    if (!layer) return 0;
    if (ch === 'position') {
      return evaluatePositionSpeedMagnitude(layer, f, fps);
    }
    return evaluateSpeedAtFrame(kfs, f, fps);
  };

  const { minY, maxY } = useMemo(() => {
    let min = Infinity;
    let max = -Infinity;
    if (!layer) return { minY: 0, maxY: 100 };

    visibleSeries.forEach(({ ch, prop, kfs }) => {
      if (kfs.length === 0) return;
      for (let f = 0; f <= totalFrames; f += 1) {
        const v =
          graphMode === 'value'
            ? evaluateProperty(kfs, layer.base[prop], f, fps)
            : sampleSpeed(ch, kfs, f);
        if (v < min) min = v;
        if (v > max) max = v;
      }
      if (graphMode === 'value') {
        kfs.forEach((k) => {
          if (k.value < min) min = k.value;
          if (k.value > max) max = k.value;
        });
      } else {
        kfs.forEach((k) => {
          if (k.easing.in.speed < min) min = k.easing.in.speed;
          if (k.easing.in.speed > max) max = k.easing.in.speed;
          if (k.easing.out.speed < min) min = k.easing.out.speed;
          if (k.easing.out.speed > max) max = k.easing.out.speed;
        });
      }
    });

    if (!Number.isFinite(min) || !Number.isFinite(max)) {
      return { minY: 0, maxY: 100 };
    }
    if (graphMode === 'speed' && min >= 0) {
      min = 0;
    }
    if (Math.abs(max - min) < 10) {
      return { minY: graphMode === 'speed' && min === 0 ? 0 : min - 25, maxY: max + 25 };
    }
    const margin = (max - min) * 0.16;
    return {
      minY: graphMode === 'speed' && min === 0 ? 0 : min - margin,
      maxY: max + margin,
    };
  }, [visibleSeries, layer, graphMode, totalFrames, fps]);

  const xOf = (frame: number) => 16 + frame * zoom;
  const yOf = (val: number) => {
    const t = (val - minY) / Math.max(1e-4, maxY - minY);
    return padTop + plotH * (1 - t);
  };
  const valOfY = (y: number) => {
    const t = 1 - (y - padTop) / Math.max(1, plotH);
    return minY + t * (maxY - minY);
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      dispatch({ type: 'SET_TIMELINE_ZOOM', zoom: zoom * (e.deltaY > 0 ? 0.88 : 1.12) });
    }
  };

  const startHandleDrag = (
    e: React.MouseEvent,
    layerId: string,
    prop: AnimatableProp,
    k0: Keyframe,
    k1: Keyframe,
    which: 'out' | 'in',
  ) => {
    e.stopPropagation();
    const targetKf = which === 'out' ? k0 : k1;
    const x0 = xOf(k0.frame);
    const x1 = xOf(k1.frame);
    const y0 = yOf(k0.value);
    const y1 = yOf(k1.value);

    const grabX = e.clientX;
    const grabY = e.clientY;
    const updateHandle = (ev: MouseEvent, commit: boolean) => {
      const wrap = svgWrapRef.current;
      if (!wrap) return;
      const rect = wrap.getBoundingClientRect();
      // Shift locks the dominant axis: only influence (horizontal) or only value/speed (vertical)
      let cx = ev.clientX;
      let cy = ev.clientY;
      if (ev.shiftKey) {
        if (Math.abs(cx - grabX) >= Math.abs(cy - grabY)) cy = grabY;
        else cx = grabX;
      }
      const px = cx - rect.left + wrap.scrollLeft;
      const py = cy - rect.top;

      let speedVal: number;
      let influenceVal: number;

      if (graphMode === 'speed') {
        // Horizontal drag changes influence (handles may cross, like in AE); vertical drag changes speed
        const spanPx = Math.max(8, x1 - x0);
        if (which === 'out') {
          influenceVal = clamp(((px - x0) / spanPx) * 100, 1, 99);
        } else {
          influenceVal = clamp(((x1 - px) / spanPx) * 100, 1, 99);
        }
        speedVal = Math.round(valOfY(py) * 100) / 100;
        if (prop === 'positionX' && speedVal < 0) speedVal = 0;
      } else {
        const nx = clamp((px - x0) / Math.max(8, x1 - x0), 0.04, 0.96);
        const ny =
          Math.abs(y1 - y0) > 4
            ? clamp((py - y0) / (y1 - y0), -0.35, 1.35)
            : which === 'out'
              ? 0
              : 1;
        const sideData = bezierPointToEasingSide(k0, k1, which, nx, ny, fps);
        speedVal = sideData.speed;
        influenceVal = sideData.influence;
      }

      dispatch({
        type: 'UPDATE_KEYFRAME_EASING_SIDE',
        layerId,
        prop,
        keyframeId: targetKf.id,
        side: which,
        easingType: 'bezier',
        speed: speedVal,
        influence: Math.round(influenceVal * 100) / 100,
        recordHistory: commit,
      });

      const unit =
        prop === 'rotation'
          ? '°/s'
          : prop === 'opacity' || prop.startsWith('scale')
            ? '%/s'
            : 'px/s';

      setTooltip({
        x: ev.clientX - rect.left,
        y: ev.clientY - rect.top - 14,
        speed: `${Math.round(Math.abs(speedVal))} ${unit}`,
        influence: `${Math.round(influenceVal)}%`,
      });
    };

    const onMove = (ev: MouseEvent) => updateHandle(ev, false);
    const onUp = (ev: MouseEvent) => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      updateHandle(ev, true);
      setTooltip(null);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const startKeyframePointDrag = (
    e: React.MouseEvent,
    layerId: string,
    prop: AnimatableProp,
    kf: Keyframe,
  ) => {
    e.stopPropagation();
    if (e.ctrlKey || e.metaKey) {
      dispatch({ type: 'SELECT_KEYFRAMES', ids: [kf.id] });
      dispatch({ type: 'APPLY_KEYFRAME_EASING', ids: [kf.id], mode: 'toggle-linear' });
      return;
    }

    if (e.shiftKey) {
      dispatch({ type: 'SELECT_KEYFRAMES', ids: [kf.id], toggle: true });
      return;
    }

    dispatch({ type: 'SELECT_KEYFRAMES', ids: [kf.id] });
    const startX = e.clientX;
    const startY = e.clientY;
    const origFrame = kf.frame;
    const origVal = kf.value;
    const startPxY = yOf(origVal);

    // Shift locks the dominant axis (time only or value only)
    const compute = (ev: MouseEvent) => {
      let dxPx = ev.clientX - startX;
      let dyPx = ev.clientY - startY;
      if (ev.shiftKey) {
        if (Math.abs(dxPx) >= Math.abs(dyPx)) dyPx = 0;
        else dxPx = 0;
      }
      const df = Math.round(dxPx / zoom);
      const nextVal = graphMode === 'value' ? valOfY(startPxY + dyPx) : origVal;
      return { df, nextVal };
    };
    const onMove = (ev: MouseEvent) => {
      const { df, nextVal } = compute(ev);
      dispatch({
        type: 'UPDATE_KEYFRAME_VALUE',
        layerId,
        prop,
        keyframeId: kf.id,
        frame: origFrame + df,
        value: nextVal,
        recordHistory: false,
      });
    };
    const onUp = (ev: MouseEvent) => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      const { df, nextVal } = compute(ev);
      dispatch({
        type: 'UPDATE_KEYFRAME_VALUE',
        layerId,
        prop,
        keyframeId: kf.id,
        frame: origFrame + df,
        value: nextVal,
        recordHistory: true,
      });
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const getKeyframeDisplayY = (ch: GraphChannel, prop: AnimatableProp, kf: Keyframe) => {
    if (graphMode === 'value') return yOf(kf.value);
    const s =
      ch === 'position'
        ? Math.max(0, kf.easing.out.speed)
        : kf.easing.out.type === 'linear'
          ? sampleSpeed(ch, layer?.keyframes[prop] ?? [], kf.frame)
          : kf.easing.out.speed;
    return yOf(s);
  };

  const handleCanvasMouseDown = (e: React.MouseEvent) => {
    const wrap = svgWrapRef.current;
    if (!wrap) return;
    const rect = wrap.getBoundingClientRect();
    const startX = e.clientX - rect.left + wrap.scrollLeft;
    const startY = e.clientY - rect.top;

    if (startY <= 20) {
      const update = (cx: number) => {
        const r = wrap.getBoundingClientRect();
        const x = cx - r.left + wrap.scrollLeft - 16;
        dispatch({ type: 'SET_FRAME', frame: clamp(Math.round(x / zoom), 0, totalFrames) });
      };
      update(e.clientX);
      const onMove = (ev: MouseEvent) => update(ev.clientX);
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
      return;
    }

    const shiftKeep = e.shiftKey ? [...selectedKeyframeIds] : [];
    const nodePositions: Array<{ id: string; x: number; y: number }> = [];
    if (layer) {
      visibleSeries.forEach(({ ch, prop, kfs }) => {
        kfs.forEach((kf) => {
          nodePositions.push({
            id: kf.id,
            x: xOf(kf.frame),
            y: getKeyframeDisplayY(ch, prop, kf),
          });
        });
      });
    }

    let dragging = false;
    const onMove = (ev: MouseEvent) => {
      const curX = ev.clientX - rect.left + wrap.scrollLeft;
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

      const insideIds = nodePositions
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

  return (
    <div className="graph-root" onWheel={handleWheel}>
      <div className="graph-sidebar">
        <div className="graph-sidebar-title">Properties</div>
        {CHANNEL_ORDER.map((ch) => {
          const meta = GRAPH_CHANNEL_META[ch];
          const active = activeChannels.includes(ch);
          const kfs = layer?.keyframes[meta.primaryProp] ?? [];
          return (
            <div
              key={ch}
              className={`graph-channel-btn ${active ? 'is-active' : ''}`}
            >
              <button
                type="button"
                className="graph-channel-dot-btn"
                onClick={() => dispatch({ type: 'TOGGLE_GRAPH_CHANNEL', channel: ch })}
                title={active ? `Hide ${meta.label}` : `Show ${meta.label}`}
                aria-label={`Toggle curve ${meta.label}`}
              >
                <span
                  className="graph-channel-dot"
                  style={{ backgroundColor: meta.color, opacity: active ? 1 : 0.35 }}
                />
              </button>
              <button
                type="button"
                className="graph-channel-label"
                onClick={(e) => {
                  if (e.altKey) {
                    dispatch({ type: 'ISOLATE_GRAPH_CHANNEL', channel: ch });
                    return;
                  }
                  const ids = kfs.map((k) => k.id);
                  dispatch({
                    type: 'SELECT_KEYFRAMES',
                    ids,
                    append: e.shiftKey,
                  });
                }}
                onDoubleClick={() => dispatch({ type: 'ISOLATE_GRAPH_CHANNEL', channel: ch })}
                title={`Click to select keyframes · Double click to isolate ${meta.label}`}
              >
                {meta.label}
              </button>
              <span className="graph-channel-count tabular">{kfs.length}</span>
            </div>
          );
        })}
      </div>

      <div className="graph-canvas-wrap" ref={svgWrapRef} onMouseDown={handleCanvasMouseDown}>
        <svg width={width} height={height} className="graph-svg">
          {[0, 0.25, 0.5, 0.75, 1].map((t) => {
            const y = padTop + plotH * t;
            return (
              <line
                key={t}
                x1={0}
                y1={y}
                x2={width}
                y2={y}
                stroke={t === 0.5 ? 'var(--grid-line-major)' : 'var(--grid-line)'}
                strokeWidth="1"
              />
            );
          })}

          {Array.from({ length: Math.floor(totalFrames / 15) + 1 }).map((_, idx) => {
            const f = idx * 15;
            const x = xOf(f);
            return (
              <g key={f}>
                <line
                  x1={x}
                  y1={0}
                  x2={x}
                  y2={height}
                  stroke={f % Math.round(fps) === 0 ? 'var(--grid-line-major)' : 'var(--grid-line)'}
                  strokeWidth="1"
                />
                <text x={x + 4} y={13} className="graph-axis-text mono">
                  {f}f
                </text>
              </g>
            );
          })}

          <line
            x1={xOf(currentFrame)}
            y1={0}
            x2={xOf(currentFrame)}
            y2={height}
            stroke="var(--text-tertiary)"
            strokeWidth="1"
          />

          {layer &&
            visibleSeries.map(({ ch, prop, meta, kfs }) => {
              if (kfs.length < 2) return null;

              const pathParts: string[] = [];
              for (let f = kfs[0].frame; f <= kfs[kfs.length - 1].frame; f += 1) {
                const val =
                  graphMode === 'value'
                    ? evaluateProperty(kfs, layer.base[prop], f, fps)
                    : sampleSpeed(ch, kfs, f);
                const x = xOf(f);
                const y = yOf(val);
                pathParts.push(`${f === kfs[0].frame ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
              }

              return (
                <g key={prop}>
                  <path
                    d={pathParts.join(' ')}
                    fill="none"
                    stroke={meta.color}
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  />

                  {/* Handles: focus prominently on selected keyframes (or all if none selected) */}
                  {kfs.slice(0, -1).map((k0, i) => {
                    const k1 = kfs[i + 1];
                    if (k0.easing.out.type === 'hold') return null;

                    const hasSelection = selectedSet.size > 0;
                    const k0Sel = selectedSet.has(k0.id);
                    const k1Sel = selectedSet.has(k1.id);
                    if (hasSelection && !k0Sel && !k1Sel) return null;

                    const showOut = !hasSelection || k0Sel;
                    const showIn = !hasSelection || k1Sel;

                    const x0 = xOf(k0.frame);
                    const x1 = xOf(k1.frame);

                    let hxOut: number;
                    let hyOut: number;
                    let hxIn: number;
                    let hyIn: number;
                    let anchorY0: number;
                    let anchorY1: number;

                    if (graphMode === 'value') {
                      anchorY0 = yOf(k0.value);
                      anchorY1 = yOf(k1.value);
                      const bez = segmentToBezier(k0, k1, fps, kfs[i - 1], kfs[i + 2]);
                      hxOut = x0 + (x1 - x0) * bez.x1;
                      hyOut = yOf(bez.p1Val);
                      hxIn = x0 + (x1 - x0) * bez.x2;
                      hyIn = yOf(bez.p2Val);
                    } else {
                      const dt = Math.max(1 / fps, (k1.frame - k0.frame) / fps);
                      const avgSp = (k1.value - k0.value) / dt;
                      const outSp =
                        k0.easing.out.type === 'linear' ? avgSp : k0.easing.out.speed;
                      const inSp =
                        k1.easing.in.type === 'linear' ? avgSp : k1.easing.in.speed;
                      anchorY0 = yOf(ch === 'position' ? Math.abs(outSp) : outSp);
                      anchorY1 = yOf(ch === 'position' ? Math.abs(inSp) : inSp);
                      const outInf = k0.easing.out.influence / 100;
                      const inInf = k1.easing.in.influence / 100;
                      hxOut = x0 + (x1 - x0) * outInf;
                      hyOut = anchorY0;
                      hxIn = x1 - (x1 - x0) * inInf;
                      hyIn = anchorY1;
                    }

                    return (
                      <g key={`${k0.id}_handles`}>
                        {showOut && (
                          <>
                            <line
                              x1={x0}
                              y1={anchorY0}
                              x2={hxOut}
                              y2={hyOut}
                              stroke={k0Sel ? 'var(--accent)' : meta.color}
                              strokeOpacity={k0Sel ? 0.95 : 0.6}
                              strokeWidth={k0Sel ? 1.8 : 1.1}
                            />
                            <circle
                              cx={hxOut}
                              cy={hyOut}
                              r={k0Sel ? 4.8 : 3.8}
                              fill="var(--surface-graph)"
                              stroke={k0Sel ? 'var(--accent)' : meta.color}
                              strokeWidth={k0Sel ? 2 : 1.5}
                              className="graph-handle"
                              data-handle="out"
                              onMouseDown={(e) =>
                                startHandleDrag(e, layer.id, prop, k0, k1, 'out')
                              }
                            />
                          </>
                        )}

                        {showIn && (
                          <>
                            <line
                              x1={x1}
                              y1={anchorY1}
                              x2={hxIn}
                              y2={hyIn}
                              stroke={k1Sel ? 'var(--accent)' : meta.color}
                              strokeOpacity={k1Sel ? 0.95 : 0.6}
                              strokeWidth={k1Sel ? 1.8 : 1.1}
                            />
                            <circle
                              cx={hxIn}
                              cy={hyIn}
                              r={k1Sel ? 4.8 : 3.8}
                              fill="var(--surface-graph)"
                              stroke={k1Sel ? 'var(--accent)' : meta.color}
                              strokeWidth={k1Sel ? 2 : 1.5}
                              className="graph-handle"
                              data-handle="in"
                              onMouseDown={(e) =>
                                startHandleDrag(e, layer.id, prop, k0, k1, 'in')
                              }
                            />
                          </>
                        )}
                      </g>
                    );
                  })}

                  {/* Keyframe nodes in BOTH Value and Speed modes */}
                  {kfs.map((kf) => {
                    const cx = xOf(kf.frame);
                    const cy = getKeyframeDisplayY(ch, prop, kf);
                    const isSel = selectedSet.has(kf.id);
                    return (
                      <circle
                        key={kf.id}
                        cx={cx}
                        cy={cy}
                        r={isSel ? 4.5 : 3.5}
                        fill={isSel ? 'var(--accent)' : meta.color}
                        stroke="var(--surface-graph)"
                        strokeWidth="1.2"
                        className="graph-kf-node"
                        onMouseDown={(e) =>
                          startKeyframePointDrag(e, layer.id, prop, kf)
                        }
                      />
                    );
                  })}
                </g>
              );
            })}
        </svg>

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
          className="graph-mode-segmented"
          onMouseDown={(e) => e.stopPropagation()}
          role="group"
          aria-label="Graph mode"
        >
          <button
            type="button"
            className={`graph-seg-btn ${graphMode === 'speed' ? 'is-active' : ''}`}
            onClick={() => dispatch({ type: 'SET_GRAPH_MODE', mode: 'speed' })}
          >
            Speed
          </button>
          <button
            type="button"
            className={`graph-seg-btn ${graphMode === 'value' ? 'is-active' : ''}`}
            onClick={() => dispatch({ type: 'SET_GRAPH_MODE', mode: 'value' })}
          >
            Value
          </button>
        </div>

        {tooltip && (
          <div
            className="graph-tooltip mono"
            style={{ left: tooltip.x, top: Math.max(8, tooltip.y) }}
          >
            Speed {tooltip.speed} · Influence {tooltip.influence}
          </div>
        )}
      </div>
    </div>
  );
};
