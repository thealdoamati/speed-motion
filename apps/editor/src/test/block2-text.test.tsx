import { describe, expect, it } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import { INITIAL_STATE, editorReducer } from '../state/editorReducer';
import { TEXT_PRESETS, evaluateTextUnits } from '../engine/textAnimators';
import { isFontCached, loadGoogleFont } from '../services/fontsService';
import { LeftPanel } from '../components/LeftPanel';
import { CanvasStage } from '../components/CanvasStage';
import { GraphEditorView } from '../components/GraphEditorView';

describe('Block 2: Text + Speed Graph focus', () => {
  it('creates point text on T+click and updates typography', () => {
    const dispatched: Array<{ type: string; layers?: Array<{ kind: string; text?: { mode: string } }> }> = [];
    const { container } = render(
      <CanvasStage
        project={INITIAL_STATE.present.project}
        layers={INITIAL_STATE.present.layers}
        assets={[]}
        selectedLayerId="layer_card"
        editingTextLayerId={null}
        activeTool="text"
        canvasPan={{ x: 0, y: 0 }}
        currentFrame={0}
        isPlaying={false}
        loop={true}
        canvasZoom={0}
        isLoadingImport={false}
        onOpenFilePicker={() => {}}
        onImportFilesAtCanvas={() => {}}
        onDropAssetAtCanvas={() => {}}
        dispatch={(a) => dispatched.push(a as { type: string; layers?: Array<{ kind: string; text?: { mode: string } }> })}
      />,
    );

    const toolbarBtns = container.querySelectorAll('.canvas-tool-pill .pill-btn');
    expect(toolbarBtns).toHaveLength(5);

    const artboard = container.querySelector('.canvas-artboard') as HTMLElement;
    fireEvent.mouseDown(artboard, { clientX: 200, clientY: 150, button: 0 });
    fireEvent.mouseUp(window, { clientX: 200, clientY: 150 });

    const addAction = dispatched.find((d) => d.type === 'ADD_LAYERS');
    expect(addAction?.layers?.[0].kind).toBe('text');
    expect(addAction?.layers?.[0].text?.mode).toBe('point');
  });

  it('provides all text presets and disables them when non-text layer is selected', () => {
    expect(TEXT_PRESETS.length).toBeGreaterThanOrEqual(14);
    const names = TEXT_PRESETS.map((p) => p.name);
    expect(names.slice(0, 14)).toEqual([
      'Text Rise',
      'Text Fade Up',
      'Typewriter',
      'Text Blur In',
      'Text Scale Pop',
      'Line Reveal',
      'Tracking In',
      'Word Highlight',
      'Counter',
      'Text Out',
      'Bounce Letters',
      'Elastic Words',
      'Wave',
      'Slot Roll',
    ]);

    const { container, rerender } = render(
      <LeftPanel
        collapsed={false}
        activeTab="presets"
        assets={[]}
        layers={INITIAL_STATE.present.layers}
        selectedLayerId="layer_card"
        currentFrame={0}
        presetMode="auto"
        onOpenFilePicker={() => {}}
        onImportFilesToLibrary={() => {}}
        dispatch={() => {}}
      />,
    );

    const disabledTextCards = container.querySelectorAll('.preset-card-text.is-disabled');
    expect(disabledTextCards).toHaveLength(TEXT_PRESETS.length);

    const textLayer = {
      ...INITIAL_STATE.present.layers[0],
      id: 'layer_text_1',
      name: 'Title',
      kind: 'text' as const,
      text: {
        content: 'Hello World',
        mode: 'point' as const,
        typography: {
          fontFamily: 'Inter',
          fontSource: 'google' as const,
          fontWeight: 500,
          fontSize: 64,
          tracking: 0,
          leading: 1.15,
          color: '#FFFFFF',
          align: 'center' as const,
        },
        animators: [],
      },
    };

    rerender(
      <LeftPanel
        collapsed={false}
        activeTab="presets"
        assets={[]}
        layers={[textLayer, ...INITIAL_STATE.present.layers]}
        selectedLayerId="layer_text_1"
        currentFrame={0}
        presetMode="auto"
        onOpenFilePicker={() => {}}
        onImportFilesToLibrary={() => {}}
        dispatch={() => {}}
      />,
    );

    const enabledTextCards = container.querySelectorAll('.preset-card-text:not(.is-disabled)');
    expect(enabledTextCards).toHaveLength(TEXT_PRESETS.length);
    expect(
      container.querySelector('.preset-preview-canvas')?.getAttribute('data-preview-text'),
    ).toBe('Hello World');
  });

  it('evaluates text animators (Text Fade Up, Counter, Typewriter)', () => {
    const fadePreset = TEXT_PRESETS.find((p) => p.id === 'text-fade-up')!;
    const anim = fadePreset.buildAnimator(0);
    const evalStart = evaluateTextUnits(
      {
        content: 'ABC',
        mode: 'point',
        typography: {
          fontFamily: 'Inter',
          fontSource: 'google',
          fontWeight: 500,
          fontSize: 48,
          tracking: 0,
          leading: 1.15,
          color: '#FFF',
          align: 'center',
        },
        animators: [anim],
      },
      0,
      30,
    );
    expect(evalStart.units).toHaveLength(3);
    expect(evalStart.units[0].opacity).toBe(0);
    expect(evalStart.units[0].y).toBeCloseTo(12, 1);

    const counterPreset = TEXT_PRESETS.find((p) => p.id === 'counter')!;
    const counterEval = evaluateTextUnits(
      {
        content: '1000',
        mode: 'point',
        typography: {
          fontFamily: 'Inter',
          fontSource: 'google',
          fontWeight: 500,
          fontSize: 48,
          tracking: 0,
          leading: 1.15,
          color: '#FFF',
          align: 'center',
        },
        animators: [counterPreset.buildAnimator(0)],
      },
      30,
      30,
    );
    expect(counterEval.displayOverride).toBe('1,000');
  });

  it('loads and caches chosen Google Font', () => {
    expect(isFontCached('Space Grotesk')).toBe(false);
    loadGoogleFont('Space Grotesk', [400, 700]);
    expect(isFontCached('Space Grotesk')).toBe(true);
    const links = document.head.querySelectorAll('link[data-font-family="Space Grotesk"]');
    expect(links).toHaveLength(1);
    loadGoogleFont('Space Grotesk', [400, 700]);
    expect(document.head.querySelectorAll('link[data-font-family="Space Grotesk"]')).toHaveLength(1);
  });

  it('focuses handles only on selected keyframes in Speed Graph and isolates channel', () => {
    const layer = INITIAL_STATE.present.layers[0];
    const selectedId = layer.keyframes.opacity[0].id;
    const { container } = render(
      <GraphEditorView
        layer={layer}
        totalFrames={90}
        fps={30}
        currentFrame={12}
        graphMode="speed"
        activeChannels={['opacity']}
        selectedKeyframeIds={[selectedId]}
        zoom={9}
        dispatch={() => {}}
      />,
    );
    // Only the selected keyframe's outgoing handle is shown (1 handle instead of 2)
    expect(container.querySelectorAll('.graph-handle')).toHaveLength(1);

    const isolated = editorReducer(INITIAL_STATE, {
      type: 'ISOLATE_GRAPH_CHANNEL',
      channel: 'position',
    });
    expect(isolated.activeGraphChannels).toEqual(['position']);
  });
});
