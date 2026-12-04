import { test, expect } from '@playwright/test';

/** A-06：未绑定 SSO 回跳注册页并预填第三方资料 */
test.use({ storageState: { cookies: [], origins: [] } });

test('未绑定 SSO 回跳注册页并预填资料', async ({ page }) => {
  await page.route('**/Auth/OAuthPendingInfo*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        code: 0,
        data: { provider: 'NewLife', username: 'sso-user', email: 'sso@example.com' },
      }),
    });
  });

  await page.goto('/register?oauthToken=e2e-oauth-token');
  await expect
    .poll(
      () => page.evaluate(() => Array.from(document.querySelectorAll('input')).some((input) => input.value === 'sso@example.com')),
      { timeout: 15000 },
    )
    .toBe(true);
});
