import type { Layer } from '../types/motion';
import { clamp, evaluateProperty } from '../engine/interpolation';

/**
 * Computes effective linear gain [0..1] for an audio layer at a given frame,
 * combining animated volume keyframes, fadeInFrames, fadeOutFrames, and muted state.
 */
export function computeAudioGainAtFrame(layer: Layer, frame: number): number {
  if (layer.kind !== 'audio' || !layer.visible || layer.audio?.muted) return 0;
  if (frame < layer.startFrame || frame > layer.endFrame) return 0;

  const volPct = evaluateProperty(
    layer.keyframes.volume ?? [],
    layer.base.volume ?? 100,
    frame,
  );
  let gain = clamp(volPct / 100, 0, 1);

  const fadeIn = layer.audio?.fadeInFrames ?? 0;
  if (fadeIn > 0) {
    const elapsed = frame - layer.startFrame;
    if (elapsed < fadeIn) {
      gain *= clamp(elapsed / fadeIn, 0, 1);
    }
  }

  const fadeOut = layer.audio?.fadeOutFrames ?? 0;
  if (fadeOut > 0) {
    const remaining = layer.endFrame - frame;
    if (remaining < fadeOut) {
      gain *= clamp(remaining / fadeOut, 0, 1);
    }
  }

  return gain;
}

/**
 * Keeps HTMLAudioElement instances synchronized with timeline playback.
 */
export class AudioPreviewController {
  private elements = new Map<string, HTMLAudioElement>();

  sync(
    layers: Layer[],
    currentFrame: number,
    fps: number,
    isPlaying: boolean,
  ): void {
    const activeIds = new Set<string>();
    const anySolo = layers.some((l) => l.solo);

    layers.forEach((layer) => {
      if (layer.kind !== 'audio' || !layer.mediaUrl) return;
      activeIds.add(layer.id);

      let el = this.elements.get(layer.id);
      if (!el || el.src !== layer.mediaUrl) {
        if (el) el.pause();
        el = new Audio(layer.mediaUrl);
        el.preload = 'auto';
        this.elements.set(layer.id, el);
      }

      const activeBySolo = anySolo ? layer.solo : layer.visible;
      const inRange =
        currentFrame >= layer.startFrame && currentFrame <= layer.endFrame;
      const gain = activeBySolo ? computeAudioGainAtFrame(layer, currentFrame) : 0;

      el.volume = clamp(gain, 0, 1);
      el.muted = gain <= 0.001;

      if (isPlaying && activeBySolo && inRange && gain > 0.001) {
        const targetSec =
          (currentFrame - layer.startFrame + (layer.startOffset || 0)) /
          Math.max(1, fps);
        if (Math.abs(el.currentTime - targetSec) > 0.15) {
          try {
            el.currentTime = Math.max(0, targetSec);
          } catch {
            // ignore seek before metadata load
          }
        }
        if (el.paused) {
          void el.play().catch(() => {});
        }
      } else if (!el.paused) {
        el.pause();
      }
    });

    for (const [id, el] of this.elements.entries()) {
      if (!activeIds.has(id)) {
        el.pause();
        this.elements.delete(id);
      }
    }
  }

  dispose(): void {
    for (const el of this.elements.values()) {
      el.pause();
    }
    this.elements.clear();
  }
}
