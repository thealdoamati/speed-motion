import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Download, FilePlus2, Save, Trash2, Upload, X } from 'lucide-react';
import type { Asset, Layer, ProjectMeta } from '../types/motion';
import type { EditorAction } from '../state/editorReducer';
import {
  buildProjectFile,
  deleteProject,
  downloadProjectFile,
  getProject,
  listProjects,
  newProjectId,
  putProject,
  readProjectFile,
  setCurrentProjectId,
  type ProjectEntry,
  type ProjectFile,
} from '../services/projectLibrary';

export interface CurrentProjectData {
  project: ProjectMeta;
  layers: Layer[];
  assets: Asset[];
  workArea: [number, number];
}

interface Props {
  currentId: string | null;
  getCurrent: () => CurrentProjectData;
  setCurrentId: (id: string | null) => void;
  dispatch: React.Dispatch<EditorAction>;
  onClose: () => void;
}

const EMPTY_PROJECT: ProjectMeta = {
  name: 'New project',
  width: 1920,
  height: 1080,
  fps: 30,
  totalFrames: 90,
  background: '#111318',
};

const when = (t: number) =>
  new Date(t).toLocaleString('en-US', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Saves the current project to the local library (creates an id the first time). Returns the id used. */
export async function saveCurrentProject(cur: CurrentProjectData, id: string | null): Promise<string> {
  const pid = id ?? newProjectId();
  const data = await buildProjectFile(cur.project, cur.layers, cur.assets, cur.workArea);
  await putProject({ id: pid, name: cur.project.name, updatedAt: Date.now(), data });
  setCurrentProjectId(pid);
  return pid;
}

export const ProjectsModal: React.FC<Props> = ({ currentId, getCurrent, setCurrentId, dispatch, onClose }) => {
  const [entries, setEntries] = useState<ProjectEntry[]>([]);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(() => void listProjects().then(setEntries).catch(() => setEntries([])), []);
  useEffect(refresh, [refresh]);

  const toast = (message: string, detail?: string) => dispatch({ type: 'ADD_TOAST', message, detail });

  const load = (id: string, f: ProjectFile) => {
    dispatch({ type: 'LOAD_PROJECT', project: f.project, layers: f.layers, assets: f.assets, workArea: f.workArea });
    setCurrentProjectId(id);
    setCurrentId(id);
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      toast('Could not finish', err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(false);
      refresh();
    }
  };

  const save = () =>
    run(async () => {
      const id = await saveCurrentProject(getCurrent(), currentId);
      setCurrentId(id);
      toast('Project saved');
    });

  const create = () =>
    run(async () => {
      const id = newProjectId();
      const file: ProjectFile = { kind: 'speed-motion-project', version: 1, project: EMPTY_PROJECT, layers: [], assets: [], workArea: [0, EMPTY_PROJECT.totalFrames] };
      await putProject({ id, name: file.project.name, updatedAt: Date.now(), data: file });
      load(id, file);
      onClose();
    });

  const open = (id: string) =>
    run(async () => {
      const entry = await getProject(id);
      if (!entry) throw new Error('Project not found.');
      load(id, entry.data);
      onClose();
    });

  const remove = (id: string) =>
    run(async () => {
      await deleteProject(id);
      setConfirmId(null);
      if (id === currentId) {
        setCurrentProjectId(null);
        setCurrentId(null);
      }
      toast('Project deleted');
    });

  const exportFile = (e: ProjectEntry) =>
    run(async () => {
      // the open project may have unsaved changes: export the current state
      const cur = e.id === currentId ? getCurrent() : null;
      downloadProjectFile(cur ? await buildProjectFile(cur.project, cur.layers, cur.assets, cur.workArea) : e.data);
    });

  const importFile = (file: File) =>
    run(async () => {
      const data = await readProjectFile(file);
      const pid = newProjectId();
      await putProject({ id: pid, name: data.project.name, updatedAt: Date.now(), data });
      load(pid, data);
      toast('Project imported', data.project.name);
      onClose();
    });

  return (
    <div className="palette-backdrop" onMouseDown={onClose} role="presentation">
      <div
        className="palette-dialog projects-dialog ui-popover-enter"
        role="dialog"
        aria-modal="true"
        aria-label="Projects"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === 'Escape' && onClose()}
      >
        <div className="projects-head">
          <span className="projects-title">Projects</span>
          <div className="projects-actions">
            <button type="button" className="btn-ghost-sm" onClick={save} disabled={busy} title="Save the current project (Ctrl+S)">
              <Save size={13} strokeWidth={1.5} className="ui-icon" /> Save
            </button>
            <button type="button" className="btn-ghost-sm" onClick={create} disabled={busy}>
              <FilePlus2 size={13} strokeWidth={1.5} className="ui-icon" /> New
            </button>
            <button type="button" className="btn-ghost-sm" onClick={() => fileRef.current?.click()} disabled={busy}>
              <Upload size={13} strokeWidth={1.5} className="ui-icon" /> Import
            </button>
            <button type="button" className="mini-icon-btn" onClick={onClose} aria-label="Close">
              <X size={13} strokeWidth={1.5} className="ui-icon" />
            </button>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void importFile(f);
            }}
          />
        </div>

        {!currentId && (
          <div className="projects-hint">The current project is not in the library yet. Click Save to keep it.</div>
        )}

        <div className="projects-list">
          {entries.length === 0 && <div className="palette-empty">No saved projects yet.</div>}
          {entries.map((e) => {
            const p = e.data.project;
            const isCurrent = e.id === currentId;
            return (
              <div
                key={e.id}
                className={`projects-row ${isCurrent ? 'is-current' : ''}`}
                onClick={() => !isCurrent && void open(e.id)}
              >
                <div className="projects-row-main">
                  <span className="projects-row-name">{e.name}</span>
                  <span className="projects-row-meta">
                    {p.width}×{p.height} · {p.fps} fps · {Math.round((p.totalFrames / p.fps) * 10) / 10}s ·{' '}
                    {e.data.layers.length} layers · {when(e.updatedAt)}
                    {isCurrent ? ' · open' : ''}
                  </span>
                </div>
                <div className="projects-row-actions" onClick={(ev) => ev.stopPropagation()}>
                  {confirmId === e.id ? (
                    <>
                      <span className="projects-confirm">Delete?</span>
                      <button type="button" className="btn-ghost-sm" onClick={() => void remove(e.id)} disabled={busy}>
                        Delete
                      </button>
                      <button type="button" className="btn-ghost-sm" onClick={() => setConfirmId(null)}>
                        Cancel
                      </button>
                    </>
                  ) : (
                    <>
                      <button type="button" className="mini-icon-btn" title="Download file (.motion.json)" onClick={() => void exportFile(e)}>
                        <Download size={13} strokeWidth={1.5} className="ui-icon" />
                      </button>
                      <button type="button" className="mini-icon-btn" title="Delete" onClick={() => setConfirmId(e.id)}>
                        <Trash2 size={13} strokeWidth={1.5} className="ui-icon" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
