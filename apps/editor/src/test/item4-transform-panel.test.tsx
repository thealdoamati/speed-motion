import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { DEFAULT_PROJECT } from '../engine/demoScene';
import { INITIAL_STATE, editorReducer } from '../state/editorReducer';
import { RightPanel } from '../components/RightPanel';
import { renderFrame } from '../services/exportService';

describe('ITEM 4: AE Transform Panel & Anchor Point', () => {
  it('renders 5 compact transform rows (anchor, position, scale with link, rotation, opacity)', () => {
    const { container } = render(
      <RightPanel
        collapsed={false}
        layer={INITIAL_STATE.present.layers[0]}
        allLayers={INITIAL_STATE.present.layers}
        assets={[]}
        favoriteFonts={[]}
        recentFonts={[]}
        currentFrame={0}
        totalFrames={90}
        onUploadFontFile={() => {}}
        dispatch={() => {}}
      />,
    );

    const labels = Array.from(container.querySelectorAll('.prop-label')).map(
      (el) => el.textContent,
    );
    expect(labels).toContain('Anchor point');
    expect(labels).toContain('Position');
    expect(labels).toContain('Scale');
    expect(labels).toContain('Rotation');
    expect(labels).toContain('Opacity');
    expect(
      container.querySelector('button[aria-label="Toggle proportional scale lock"]'),
    ).toBeInTheDocument();
  });

  it('scales X and Y proportionally when linked and toggles pair keyframes', () => {
    const layer = INITIAL_STATE.present.layers[0];
    let state = editorReducer(INITIAL_STATE, {
      type: 'SET_PROP_VALUE',
      layerId: layer.id,
      prop: 'scaleX',
      value: 150,
      recordHistory: true,
    });
    const at0 = state.present.layers[0];
    expect(at0.keyframes.scaleX.some((k) => k.frame === 12 && k.value === 150)).toBe(true);
    expect(at0.keyframes.scaleY.some((k) => k.frame === 12 && k.value === 150)).toBe(true);

    state = editorReducer(state, {
      type: 'TOGGLE_PAIR_KEYFRAMES',
      layerId: layer.id,
      props: ['anchorX', 'anchorY'],
      frame: 12,
    });
    expect(state.present.layers[0].keyframes.anchorX).toHaveLength(1);
    expect(state.present.layers[0].keyframes.anchorY).toHaveLength(1);
  });

  it('applies translate(position) -> rotate -> scale -> translate(-anchor) in renderFrame', () => {
    const layer = {
      ...INITIAL_STATE.present.layers[0],
      keyframes: {
        ...INITIAL_STATE.present.layers[0].keyframes,
        anchorX: [],
        anchorY: [],
        positionX: [],
        positionY: [],
        rotation: [],
        scaleX: [],
        scaleY: [],
        opacity: [],
      },
      base: {
        anchorX: 50,
        anchorY: -30,
        positionX: 100,
        positionY: 40,
        scaleX: 100,
        scaleY: 100,
        rotation: 45,
        opacity: 100,
        volume: 100,
      },
    };

    const translate = vi.fn();
    const rotate = vi.fn();
    const scale = vi.fn();
    const mockCtx = {
      fillStyle: '',
      globalAlpha: 1,
      save: vi.fn(),
      restore: vi.fn(),
      translate,
      rotate,
      scale,
      fillRect: vi.fn(),
      createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
      beginPath: vi.fn(),
      roundRect: vi.fn(),
      fill: vi.fn(),
    } as unknown as CanvasRenderingContext2D;

    renderFrame(mockCtx, 0, DEFAULT_PROJECT, [layer], [], new Map());
    expect(translate).toHaveBeenNthCalledWith(1, DEFAULT_PROJECT.width / 2 + 100, DEFAULT_PROJECT.height / 2 + 40);
    expect(rotate).toHaveBeenCalled();
    expect(scale).toHaveBeenCalledWith(1, 1);
    expect(translate).toHaveBeenNthCalledWith(2, -50, 30);
  });
});
