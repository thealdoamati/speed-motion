import { TEXT_PRESETS } from '../engine/textAnimators';
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { INITIAL_STATE } from '../state/editorReducer';
import { LeftPanel } from '../components/LeftPanel';

describe('ITEM 2: Text preset preview canvas', () => {
  it('shows "Aa" when no text layer is selected and shows selected text layer content/font/weight when selected', () => {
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

    const canvasesDefault = container.querySelectorAll('.preset-preview-canvas');
    expect(canvasesDefault).toHaveLength(TEXT_PRESETS.length);
    expect(canvasesDefault[0].getAttribute('data-preview-text')).toBe('Aa');

    const textLayer = {
      ...INITIAL_STATE.present.layers[0],
      id: 'layer_text_hello',
      name: 'Hello',
      kind: 'text' as const,
      text: {
        content: 'Hello',
        mode: 'point' as const,
        typography: {
          fontFamily: 'Space Grotesk',
          fontSource: 'google' as const,
          fontWeight: 700,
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
        selectedLayerId="layer_text_hello"
        currentFrame={0}
        presetMode="auto"
        onOpenFilePicker={() => {}}
        onImportFilesToLibrary={() => {}}
        dispatch={() => {}}
      />,
    );

    const canvasesText = container.querySelectorAll('.preset-preview-canvas');
    expect(canvasesText).toHaveLength(TEXT_PRESETS.length);
    expect(canvasesText[0].getAttribute('data-preview-text')).toBe('Hello');
    expect(canvasesText[0].getAttribute('data-preview-font')).toBe('Space Grotesk');
    expect(canvasesText[0].getAttribute('data-preview-weight')).toBe('700');
  });
});
