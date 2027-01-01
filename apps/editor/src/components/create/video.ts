/** Plan → video ready to play in the browser: loads fonts, builds and normalizes the layers. */
import { ICON_FONT } from '../../video/components';
import { browserMetrics, build, type Assembly } from '../../video/build';
import type { Plan } from '../../video/plan';
import type { ToolCall } from '@speed-motion/ai';
import { apply } from '../../ai/apply';
import { loadGoogleFont } from '../../services/fontsService';
import { parseProjectFile } from '../../services/projectLibrary';
import { preloadLayerImages } from '../../services/exportService';
import type { Asset, Layer, ProjectMeta } from '../../types/motion';

type Scenes = Extract<Assembly, { ok: true }>['scenes'];

export interface Video {
  plan: Plan;
  project: ProjectMeta;
  layers: Layer[];
  scenes: Scenes;
  images: Map<string, HTMLImageElement>;
  /** files imported in the full editor (images, audio) */
  assets?: Asset[];
  /** has adjustments made in the editor, which rebuilding from the plan does not redo */
  noEditor?: boolean;
}

/** The video as it came back from the full editor: new layers, and scenes at the times they ended up. */
export async function withEdits(video: Video, edited: { project: ProjectMeta; layers: Layer[]; assets: Asset[] }): Promise<Video> {
  const { cache } = await preloadLayerImages(edited.layers);
  const scenes = video.scenes.map((scene, i) => {
    const grupo = edited.layers.find((l) => l.isGroup && l.name.startsWith(`Scene ${String(i + 1).padStart(2, '0')} `));
    const last = edited.project.totalFrames - 1;
    return grupo ? { ...scene, from: Math.min(grupo.startFrame, last), until: Math.min(grupo.endFrame, last) } : scene;
  });
  return { ...video, project: edited.project, layers: edited.layers, assets: edited.assets, scenes, images: cache, noEditor: true };
}

let icons: Promise<unknown> | null = null;
function loadIcons() {
  return (icons ??= new Promise((ok) => {
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = 'https://fonts.googleapis.com/icon?family=Material+Icons+Outlined';
    css.onload = css.onerror = ok;
    document.head.append(css);
  }));
}

async function loadFonts(plan: Plan) {
  const { title, body, mono, titleWeight, textWeight, buttonWeight } = plan.brand.theme;
  // the weight the site uses (e.g. 300, light) must be requested too; what ships with the app needs no network
  const weights = [400, 500, 600, 700, ...[titleWeight, textWeight, buttonWeight].filter((p): p is number => !!p)];
  await Promise.all([title, body, mono].filter((f) => !['Plus Jakarta Sans', 'Inter', 'Geist Mono'].includes(f)).map((f) => loadGoogleFont(f, weights)));
  await loadIcons();
  await Promise.all(
    [`${titleWeight ?? 700} 60px "${title}"`, `700 60px "${title}"`, `500 60px "${title}"`, `${textWeight ?? 400} 30px "${body}"`, `${buttonWeight ?? 600} 30px "${body}"`, `400 30px "${body}"`, `600 30px "${body}"`, `500 30px "${mono}"`, `400 30px "${ICON_FONT}"`].map((f) =>
      document.fonts.load(f, 'AãçéêíõÁ?.0123').catch(() => []),
    ),
  );
}

/** Applies one change at a time and keeps only the ones the video accepts. */
export async function whatFits(plan: Plan, calls: ToolCall[]) {
  const done: ToolCall[] = [];
  const reasons = new Set<string>();
  for (const call of calls) {
    const attempt = apply(plan, call);
    const r = await generateVideo(attempt);
    if (r.ok) {
      plan = attempt;
      done.push(call);
    } else r.errors.forEach((e) => reasons.add(e));
  }
  return { plan, done, reasons: [...reasons] };
}

export async function generateVideo(plan: Plan): Promise<{ ok: true; video: Video } | { ok: false; errors: string[] }> {
  await loadFonts(plan);
  const m = build(plan, browserMetrics(plan.brand.theme.title));
  if (!m.ok) return m;
  const { project, layers } = parseProjectFile(JSON.parse(JSON.stringify({ kind: 'speed-motion-project', project: m.project, layers: m.layers })));
  const { cache } = await preloadLayerImages(layers);
  return { ok: true, video: { plan, project, layers, scenes: m.scenes, images: cache } };
}
