/** Several layers: mark with Shift/Ctrl, apply a preset to SVG shapes and move in time. */
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

async function dropLogo(editor: Page) {
  const data = await editor.evaluateHandle(async () => {
    const markup = await (await fetch('/e2e/logo-test.svg?raw-file')).text();
    const dt = new DataTransfer();
    dt.items.add(new File([markup], 'logo.svg', { type: 'image/svg+xml' }));
    return dt;
  });
  const artboard = editor.locator('.canvas-artboard');
  const box = (await artboard.boundingBox())!;
  const drop = { dataTransfer: data, clientX: box.x + box.width / 2, clientY: box.y + box.height / 2 };
  await artboard.dispatchEvent('dragover', drop);
  await artboard.dispatchEvent('drop', drop);
  await editor.getByRole('button', { name: 'Open group' }).click();
}

test('Shift marks the range, Ctrl removes one, the preset applies to all and the bars move together', async ({ editor }) => {
  await dropLogo(editor);
  // importing does not create keyframes
  await expect(editor.getByRole('button', { name: 'Close group' })).toBeVisible();
  const logoTracks = editor.locator('.tl-track-row').first();
  await expect(logoTracks.locator('.tl-kf-anchor')).toHaveCount(0);

  const row = (i: number) => editor.locator('.tl-name-row').nth(i);
  const selected = editor.locator('.tl-name-row.is-selected');
  await row(1).locator('.tl-layer-title').click();
  await row(4).locator('.tl-layer-title').click({ modifiers: ['Shift'] });
  await expect(selected).toHaveCount(4);
  await row(2).locator('.tl-layer-title').click({ modifiers: ['Control'] });
  await expect(selected).toHaveCount(3);

  await editor.getByRole('tab', { name: 'Presets' }).click();
  const card = editor.locator('.preset-card:not(.preset-card-text)').first();
  const name = await card.locator('.preset-name').innerText();
  await card.click();
  await expect(editor.locator('.tl-preset-label', { hasText: name })).toHaveCount(3);
  await expect(selected).toHaveCount(3);

  // drags the bar of one marked layer: all three move, the unmarked one stays
  const bar = (i: number) => editor.locator('.tl-duration-bar').nth(i);
  const x = async (i: number) => Math.round((await bar(i).boundingBox())!.x);
  const before = [await x(1), await x(2), await x(3), await x(4)];
  const grab = (await bar(3).boundingBox())!;
  // grab a stretch without preset, near the end
  await editor.mouse.move(grab.x + grab.width * 0.8, grab.y + grab.height / 2);
  await editor.mouse.down();
  await editor.mouse.move(grab.x + grab.width * 0.8 - 80, grab.y + grab.height / 2, { steps: 5 });
  await editor.mouse.up();
  const after = [await x(1), await x(2), await x(3), await x(4)];
  const delta = after[2] - before[2];
  expect(delta).toBeLessThan(-20);
  expect([after[0] - before[0], after[1] - before[1], after[3] - before[3]]).toEqual([delta, 0, delta]);

  await editor.keyboard.press('Control+z');
  expect([await x(1), await x(3), await x(4)]).toEqual([before[0], before[2], before[3]]);
});

test('Shift + Page Down staggers the group shapes and Shift + Page Up closes them', async ({ editor }) => {
  await dropLogo(editor);
  const x = async () =>
    Promise.all(
      [1, 2, 3, 4, 5, 6].map(async (i) => Math.round((await editor.locator('.tl-duration-bar').nth(i).boundingBox())!.x)),
    );
  const before = await x();
  await editor.locator('.tl-name-row').nth(0).locator('.tl-layer-title').click();

  await editor.keyboard.press('Shift+PageDown');
  await expect.poll(async () => new Set(await x()).size).toBe(6);

  // dragging afterwards also works on a layer that reaches the end
  const bar = (await editor.locator('.tl-duration-bar').nth(1).boundingBox())!;
  await editor.mouse.move(bar.x + 40, bar.y + bar.height / 2);
  await editor.mouse.down();
  await editor.mouse.move(bar.x + 100, bar.y + bar.height / 2, { steps: 4 });
  await editor.mouse.up();
  expect((await x())[0]).toBeGreaterThan(before[0] + 40);
  await editor.keyboard.press('Control+z');

  await editor.locator('.tl-name-row').nth(0).locator('.tl-layer-title').click();
  await editor.keyboard.press('Shift+PageUp');
  await expect.poll(x).toEqual(before);
});
