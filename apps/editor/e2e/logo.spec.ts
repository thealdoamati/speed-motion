/** Logo animation, stage 1: SVG in parts. */
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

/** The dev server serves the test file. */
const readLogo = (page: Page) => page.evaluate(async () => (await fetch('/e2e/logo-test.svg?raw-file')).text());

test('the parts drawn together equal the original SVG', async ({ editor }) => {
  const r = await editor.evaluate(async (markup) => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { splitIntoParts } = await load('/src/engine/vector.ts');
    const { createSvgLayerFromMarkup } = await load('/src/engine/demoScene.ts');
    const { drawLayerForPreview } = await load('/src/services/exportService.ts');
    const W = 640;
    const H = 240;
    const canvas = () => {
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const ctx = c.getContext('2d', { willReadFrequently: true })!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, W, H);
      return ctx;
    };

    const original = canvas();
    const img = new Image();
    img.src = `data:image/svg+xml;utf8,${encodeURIComponent(markup)}`;
    await img.decode();
    original.drawImage(img, 0, 0, W, H);

    const layer = { ...createSvgLayerFromMarkup(markup, 'logo.svg', 90), width: W, height: H };
    for (const key of Object.keys(layer.keyframes)) layer.keyframes[key] = [];
    const { layers, reason } = splitIntoParts(layer, markup);
    if (reason) return { reason };
    const project = { name: 't', width: W, height: H, fps: 30, totalFrames: 90, background: '#fff' };
    const parts = canvas();
    for (const part of [...layers].reverse()) {
      if (part.kind === 'path') drawLayerForPreview(parts, part, layers, 0, project, [], new Map());
    }

    const a = original.getImageData(0, 0, W, H).data;
    const b = parts.getImageData(0, 0, W, H).data;
    const mask = new Uint8Array(W * H);
    let ink = 0;
    for (let i = 0; i < a.length; i += 4) {
      const diff = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
      if (diff > 24) mask[i / 4] = 1;
      if (a[i] < 250 || a[i + 1] < 250 || a[i + 2] < 250) ink++;
    }
    // a different solid area = 2×2 block; edge antialiasing is loose pixels
    let blocks = 0;
    for (let y = 0; y < H - 1; y++)
      for (let x = 0; x < W - 1; x++) {
        const i = y * W + x;
        if (mask[i] && mask[i + 1] && mask[i + W] && mask[i + W + 1]) blocks++;
      }
    return {
      count: layers.length - 1,
      blocks,
      different: mask.reduce((sum, v) => sum + v, 0),
      ink,
    };
  }, await readLogo(editor));

  expect(r.reason).toBeUndefined();
  expect(r.count).toBe(6);
  expect(r.ink).toBeGreaterThan(20000);
  // only the antialiasing difference on edges remains
  expect(r.blocks).toBeLessThan(5);
  expect(r.different! / r.ink!).toBeLessThan(0.015);
});

test('the SVG goes in as a group, opens on the timeline, animates together and ungroups', async ({ editor }) => {
  const data = await editor.evaluateHandle((markup) => {
    const dt = new DataTransfer();
    dt.items.add(new File([markup], 'logo.svg', { type: 'image/svg+xml' }));
    return dt;
  }, await readLogo(editor));
  const artboard = editor.locator('.canvas-artboard');
  const box = (await artboard.boundingBox())!;
  const drop = { dataTransfer: data, clientX: box.x + box.width / 2, clientY: box.y + box.height / 2 };
  const rows = editor.locator('.tl-name-row');
  const before = await rows.count();
  await artboard.dispatchEvent('dragover', drop);
  await artboard.dispatchEvent('drop', drop);

  // a single row, with the 6 shapes drawn
  await expect(editor.locator('.canvas-vector')).toHaveCount(6);
  await expect(rows).toHaveCount(before + 1);

  await editor.getByRole('button', { name: 'Open group' }).click();
  await expect(rows).toHaveCount(before + 7);
  await expect(editor.locator('.tl-path-thumb')).toHaveCount(6);
  await editor.getByRole('button', { name: 'Close group' }).click();
  await expect(rows).toHaveCount(before + 1);

  const inspector = editor.getByRole('complementary', { name: 'Property inspector' });
  await inspector.getByRole('button', { name: 'Ungroup' }).click();
  await expect(rows).toHaveCount(before + 6);
  await editor.keyboard.press('Control+z');
  await expect(rows).toHaveCount(before + 1);
});

test('mark two layers with Ctrl and group with Ctrl+G', async ({ editor }) => {
  const rows = editor.locator('.tl-name-row');
  const before = await rows.count();
  await rows.nth(0).locator('.tl-layer-title').click();
  await rows.nth(1).locator('.tl-layer-title').click({ modifiers: ['Control'] });
  await expect(editor.locator('.tl-name-row.is-selected')).toHaveCount(2);

  await editor.keyboard.press('Control+g');
  await expect(rows).toHaveCount(before - 1);
  await expect(editor.locator('.tl-layer-title', { hasText: 'Group 1' })).toBeVisible();

  await editor.keyboard.press('Control+Shift+G');
  await expect(rows).toHaveCount(before);
});
