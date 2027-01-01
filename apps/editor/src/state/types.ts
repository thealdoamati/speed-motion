/** Shape of the editor state, the initial state and all actions. A new action starts here. */
import type {
  AnimatableProp,
  Asset,
  AudioConfig,
  BottomViewMode,
  EasingType,
  GraphChannel,
  GraphMode,
  Keyframe,
  Layer,
  LayerMask,
  LayerMatte,
  LeftTab,
  PresetBlock,
  ProjectMeta,
  TextAnimator,
  TextConfig,
  ThemeMode,
  ToastItem,
  ToolMode,
  Typography,
} from '../types/motion';
import { DEFAULT_PROJECT, createDemoLayers } from '../engine/demoScene';
import { type PresetApplyMode } from '../engine/presets';

export type EasingCommandMode =
  | 'easy-ease'
  | 'ease-70'
  | 'ease-in'
  | 'ease-out'
  | 'linear'
  | 'auto-bezier'
  | 'hold'
  | 'toggle-linear';

export interface EditorSnapshot {
  project: ProjectMeta;
  layers: Layer[];
  selectedLayerId: string | null;
  selectedKeyframeIds: string[];
  selectedPresetBlock: { layerId: string; blockId: string } | null;
  workArea: [number, number];
}

export interface ClipboardKeyframeEntry {
  layerId: string;
  prop: AnimatableProp;
  offsetFrame: number;
  kf: Keyframe;
}

export interface EditorState {
  theme: ThemeMode;
  leftCollapsed: boolean;
  rightCollapsed: boolean;
  leftTab: LeftTab;
  presetMode: PresetApplyMode;
  bottomHeight: number;
  bottomView: BottomViewMode;
  graphMode: GraphMode;
  activeGraphChannels: GraphChannel[];
  timelineZoom: number; // pixels per frame
  canvasZoom: number; // 0 = fit, or 0.25..2
  canvasPan: { x: number; y: number };
  activeTool: ToolMode;
  editingTextLayerId: string | null;
  timecodeMode: 'timecode' | 'frames';
  currentFrame: number;
  isPlaying: boolean;
  loop: boolean;
  commandPaletteOpen: boolean;
  isLoadingImport: boolean;
  assets: Asset[];
  favoriteFonts: string[];
  recentFonts: string[];
  clipboardKeyframes: ClipboardKeyframeEntry[];
  clipboardLayer: { layer: Layer; cut: boolean; children?: Layer[] } | null;
  /** Marked layers besides the selected one (Ctrl/Shift + click), for grouping. */
  multiSelection: string[];
  /** State from before the drag in progress (see `editorReducer`). */
  dragBase?: EditorSnapshot | null;
  toasts: ToastItem[];
  present: EditorSnapshot;
  past: EditorSnapshot[];
  future: EditorSnapshot[];
}

export const INITIAL_STATE: EditorState = {
  theme: 'dark',
  leftCollapsed: false,
  rightCollapsed: false,
  leftTab: 'media',
  presetMode: 'auto',
  bottomHeight: 280,
  bottomView: 'timeline',
  graphMode: 'speed',
  activeGraphChannels: ['position', 'scale', 'rotation', 'opacity'],
  timelineZoom: 9,
  canvasZoom: 0,
  canvasPan: { x: 0, y: 0 },
  activeTool: 'select',
  editingTextLayerId: null,
  timecodeMode: 'timecode',
  currentFrame: 12,
  isPlaying: false,
  loop: true,
  commandPaletteOpen: false,
  isLoadingImport: false,
  assets: [],
  favoriteFonts: ['Inter', 'Space Grotesk'],
  recentFonts: ['Inter'],
  clipboardKeyframes: [],
  clipboardLayer: null,
  multiSelection: [],
  toasts: [],
  present: {
    project: DEFAULT_PROJECT,
    layers: createDemoLayers(),
    selectedLayerId: 'layer_card',
    selectedKeyframeIds: [],
    selectedPresetBlock: null,
    workArea: [0, DEFAULT_PROJECT.totalFrames],
  },
  past: [],
  future: [],
};

