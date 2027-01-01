import type { Layer, LayerMask, MaskPoint } from '../types/motion';

/** Default mask: ~60% of the layer, centered, following the layer animation. */
export function defaultMask(layer: Layer, shape: LayerMask['shape'] = 'rect'): LayerMask {
  const w = Math.max(40, Math.round((layer.width || 200) * 0.6));
  const h = Math.max(40, Math.round((layer.height || 200) * 0.6));
  return {
    enabled: true,
    shape,
    follow: true,
    invert: false,
    x: 0,
    y: 0,
    width: w,
    height: h,
    radius: 0,
    feather: 0,
    points: [],
  };
}

/** SVG path (closed cubic bezier) of the freeform mask points, offset by (ox, oy). */
export function maskPathD(points: MaskPoint[], ox = 0, oy = 0): string {
  if (points.length === 0) return '';
  const f = (n: number) => Math.round(n * 100) / 100;
  let d = `M ${f(points[0].x + ox)} ${f(points[0].y + oy)}`;
  for (let i = 1; i <= points.length; i++) {
    const a = points[i - 1];
    const b = points[i % points.length];
    d += ` C ${f(a.x + a.outX + ox)} ${f(a.y + a.outY + oy)} ${f(b.x + b.inX + ox)} ${f(b.y + b.inY + oy)} ${f(b.x + ox)} ${f(b.y + oy)}`;
  }
  return `${d} Z`;
}

export function isMaskActive(layer: Layer): layer is Layer & { mask: LayerMask } {
  if (!layer.mask || layer.mask.enabled === false) return false;
  // a path still open (being drawn) or with < 3 points does not clip the layer
  return layer.mask.shape !== 'path' || (layer.mask.closed !== false && (layer.mask.points?.length ?? 0) >= 3);
}

/**
 * SVG data URL used as `mask-image` (alpha mode) in the preview.
 * The drawing is `size`×`size` with the shape at (size/2 + x, size/2 + y); the masked element
 * must center the image (`mask-position: center`).
 */
export function maskSvgDataUrl(mask: LayerMask, size: number): string {
  const cx = size / 2 + mask.x;
  const cy = size / 2 + mask.y;
  const hw = mask.width / 2;
  const hh = mask.height / 2;
  const sigma = mask.feather / 2;
  const shape = (fill: string, extra = '') =>
    mask.shape === 'path'
      ? `<path d="${maskPathD(mask.points ?? [], size / 2 + mask.x, size / 2 + mask.y)}" fill="${fill}" ${extra}/>`
      : mask.shape === 'ellipse'
      ? `<ellipse cx="${cx}" cy="${cy}" rx="${hw}" ry="${hh}" fill="${fill}" ${extra}/>`
      : `<rect x="${cx - hw}" y="${cy - hh}" width="${mask.width}" height="${mask.height}" rx="${Math.min(
          mask.radius,
          hw,
          hh,
        )}" fill="${fill}" ${extra}/>`;
  const blur =
    sigma > 0
      ? `<filter id="f" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${sigma}"/></filter>`
      : '';
  const filterAttr = sigma > 0 ? 'filter="url(#f)"' : '';
  const body = mask.invert
    ? `<defs>${blur}<mask id="m"><rect width="${size}" height="${size}" fill="white"/>${shape('black', filterAttr)}</mask></defs><rect width="${size}" height="${size}" fill="black" mask="url(#m)"/>`
    : `<defs>${blur}</defs>${shape('black', filterAttr)}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${body}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/** Size (px) of the mask image that covers the shape + feather, with room for the layer. */
export function maskImageSize(mask: LayerMask, layer: Layer): number {
  if (mask.shape === 'path') {
    let r = 0;
    (mask.points ?? []).forEach((p) => {
      r = Math.max(
        r,
        Math.abs(p.x + mask.x),
        Math.abs(p.y + mask.y),
        Math.abs(p.x + p.inX + mask.x),
        Math.abs(p.y + p.inY + mask.y),
        Math.abs(p.x + p.outX + mask.x),
        Math.abs(p.y + p.outY + mask.y),
      );
    });
    return Math.ceil(
      Math.max(2 * r + mask.feather * 3, (Math.max(layer.width, layer.height) || 200) * 1.6, 400),
    );
  }
  const reach = Math.max(
    2 * (Math.abs(mask.x) + mask.width / 2),
    2 * (Math.abs(mask.y) + mask.height / 2),
  );
  return Math.ceil(Math.max(reach + mask.feather * 3, (Math.max(layer.width, layer.height) || 200) * 1.6, 400));
}

/** Ids of layers used as matte by another existing layer and marked to be hidden. */
export function matteHiddenIds(layers: Layer[]): Set<string> {
  const ids = new Set<string>();
  layers.forEach((l) => {
    if (l.matte && l.matte.hide !== false && l.matte.layerId !== l.id) {
      if (layers.some((o) => o.id === l.matte!.layerId)) ids.add(l.matte.layerId);
    }
  });
  return ids;
}
