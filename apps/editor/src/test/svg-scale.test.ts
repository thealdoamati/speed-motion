import { describe, expect, it } from 'vitest';
import { svgSize } from '../services/mediaService';

const svg = (attrs: string) => `<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" ${attrs}></svg>`;

describe('layer size of an SVG', () => {
  it('follows the viewBox proportion, enlarging a small file', () => {
    expect(svgSize(svg('width="140" height="40" viewBox="0 0 140 40"'))).toEqual({ width: 420, height: 120 });
  });

  it('uses width and height without viewBox', () => {
    expect(svgSize(svg('width="24px" height="48px"'))).toEqual({ width: 210, height: 420 });
  });

  it('falls back to 320 × 320 without measurements', () => {
    expect(svgSize(svg('width="100%" height="100%"'))).toEqual({ width: 320, height: 320 });
  });
});
