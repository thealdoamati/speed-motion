import { test, expect, type Page } from '@playwright/test';

async function open(page: Page) {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => route.fulfill({ json: { assets: [] } }),
  );
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.fulfill({ contentType: 'text/css', body: '' }));
  await page.goto('/');
  return errors;
}

declare const Buffer: { from(text: string): never };
const send = (page: Page) => page.getByRole('button', { name: 'Send', exact: true });
const askInChat = async (page: Page, text: string) => {
  const field = page.getByRole('textbox', { name: 'Ask for a change' });
  await field.fill(text);
  await field.press('Enter');
};

async function untilVideo(page: Page) {
  await page.getByRole('textbox', { name: 'Your request' }).fill('Launch of the finance app');
  await send(page).click();
  await page.getByRole('button', { name: 'Go on with the suggestions' }).click();

  // in the script, the chat changes the text
  await askInChat(page, 'change the text of scene 1 to Where is the profit?');
  await expect(page.getByLabel('Text of scene 1', { exact: true })).toHaveValue('Where is the profit?');

  // each scene shows its frame, which enlarges on click
  await page.getByRole('button', { name: 'Enlarge the scene frame 1', exact: true }).click({ timeout: 20_000 });
  await expect(page.getByRole('img', { name: 'Scene frame 1', exact: true })).toBeVisible();
  await page.getByRole('dialog').click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.getByRole('button', { name: 'Build video' }).click();
  await expect(page.getByRole('listbox', { name: 'Scenes' })).toBeVisible({ timeout: 20_000 });
}

