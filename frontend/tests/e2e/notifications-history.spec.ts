import { expect, test, type Page } from '@playwright/test';
import type { Batch } from '../../src/lib/types';

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Пароль', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await expect(page).toHaveURL(/\/workspace$/);
  const csrf = await (await page.request.get('/api/auth/csrf')).json();
  return { [csrf.headerName]: csrf.token };
}

test('curator and depositor open batch history and the depositor marks a notification as read', async ({
  page, browser, baseURL,
}) => {
  const depositorEmail = process.env.BATCH_TEST_DEPOSITOR_EMAIL;
  const depositorPassword = process.env.BATCH_TEST_DEPOSITOR_PASSWORD;
  const curatorEmail = process.env.BATCH_TEST_CURATOR_EMAIL;
  const curatorPassword = process.env.BATCH_TEST_CURATOR_PASSWORD;
  test.skip(!depositorEmail || !depositorPassword || !curatorEmail || !curatorPassword,
    'Requires test depositor and curator credentials');

  const headers = await signIn(page, depositorEmail!, depositorPassword!);
  const [{ id: speciesId }] = await (await page.request.get('/api/samples/species')).json();
  const response = await page.request.post('/api/depositors/me/batches', {
    headers,
    data: {
      desiredShipmentDate: new Date().toLocaleDateString('sv-SE'),
      boxes: [{ samples: [{ speciesId, originCountryCode: 'NO', collectionYear: 2024, seedQuantity: 10 }] }],
    },
  });
  expect(response.status()).toBe(201);
  const batch: Batch = await response.json();
  const batchHref = '/workspace/batches/' + batch.id;
  const context = await browser.newContext({ baseURL });
  try {
    const curator = await context.newPage();
    const curatorHeaders = await signIn(curator, curatorEmail!, curatorPassword!);
    await curator.getByRole('link', { name: 'Уведомления', exact: true }).click();
    await curator.locator('a[href="' + batchHref + '/history"]').click();
    await expect(curator.getByRole('heading', { name: 'История партии' })).toBeVisible();
    await expect(curator.getByRole('region', { name: 'События партии' }).getByText(/сформирована/i)).toBeVisible();

    expect((await curator.request.post('/api/curator/batches/' + batch.id + '/confirm', {
      headers: curatorHeaders,
    })).status()).toBe(200);
    const list = await (await page.request.get('/api/notifications')).json();
    const notification = list.items.find((item: { batchId: number }) => item.batchId === batch.id);
    expect(notification).toMatchObject({ read: false });
    expect((await curator.request.patch('/api/notifications/' + notification.id + '/read', {
      headers: curatorHeaders,
    })).status()).toBe(404);

    await page.getByRole('link', { name: 'Уведомления', exact: true }).click();
    await page.getByLabel('Только непрочитанные').check();
    const item = page.getByRole('listitem').filter({ has: page.locator('a[href="' + batchHref + '"]') });
    const readPath = '**/api/notifications/' + notification.id + '/read';
    await page.route(readPath, route => route.fulfill({ status: 500 }), { times: 1 });
    await item.getByRole('button', { name: 'Отметить прочитанным' }).click();
    await expect(item.getByRole('alert')).toBeVisible();
    await item.getByRole('button', { name: 'Отметить прочитанным' }).click();
    await expect(item).toHaveCount(0);

    await page.reload();
    await expect(item.getByText('Прочитано', { exact: true })).toBeVisible();
    await item.getByRole('link', { name: 'Открыть' }).click();
    await expect(page.getByRole('heading', { name: 'Партия ' + batch.number })).toBeVisible();
    await page.getByRole('link', { name: 'История партии' }).click();
    const history = page.getByRole('region', { name: 'События партии' }).getByRole('listitem');
    await expect(history).toHaveCount(2);
    await expect(history.first()).toContainText(/сформирована/i);
    await expect(history.last()).toContainText(/подтверждена/i);
  } finally {
    await context.close();
  }
});
