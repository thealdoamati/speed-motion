import React from 'react';
import { Activity, AlignLeft, Scissors } from 'lucide-react';
import type {
  Asset,
  BottomViewMode,
  GraphChannel,
  GraphMode,
  Layer,
} from '../types/motion';
import type { EasingCommandMode, EditorAction } from '../state/editorReducer';
import { TimelineView } from './TimelineView';
import { GraphEditorView } from './GraphEditorView';
import { AiPanel } from './AiPanel';
import { Dots } from './create/Dots';

interface BottomDockProps {
  height: number;
  view: BottomViewMode;
  graphMode: GraphMode;
  activeGraphChannels: GraphChannel[];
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

const EASING_CHIPS: Array<{ mode: EasingCommandMode; label: string; title: string }> = [
  { mode: 'easy-ease', label: 'Easy Ease', title: 'Easy Ease (F9)' },
  { mode: 'ease-70', label: 'Smooth 70', title: 'Smooth 70/70 (Alt+F9)' },
  { mode: 'ease-in', label: 'Ease In', title: 'Ease In (Shift+F9)' },
  { mode: 'ease-out', label: 'Ease Out', title: 'Ease Out (Ctrl+Shift+F9)' },
  { mode: 'linear', label: 'Linear', title: 'Linear (Ctrl+click)' },
  { mode: 'auto-bezier', label: 'Auto', title: 'Auto-bezier' },
  { mode: 'hold', label: 'Hold', title: 'Toggle Hold (Ctrl+Alt+H)' },
];

export const BottomDock: React.FC<BottomDockProps> = ({
  height,
  view,
  graphMode,
  activeGraphChannels,
  layers,
  assets,
  selectedLayerId,
  multiSelection,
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
  const selectedLayer = layers.find((l) => l.id === selectedLayerId);
  const canSplit =
    !!selectedLayer &&
    !selectedLayer.locked &&
    currentFrame > selectedLayer.startFrame &&
    currentFrame <= selectedLayer.endFrame;

  const handleResizeMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = height;
    const onMove = (ev: MouseEvent) => {
      dispatch({ type: 'SET_BOTTOM_HEIGHT', height: startH + (startY - ev.clientY) });
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <section
      className="bottom-dock"
      style={{ height }}
      aria-label={view === 'timeline' ? 'Timeline' : view === 'graph' ? 'Graph Editor' : 'AI'}
    >
      <div
        className="bottom-resizer"
        onMouseDown={handleResizeMouseDown}
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize timeline"
      />

      <div className="bottom-dock-bar">
        <div className="bottom-dock-left">
          <div className="dock-view-switch" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={view === 'ai'}
              className={`dock-switch-btn dock-ai-btn ${view === 'ai' ? 'is-active' : ''}`}
              onClick={() => {
                dispatch({ type: 'SET_BOTTOM_VIEW', view: 'ai' });
              }}
            >
              <Dots />
              <span>AI</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={view === 'timeline'}
              className={`dock-switch-btn ${view === 'timeline' ? 'is-active' : ''}`}
              onClick={() => dispatch({ type: 'SET_BOTTOM_VIEW', view: 'timeline' })}
            >
              <AlignLeft size={14} strokeWidth={1.5} className="ui-icon" />
              <span>Timeline</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={view === 'graph'}
              className={`dock-switch-btn ${view === 'graph' ? 'is-active' : ''}`}
              onClick={() => dispatch({ type: 'SET_BOTTOM_VIEW', view: 'graph' })}
            >
              <Activity size={14} strokeWidth={1.5} className="ui-icon" />
              <span>Graph Editor</span>
            </button>
          </div>

          <div className="dock-view-switch" hidden={view === 'ai'}>
            <button
              type="button"
              className="dock-switch-btn dock-icon-btn"
              disabled={!canSplit}
              title="Split the selected layer at the playhead"
              aria-label="Split layer at the playhead"
              onClick={() =>
                dispatch({ type: 'SPLIT_LAYER', layerId: selectedLayerId!, frame: currentFrame })
              }
            >
              <Scissors size={14} strokeWidth={1.5} className="ui-icon" />
            </button>
          </div>

          {view !== 'ai' && selectedKeyframeIds.length > 0 && (
            <div className="kf-interp-bar" role="group" aria-label="Keyframe interpolation">
              <span className="kf-count-label tabular">
                {selectedKeyframeIds.length} kf
              </span>
              {EASING_CHIPS.map((chip) => (
                <button
                  key={chip.mode}
                  type="button"
                  className="interp-chip"
                  title={chip.title}
                  onClick={() =>
                    dispatch({
                      type: 'APPLY_KEYFRAME_EASING',
                      ids: selectedKeyframeIds,
                      mode: chip.mode,
                    })
                  }
                >
                  {chip.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="bottom-dock-right" hidden={view === 'ai'}>
          <button
            type="button"
            className="zoom-hint mono"
            onClick={() => dispatch({ type: 'TOGGLE_TIMECODE_MODE' })}
            title="Toggle Timecode (HH:MM:SS:FF) / Frames"
          >
            {timecodeMode === 'timecode' ? 'HH:MM:SS:FF' : 'Frames'}
          </button>
          <span className="zoom-hint tabular">
            Alt + scroll · {Math.round((zoom / 9) * 100)}%
          </span>
        </div>
      </div>

      <div className="bottom-dock-content">
        {/* always mounted: keeps the conversation when switching tabs */}
        <div className="ai-host" hidden={view !== 'ai'}>
          <AiPanel />
        </div>
        {view === 'ai' ? null : view === 'timeline' ? (
          <TimelineView
            layers={layers}
            assets={assets}
            selectedLayerId={selectedLayerId}
            multiSelection={multiSelection}
            selectedKeyframeIds={selectedKeyframeIds}
            selectedPresetBlock={selectedPresetBlock}
            currentFrame={currentFrame}
            timecodeMode={timecodeMode}
            totalFrames={totalFrames}
            fps={fps}
            workArea={workArea}
            zoom={zoom}
            onImportFilesAtTimeline={onImportFilesAtTimeline}
            onDropAssetAtTimeline={onDropAssetAtTimeline}
            dispatch={dispatch}
          />
        ) : (
          <GraphEditorView
            layer={selectedLayer}
            totalFrames={totalFrames}
            fps={fps}
            currentFrame={currentFrame}
            graphMode={graphMode}
            activeChannels={activeGraphChannels}
            selectedKeyframeIds={selectedKeyframeIds}
            zoom={zoom}
            dispatch={dispatch}
          />
        )}
      </div>
    </section>
  );
};
