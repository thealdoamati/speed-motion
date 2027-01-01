import type { Asset, AssetKind, Layer } from '../types/motion';

const IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'webp'];
const AUDIO_EXTS = ['mp3', 'wav', 'm4a'];
const FONT_EXTS = ['ttf', 'otf', 'woff2'];

export function detectAssetKind(file: File): AssetKind | null {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'svg' || file.type === 'image/svg+xml') return 'svg';
  if (IMAGE_EXTS.includes(ext) || file.type.startsWith('image/')) return 'image';
  if (AUDIO_EXTS.includes(ext) || file.type.startsWith('audio/')) return 'audio';
  if (FONT_EXTS.includes(ext)) return 'font';
  return null;
}

export function generateDeterministicPeaks(seedName: string, count = 48): number[] {
  let hash = 0;
  for (let i = 0; i < seedName.length; i++) {
    hash = (hash * 31 + seedName.charCodeAt(i)) >>> 0;
  }
  const peaks: number[] = [];
  for (let i = 0; i < count; i++) {
    hash = (hash * 1664525 + 1013904223) >>> 0;
    const v = 0.2 + ((hash % 800) / 1000);
    peaks.push(Math.round(v * 100) / 100);
  }
  return peaks;
}

async function extractImageMeta(
  url: string,
): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () =>
      resolve({
        width: img.naturalWidth || 400,
        height: img.naturalHeight || 400,
      });
    img.onerror = () => resolve({ width: 400, height: 400 });
    img.src = url;
  });
}

async function extractAudioMeta(
  file: File,
): Promise<{ durationSec: number; peaks: number[] }> {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) {
      return { durationSec: 3, peaks: generateDeterministicPeaks(file.name) };
    }
    const ctx = new AudioCtx();
    const buf = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(buf);
    const channel = decoded.getChannelData(0);
    const count = 48;
    const blockSize = Math.max(1, Math.floor(channel.length / count));
    const peaks: number[] = [];
    for (let i = 0; i < count; i++) {
      let max = 0;
      const start = i * blockSize;
      for (let j = 0; j < blockSize && start + j < channel.length; j += 8) {
        const abs = Math.abs(channel[start + j]);
        if (abs > max) max = abs;
      }
      peaks.push(Math.max(0.08, Math.round(max * 100) / 100));
    }
    void ctx.close();
    return { durationSec: decoded.duration || 3, peaks };
  } catch {
    return { durationSec: 3, peaks: generateDeterministicPeaks(file.name) };
  }
}

export async function prepareLocalAsset(file: File): Promise<{
  asset: Asset;
  svgMarkup?: string;
} | null> {
  const kind = detectAssetKind(file);
  if (!kind) return null;

  const id = `asset_local_${Math.random().toString(36).slice(2, 9)}`;
  const objectUrl =
    typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : '';

  let width: number | null = null;
  let height: number | null = null;
  let durationSec: number | null = null;
  let waveformPeaks: number[] | null = null;
  let svgMarkup: string | undefined;
  let fontFamily: string | null = null;

  if (kind === 'svg') {
    svgMarkup = await file.text();
    ({ width, height } = svgSize(svgMarkup));
  } else if (kind === 'image') {
    const meta = await extractImageMeta(objectUrl);
    width = meta.width;
    height = meta.height;
  } else if (kind === 'audio') {
    const meta = await extractAudioMeta(file);
    durationSec = meta.durationSec;
    waveformPeaks = meta.peaks;
  } else if (kind === 'font') {
    fontFamily = file.name.replace(/\.(ttf|otf|woff2)$/i, '');
  }

  const asset: Asset = {
    id,
    name: file.name,
    kind,
    mimeType: file.type || 'application/octet-stream',
    sizeBytes: file.size,
    s3Key: `pending/${id}_${file.name}`,
    url: objectUrl,
    width,
    height,
    durationSec,
    waveformPeaks,
    fontFamily,
    uploadProgress: 10,
    createdAt: new Date().toISOString(),
  };

  return { asset, svgMarkup };
}

export function uploadAssetInBackground(
  file: File,
  asset: Asset,
  onProgress: (progress: number) => void,
  onComplete: (remoteAsset: Asset) => void,
): void {
  if (typeof XMLHttpRequest === 'undefined') {
    onProgress(100);
    onComplete({ ...asset, uploadProgress: 100 });
    return;
  }

  const xhr = new XMLHttpRequest();
  xhr.open('POST', '/api/assets/upload', true);
  xhr.setRequestHeader('x-file-name', encodeURIComponent(asset.name));
  xhr.setRequestHeader('x-file-mime', asset.mimeType);
  xhr.setRequestHeader('x-asset-kind', asset.kind);
  if (asset.width) xhr.setRequestHeader('x-asset-width', String(asset.width));
  if (asset.height) xhr.setRequestHeader('x-asset-height', String(asset.height));
  if (asset.durationSec) xhr.setRequestHeader('x-asset-duration', String(asset.durationSec));
  if (asset.waveformPeaks) {
    xhr.setRequestHeader('x-waveform-peaks', JSON.stringify(asset.waveformPeaks));
  }
  if (asset.fontFamily) {
    xhr.setRequestHeader('x-font-family', encodeURIComponent(asset.fontFamily));
  }

  xhr.upload.onprogress = (ev) => {
    if (ev.lengthComputable && ev.total > 0) {
      onProgress(Math.min(95, Math.round((ev.loaded / ev.total) * 95)));
    }
  };

  xhr.onload = () => {
    if (xhr.status >= 200 && xhr.status < 300) {
      try {
        const res = JSON.parse(xhr.responseText) as { asset: Asset };
        onProgress(100);
        onComplete({ ...res.asset, uploadProgress: 100 });
        return;
      } catch {
        // fallback below
      }
    }
    onProgress(100);
    onComplete({ ...asset, uploadProgress: 100 });
  };

  xhr.onerror = () => {
    onProgress(100);
    onComplete({ ...asset, uploadProgress: 100 });
  };

  xhr.send(file);
}

