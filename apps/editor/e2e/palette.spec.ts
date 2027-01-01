/** Command palette: lists the shortcuts, and picking one does the same as the key. */
import { test, expect } from './fixtures';

test('pick "Group" in the palette and the marked layers become a group', async ({ editor }) => {
  const rows = editor.locator('.tl-name-row');
  const before = await rows.count();
  await rows.nth(0).locator('.tl-layer-title').click();
  await rows.nth(1).locator('.tl-layer-title').click({ modifiers: ['Control'] });

  await editor.keyboard.press('Control+k');
  const palette = editor.getByRole('dialog', { name: 'Command Palette' });
  await expect(palette.getByRole('option', { name: /Stagger: more interval/ })).toContainText('Page Down');
  await palette.getByRole('textbox').fill('group marked');
  await editor.keyboard.press('Enter');

  await expect(palette).toBeHidden();
  await expect(rows).toHaveCount(before - 1);
});
