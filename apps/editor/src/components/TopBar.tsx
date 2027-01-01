import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Command,
  Download,
  FolderOpen,
  MoreHorizontal,
  PanelLeft,
  PanelRight,
  RotateCcw,
  Sun,
  Moon,
  Trash2,
} from 'lucide-react';
import { Dots } from './create/Dots';
import { Brand } from './brand/Brand';
import type { Composition, Layer, ProjectMeta, ThemeMode } from '../types/motion';
import type { EditorAction } from '../state/editorReducer';
import { exportCompositionToMp4 } from '../services/exportService';

interface TopBarProps {
  project: ProjectMeta;
  layers: Layer[];
  compositions?: Composition[];
  theme: ThemeMode;
  leftCollapsed: boolean;
  rightCollapsed: boolean;
  onOpenProjects?: () => void;
  onCreate?: () => void;
  dispatch: React.Dispatch<EditorAction>;
}

const RES_PRESETS = [
  { label: '1920 × 1080', width: 1920, height: 1080 },
  { label: '1080 × 1080', width: 1080, height: 1080 },
  { label: '1080 × 1920', width: 1080, height: 1920 },
  { label: '1280 × 720', width: 1280, height: 720 },
];

const FPS_OPTIONS = [24, 25, 30, 50, 60];

function formatDuration(frames: number, fps: number): string {
  const s = frames / fps;
  return `${Number.isInteger(s) ? s : s.toFixed(1)}s`;
}

