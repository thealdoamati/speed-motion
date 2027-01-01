import { describe, expect, it } from 'vitest';
import { trimLogo, drawingBounds, logoOnPlate } from '../video/logoSvg';
import { logoSize } from '../video/build';

const viewBox = (svg: string) => /viewBox="([^"]*)"/.exec(svg)![1];

describe('trimming the logo to the drawing', () => {
  it('a drawing loose in the box (common in site logos) gets its own box, and the logo centers', () => {
    const svg = '<svg viewBox="0 0 56 40" fill="none"><path d="M12 10H56V30H12Z" fill="#000"/></svg>';
    expect(viewBox(trimLogo(svg))).toBe('12 10 44 20');
    expect(logoSize(trimLogo(svg))).toEqual([44, 20]);
  });

  it('reads relative commands, curves and repeated pairs', () => {
    expect(drawingBounds('<svg><path d="M10 10c5 0 5 20 0 20z"/></svg>')).toEqual({ x0: 10, y0: 10, x1: 15, y1: 30 });
    expect(drawingBounds('<svg><path d="M0 0 10 0 10 10"/></svg>')).toEqual({ x0: 0, y0: 0, x1: 10, y1: 10 });
    expect(drawingBounds('<svg><path d="m5 5 h10 v10 H5 z"/></svg>')).toEqual({ x0: 5, y0: 5, x1: 15, y1: 15 });
  });

  it('sums paths, rectangles and circles', () => {
    const svg = '<svg><path d="M0 0H5V5H0Z"/><rect x="20" y="2" width="10" height="4"/><circle cx="40" cy="20" r="5"/></svg>';
    expect(drawingBounds(svg)).toEqual({ x0: 0, y0: 0, x1: 45, y1: 25 });
  });

  it('what is already tight stays as is', () => {
    const svg = '<svg viewBox="0 0 20 10"><path d="M0 0H20V10H0Z"/></svg>';
    expect(trimLogo(svg)).toBe(svg);
    // less than 3% spare is not worth changing
    const almost = '<svg viewBox="0 0 100 10"><path d="M2 0H100V10H2Z"/></svg>';
    expect(trimLogo(almost)).toBe(almost);
  });

  it('when in doubt, leaves it: arc, transform, text and SVG without viewBox', () => {
    for (const svg of [
      '<svg viewBox="0 0 50 50"><path d="M10 10a5 5 0 0 1 10 0"/></svg>',
      '<svg viewBox="0 0 50 50"><path transform="scale(2)" d="M10 10H20V20Z"/></svg>',
      '<svg viewBox="0 0 50 50"><text x="10" y="10">a</text><path d="M10 10H20V20Z"/></svg>',
      '<svg><path d="M10 10H20V20Z"/></svg>',
    ])
      expect(trimLogo(svg)).toBe(svg);
  });

  it('a stroke thickens the drawing: the box gets slack and does not cut the line', () => {
    const svg = '<svg viewBox="0 0 100 100"><path d="M40 40H60" stroke="#000" stroke-width="10"/></svg>';
    expect(viewBox(trimLogo(svg))).toBe('35 35 30 10');
  });

  it('a bitmap logo without transparency gets a light plate on dark; a plain SVG does not change', () => {
    const img = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 50"><image href="data:image/png;base64,AAAA" width="200" height="50"/></svg>';
    const plate = logoOnPlate(img);
    expect(plate).toContain('<rect');
    expect(viewBox(plate)).toBe('-24 -24 248 98');
    expect(plate).toContain('<image');
    // with transparent background: painted white and no plate
    const alpha = logoOnPlate(img.replace('<svg ', '<svg data-alpha="1" '));
    expect(alpha).toContain('feColorMatrix');
    expect(alpha).toContain('filter="url(#white)"');
    expect(alpha).not.toContain('<rect');
    const vector = '<svg viewBox="0 0 10 10"><path d="M0 0H10V10Z"/></svg>';
    expect(logoOnPlate(vector)).toBe(vector);
  });
});
