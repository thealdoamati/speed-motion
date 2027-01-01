/** Image sent by the person: checks the type, downsizes and keeps it as a data URL (fits in the plan and .motion.json). */
import { IMAGE_LIMIT, type PlanImage } from '../../video/image';

const MAX_SIDE = 1600;
export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

const load = (url: string) =>
  new Promise<HTMLImageElement>((ok, error) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => error(new Error('Could not open this image.'));
    img.src = url;
  });

/**
 * How much of the image is transparent (alpha below 200, from 0 to 1). Pure: receives RGBA pixels. An ordinary photo gives 0; a PNG with
 * rounded corners, a badge or a cutout product gives something. The count covers the whole image, not just the border: rounded
 * corners are a small fraction of the border and the photo already should not get the white box around it.
 */
export function transparentRatio(rgba: Uint8ClampedArray | number[]): number {
  const total = rgba.length / 4;
  let empties = 0;
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i] < 200) empties++;
  return total ? empties / total : 0;
}

/** With this much transparency (or more) the image goes loose, without the card box. */
export const MIN_TRANSPARENCY = 0.002;

/** Does the image have transparent areas? Cutout product, badge, rounded corner photo (PNG or WebP) do; ordinary photos do not. */
export function hasTransparency(img: CanvasImageSource & { width?: number; height?: number }): boolean {
  const side = 64;
  const screen = Object.assign(document.createElement('canvas'), { width: side, height: side });
  const ctx = screen.getContext('2d', { willReadFrequently: true });
  if (!ctx) return false;
  ctx.drawImage(img, 0, 0, side, side);
  return transparentRatio(ctx.getImageData(0, 0, side, side).data) >= MIN_TRANSPARENCY;
}

/** The thumbnail sent for description: longest side 512 px, JPEG, well below the route limit. */
const THUMBNAIL_SIDE = 512;

/**
 * A short sentence about the photo, requested once on upload (a small call). Without API, without answer or
 * taking too long, returns empty and the file name takes its place (`descricaoDe`).
 */
export async function describeImage(url: string): Promise<string> {
  try {
    const img = await load(url);
    const k = Math.min(1, THUMBNAIL_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const screen = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(img.naturalWidth * k)), height: Math.max(1, Math.round(img.naturalHeight * k)) });
    const ctx = screen.getContext('2d');
    if (!ctx) return '';
    // cutout PNG: white background, so the AI sees the product and not a black square
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, screen.width, screen.height);
    ctx.drawImage(img, 0, 0, screen.width, screen.height);
    const answer = await fetch('/api/ai/describe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: screen.toDataURL('image/jpeg', 0.7) }),
      signal: AbortSignal.timeout(8000),
    });
    const body = (await answer.json().catch(() => null)) as { description?: unknown } | null;
    return answer.ok && typeof body?.description === 'string' ? body.description.slice(0, 80) : '';
  } catch {
    return '';
  }
}

/** Reads the file, downsizes the photo and attaches the short description (if the AI is on). */
export async function readImage(file: File): Promise<PlanImage> {
  const image = await shrinkImage(file);
  const description = await describeImage(image.url);
  return description ? { ...image, description } : image;
}

/** Reads the file, downsizes the longest side to 1600 px and lowers quality until it fits the limit. */
async function shrinkImage(file: File): Promise<PlanImage> {
  if (!IMAGE_TYPES.includes(file.type)) throw new Error('Use a PNG, JPEG or WebP image.');
  if (file.size > 25_000_000) throw new Error('This image is too large (25 MB at most).');
  const origin = URL.createObjectURL(file);
  try {
    const img = await load(origin);
    let side = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    for (let attempt = 0; attempt < 5; attempt++) {
      const [w, h] = [Math.max(1, Math.round(img.naturalWidth * side)), Math.max(1, Math.round(img.naturalHeight * side))];
      const screen = document.createElement('canvas');
      screen.width = w;
      screen.height = h;
      screen.getContext('2d')!.drawImage(img, 0, 0, w, h);
      const transparent = file.type !== 'image/jpeg' && hasTransparency(screen);
      for (const quality of [0.88, 0.75, 0.6]) {
        const url = screen.toDataURL('image/webp', quality);
        if (url.startsWith('data:image/webp') && url.length <= IMAGE_LIMIT) return { name: file.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'Image', url, width: w, height: h, ...(transparent && { transparent }) };
      }
      side *= 0.75;
    }
    throw new Error('Could not make this image small enough.');
  } finally {
    URL.revokeObjectURL(origin);
  }
}

/** Short id for the image in the plan. */
export const nextImageId = (existing: string[]) => {
  let n = existing.length + 1;
  while (existing.includes(`i${n}`)) n++;
  return `i${n}`;
};

/** Width and height of an image that came as a data URL (site ones arrive with only the address). */
export async function measureImage(url: string): Promise<{ width: number; height: number; transparent?: boolean }> {
  const img = await load(url);
  const transparent = !url.startsWith('data:image/jpeg') && hasTransparency(img);
  return { width: img.naturalWidth, height: img.naturalHeight, ...(transparent && { transparent }) };
}

const LOGO_SIDE = 800;
const LOGO_LIMIT = 700_000;

/**
 * A logo sent as a bitmap (PNG, JPEG, WebP): becomes an SVG that only holds the image, like the bitmap logo read from a site,
 * to enter the video like other logos. `data-alpha` says the background is transparent (it can be painted white).
 * WebP keeps transparency; only JPEG, which never has it, goes as JPEG.
 */
export async function imageLogo(file: File): Promise<string> {
  if (!IMAGE_TYPES.includes(file.type)) throw new Error('Use a logo in SVG, PNG, JPEG or WebP.');
  const origin = URL.createObjectURL(file);
  try {
    const img = await load(origin);
    let side = Math.min(1, LOGO_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    for (let attempt = 0; attempt < 4; attempt++) {
      const [w, h] = [Math.max(1, Math.round(img.naturalWidth * side)), Math.max(1, Math.round(img.naturalHeight * side))];
      const screen = Object.assign(document.createElement('canvas'), { width: w, height: h });
      screen.getContext('2d')!.drawImage(img, 0, 0, w, h);
      const alpha = file.type !== 'image/jpeg' && hasTransparency(screen);
      const url = screen.toDataURL(file.type === 'image/jpeg' ? 'image/jpeg' : 'image/webp', 0.9);
      if (/^data:image\/(?:jpeg|webp);base64,/.test(url) && url.length <= LOGO_LIMIT) {
        return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"${alpha ? ' data-alpha="1"' : ''}><image href="${url}" width="${w}" height="${h}"/></svg>`;
      }
      side *= 0.7;
    }
    throw new Error('Could not make this logo small enough.');
  } finally {
    URL.revokeObjectURL(origin);
  }
}
