import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const folder = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../apps/editor/public');
const files = ['brand/speed-motion-dark.svg', 'brand/speed-motion-light.svg', 'brand/symbol.svg', 'favicon.svg'];
const read = (name) => fs.readFileSync(path.join(folder, name), 'utf8');

test('the brand SVGs do not depend on an installed font', () => {
  for (const name of files) {
    const svg = read(name);
    assert.doesNotMatch(svg, /<text|font-family/, name);
    assert.match(svg, /^<svg[^>]*viewBox=/, name);
  }
});

test('only brand colors appear in the files', () => {
  const allowed = new Set(['#6F8BFF', '#B07CFF', '#FF8AC8', '#161618', '#FFFFFF', '#0B0B0C', '#FFF']);
  for (const name of files) {
    for (const [color] of read(name).matchAll(/#[0-9A-Fa-f]{3,6}\b/g)) {
      assert.ok(allowed.has(color.toUpperCase()) || allowed.has(color), `${name}: ${color}`);
    }
  }
});

test('the dark logo has light text and the light one dark text', () => {
  assert.match(read('brand/speed-motion-dark.svg'), /<path d="M[^"]*" fill="#FFFFFF"\/><\/svg>/);
  assert.match(read('brand/speed-motion-light.svg'), /fill="#0B0B0C"\/><\/svg>/);
});

test('the favicon has no dot or handles, which vanish at 16 px', () => {
  assert.doesNotMatch(read('favicon.svg'), /<circle cx/);
  assert.match(read('brand/symbol.svg'), /<circle cx/);
});
