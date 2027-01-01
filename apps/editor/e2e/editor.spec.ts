import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

const layerTitle = (page: Page, name: string) => page.locator('.tl-layer-title', { hasText: name });

/** Creates a circle near the top left corner of the artboard (area with no demo layers). */
async function createCircle(page: Page) {
  await page.getByRole('button', { name: 'Shape', exact: true }).click();
  await page.getByRole('button', { name: 'Circle' }).click();
  await page.locator('.canvas-artboard').click({ position: { x: 90, y: 90 } });
  await expect(layerTitle(page, 'Circle')).toBeVisible();
}

test('opens the editor with the demo scene', async ({ editor }) => {
  await expect(layerTitle(editor, 'Gradient card')).toBeVisible();
  await expect(editor.locator('.canvas-artboard')).toBeVisible();
});

test('creates a shape and scales it with the canvas handle', async ({ editor }) => {
  await createCircle(editor);

  const handle = editor.locator('.canvas-handle.handle-se');
  await expect(handle).toBeVisible();
  const box = (await handle.boundingBox())!;
  expect(box.width, 'handle visible on screen').toBeGreaterThanOrEqual(6);

  const outline = editor.locator('.canvas-selection-outline');
  const before = (await outline.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await editor.mouse.move(x, y);
  await editor.mouse.down();
  await editor.mouse.move(x + 60, y + 60, { steps: 5 });
  await editor.mouse.up();

  await expect.poll(async () => (await outline.boundingBox())!.width).toBeGreaterThan(before.width + 20);
});

test('creates and edits a text', async ({ editor }) => {
  await editor.getByRole('button', { name: 'Text', exact: true }).click();
  await editor.locator('.canvas-artboard').click({ position: { x: 90, y: 90 } });

  const input = editor.locator('.canvas-text-editor');
  await expect(input).toBeVisible();
  await input.fill('Hello motion');
  await input.press('Escape');

  await expect(input).toBeHidden();
  await expect(editor.locator('.canvas-artboard')).toContainText('Hello motion');
});

test('applies a motion preset to the selected layer', async ({ editor }) => {
  await createCircle(editor);
  await editor.getByRole('tab', { name: 'Presets' }).click();

  const card = editor.locator('.preset-card:not(.preset-card-text)').first();
  const name = await card.locator('.preset-name').innerText();
  await card.click();

  await expect(editor.locator('.tl-preset-label', { hasText: name })).toBeVisible();
});

test('the AI tab fits the dock at any height', async ({ editor }) => {
  await editor.getByRole('tab', { name: 'AI', exact: true }).click();
  const input = editor.locator('.ai-input');
  await expect(input).toBeVisible();

  const resizer = editor.getByRole('separator', { name: 'Resize timeline' });
  // drags the divider to the minimum and maximum of the dock
  for (const delta of [600, -600]) {
    const r = (await resizer.boundingBox())!;
    await editor.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
    await editor.mouse.down();
    await editor.mouse.move(r.x + r.width / 2, r.y + delta, { steps: 5 });
    await editor.mouse.up();

    const panel = (await editor.locator('.ai-panel').boundingBox())!;
    const composer = (await editor.locator('.ai-composer').boundingBox())!;
    expect(composer.y, 'top of the field inside the panel').toBeGreaterThanOrEqual(panel.y - 1);
    expect(composer.y + composer.height, 'bottom of the field inside the panel').toBeLessThanOrEqual(panel.y + panel.height + 1);
    expect(composer.width, 'wide field').toBeGreaterThan(400);
  }

  await input.fill('soft entrance with blur');
  await input.press('Enter');
  await expect(editor.locator('.ai-msg.is-user')).toContainText('soft entrance with blur');
});
