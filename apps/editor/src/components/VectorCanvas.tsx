import { useEffect, useRef } from 'react';
import type { Layer } from '../types/motion';
import { drawVector, vectorPad } from '../engine/vector';

/** Preview of a vector shape, drawn by the same function as the export. */
export function VectorCanvas({ layer, res }: { layer: Layer; res: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  // 0.5× steps to avoid redrawing on every frame of a zoom
  const q = Math.min(4, Math.max(1, Math.ceil(res * 2) / 2));
  const pad = vectorPad(layer);
  const width = layer.width + pad * 2;
  const height = layer.height + pad * 2;

  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    c.width = Math.max(1, Math.ceil(width * q));
    c.height = Math.max(1, Math.ceil(height * q));
    ctx.setTransform(q, 0, 0, q, c.width / 2, c.height / 2);
    drawVector(ctx, layer);
  }, [layer.vector, layer.fill, layer.stroke, layer.strokeWidth, width, height, q]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="canvas-vector" style={{ width: layer.width, height: layer.height }}>
      <canvas ref={ref} className="canvas-vector-canvas" style={{ left: -pad, top: -pad, width, height }} />
    </div>
  );
}
