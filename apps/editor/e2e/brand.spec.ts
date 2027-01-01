import { test, expect } from './fixtures';
import type { Page } from '@playwright/test';
import { test as rawTest, expect as rawExpect } from '@playwright/test';

/** Logo Speed Motion. */

const nameWidth = (page: Page, scope: string) =>
  page.locator(`${scope} .brand-live .brand-text`).evaluate((e) => e.getBoundingClientRect().width);

/** Highest dot opacity during `ms`, checking every frame. */
const maxDot = (page: Page, scope: string, ms: number) =>
  page.locator(`${scope} .brand-live .brand-dot`).evaluate(
    (b, time) =>
      new Promise<number>((resolver) => {
        const start = performance.now();
        let larger = 0;
        const look = () => {
          larger = Math.max(larger, Number(b.getAttribute('opacity')));
          if (performance.now() - start < time) requestAnimationFrame(look);
          else resolver(larger);
        };
        look();
      }),
    ms,
  );

const box = async (page: Page, selector: string) => (await page.locator(selector).first().boundingBox())!;

test('the tab shows "Speed Motion" and the symbol', async ({ editor }) => {
  await expect(editor).toHaveTitle('Speed Motion');
  const href = await editor.locator('link[rel="icon"]').getAttribute('href');
  expect(href).toBe('/favicon.svg');
  const answer = await editor.request.get(href!);
  expect(answer.ok()).toBe(true);
  expect(answer.headers()['content-type']).toContain('svg');
});

test('the editor shows the logo and the old name does not appear on screen', async ({ editor }) => {
  await expect(editor.locator('.topbar').getByRole('img', { name: 'Speed Motion' })).toBeVisible();
  await expect(editor.locator('body')).not.toContainText(/motion-mcp/i);
});

test('on hover the name disappears, the dot runs once and nothing around moves', async ({ editor }) => {
  const brand = '.topbar .brand';
  const neighbor = '.topbar .icon-btn';
  const before = { brand: await box(editor, brand), neighbor: await box(editor, neighbor) };
  const width = await nameWidth(editor, brand);
  expect(width).toBeGreaterThan(40);
  expect(await maxDot(editor, brand, 50)).toBe(0);

  await editor.locator(brand).hover();
  expect(await maxDot(editor, brand, 900)).toBeGreaterThan(0.9);
  expect(await nameWidth(editor, brand)).toBeLessThan(1);
  expect({ brand: await box(editor, brand), neighbor: await box(editor, neighbor) }).toEqual(before);

  await editor.mouse.move(700, 500);
  await editor.waitForTimeout(900);
  expect(await nameWidth(editor, brand)).toBeCloseTo(width, 0);
  expect(await maxDot(editor, brand, 50)).toBe(0);
});

test('with "reduce motion" the logo does not animate', async ({ editor }) => {
  await editor.emulateMedia({ reducedMotion: 'reduce' });
  await editor.locator('.topbar .brand').hover();
  await editor.waitForTimeout(700);
  await expect(editor.locator('.topbar .brand')).toHaveAttribute('data-active', 'false');
  expect(await maxDot(editor, '.topbar .brand', 50)).toBe(0);
});

rawTest('Create shows the logo; in a narrow window only the symbol stays, without overflowing', async ({ page }) => {
  await page.route((url) => url.pathname.startsWith('/api/'), (route) => route.fulfill({ json: { assets: [] } }));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.fulfill({ contentType: 'text/css', body: '' }));
  await page.goto('/');
  const logo = page.locator('.create-brand').getByRole('img', { name: 'Speed Motion' });
  await rawExpect(logo).toBeVisible();
  await rawExpect(page.locator('.create-brand .brand-live .brand-text')).toBeVisible();
  await rawExpect(page.locator('body')).not.toContainText(/motion-mcp/i);

  await page.setViewportSize({ width: 600, height: 800 });
  await rawExpect(page.locator('.create-brand .brand-live .brand-text')).toBeHidden();
  await rawExpect(logo).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
