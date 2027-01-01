import { describe, expect, it } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import { INITIAL_STATE, editorReducer } from '../state/editorReducer';
import { evaluateLayerTransform } from '../engine/interpolation';
import { RightPanel } from '../components/RightPanel';
import { CanvasStage } from '../components/CanvasStage';

describe('ITEM 5: Anchor Point Mover & Canvas Anchor Glyph', () => {
  it('moves anchor to top-left (↖) and compensates position so layer stays still', () => {
    const layer = INITIAL_STATE.present.layers[0]; // 460x300
    const before = evaluateLayerTransform(layer, 12, 30);

    const state = editorReducer(INITIAL_STATE, {
      type: 'MOVE_ANCHOR_COMPENSATED',
      layerId: layer.id,
      targetAnchorX: -230,
      targetAnchorY: -150,
      keyframeMode: 'insert',
      recordHistory: true,
    });

    const after = evaluateLayerTransform(state.present.layers[0], 12, 30);
    expect(after.anchorX).toBe(-230);
    expect(after.anchorY).toBe(-150);

    // Verify exact compensation: newPos - R*S*newAnchor == oldPos - R*S*oldAnchor
    const rad = (before.rotation * Math.PI) / 180;
    const screenBeforeX =
      before.positionX -
      (before.anchorX * (before.scaleX / 100) * Math.cos(rad) -
        before.anchorY * (before.scaleY / 100) * Math.sin(rad));
    const screenAfterX =
      after.positionX -
      (after.anchorX * (after.scaleX / 100) * Math.cos(rad) -
        after.anchorY * (after.scaleY / 100) * Math.sin(rad));
    expect(screenAfterX).toBeCloseTo(screenBeforeX, 0);
  });

  it('renders 3x3 Anchor Point Mover and keyframe mode dropdown in RightPanel', () => {
    const dispatched: Array<{ type: string; targetAnchorX?: number; targetAnchorY?: number }> = [];
    const { container } = render(
      <RightPanel
        collapsed={false}
        layer={INITIAL_STATE.present.layers[0]}
        allLayers={INITIAL_STATE.present.layers}
        assets={[]}
        favoriteFonts={[]}
        recentFonts={[]}
        currentFrame={12}
        totalFrames={90}
        onUploadFontFile={() => {}}
        dispatch={(a) => dispatched.push(a as { type: string; targetAnchorX?: number; targetAnchorY?: number })}
      />,
    );

    const cells = container.querySelectorAll('.anchor-cell-btn');
    expect(cells).toHaveLength(9);
    fireEvent.click(cells[0]); // ↖
    const moveAction = dispatched.find((d) => d.type === 'MOVE_ANCHOR_COMPENSATED');
    expect(moveAction?.targetAnchorX).toBe(-230);
    expect(moveAction?.targetAnchorY).toBe(-150);
  });

  it('renders 8px anchor glyph only on selected layer in CanvasStage', () => {
    const { container } = render(
      <CanvasStage
        project={INITIAL_STATE.present.project}
        layers={INITIAL_STATE.present.layers}
        assets={[]}
        selectedLayerId="layer_card"
        editingTextLayerId={null}
        activeTool="select"
        canvasPan={{ x: 0, y: 0 }}
        currentFrame={12}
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

    expect(container.querySelectorAll('.canvas-anchor-glyph')).toHaveLength(1);
  });
});
