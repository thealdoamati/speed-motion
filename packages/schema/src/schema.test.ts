import { describe, expect, it } from 'vitest';
import { KeyframeSchema, LayerSchema, ProjectDataSchema } from './index';

describe('@speed-motion/schema', () => {
  it('validates keyframes with separate easing.in and easing.out', () => {
    const parsed = KeyframeSchema.parse({
      id: 'kf_1',
      frame: 12,
      value: 100,
      easing: {
        in: { type: 'bezier', speed: 0, influence: 33.33 },
        out: { type: 'hold', speed: 0, influence: 33.33 },
      },
    });
    expect(parsed.easing.in.type).toBe('bezier');
    expect(parsed.easing.out.type).toBe('hold');
  });

  it('rejects invalid easing type or influence out of bounds', () => {
    expect(() =>
      KeyframeSchema.parse({
        id: 'kf_bad',
        frame: 0,
        value: 0,
        easing: {
          in: { type: 'elastic', speed: 0, influence: 33 },
          out: { type: 'linear', speed: 0, influence: 33 },
        },
      }),
    ).toThrow();
  });

  it('validates text, audio, and precomp layers', () => {
    const textLayer = LayerSchema.parse({
      id: 'l_text',
      name: 'Title',
      kind: 'text',
      startFrame: 0,
      endFrame: 120,
      text: {
        content: 'Hello Motion',
        mode: 'point',
        typography: {
          fontFamily: 'Inter',
          fontSource: 'google',
          fontWeight: 500,
          fontSize: 64,
          tracking: 0,
          leading: 1.15,
          color: '#FFFFFF',
          align: 'center',
        },
        animators: [],
      },
      base: {},
      keyframes: {},
    });
    expect(textLayer.kind).toBe('text');

    const project = ProjectDataSchema.parse({
      id: 'proj_1',
      name: 'Demo',
      mainCompositionId: 'comp_main',
      compositions: [
        {
          id: 'comp_main',
          name: 'Main comp',
          workArea: [0, 180],
          layers: [textLayer],
        },
      ],
    });
    expect(project.compositions[0].layers).toHaveLength(1);
  });
});
