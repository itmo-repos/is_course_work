import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';

const depositorEmail = process.env.BATCH_TEST_DEPOSITOR_EMAIL;
const depositorPassword = process.env.BATCH_TEST_DEPOSITOR_PASSWORD;
const curatorEmail = process.env.BATCH_TEST_CURATOR_EMAIL;
const curatorPassword = process.env.BATCH_TEST_CURATOR_PASSWORD;

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Пароль', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await expect(page).toHaveURL(/\/workspace$/);
}

test('curator plans and reschedules intake, downloads QR, and records delivery', async ({ page, browser, baseURL }) => {
  test.skip(!depositorEmail || !depositorPassword || !curatorEmail || !curatorPassword,
    'Requires a test backend with a depositor, a curator and two active chambers');

  await signIn(page, depositorEmail!, depositorPassword!);
  const species = await (await page.request.get('/api/samples/species')).json();
  const csrf = await (await page.request.get('/api/auth/csrf')).json();
  const nextYear = new Date().getFullYear() + 1;
  const firstDate = nextYear + '-03-02';
  const secondDate = nextYear + '-03-07';
  const tracking = 'TRACK-' + randomUUID();
  const created = await page.request.post('/api/depositors/me/batches', {
    headers: { [csrf.headerName]: csrf.token },
    data: {
      desiredShipmentDate: nextYear + '-03-01',
      boxes: [{ samples: [{ speciesId: species[0].id, originCountryCode: 'NO', collectionYear: 2024, seedQuantity: 10 }] }],
    },
  });
  expect(created.status()).toBe(201);
  const batch = await created.json();
  const ownPlan = '/api/depositors/me/batches/' + batch.id + '/intake-plan';
  const curatorPlan = '/api/curator/batches/' + batch.id + '/intake-plan';
  expect((await page.request.get(curatorPlan)).status()).toBe(403);

  const context = await browser.newContext({ baseURL });
  try {
    const curator = await context.newPage();
    await signIn(curator, curatorEmail!, curatorPassword!);
    expect((await curator.request.get(ownPlan)).status()).toBe(403);
    await curator.getByRole('link', { name: 'Приём и склад' }).click();
    const row = curator.getByRole('row').filter({
      has: curator.getByRole('cell', { name: batch.number, exact: true }),
    });
    await row.getByText('Открыть состав', { exact: true }).click();
    await row.getByRole('button', { name: 'Подтвердить партию' }).click();
    await expect(row).toHaveCount(0);
    await curator.getByRole('button', { name: 'Доставка и приём', exact: true }).click();
    await row.getByRole('button', { name: 'Открыть партию' }).click();
    await expect(row).toContainText('Подтверждена');

    await page.goto('/workspace/batches/' + batch.id);
    await expect(page.getByText('Приём пока не запланирован.')).toBeVisible();
    const date = curator.getByLabel('Плановая дата приёма');
    const chamber = curator.getByLabel('Камера', { exact: true });
    await expect(chamber).toBeVisible();
    const chambers = await chamber.getByRole('option').evaluateAll(options =>
      options.map(option => ({ value: (option as HTMLOptionElement).value, label: option.textContent?.trim() }))
        .filter(option => option.value));
    expect(chambers.length).toBeGreaterThanOrEqual(2);
    await date.fill(firstDate);
    await chamber.selectOption(chambers[0].value);
    await curator.getByRole('button', { name: 'Запланировать приём', exact: true }).click();
    const download = curator.waitForEvent('download');
    await curator.getByRole('link', { name: 'Скачать QR-пропуск' }).click();
    const qr = await download;
    expect(qr.suggestedFilename()).toBe(batch.number + '-intake-pass.svg');
    expect(await readFile(await qr.path(), 'utf8')).toContain('<svg');
    await page.reload();
    await expect(page.getByText(firstDate, { exact: true })).toBeVisible();
    await expect(page.getByText(chambers[0].label!, { exact: true })).toBeVisible();
    const initialPlan = await (await page.request.get(ownPlan)).json();
    expect(initialPlan).not.toHaveProperty('issuedPass');
    expect(initialPlan).not.toHaveProperty('boxes');

    await curator.reload();
    await curator.getByRole('button', { name: 'Доставка и приём', exact: true }).click();
    await row.getByRole('button', { name: 'Открыть партию' }).click();
    await expect(date).toHaveValue(firstDate);
    await expect(chamber).toHaveValue(chambers[0].value);
    await expect(curator.getByRole('link', { name: 'Скачать QR-пропуск' })).toHaveCount(0);
    await date.fill(secondDate);
    await chamber.selectOption(chambers[1].value);
    await curator.getByRole('button', { name: 'Перенести приём', exact: true }).click();
    await expect(curator.getByRole('status').filter({ hasText: 'План приёма сохранён' })).toBeVisible();
    await expect(date).toHaveValue(secondDate);
    await expect(chamber).toHaveValue(chambers[1].value);
    await page.reload();
    await expect(page.getByText(secondDate, { exact: true })).toBeVisible();
    await expect(page.getByText(chambers[1].label!, { exact: true })).toBeVisible();
    const updatedPlan = await (await page.request.get(ownPlan)).json();
    expect(updatedPlan.id).toBe(initialPlan.id);

    await curator.getByLabel('Трек-номер (необязательно)').fill(tracking);
    await curator.getByRole('button', { name: 'Отметить отправку' }).click();
    await expect(row).toContainText('В пути');
    await page.reload();
    await expect(page.getByText('В пути', { exact: true })).toBeVisible();
    await expect(page.getByText(tracking, { exact: true })).toBeVisible();
    await curator.getByRole('button', { name: 'Отметить прибытие' }).click();
    await expect(row).toContainText('Прибыла');
    await page.reload();
    await expect(page.getByText('Прибыла', { exact: true })).toBeVisible();
    await expect(page.getByText(secondDate, { exact: true })).toBeVisible();
    await expect(page.getByText(tracking, { exact: true })).toBeVisible();
  } finally {
    await context.close();
  }
});
