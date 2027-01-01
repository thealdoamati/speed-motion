/** Property panel: fill, stroke, shadow and clipping of shapes. */
import React from 'react';
import { Eye, EyeOff, X } from 'lucide-react';
import type { FluidConfig, GlassConfig, GradientStop, Layer, LayerEffect, Paint } from '../../types/motion';
import {
  EFFECT_TYPES,
  GLASS_VARIANTS,
  GRADIENT_TYPES,
  defaultEffect,
  defaultGlass,
  defaultStops,
  resolveEffects,
  resolvePaint,
  rgba,
} from '../../engine/shapeStyle';
import { FLUID_PALETTES, defaultFluid } from '../../engine/fluid';
import type { EditorAction } from '../../state/editorReducer';
import { hex6, kfBind, KfDiamond, ScrubRow } from './controls';
import { BlurEffectCard } from './effects';

export const ShapeStyleSection: React.FC<{
  layer: Layer;
  dispatch: React.Dispatch<EditorAction>;
  part: 'fill' | 'effects';
  currentFrame: number;
}> = ({ layer, dispatch, part, currentFrame }) => {
  const kf = (path: string) => kfBind(layer, path, currentFrame, dispatch);
  const paint = resolvePaint(layer);
  const effects = resolveEffects(layer);
  const mode =
    paint.type === 'solid' || paint.type === 'glass' || paint.type === 'fluid' ? paint.type : 'gradient';
  const fluid = paint.fluid ?? defaultFluid();
  const patch = (p: Partial<Layer>, commit = true) =>
    dispatch({ type: 'UPDATE_LAYER_APPEARANCE', layerId: layer.id, patch: p, recordHistory: commit });
  const setPaint = (next: Partial<Paint>, commit = true) => patch({ paint: { ...paint, ...next } }, commit);
  const glass = paint.glass ?? defaultGlass();
  const setGlass = (g: Partial<GlassConfig>, commit = true) =>
    setPaint({ type: 'glass', glass: { ...glass, ...g } }, commit);
  const setFluid = (f: Partial<FluidConfig>, commit = true) => setPaint({ fluid: { ...fluid, ...f } }, commit);
  const setEffects = (list: LayerEffect[], commit = true) => patch({ effects: list }, commit);
  const setEffect = (id: string, e: Partial<LayerEffect>, commit = true) =>
    setEffects(effects.map((x) => (x.id === id ? { ...x, ...e } : x)), commit);
  const stops = paint.stops.length >= 2 ? paint.stops : defaultStops(layer);
  const setStop = (i: number, s: Partial<GradientStop>, commit = true) =>
    setPaint({ stops: stops.map((x, k) => (k === i ? { ...x, ...s } : x)) }, commit);
  const gradientCss = `linear-gradient(90deg, ${[...stops]
    .sort((a, b) => a.pos - b.pos)
    .map((s) => `${rgba(s.color, s.opacity ?? 100)} ${Math.round(s.pos * 100)}%`)
    .join(', ')})`;
  const locked = layer.locked;

  const colorRow = (label: string, value: string, onChange: (v: string) => void, path?: string) => (
    <div className="prop-row">
      <span className="prop-label">{label}</span>
      <label className="prop-color-wrap">
        <input
          type="color"
          className="prop-color-input"
          value={hex6(value)}
          disabled={locked}
          onChange={(e) => onChange(e.target.value)}
        />
        <span className="mono prop-color-hex">{value}</span>
        {path && <KfDiamond bind={kf(path)} disabled={locked} label={label} />}
      </label>
    </div>
  );

  return part === 'fill' ? (
    <>
      <div className="prop-row fill-row">
        <span className="prop-label">Fill</span>
        <div className="seg-group">
          {(
            [
              ['solid', 'Color'],
              ['gradient', 'Gradient'],
              ['fluid', 'Fluid'],
              ['glass', 'Glass'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`seg-btn ${mode === id ? 'is-active' : ''}`}
              disabled={locked}
              onClick={() => {
                if (id === mode) return;
                if (id === 'solid') setPaint({ type: 'solid' });
                else if (id === 'gradient')
                  setPaint({ type: 'linear', stops });
                else if (id === 'fluid')
                  setPaint({ type: 'fluid', stops: mode === 'gradient' ? stops : FLUID_PALETTES[0].stops, fluid });
                else setPaint({ type: 'glass', glass });
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {mode === 'solid' && colorRow('Color', layer.fill, (v) => patch({ fill: v }), 'fill')}

      {mode === 'gradient' && (
        <>
          <div className="prop-row">
            <span className="prop-label">Type</span>
            <select
              className="prop-select"
              value={paint.type}
              disabled={locked}
              onChange={(e) => setPaint({ type: e.target.value as Paint['type'], stops })}
            >
              {GRADIENT_TYPES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          <div className="gradient-bar" style={{ background: gradientCss }} />
          {stops.map((s, i) => (
            <div className="gradient-stop" key={i}>
              <input
                type="color"
                className="prop-color-input"
                value={hex6(s.color)}
                disabled={locked}
                onChange={(e) => setStop(i, { color: e.target.value })}
              />
              <KfDiamond bind={kf(`paint.stop.${i}.color`)} disabled={locked} label="Stop color" />
              <ScrubRow
                label="Pos"
                unit="%"
                value={Math.round(s.pos * 100)}
                step={1}
                min={0}
                max={100}
                disabled={locked}
                onChange={(v, c) => setStop(i, { pos: v / 100 }, c)}
                {...kf(`paint.stop.${i}.pos`)}
              />
              <ScrubRow
                label="Opac"
                unit="%"
                value={s.opacity ?? 100}
                step={1}
                min={0}
                max={100}
                disabled={locked}
                onChange={(v, c) => setStop(i, { opacity: v }, c)}
                {...kf(`paint.stop.${i}.opacity`)}
              />
              <button
                type="button"
                className="icon-btn"
                title="Remove stop"
                disabled={locked || stops.length <= 2}
                onClick={() => setPaint({ stops: stops.filter((_, k) => k !== i) })}
              >
                <X size={13} strokeWidth={1.5} className="ui-icon" />
              </button>
            </div>
          ))}
          <div className="btn-row">
            <button
              type="button"
              className="btn-ghost"
              disabled={locked}
              onClick={() => {
                const sorted = [...stops].sort((a, b) => a.pos - b.pos);
                const last = sorted[sorted.length - 1];
                const prev = sorted[sorted.length - 2];
                setPaint({
                  stops: [...stops, { pos: (last.pos + prev.pos) / 2, color: last.color, opacity: last.opacity ?? 100 }],
                });
              }}
            >
              + Stop
            </button>
          </div>
          {(paint.type === 'linear' || paint.type === 'angular') && (
            <ScrubRow
              label="Angle"
              unit="°"
              value={Math.round(paint.angle)}
              step={1}
              min={-360}
              max={360}
              disabled={locked}
              onChange={(v, c) => setPaint({ angle: v }, c)}
              {...kf('paint.angle')}
            />
          )}
          {paint.type !== 'linear' && (
            <>
              <ScrubRow
                label="Center X"
                unit="%"
                value={Math.round(paint.cx * 100)}
                step={1}
                min={-100}
                max={200}
                disabled={locked}
                onChange={(v, c) => setPaint({ cx: v / 100 }, c)}
                {...kf('paint.cx')}
              />
              <ScrubRow
                label="Center Y"
                unit="%"
                value={Math.round(paint.cy * 100)}
                step={1}
                min={-100}
                max={200}
                disabled={locked}
                onChange={(v, c) => setPaint({ cy: v / 100 }, c)}
                {...kf('paint.cy')}
              />
            </>
          )}
        </>
      )}

      {mode === 'fluid' && (
        <>
          <div className="prop-row">
            <span className="prop-label">Palette</span>
            <div className="fluid-palettes">
              {FLUID_PALETTES.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="fluid-swatch"
                  title={p.label}
                  aria-label={`Palette ${p.label}`}
                  disabled={locked}
                  style={{ background: `linear-gradient(135deg, ${p.stops.map((s) => s.color).join(', ')})` }}
                  onClick={() => setPaint({ stops: p.stops })}
                />
              ))}
            </div>
          </div>
          <div className="prop-row">
            <span className="prop-label">Colors</span>
            <div className="fluid-colors">
              {stops.map((s, i) => (
                <input
                  key={i}
                  type="color"
                  className="prop-color-input"
                  aria-label={`Color ${i + 1}`}
                  value={hex6(s.color)}
                  disabled={locked}
                  onChange={(e) => setStop(i, { color: e.target.value })}
                />
              ))}
            </div>
          </div>
          <ScrubRow label="Speed" unit="%" value={fluid.speed} step={1} min={0} max={100} disabled={locked} onChange={(v, c) => setFluid({ speed: v }, c)} />
          <ScrubRow label="Blobs" unit="%" value={fluid.scale} step={1} min={20} max={300} disabled={locked} onChange={(v, c) => setFluid({ scale: v }, c)} />
          <ScrubRow label="Trail" unit="%" value={fluid.stretch} step={1} min={0} max={100} disabled={locked} onChange={(v, c) => setFluid({ stretch: v }, c)} />
          <ScrubRow label="Direction" unit="°" value={Math.round(paint.angle)} step={1} min={-360} max={360} disabled={locked} onChange={(v, c) => setPaint({ angle: v }, c)} {...kf('paint.angle')} />
          <div className="btn-row">
            <button type="button" className="btn-ghost" disabled={locked} onClick={() => setFluid({ seed: fluid.seed + 1 })}>
              Another shape
            </button>
          </div>
        </>
      )}

      {mode === 'glass' && (
        <>
          <div className="prop-row">
            <span className="prop-label">Style</span>
            <select
              className="prop-select"
              value={glass.variant}
              disabled={locked}
              onChange={(e) => setGlass(defaultGlass(e.target.value as GlassConfig['variant']))}
            >
              {GLASS_VARIANTS.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>
          <div className="sub-title">Background behind the glass</div>
          <ScrubRow label="Refraction" unit="%" value={glass.refraction} step={1} min={0} max={100} disabled={locked} onChange={(v, c) => setGlass({ refraction: v }, c)} {...kf('glass.refraction')} />
          <ScrubRow label="Blur" unit="px" value={glass.blur} step={1} min={0} max={80} disabled={locked} onChange={(v, c) => setGlass({ blur: v }, c)} {...kf('glass.blur')} />
          <ScrubRow label="Saturation" unit="%" value={glass.saturation} step={1} min={0} max={300} disabled={locked} onChange={(v, c) => setGlass({ saturation: v }, c)} {...kf('glass.saturation')} />
          <div className="sub-title">Glass appearance</div>
          <ScrubRow label="Rim light" unit="%" value={glass.rim} step={1} min={0} max={100} disabled={locked} onChange={(v, c) => setGlass({ rim: v }, c)} {...kf('glass.rim')} />
          <ScrubRow label="Halo" unit="%" value={glass.glow} step={1} min={0} max={100} disabled={locked} onChange={(v, c) => setGlass({ glow: v }, c)} {...kf('glass.glow')} />
          <ScrubRow label="Lens thickness" unit="%" value={glass.depth} step={1} min={0} max={100} disabled={locked} onChange={(v, c) => setGlass({ depth: v }, c)} {...kf('glass.depth')} />
          <ScrubRow label="Shadow" unit="%" value={glass.shadow} step={1} min={0} max={100} disabled={locked} onChange={(v, c) => setGlass({ shadow: v }, c)} {...kf('glass.shadow')} />
          {colorRow('Tint', glass.tint, (v) => setGlass({ tint: v }), 'glass.tint')}
          <ScrubRow label="Tint strength" unit="%" value={glass.tintOpacity} step={1} min={0} max={100} disabled={locked} onChange={(v, c) => setGlass({ tintOpacity: v }, c)} {...kf('glass.tintOpacity')} />
        </>
      )}

    </>
  ) : (
    <>
      <BlurEffectCard layer={layer} dispatch={dispatch} currentFrame={currentFrame} />
      {effects.map((e) => {
        const isShadow = e.type === 'dropShadow' || e.type === 'innerShadow';
        return (
          <div className="effect-card" key={e.id}>
            <div className="effect-head">
              <button
                type="button"
                className={`mini-icon-btn ${!e.enabled ? 'is-flagged' : ''}`}
                disabled={locked}
                title={e.enabled ? 'Disable effect' : 'Enable effect'}
                onClick={() => setEffect(e.id, { enabled: !e.enabled })}
              >
                {e.enabled ? (
                  <Eye size={13} strokeWidth={1.5} className="ui-icon" />
                ) : (
                  <EyeOff size={13} strokeWidth={1.5} className="ui-icon" />
                )}
              </button>
              <span className={`effect-name ${e.enabled ? '' : 'is-off'}`}>
                {EFFECT_TYPES.find((t) => t.id === e.type)?.label}
              </span>
              <button
                type="button"
                className="mini-icon-btn"
                title="Remove effect"
                disabled={locked}
                onClick={() => setEffects(effects.filter((x) => x.id !== e.id))}
              >
                <X size={13} strokeWidth={1.5} className="ui-icon" />
              </button>
            </div>
            {colorRow('Color', e.color, (v) => setEffect(e.id, { color: v }), `effect.${e.id}.color`)}
            <ScrubRow label="Opacity" unit="%" value={e.opacity} step={1} min={0} max={100} disabled={locked} onChange={(v, c) => setEffect(e.id, { opacity: v }, c)} {...kf(`effect.${e.id}.opacity`)} />
            {isShadow && (
              <>
                <ScrubRow label="X" unit="px" value={e.x} step={1} min={-300} max={300} disabled={locked} onChange={(v, c) => setEffect(e.id, { x: v }, c)} {...kf(`effect.${e.id}.x`)} />
                <ScrubRow label="Y" unit="px" value={e.y} step={1} min={-300} max={300} disabled={locked} onChange={(v, c) => setEffect(e.id, { y: v }, c)} {...kf(`effect.${e.id}.y`)} />
              </>
            )}
            <ScrubRow label="Blur" unit="px" value={e.blur} step={1} min={0} max={300} disabled={locked} onChange={(v, c) => setEffect(e.id, { blur: v }, c)} {...kf(`effect.${e.id}.blur`)} />
            <ScrubRow label="Spread" unit="px" value={e.spread} step={1} min={-100} max={200} disabled={locked} onChange={(v, c) => setEffect(e.id, { spread: v }, c)} {...kf(`effect.${e.id}.spread`)} />
          </div>
        );
      })}
      <div className="btn-row">
        <select
          className="btn-ghost"
          value=""
          disabled={locked}
          onChange={(ev) => {
            if (ev.target.value === 'blur') {
              dispatch({ type: 'SET_LAYER_BLUR_EFFECT', layerId: layer.id, enabled: true });
              return;
            }
            const type = ev.target.value as LayerEffect['type'];
            if (!type) return;
            setEffects([
              ...effects,
              defaultEffect(type, `fx_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`),
            ]);
          }}
        >
          <option value="">+ Add effect…</option>
          {layer.blur === undefined && <option value="blur">Gaussian Blur</option>}
          {EFFECT_TYPES.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
      </div>
    </>
  );
};
