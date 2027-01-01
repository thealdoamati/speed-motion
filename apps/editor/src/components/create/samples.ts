/**
 * Card samples for the gallery: each is a real scene, built by the code with the video brand,
 * only without the fluid background (expensive) and with the example card.
 */
import { CATALOG, type CardKind } from '@speed-motion/ai';
import { preloadLayerImages, renderFrame } from '../../services/exportService';
import type { Layer, ProjectMeta } from '../../types/motion';
import { browserMetrics, build } from '../../video/build';
import type { Scene, Brand, Plan } from '../../video/plan';

export interface Sample {
  project: ProjectMeta;
  layers: Layer[];
  from: number;
  end: number;
  /** the part of the frame the thumbnail shows (the phone is tall and needs a bigger crop) */
  crop?: { x: number; y: number; w: number; h: number };
  /** the layer images, already loaded (without them photos and SVGs do not draw) */
  images?: Map<string, HTMLImageElement>;
}

/** Loads the sample images before drawing. */
export async function prepare(a: Sample): Promise<Sample> {
  a.images = (await preloadLayerImages(a.layers)).cache;
  return a;
}

/** Flat color representing the scene background. */
export function backgroundColor(background: Scene['background'], { theme, dark }: Brand): string {
  if (background === 'dark' || background === 'flat_dark') return dark;
  if (background === 'flat_highlight') return theme.softAccent;
  if (background === 'flat_support') return theme.softSuccess;
  return theme.background;
}

export function cardSample(plan: Plan, type: CardKind, background: Scene['background'], extra: object = {}): Sample | null {
  // the image card shows the first video photo (or the landscape drawing, if none)
  const photo = type === 'image' && plan.images ? { file: Object.keys(plan.images)[0] ?? 'i1' } : {};
  const scene = { template: 'phrase', name: type, background, text: 'This is how it looks.', card: JSON.parse(JSON.stringify({ type, ...CATALOG[type].example, ...photo, ...extra })) } as Scene;
  const m = build({ ...plan, name: 'Sample', scenes: [scene] }, browserMetrics(plan.brand.theme.title));
  if (!m.ok) return null;
  return {
    project: { ...m.project, background: backgroundColor(background, plan.brand) },
    layers: m.layers.filter((l) => l.name !== 'Fluid background').map((l) => ({ ...l, motionBlur: false })),
    from: m.scenes[0].from,
    end: m.scenes[0].until,
    // tall cards (phone, photo with text) need a bigger crop
    ...(type === 'image' && { crop: (extra as { frame?: string }).frame === 'phone' ? { x: 210, y: 90, w: 1500, h: 875 } : { x: 310, y: 120, w: 1300, h: 758 } }),
  };
}

let big: HTMLCanvasElement | undefined;
/** The part of the frame where the card lives: title and card, without the spare edges. */
const CROP = { x: 360, y: 190, w: 1200, h: 700 };

function draw(destination: CanvasRenderingContext2D, a: Sample, frame: number, width: number, height: number) {
  big ??= Object.assign(document.createElement('canvas'), { width: 1920, height: 1080 });
  const g = big.getContext('2d');
  if (!g) return;
  renderFrame(g, frame, a.project, a.layers, [], a.images ?? new Map());
  const r = a.crop ?? CROP;
  destination.drawImage(big, r.x, r.y, r.w, r.h, 0, 0, width, height);
}

const storedList = new Map<string, string>();

/** Thumbnail (image) of the settled card. Cached by brand, background and card: reopening is instant. */
export async function thumbnail(plan: Plan, type: CardKind, background: Scene['background'], extra: object = {}): Promise<string> {
  const key = JSON.stringify([plan.brand.theme, plan.brand.dark, plan.brand.glow, background, type, extra, Object.keys(plan.images ?? {}).join()]);
  const doneOne = storedList.get(key);
  if (doneOne !== undefined) return doneOne;
  const without = cardSample(plan, type, background, extra);
  const a = without && (await prepare(without));
  let url = '';
  if (a) {
    const c = Object.assign(document.createElement('canvas'), { width: 480, height: 280 });
    const ctx = c.getContext('2d');
    if (ctx) {
      draw(ctx, a, a.end - 2, 480, 280);
      url = c.toDataURL('image/jpeg', 0.85);
    }
  }
  storedList.set(key, url);
  return url;
}

/** Plays the sample in a loop, with a pause at the end to allow reading. Returns a stopper. */
export function play(canvas: HTMLCanvasElement, a: Sample): () => void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};
  const { fps } = a.project;
  const pause = Math.round(fps * 1.2);
  const total = a.end - a.from + pause;
  const start = performance.now();
  let id = 0;
  const step = () => {
    const board = Math.floor(((performance.now() - start) / 1000) * fps) % total;
    draw(ctx, a, Math.min(a.from + board, a.end - 2), canvas.width, canvas.height);
    id = requestAnimationFrame(step);
  };
  id = requestAnimationFrame(step);
  return () => cancelAnimationFrame(id);
}
