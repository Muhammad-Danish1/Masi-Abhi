import { expect, test } from '@playwright/test';
import { shot } from './shots';

test.describe('admin component kit', () => {
  test('renders the themed sidebar, KPIs, table and states', async ({ page }, testInfo) => {
    await page.goto('/dev/kit');
    await expect(page.getByRole('heading', { name: 'Component kit' })).toBeVisible();
    // Sidebar groups as in the a-sidebar design.
    const nav = page.getByRole('navigation');
    for (const item of [
      'Dashboard',
      'Placements',
      'Workers & KYC',
      'Payments & payouts',
      'Safety & SOS',
    ]) {
      await expect(nav.getByRole('link', { name: new RegExp(item) })).toBeVisible();
    }
    // Theme tokens resolve (regression: misnamed --masi-* vars rendered blank buttons).
    const danger = page.getByRole('button', { name: 'Danger', exact: true });
    await expect(danger).toHaveCSS('background-color', 'rgb(200, 55, 45)');
    const disabled = page.getByRole('button', { name: 'Disabled' });
    await expect(disabled).toBeDisabled();
    await expect(disabled).toHaveCSS('background-color', 'rgb(230, 225, 216)');
    await expect(page.getByText('Koi complaint nahi')).toBeVisible();
    await shot(page, testInfo, 'admin-kit');
  });

  test('dialog opens and closes, toast shows', async ({ page }) => {
    await page.goto('/dev/kit');
    await page.getByRole('button', { name: 'Open modal' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await page.getByRole('button', { name: 'Toast' }).click();
    await expect(page.getByText('Settings saved')).toBeVisible();
  });
});
