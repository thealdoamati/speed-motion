// Generates the Speed Motion brand SVGs in apps/editor/public/.
// `pnpm --filter @speed-motion/brand generate`. Text is converted to curves, so the files do not depend on the font.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import opentype from 'opentype.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT = path.join(here, '../../apps/editor/public');
const FONT_FILE = createRequire(path.join(here, '../../apps/editor/package.json')).resolve(
  '@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-700-normal.woff',
);

export const COLOR = { blue: '#6F8BFF', violet: '#B07CFF', pink: '#FF8AC8', black: '#0B0B0C', square: '#161618' };

const num = (n) => +n.toFixed(2);
const bytes = fs.readFileSync(FONT_FILE);
const font = opentype.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));

/** 70/70 curve at rest: handles leave the ends with 52% of the width (86% on hover). */
const A = { x0: 22, y0: 78, x3: 78, y3: 22 };
const infl = 0.52;
const p1 = A.x0 + infl * (A.x3 - A.x0);
const p2 = A.x3 - infl * (A.x3 - A.x0);
const curve = `M${A.x0} ${A.y0}C${num(p1)} ${A.y0} ${num(p2)} ${A.y3} ${A.x3} ${A.y3}`;

/** The symbol, in a square of 100. `small` is the favicon version: no handles and a thicker stroke. */
export function symbol(id, { small = false } = {}) {
  const handles = small
    ? ''
    : `<path d="M${A.x0} ${A.y0}H${num(p1)}" stroke="${COLOR.blue}" stroke-opacity=".55" stroke-width="5" stroke-linecap="round"/>` +
      `<path d="M${A.x3} ${A.y3}H${num(p2)}" stroke="${COLOR.pink}" stroke-opacity=".55" stroke-width="5" stroke-linecap="round"/>`;
  const tips = small
    ? ''
    : `<circle cx="${num(p1)}" cy="${A.y0}" r="6.5" fill="${COLOR.blue}"/><circle cx="${num(p2)}" cy="${A.y3}" r="6.5" fill="${COLOR.pink}"/>`;
  return (
    `<defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${A.x0}" y1="${A.y0}" x2="${A.x3}" y2="${A.y3}">` +
    `<stop offset="0" stop-color="${COLOR.blue}"/><stop offset=".5" stop-color="${COLOR.violet}"/><stop offset="1" stop-color="${COLOR.pink}"/></linearGradient></defs>` +
    `<rect width="100" height="100" rx="26" fill="${COLOR.square}"/>` +
    `<rect x=".5" y=".5" width="99" height="99" rx="25.5" fill="none" stroke="#fff" stroke-opacity=".08"/>` +
    handles +
    `<path d="${curve}" fill="none" stroke="url(#${id})" stroke-width="${small ? 19 : 15}" stroke-linecap="round"/>` +
    tips
  );
}

/** Text as curves. Returns the path and width, with spacing in hundredths of em. */
function textPath(content, size, tracking, x, centerY) {
  const scale = size / font.unitsPerEm;
  const capHeight = (font.tables.os2?.sCapHeight ?? 0.7 * font.unitsPerEm) * scale;
  const base = centerY + capHeight / 2;
  const glyphs = [...content].map((c) => font.charToGlyph(c)); // no ligatures: the name uses none
  let cursor = x;
  const parts = glyphs.map((g, i) => {
    const outline = g.getPath(cursor, base, size).toPathData(2);
    cursor += g.advanceWidth * scale + tracking * 0.01 * size;
    if (glyphs[i + 1]) cursor += font.getKerningValue(g, glyphs[i + 1]) * scale;
    return outline;
  });
  return { d: parts.join(''), width: cursor - x - tracking * 0.01 * size };
}

function logo(color, id) {
  const side = 60;
  const gap = 9;
  const t = textPath('Speed Motion', 25, -4, side + gap, side / 2);
  const width = Math.ceil(side + gap + t.width);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${side}" width="${width * 2}" height="${side * 2}" role="img" aria-label="Speed Motion">` +
    `<g transform="scale(${side / 100})">${symbol(id)}</g><path d="${t.d}" fill="${color}"/></svg>\n`
  );
}

const save = (name, content) => {
  fs.mkdirSync(path.dirname(path.join(OUTPUT, name)), { recursive: true });
  fs.writeFileSync(path.join(OUTPUT, name), content);
  console.log(name, `${content.length} bytes`);
};
const square = (id, o) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="200" height="200" role="img" aria-label="Speed Motion">${symbol(id, o)}</svg>\n`;

save('brand/speed-motion-dark.svg', logo('#FFFFFF', 'g1')); // for dark backgrounds
save('brand/speed-motion-light.svg', logo(COLOR.black, 'g2')); // for light backgrounds
save('brand/symbol.svg', square('g3'));
save('favicon.svg', square('g4', { small: true }));