export type EditorAction =
  | { type: 'SET_THEME'; theme: ThemeMode }
  | { type: 'TOGGLE_THEME' }
  | { type: 'TOGGLE_LEFT_PANEL' }
  | { type: 'TOGGLE_RIGHT_PANEL' }
  | { type: 'SET_LEFT_TAB'; tab: LeftTab }
  | { type: 'SET_BOTTOM_HEIGHT'; height: number }
  | { type: 'SET_BOTTOM_VIEW'; view: BottomViewMode }
  | { type: 'SET_GRAPH_MODE'; mode: GraphMode }
  | { type: 'TOGGLE_GRAPH_CHANNEL'; channel: GraphChannel }
  | { type: 'ISOLATE_GRAPH_CHANNEL'; channel: GraphChannel }
  | { type: 'SET_TIMELINE_ZOOM'; zoom: number }
  | { type: 'SET_CANVAS_ZOOM'; zoom: number }
  | { type: 'SET_CANVAS_PAN'; pan: { x: number; y: number } }
  | { type: 'SET_TOOL'; tool: ToolMode }
  | { type: 'SET_EDITING_TEXT_LAYER'; id: string | null }
  | { type: 'TOGGLE_TIMECODE_MODE' }
  | { type: 'UPDATE_TEXT_CONFIG'; layerId: string; patch: Partial<TextConfig>; recordHistory?: boolean }
  | { type: 'UPDATE_TYPOGRAPHY'; layerId: string; patch: Partial<Typography>; recordHistory?: boolean }
  | { type: 'ADD_TEXT_ANIMATOR'; layerId: string; animator: TextAnimator }
  | { type: 'REMOVE_TEXT_ANIMATOR'; layerId: string; animatorId: string }
  | { type: 'UPDATE_TEXT_ANIMATOR'; layerId: string; animatorId: string; patch: Partial<TextAnimator> }
  | { type: 'TOGGLE_FAVORITE_FONT'; family: string }
  | { type: 'ADD_RECENT_FONT'; family: string }
  | { type: 'TOGGLE_SCALE_LINK'; layerId: string }
  | { type: 'UPDATE_LAYER_APPEARANCE'; layerId: string; patch: Partial<Pick<Layer, 'vector' | 'fill' | 'fillSecondary' | 'paint' | 'effects' | 'stroke' | 'strokeWidth' | 'cornerRadius' | 'blur' | 'width' | 'height' | 'kind'>>; recordHistory?: boolean }
  | { type: 'SET_LAYER_BLUR_EFFECT'; layerId: string; enabled: boolean }
  | { type: 'TOGGLE_PROP_KEYFRAME'; layerId: string; path: string; frame: number }
  | { type: 'REMOVE_PROP_KEYFRAME'; layerId: string; path: string; keyframeId: string }
  | { type: 'MOVE_PROP_KEYFRAME'; layerId: string; path: string; keyframeId: string; frame: number; recordHistory?: boolean }
  | { type: 'SEPARATE_SVG'; layerId: string; markup: string }
  | { type: 'SET_LAYER_PARENT'; layerId: string; parentId: string | null; frame?: number }
  | { type: 'RENAME_LAYER'; layerId: string; name: string }
  | { type: 'SET_LAYER_LABEL_COLOR'; layerId: string; color: string | null }
  | { type: 'DUPLICATE_LAYER'; layerId: string }
  | { type: 'COPY_SELECTED_LAYER'; cut?: boolean }
  | { type: 'PASTE_LAYER' }
  | { type: 'APPLY_TEXT_PRESET'; layerId: string; presetId: string }
  | {
      type: 'SET_TEXT_ANIMATOR_SPAN';
      layerId: string;
      animatorId: string;
      start: number;
      end: number;
      recordHistory?: boolean;
    }
  | { type: 'MOVE_TEXT_ANIMATOR_FRAMES'; layerId: string; animatorId: string; deltaFrames: number; edge?: 'start' | 'end' | 'both' }
  | { type: 'ADD_PRESET_BLOCK'; layerId: string; presetId: string; start: number; duration: number; params: Record<string, number | string> }
  | { type: 'SET_PRESET_MODE'; mode: PresetApplyMode }
  | { type: 'APPLY_PRESET'; layerId: string; presetId: string; currentFrame: number }
  | { type: 'SELECT_PRESET_BLOCK'; ref: { layerId: string; blockId: string } | null }
  | { type: 'UPDATE_PRESET_BLOCK'; layerId: string; blockId: string; patch: Partial<PresetBlock>; recordHistory?: boolean }
  | { type: 'REMOVE_PRESET_BLOCK'; layerId: string; blockId: string }
  | { type: 'BAKE_PRESET_BLOCK'; layerId: string; blockId: string; patch: Partial<Record<AnimatableProp, Keyframe[]>> }
  | { type: 'SET_FRAME'; frame: number }
  | { type: 'STEP_FRAME'; delta: number }
  | { type: 'TOGGLE_PLAY' }
  | { type: 'SET_PLAYING'; isPlaying: boolean }
  | { type: 'TOGGLE_LOOP' }
  | { type: 'SET_COMMAND_PALETTE'; open: boolean }
  | { type: 'SET_LOADING_IMPORT'; loading: boolean }
  | { type: 'ADD_TOAST'; message: string; detail?: string }
  | { type: 'REMOVE_TOAST'; id: string }
  | { type: 'SELECT_LAYER'; id: string | null; keepKeyframes?: boolean }
  | { type: 'SELECT_KEYFRAMES'; ids: string[]; append?: boolean; toggle?: boolean }
  | { type: 'COPY_SELECTED_KEYFRAMES' }
  | { type: 'PASTE_KEYFRAMES_AT_PLAYHEAD' }
  | { type: 'JUMP_NEAREST_KEYFRAME'; direction: 'prev' | 'next' }
  | { type: 'UPDATE_PROJECT'; patch: Partial<ProjectMeta> }
  | { type: 'SET_FPS'; fps: number }
  | { type: 'SET_WORK_AREA'; range: [number, number] }
  | { type: 'TOGGLE_LAYER_FLAG'; id: string; flag: 'visible' | 'locked' | 'solo' | 'motionBlur' }
  | { type: 'UPDATE_LAYER_RANGE'; id: string; startFrame: number; endFrame: number; recordHistory?: boolean }
  | { type: 'SET_PROP_VALUE'; layerId: string; prop: AnimatableProp; value: number; recordHistory?: boolean; independent?: boolean }
  | { type: 'TOGGLE_KEYFRAME_AT_FRAME'; layerId: string; prop: AnimatableProp; frame: number }
  | { type: 'TOGGLE_PAIR_KEYFRAMES'; layerId: string; props: [AnimatableProp, AnimatableProp]; frame: number }
  | {
      type: 'MOVE_ANCHOR_COMPENSATED';
      layerId: string;
      targetAnchorX: number;
      targetAnchorY: number;
      keyframeMode?: 'insert' | 'adjust-all';
      recordHistory?: boolean;
    }
  | { type: 'MOVE_KEYFRAMES'; deltas: Array<{ id: string; frame: number }>; recordHistory?: boolean }
  | { type: 'APPLY_KEYFRAME_EASING'; ids: string[]; mode: EasingCommandMode }
  | {
      type: 'UPDATE_KEYFRAME_EASING_SIDE';
      layerId: string;
      prop: AnimatableProp;
      keyframeId: string;
      side: 'in' | 'out';
      easingType?: EasingType;
      speed: number;
      influence: number;
      recordHistory?: boolean;
    }
  | { type: 'UPDATE_KEYFRAME_VALUE'; layerId: string; prop: AnimatableProp; keyframeId: string; frame: number; value: number; recordHistory?: boolean }
  | { type: 'DELETE_SELECTED' }
  | { type: 'APPLY_KEYFRAMES_PATCH'; layerId: string; patch: Partial<Record<AnimatableProp, Keyframe[]>> }
  | { type: 'ADD_LAYERS'; layers: Layer[]; insertIndex?: number }
  | { type: 'REMOVE_LAYER'; id: string }
  | {
      type: 'SET_LAYER_MASK';
      layerId: string;
      /** null removes; a partial object creates (with defaults) or updates */
      mask: Partial<LayerMask> | null;
      recordHistory?: boolean;
    }
  | { type: 'SET_LAYER_MATTE'; layerId: string; matte: Partial<LayerMatte> | null }
  | { type: 'MOVE_LAYER'; id: string; targetId: string; after: boolean }
  | {
      type: 'ALIGN_LAYER';
      layerId: string;
      h?: 'left' | 'center' | 'right';
      v?: 'top' | 'middle' | 'bottom';
    }
  | { type: 'SPLIT_LAYER'; layerId: string; frame: number }
  | { type: 'SET_ASSETS'; assets: Asset[] }
  | { type: 'ADD_ASSET'; asset: Asset }
  | { type: 'UPDATE_ASSET'; localId: string; patch: Partial<Asset> }
  | { type: 'UPDATE_LAYER_AUDIO'; layerId: string; patch: Partial<AudioConfig>; recordHistory?: boolean }
  | { type: 'LOAD_PROJECT'; project: ProjectMeta; layers: Layer[]; assets: Asset[]; workArea: [number, number] }
  | { type: 'CLEAR_SCENE' }
  | { type: 'LOAD_DEMO_SCENE' }
  | { type: 'TOGGLE_MULTI_SELECT'; id: string }
  /** Block selection (Shift + click); the first id is the primary one. */
  | { type: 'SELECT_LAYERS'; ids: string[] }
  /** `delta` is the total since the drag started, not the step. */
  | { type: 'MOVE_LAYERS_IN_TIME'; ids: string[]; delta: number; recordHistory?: boolean }
  /** Staggers the marked ones (or the group pieces): 1 widens the interval, -1 closes it. */
  | { type: 'STAGGER_LAYERS'; direction: 1 | -1 }
  | { type: 'GROUP_LAYERS' }
  /** Without `layerId`: the selected group, or the selected layer's group. */
  | { type: 'UNGROUP_LAYER'; layerId?: string }
  | { type: 'UNDO' }
  | { type: 'REDO' };
