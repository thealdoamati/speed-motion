/**
 * Image inside a card: where the photo sits in the frame (crop, zoom and position) and the SVG
 * that draws it. The same math serves the frame, the MP4 and the adjustment thumbnail, so they match.
 */

/** An image stored in the plan: photo sent by the person or read from their site. Never generated. */
export interface PlanImage {
  name: string;
  /** `data:image/png|jpeg|webp;base64,...` */
  url: string;
  width: number;
  height: number;
  /** PNG or WebP with transparent areas (cutout product): needs margin around and fits whole */
  transparent?: boolean;
  /** a short sentence about the photo, made once on upload; guides the AI in choosing where to use each image */
  description?: string;
}

/** What the AI reads about the photo: the description, or the file name when there was none. */
export const descriptionOf = (im: { name: string; description?: string }) => im.description?.trim() || im.name;

/** Only these formats, as data URLs: an outside SVG could carry script. */
export const IMAGE_URL = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
export const IMAGE_LIMIT = 1_400_000;
export const MAX_IMAGES = 8;

export interface Fit {
  shape: 'cover' | 'contain';
  /** 100 = the shape fit; 300 = three times */
  zoom: number;
  /** 0 = touches the left (or top), 50 = center, 100 = right (or bottom) */
  x: number;
  y: number;
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, Number.isFinite(n) ? n : min));

/** Size and top left corner of the image, inside a W × H frame. */
export function imagePosition(img: { width: number; height: number }, frame: { w: number; h: number }, a: Fit) {
  const base = (a.shape === 'cover' ? Math.max : Math.min)(frame.w / img.width, frame.h / img.height);
  const scale = base * (clamp(a.zoom, 100, 400) / 100);
  const [dw, dh] = [img.width * scale, img.height * scale];
  // with spare image, x and y pick the stretch; with too little, it stays in the middle
  const axis = (big: number, box: number, p: number) => (big > box ? -(big - box) * (clamp(p, 0, 100) / 100) : (box - big) / 2);
  return { dw, dh, dx: axis(dw, frame.w, a.x), dy: axis(dh, frame.h, a.y) };
}

export const CORNER_RADIUS = { square: 0, soft: 14, round: 34 } as const;

/** Image area in each frame, in drawing units: the adjustment preview uses the same proportion as the card. */
export const IMAGE_AREA = {
  plain: { w: 420, h: 260 },
  top: { w: 400, h: 230 },
  /** the side by side card photo; the text sits beside it, in a fixed column */
  side: { w: 200, h: 190 },
  browser: { w: 420, h: 250 },
  full: { w: 560, h: 310 },
  /** the phone screen (see `device.ts`) */
  phone: { w: 750, h: 1624 },
} as const;

/** Radii of the four corners, in order: top left, top right, bottom right, bottom left. */
export type Corners = readonly [number, number, number, number];

/** Rectangle with a radius per corner, as an SVG path. */
export function rectPath(x: number, y: number, w: number, h: number, [a, b, c, d]: Corners): string {
  const f = (n: number) => +n.toFixed(2);
  return `M${f(x + a)} ${f(y)}H${f(x + w - b)}A${b} ${b} 0 0 1 ${f(x + w)} ${f(y + b)}V${f(y + h - c)}A${c} ${c} 0 0 1 ${f(x + w - c)} ${f(y + h)}H${f(x + d)}A${d} ${d} 0 0 1 ${f(x)} ${f(y + h - d)}V${f(y + a)}A${a} ${a} 0 0 1 ${f(x + a)} ${f(y)}Z`;
}

/** A whole photo (screenshot, screen, photo) goes up to the card frame without extra margin: the card already follows its format. */
export const FIT_MARGIN = 0;
/** A cutout product (PNG without background) needs less margin: it already has the breathing room of transparency. */
export const PNG_MARGIN = 14;
export const marginOf = (img?: { transparent?: boolean }) => (img?.transparent ? PNG_MARGIN : FIT_MARGIN);

/** Where the photo may sit inside the area: all of it (fill) or minus the margin (fit). */
export function photoBox(area: { w: number; h: number }, shape: Fit['shape'], margin = 0): { x: number; y: number; w: number; h: number } {
  const f = shape === 'contain' ? margin : 0;
  return { x: f, y: f, w: Math.max(1, area.w - 2 * f), h: Math.max(1, area.h - 2 * f) };
}

/**
 * The card adjusts to the photo when it fits whole: a standing bottle gives a portrait card, not a
 * wide strip with spare sides. Filling keeps the frame area.
 */
export function photoArea(area: { w: number; h: number }, img: { width: number; height: number; transparent?: boolean } | undefined, shape: Fit['shape']): { w: number; h: number } {
  if (!img || shape !== 'contain') return area;
  const f = marginOf(img);
  const inside = { w: area.w - 2 * f, h: area.h - 2 * f };
  const scale = Math.min(inside.w / img.width, inside.h / img.height);
  // does not shrink until it vanishes nor exceed the frame area
  return { w: Math.max(160, Math.min(area.w, Math.round(img.width * scale + 2 * f))), h: Math.max(160, Math.min(area.h, Math.round(img.height * scale + 2 * f))) };
}

/** The photo inside a box (x, y, w, h), already positioned and unclipped; empty, a flat block. */
export function photoInBox(img: PlanImage | undefined, box: { x: number; y: number; w: number; h: number }, a: Fit, empty: string): string {
  if (!img || !IMAGE_URL.test(img.url)) {
    // no photo: flat block with a landscape drawing, to show an image goes there
    const { x, y, w, h } = box;
    const m = Math.min(w, h);
    const [cx, cy] = [x + w / 2, y + h / 2];
    return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${empty}"/><circle cx="${cx + m * 0.16}" cy="${cy - m * 0.12}" r="${m * 0.07}" fill="#fff" fill-opacity=".7"/><path d="M${cx - m * 0.3} ${cy + m * 0.22}L${cx - m * 0.08} ${cy - m * 0.06}L${cx + m * 0.06} ${cy + m * 0.12}L${cx + m * 0.14} ${cy + m * 0.02}L${cx + m * 0.3} ${cy + m * 0.22}Z" fill="#fff" fill-opacity=".7"/>`;
  }
  const p = imagePosition(img, box, a);
  return `<image href="${img.url}" x="${(box.x + p.dx).toFixed(2)}" y="${(box.y + p.dy).toFixed(2)}" width="${p.dw.toFixed(2)}" height="${p.dh.toFixed(2)}" preserveAspectRatio="none"/>`;
}

/** The frame SVG with the image inside, corners clipped. `raio` and measurements in the frame unit. */
export function svgOfImage(img: PlanImage | undefined, frame: { w: number; h: number }, a: Fit, radius: number | Corners, empty: string, margin = 0): string {
  const { w, h } = frame;
  const corners: Corners = typeof radius === 'number' ? [radius, radius, radius, radius] : radius;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"><defs><clipPath id="m"><path d="${rectPath(0, 0, w, h, corners)}"/></clipPath></defs><g clip-path="url(#m)">${photoInBox(img, photoBox({ w, h }, a.shape, margin), a, empty)}</g></svg>`;
}
