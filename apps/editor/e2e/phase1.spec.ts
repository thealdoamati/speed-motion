/** Lacunas L1–L4, tipografia e motion blur. */
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

const layerTitle = (page: Page, name: string) => page.locator('.tl-layer-title', { hasText: name });

async function createShape(page: Page, label: string) {
  await page.getByRole('button', { name: 'Shape', exact: true }).click();
  await page.getByRole('button', { name: label, exact: true }).click();
  await page.locator('.canvas-artboard').click({ position: { x: 90, y: 90 } });
}

test('L1: outline works on a common shape', async ({ editor }) => {
  await createShape(editor, 'Circle');
  const inspector = editor.getByRole('complementary', { name: 'Property inspector' });
  await expect(inspector.getByText('Stroke color')).toBeHidden();

  const row = inspector.locator('.prop-row', { has: editor.getByText('Stroke', { exact: true }) });
  await row.getByTitle('Drag to adjust (scrub) or click to type').click();
  await editor.keyboard.type('6');
  await editor.keyboard.press('Enter');

  await expect(inspector.getByText('Stroke color')).toBeVisible();
});

test('L3: creates a null layer from the shapes menu', async ({ editor }) => {
  await editor.getByRole('button', { name: 'Shape', exact: true }).click();
  await editor.getByRole('button', { name: 'Null (control)' }).click();
  await expect(layerTitle(editor, 'Null')).toBeVisible();
});

test('L4: the Spread Out preset shows the letters opening', async ({ editor }) => {
  await editor.getByRole('button', { name: 'Text', exact: true }).click();
  await editor.locator('.canvas-artboard').click({ position: { x: 90, y: 90 } });
  await editor.locator('.canvas-text-editor').press('Escape');

  await editor.getByRole('tab', { name: 'Presets' }).click();
  await editor.locator('.preset-card-text', { hasText: 'Spread Out' }).click();

  await expect(editor.getByText('Letter spread')).toBeVisible();
});

test('new text uses Plus Jakarta Sans loaded by the app', async ({ editor }) => {
  await editor.getByRole('button', { name: 'Text', exact: true }).click();
  await editor.locator('.canvas-artboard').click({ position: { x: 90, y: 90 } });
  await expect(editor.locator('.canvas-text-editor')).toHaveCSS('font-family', /Plus Jakarta Sans/);
  const loaded = await editor.evaluate(async () => (await document.fonts.load('600 64px "Plus Jakarta Sans"')).length);
  expect(loaded).toBeGreaterThan(0);
});

test('motion blur leaves a uniform trail, without a ghost at the start position', async ({ editor }) => {
  const alpha = await editor.evaluate(async () => {
    const path = '/src/services/exportService.ts';
    const ex = await import(/* @vite-ignore */ path);
    const demoPath = '/src/engine/demoScene.ts';
    const { createNullLayer } = await import(/* @vite-ignore */ demoPath);
    // 100×100 square moving 200 px per frame
    const linear = { in: { type: 'linear', speed: 0, influence: 33 }, out: { type: 'linear', speed: 0, influence: 33 } };
    const layer = createNullLayer(10);
    Object.assign(layer, { kind: 'rounded-rect', cornerRadius: 0, fill: '#000000', motionBlur: true });
    layer.keyframes.positionX = [
      { id: 'a', frame: 0, value: -400, easing: linear },
      { id: 'b', frame: 4, value: 400, easing: linear },
    ];
    const project = { name: 't', width: 1000, height: 200, fps: 30, totalFrames: 10, background: '#ffffff' };
    const canvas = document.createElement('canvas');
    canvas.width = project.width;
    canvas.height = project.height;
    const ctx = canvas.getContext('2d')!;
    ex.renderLayerWithMotionBlur(ctx, layer, [layer], 2, project, [], new Map());
    // at frame 2 the center is at x=500; 180° shutter = ±50 px
    return [340, 455, 500, 545, 660].map((x) => ctx.getImageData(x, 100, 1, 1).data[3] / 255);
  });
  const [before, left, center, right, after] = alpha;
  expect(before).toBeLessThan(0.02);
  expect(after).toBeLessThan(0.02);
  expect(center).toBeGreaterThan(0.95);
  expect(Math.abs(left - right), 'symmetric trail').toBeLessThan(0.08);
  expect(left).toBeGreaterThan(0.2);
  expect(left).toBeLessThan(0.8);
});

