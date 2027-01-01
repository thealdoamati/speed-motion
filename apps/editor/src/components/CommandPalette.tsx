import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Keyboard,
  Layers,
  Maximize,
  Play,
  Search,
  Sparkles,
  SunMoon,
  Terminal,
} from 'lucide-react';
import type { BottomViewMode, Layer, ThemeMode } from '../types/motion';
import type { EditorAction } from '../state/editorReducer';
import { MOTION_PRESETS } from '../engine/presets';
import { SHORTCUTS } from './paletteShortcuts';

interface CommandPaletteProps {
  open: boolean;
  theme: ThemeMode;
  bottomView: BottomViewMode;
  layers: Layer[];
  selectedLayerId: string | null;
  currentFrame: number;
  fps: number;
  dispatch: React.Dispatch<EditorAction>;
}

interface PaletteItem {
  id: string;
  group: 'Actions' | 'Shortcuts' | 'Layers' | 'Presets' | 'MCP';
  label: string;
  hint?: string;
  shortcut?: string;
  icon: React.ReactNode;
  run: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  theme,
  bottomView,
  layers,
  selectedLayerId,
  currentFrame,
  fps,
  dispatch,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  const selectedLayer = layers.find((l) => l.id === selectedLayerId);

  const items = useMemo<PaletteItem[]>(() => {
    const baseActions: PaletteItem[] = [
      {
        id: 'act-play',
        group: 'Actions',
        label: 'Play / Pause',
        shortcut: 'Space',
        icon: <Play size={15} strokeWidth={1.5} className="ui-icon" />,
        run: () => dispatch({ type: 'TOGGLE_PLAY' }),
      },
      {
        id: 'act-graph',
        group: 'Actions',
        label:
          bottomView === 'timeline'
            ? 'Open Graph Editor'
            : 'Back to Timeline',
        shortcut: 'G',
        icon: <Activity size={15} strokeWidth={1.5} className="ui-icon" />,
        run: () =>
          dispatch({
            type: 'SET_BOTTOM_VIEW',
            view: bottomView === 'timeline' ? 'graph' : 'timeline',
          }),
      },
      {
        id: 'act-theme',
        group: 'Actions',
        label: theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme',
        shortcut: '⇧T',
        icon: <SunMoon size={15} strokeWidth={1.5} className="ui-icon" />,
        run: () => dispatch({ type: 'TOGGLE_THEME' }),
      },
      {
        id: 'act-clear',
        group: 'Actions',
        label: 'Clear canvas (empty state)',
        icon: <Layers size={15} strokeWidth={1.5} className="ui-icon" />,
        run: () => dispatch({ type: 'CLEAR_SCENE' }),
      },
      {
        id: 'act-demo',
        group: 'Actions',
        label: 'Restore demo scene',
        icon: <Sparkles size={15} strokeWidth={1.5} className="ui-icon" />,
        run: () => dispatch({ type: 'LOAD_DEMO_SCENE' }),
      },
      {
        id: 'act-fit',
        group: 'Actions',
        label: 'Fit preview to screen',
        hint: 'Ctrl + scroll zooms',
        icon: <Maximize size={15} strokeWidth={1.5} className="ui-icon" />,
        run: () => dispatch({ type: 'SET_CANVAS_ZOOM', zoom: 0 }),
      },
    ];

    const shortcutItems: PaletteItem[] = SHORTCUTS.map((s) => ({
      id: `key-${s.shortcut}`,
      group: 'Shortcuts',
      label: s.label,
      shortcut: s.shortcut,
      icon: <Keyboard size={15} strokeWidth={1.5} className="ui-icon" />,
      // after the palette closes: while it is open the App ignores the keyboard
      run: () => window.setTimeout(() => window.dispatchEvent(new KeyboardEvent('keydown', s.key)), 30),
    }));

    const layerItems: PaletteItem[] = layers.map((layer) => ({
      id: `layer-${layer.id}`,
      group: 'Layers',
      label: layer.name,
      hint: `${layer.startFrame}f – ${layer.endFrame}f`,
      icon: <Layers size={15} strokeWidth={1.5} className="ui-icon" />,
      run: () => dispatch({ type: 'SELECT_LAYER', id: layer.id }),
    }));

    const presetItems: PaletteItem[] = MOTION_PRESETS.map((preset) => ({
      id: `preset-${preset.id}`,
      group: 'Presets',
      label: preset.name,
      hint: preset.category,
      icon: <Sparkles size={15} strokeWidth={1.5} className="ui-icon" />,
      run: () => {
        const target = selectedLayer ?? layers[0];
        if (!target) {
          dispatch({
            type: 'ADD_TOAST',
            message: 'No layer available',
          });
          return;
        }
        dispatch({ type: 'APPLY_PRESET', layerId: target.id, presetId: preset.id, currentFrame });
        dispatch({
          type: 'ADD_TOAST',
          message: `Preset "${preset.name}" aplicado`,
          detail: `In ${target.name}`,
        });
      },
    }));

    const q = query.trim().toLowerCase();
    const all = [...baseActions, ...shortcutItems, ...layerItems, ...presetItems];
    const filtered = q
      ? all.filter(
          (item) =>
            item.label.toLowerCase().includes(q) ||
            item.group.toLowerCase().includes(q) ||
            (item.shortcut && item.shortcut.toLowerCase().includes(q)) ||
            (item.hint && item.hint.toLowerCase().includes(q)),
        )
      : [...baseActions, ...shortcutItems, ...layerItems.slice(0, 6)];

    if (q.length > 2) {
      filtered.push({
        id: 'mcp-prompt',
        group: 'MCP',
        label: `Send prompt to MCP: "${query.trim()}"`,
        hint: 'Motion Agent',
        icon: <Terminal size={15} strokeWidth={1.5} className="ui-icon" />,
        run: () => {
          dispatch({
            type: 'ADD_TOAST',
            message: 'Prompt sent to MCP',
            detail: query.trim(),
          });
        },
      });
    }

    return filtered;
  }, [query, theme, bottomView, layers, selectedLayer, currentFrame, fps, dispatch]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  // the list scrolls along with the arrows
  useEffect(() => {
    if (open) document.querySelector('.palette-item.is-active')?.scrollIntoView?.({ block: 'nearest' });
  }, [open, activeIndex]);

  if (!open) return null;

  const executeItem = (item: PaletteItem | undefined) => {
    if (!item) return;
    item.run();
    dispatch({ type: 'SET_COMMAND_PALETTE', open: false });
  };

  return (
    <div
      className="palette-backdrop"
      onMouseDown={() => dispatch({ type: 'SET_COMMAND_PALETTE', open: false })}
      role="presentation"
    >
      <div
        className="palette-dialog ui-popover-enter"
        role="dialog"
        aria-modal="true"
        aria-label="Command Palette"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            dispatch({ type: 'SET_COMMAND_PALETTE', open: false });
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActiveIndex((i) => (i + 1) % Math.max(1, items.length));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActiveIndex((i) => (i - 1 + items.length) % Math.max(1, items.length));
          } else if (e.key === 'Enter') {
            e.preventDefault();
            executeItem(items[activeIndex]);
          }
        }}
      >
        <div className="palette-input-row">
          <Search size={16} strokeWidth={1.5} className="ui-icon" />
          <input
            ref={inputRef}
            type="text"
            className="palette-input"
            placeholder="Search presets, layers, shortcuts or MCP prompt..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <span className="palette-esc mono">ESC</span>
        </div>

        <div className="palette-results" role="listbox">
          {items.length === 0 ? (
            <div className="palette-empty">No results found</div>
          ) : (
            items.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={idx === activeIndex}
                className={`palette-item ${idx === activeIndex ? 'is-active' : ''}`}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => executeItem(item)}
              >
                <span className="palette-item-left">
                  {item.icon}
                  <span className="palette-item-label">{item.label}</span>
                  {item.hint && <span className="palette-item-hint">{item.hint}</span>}
                </span>
                <span className="palette-item-right">
                  <span className="palette-group-tag">{item.group}</span>
                  {item.shortcut && <kbd className="kbd-hint mono">{item.shortcut}</kbd>}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
