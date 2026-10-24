const { test, expect } = require('@playwright/test');
const api = (process.env.TEST_API_URL ?? 'http://localhost:3000/api/v1').replace(/\/$/, '');

test('React calls only NestJS, displays live dependency health and can refresh', async ({ page }) => {
  const apiCalls = [];
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    if (['fetch', 'xhr'].includes(request.resourceType())) apiCalls.push(request.url());
  });
  const health = page.waitForResponse(`${api}/health`);
  await page.goto('/');
  expect((await health).status()).toBe(200);
  await expect(page.getByRole('heading', { name: 'Red River BargeLink', exact: true })).toBeVisible();
  await expect(page.getByText('Các dịch vụ sẵn sàng', { exact: true })).toBeVisible();
  await expect(page.locator('dd[data-status="up"]')).toHaveCount(3);
  const refreshed = page.waitForResponse(`${api}/health`);
  await page.getByRole('button', { name: 'Kiểm tra lại' }).click();
  expect((await refreshed).status()).toBe(200);
  await expect(page.locator('dd[data-status="up"]')).toHaveCount(3);
  expect(apiCalls.length).toBeGreaterThanOrEqual(2);
  expect(apiCalls.every(url => url === `${api}/health`)).toBe(true);
  expect(errors).toEqual([]);
});

test('loading and network error can recover by retry without restarting any service', async ({ page }) => {
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  await page.route(`${api}/health`, async route => { await pending; await route.abort('failed'); });
  try {
    await page.goto('/');
    await expect(page.getByText('Đang kiểm tra hệ thống…', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Kiểm tra lại' })).toBeDisabled();
  } finally { release(); }
  await expect(page.getByRole('alert')).toContainText('Không kết nối được backend');
  await page.unroute(`${api}/health`);
  const response = page.waitForResponse(`${api}/health`);
  await page.getByRole('button', { name: 'Kiểm tra lại' }).click();
  expect((await response).status()).toBe(200);
  await expect(page.locator('dd[data-status="up"]')).toHaveCount(3);
});

test('degraded dependency response is distinct from network failure', async ({ page }) => {
  // UI branch only: this intercepted response does not stop or alter real services.
  await page.route(`${api}/health`, route => route.fulfill({ json: { status: 'degraded', db: 'up', optimizer: 'down', ocr: 'up' } }));
  await page.goto('/');
  await expect(page.getByText('Một số dịch vụ chưa sẵn sàng', { exact: true })).toBeVisible();
  await expect(page.locator('dd[data-status="down"]')).toHaveCount(1);
  await expect(page.getByRole('alert')).toHaveCount(0);
});
