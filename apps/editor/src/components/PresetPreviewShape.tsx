import React, { useEffect, useRef } from 'react';
import type { MotionPreset } from '../types/motion';

// One shared rAF clock drives every preset thumbnail.
const subs = new Set<(now: number) => void>();
let raf = 0;
const tick = (now: number) => {
  subs.forEach((fn) => fn(now));
  raf = requestAnimationFrame(tick);
};
function subscribe(fn: (now: number) => void): () => void {
  subs.add(fn);
  if (subs.size === 1) raf = requestAnimationFrame(tick);
  return () => {
    subs.delete(fn);
    if (subs.size === 0) cancelAnimationFrame(raf);
  };
}

const PX = 0.18; // preset px -> thumbnail px
const clampPx = (v: number) => Math.max(-22, Math.min(22, v));

/** Thumbnail animated from the preset's real evaluate(), so bounces/elastics look right. */
export const PresetPreviewShape: React.FC<{ preset: MotionPreset }> = ({ preset }) => {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const dur = (preset.defaultDuration / 30) * 1000;
    const period = dur + 650;
    return subscribe((now) => {
      const el = ref.current;
      if (!el) return;
      const t = Math.min(1, (now % period) / dur);
      const d = preset.evaluate(t, preset.defaultParams);
      const s = d.scale ?? 1;
      el.style.transform = `translate(${clampPx((d.x ?? 0) * PX)}px, ${clampPx((d.y ?? 0) * PX)}px) rotate(${
        d.rotation ?? 0
      }deg) scale(${s * (d.scaleX ?? 1)}, ${s * (d.scaleY ?? 1)})`;
      el.style.opacity = String(d.opacity ?? 1);
      el.style.filter = d.blur && d.blur > 0.3 ? `blur(${Math.min(5, d.blur * 0.12)}px)` : '';
    });
  }, [preset]);

  return <div ref={ref} className="preset-preview-shape" style={{ animation: 'none' }} />;
};
