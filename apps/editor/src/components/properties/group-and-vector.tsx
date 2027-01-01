/** Property panel: groups and SVG in parts. */
import { groupOf } from '../../engine/groups';
import React from 'react';
import type { Layer } from '../../types/motion';
import type { EditorAction } from '../../state/editorReducer';
import { hex6, kfBind, KfDiamond, ScrubRow } from './controls';

/** Group the selection, ungroup or go up from a piece to its group. */
export const GroupSection: React.FC<{
  layer: Layer;
  layers: Layer[];
  multiCount: number;
  dispatch: React.Dispatch<EditorAction>;
}> = ({ layer, layers, multiCount, dispatch }) => {
  const group = groupOf(layer, layers);
  if (!multiCount && !layer.isGroup && !group) return null;
  const inside = layer.isGroup ? layers.filter((l) => groupOf(l, layers)?.id === layer.id).length : 0;
  return (
    <>
      <div className="inspector-section">
        <div className="inspector-section-title">Group</div>
        <p className="inspector-hint">
          {multiCount
            ? `${multiCount} layers selected. Presets and Delete apply to all; drag a bar to move them together.`
            : layer.isGroup
              ? `${inside} ${inside === 1 ? 'layer' : 'layers'} inside. Double click on the canvas picks one of them.`
              : `Inside "${group!.name}".`}
        </p>
        <div className="btn-row">
          {multiCount ? (
            <button type="button" className="btn-ghost" title="Ctrl+G" onClick={() => dispatch({ type: 'GROUP_LAYERS' })}>
              Group
            </button>
          ) : layer.isGroup ? (
            <button
              type="button"
              className="btn-ghost"
              title="Ctrl+Shift+G"
              disabled={layer.locked}
              onClick={() => dispatch({ type: 'UNGROUP_LAYER', layerId: layer.id })}
            >
              Ungroup
            </button>
          ) : (
            <button type="button" className="btn-ghost" onClick={() => dispatch({ type: 'SELECT_LAYER', id: group!.id })}>
              Select the group
            </button>
          )}
        </div>
        {(multiCount > 0 || layer.isGroup) && (
          <div className="prop-row">
            <span className="prop-label">Stagger</span>
            <div className="btn-row">
              <button
                type="button"
                className="btn-ghost"
                title="Less interval (Shift+Page Up)"
                onClick={() => dispatch({ type: 'STAGGER_LAYERS', direction: -1 })}
              >
                Less
              </button>
              <button
                type="button"
                className="btn-ghost"
                title="More interval (Shift+Page Down)"
                onClick={() => dispatch({ type: 'STAGGER_LAYERS', direction: 1 })}
              >
                More
              </button>
            </div>
          </div>
        )}
      </div>
      <div className="inspector-divider" />
    </>
  );
};

/** An SVG dragged from the library may not have the code stored on the layer: fetch it from the file. */
export async function separateSvg(layer: Layer, dispatch: React.Dispatch<EditorAction>) {
  try {
    const markup = layer.svgMarkup ?? (await (await fetch(layer.mediaUrl!)).text());
    dispatch({ type: 'SEPARATE_SVG', layerId: layer.id, markup });
  } catch {
    dispatch({ type: 'ADD_TOAST', message: 'Could not split', detail: 'The SVG file could not be read.' });
  }
}

/** Color and stroke of a vector shape. */
export const VectorSection: React.FC<{
  layer: Layer;
  dispatch: React.Dispatch<EditorAction>;
  currentFrame: number;
}> = ({ layer, dispatch, currentFrame }) => {
  const patch = (p: Partial<Layer>, commit = true) =>
    dispatch({ type: 'UPDATE_LAYER_APPEARANCE', layerId: layer.id, patch: p, recordHistory: commit });
  const color = (label: string, key: 'fill' | 'stroke', fallback: string) => {
    const value = layer[key] && layer[key] !== 'transparent' ? layer[key]! : null;
    return (
      <div className="prop-row">
        <span className="prop-label">{label}</span>
        <label className="prop-color-wrap">
          <input
            type="color"
            className="prop-color-input"
            aria-label={label}
            value={hex6(value ?? fallback)}
            disabled={layer.locked}
            onChange={(e) => patch({ [key]: e.target.value })}
          />
          <span className="mono prop-color-hex">{value ?? 'no color'}</span>
          <KfDiamond bind={kfBind(layer, key, currentFrame, dispatch)} disabled={layer.locked} label={label} />
        </label>
      </div>
    );
  };
  return (
    <div className="inspector-section">
      <div className="inspector-section-title">Appearance</div>
      {layer.vector?.gradient ? (
        <div className="prop-row">
          <span className="prop-label">File gradient</span>
          <button
            type="button"
            className="btn-ghost"
            disabled={layer.locked}
            onClick={() => patch({ vector: { ...layer.vector!, gradient: undefined } })}
          >
            Use a single color
          </button>
        </div>
      ) : (
        color('Color', 'fill', '#000000')
      )}
      <ScrubRow
        label="Stroke"
        unit="px"
        value={layer.strokeWidth ?? 0}
        step={1}
        min={0}
        max={200}
        disabled={layer.locked}
        onChange={(v, c) => patch({ strokeWidth: v, stroke: layer.stroke ?? '#000000' }, c)}
        {...kfBind(layer, 'strokeWidth', currentFrame, dispatch)}
      />
      {(layer.strokeWidth ?? 0) > 0 && color('Stroke color', 'stroke', '#000000')}
    </div>
  );
};
