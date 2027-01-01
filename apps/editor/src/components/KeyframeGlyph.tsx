import React from 'react';
import type { EasingType } from '../types/motion';

interface KeyframeGlyphProps {
  inType: EasingType;
  outType: EasingType;
  selected: boolean;
  onMouseDown: (e: React.MouseEvent) => void;
  onContextMenu?: (e: React.MouseEvent) => void;
  title?: string;
}

function halfPath(side: 'left' | 'right', type: EasingType): string {
  if (side === 'left') {
    switch (type) {
      case 'linear':
        // Half diamond (left triangle)
        return 'M 6,1.2 L 1.2,6 L 6,10.8 Z';
      case 'bezier':
        // Half hourglass (Easy Ease in)
        return 'M 1.4,2 L 6,4.5 L 6,7.5 L 1.4,10 C 3.1,7.4 3.1,4.6 1.4,2 Z';
      case 'auto-bezier':
        // Half circle (left)
        return 'M 6,1.5 A 4.5,4.5 0 0 0 6,10.5 Z';
      case 'hold':
        // Half square (left)
        return 'M 1.6,2.1 L 6,2.1 L 6,9.9 L 1.6,9.9 Z';
    }
  } else {
    switch (type) {
      case 'linear':
        // Half diamond (right triangle)
        return 'M 6,1.2 L 10.8,6 L 6,10.8 Z';
      case 'bezier':
        // Half hourglass (Easy Ease out)
        return 'M 10.6,2 L 6,4.5 L 6,7.5 L 10.6,10 C 8.9,7.4 8.9,4.6 10.6,2 Z';
      case 'auto-bezier':
        // Half circle (right)
        return 'M 6,1.5 A 4.5,4.5 0 0 1 6,10.5 Z';
      case 'hold':
        // Half square (right)
        return 'M 6,2.1 L 10.4,2.1 L 10.4,9.9 L 6,9.9 Z';
    }
  }
}

export const KeyframeGlyph: React.FC<KeyframeGlyphProps> = ({
  inType,
  outType,
  selected,
  onMouseDown,
  onContextMenu,
  title,
}) => {
  const fill = selected ? 'var(--accent)' : 'var(--keyframe-idle)';
  const stroke = selected ? 'var(--accent)' : 'var(--bg)';

  return (
    <button
      type="button"
      className={`kf-glyph-btn ${selected ? 'is-selected' : ''}`}
      data-in-type={inType}
      data-out-type={outType}
      onMouseDown={onMouseDown}
      onContextMenu={onContextMenu}
      title={title}
      aria-label={title ?? `Keyframe (${inType} / ${outType})`}
    >
      <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
        <path
          d={halfPath('left', inType)}
          fill={fill}
          stroke={stroke}
          strokeWidth="0.7"
          strokeLinejoin="round"
        />
        <path
          d={halfPath('right', outType)}
          fill={fill}
          stroke={stroke}
          strokeWidth="0.7"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
};
