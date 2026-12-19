import { expect, test } from '@playwright/test';
import { expectToast, signInAs, STAFF } from './admin';
import { shot } from './shots';

test.describe('a-settings', () => {
  test.beforeEach(async ({ context, baseURL }) => {
    await signInAs(context, baseURL, STAFF.superAdmin);
  });

  test('edits policies and helplines, validates, saves and keeps them', async ({
    page,
  }, testInfo) => {
    await page.goto('/admin/settings');
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
    const save = page.getByRole('button', { name: 'Save', exact: true });
    await expect(save).toBeDisabled();
    // Integrations say honestly that vendors are stand-ins.
    await expect(page.getByText('NADRA Verisys')).toBeVisible();
    await expect(page.getByText('Setup baqi').first()).toBeVisible();
    await shot(page, testInfo, 'a-settings');

    const sla = page.getByLabel('Replacement SLA');
    const original = await sla.inputValue();
    const next = original === '36' ? '40' : '36';

    // Bad values are caught before saving.
    await sla.fill('abc');
    await page.getByLabel('Bench ratio').fill('10-8');
    await save.click();
    await expect(page.getByText('Number likhein')).toBeVisible();
    await expect(page.getByText('Jaise 8-10')).toBeVisible();
    await page.getByRole('button', { name: 'Discard' }).click();
    await expect(sla).toHaveValue(original);

    await sla.fill(next);
    await page.getByLabel('Safety team (24/7)').fill('0300-SAFE-99');
    await save.click();
    await expectToast(page, 'Settings save ho gayin');
    await page.reload();
    await expect(sla).toHaveValue(next);
    await expect(page.getByLabel('Safety team (24/7)')).toHaveValue('0300-SAFE-99');
    // The apps read the new helpline from the public config.
    const config = await page.request.get('/api/v1/app/config');
    expect(JSON.stringify(await config.json())).toContain('0300-SAFE-99');

    // Put them back.
    await sla.fill('48');
    await page.getByLabel('Safety team (24/7)').fill('0300-SAFE-24');
    await save.click();
    await expectToast(page, 'Settings save ho gayin');
  });

  test('maintenance mode asks first', async ({ page }) => {
    await page.goto('/admin/settings');
    await page.getByRole('switch', { name: 'Maintenance mode' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('maintenance notice');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('switch', { name: 'Maintenance mode' })).not.toBeChecked();
    await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  });
});
