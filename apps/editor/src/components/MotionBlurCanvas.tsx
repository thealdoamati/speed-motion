import { useLayoutEffect, useRef } from 'react';
import { renderLayerWithMotionBlur } from '../services/exportService';
import type { Layer, ProjectMeta } from '../types/motion';

interface Props {
  layer: Layer;
  layers: Layer[];
  frame: number;
  project: ProjectMeta;
  /** canvas pixels per composition pixel (zoom × dpr) */
  scale: number;
  imageCache: Map<string, HTMLImageElement>;
  motionBlur: boolean;
}

/** Preview samples (export uses up to 64): enough on screen and light to play. */
const PREVIEW_SAMPLES = 32;

/** Draws a moving layer with the same code as the export (with or without motion blur). */
export function MotionBlurCanvas({ layer, layers, frame, project, scale, imageCache, motionBlur }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);

  // no dependency list: also redraws when an image or font finishes loading
  useLayoutEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    renderLayerWithMotionBlur(ctx, layer, layers, frame, project, [], imageCache, motionBlur ? PREVIEW_SAMPLES : 0);
  });

  return (
    <canvas
      ref={ref}
      data-testid={`motion-blur-${layer.id}`}
      width={Math.max(1, Math.round(project.width * scale))}
      height={Math.max(1, Math.round(project.height * scale))}
      style={{ position: 'absolute', left: 0, top: 0, width: project.width, height: project.height, pointerEvents: 'none' }}
    />
  );
}
