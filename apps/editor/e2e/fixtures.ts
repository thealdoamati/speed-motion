import { test as base, expect, type Page } from '@playwright/test';

/**
 * Opens the editor without API/Docker (`/api` routes and Google Fonts mocked)
 * and fails the test if the console logs any error.
 */
export const test = base.extend<{ editor: Page }>({
  editor: async ({ page }, use) => {
    const errors: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(e.message));

    await page.route(
      (url) => url.pathname.startsWith('/api/'),
      (route) => route.fulfill({ json: { assets: [] } }),
    );
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) =>
      route.fulfill({ contentType: 'text/css', body: '' }),
    );

    await page.goto('/?editor');
    await expect(page.getByRole('toolbar', { name: 'Tools' })).toBeVisible();

    await use(page);

    expect(errors, 'console errors').toEqual([]);
  },
});

export { expect };
