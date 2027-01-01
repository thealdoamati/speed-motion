/** The AI sign: three dots that spin and breathe. Still, it is just the mark; `vivo`, it is working. */
import React from 'react';

export const Dots: React.FC<{ vivid?: boolean }> = ({ vivid }) => (
  <span className="ai-dots" data-live={vivid} aria-hidden="true">
    <i />
    <i />
    <i />
  </span>
);
