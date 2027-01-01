import React, { useMemo, useState } from 'react';
import {
  Plus,
  Search,
} from 'lucide-react';
import type {
  Asset,
  Layer,
  LeftTab,
  MotionPreset,
  PresetCategory,
} from '../types/motion';
import type { EditorAction } from '../state/editorReducer';
import { MOTION_PRESETS, type PresetApplyMode } from '../engine/presets';
import { TEXT_PRESETS, TEXT_PRESET_CATEGORIES, type TextPresetCategory, type TextPresetDef } from '../engine/textAnimators';
import { TextPresetPreviewCanvas } from './TextPresetPreviewCanvas';
import { PresetPreviewShape } from './PresetPreviewShape';

interface LeftPanelProps {
  collapsed: boolean;
  activeTab: LeftTab;
  assets: Asset[];
  layers: Layer[];
  selectedLayerId: string | null;
  /** How many layers are marked; 0 when it is just one. */
  multiCount?: number;
  currentFrame: number;
  presetMode: PresetApplyMode;
  onOpenFilePicker: () => void;
  onImportFilesToLibrary: (files: FileList | File[]) => void;
  dispatch: React.Dispatch<EditorAction>;
}

const PRESET_MODES: Array<{ id: PresetApplyMode; label: string; title: string }> = [
  { id: 'auto', label: 'Auto', title: 'Entrances at the start, exits at the end, others at the playhead' },
  { id: 'in', label: 'Entrance', title: 'Applies at the start of the layer (exits play backwards)' },
  { id: 'out', label: 'Exit', title: 'Applies at the end of the layer (entrances play backwards)' },
  { id: 'both', label: 'Both', title: 'Applies the same preset as entrance and exit' },
];
const PRESET_MODE_LABEL: Record<PresetApplyMode, string> = {
  auto: 'Auto',
  in: 'Entrance',
  out: 'Exit',
  both: 'Entrance + Exit',
};

type PresetGroupId = 'all' | 'io' | 'fx' | 'text';
const GROUPS: Array<{ id: PresetGroupId; label: string; title: string; cats: PresetCategory[] }> = [
  { id: 'all', label: 'All', title: 'All presets', cats: [] },
  { id: 'io', label: 'In / Out', title: 'Entrances and exits', cats: ['Entrances', 'Exits'] },
  { id: 'fx', label: 'Effects', title: 'Emphasis, camera and transitions', cats: ['Emphasis', 'Camera', 'Transitions'] },
  { id: 'text', label: 'Text', title: 'Text animation', cats: [] },
];