test('export applies letter spacing inside the word', async ({ editor }) => {
  const [normal, tight] = await editor.evaluate(async () => {
    const path = '/src/services/exportService.ts';
    const ex = await import(/* @vite-ignore */ path);
    const demoPath = '/src/engine/demoScene.ts';
    const { createNullLayer } = await import(/* @vite-ignore */ demoPath);
    await document.fonts.load('600 80px "Plus Jakarta Sans"');
    const project = { name: 't', width: 1000, height: 200, fps: 30, totalFrames: 10, background: '#ffffff' };
    // width in pixels of the drawn ink
    const inkWidth = (tracking: number) => {
      const layer = createNullLayer(10);
      const typography = { fontFamily: 'Plus Jakarta Sans', fontSource: 'google', fontWeight: 600, fontSize: 80, tracking, leading: 1.15, color: '#000000', align: 'center' };
      Object.assign(layer, { kind: 'text', text: { content: 'meeting is over', mode: 'point', animators: [], typography } });
      const canvas = document.createElement('canvas');
      canvas.width = project.width;
      canvas.height = project.height;
      const ctx = canvas.getContext('2d')!;
      ex.renderFrame(ctx, 0, project, [layer], [], new Map());
      const data = ctx.getImageData(0, 0, project.width, project.height).data;
      let min = project.width;
      let max = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] < 128) {
          const x = (i / 4) % project.width;
          min = Math.min(min, x);
          max = Math.max(max, x);
        }
      }
      return max - min;
    };
    return [inkWidth(0), inkWidth(-5)];
  });
  // 13 intervalos × 4 px
  expect(normal - tight).toBeGreaterThan(40);
  expect(normal - tight).toBeLessThan(65);
});

test('motion blur does not change the layer color (no flicker)', async ({ editor }) => {
  const colors = await editor.evaluate(async () => {
    const path = '/src/services/exportService.ts';
    const ex = await import(/* @vite-ignore */ path);
    const demoPath = '/src/engine/demoScene.ts';
    const { createNullLayer } = await import(/* @vite-ignore */ demoPath);
    const linear = { in: { type: 'linear', speed: 0, influence: 33 }, out: { type: 'linear', speed: 0, influence: 33 } };
    const layer = createNullLayer(10);
    Object.assign(layer, { kind: 'rounded-rect', cornerRadius: 0, fill: '#1c1c24', width: 400, motionBlur: true, effects: [] });
    layer.keyframes.positionX = [
      { id: 'a', frame: 0, value: -40, easing: linear },
      { id: 'b', frame: 4, value: 40, easing: linear },
    ];
    const project = { name: 't', width: 600, height: 200, fps: 30, totalFrames: 10, background: '#121217' };
    const canvas = document.createElement('canvas');
    canvas.width = project.width;
    canvas.height = project.height;
    const ctx = canvas.getContext('2d')!;
    ex.renderFrame(ctx, 2, project, [layer], [], new Map());
    return Array.from(ctx.getImageData(300, 100, 1, 1).data.slice(0, 3));
  });
  [28, 28, 36].forEach((expected, i) => expect(Math.abs(colors[i] - expected)).toBeLessThanOrEqual(1));
});

test('slow zoom on text moves without jumps', async ({ editor }) => {
  const worst = await editor.evaluate(async () => {
    const path = '/src/services/exportService.ts';
    const ex = await import(/* @vite-ignore */ path);
    const demoPath = '/src/engine/demoScene.ts';
    const { createNullLayer } = await import(/* @vite-ignore */ demoPath);
    await document.fonts.load('600 112px "Plus Jakarta Sans"');
    const project = { name: 't', width: 1200, height: 300, fps: 30, totalFrames: 60, background: '#ffffff' };
    const layer = createNullLayer(60);
    const typography = { fontFamily: 'Plus Jakarta Sans', fontSource: 'google', fontWeight: 600, fontSize: 112, tracking: -4, leading: 1.15, color: '#000000', align: 'center' };
    Object.assign(layer, { kind: 'text', text: { content: 'Leave the meeting', mode: 'point', animators: [], typography } });
    const canvas = document.createElement('canvas');
    canvas.width = project.width;
    canvas.height = project.height;
    const ctx = canvas.getContext('2d')!;
    // average ink height while the scale rises slowly
    const ys: number[] = [];
    for (let i = 0; i < 40; i++) {
      layer.base.scaleX = layer.base.scaleY = 98 + i * 0.068;
      ex.renderFrame(ctx, 0, project, [layer], [], new Map());
      const data = ctx.getImageData(0, 0, project.width, project.height).data;
      let sum = 0;
      let weight = 0;
      for (let p = 0; p < data.length; p += 4) {
        const ink = 255 - data[p];
        sum += ink * Math.floor(p / 4 / project.width);
        weight += ink;
      }
      ys.push(sum / weight);
    }
    return Math.max(...ys.slice(2).map((y, i) => Math.abs(y - 2 * ys[i + 1] + ys[i])));
  });
  expect(worst).toBeLessThan(0.15);
});