export async function fetchReusableAssets(): Promise<Asset[]> {
  try {
    const res = await fetch('/api/assets');
    if (!res.ok) return [];
    const data = (await res.json()) as { assets?: Asset[] };
    return data.assets ?? [];
  } catch {
    return [];
  }
}

/** Layer box of an SVG: the file proportion, longest side at 420 (vectors upscale without loss). */
export function svgSize(markup: string): { width: number; height: number } {
  const tag = /<svg\b[^>]*>/i.exec(markup)?.[0] ?? '';
  const attr = (name: string) => new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`, 'i').exec(tag)?.[1] ?? '';
  const box = attr('viewBox').trim().split(/[\s,]+/).map(Number);
  const measurement = (v: string) => (v.trim().endsWith('%') ? 0 : parseFloat(v) || 0);
  const w = box.length === 4 && box[2] > 0 ? box[2] : measurement(attr('width'));
  const h = box.length === 4 && box[3] > 0 ? box[3] : measurement(attr('height'));
  if (!(w > 0 && h > 0)) return { width: 320, height: 320 };
  const k = 420 / Math.max(w, h);
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) };
}

export function createLayerFromAsset(
  asset: Asset,
  options: {
    startFrame: number;
    totalFrames: number;
    fps: number;
    position?: { x: number; y: number };
    svgMarkup?: string;
  },
): Layer {
  const { startFrame, totalFrames, fps, position = { x: 0, y: 0 }, svgMarkup } = options;

  if (asset.kind === 'audio') {
    const durFrames = Math.max(
      12,
      Math.min(
        totalFrames - startFrame,
        Math.round((asset.durationSec ?? 3) * fps),
      ),
    );
    return {
      id: `layer_${Math.random().toString(36).slice(2, 9)}`,
      name: asset.name.replace(/\.[^.]+$/, ''),
      kind: 'audio',
      motionBlur: false,
      scaleLinked: true,
      presetBlocks: [],
      visible: true,
      locked: false,
      solo: false,
      startFrame,
      endFrame: Math.min(totalFrames, startFrame + durFrames),
      startOffset: 0,
      width: 0,
      height: 0,
      fill: '#7FD1AE',
      assetId: asset.id,
      mediaUrl: asset.url,
      audio: {
        fadeInFrames: 0,
        fadeOutFrames: 0,
        muted: false,
      },
      base: {
        anchorX: 0,
        anchorY: 0,
        positionX: 0,
        positionY: 0,
        scaleX: 100,
        scaleY: 100,
        rotation: 0,
        opacity: 100,
        volume: 100,
      },
      keyframes: {
        anchorX: [],
        anchorY: [],
        positionX: [],
        positionY: [],
        scaleX: [],
        scaleY: [],
        rotation: [],
        opacity: [],
        volume: [],
      },
    };
  }

  const maxDim = 420;
  const rawW = asset.width || 320;
  const rawH = asset.height || 320;
  const fitRatio = Math.min(1, maxDim / Math.max(rawW, rawH));
  const width = Math.round(rawW * fitRatio);
  const height = Math.round(rawH * fitRatio);

  return {
    id: `layer_${Math.random().toString(36).slice(2, 9)}`,
    name: asset.name.replace(/\.[^.]+$/, ''),
    kind: asset.kind === 'svg' ? 'svg' : 'image',
    motionBlur: false,
    scaleLinked: true,
    presetBlocks: [],
    visible: true,
    locked: false,
    solo: false,
    startFrame,
    endFrame: totalFrames,
    startOffset: 0,
    width,
    height,
    fill: '#60A5FA',
    svgMarkup,
    assetId: asset.id,
    mediaUrl: asset.url,
    base: {
      anchorX: 0,
      anchorY: 0,
      positionX: Math.round(position.x),
      positionY: Math.round(position.y),
      scaleX: 100,
      scaleY: 100,
      rotation: 0,
      opacity: 100,
      volume: 100,
    },
    keyframes: {
      anchorX: [],
      anchorY: [],
      positionX: [],
      positionY: [],
      scaleX: [],
      scaleY: [],
      rotation: [],
      // importing animates nothing: the user animates
      opacity: [],
      volume: [],
    },
  };
}
