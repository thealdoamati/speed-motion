import { describe, expect, it } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import { DEFAULT_PROJECT } from '../engine/demoScene';
import { INITIAL_STATE, editorReducer } from '../state/editorReducer';
import { CanvasStage } from '../components/CanvasStage';
import type { Layer } from '../types/motion';

function makeEditableTextLayer(content: string): Layer {
  return {
    id: 'layer_text_edit',
    name: 'Text',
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
      content,
      mode: 'point',
      typography: {
        fontFamily: 'Inter',
        fontSource: 'google',
        fontWeight: 500,
        fontSize: 64,
        tracking: 0,
        leading: 1.15,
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
      opacity: 100,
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

describe('ITEM 1: Text creation selects all and removes empty text on exit', () => {
  it('selects all initial text on focus so typing replaces "New text"', () => {
    const layer = makeEditableTextLayer('New text');
    const { container } = render(
      <CanvasStage
        project={DEFAULT_PROJECT}
        layers={[layer]}
        assets={[]}
        selectedLayerId={layer.id}
        editingTextLayerId={layer.id}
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

    const textarea = container.querySelector('.canvas-text-editor') as HTMLTextAreaElement;
    expect(textarea).toBeInTheDocument();
    fireEvent.focus(textarea);
    expect(textarea.selectionStart).toBe(0);
    expect(textarea.selectionEnd).toBe('New text'.length);
  });

  it('dispatches REMOVE_LAYER when exiting editing with empty text', () => {
    const layer = makeEditableTextLayer('   ');
    const dispatched: Array<{ type: string; id?: string }> = [];
    const { container } = render(
      <CanvasStage
        project={DEFAULT_PROJECT}
        layers={[layer]}
        assets={[]}
        selectedLayerId={layer.id}
        editingTextLayerId={layer.id}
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
        dispatch={(a) => dispatched.push(a as { type: string; id?: string })}
      />,
    );

    const textarea = container.querySelector('.canvas-text-editor') as HTMLTextAreaElement;
    fireEvent.keyDown(textarea, { key: 'Escape' });
    expect(dispatched.some((d) => d.type === 'REMOVE_LAYER' && d.id === layer.id)).toBe(true);

    const next = editorReducer(
      {
        ...INITIAL_STATE,
        present: {
          ...INITIAL_STATE.present,
          layers: [layer, ...INITIAL_STATE.present.layers],
          selectedLayerId: layer.id,
        },
      },
      { type: 'REMOVE_LAYER', id: layer.id },
    );
    expect(next.present.layers.some((l) => l.id === layer.id)).toBe(false);
  });
});