export const LeftPanel: React.FC<LeftPanelProps> = ({
  collapsed,
  activeTab,
  assets,
  layers,
  selectedLayerId,
  multiCount = 0,
  currentFrame,
  presetMode,
  onOpenFilePicker,
  onImportFilesToLibrary,
  dispatch,
}) => {
  const [search, setSearch] = useState('');
  const [mediaSearch, setMediaSearch] = useState('');
  const [group, setGroup] = useState<PresetGroupId>('all');
  const [sub, setSub] = useState<PresetCategory | null>(null);
  const [textSub, setTextSub] = useState<TextPresetCategory | null>(null);
  const groupDef = GROUPS.find((g) => g.id === group)!;
  const [mediaDragOver, setMediaDragOver] = useState(false);

  const filteredPresets = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (group === 'text') return [];
    return MOTION_PRESETS.filter((p) => {
      const catMatch =
        group === 'all' || (sub ? p.category === sub : groupDef.cats.includes(p.category));
      const textMatch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q);
      return catMatch && textMatch;
    });
  }, [search, group, sub, groupDef]);

  const filteredAssets = useMemo(() => {
    const q = mediaSearch.trim().toLowerCase();
    return assets.filter((a) => !q || a.name.toLowerCase().includes(q));
  }, [assets, mediaSearch]);

  const filteredTextPresets = useMemo(() => {
    if (group !== 'all' && group !== 'text') return [];
    const q = search.trim().toLowerCase();
    return TEXT_PRESETS.filter(
      (p) =>
        (group !== 'text' || !textSub || p.category === textSub) &&
        (!q ||
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        'text'.includes(q) ||
        (p.category ?? '').toLowerCase().includes(q)),
    );
  }, [search, group, textSub]);

  const selectedLayer = layers.find((l) => l.id === selectedLayerId);
  const isTextSelected = selectedLayer?.kind === 'text';

  const applyTextPreset = (preset: TextPresetDef) => {
    if (!selectedLayer || selectedLayer.kind !== 'text') return;
    if (selectedLayer.locked) {
      dispatch({
        type: 'ADD_TOAST',
        message: 'Layer locked',
        detail: `Unlock "${selectedLayer.name}" to apply presets.`,
      });
      return;
    }
    dispatch({ type: 'APPLY_TEXT_PRESET', layerId: selectedLayer.id, presetId: preset.id });
    dispatch({
      type: 'ADD_TOAST',
      message: `Text preset "${preset.name}" aplicado`,
      detail: `In ${multiCount || selectedLayer.name}${multiCount ? ' layers' : ''} · ${PRESET_MODE_LABEL[presetMode]}`,
    });
  };

  const applyPresetToLayer = (preset: MotionPreset, targetLayerId: string) => {
    const layer = layers.find((l) => l.id === targetLayerId);
    if (!layer) return;
    if (layer.locked) {
      dispatch({
        type: 'ADD_TOAST',
        message: 'Layer locked',
        detail: `Unlock "${layer.name}" to apply presets.`,
      });
      return;
    }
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
        multiCount && layer.id === selectedLayer?.id
          ? `In ${multiCount} layers · ${PRESET_MODE_LABEL[presetMode]}`
          : `In ${layer.name} · ${PRESET_MODE_LABEL[presetMode]}`,
    });
  };

  if (collapsed) {
    return <aside className="left-panel is-collapsed" aria-hidden="true" />;
  }

  return (
    <aside className="left-panel" aria-label="Media and Presets">
      <div className="panel-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'media'}
          className={`panel-tab ${activeTab === 'media' ? 'is-active' : ''}`}
          onClick={() => dispatch({ type: 'SET_LEFT_TAB', tab: 'media' })}
        >
          Media
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'presets'}
          className={`panel-tab ${activeTab === 'presets' ? 'is-active' : ''}`}
          onClick={() => dispatch({ type: 'SET_LEFT_TAB', tab: 'presets' })}
        >
          Presets
        </button>
      </div>

      {activeTab === 'media' ? (
        <div
          className={`presets-pane media-pane ${mediaDragOver ? 'is-drop-target' : ''}`}
          role="tabpanel"
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes('Files')) {
              e.preventDefault();
              e.stopPropagation();
              setMediaDragOver(true);
            }
          }}
          onDragLeave={() => setMediaDragOver(false)}
          onDrop={(e) => {
            if (e.dataTransfer.files?.length) {
              e.preventDefault();
              e.stopPropagation();
              setMediaDragOver(false);
              onImportFilesToLibrary(e.dataTransfer.files);
            }
          }}
        >
          <div className="media-toolbar">
            <div className="preset-search-wrap media-search-grow">
              <Search size={14} strokeWidth={1.5} className="ui-icon" />
              <input
                type="search"
                className="preset-search-input"
                placeholder="Search media..."
                value={mediaSearch}
                onChange={(e) => setMediaSearch(e.target.value)}
                aria-label="Search media"
              />
            </div>
            <button
              type="button"
              className="icon-btn"
              onClick={onOpenFilePicker}
              title="Import media (Ctrl+I)"
              aria-label="Import media"
            >
              <Plus size={15} strokeWidth={1.5} className="ui-icon" />
            </button>
          </div>

          <div className="panel-scroll">
            {filteredAssets.length === 0 ? (
              <div className="panel-empty-note">
                Drag SVG, image or audio here or press Ctrl+I
              </div>
            ) : (
              <div className="media-grid">
                {filteredAssets.map((asset) => {
                  const isUploading =
                    asset.uploadProgress !== undefined && asset.uploadProgress < 100;
                  return (
                    <div
                      key={asset.id}
                      className="media-card"
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('application/x-motion-asset', asset.id);
                        e.dataTransfer.effectAllowed = 'copy';
                      }}
                      title={`${asset.name} — drag to the canvas or timeline`}
                    >
                      <div className="media-thumb">
                        {asset.kind === 'audio' ? (
                          <svg
                            viewBox="0 0 96 40"
                            className="media-waveform-svg"
                            aria-hidden="true"
                          >
                            {(asset.waveformPeaks ?? [0.3, 0.7, 0.5, 0.8, 0.4, 0.6]).map(
                              (pk, i, arr) => {
                                const bw = 96 / arr.length;
                                const h = Math.max(4, pk * 32);
                                return (
                                  <rect
                                    key={i}
                                    x={i * bw + 0.5}
                                    y={(40 - h) / 2}
                                    width={Math.max(1, bw - 1)}
                                    height={h}
                                    rx="0.5"
                                    fill="var(--text-secondary)"
                                  />
                                );
                              },
                            )}
                          </svg>
                        ) : asset.kind === 'image' || asset.kind === 'svg' ? (
                          <img
                            src={asset.url}
                            alt={asset.name}
                            className="media-thumb-img"
                          />
                        ) : (
                          <span className="media-font-glyph">Aa</span>
                        )}

                        {isUploading && (
                          <div className="media-upload-bar">
                            <div
                              className="media-upload-fill"
                              style={{ width: `${asset.uploadProgress}%` }}
                            />
                          </div>
                        )}
                      </div>
                      <span className="media-card-name">{asset.name}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="presets-pane" role="tabpanel">
          <div className="preset-search-wrap">
            <Search size={14} strokeWidth={1.5} className="ui-icon" />
            <input
              type="search"
              className="preset-search-input"
              placeholder="Search presets..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search presets"
            />
          </div>

          <div className="preset-tabs" role="tablist" aria-label="Preset type">
            {GROUPS.map((g) => (
              <button
                key={g.id}
                type="button"
                role="tab"
                aria-selected={group === g.id}
                title={g.title}
                className={`preset-tab ${group === g.id ? 'is-active' : ''}`}
                onClick={() => {
                  setGroup(g.id);
                  setSub(null);
                  setTextSub(null);
                }}
              >
                {g.label}
              </button>
            ))}
          </div>

          {(group === 'io' || group === 'text') && (
            <div className="preset-mode" role="group" aria-label="Where to apply the preset">
              <span className="preset-mode-label">Apply to</span>
              <div className="preset-mode-options">
                {PRESET_MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    title={m.title}
                    className={`preset-mode-btn ${presetMode === m.id ? 'is-active' : ''}`}
                    onClick={() => dispatch({ type: 'SET_PRESET_MODE', mode: m.id })}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          )}
          {group === 'fx' && (
            <p className="preset-hint">Effects are applied at the playhead and do not replace entrances or exits.</p>
          )}

          {groupDef.cats.length > 0 && (
            <div className="preset-chips" role="group" aria-label="Preset categories">
              {[null, ...groupDef.cats].map((cat) => (
                <button
                  key={cat ?? 'all'}
                  type="button"
                  className={`chip-btn ${sub === cat ? 'is-active' : ''}`}
                  onClick={() => setSub(cat)}
                >
                  {cat ?? 'All'}
                </button>
              ))}
            </div>
          )}

          {group === 'text' && (
            <div className="preset-chips" role="group" aria-label="Text categories">
              {[null, ...TEXT_PRESET_CATEGORIES].map((cat) => (
                <button
                  key={cat ?? 'all'}
                  type="button"
                  className={`chip-btn ${textSub === cat ? 'is-active' : ''}`}
                  onClick={() => setTextSub(cat)}
                >
                  {cat ?? 'All'}
                </button>
              ))}
            </div>
          )}

          <div className="panel-scroll">
            <div className="preset-grid">
              {filteredPresets.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className="preset-card"
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('application/x-motion-preset', preset.id);
                    e.dataTransfer.effectAllowed = 'copy';
                  }}
                  onClick={() => {
                    if (!selectedLayerId) {
                      dispatch({
                        type: 'ADD_TOAST',
                        message: 'Select a layer',
                        detail: 'Or drag the preset onto a layer.',
                      });
                      return;
                    }
                    applyPresetToLayer(preset, selectedLayerId);
                  }}
                  title={`${preset.description} (click or drag onto a layer)`}
                >
                  <div className="preset-preview-box">
                    <PresetPreviewShape preset={preset} />
                  </div>
                  <span className="preset-name">{preset.name}</span>
                </button>
              ))}

              {filteredTextPresets.map((tp) => (
                <button
                  key={tp.id}
                  type="button"
                  className={`preset-card preset-card-text ${!isTextSelected ? 'is-disabled' : ''}`}
                  disabled={!isTextSelected}
                  onClick={() => applyTextPreset(tp)}
                  title={
                    isTextSelected
                      ? tp.description
                      : 'Select a text layer to apply'
                  }
                >
                  <div className="preset-preview-box">
                    <TextPresetPreviewCanvas
                      preset={tp}
                      selectedTextLayer={isTextSelected ? selectedLayer : undefined}
                    />
                  </div>
                  <span className="preset-name">{tp.name}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </aside>
  );
};
