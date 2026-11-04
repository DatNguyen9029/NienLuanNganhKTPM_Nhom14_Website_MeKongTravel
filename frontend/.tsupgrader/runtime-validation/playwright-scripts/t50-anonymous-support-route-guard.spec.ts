import { test, expect } from '@playwright/test';

test.use({ channel: 'msedge' });

test('t50-anonymous-support-route-guard', async ({ page }) => {
  await page.route("**/*", async route => {
    const requestUrl = new URL(route.request().url());
    if (requestUrl.origin === "http://127.0.0.1:4173") {
      await route.continue();
    } else {
      await route.abort("blockedbyclient");
    }
  });
  await page.goto('http://127.0.0.1:4173');
  await page.getByRole('link', { name: 'Đi đến trang' }).nth(2).click();
  await expect(page.getByRole('textbox', { name: '* Email' })).toBeVisible();
});