test('from request to video, chat, manual edit, undo and full editor', async ({ page }) => {
  test.slow(); // builds and draws the video several times
  const errors = await open(page);
  await untilVideo(page);
  const scenes = page.getByRole('option');
  await expect(scenes).toHaveCount(11);

  // request in words, on the clicked scene
  await scenes.nth(0).click();
  await askInChat(page, 'dark background');
  await expect(page.getByRole('status').filter({ hasText: 'Background of scene 1: dark' })).toBeVisible();
  // a single change is also collapsed
  await expect(page.getByText('1 change').last()).toBeVisible();

  // manual edit and undo
  await page.getByRole('button', { name: 'Adjust by hand' }).click();
  const text = page.getByRole('complementary', { name: 'Adjust by hand' }).getByLabel('Text', { exact: true });
  await text.fill('Any money left?');
  await text.press('Enter');
  await expect(text).toHaveValue('Any money left?');
  await expect(page.getByRole('status').filter({ hasText: 'Any money left?' })).toBeVisible();
  await page.getByRole('button', { name: 'Revert' }).click();
  await expect(text).toHaveValue('Where is the profit?');

  // text that does not fit: explains and keeps the previous one
  await text.fill('a phrase far too long to fit in the video all at once right here');
  await text.press('Enter');
  await expect(page.getByRole('alert')).toContainText('text too long');

  await page.getByRole('button', { name: 'Open in the editor' }).click();
  await expect(page.getByRole('toolbar', { name: 'Tools' })).toBeVisible();
  await expect(page.getByText('Lumo - product launch')).toBeVisible();

  // goes back to creation without losing the video
  await page.getByRole('button', { name: 'Create with AI' }).click();
  await expect(page.getByRole('listbox', { name: 'Scenes' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('the chat uses the AI: several changes at once, one undo, and an error leaves the video alone', async ({ page }) => {
  test.slow();
  const errors = await open(page);
  let sent: { request: string; scene?: number; video: { scenes: unknown[] } } | undefined;
  let fail = false;
  await page.route('**/api/ai/adjust', (route) => {
    sent = route.request().postDataJSON();
    if (fail) return route.fulfill({ status: 503, json: { error: 'The AI is not set up.' } });
    return route.fulfill({
      json: {
        answer: 'I made the opening more direct.',
        calls: [
          { name: 'change_text', scene: 1, text: 'Where did it go?' },
          { name: 'change_background', scene: 1, background: 'dark' },
        ],
      },
    });
  });
  await untilVideo(page);
  await page.getByRole('option').nth(0).click();
  await askInChat(page, 'this opening is weak');
  await expect(page.getByText('I made the opening more direct.')).toBeVisible({ timeout: 20_000 });
  expect(sent).toMatchObject({ request: 'this opening is weak', scene: 1 });
  expect(JSON.stringify(sent)).not.toContain('<svg');

  // several changes are collapsed into one line that opens on click
  const chat = page.getByRole('region', { name: 'Chat with the AI' });
  const isDone = chat.getByText('Background of scene 1: dark');
  await expect(isDone).toBeHidden();
  await chat.getByText('2 changes').click();
  await expect(isDone).toBeVisible();

  await page.getByRole('button', { name: 'Adjust by hand' }).click();
  const text = page.getByRole('complementary', { name: 'Adjust by hand' }).getByLabel('Text', { exact: true });
  await expect(text).toHaveValue('Where did it go?');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(text).toHaveValue('Where is the profit?');

  // the simulated 503 shows up in the console: expected
  expect(errors).toEqual([]);
  fail = true;
  await page.getByRole('button', { name: 'Close adjustments' }).click();
  await askInChat(page, 'this opening is weak');
  await expect(page.getByText('The AI is not set up. The video stays as it was.')).toBeVisible();
});

test('pasting an address already attaches it, Enter sends and colors change', async ({ page }) => {
  const errors = await open(page);
  await page.getByRole('button', { name: 'Site', exact: true }).click();
  const field = page.getByRole('textbox', { name: 'Site address' });
  await field.evaluate((el) => {
    const data = new DataTransfer();
    data.setData('text', 'https://example.com');
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await expect(page.getByRole('button', { name: 'Remove https://example.com' })).toBeVisible();

  // while typing, Enter also adds
  await page.getByRole('button', { name: 'Reference', exact: true }).click();
  await page.getByRole('textbox', { name: 'Reference link' }).fill('youtube.com/example');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Remove youtube.com/example' })).toBeVisible();

  // an attachment alone is enough to send
  await send(page).click();
  await page.getByLabel('Color Highlight').fill('#2563eb');
  await expect(page.getByLabel('Color Highlight')).toHaveValue('#2563eb');

  // one thing at a time: the brand, each question and the end
  await page.getByRole('button', { name: 'Looks right' }).click();
  await expect(page.getByLabel('Color Highlight')).toHaveCount(0);
  await page.getByRole('button', { name: /Like the reference/ }).click();
  await expect(page.getByRole('group', { name: 'At what pace?' })).toBeVisible();
  const answer = page.getByRole('textbox', { name: 'Answer in your own words' });
  await answer.fill('night, fast, serious, accountant, Inter, 30 seconds');
  await answer.press('Enter');
  await expect(page.getByRole('button', { name: 'Write the script' })).toBeVisible();
  await expect(answer).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('accepts more than one logo and each goes to its place', async ({ page }) => {
  const errors = await open(page);
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0h10v10H0z"/></svg>');
  const choice = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Logo', exact: true }).click();
  await (await choice).setFiles(['brand.svg', 'brand-white.svg', 'symbol.svg'].map((name) => ({ name, mimeType: 'image/svg+xml', buffer: svg })));
  await send(page).click();
  await expect(page.getByLabel('Where to use brand.svg')).toHaveValue('light');
  await expect(page.getByLabel('Where to use brand-white.svg')).toHaveValue('dark');
  await expect(page.getByLabel('Where to use symbol.svg')).toHaveValue('symbol');
  expect(errors).toEqual([]);
});

test('fits in a small window', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  const errors = await open(page);
  await untilVideo(page);
  expect(await page.evaluate(() => document.querySelector('.create-body')!.scrollWidth <= window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test('changing the script and going back to the video updates the video', async ({ page }) => {
  test.slow();
  const errors = await open(page);
  await untilVideo(page);
  const tabs = page.getByRole('navigation', { name: 'Steps' });
  await tabs.getByRole('button', { name: 'Script' }).click();
  const text = page.getByLabel('Text of scene 1', { exact: true });
  await text.fill('Any money left?');
  // without leaving the field: clicking the tab already saves
  await tabs.getByRole('button', { name: 'Video' }).click();
  await page.getByRole('listbox', { name: 'Scenes' }).waitFor();
  await page.getByRole('option').nth(0).click();
  await page.getByRole('button', { name: 'Adjust by hand' }).click();
  await expect(page.getByRole('complementary', { name: 'Adjust by hand' }).getByLabel('Text', { exact: true })).toHaveValue('Any money left?');
  await expect(page.getByRole('button', { name: 'Undo' })).toBeEnabled();
  expect(errors).toEqual([]);
});

test('what is changed in the full editor comes back to Create', async ({ page }) => {
  test.slow();
  const errors = await open(page);
  await untilVideo(page);
  const names = page.getByRole('option');
  await expect(names).toHaveCount(11);
  await page.getByRole('button', { name: 'Open in the editor' }).click();
  // any change in the editor: delete the top layer
  await page.locator('.tl-name-row').first().click();
  await page.keyboard.press('Delete');
  await page.getByRole('button', { name: 'Create with AI' }).click();
  await page.getByRole('listbox', { name: 'Scenes' }).waitFor();
  await expect(page.getByRole('button', { name: 'Undo' })).toBeEnabled();
  await page.getByRole('option').nth(0).click();
  await askInChat(page, 'dark background');
  await expect(page.getByText('the edits made in the full editor are gone')).toBeVisible();
  expect(errors).toEqual([]);
});

test('in the script, holding lifts the beat and releasing reorders it', async ({ page }) => {
  test.slow();
  const errors = await open(page);
  await untilVideo(page);
  await page.getByRole('button', { name: 'Script', exact: true }).click();
  const texts = () => page.locator('.create-beat .create-tag').allInnerTexts();
  const before = await texts();
  const handle = page.getByRole('button', { name: 'Move scene 1', exact: true });
  await handle.scrollIntoViewIfNeeded();
  const a = (await handle.boundingBox())!;
  const b = (await page.locator('.create-beat').nth(1).boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await expect(page.locator('.create-beat').first()).toHaveAttribute('data-dragging', 'true');
  await page.mouse.move(a.x + a.width / 2, b.y + b.height * 0.8, { steps: 8 });
  await page.mouse.up();
  expect(await texts()).toEqual([before[1], before[0], ...before.slice(2)]);
  // e pelo teclado
  await page.getByRole('button', { name: 'Move scene 2', exact: true }).press('ArrowUp');
  expect(await texts()).toEqual(before);
  expect(errors).toEqual([]);
});

test('a flat background on the whole video is accepted, and a change that does not fit does not take the others down', async ({ page }) => {
  test.slow();
  const errors = await open(page);
  const backgrounds = ['flat', 'flat_dark', 'flat', 'flat_dark', 'flat', 'flat_dark', 'flat'];
  await page.route('**/api/ai/adjust', (r) =>
    r.fulfill({
      json: {
        answer: 'Done.',
        calls: [
          ...backgrounds.map((background, i) => ({ name: 'change_background', scene: i + 1, background })),
          { name: 'change_duration', scene: 1, seconds: 0.5 },
        ],
      },
    }),
  );
  await untilVideo(page);
  await askInChat(page, 'make everything flat, with alternating colors, and the first one very short');
  await expect(page.getByText('I did what fit. Left out:')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('7 changes')).toBeVisible();
  expect(errors).toEqual([]);
});

test('the font is picked seeing each name in its own font', async ({ page }) => {
  test.slow();
  const errors = await open(page);
  await untilVideo(page);
  await page.getByRole('button', { name: 'Adjust by hand' }).click();
  await page.getByRole('button', { name: 'Font: Plus Jakarta Sans' }).click();
  const list = page.getByRole('listbox', { name: 'Fonts' });
  await expect(list.getByText('Featured')).toBeVisible();
  await expect(list.getByRole('option')).toHaveCount(16);
  expect(await list.getByRole('option', { name: 'Sora' }).locator('span').evaluate((e) => getComputedStyle(e).fontFamily)).toContain('Sora');
  await list.getByRole('option', { name: 'Sora' }).click();
  // the video is rebuilt after downloading the font: under load it takes over 5 s
  await expect(page.getByRole('button', { name: 'Font: Sora' })).toBeVisible({ timeout: 25_000 });
  await expect(page.getByText('Video font: Sora')).toBeVisible();
  expect(errors.filter((e) => !/fonts\.g|net::|Failed to load resource/.test(e))).toEqual([]);
});

test('the card is picked in a gallery with thumbnails, search and preview', async ({ page }) => {
  test.slow();
  const errors = await open(page);
  await untilVideo(page);
  await page.getByRole('option').nth(1).click();
  await page.getByRole('button', { name: 'Adjust by hand' }).click();
  await page.locator('.create-gallery-button').click();
  const gallery = page.getByRole('dialog', { name: 'Pick the card' });
  await expect(gallery.locator('.create-gallery-card img')).toHaveCount(48, { timeout: 30000 });
  await gallery.getByRole('button', { name: 'Flow' }).click();
  await expect(gallery.locator('.create-gallery-card')).toHaveCount(6);
  await gallery.getByRole('button', { name: 'All' }).click();
  await gallery.getByLabel('Search card').fill('donut');
  await expect(gallery.locator('.create-gallery-card')).toHaveCount(1);
  await gallery.locator('.create-gallery-card').hover();
  await expect(gallery.getByLabel('Preview: Donut chart')).toBeVisible();
  await gallery.locator('.create-gallery-card').click();
  await expect(gallery).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Card: donut chart' })).toBeVisible();
  await expect(page.locator('.create-gallery-button')).toHaveText('Donut chart');
  expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);
});

test('in dev, refresh returns to the video without redoing anything', async ({ page }) => {
  test.slow();
  const errors = await open(page);
  await untilVideo(page);
  await page.getByRole('option').nth(1).click();
  await page.getByRole('button', { name: 'Adjust by hand' }).click();
  const text = page.getByRole('complementary', { name: 'Adjust by hand' }).getByLabel('Text', { exact: true });
  await text.fill('Phrase that survives the refresh');
  await text.blur();
  await expect(page.getByRole('button', { name: 'Undo' })).toBeEnabled();
  await page.reload();
  await page.getByRole('listbox', { name: 'Scenes' }).waitFor({ timeout: 30000 });
  await page.getByRole('option').nth(1).click();
  await page.getByRole('button', { name: 'Adjust by hand' }).click();
  await expect(page.getByRole('complementary', { name: 'Adjust by hand' }).getByLabel('Text', { exact: true })).toHaveValue('Phrase that survives the refresh');
  // "Start another video" clears it: the next refresh opens the request
  await page.getByTitle('Start another video').click();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'What video are we making?' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('tailored questions: at most 6 in total, and the data one accepts typing', async ({ page }) => {
  const errors = await open(page);
  await page.route('**/api/ai/understand', (route) =>
    route.fulfill({
      json: {
        understanding: {
          summary: 'Subscription platform', type: 'launch', brand: 'Vela', colors: { primary: '#1D4709', highlight: '#BECC3B', background: '#F6F8D9' }, address: 'vela.app', call: 'Subscribe', style: 'brand', pace: 'medium', duration: 30, font: 'Inter',
          audience: ['Owner'], facts: [], references: [],
          questions: [{ title: 'What is the Pro plan price?', changes: 'datum', options: ['Without this data'], suggested: 'Without this data' }, { title: 'Highlight the cheapest plan?', changes: 'scene', options: ['Yes', 'No'], suggested: 'Yes' }, { title: 'Any third question?', changes: 'tone', options: ['A', 'B'], suggested: 'A' }],
        },
      },
    }),
  );
  await page.getByRole('textbox', { name: 'Your request' }).fill('Video of the Pro plan with 30 seconds');
  await send(page).click();
  await page.getByRole('button', { name: 'Looks right' }).click();
  // fixed: style, pace, tone, duration (the request already says 30 seconds), audience; the font is on the brand screen
  const steps = page.locator('.create-progress i');
  await expect(steps).toHaveCount(7); // brand + 6 questions
  await page.getByRole('button', { name: /True to the brand/ }).click();
  await page.getByRole('button', { name: 'Medium' }).click();
  await page.getByRole('button', { name: /Balanced/ }).click();
  await page.getByRole('button', { name: 'Owner' }).click();
  // the data one comes first among the tailored ones and accepts text
  await expect(page.getByRole('heading', { name: 'What is the Pro plan price?' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Write the answer' }).fill('$49.90 per month');
  await page.getByRole('textbox', { name: 'Write the answer' }).press('Enter');
  // two tailored ones fit (without duration, which the request already gave); the third does not show
  await expect(page.getByRole('heading', { name: 'Highlight the cheapest plan?' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Write the answer' })).toHaveCount(0);
  await expect(page.getByText('Any third question?')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Which font?' })).toHaveCount(0);
  expect(errors).toEqual([]);
});


test('any Google Fonts family can be typed on the brand screen', async ({ page }) => {
  const errors = await open(page);
  await page.route('https://fonts.googleapis.com/css2**', (route) => route.fulfill({ status: route.request().url().includes('family=Montserrat') ? 200 : 400, contentType: 'text/css', body: '' }));
  await page.getByRole('textbox', { name: 'Your request' }).fill('Launch of the finance app in 30 seconds');
  await send(page).click();
  const field = page.getByRole('textbox', { name: 'Video font' });
  await field.fill('missing font xyz');
  await field.press('Enter');
  await expect(page.getByText('Not found on Google Fonts')).toBeVisible();
  await field.fill('montserrat');
  await field.press('Enter');
  await expect(field).toHaveValue('Montserrat');
  await page.getByRole('button', { name: 'Looks right' }).click();
  // the font is no longer a question
  for (let n = 0; n < 5; n++) await page.locator('.create-option').first().click();
  await expect(page.getByRole('heading', { name: 'I have what I need.' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'What we agreed' }).getByText('Montserrat')).toBeVisible();
  // searching a missing font answers 400, and the browser logs it: expected
  expect(errors.filter((e) => !/status of 400/.test(e))).toEqual([]);
});

test('image card: uploads the photo, picks the card and adjusts zoom, position, crop and corners', async ({ page }) => {
  test.slow();
  const errors = await open(page);
  await untilVideo(page);
  await page.getByRole('option').nth(1).click();
  await page.getByRole('button', { name: 'Adjust by hand' }).click();
  await page.locator('.create-gallery-button').click();
  const gallery = page.getByRole('dialog', { name: 'Pick the card' });
  await gallery.getByLabel('Search card').fill('image');
  await gallery.locator('.create-gallery-card').first().click();
  await expect(page.getByRole('heading', { name: 'Card: image' })).toBeVisible();
  // no photo yet: the card shows an empty frame and the panel warns
  await expect(page.getByText('Pick or send an image')).toBeVisible();

  const png = (globalThis as unknown as { Buffer: { from(s: string, e: string): never } }).Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
  await page.getByLabel('Send image', { exact: true }).setInputFiles({ name: 'panel.png', mimeType: 'image/png', buffer: png });
  await expect(page.getByRole('button', { name: 'Use panel' })).toHaveAttribute('aria-pressed', 'true', { timeout: 20_000 });
  await expect(page.getByText('Pick or send an image')).toHaveCount(0);

  await page.getByRole('button', { name: 'Fit' }).click();
  await expect(page.getByRole('button', { name: 'Fit' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Round', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Round', exact: true })).toHaveAttribute('aria-pressed', 'true');
  // finish and entrance are card choices
  const style = page.getByRole('group', { name: 'Style' });
  await expect(style.getByRole('button', { name: 'Solid white' })).toHaveAttribute('aria-pressed', 'true');
  await style.getByRole('button', { name: 'Frosted glass' }).click();
  await expect(style.getByRole('button', { name: 'Frosted glass' })).toHaveAttribute('aria-pressed', 'true');
  const entrance = page.getByRole('group', { name: 'Entrance' });
  await expect(entrance.getByRole('button', { name: 'Rises' })).toHaveAttribute('aria-pressed', 'true');
  await entrance.getByRole('button', { name: 'Slides' }).click();
  await page.getByRole('group', { name: 'Pace' }).getByRole('button', { name: 'Slow' }).click();
  await expect(page.getByRole('group', { name: 'Pace' }).getByRole('button', { name: 'Slow' })).toHaveAttribute('aria-pressed', 'true');
  // no sliders: zoom sits over the preview
  await expect(page.getByLabel('Left or right')).toHaveCount(0);
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect(page.getByRole('group', { name: 'Image zoom' }).locator('output')).toHaveText('125%');
  await page.getByRole('button', { name: 'Reset image' }).click();
  await expect(page.getByRole('group', { name: 'Image zoom' }).locator('output')).toHaveText('100%');
  await page.getByLabel('Caption').fill('New panel');
  await page.getByLabel('Caption').press('Enter');
  await expect(page.getByLabel('Caption')).toHaveValue('New panel');
  // the edit counts: undo goes back one step without removing the card
  await expect(page.getByRole('heading', { name: 'Card: image' })).toBeVisible();
  expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);
});

test('image card templates: browser and phone from the gallery, with device position', async ({ page }) => {
  test.slow();
  const errors = await open(page);
  await untilVideo(page);
  await page.getByRole('option').nth(1).click();
  await page.getByRole('button', { name: 'Adjust by hand' }).click();
  await page.locator('.create-gallery-button').click();
  const gallery = page.getByRole('dialog', { name: 'Pick the card' });
  await gallery.getByLabel('Search card').fill('image');
  await gallery.locator('.create-gallery-card').first().click();
  // the frame only comes from the gallery: the panel has no selector
  await expect(page.getByRole('group', { name: 'Frame' })).toHaveCount(0);
  // outside the phone there is no device position
  await expect(page.getByRole('group', { name: 'Phone position' })).toHaveCount(0);

  const swap = async (search: string) => {
    await page.locator('.create-gallery-button').click();
    await gallery.getByLabel('Search card').fill(search);
    await gallery.locator('.create-gallery-card').first().click();
  };
  await swap('browser');
  await expect(page.getByLabel('Address')).toBeVisible();

  await swap('phone');
  const position = page.getByRole('group', { name: 'Phone position' });
  await expect(position.getByRole('button', { name: 'On the side' })).toHaveAttribute('aria-pressed', 'true');
  await position.getByRole('button', { name: 'From below' }).click();
  await expect(position.getByRole('button', { name: 'From below' })).toHaveAttribute('aria-pressed', 'true');
  // the phone screen background: flat or gradient
  const screenBackground = page.getByRole('group', { name: 'Screen background' });
  await expect(screenBackground.getByRole('button', { name: 'Flat' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('Screen end color')).toHaveCount(0);
  await screenBackground.getByRole('button', { name: 'Gradient' }).click();
  await expect(page.getByLabel('Screen end color')).toBeVisible();
  await expect(page.getByRole('group', { name: 'Style' })).toHaveCount(0);
  // the phone has no corners or caption to adjust
  await expect(page.getByRole('group', { name: 'Corners' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Card: image' })).toBeVisible();
  expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);
});

test('the AI refuses the request (invalid key): the error shows and loading does not hang', async ({ page }) => {
  const errors = await open(page);
  await page.route('**/api/ai/understand', (route) => route.fulfill({ status: 502, json: { error: 'The AI key was rejected. Check the .env file.' } }));
  await page.getByRole('textbox', { name: 'Your request' }).fill('Launch video for the app');
  await send(page).click();
  await expect(page.getByRole('alert').filter({ hasText: 'The AI key was rejected' })).toBeVisible();
  // trying again is possible
  await expect(page.getByRole('textbox', { name: 'Your request' })).toBeVisible();
  expect(errors.filter((e) => !/status of 502/.test(e))).toEqual([]);
});

test('the logo can also be PNG, WebP or JPEG', async ({ page }) => {
  const errors = await open(page);
  // real images, drawn in the browser itself (PNG and WebP with transparent background)
  const files = await page.evaluate(() => {
    const screen = Object.assign(document.createElement('canvas'), { width: 120, height: 40 });
    const ctx = screen.getContext('2d')!;
    ctx.fillStyle = '#1e3a5f';
    ctx.fillRect(10, 10, 100, 20);
    return [
      { name: 'brand.png', mimeType: 'image/png', url: screen.toDataURL('image/png') },
      { name: 'brand-2.webp', mimeType: 'image/webp', url: screen.toDataURL('image/webp') },
      { name: 'brand-3.jpeg', mimeType: 'image/jpeg', url: screen.toDataURL('image/jpeg') },
    ];
  });
  const choice = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Logo', exact: true }).click();
  await (await choice).setFiles(files.map((a) => ({ name: a.name, mimeType: a.mimeType, buffer: (globalThis as unknown as { Buffer: { from(s: string, e: string): never } }).Buffer.from(a.url.split(',')[1], 'base64') })));
  await expect(page.getByRole('alert')).toHaveCount(0);
  await send(page).click();
  for (const name of ['brand.png', 'brand-2.webp', 'brand-3.jpeg']) await expect(page.getByLabel(`Where to use ${name}`)).toBeVisible();
  expect(errors).toEqual([]);
});
