import { expect, type BrowserContext, type Page } from '@playwright/test';

/** Seeded staff (docs/DEV_ACCOUNTS.md). */
export const STAFF = {
  superAdmin: 'hina@masiabhi.pk',
  ops: 'omar@masiabhi.pk',
  support: 'sadia@masiabhi.pk',
  finance: 'nadia@masiabhi.pk',
} as const;
export const PASSWORD = 'masi-admin-123';
export const CODE = '123456';

/**
 * Signs in through the dev auth API (password, then 2-step) and puts the same
 * cookies the login screens would set — fast setup for tests that aren't about login.
 */
/** Playwright's `baseURL` fixture, which the config always sets. */
export function base(baseURL: string | undefined): string {
  if (!baseURL) throw new Error('baseURL is not configured');
  return baseURL;
}

export async function signInAs(
  context: BrowserContext,
  baseURL: string | undefined,
  email: string,
) {
  const origin = base(baseURL);
  const step1 = await context.request.post(`${origin}/api/dev/auth/staff`, {
    data: { email, password: PASSWORD },
  });
  expect(step1.ok()).toBeTruthy();
  const half = (await step1.json()) as { accessToken: string };
  const step2 = await context.request.post(`${origin}/api/dev/auth/staff/mfa`, {
    data: { code: CODE },
    headers: { authorization: `Bearer ${half.accessToken}` },
  });
  expect(step2.ok()).toBeTruthy();
  const s = (await step2.json()) as {
    accessToken: string;
    refreshToken: string;
    expiresIn: number;
    aal: string;
  };
  const url = new URL(origin);
  const cookie = (name: string, value: string) => ({
    name,
    value,
    domain: url.hostname,
    path: '/',
    httpOnly: true,
    sameSite: 'Lax' as const,
  });
  await context.addCookies([
    cookie('masi_staff_at', s.accessToken),
    cookie('masi_staff_rt', s.refreshToken),
    cookie('masi_staff_exp', String(Date.now() + s.expiresIn * 1000)),
    cookie('masi_staff_aal', s.aal),
    cookie('masi_staff_keep', '0'),
  ]);
}

/** Waits for a sonner toast with this text. */
export async function expectToast(page: Page, text: string | RegExp) {
  await expect(page.locator('[data-sonner-toast]').filter({ hasText: text }).first()).toBeVisible();
}
