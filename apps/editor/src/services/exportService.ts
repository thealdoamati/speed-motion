import {
  AudioBufferSource,
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  canEncodeAudio,
  canEncodeVideo,
} from 'mediabunny';
import type { Composition, Layer, ProjectMeta } from '../types/motion';
import { resolveAnimatedLayer } from '../engine/animatedProps';
import { isMaskActive, matteHiddenIds, maskPathD } from '../engine/mask';
import { evaluateLayerWithPresets, isMotionBlurActive } from '../engine/presets';
import { drawGlassBackdrop, needsShapeCanvas, renderShapeCanvas, resolvePaint, strokeShape } from '../engine/shapeStyle';
import { drawVector } from '../engine/vector';
import { evaluateTextUnits } from '../engine/textAnimators';
import { averageFrames } from './blurAccumulator';
import { drawSvgSprite, drawTextSprite } from './rasterCache';
import { resolveGroups } from '../engine/groups';
import { computeAudioGainAtFrame } from './audioEngine';

const shapeCanvases: HTMLCanvasElement[] = [];

/** Canvas pixels per composition pixel (1 in export; <1 in preview). `ctx.filter` does not follow the transform. */
let pxScale = 1;

function drawText(ctx: CanvasRenderingContext2D, layer: Layer, frame: number, fps: number): void {
  const text = layer.text!;
  const t = text.typography;
  ctx.font = `${t.fontWeight} ${t.fontSize}px "${t.fontFamily}", sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = t.color;
  if ('letterSpacing' in ctx) {
    (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0px';
  }

  const evaluated = evaluateTextUnits(text, frame, fps);
  const basedOn = evaluated.basedOn;
  // 'lines' units may hold multi-line text (no animators): split into one unit per line
  const units =
    basedOn === 'lines'
      ? evaluated.units.flatMap((u) => u.text.split('\n').map((line) => ({ ...u, text: line })))
      : evaluated.units;
  // Group units into lines
  const lines: (typeof units)[] = [[]];
  units.forEach((u) => {
    if (basedOn === 'lines') {
      lines.push([u]);
      return;
    }
    if (u.text.includes('\n')) {
      if (u.text.trim().length === 0) {
        lines.push([]);
        return;
      }
    }
    lines[lines.length - 1].push(u);
  });
  const rows = basedOn === 'lines' ? lines.filter((l) => l.length > 0) : lines;

  const lineH = t.fontSize * t.leading;
  const startY = -((rows.length - 1) * lineH) / 2;

  const layouts = rows.map((row) => {
    let prefix = '';
    let ls = 0; // accumulated letter-spacing in px
    const items = row.map((u) => {
      const lsPx = u.tracking * 0.01 * t.fontSize * Math.max(1, Array.from(u.text).length);
      // Kerning between prefix and this unit shifts the unit itself: x = width(prefix+text) - width(text)
      const unitW = ctx.measureText(u.text).width;
      const x = ctx.measureText(prefix + u.text).width - unitW + ls;
      const w = unitW + lsPx;
      prefix += u.text;
      ls += lsPx;
      return { u, x, w };
    });
    const total = items.length ? items[items.length - 1].x + items[items.length - 1].w : 0;
    return { items, total };
  });
  const maxW = Math.max(0, ...layouts.map((l) => l.total));

  layouts.forEach((row, ri) => {
    const x0 =
      t.align === 'center' ? -row.total / 2 : t.align === 'left' ? -maxW / 2 : maxW / 2 - row.total;
    const y = startY + ri * lineH;
    row.items.forEach(({ u, x, w }) => {
      if (u.text.trim().length === 0 && !u.highlightColor) return;
      ctx.save();
      ctx.globalAlpha *= Math.max(0, Math.min(1, u.opacity / 100));
      ctx.translate(x0 + x + w / 2 + u.x, y + u.y);
      ctx.scale(u.scaleX / 100, u.scaleY / 100);
      ctx.rotate((u.rotation * Math.PI) / 180);
      if (u.blur > 0.1) ctx.filter = ctx.filter && ctx.filter !== 'none' ? `${ctx.filter} blur(${u.blur * pxScale}px)` : `blur(${u.blur * pxScale}px)`;
      if (u.highlightColor) {
        ctx.fillStyle = u.highlightColor;
        ctx.beginPath();
        ctx.roundRect(-w / 2 - 4, -t.fontSize * 0.6, w + 8, t.fontSize * 1.2, 4);
        ctx.fill();
        ctx.fillStyle = t.color;
      }
      // spacing also applies inside the unit (word/line), not only between units
      drawTextSprite(ctx, u.text, -w / 2, t.fontSize, u.tracking * 0.01 * t.fontSize);
      ctx.restore();
    });
  });
}

const maskCanvases: HTMLCanvasElement[] = [];
const matteTarget: HTMLCanvasElement[] = [];
const matteShape: HTMLCanvasElement[] = [];
function getPooled(pool: HTMLCanvasElement[], depth: number, w: number, h: number): HTMLCanvasElement {
  const c = (pool[depth] ??= document.createElement('canvas'));
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
  }
  return c;
}
function getMaskCanvas(depth: number, w: number, h: number): HTMLCanvasElement {
  return getPooled(maskCanvases, depth, w, h);
}

const baseTransform = (ctx: CanvasRenderingContext2D) => (typeof ctx.getTransform === 'function' ? ctx.getTransform() : null);
const targetSize = (ctx: CanvasRenderingContext2D, project: ProjectMeta): [number, number] => [
  ctx.canvas?.width || project.width,
  ctx.canvas?.height || project.height,
];
/** Composes a canvas of the same size as the target, without reapplying the transform. */
function drawUntransformed(ctx: CanvasRenderingContext2D, src: HTMLCanvasElement): void {
  ctx.save();
  ctx.setTransform?.(1, 0, 0, 1, 0, 0);
  ctx.drawImage(src, 0, 0);
  ctx.restore();
}

/** Renders a layer (with transform, mask and matte) into a context; used by the track matte preview. */
export function drawLayerForPreview(
  ctx: CanvasRenderingContext2D,
  layer: Layer,
  siblings: Layer[],
  frame: number,
  project: ProjectMeta,
  compositions: Composition[],
  imageCache: Map<string, HTMLImageElement>,
): void {
  drawLayerToContext(ctx, layer, siblings, frame, project, compositions, imageCache, 1);
}

function drawLayerToContext(
  ctx: CanvasRenderingContext2D,
  layer: Layer,
  siblings: Layer[],
  frame: number,
  project: ProjectMeta,
  compositions: Composition[],
  imageCache: Map<string, HTMLImageElement>,
  depth = 0,
): void {
  layer = resolveAnimatedLayer(layer, frame); // animated color/gradient/effects/mask
  if (!layer.visible || depth > 5) return;
  const rf = Math.round(frame);
  if (rf < layer.startFrame || rf > layer.endFrame) return;

  const tr = evaluateLayerWithPresets(layer, siblings, frame, project.fps);

  // Track matte: uses another layer's alpha as this one's mask
  if (layer.matte && layer.matte.layerId !== layer.id && typeof document !== 'undefined') {
    const ml = siblings.find((l) => l.id === layer.matte!.layerId);
    if (ml && depth < 5) {
      const base = baseTransform(ctx);
      const [cw, ch] = targetSize(ctx, project);
      const a = getPooled(matteTarget, depth, cw, ch);
      const b = getPooled(matteShape, depth, cw, ch);
      const actx = a.getContext('2d');
      const bctx = b.getContext('2d');
      if (actx && bctx) {
        for (const c of [actx, bctx]) {
          c.setTransform(1, 0, 0, 1, 0, 0);
          c.globalAlpha = 1;
          c.globalCompositeOperation = 'source-over';
          c.filter = 'none';
          c.clearRect(0, 0, cw, ch);
          if (base) c.setTransform(base);
        }
        drawLayerToContext(actx, { ...layer, matte: undefined }, siblings, frame, project, compositions, imageCache, depth);
        drawLayerToContext(bctx, { ...ml, visible: true, matte: undefined }, siblings, frame, project, compositions, imageCache, depth + 1);
        actx.globalCompositeOperation = layer.matte.mode === 'alphaInverted' ? 'destination-out' : 'destination-in';
        drawUntransformed(actx, b);
        actx.globalCompositeOperation = 'source-over';
        drawUntransformed(ctx, a);
        return;
      }
    }
  }

  // Mask: renders the layer on a temporary canvas, clips with the shape and composes
  if (isMaskActive(layer) && typeof document !== 'undefined') {
    const m = layer.mask;
    const base = baseTransform(ctx);
    const [cw, ch] = targetSize(ctx, project);
    const mc = getMaskCanvas(depth, cw, ch);
    const mctx = mc.getContext('2d');
    if (mctx) {
      mctx.setTransform(1, 0, 0, 1, 0, 0);
      mctx.globalAlpha = 1;
      mctx.globalCompositeOperation = 'source-over';
      mctx.filter = 'none';
      mctx.clearRect(0, 0, mc.width, mc.height);
      if (base) mctx.setTransform(base);
      drawLayerToContext(
        mctx,
        { ...layer, mask: undefined },
        siblings,
        frame,
        project,
        compositions,
        imageCache,
        depth,
      );
      mctx.save();
      mctx.globalCompositeOperation = m.invert ? 'destination-out' : 'destination-in';
      if (m.feather > 0) mctx.filter = `blur(${(m.feather / 2) * pxScale}px)`;
      if (m.follow) {
        mctx.translate(project.width / 2 + tr.positionX, project.height / 2 + tr.positionY);
        mctx.rotate((tr.rotation * Math.PI) / 180);
        mctx.scale(tr.scaleX / 100, tr.scaleY / 100);
        mctx.translate(-(tr.anchorX ?? 0), -(tr.anchorY ?? 0));
        mctx.translate(m.x, m.y);
      } else {
        mctx.translate(project.width / 2 + m.x, project.height / 2 + m.y);
      }
      mctx.fillStyle = '#000';
      mctx.beginPath();
      if (m.shape === 'path') {
        mctx.fill(new Path2D(maskPathD(m.points ?? [])));
        mctx.restore();
        drawUntransformed(ctx, mc);
        return;
      }
      if (m.shape === 'ellipse') mctx.ellipse(0, 0, m.width / 2, m.height / 2, 0, 0, Math.PI * 2);
      else mctx.roundRect(-m.width / 2, -m.height / 2, m.width, m.height, Math.min(m.radius, m.width / 2, m.height / 2));
      mctx.fill();
      mctx.restore();
      drawUntransformed(ctx, mc);
      return;
    }
  }

  ctx.save();
  ctx.globalAlpha *= Math.max(0, Math.min(1, tr.opacity / 100));
  // Blur: presets (delta.blur, not applied to liquid glass) + layer Gaussian Blur (own property)
  {
    const isGlassL = layer.kind !== 'text' && resolvePaint(layer).type === 'glass';
    const sigma = Math.hypot(isGlassL ? 0 : (tr.blur ?? 0) * 0.5, (layer.blur ?? 0) * 0.5);
    if (sigma > 0.05) {
      ctx.filter = ctx.filter && ctx.filter !== 'none' ? `${ctx.filter} blur(${sigma * pxScale}px)` : `blur(${sigma * pxScale}px)`;
    }
  }
  ctx.translate(project.width / 2 + tr.positionX, project.height / 2 + tr.positionY);
  ctx.rotate((tr.rotation * Math.PI) / 180);
  ctx.scale(tr.scaleX / 100, tr.scaleY / 100);
  ctx.translate(-(tr.anchorX ?? 0), -(tr.anchorY ?? 0));

  if (layer.kind === 'precomp' && layer.compositionId) {
    const childComp = compositions.find((c) => c.id === layer.compositionId);
    if (childComp) {
      const innerFrame = frame - layer.startFrame + (layer.startOffset || 0);
      ctx.translate(-childComp.width / 2, -childComp.height / 2);
      const childOrdered = [...childComp.layers].reverse();
      childOrdered.forEach((child) => {
        drawLayerToContext(
          ctx,
          child,
          childComp.layers,
          innerFrame,
          {
            name: childComp.name,
            width: childComp.width,
            height: childComp.height,
            fps: childComp.fps,
            totalFrames: childComp.totalFrames,
            background: childComp.background,
          },
          compositions,
          imageCache,
          depth + 1,
        );
      });
    }
  } else if ((layer.kind === 'image' || layer.kind === 'svg') && (layer.mediaUrl || layer.svgMarkup)) {
    const key = layer.mediaUrl || `svg:${layer.id}`;
    const img = imageCache.get(key);
    if (img && img.complete && img.naturalWidth > 0) {
      // object-fit: contain (matches preview)
      const s = Math.min(layer.width / img.naturalWidth, layer.height / img.naturalHeight);
      const dw = img.naturalWidth * s;
      const dh = img.naturalHeight * s;
      // SVG is rasterized once: redrawing the vector every frame jitters on slow zoom
      if (layer.kind === 'svg') drawSvgSprite(ctx, img, dw, dh);
      else ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
    }
  } else if (layer.kind === 'text' && layer.text) {
    drawText(ctx, layer, frame, project.fps);
  } else if (layer.kind === 'path') {
    drawVector(ctx, layer);
  } else if (layer.kind === 'ring') {
    const sw = layer.strokeWidth ?? 14;
    ctx.beginPath();
    ctx.arc(0, 0, (layer.width - sw) / 2, 0, Math.PI * 2);
    ctx.strokeStyle = layer.stroke ?? '#38BDF8';
    ctx.lineWidth = sw;
    ctx.lineCap = 'round';
    ctx.setLineDash([160, 40]);
    ctx.stroke();
  } else if (layer.kind === 'circle' || layer.kind === 'rounded-rect' || layer.kind === 'pill') {
    const w = layer.width;
    const h = layer.height;
    if (needsShapeCanvas(layer) && typeof document !== 'undefined' && typeof ctx.getTransform === 'function') {
      // same renderer as the preview (gradients, liquid glass, effects)
      const m = ctx.getTransform();
      const res = Math.min(3, Math.max(1, Math.hypot(m.a, m.b)));
      const paint = resolvePaint(layer);
      if (paint.type === 'glass' && paint.glass) {
        // background: what was already drawn, blurred + refracted by the lens, clipped by the shape
        drawGlassBackdrop(ctx, layer, paint.glass);
      }
      const r = renderShapeCanvas(layer, res, (shapeCanvases[depth] ??= document.createElement('canvas')), frame / project.fps);
      ctx.drawImage(r.canvas, -(w / 2 + r.pad), -(h / 2 + r.pad), w + r.pad * 2, h + r.pad * 2);
    } else {
      ctx.fillStyle = layer.fill;
      ctx.beginPath();
      if (layer.kind === 'circle') ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
      else ctx.roundRect(-w / 2, -h / 2, w, h, layer.cornerRadius ?? 20);
      ctx.fill();
      strokeShape(ctx, layer, w, h);
    }
  }

  ctx.restore();
}

const SHUTTER = 0.5; // default exposure in frames (180°), centered on the frame; the project can change it
const blurPool: HTMLCanvasElement[] = [];

/** Approximate on-screen displacement (px) of a layer over the shutter window. */
export function motionBlurDisplacement(
  layer: Layer,
  layers: Layer[],
  frame: number,
  fps: number,
  shutter = SHUTTER,
): number {
  const a = evaluateLayerWithPresets(layer, layers, frame - shutter / 2, fps);
  const b = evaluateLayerWithPresets(layer, layers, frame + shutter / 2, fps);
  const r = Math.max(layer.width, layer.height) / 2;
  let unitDisp = 0;
  if (layer.kind === 'text' && layer.text && layer.text.animators.length > 0) {
    const ua = evaluateTextUnits(layer.text, frame - shutter / 2, fps).units;
    const ub = evaluateTextUnits(layer.text, frame + shutter / 2, fps).units;
    ub.forEach((u, i) => {
      const o = ua[i];
      if (!o) return;
      const fs = layer.text!.typography.fontSize;
      // letters that open/close (tracking) also move: the end ones travel half of the increase
      const spread = Math.abs(u.tracking - o.tracking) * 0.01 * fs * (ub.length / 2);
      unitDisp = Math.max(
        unitDisp,
        Math.hypot(u.x - o.x, u.y - o.y) + (Math.abs(u.scaleY - o.scaleY) / 100) * fs * 0.5 + spread,
      );
    });
  }
  const sMax = Math.max(Math.abs(b.scaleX) , Math.abs(b.scaleY)) / 100;
  return (
    unitDisp +
    Math.hypot(b.positionX - a.positionX, b.positionY - a.positionY) +
    (Math.abs(b.rotation - a.rotation) * Math.PI * r * sMax) / 180 +
    (Math.hypot(b.scaleX - a.scaleX, b.scaleY - a.scaleY) / 100) * r
  );
}

/**
 * Real motion blur: average of N renders at layer subframes.
 * The average is done in floating point (`blurAccumulator.ts`), without changing the layer color.
 * Only used when the layer moves; still layers stay cheap.
 */
export function renderLayerWithMotionBlur(
  ctx: CanvasRenderingContext2D,
  layer: Layer,
  layers: Layer[],
  frame: number,
  project: ProjectMeta,
  compositions: Composition[],
  imageCache: Map<string, HTMLImageElement>,
  maxSamples = 64,
): void {
  const base = baseTransform(ctx);
  const scale = base ? Math.hypot(base.a, base.b) || 1 : 1;
  const prevScale = pxScale;
  pxScale = scale;
  try {
    const shutter = project.shutter ?? SHUTTER;
    const disp = motionBlurDisplacement(layer, layers, frame, project.fps, shutter) * scale;
    if (maxSamples < 8 || disp < 0.75 || typeof document === 'undefined') {
      drawLayerToContext(ctx, layer, layers, frame, project, compositions, imageCache);
      return;
    }
    // ~1 sample per travelled pixel, in steps of 8
    const samples = Math.max(1, Math.min(Math.floor(maxSamples / 8), Math.ceil(disp / 8))) * 8;
    const [w, h] = targetSize(ctx, project);
    const tmpCanvas = getPooled(blurPool, 0, w, h);
    const tmp = tmpCanvas.getContext('2d');
    const average =
      tmp &&
      averageFrames(w, h, samples, (i) => {
        tmp.setTransform(1, 0, 0, 1, 0, 0);
        tmp.globalAlpha = 1;
        tmp.globalCompositeOperation = 'source-over';
        tmp.filter = 'none';
        tmp.clearRect(0, 0, w, h);
        if (base) tmp.setTransform(base);
        const time = frame + ((i + 0.5) / samples - 0.5) * shutter;
        drawLayerToContext(tmp, layer, layers, time, project, compositions, imageCache);
        return tmpCanvas;
      });
    if (average) drawUntransformed(ctx, average);
    else drawLayerToContext(ctx, layer, layers, frame, project, compositions, imageCache);
  } finally {
    pxScale = prevScale;
  }
}

export function renderFrame(
  ctx: CanvasRenderingContext2D,
  frame: number,
  project: ProjectMeta,
  layers: Layer[],
  compositions: Composition[],
  imageCache: Map<string, HTMLImageElement>,
): void {
  layers = resolveGroups(layers);
  ctx.fillStyle = project.background;
  ctx.fillRect(0, 0, project.width, project.height);
  const ordered = [...layers].reverse();
  const anySolo = layers.some((l) => l.solo);
  const hiddenMattes = matteHiddenIds(layers);

  ordered.forEach((layer) => {
    if (layer.kind === 'audio') return;
    if (hiddenMattes.has(layer.id)) return;
    if (anySolo && !layer.solo) return;
    // glass needs the composed background: it does not go through the motion blur accumulator
    if (isMotionBlurActive(layer, frame) && resolvePaint(layer).type !== 'glass') {
      renderLayerWithMotionBlur(ctx, layer, layers, frame, project, compositions, imageCache);
    } else {
      drawLayerToContext(ctx, layer, layers, frame, project, compositions, imageCache);
    }
  });
}

export async function preloadLayerImages(
  layers: Layer[],
): Promise<{ cache: Map<string, HTMLImageElement>; tempUrls: string[] }> {
  const cache = new Map<string, HTMLImageElement>();
  const tempUrls: string[] = [];

  await Promise.all(
    layers.map(async (l) => {
      if (l.kind === 'image' && l.mediaUrl) {
        await new Promise<void>((resolve) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => resolve();
          img.onerror = () => resolve();
          img.src = l.mediaUrl!;
          cache.set(l.mediaUrl!, img);
        });
      } else if (l.kind === 'svg' && (l.svgMarkup || l.mediaUrl)) {
        const key = l.mediaUrl || `svg:${l.id}`;
        let src = l.mediaUrl;
        if (!src && l.svgMarkup) {
          const blob = new Blob([l.svgMarkup], { type: 'image/svg+xml' });
          src = URL.createObjectURL(blob);
          tempUrls.push(src);
        }
        if (src) {
          await new Promise<void>((resolve) => {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => resolve();
            img.onerror = () => resolve();
            img.src = src!;
            cache.set(key, img);
          });
        }
      }
    }),
  );

  return { cache, tempUrls };
}

async function buildMixedAudioBuffer(
  layers: Layer[],
  project: ProjectMeta,
): Promise<AudioBuffer | null> {
  const audioLayers = layers.filter(
    (l) => l.kind === 'audio' && l.visible && !l.audio?.muted && l.mediaUrl,
  );
  if (audioLayers.length === 0) return null;

  const sampleRate = 48000;
  const totalSec = project.totalFrames / Math.max(1, project.fps);
  const length = Math.max(1, Math.ceil(totalSec * sampleRate));
  const OfflineCtx =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;
  if (!OfflineCtx) return null;

  const offline = new OfflineCtx(2, length, sampleRate);
  let decodedAny = false;

  for (const layer of audioLayers) {
    if (!layer.mediaUrl) continue;
    try {
      const res = await fetch(layer.mediaUrl);
      const arr = await res.arrayBuffer();
      const decoded = await offline.decodeAudioData(arr);
      const src = offline.createBufferSource();
      src.buffer = decoded;

      const gainNode = offline.createGain();
      const stepFrames = Math.max(1, Math.round(project.fps / 15));
      for (let f = layer.startFrame; f <= layer.endFrame; f += stepFrames) {
        const t = f / project.fps;
        gainNode.gain.setValueAtTime(computeAudioGainAtFrame(layer, f), t);
      }

      src.connect(gainNode);
      gainNode.connect(offline.destination);

      const startSec = layer.startFrame / project.fps;
      const offsetSec = (layer.startOffset || 0) / project.fps;
      const durSec = (layer.endFrame - layer.startFrame) / project.fps;
      src.start(startSec, offsetSec, durSec);
      decodedAny = true;
    } catch {
      // skip unreachable audio buffer
    }
  }

  if (!decodedAny) return null;
  return offline.startRendering();
}

export async function exportCompositionToMp4(
  srcProject: ProjectMeta,
  layers: Layer[],
  compositions: Composition[],
  options?: {
    onProgress?: (pct: number) => void;
    signal?: AbortSignal;
  },
): Promise<Blob> {
  const { onProgress, signal } = options ?? {};
  layers = resolveGroups(layers);
  // H.264 (yuv420) requires even width/height
  const project: ProjectMeta = {
    ...srcProject,
    width: srcProject.width + (srcProject.width % 2),
    height: srcProject.height + (srcProject.height % 2),
  };

  if (typeof VideoEncoder === 'undefined') {
    throw new Error(
      'This browser does not support WebCodecs (VideoEncoder). Use an up to date Chrome or Edge.',
    );
  }

  const videoSupported = await canEncodeVideo('avc', {
    width: project.width,
    height: project.height,
  }).catch(() => false);

  if (!videoSupported) {
    throw new Error(
      `H.264 (AVC) codec not supported for ${project.width}×${project.height} in this browser.`,
    );
  }

  const canvas = document.createElement('canvas');
  canvas.width = project.width;
  canvas.height = project.height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Canvas 2D context unavailable for export.');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const { cache: imageCache, tempUrls } = await preloadLayerImages(layers);

  if (typeof document !== 'undefined' && document.fonts?.load) {
    await Promise.all(
      layers
        .filter((l) => l.kind === 'text' && l.text)
        .map((l) => {
          const t = l.text!.typography;
          return document.fonts
            .load(`${t.fontWeight} ${t.fontSize}px "${t.fontFamily}"`)
            .catch(() => []);
        }),
    );
  }

  const target = new BufferTarget();
  const output = new Output({
    format: new Mp4OutputFormat(),
    target,
  });

  const videoSource = new CanvasSource(canvas, {
    codec: 'avc',
    // ~0,6 bit/pixel/frame: ~37 Mbps em 1080p30, proporcional ao fps (60 fps ≈ 75 Mbps)
    bitrate: Math.round(project.width * project.height * Math.max(1, project.fps) * 0.6),
    latencyMode: 'quality',
    keyFrameInterval: 1,
  });
  output.addVideoTrack(videoSource);

  const mixedAudio = await buildMixedAudioBuffer(layers, project);
  let audioSource: AudioBufferSource | null = null;
  if (mixedAudio) {
    const aacOk = await canEncodeAudio('aac').catch(() => false);
    if (aacOk) {
      audioSource = new AudioBufferSource({
        codec: 'aac',
        bitrate: 192000,
      });
      output.addAudioTrack(audioSource);
    }
  }

  try {
    await output.start();
    const frameDur = 1 / Math.max(1, project.fps);

    for (let f = 0; f < project.totalFrames; f++) {
      if (signal?.aborted) {
        await output.cancel();
        throw new DOMException('Export canceled by the user.', 'AbortError');
      }

      renderFrame(ctx, f, project, layers, compositions, imageCache);
      await videoSource.add(f * frameDur, frameDur);

      onProgress?.(Math.round(((f + 1) / project.totalFrames) * 92));
    }
    videoSource.close();

    if (signal?.aborted) {
      await output.cancel();
      throw new DOMException('Export canceled by the user.', 'AbortError');
    }

    if (audioSource && mixedAudio) {
      await audioSource.add(mixedAudio);
      audioSource.close();
    }

    await output.finalize();
    onProgress?.(100);

    if (!target.buffer) {
      throw new Error('Could not generate the MP4 file.');
    }
    return new Blob([target.buffer], { type: 'video/mp4' });
  } finally {
    tempUrls.forEach((u) => URL.revokeObjectURL(u));
  }
}
