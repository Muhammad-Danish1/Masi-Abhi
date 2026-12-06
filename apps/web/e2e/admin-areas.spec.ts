import { expect, test } from '@playwright/test';
import { expectToast, signInAs, STAFF } from './admin';
import { shot } from './shots';

test.describe('a-areas: areas & coverage', () => {
  test.beforeEach(async ({ context, baseURL }) => {
    await signInAs(context, baseURL, STAFF.ops);
  });

  test('adds an area with a boundary, then pauses and re-opens it', async ({ page }, testInfo) => {
    const name = `Test Town ${Date.now().toString(36)}`;
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    await page.goto('/admin/areas');
    await expect(page.getByRole('heading', { name: 'Areas & coverage' })).toBeVisible();
    await expect(page.getByText('Live cities')).toBeVisible();
    await shot(page, testInfo, 'a-areas');

    await page.getByRole('button', { name: 'Area add karein' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Area naam').fill(name);
    await dialog.getByLabel('Status').click();
    await page.getByRole('option', { name: 'Live' }).click();
    await dialog.getByRole('button', { name: 'Area save karein' }).click();
    await expect(dialog.getByText('Live area ki hadood zaroori hain')).toBeVisible();

    await dialog.getByLabel('Centre latitude').fill('31.40');
    await dialog.getByLabel('Centre longitude').fill('74.20');
    await dialog.getByLabel('Radius (km)').fill('1');
    await dialog.getByRole('button', { name: 'Hadood banayein' }).click();
    await expect(dialog.getByText(/24 points · 3\.\d km²/)).toBeVisible();
    await dialog.getByLabel('Price ×').fill('1.05');
    await shot(page, testInfo, 'a-modal-area');
    await dialog.getByRole('button', { name: 'Area save karein' }).click();
    await expectToast(page, 'Naya area ban gaya');
    const row = page.getByTestId(`area-${slug}`);
    await expect(row).toContainText('1.05×');
    // Live with no masiyan yet → flagged.
    await expect(row).toContainText('Short supply');

    // Pause asks first.
    await row.getByRole('switch').click();
    await expect(page.getByRole('dialog')).toContainText('nayi hiring requests aur bookings band');
    await page.getByRole('dialog').getByRole('button', { name: 'Pause karein' }).click();
    await expect(row).toContainText('Paused');
    await row.getByRole('switch').click();
    await expect(row).toContainText('Short supply');

    // Bad GeoJSON is explained.
    await row.getByRole('button', { name: /edit/ }).click();
    await dialog.getByRole('tab', { name: 'GeoJSON paste' }).click();
    await dialog.getByLabel('Boundary (GeoJSON Polygon, [lng, lat])').fill('{"type":"Point"}');
    await expect(dialog.getByText('Sirf Polygon chahiye')).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
  });

  test('the city picker shows a waitlist city', async ({ page }) => {
    await page.goto('/admin/areas');
    await page.getByRole('combobox', { name: 'City' }).click();
    await page.getByRole('option', { name: 'Karachi' }).click();
    await expect(page).toHaveURL(/city=karachi/);
    await expect(page.getByText('Is city mein abhi koi area nahi')).toBeVisible();
  });
});
