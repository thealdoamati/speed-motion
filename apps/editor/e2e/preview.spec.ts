/** Preview: imported SVG size and free zoom. */
import { test, expect } from './fixtures';

const SMALL =
  '<svg xmlns="http://www.w3.org/2000/svg" width="140" height="40" viewBox="0 0 140 40"><rect width="140" height="40" fill="#c00"/></svg>';

test('a small SVG comes in large and the drawing fills the layer box', async ({ editor }) => {
  const data = await editor.evaluateHandle((markup) => {
    const dt = new DataTransfer();
    dt.items.add(new File([markup], 'pequeno.svg', { type: 'image/svg+xml' }));
    return dt;
  }, SMALL);
  const artboard = editor.locator('.canvas-artboard');
  const box = (await artboard.boundingBox())!;
  const drop = { dataTransfer: data, clientX: box.x + box.width / 2, clientY: box.y + box.height / 2 };
  await artboard.dispatchEvent('dragover', drop);
  await artboard.dispatchEvent('drop', drop);

  const img = editor.locator('img[alt="pequeno"]');
  await expect(img).toBeVisible();
  // size in composition pixels, without preview zoom or animation
  const size = await img.evaluate((el: HTMLImageElement) => [el.offsetWidth, el.offsetHeight]);
  expect(size).toEqual([420, 120]);
});

test('Ctrl + scroll zooms at the cursor and Fit goes back to the original', async ({ editor }) => {
  const artboard = editor.locator('.canvas-artboard');
  const zoom = editor.getByTitle('Canvas zoom');
  const before = (await artboard.boundingBox())!;
  const label = await zoom.textContent();

  // zooms in with the cursor at the top left corner of the visible area
  const point = { x: before.x + before.width * 0.25, y: before.y + before.height * 0.25 };
  await editor.mouse.move(point.x, point.y);
  await editor.keyboard.down('Control');
  await editor.mouse.wheel(0, -120);
  await editor.mouse.wheel(0, -120);
  await editor.keyboard.up('Control');
  await expect(zoom).not.toHaveText(label!);

  const zoomed = (await artboard.boundingBox())!;
  expect(zoomed.width).toBeGreaterThan(before.width * 1.3);
  // the point under the cursor stays put
  expect(Math.abs(zoomed.x + zoomed.width * 0.25 - point.x)).toBeLessThan(2);
  expect(Math.abs(zoomed.y + zoomed.height * 0.25 - point.y)).toBeLessThan(2);

  // scrolling without Ctrl pans the view
  await editor.mouse.wheel(0, 100);
  await expect.poll(async () => Math.round((await artboard.boundingBox())!.y - zoomed.y)).toBe(-100);

  await zoom.click();
  await editor.getByRole('menu').getByRole('button', { name: 'Adjust' }).click();
  await expect(zoom).toHaveText(label!);
  const after = (await artboard.boundingBox())!;
  expect(Math.abs(after.x - before.x)).toBeLessThan(1);
  expect(Math.abs(after.y - before.y)).toBeLessThan(1);
});
