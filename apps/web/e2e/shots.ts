import type { Page, TestInfo } from '@playwright/test';

/** Saves a full-page screenshot under e2e/.out/shots/<name>.png and attaches it to the report. */
export async function shot(page: Page, testInfo: TestInfo, name: string) {
  const path = `e2e/.out/shots/${name}.png`;
  await page.screenshot({ path, fullPage: true });
  await testInfo.attach(name, { path, contentType: 'image/png' });
}
