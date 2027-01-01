/** Fluid background. */
import { test, expect } from './fixtures';

/** Sample of the shape preview pixels, as text, to compare frames. */
const sample = () => {
  const c = document.querySelector<HTMLCanvasElement>('.canvas-shape-fx-canvas')!;
  const data = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
  const out: number[] = [];
  for (let y = 1; y < 6; y++)
    for (let x = 1; x < 6; x++) {
      const i = (Math.floor((c.height * y) / 6) * c.width + Math.floor((c.width * x) / 6)) * 4;
      out.push(data[i], data[i + 1], data[i + 2]);
    }
  return out.join(',');
};

test('a shape with Fluid fill varies on screen and moves over time', async ({ editor }) => {
  await editor.getByRole('button', { name: 'Shape', exact: true }).click();
  await editor.getByRole('button', { name: 'Circle', exact: true }).click();
  await editor.locator('.canvas-artboard').click({ position: { x: 90, y: 90 } });

  const inspector = editor.getByRole('complementary', { name: 'Property inspector' });
  await inspector.getByRole('button', { name: 'Fluid', exact: true }).click();
  await expect(inspector.getByRole('button', { name: 'Palette Pink' })).toBeVisible();

  const first = await editor.evaluate(sample);
  expect(new Set(first.split(',')).size).toBeGreaterThan(10);

  await editor.keyboard.press('Shift+ArrowRight');
  await expect.poll(() => editor.evaluate(sample)).not.toBe(first);
  await editor.keyboard.press('Shift+ArrowLeft');
  await expect.poll(() => editor.evaluate(sample)).toBe(first);
});

test('export draws the background on the graphics card, identical at the same instant', async ({ editor }) => {
  const r = await editor.evaluate(async () => {
    const path = '/src/engine/fluid.ts';
    const { renderFluid, FLUID_PALETTES, defaultFluid } = await import(/* @vite-ignore */ path);
    const paint = { type: 'fluid', angle: 135, cx: 0.5, cy: 0.5, stops: FLUID_PALETTES[0].stops, fluid: defaultFluid() };
    const shot = (seconds: number) => renderFluid(paint, 320, 180, seconds)?.toDataURL() ?? null;
    return { a: shot(1), b: shot(3), again: shot(1) };
  });
  expect(r.a).not.toBeNull();
  expect(r.again).toBe(r.a);
  expect(r.b).not.toBe(r.a);
});
