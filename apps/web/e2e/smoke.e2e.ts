import { expect, test } from '@playwright/test';

test('the homepage renders the project name and tagline', async ({ page }) => {
  await page.goto('/');

  await expect(
    page.getByRole('heading', { level: 1, name: 'FlowEngine Studio' }),
  ).toBeVisible();
  await expect(
    page.getByText('Intelligence in every connection.', { exact: true }),
  ).toBeVisible();
});

test('the API reports that it is live', async ({ request }) => {
  const response = await request.get('http://127.0.0.1:4400/health');

  expect(response.status()).toBe(200);
  await expect(response.json()).resolves.toEqual({ status: 'ok' });
});
