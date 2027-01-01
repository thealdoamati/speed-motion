/** Property panel: layer effects. */
import React from 'react';
import { X } from 'lucide-react';
import type { Layer } from '../../types/motion';
import type { EditorAction } from '../../state/editorReducer';
import { kfBind, ScrubRow } from './controls';

/** Fill (color / Figma style gradient / liquid glass) + layer effects. */
/** "Gaussian Blur" effect (`layer.blur` property, animatable; independent of presets). */
export const BlurEffectCard: React.FC<{ layer: Layer; dispatch: React.Dispatch<EditorAction>; currentFrame: number }> = ({
  layer,
  dispatch,
  currentFrame,
}) => {
  if (layer.blur === undefined) return null;
  const locked = layer.locked;
  return (
    <div className="effect-card">
      <div className="effect-head">
        <span className="effect-name">Gaussian Blur</span>
        <button
          type="button"
          className="mini-icon-btn"
          title="Remove effect"
          disabled={locked}
          onClick={() => dispatch({ type: 'SET_LAYER_BLUR_EFFECT', layerId: layer.id, enabled: false })}
        >
          <X size={13} strokeWidth={1.5} className="ui-icon" />
        </button>
      </div>
      <ScrubRow
        label="Blur"
        unit="px"
        value={layer.blur}
        step={0.5}
        min={0}
        max={500}
        disabled={locked}
        onChange={(val, commit) =>
          dispatch({
            type: 'UPDATE_LAYER_APPEARANCE',
            layerId: layer.id,
            patch: { blur: Math.max(0, Math.round(val * 10) / 10) },
            recordHistory: commit,
          })
        }
        {...kfBind(layer, 'blur', currentFrame, dispatch)}
      />
    </div>
  );
};

/** Effects of non shape layers (text, image, SVG…): today only Gaussian Blur. */
export const LayerEffectsSection: React.FC<{ layer: Layer; dispatch: React.Dispatch<EditorAction>; currentFrame: number }> = ({
  layer,
  dispatch,
  currentFrame,
}) => (
  <div className="inspector-section">
    <div className="inspector-section-title">Effects</div>
    <BlurEffectCard layer={layer} dispatch={dispatch} currentFrame={currentFrame} />
    {layer.blur === undefined && (
      <div className="btn-row">
        <select
          className="btn-ghost"
          value=""
          disabled={layer.locked}
          onChange={(ev) => ev.target.value && dispatch({ type: 'SET_LAYER_BLUR_EFFECT', layerId: layer.id, enabled: true })}
        >
          <option value="">+ Add effect…</option>
          <option value="blur">Gaussian Blur</option>
        </select>
      </div>
    )}
  </div>
);
