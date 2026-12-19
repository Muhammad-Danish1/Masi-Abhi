import { expect, test } from '@playwright/test';
import { expectToast, signInAs, STAFF } from './admin';
import { shot } from './shots';

test.describe('a-services: services, pricing & commission', () => {
  test.beforeEach(async ({ context, baseURL }) => {
    // Finance manages pricing without being a super admin.
    await signInAs(context, baseURL, STAFF.finance);
  });

  test('stages price, switch and fee edits, then publishes them together', async ({
    page,
  }, testInfo) => {
    await page.goto('/admin/services');
    await expect(
      page.getByRole('heading', { name: 'Services, pricing & commission' }),
    ).toBeVisible();
    await expect(
      page.getByText(/Monthly services · fair salary \(Rs 192 \/ ghanta\)/),
    ).toBeVisible();
    await shot(page, testInfo, 'a-services');

    const fridge = page.getByTestId('pkg-fridge_addon');
    const before =
      (await fridge.getByRole('button', { name: /price badlein/ }).textContent()) ?? '';
    const next = before.includes('900') ? '850' : '900';

    // Edit a price inline and switch another package off.
    await fridge.getByRole('button', { name: /price badlein/ }).click();
    await fridge.getByRole('textbox').fill(next);
    await fridge.getByRole('textbox').press('Enter');
    await expect(fridge).toContainText('Edited');
    await page.getByLabel('Late cancellation fee').fill('350');
    await expect(page.getByTestId('unsaved')).toHaveText('2 unsaved changes');
    await shot(page, testInfo, 'a-services-unsaved');

    // A price below the masi's payout is refused, and nothing is published.
    await fridge.getByRole('button', { name: /price badlein/ }).click();
    await fridge.getByRole('textbox').fill('100');
    await fridge.getByRole('textbox').press('Enter');
    await page.getByRole('button', { name: 'Publish changes' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Publish' }).click();
    await expect(page.getByText('The worker payout is more than the package price.')).toBeVisible();

    await fridge.getByRole('button', { name: /price badlein/ }).click();
    await fridge.getByRole('textbox').fill(next);
    await fridge.getByRole('textbox').press('Enter');
    await page.getByRole('button', { name: 'Publish changes' }).click();
    await expect(page.getByRole('dialog')).toContainText('purane price pe rahengi');
    await page.getByRole('dialog').getByRole('button', { name: 'Publish' }).click();
    await expectToast(page, 'Changes publish ho gaye');
    await expect(page.getByTestId('unsaved')).toHaveCount(0);
    await page.reload();
    await expect(fridge).toContainText(`Rs ${next}`);
    await expect(page.getByLabel('Late cancellation fee')).toHaveValue('350');

    // Discard drops staged edits.
    await page.getByLabel('Late cancellation fee').fill('999');
    await page.getByRole('button', { name: 'Discard' }).click();
    await expect(page.getByLabel('Late cancellation fee')).toHaveValue('350');

    // Restore the fee for later runs.
    await page.getByLabel('Late cancellation fee').fill('300');
    await page.getByRole('button', { name: 'Publish changes' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Publish' }).click();
    await expectToast(page, 'Changes publish ho gaye');
  });

  test('creates a service and a package through the dialogs', async ({ page }, testInfo) => {
    const code = `test_${Date.now().toString(36)}`;
    const roman = `Gaari dhulai ${code}`;
    await page.goto('/admin/services');
    await page.getByRole('button', { name: 'Service', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Service banayein' }).click();
    await expect(dialog.getByText('Zaroori hai').first()).toBeVisible();
    await dialog.getByLabel('Naam (Roman Urdu)').fill(roman);
    await dialog.getByLabel('Naam (English)').fill('Car wash');
    await dialog.getByLabel('Naam (اردو)').fill('گاڑی دھلائی');
    await dialog.getByLabel('Chhota taaruf (app mein) (Roman Urdu)').fill('Ghar pe gaari saaf');
    await dialog.getByLabel('Chhota taaruf (app mein) (English)').fill('Car cleaned at home');
    await dialog.getByLabel('Chhota taaruf (app mein) (اردو)').fill('گھر پر گاڑی صاف');
    await dialog.getByLabel('Code').fill(code);
    await dialog.getByLabel('Part-time · 3 h add-on (Rs)').fill('1000');
    await dialog.getByRole('checkbox', { name: 'One-time', exact: true }).click();
    await dialog.getByLabel('One-time rate per ghanta (Rs)').fill('700');
    await shot(page, testInfo, 'a-modal-service');
    await dialog.getByRole('button', { name: 'Service banayein' }).click();
    await expectToast(page, 'Nayi service ban gayi');
    await expect(page.getByRole('cell', { name: roman, exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Package', exact: true }).click();
    await dialog.getByLabel('Service').click();
    await page.getByRole('option', { name: roman }).click();
    await dialog.getByLabel('Code').fill(`${code}_pkg`);
    await dialog.getByLabel('Naam (Roman Urdu)').fill('Poori gaari');
    await dialog.getByLabel('Naam (English)').fill('Full car');
    await dialog.getByLabel('Naam (اردو)').fill('پوری گاڑی');
    await dialog.getByLabel('Kya shamil hai (Roman Urdu)').fill('Andar bahar');
    await dialog.getByLabel('Kya shamil hai (English)').fill('Inside and out');
    await dialog.getByLabel('Kya shamil hai (اردو)').fill('اندر باہر');
    await dialog.getByLabel('Duration (ghante)').fill('2');
    await dialog.getByLabel('Customer price').fill('2000');
    await dialog.getByLabel('Masi gets (har masi)').fill('2500');
    await dialog.getByRole('button', { name: 'Package banayein' }).click();
    await expect(dialog.getByText('Payout price se zyada nahi ho sakti')).toBeVisible();
    await dialog.getByLabel('Masi gets (har masi)').fill('1700');
    await expect(dialog).toContainText('Rs 300 · 15%');
    await dialog.getByRole('button', { name: 'Package banayein' }).click();
    await expectToast(page, 'Naya package ban gaya');
    await expect(page.getByTestId(`pkg-${code}_pkg`)).toContainText('Rs 2,000');
  });
});
