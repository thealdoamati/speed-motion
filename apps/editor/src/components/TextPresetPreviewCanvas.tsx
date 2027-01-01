import React, { useEffect, useMemo, useRef } from 'react';
import type { Layer, TextConfig } from '../types/motion';
import { evaluateTextUnits, type TextPresetDef } from '../engine/textAnimators';

interface TextPresetPreviewCanvasProps {
  preset: TextPresetDef;
  selectedTextLayer?: Layer;
}

export const TextPresetPreviewCanvas: React.FC<TextPresetPreviewCanvasProps> = ({
  preset,
  selectedTextLayer,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const previewMeta = useMemo(() => {
    const rawContent = selectedTextLayer?.text?.content?.split('\n')[0]?.trim() || 'Aa';
    const content = rawContent.length > 12 ? `${rawContent.slice(0, 11)}…` : rawContent;
    const fontFamily = selectedTextLayer?.text?.typography.fontFamily || 'Inter';
    const fontWeight = selectedTextLayer?.text?.typography.fontWeight || 500;
    return { content, fontFamily, fontWeight };
  }, [selectedTextLayer]);

  const textConfig: TextConfig = useMemo(
    () => ({
      content: previewMeta.content,
      mode: 'point',
      typography: {
        fontFamily: previewMeta.fontFamily,
        fontSource: selectedTextLayer?.text?.typography.fontSource || 'google',
        fontWeight: previewMeta.fontWeight,
        fontSize: previewMeta.content.length > 5 ? 13 : 16,
        tracking: 0,
        leading: 1.15,
        color: '#8A8A8A',
        align: 'center',
      },
      animators: [preset.buildAnimator(0)],
    }),
    [previewMeta, preset, selectedTextLayer?.text?.typography.fontSource],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = 96;
    const h = 44;
    const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
    canvas.width = w * dpr;
    canvas.height = h * dpr;

    let rafId = 0;
    let isVisible = true;
    const startTime = performance.now();

    const drawFrame = (frame: number) => {
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      const evaluated = evaluateTextUnits(textConfig, frame, 30);
      const fontSize = textConfig.typography.fontSize;
      ctx.font = `${textConfig.typography.fontWeight} ${fontSize}px "${textConfig.typography.fontFamily}", sans-serif`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';

      const color =
        getComputedStyle(canvas).getPropertyValue('--text-secondary').trim() || '#8A8A8A';

      const totalWidth = evaluated.units.reduce(
        (acc, u) => acc + ctx.measureText(u.text).width,
        0,
      );
      let cursorX = (w - Math.min(w - 8, totalWidth)) / 2;
      const centerY = h / 2;

      evaluated.units.forEach((u) => {
        const uw = ctx.measureText(u.text).width;
        ctx.save();
        ctx.translate(cursorX + uw / 2 + u.x * 0.35, centerY + u.y * 0.35);
        ctx.rotate((u.rotation * Math.PI) / 180);
        ctx.scale(u.scaleX / 100, u.scaleY / 100);
        ctx.globalAlpha = Math.max(0, Math.min(1, u.opacity / 100));

        if (u.highlightColor) {
          ctx.fillStyle = u.highlightColor;
          ctx.fillRect(-uw / 2 - 2, -fontSize * 0.55, uw + 4, fontSize * 1.1);
        }

        ctx.fillStyle = color;
        ctx.fillText(u.text, -uw / 2, 0);
        ctx.restore();
        cursorX += uw;
      });

      ctx.restore();
    };

    const tick = (now: number) => {
      if (!isVisible) return;
      const elapsedSec = (now - startTime) / 1000;
      const loopFrame = (elapsedSec * 30) % 45;
      drawFrame(loopFrame);
      rafId = requestAnimationFrame(tick);
    };

    const startLoop = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(tick);
    };

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          isVisible = entries[0]?.isIntersecting ?? true;
          if (isVisible) startLoop();
          else cancelAnimationFrame(rafId);
        },
        { threshold: 0.05 },
      );
      observer.observe(canvas);
    } else {
      startLoop();
    }

    return () => {
      cancelAnimationFrame(rafId);
      observer?.disconnect();
    };
  }, [textConfig]);

  return (
    <canvas
      ref={canvasRef}
      className="preset-preview-canvas"
      data-preview-text={previewMeta.content}
      data-preview-font={previewMeta.fontFamily}
      data-preview-weight={previewMeta.fontWeight}
      aria-hidden="true"
    />
  );
};
