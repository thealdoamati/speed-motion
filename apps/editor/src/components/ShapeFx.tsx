import React, { useEffect, useMemo, useRef } from 'react';
import type { Layer } from '../types/motion';
import {
  effectsPad,
  glassBackdropCss,
  glassLens,
  glassMapDataUrl,
  renderShapeCanvas,
  resolvePaint,
} from '../engine/shapeStyle';

interface Props {
  layer: Layer;
  /** screen pixels per local unit (zoom × dpr × layer scale) */
  res: number;
  /** composition time in seconds (moves the fluid background) */
  seconds: number;
  children?: React.ReactNode;
}

/**
 * Preview of a shape with gradient / liquid glass / effects. Draws with `renderShapeCanvas`
 * (the SAME code as the export). The glass backdrop is an SVG `backdrop-filter` (blur → lens
 * refraction via feDisplacementMap → saturation) built from the same map the export uses.
 */
export function ShapeFx({ layer, res, seconds, children }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const q = Math.min(3, Math.max(1, Math.ceil(res * 2) / 2));
  const pad = effectsPad(layer);
  const paint = resolvePaint(layer);
  const glass = paint.type === 'glass' ? paint.glass ?? null : null;
  // only the fluid background needs redrawing as time advances
  const time = paint.type === 'fluid' ? seconds : 0;
  const key = JSON.stringify([
    time,
    layer.kind,
    layer.width,
    layer.height,
    layer.fill,
    layer.fillSecondary,
    layer.cornerRadius,
    layer.stroke,
    layer.strokeWidth,
    layer.paint,
    layer.effects,
    q,
  ]);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    renderShapeCanvas(layer, q, c, time);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const lensKey = glass ? [layer.kind, layer.width, layer.height, layer.cornerRadius, glass.refraction, glass.depth].join('|') : '';
  const mapUrl = useMemo(
    () => (glass && glass.refraction > 0 ? glassMapDataUrl(layer, glass) : ''),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lensKey],
  );

  const filterId = `glassfx-${layer.id}`;
  const useLens = !!glass && glass.refraction > 0 && !!mapUrl;
  // blur and saturation in CSS (backdrop blur mirrors the edges, no "empty band"); the lens is the SVG in the middle
  const backdrop = glass
    ? useLens
      ? `blur(${glass.blur}px) url(#${filterId}) saturate(${glass.saturation}%)`
      : glassBackdropCss(glass)
    : undefined;
  const maxDisp = glass ? glassLens(layer.width, layer.height, glass).maxDisp : 0;

  return (
    <div
      className="canvas-shape canvas-shape-fx"
      style={{
        width: layer.width,
        height: layer.height,
        borderRadius: layer.kind === 'circle' ? '9999px' : `${layer.cornerRadius ?? 20}px`,
        ...(backdrop ? { backdropFilter: backdrop, WebkitBackdropFilter: backdrop } : null),
      }}
    >
      {useLens && glass && (
        <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
          <filter
            id={filterId}
            x="0"
            y="0"
            width={layer.width}
            height={layer.height}
            filterUnits="userSpaceOnUse"
            colorInterpolationFilters="sRGB"
          >
            <feImage
              href={mapUrl}
              x="0"
              y="0"
              width={layer.width}
              height={layer.height}
              preserveAspectRatio="none"
              result="map"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="map"
              scale={maxDisp * 2}
              xChannelSelector="R"
              yChannelSelector="G"
            />
          </filter>
        </svg>
      )}
      <canvas
        ref={ref}
        className="canvas-shape-fx-canvas"
        style={{
          left: -pad,
          top: -pad,
          width: layer.width + pad * 2,
          height: layer.height + pad * 2,
        }}
      />
      {children}
    </div>
  );
}
