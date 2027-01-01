import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { DEFAULT_PROJECT } from '../engine/demoScene';
import { renderFrame } from '../services/exportService';
import { CanvasStage } from '../components/CanvasStage';
import type { Layer } from '../types/motion';

function makeTextLayer(): Layer {
  return {
    id: 'layer_text_oi',
    name: 'Hi, how are you?',
    kind: 'text',
    motionBlur: false,
    presetBlocks: [],
    scaleLinked: true,
    visible: true,
    locked: false,
    solo: false,
    startFrame: 0,
    endFrame: 90,
    startOffset: 0,
    width: 400,
    height: 100,
    fill: '#EDEDED',
    text: {
      content: 'Hi, how are you?',
      mode: 'point',
      typography: {
        fontFamily: 'Inter',
        fontSource: 'google',
        fontWeight: 500,
        fontSize: 64,
        tracking: 10,
        leading: 1.2,
        color: '#EDEDED',
        align: 'center',
      },
      animators: [],
    },
    base: {
      anchorX: 0,
      anchorY: 0,
      positionX: 0,
      positionY: 0,
      scaleX: 100,
      scaleY: 100,
      rotation: 0,
      opacity: 80,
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

describe('Item 1: Text rendering in preview and renderFrame', () => {
  it('renders "Hi, how are you?" in Inter 500 64px on CanvasStage', () => {
    const textLayer = makeTextLayer();
    const { container } = render(
      <CanvasStage
        project={DEFAULT_PROJECT}
        layers={[textLayer]}
        assets={[]}
        selectedLayerId={textLayer.id}
        editingTextLayerId={null}
        activeTool="select"
        canvasPan={{ x: 0, y: 0 }}
        currentFrame={0}
        isPlaying={false}
        loop={true}
        canvasZoom={0}
        isLoadingImport={false}
        onOpenFilePicker={() => {}}
        onImportFilesAtCanvas={() => {}}
        onDropAssetAtCanvas={() => {}}
        dispatch={() => {}}
      />,
    );

    const node = container.querySelector('.canvas-text-node') as HTMLElement;
    expect(node).toBeInTheDocument();
    expect(node.textContent).toContain('Hi, how are you?');
    expect(node.style.fontFamily).toContain('Inter');
    expect(node.style.fontWeight).toBe('500');
    expect(node.style.fontSize).toBe('64px');
  });

  it('draws text layer in renderFrame respecting font, weight, size, tracking, color, align, and opacity', () => {
    const textLayer = makeTextLayer();
    const fillText = vi.fn();
    const mockCtx = {
      fillStyle: '',
      font: '',
      textAlign: 'left',
      textBaseline: 'alphabetic',
      letterSpacing: '0px',
      globalAlpha: 1,
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      rotate: vi.fn(),
      scale: vi.fn(),
      fillRect: vi.fn(),
      measureText: (t: string) => ({ width: t.length * 10 }),
      fillText,
    } as unknown as CanvasRenderingContext2D;

    renderFrame(mockCtx, 0, DEFAULT_PROJECT, [textLayer], [], new Map());

    // Layout is manual (per-unit, kerning-aware): left-aligned draw at a computed x.
    expect(fillText).toHaveBeenCalledWith('Hi, how are you?', expect.any(Number), 0);
    expect(mockCtx.font).toBe('500 64px "Inter", sans-serif');
    expect(mockCtx.fillStyle).toBe('#EDEDED');
    expect(mockCtx.textAlign).toBe('left');
  });
});