export const TopBar: React.FC<TopBarProps> = ({
  project,
  layers,
  compositions = [],
  theme,
  leftCollapsed,
  rightCollapsed,
  onOpenProjects,
  onCreate,
  dispatch,
}) => {
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(project.name);
  const [resOpen, setResOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportFormat, setExportFormat] = useState<'mp4' | 'lottie' | 'svg'>('mp4');
  const exportAbortRef = useRef<AbortController | null>(null);

  const nameInputRef = useRef<HTMLInputElement>(null);
  const resRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const exportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setDraftName(project.name);
  }, [project.name]);

  useEffect(() => {
    if (editingName) {
      nameInputRef.current?.focus();
      nameInputRef.current?.select();
    }
  }, [editingName]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (resRef.current && !resRef.current.contains(target)) setResOpen(false);
      if (menuRef.current && !menuRef.current.contains(target)) setMenuOpen(false);
      if (exportRef.current && !exportRef.current.contains(target)) setExportOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const commitName = () => {
    const trimmed = draftName.trim();
    if (trimmed && trimmed !== project.name) {
      dispatch({ type: 'UPDATE_PROJECT', patch: { name: trimmed } });
    } else {
      setDraftName(project.name);
    }
    setEditingName(false);
  };

  const handleExport = async () => {
    setExporting(true);
    setExportProgress(0);
    setExportError(null);

    if (exportFormat === 'mp4') {
      const controller = new AbortController();
      exportAbortRef.current = controller;
      try {
        const blob = await exportCompositionToMp4(project, layers, compositions, {
          onProgress: (pct) => setExportProgress(pct),
          signal: controller.signal,
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${project.name}.mp4`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        dispatch({
          type: 'ADD_TOAST',
          message: 'MP4 exportado',
          detail: `${project.name}.mp4`,
        });
        setExportOpen(false);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          dispatch({ type: 'ADD_TOAST', message: 'Export canceled' });
        } else {
          const msg =
            err instanceof Error
              ? err.message
              : 'Codec not supported in this browser.';
          setExportError(msg);
          dispatch({
            type: 'ADD_TOAST',
            message: 'MP4 export failed',
            detail: msg,
          });
        }
      } finally {
        exportAbortRef.current = null;
        setExporting(false);
      }
      return;
    }

    window.setTimeout(() => {
      setExporting(false);
      setExportOpen(false);
      dispatch({
        type: 'ADD_TOAST',
        message: 'Export finished',
        detail: `${project.name}.${exportFormat === 'lottie' ? 'json' : exportFormat}`,
      });
    }, 450);
  };

  const handleCancelExport = () => {
    exportAbortRef.current?.abort();
  };

  return (
    <header className="topbar" role="banner">
      <div className="topbar-left">
        <Brand className="topbar-brand" />
        <button
          type="button"
          className="icon-btn"
          onClick={() => dispatch({ type: 'TOGGLE_LEFT_PANEL' })}
          title={leftCollapsed ? 'Show left panel ([)' : 'Collapse left panel ([)'}
          aria-label="Toggle left panel"
        >
          <PanelLeft size={16} strokeWidth={1.5} className="ui-icon" />
        </button>

        {editingName ? (
          <input
            ref={nameInputRef}
            className="project-name-input"
            value={draftName}
            onChange={(e) => setDraftName(e.target.value)}
            onBlur={commitName}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitName();
              if (e.key === 'Escape') {
                setDraftName(project.name);
                setEditingName(false);
              }
            }}
            aria-label="Project name"
          />
        ) : (
          <button
            type="button"
            className="project-name-btn"
            onClick={() => setEditingName(true)}
            title="Click to edit the project name"
          >
            {project.name}
          </button>
        )}
      </div>

      <div className="topbar-center" ref={resRef}>
        <button
          type="button"
          className="meta-trigger tabular"
          onClick={() => setResOpen((v) => !v)}
          aria-expanded={resOpen}
          title="Composition settings"
        >
          {project.width} × {project.height} · {project.fps} fps · {formatDuration(project.totalFrames, project.fps)}
        </button>

        {resOpen && (
          <div className="popover ui-popover-enter res-popover" role="dialog" aria-label="Composition">
            <div className="popover-section-label">Resolution</div>
            <div className="popover-list">
              {RES_PRESETS.map((preset) => {
                const active =
                  project.width === preset.width && project.height === preset.height;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    className={`popover-item ${active ? 'is-active' : ''}`}
                    onClick={() => {
                      dispatch({
                        type: 'UPDATE_PROJECT',
                        patch: { width: preset.width, height: preset.height },
                      });
                      setResOpen(false);
                    }}
                  >
                    <span className="tabular">{preset.label}</span>
                    {active && <Check size={14} strokeWidth={1.5} />}
                  </button>
                );
              })}
            </div>
            <div className="popover-divider" />
            <div className="popover-section-label">Duration</div>
            <div className="popover-duration">
              <input
                key={project.totalFrames}
                type="number"
                min={0.1}
                step={0.5}
                className="popover-duration-input tabular"
                defaultValue={Math.round((project.totalFrames / project.fps) * 100) / 100}
                aria-label="Composition duration in seconds"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                }}
                onBlur={(e) => {
                  const sec = parseFloat(e.target.value);
                  if (!Number.isFinite(sec) || sec <= 0) {
                    e.target.value = String(Math.round((project.totalFrames / project.fps) * 100) / 100);
                    return;
                  }
                  const frames = Math.max(1, Math.round(sec * project.fps));
                  if (frames !== project.totalFrames) {
                    dispatch({ type: 'UPDATE_PROJECT', patch: { totalFrames: frames } });
                  }
                }}
              />
              <span className="popover-duration-unit">s · {project.totalFrames} frames</span>
            </div>
            <div className="popover-divider" />
            <div className="popover-section-label">Frame rate</div>
            <div className="fps-options" role="group" aria-label="Frame rate">
              {FPS_OPTIONS.map((f) => (
                <button
                  key={f}
                  type="button"
                  className={`fps-chip tabular ${project.fps === f ? 'is-active' : ''}`}
                  onClick={() => dispatch({ type: 'SET_FPS', fps: f })}
                >
                  {f}
                </button>
              ))}
            </div>
            <div className="popover-hint">When changed, animations keep their timing in seconds.</div>
          </div>
        )}
      </div>

      <div className="topbar-right">
        {onCreate && (
          <button type="button" className="btn-create" onClick={onCreate}>
            <Dots />
            Create with AI
          </button>
        )}
        <div className="popover-anchor" ref={menuRef}>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label="More options"
            aria-expanded={menuOpen}
            title="Menu and shortcuts"
          >
            <MoreHorizontal size={16} strokeWidth={1.5} className="ui-icon" />
          </button>

          {menuOpen && (
            <div className="popover ui-popover-enter menu-popover" role="menu">
              <button
                type="button"
                className="popover-item"
                role="menuitem"
                onClick={() => {
                  onOpenProjects?.();
                  setMenuOpen(false);
                }}
              >
                <span className="menu-item-left">
                  <FolderOpen size={14} strokeWidth={1.5} className="ui-icon" />
                  Projects…
                </span>
                <span className="kbd-hint mono">⌘O</span>
              </button>
              <div className="popover-divider" />
              <button
                type="button"
                className="popover-item"
                role="menuitem"
                onClick={() => {
                  dispatch({ type: 'SET_COMMAND_PALETTE', open: true });
                  setMenuOpen(false);
                }}
              >
                <span className="menu-item-left">
                  <Command size={14} strokeWidth={1.5} className="ui-icon" />
                  Command Palette
                </span>
                <span className="kbd-hint mono">⌘K</span>
              </button>
              <button
                type="button"
                className="popover-item"
                role="menuitem"
                onClick={() => {
                  dispatch({ type: 'TOGGLE_THEME' });
                  setMenuOpen(false);
                }}
              >
                <span className="menu-item-left">
                  {theme === 'dark' ? (
                    <Sun size={14} strokeWidth={1.5} className="ui-icon" />
                  ) : (
                    <Moon size={14} strokeWidth={1.5} className="ui-icon" />
                  )}
                  {theme === 'dark' ? 'Light theme' : 'Dark theme'}
                </span>
              </button>
              <div className="popover-divider" />
              <button
                type="button"
                className="popover-item"
                role="menuitem"
                onClick={() => {
                  dispatch({ type: 'LOAD_DEMO_SCENE' });
                  dispatch({ type: 'ADD_TOAST', message: 'Demo scene loaded' });
                  setMenuOpen(false);
                }}
              >
                <span className="menu-item-left">
                  <RotateCcw size={14} strokeWidth={1.5} className="ui-icon" />
                  Load demo scene
                </span>
              </button>
              <button
                type="button"
                className="popover-item"
                role="menuitem"
                onClick={() => {
                  dispatch({ type: 'CLEAR_SCENE' });
                  dispatch({ type: 'ADD_TOAST', message: 'Canvas cleared' });
                  setMenuOpen(false);
                }}
              >
                <span className="menu-item-left">
                  <Trash2 size={14} strokeWidth={1.5} className="ui-icon" />
                  New empty canvas
                </span>
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          className="icon-btn"
          onClick={() => dispatch({ type: 'TOGGLE_RIGHT_PANEL' })}
          title={rightCollapsed ? 'Show inspector (])' : 'Collapse inspector (])'}
          aria-label="Toggle right panel"
        >
          <PanelRight size={16} strokeWidth={1.5} className="ui-icon" />
        </button>

        <div className="popover-anchor" ref={exportRef}>
          <button
            type="button"
            className="btn-export"
            onClick={() => setExportOpen((v) => !v)}
            aria-expanded={exportOpen}
          >
            Export
          </button>

          {exportOpen && (
            <div className="popover ui-popover-enter export-popover" role="dialog" aria-label="Export">
              <div className="popover-section-label">Format</div>
              <div className="popover-list">
                {(
                  [
                    { id: 'mp4', label: 'MP4 (H.264 + AAC)', meta: 'Mediabunny' },
                    { id: 'lottie', label: 'Lottie JSON', meta: 'Interactive vector' },
                    { id: 'svg', label: 'Animated SVG', meta: 'SMIL / CSS' },
                  ] as const
                ).map((fmt) => (
                  <button
                    key={fmt.id}
                    type="button"
                    className={`popover-item ${exportFormat === fmt.id ? 'is-active' : ''}`}
                    onClick={() => setExportFormat(fmt.id)}
                  >
                    <span>{fmt.label}</span>
                    <span className="muted-meta">{fmt.meta}</span>
                  </button>
                ))}
              </div>
              <div className="popover-divider" />
              {exportError && (
                <div className="export-error-msg" role="alert">
                  {exportError}
                </div>
              )}
              {exporting ? (
                <div className="export-progress-wrap">
                  <div className="export-progress-header">
                    <span>Rendering...</span>
                    <span className="tabular">{exportProgress}%</span>
                  </div>
                  <div className="export-progress-track">
                    <div
                      className="export-progress-fill"
                      style={{ width: `${exportProgress}%` }}
                    />
                  </div>
                  <button
                    type="button"
                    className="btn-ghost-sm export-cancel-btn"
                    onClick={handleCancelExport}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="btn-export-confirm"
                  onClick={handleExport}
                >
                  <Download size={14} strokeWidth={1.5} />
                  <span>Render {exportFormat.toUpperCase()}</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
