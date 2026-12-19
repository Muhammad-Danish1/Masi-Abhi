import { expect, test } from '@playwright/test';
import { expectToast, signInAs, STAFF } from './admin';
import { shot } from './shots';

test.describe('a-staff: team, roles & audit log', () => {
  test.beforeEach(async ({ context, baseURL }) => {
    await signInAs(context, baseURL, STAFF.superAdmin);
  });

  test('invites a member, changes their role and the role’s permissions, all audited', async ({
    page,
  }, testInfo) => {
    const stamp = Date.now().toString(36);
    const email = `zainab.${stamp}@masiabhi.pk`;
    await page.goto('/admin/staff');
    await expect(page.getByRole('heading', { name: 'Staff, roles & audit log' })).toBeVisible();
    await expect(page.getByTestId(`member-${STAFF.superAdmin}`)).toContainText('(aap)');
    await shot(page, testInfo, 'a-staff');

    // Invite: validation, then success.
    await page.getByRole('button', { name: 'Staff invite karein' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Invite bhejein' }).click();
    await expect(dialog.getByText('Poora naam likhein')).toBeVisible();
    await expect(dialog.getByText('Role chunein')).toBeVisible();
    await dialog.getByLabel('Naam').fill('Zainab Naqvi');
    await dialog.getByLabel('Work email').fill(email);
    await dialog.getByRole('radio', { name: /Safety officer/ }).click();
    await shot(page, testInfo, 'a-modal-invite');
    await dialog.getByRole('button', { name: 'Invite bhejein' }).click();
    await expectToast(page, `Invite ${email} pe bhej diya`);
    await expect(page.getByTestId(`member-${email}`)).toContainText('Invite pending');

    // The same email again is refused with the reason.
    await page.getByRole('button', { name: 'Staff invite karein' }).click();
    await dialog.getByLabel('Naam').fill('Zainab Again');
    await dialog.getByLabel('Work email').fill(email);
    await dialog.getByRole('radio', { name: /Finance/ }).click();
    await dialog.getByRole('button', { name: 'Invite bhejein' }).click();
    await expect(dialog.getByText('This email already has an account.')).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel' }).click();

    // Search narrows the team.
    await page.getByLabel('Team mein dhoondein').fill('kamran');
    await expect(page).toHaveURL(/q=kamran/);
    await expect(page.getByTestId('member-kamran@masiabhi.pk')).toBeVisible();
    await expect(page.getByTestId(`member-${STAFF.ops}`)).toHaveCount(0);
    await page.getByLabel('Team mein dhoondein').fill('');
    await expect(page).not.toHaveURL(/q=/);

    // Change Kamran's role (with a confirm), then back.
    const row = page.getByTestId('member-kamran@masiabhi.pk');
    await row.getByRole('button', { name: /ke actions/ }).click();
    await page.getByRole('menuitem', { name: 'Finance' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Role badlein' }).click();
    await expectToast(page, 'Kamran Butt ab Finance');
    await expect(row).toContainText('Finance');
    await row.getByRole('button', { name: /ke actions/ }).click();
    await page.getByRole('menuitem', { name: 'Safety officer' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Role badlein' }).click();
    await expect(row).toContainText('Safety officer');

    // Edit the support-agent role: give "Asal phone number dekhna", save, then reset.
    await page.getByRole('button', { name: 'Role chunein' }).click();
    await page.getByRole('menuitem', { name: 'Support agent' }).click();
    await expect(page).toHaveURL(/role=support_agent/);
    await page.getByRole('button', { name: 'Edit' }).click();
    const phone = page.getByRole('checkbox', { name: 'Asal phone number dekhna' });
    await expect(phone).not.toBeChecked();
    await phone.click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expectToast(page, 'Support agent ki permissions save');
    await expect(phone).toBeChecked();
    await expect(
      page.getByText('Is role ki permissions default se badli gayi hain.'),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Edit' }).click();
    await page.getByRole('button', { name: 'Default pe wapas' }).click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(phone).not.toBeChecked();

    // Every change above is in the audit log.
    const audit = page
      .locator('section', { has: page.getByRole('heading', { name: 'Audit log', exact: true }) })
      .last();
    await expect(audit).toContainText('Permissions for Support agent updated');
    await expect(audit).toContainText('Kamran Butt: role');
    await expect(audit).toContainText(`Invited Zainab Naqvi as Safety officer`);
    await shot(page, testInfo, 'a-staff-after');
  });

  test('disables and re-enables a member; the super admin can’t change themselves', async ({
    page,
  }) => {
    await page.goto('/admin/staff');
    await expect(
      page.getByTestId(`member-${STAFF.superAdmin}`).getByRole('button', { name: /ke actions/ }),
    ).toHaveCount(0);
    const row = page.getByTestId('member-nadia@masiabhi.pk');
    await row.getByRole('button', { name: /ke actions/ }).click();
    await page.getByRole('menuitem', { name: 'Account band karein' }).click();
    const confirm = page.getByRole('dialog');
    await expect(confirm).toContainText('foran sign out');
    await confirm.getByRole('button', { name: 'Band karein' }).click();
    await expect(row).toContainText('Disabled');
    await row.getByRole('button', { name: /ke actions/ }).click();
    await page.getByRole('menuitem', { name: 'Dobara active karein' }).click();
    await expect(row).toContainText('Active');
  });
});
