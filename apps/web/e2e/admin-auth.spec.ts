import { expect, test } from '@playwright/test';
import { base, CODE, PASSWORD, signInAs, STAFF } from './admin';
import { shot } from './shots';

test.describe('admin sign-in (a-login, a-2fa, a-forgot)', () => {
  test('a deep link asks to sign in, checks the password and 2-step, then returns there', async ({
    page,
  }, testInfo) => {
    await page.goto('/admin/staff');
    await expect(page).toHaveURL(/\/admin\/login\?next=%2Fadmin%2Fstaff/);
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    await shot(page, testInfo, 'a-login');

    // Validation before any request.
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByText('Sahi work email likhein')).toBeVisible();
    await expect(page.getByText('Password likhein')).toBeVisible();

    // Wrong password.
    await page.getByLabel('Work email').fill(STAFF.superAdmin);
    await page.getByLabel('Password').fill('wrong-password');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByText('Email ya password sahi nahi')).toBeVisible();
    await shot(page, testInfo, 'a-login-error');

    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/admin\/login\/2fa/);

    // A half-signed-in session can't open admin pages.
    await page.goto('/admin/settings');
    await expect(page).toHaveURL(/\/admin\/login\/2fa\?next=%2Fadmin%2Fsettings/);

    // Wrong code, then the right one (typed into the six boxes).
    const verify = page.getByRole('button', { name: 'Verify & sign in' });
    await expect(verify).toBeDisabled();
    await page.getByLabel('Digit 1').pressSequentially('000000');
    await verify.click();
    await expect(page.getByText('Code sahi nahi')).toBeVisible();
    // The rejected code is cleared and the first box focused.
    await expect(page.getByLabel('Digit 1')).toHaveValue('');
    await expect(page.getByLabel('Digit 1')).toBeFocused();
    await page.keyboard.type(CODE.slice(0, 3));
    await shot(page, testInfo, 'a-2fa');
    await page.keyboard.type(CODE.slice(3));
    await verify.click();
    await expect(page).toHaveURL(/\/admin\/settings$/);
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();

    // Signed in: the login page sends them to the dashboard.
    await page.goto('/admin/login');
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole('heading', { name: /Assalam-o-alaikum, Hina/ })).toBeVisible();

    // Logout ends the session.
    await page.getByRole('button', { name: 'Logout' }).click();
    await expect(page).toHaveURL(/\/admin\/login$/);
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/admin\/login/);
  });

  test('"Wapas" on the 2-step screen abandons the half sign-in', async ({ page }) => {
    await page.goto('/admin/login');
    await page.getByLabel('Work email').fill(STAFF.ops);
    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/2fa/);
    await page.getByRole('button', { name: 'Wapas' }).click();
    await expect(page).toHaveURL(/\/admin\/login$/);
    await page.goto('/admin/login/2fa');
    await expect(page).toHaveURL(/\/admin\/login$/);
  });

  test('password reset always answers the same and emails real staff', async ({
    page,
    request,
  }, testInfo) => {
    await page.goto('/admin/login');
    await page.getByRole('link', { name: 'Bhool gaye?' }).click();
    await expect(page.getByRole('heading', { name: 'Password reset' })).toBeVisible();
    await page.getByLabel('Work email').fill('not-an-email');
    await page.getByRole('button', { name: 'Reset link bhejein' }).click();
    await expect(page.getByText('Sahi work email likhein')).toBeVisible();

    await page.getByLabel('Work email').fill(STAFF.ops);
    await page.getByRole('button', { name: 'Reset link bhejein' }).click();
    await expect(page.getByText(/reset link bhej diya gaya hai/)).toBeVisible();
    await shot(page, testInfo, 'a-forgot');
    const inbox = await request.get(`/api/dev/messages?to=${encodeURIComponent(STAFF.ops)}`);
    const { items } = (await inbox.json()) as { items: { channel: string; text: string }[] };
    expect(items.some((m) => m.channel === 'email')).toBeTruthy();

    // Unknown email: same answer, nothing sent.
    await page.getByLabel('Work email').fill('stranger@example.com');
    await page.getByRole('button', { name: 'Dobara bhejein' }).click();
    await expect(page.getByText(/stranger@example.com staff account hai/)).toBeVisible();
    const none = await request.get('/api/dev/messages?to=stranger%40example.com');
    expect(((await none.json()) as { items: unknown[] }).items).toHaveLength(0);
  });

  test('an expired session goes back to sign-in with a notice', async ({
    page,
    context,
    baseURL,
  }) => {
    await signInAs(context, baseURL, STAFF.ops);
    await page.goto('/admin');
    await expect(page.getByRole('heading', { name: /Omar/ })).toBeVisible();
    // The refresh token is revoked/garbled: the proxy can't renew it.
    await context.addCookies([
      {
        name: 'masi_staff_rt',
        value: 'garbage',
        domain: new URL(base(baseURL)).hostname,
        path: '/',
      },
      { name: 'masi_staff_exp', value: '0', domain: new URL(base(baseURL)).hostname, path: '/' },
    ]);
    await page.goto('/admin/areas');
    await expect(page).toHaveURL(/\/admin\/login\?expired=1/);
    await expect(page.getByText('Aap ka session khatam ho gaya')).toBeVisible();
  });

  test('roles only see what they may open', async ({ page, context, baseURL }, testInfo) => {
    await signInAs(context, baseURL, STAFF.support);
    await page.goto('/admin');
    const nav = page.getByRole('navigation');
    await expect(nav.getByRole('link', { name: /Complaints/ })).toBeVisible();
    await expect(nav.getByRole('link', { name: /Staff/ })).toHaveCount(0);
    await expect(nav.getByRole('link', { name: /Settings/ })).toHaveCount(0);
    await page.goto('/admin/staff');
    await expect(page.getByText('Is page ki ijazat nahi')).toBeVisible();
    await shot(page, testInfo, 'a-no-access');
    // A section from a later module says so instead of a 404.
    await page.goto('/admin/complaints');
    await expect(page.getByText('Complaints jald aa raha hai')).toBeVisible();
    await page.goto('/admin/nope');
    await expect(page.getByText('Yeh page maujood nahi')).toBeVisible();
  });
});
