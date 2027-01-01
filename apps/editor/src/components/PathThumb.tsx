import React from 'react';
import type { Layer } from '../types/motion';

/** Thumbnail of a vector shape, to recognize the parts on the timeline. */
export const PathThumb: React.FC<{ layer: Layer }> = React.memo(({ layer }) => {
  const v = layer.vector!;
  const d = v.paths
    .map(({ points, closed }) => {
      const segments = points.slice(1).concat(closed ? points.slice(0, 1) : []);
      return (
        `M${points[0].x} ${points[0].y}` +
        segments
          .map((b, i) => {
            const a = points[i];
            return `C${a.x + a.outX} ${a.y + a.outY} ${b.x + b.inX} ${b.y + b.inY} ${b.x} ${b.y}`;
          })
          .join('') +
        (closed ? 'Z' : '')
      );
    })
    .join('');
  const size = Math.max(layer.width, layer.height) * 1.15;
  const color = v.gradient ? v.gradient.stops[0].color : layer.fill;
  const filled = color !== 'transparent';
  return (
    <svg className="tl-path-thumb" viewBox={`${-size / 2} ${-size / 2} ${size} ${size}`} aria-hidden="true">
      <path
        d={d}
        fillRule={v.fillRule}
        fill={filled ? color : 'none'}
        stroke={filled ? 'none' : layer.stroke}
        strokeWidth={filled ? 0 : size / 14}
      />
    </svg>
  );
});
