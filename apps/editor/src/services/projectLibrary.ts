import { AssetSchema, LayerSchema } from '@speed-motion/schema';
import type { Asset, Layer, ProjectMeta } from '../types/motion';

/**
 * Local project library: lives in the browser's IndexedDB (no API) and can be
 * exported/imported as a `.motion.json` file.
 */
export interface ProjectFile {
  kind: 'speed-motion-project';
  version: 1;
  project: ProjectMeta;
  layers: Layer[];
  assets: Asset[];
  workArea: [number, number];
}

export interface ProjectEntry {
  id: string;
  name: string;
  updatedAt: number;
  data: ProjectFile;
}

// the product's first name: changing it would hide the projects already saved in the browser
const DB_NAME = 'motion-mcp';
/** the second one marks files saved before the rename */
const PROJECT_KINDS: readonly unknown[] = ['speed-motion-project', 'motion-mcp-project'];
const STORE = 'projects';
const CURRENT_KEY = 'motion.currentProjectId';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = run(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export const newProjectId = () => `proj_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export async function listProjects(): Promise<ProjectEntry[]> {
  const all = await tx<ProjectEntry[]>('readonly', (s) => s.getAll());
  return all.sort((a, b) => b.updatedAt - a.updatedAt);
}
export const getProject = (id: string) => tx<ProjectEntry | undefined>('readonly', (s) => s.get(id));
export const putProject = (entry: ProjectEntry) => tx('readwrite', (s) => s.put(entry)).then(() => undefined);
export const deleteProject = (id: string) => tx('readwrite', (s) => s.delete(id)).then(() => undefined);

export function getCurrentProjectId(): string | null {
  try {
    return localStorage.getItem(CURRENT_KEY);
  } catch {
    return null;
  }
}
export function setCurrentProjectId(id: string | null): void {
  try {
    if (id) localStorage.setItem(CURRENT_KEY, id);
    else localStorage.removeItem(CURRENT_KEY);
  } catch {
    /* no storage */
  }
}

// ---------- file ----------

/** blob: disappears on page reload, becomes a data URL so the project is self contained. */
async function inlineBlob(url: string | undefined): Promise<string | undefined> {
  if (!url || !url.startsWith('blob:')) return url;
  try {
    const blob = await (await fetch(url)).blob();
    return await new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.onerror = () => reject(r.error);
      r.readAsDataURL(blob);
    });
  } catch {
    return url;
  }
}

export async function buildProjectFile(
  project: ProjectMeta,
  layers: Layer[],
  assets: Asset[],
  workArea: [number, number],
): Promise<ProjectFile> {
  const cache = new Map<string, string | undefined>();
  const inline = async (u: string | undefined) => {
    if (!u || !u.startsWith('blob:')) return u;
    if (!cache.has(u)) cache.set(u, await inlineBlob(u));
    return cache.get(u);
  };
  const outLayers = await Promise.all(layers.map(async (l) => ({ ...l, mediaUrl: await inline(l.mediaUrl) })));
  const outAssets = await Promise.all(
    assets.map(async (a) => {
      const { uploadProgress: _p, ...rest } = a;
      void _p;
      return { ...rest, url: (await inline(a.url)) ?? a.url };
    }),
  );
  return { kind: 'speed-motion-project', version: 1, project, layers: outLayers, assets: outAssets, workArea };
}

/** Validates and normalizes (schema defaults) the content of a project file. Throws with a readable message. */
export function parseProjectFile(raw: unknown): ProjectFile {
  const o = raw as Partial<ProjectFile> | null;
  if (!o || !PROJECT_KINDS.includes(o.kind) || !o.project || !Array.isArray(o.layers)) {
    throw new Error('This file is not a Speed Motion project.');
  }
  const layers = LayerSchema.array().safeParse(upgradeOldNames(o.layers));
  if (!layers.success) throw new Error('Project layers are invalid or from an incompatible version.');
  const assets = AssetSchema.array().safeParse(o.assets ?? []);
  const p = o.project;
  const project: ProjectMeta = {
    name: String(p.name ?? 'Project imported'),
    width: Number(p.width) || 1920,
    height: Number(p.height) || 1080,
    fps: Number(p.fps) || 30,
    totalFrames: Number(p.totalFrames) || 90,
    background: String(p.background ?? '#111318'),
    ...(Number(p.shutter) > 0 ? { shutter: Math.min(2, Number(p.shutter)) } : {}),
  };
  const wa = o.workArea;
  return {
    kind: 'speed-motion-project',
    version: 1,
    project,
    layers: layers.data as Layer[],
    assets: assets.success ? (assets.data as Asset[]) : [],
    workArea: Array.isArray(wa) && wa.length === 2 ? [Number(wa[0]) || 0, Number(wa[1]) || project.totalFrames] : [0, project.totalFrames],
  };
}

export function downloadProjectFile(file: ProjectFile): void {
  const blob = new Blob([JSON.stringify(file)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${file.project.name.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'projeto'}.motion.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function readProjectFile(file: File): Promise<ProjectFile> {
  let raw: unknown;
  try {
    raw = JSON.parse(await file.text());
  } catch {
    throw new Error('Invalid file (not JSON).');
  }
  return parseProjectFile(raw);
}

/** Projects saved before the counter flag was renamed. */
const upgradeOldNames = (layers: unknown[]): unknown => JSON.parse(JSON.stringify(layers).replaceAll('"formatPtBr":', '"thousands":').replaceAll('"suave-70"', '"smooth-70"'));
