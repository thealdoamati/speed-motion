import { groupSvg } from './engine/vector';
import { resolveGroups } from './engine/groups';
import React, { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { INITIAL_STATE, editorReducer } from './state/editorReducer';
import { GRAPH_CHANNEL_META, getAllLayerKeyframes } from './engine/interpolation';
import {
  createLayersFromFigmaUrl,
  createSvgLayerFromMarkup,
} from './engine/demoScene';
import {
  createLayerFromAsset,
  svgSize,
  fetchReusableAssets,
  prepareLocalAsset,
  uploadAssetInBackground,
} from './services/mediaService';
import { registerCustomFont } from './services/fontsService';
import { AudioPreviewController } from './services/audioEngine';
import { TopBar } from './components/TopBar';
import { LeftPanel } from './components/LeftPanel';
import { CanvasStage } from './components/CanvasStage';
import { RightPanel } from './components/RightPanel';
import { BottomDock } from './components/BottomDock';
import { CommandPalette } from './components/CommandPalette';
import { ToastContainer } from './components/ToastContainer';
import { ProjectsModal, saveCurrentProject, type CurrentProjectData } from './components/ProjectsModal';
import { getCurrentProjectId, getProject } from './services/projectLibrary';

function getInitialTheme(): 'dark' | 'light' {
  try {
    const saved = localStorage.getItem('speed-motion-theme') ?? localStorage.getItem('motion-mcp-theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // ignore storage failures
  }
  return 'dark';
}

/** Code of a library SVG (the asset only stores the file address). */
async function assetSvg(asset: { kind: string; url?: string | null }): Promise<string | undefined> {
  if (asset.kind !== 'svg' || !asset.url) return undefined;
  return fetch(asset.url)
    .then((r) => (r.ok ? r.text() : undefined))
    .catch(() => undefined);
}

export const App: React.FC<{ onCreate?: (edited?: CurrentProjectData) => void }> = ({ onCreate }) => {
  const [state, dispatch] = useReducer(editorReducer, INITIAL_STATE, (init) => ({
    ...init,
    theme: getInitialTheme(),
  }));

  const [windowFileDrag, setWindowFileDrag] = useState(false);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [projectId, setProjectId] = useState<string | null>(getCurrentProjectId);
  const [projectReady, setProjectReady] = useState(() => getCurrentProjectId() === null);
  const dragCounterRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioControllerRef = useRef<AudioPreviewController | null>(null);

  const { present } = state;
  const selectedLayer = present.layers.find((l) => l.id === present.selectedLayerId);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', state.theme);
    try {
      localStorage.setItem('speed-motion-theme', state.theme);
    } catch {
      // ignore
    }
  }, [state.theme]);

  const currentData = () => ({
    project: present.project,
    layers: present.layers,
    assets: state.assets,
    workArea: present.workArea,
  });
  const currentDataRef = useRef(currentData);
  currentDataRef.current = currentData;

  // reopens the last saved project (local library)
  useEffect(() => {
    if (!projectId) return;
    void getProject(projectId)
      .then((entry) => {
        if (entry) {
          const f = entry.data;
          dispatch({ type: 'LOAD_PROJECT', project: f.project, layers: f.layers, assets: f.assets, workArea: f.workArea });
        } else setProjectId(null);
      })
      .catch(() => setProjectId(null))
      .finally(() => setProjectReady(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // autosave (only for projects already saved in the library)
  useEffect(() => {
    if (!projectId || !projectReady) return;
    const t = window.setTimeout(() => void saveCurrentProject(currentDataRef.current(), projectId).catch(() => {}), 1500);
    return () => window.clearTimeout(t);
  }, [projectId, projectReady, present.project, present.layers, present.workArea, state.assets]);

  // Fetch reusable S3/MinIO assets on mount
  useEffect(() => {
    void fetchReusableAssets().then((assets) => {
      if (assets.length > 0) {
        dispatch({ type: 'SET_ASSETS', assets });
      }
    });
  }, []);

  // Audio playback controller
  useEffect(() => {
    if (!audioControllerRef.current) {
      audioControllerRef.current = new AudioPreviewController();
    }
    audioControllerRef.current.sync(
      resolveGroups(present.layers),
      state.currentFrame,
      present.project.fps,
      state.isPlaying,
    );
  }, [present.layers, state.currentFrame, present.project.fps, state.isPlaying]);

  useEffect(() => {
    return () => {
      audioControllerRef.current?.dispose();
    };
  }, []);

  // Playback loop synced to project FPS
  useEffect(() => {
    if (!state.isPlaying) return;
    const frameInterval = 1000 / Math.max(1, present.project.fps);
    let last = performance.now();
    let acc = 0;
    let rafId = 0;

    const tick = (now: number) => {
      acc += now - last;
      last = now;
      // 4 ms slack: on a 60 Hz screen, two ticks add up to 33.3 ms and sometimes stayed "almost there",
      // holding one frame for 50 ms and the next for 17 ms
      if (acc >= frameInterval - 4) {
        const steps = Math.max(1, Math.floor((acc + 4) / frameInterval));
        acc -= steps * frameInterval;
        dispatch({ type: 'STEP_FRAME', delta: steps });
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [state.isPlaying, present.project.fps]);

  const handleImportFiles = useCallback(
    async (
      files: FileList | File[],
      target:
        | { mode: 'library' }
        | { mode: 'canvas'; position: { x: number; y: number }; frame: number }
        | { mode: 'timeline'; frame: number; insertIndex: number },
    ) => {
      const list = Array.from(files);
      for (const file of list) {
        const prepared = await prepareLocalAsset(file);
        if (!prepared) {
          dispatch({
            type: 'ADD_TOAST',
            message: 'Unsupported format',
            detail: file.name,
          });
          continue;
        }
        const { asset, svgMarkup } = prepared;
        dispatch({ type: 'ADD_ASSET', asset });

        if (target.mode !== 'library' && asset.kind !== 'font') {
          const layer = createLayerFromAsset(asset, {
            startFrame: target.frame,
            totalFrames: present.project.totalFrames,
            fps: present.project.fps,
            position: target.mode === 'canvas' ? target.position : { x: 0, y: 0 },
            svgMarkup,
          });
          dispatch({
            type: 'ADD_LAYERS',
            layers: groupSvg(layer, svgMarkup),
            insertIndex: target.mode === 'timeline' ? target.insertIndex : 0,
          });
        }

        uploadAssetInBackground(
          file,
          asset,
          (progress) => {
            dispatch({
              type: 'UPDATE_ASSET',
              localId: asset.id,
              patch: { uploadProgress: progress },
            });
          },
          (remoteAsset) => {
            dispatch({
              type: 'UPDATE_ASSET',
              localId: asset.id,
              patch: remoteAsset,
            });
          },
        );
      }
    },
    [present.project.totalFrames, present.project.fps],
  );

  const handleDropAssetOnCanvas = useCallback(
    (assetId: string, position: { x: number; y: number }) => {
      const asset = state.assets.find((a) => a.id === assetId);
      if (!asset || asset.kind === 'font') return;
      const layer = createLayerFromAsset(asset, {
        startFrame: state.currentFrame,
        totalFrames: present.project.totalFrames,
        fps: present.project.fps,
        position,
      });
      void assetSvg(asset).then((markup) => dispatch({ type: 'ADD_LAYERS', layers: groupSvg(layer, markup) }));
    },
    [state.assets, state.currentFrame, present.project.totalFrames, present.project.fps],
  );

  const handleDropAssetOnTimeline = useCallback(
    (assetId: string, frame: number, insertIndex: number) => {
      const asset = state.assets.find((a) => a.id === assetId);
      if (!asset || asset.kind === 'font') return;
      const layer = createLayerFromAsset(asset, {
        startFrame: frame,
        totalFrames: present.project.totalFrames,
        fps: present.project.fps,
      });
      void assetSvg(asset).then((markup) =>
        dispatch({ type: 'ADD_LAYERS', layers: groupSvg(layer, markup), insertIndex }),
      );
    },
    [state.assets, present.project.totalFrames, present.project.fps],
  );

  const handleUploadFontFile = useCallback(
    async (file: File) => {
      const prepared = await prepareLocalAsset(file);
      if (!prepared || prepared.asset.kind !== 'font') return;
      const { asset } = prepared;
      dispatch({ type: 'ADD_ASSET', asset });
      const family = asset.fontFamily || file.name.replace(/\.[^.]+$/, '');
      if (asset.url) {
        try {
          await registerCustomFont(family, asset.url);
        } catch {
          // fallback if FontFace fails in test env
        }
      }
      if (selectedLayer?.kind === 'text') {
        dispatch({
          type: 'UPDATE_TYPOGRAPHY',
          layerId: selectedLayer.id,
          patch: { fontFamily: family, fontSource: 'custom', fontAssetId: asset.id },
          recordHistory: true,
        });
      }
      dispatch({ type: 'ADD_RECENT_FONT', family });
      dispatch({ type: 'ADD_TOAST', message: 'Font loaded', detail: family });
      uploadAssetInBackground(
        file,
        asset,
        (progress) =>
          dispatch({
            type: 'UPDATE_ASSET',
            localId: asset.id,
            patch: { uploadProgress: progress },
          }),
        (remoteAsset) =>
          dispatch({
            type: 'UPDATE_ASSET',
            localId: asset.id,
            patch: remoteAsset,
          }),
      );
    },
    [selectedLayer],
  );

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        dispatch({ type: 'SET_COMMAND_PALETTE', open: !state.commandPaletteOpen });
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void saveCurrentProject(currentDataRef.current(), projectId).then((id) => {
          setProjectId(id);
          dispatch({ type: 'ADD_TOAST', message: 'Project saved' });
        });
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        setProjectsOpen(true);
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'i') {
        e.preventDefault();
        fileInputRef.current?.click();
        return;
      }

      if (isInput || state.commandPaletteOpen) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        dispatch({ type: e.shiftKey ? 'REDO' : 'UNDO' });
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        if (state.bottomView === 'graph' && selectedLayer) {
          const ids = state.activeGraphChannels.flatMap((ch) => {
            const prop = GRAPH_CHANNEL_META[ch].primaryProp;
            return (selectedLayer.keyframes[prop] ?? []).map((k) => k.id);
          });
          dispatch({ type: 'SELECT_KEYFRAMES', ids });
        } else {
          const ids = present.layers
            .filter((l) => l.visible)
            .flatMap((l) => getAllLayerKeyframes(l).map((x) => x.kf.id));
          dispatch({ type: 'SELECT_KEYFRAMES', ids });
        }
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'c') {
        if (present.selectedKeyframeIds.length > 0) {
          e.preventDefault();
          dispatch({ type: 'COPY_SELECTED_KEYFRAMES' });
          dispatch({
            type: 'ADD_TOAST',
            message: `${present.selectedKeyframeIds.length} keyframe(s) copiado(s)`,
          });
        }
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'v') {
        if (state.clipboardKeyframes.length > 0) {
          e.preventDefault();
          dispatch({ type: 'PASTE_KEYFRAMES_AT_PLAYHEAD' });
        }
        return;
      }

      if (e.key.toLowerCase() === 'v' && !e.ctrlKey && !e.metaKey) {
        dispatch({ type: 'SET_TOOL', tool: 'select' });
        return;
      }
      if (e.key.toLowerCase() === 't' && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        dispatch({ type: 'SET_TOOL', tool: 'text' });
        return;
      }
      if (e.key.toLowerCase() === 'q' && !e.ctrlKey && !e.metaKey) {
        dispatch({ type: 'SET_TOOL', tool: 'shape' });
        return;
      }
      if (e.key.toLowerCase() === 'p' && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        dispatch({ type: 'SET_TOOL', tool: 'pen' });
        return;
      }
      if (e.key.toLowerCase() === 'h' && !e.ctrlKey && !e.metaKey) {
        dispatch({ type: 'SET_TOOL', tool: 'hand' });
        return;
      }

      if (e.key.toLowerCase() === 'j' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        dispatch({ type: 'JUMP_NEAREST_KEYFRAME', direction: 'prev' });
        return;
      }

      if (e.key.toLowerCase() === 'k' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        dispatch({ type: 'JUMP_NEAREST_KEYFRAME', direction: 'next' });
        return;
      }

      if (e.key === 'F9') {
        e.preventDefault();
        if (present.selectedKeyframeIds.length === 0) return;
        const mode = e.altKey
          ? 'ease-70'
          : (e.ctrlKey || e.metaKey) && e.shiftKey
            ? 'ease-out'
            : e.shiftKey
              ? 'ease-in'
              : 'easy-ease';
        dispatch({
          type: 'APPLY_KEYFRAME_EASING',
          ids: present.selectedKeyframeIds,
          mode,
        });
        return;
      }

      if (e.shiftKey && (e.key === 'PageDown' || e.key === 'PageUp')) {
        e.preventDefault();
        dispatch({ type: 'STAGGER_LAYERS', direction: e.key === 'PageDown' ? 1 : -1 });
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        dispatch({ type: e.shiftKey ? 'UNGROUP_LAYER' : 'GROUP_LAYERS' });
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.altKey && e.key.toLowerCase() === 'h') {
        e.preventDefault();
        if (present.selectedKeyframeIds.length > 0) {
          dispatch({
            type: 'APPLY_KEYFRAME_EASING',
            ids: present.selectedKeyframeIds,
            mode: 'hold',
          });
        }
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        dispatch({ type: 'TOGGLE_PLAY' });
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        dispatch({ type: 'STEP_FRAME', delta: e.shiftKey ? -10 : -1 });
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        dispatch({ type: 'STEP_FRAME', delta: e.shiftKey ? 10 : 1 });
      } else if (e.key.toLowerCase() === 'g') {
        dispatch({
          type: 'SET_BOTTOM_VIEW',
          view: state.bottomView === 'timeline' ? 'graph' : 'timeline',
        });
      } else if (e.key === '[') {
        dispatch({ type: 'TOGGLE_LEFT_PANEL' });
      } else if (e.key === ']') {
        dispatch({ type: 'TOGGLE_RIGHT_PANEL' });
      } else if (e.shiftKey && e.key.toLowerCase() === 't') {
        dispatch({ type: 'TOGGLE_THEME' });
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        dispatch({ type: 'DELETE_SELECTED' });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    state.commandPaletteOpen,
    projectId,
    state.bottomView,
    state.activeGraphChannels,
    state.clipboardKeyframes.length,
    present.selectedKeyframeIds,
    present.layers,
    selectedLayer,
  ]);

  // Global paste for images, SVG markup, or Figma URLs (Figma copy/paste!)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA') return;

      const items = Array.from(e.clipboardData?.items ?? []);
      const imageFiles = items
        .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
        .map((item) => item.getAsFile())
        .filter((f): f is File => f !== null);

      if (imageFiles.length > 0) {
        e.preventDefault();
        void handleImportFiles(imageFiles, {
          mode: 'canvas',
          position: { x: 0, y: 0 },
          frame: state.currentFrame,
        });
        dispatch({ type: 'ADD_TOAST', message: 'Image pasted on the canvas' });
        return;
      }

      const svgText = e.clipboardData?.getData('image/svg+xml')?.trim();
      const plainText = e.clipboardData?.getData('text/plain')?.trim();
      const text = svgText || plainText || '';
      if (!text) return;

      if (text.includes('<svg')) {
        const pasted = createSvgLayerFromMarkup(
          text,
          'Pasted SVG',
          present.project.totalFrames,
          { x: 0, y: 0 },
          state.currentFrame,
        );
        // same as on import: no ready made animation, in the file proportion and already grouped
        const layer = {
          ...pasted,
          ...svgSize(text),
          keyframes: { ...pasted.keyframes, scaleX: [], scaleY: [], opacity: [] },
        };
        dispatch({ type: 'ADD_LAYERS', layers: groupSvg(layer, text) });
        dispatch({ type: 'ADD_TOAST', message: 'SVG pasted on the canvas' });
      } else if (text.includes('figma.com')) {
        dispatch({ type: 'SET_LOADING_IMPORT', loading: true });
        window.setTimeout(() => {
          const created = createLayersFromFigmaUrl(text, present.project.totalFrames);
          dispatch({ type: 'SET_LOADING_IMPORT', loading: false });
          dispatch({ type: 'ADD_LAYERS', layers: created });
          dispatch({
            type: 'ADD_TOAST',
            message: 'Figma link imported',
            detail: `${created.length} layers`,
          });
        }, 650);
      }
    };

    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [present.project.totalFrames, state.currentFrame, handleImportFiles]);

  return (
    <div
      className="editor-shell"
      onDragEnter={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          dragCounterRef.current += 1;
          setWindowFileDrag(true);
        }
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
        }
      }}
      onDragLeave={() => {
        dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
        if (dragCounterRef.current === 0) setWindowFileDrag(false);
      }}
      onDrop={(e) => {
        dragCounterRef.current = 0;
        setWindowFileDrag(false);
        if (e.dataTransfer.files?.length) {
          e.preventDefault();
          void handleImportFiles(e.dataTransfer.files, {
            mode: 'canvas',
            position: { x: 0, y: 0 },
            frame: state.currentFrame,
          });
        }
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".svg,.png,.jpg,.jpeg,.webp,.mp3,.wav,.m4a"
        className="sr-only"
        onChange={(e) => {
          if (e.target.files?.length) {
            void handleImportFiles(e.target.files, {
              mode: 'canvas',
              position: { x: 0, y: 0 },
              frame: state.currentFrame,
            });
          }
          e.target.value = '';
        }}
      />

      <TopBar
        project={present.project}
        layers={present.layers}
        theme={state.theme}
        leftCollapsed={state.leftCollapsed}
        rightCollapsed={state.rightCollapsed}
        onOpenProjects={() => setProjectsOpen(true)}
        onCreate={
          onCreate &&
          // saves what is open before leaving; if something changed, it goes back to Create too
          (() => void saveCurrentProject(currentData(), projectId).finally(() => onCreate(state.past.length ? currentData() : undefined)))
        }
        dispatch={dispatch}
      />

      <div className="workspace-middle">
        <LeftPanel
          collapsed={state.leftCollapsed}
          activeTab={state.leftTab}
          assets={state.assets}
          layers={present.layers}
          selectedLayerId={present.selectedLayerId}
          multiCount={state.multiSelection.length ? state.multiSelection.length + 1 : 0}
          currentFrame={state.currentFrame}
          presetMode={state.presetMode}
          onOpenFilePicker={() => fileInputRef.current?.click()}
          onImportFilesToLibrary={(files) =>
            void handleImportFiles(files, { mode: 'library' })
          }
          dispatch={dispatch}
        />

        <CanvasStage
          project={present.project}
          layers={present.layers}
          assets={state.assets}
          selectedLayerId={present.selectedLayerId}
          editingTextLayerId={state.editingTextLayerId}
          activeTool={state.activeTool}
          canvasPan={state.canvasPan}
          currentFrame={state.currentFrame}
          timecodeMode={state.timecodeMode}
          isPlaying={state.isPlaying}
          loop={state.loop}
          canvasZoom={state.canvasZoom}
          isLoadingImport={state.isLoadingImport}
          onOpenFilePicker={() => fileInputRef.current?.click()}
          onImportFilesAtCanvas={(files, position) => {
            dragCounterRef.current = 0;
            setWindowFileDrag(false);
            void handleImportFiles(files, {
              mode: 'canvas',
              position,
              frame: state.currentFrame,
            });
          }}
          onDropAssetAtCanvas={handleDropAssetOnCanvas}
          dispatch={dispatch}
        />

        <RightPanel
          collapsed={state.rightCollapsed}
          layer={selectedLayer}
          allLayers={present.layers}
          multiCount={state.multiSelection.length ? state.multiSelection.length + 1 : 0}
          selectedPresetBlock={present.selectedPresetBlock}
          assets={state.assets}
          favoriteFonts={state.favoriteFonts}
          recentFonts={state.recentFonts}
          currentFrame={state.currentFrame}
          totalFrames={present.project.totalFrames}
          onUploadFontFile={(file) => void handleUploadFontFile(file)}
          dispatch={dispatch}
        />
      </div>

      <BottomDock
        height={state.bottomHeight}
        view={state.bottomView}
        graphMode={state.graphMode}
        activeGraphChannels={state.activeGraphChannels}
        layers={present.layers}
        assets={state.assets}
        selectedLayerId={present.selectedLayerId}
        multiSelection={state.multiSelection}
        selectedKeyframeIds={present.selectedKeyframeIds}
        selectedPresetBlock={present.selectedPresetBlock}
        currentFrame={state.currentFrame}
        timecodeMode={state.timecodeMode}
        totalFrames={present.project.totalFrames}
        fps={present.project.fps}
        workArea={present.workArea}
        zoom={state.timelineZoom}
        onImportFilesAtTimeline={(files, frame, insertIndex) => {
          dragCounterRef.current = 0;
          setWindowFileDrag(false);
          void handleImportFiles(files, {
            mode: 'timeline',
            frame,
            insertIndex,
          });
        }}
        onDropAssetAtTimeline={handleDropAssetOnTimeline}
        dispatch={dispatch}
      />

      {windowFileDrag && (
        <div className="drop-overlay" aria-hidden="true">
          <div className="drop-overlay-pill">Drop to import</div>
        </div>
      )}

      {projectsOpen && (
        <ProjectsModal
          currentId={projectId}
          getCurrent={currentData}
          setCurrentId={setProjectId}
          dispatch={dispatch}
          onClose={() => setProjectsOpen(false)}
        />
      )}
      <CommandPalette
        open={state.commandPaletteOpen}
        theme={state.theme}
        bottomView={state.bottomView}
        layers={present.layers}
        selectedLayerId={present.selectedLayerId}
        currentFrame={state.currentFrame}
        fps={present.project.fps}
        dispatch={dispatch}
      />

      <ToastContainer toasts={state.toasts} dispatch={dispatch} />
    </div>
  );
};

export default App;
