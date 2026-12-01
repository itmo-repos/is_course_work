import { readFile } from 'node:fs/promises';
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

async function downloadCsv(page: Page, name: string) {
  const downloaded = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Скачать CSV' }).click();
  const file = await downloaded;
  expect(file.suggestedFilename()).toBe(name + '.csv');
  return readFile(await file.path(), 'utf8');
}

test('admin filters reports, downloads matching CSV and looks up a batch event in the audit log', async ({
  page, browser, baseURL,
}) => {
  const adminEmail = process.env.SLICE3_TEST_ADMIN_EMAIL;
  const adminPassword = process.env.SLICE3_TEST_ADMIN_PASSWORD;
  const curatorEmail = process.env.BATCH_TEST_CURATOR_EMAIL;
  const curatorPassword = process.env.BATCH_TEST_CURATOR_PASSWORD;
  const depositorEmail = process.env.BATCH_TEST_DEPOSITOR_EMAIL;
  const depositorPassword = process.env.BATCH_TEST_DEPOSITOR_PASSWORD;
  test.skip(!adminEmail || !adminPassword || !curatorEmail || !curatorPassword || !depositorEmail || !depositorPassword,
    'Requires seeded test admin, curator and depositor accounts');
  const headers = await signIn(page, adminEmail!, adminPassword!);
  const context = await browser.newContext({ baseURL });
  let activeKeyId: number | undefined;
  try {
    const other = await context.newPage();
    const depositorHeaders = await signIn(other, depositorEmail!, depositorPassword!);
    expect((await other.request.get('/api/admin/reports/occupancy.csv')).status()).toBe(403);
    await other.goto('/workspace/reports');
    await expect(other.getByText('Раздел доступен только администратору.')).toBeVisible();

    const [{ id: speciesId }] = await (await other.request.get('/api/samples/species')).json();
    const today = new Date().toLocaleDateString('sv-SE');
    const created = await other.request.post('/api/depositors/me/batches', {
      headers: depositorHeaders,
      data: { desiredShipmentDate: today, boxes: [{ samples: [{ speciesId, originCountryCode: 'NO', collectionYear: 2024, seedQuantity: 10 }] }] },
    });
    expect(created.status()).toBe(201);
    const batch: Batch = await created.json();
    const curatorHeaders = await signIn(other, curatorEmail!, curatorPassword!);
    const batchPath = '/api/curator/batches/' + batch.id;
    expect((await other.request.post(batchPath + '/confirm', { headers: curatorHeaders })).status()).toBe(200);
    expect((await other.request.patch(batchPath + '/tracking-status', { headers: curatorHeaders, data: { status: 'IN_TRANSIT' } })).status()).toBe(200);

    await page.getByRole('link', { name: 'Отчёты и аудит', exact: true }).click();
    const apply = page.getByRole('button', { name: 'Применить фильтры' });
    const chamber = page.getByLabel('Камера', { exact: true });
    const chamberId = await chamber.getByRole('option', { name: /^CH-2 —/ }).getAttribute('value');
    expect(chamberId).toBeTruthy();
    await chamber.selectOption(chamberId!);
    await apply.click();
    await expect(page.getByRole('row')).toHaveCount(2);
    const occupancy = await downloadCsv(page, 'occupancy');
    expect(occupancy).toContain('CH-2');
    expect(occupancy).not.toContain('CH-1');

    await page.getByRole('button', { name: 'Активные депозиторы' }).click();
    await page.getByLabel('Страна', { exact: true }).selectOption('RU');
    await page.getByLabel('С даты').fill(today);
    await apply.click();
    await expect(page.getByRole('main').getByRole('alert')).toContainText('Укажите обе даты');
    await page.getByLabel('С даты').fill('');
    await apply.click();
    await expect(page.getByRole('table', { name: 'Активные депозиторы' }).getByRole('cell', { name: 'RU' }).first()).toBeVisible();
    expect(await downloadCsv(page, 'depositors')).toContain(',"RU",');

    await page.getByRole('button', { name: 'Отгрузки' }).click();
    await page.getByLabel('ID партии').fill(String(batch.id));
    await apply.click();
    const shipment = page.getByRole('row').filter({ hasText: batch.number });
    await expect(shipment).toContainText('В пути');
    expect(await downloadCsv(page, 'shipments')).toContain(batch.number);

    await page.getByRole('button', { name: 'Изъятия', exact: true }).click();
    await expect(page.getByRole('table', { name: 'Изъятия' })).toBeVisible();
    expect(await downloadCsv(page, 'withdrawals')).toContain('"sessionId","requestId","batchId"');

    const issued = await page.request.post('/api/admin/chambers/' + chamberId + '/gateway-keys', {
      headers, data: { name: 'Report test' },
    });
    expect(issued.status()).toBe(201);
    const { key, token } = await issued.json();
    activeKeyId = key.id;
    expect((await page.request.post('/api/gateway/readings', {
      headers: { Authorization: 'Bearer ' + token },
      data: { measuredAt: new Date(Date.now() - 1500).toISOString(), temperature: -9, humidity: 45 },
    })).status()).toBe(200);
    await page.getByRole('button', { name: 'Климатические инциденты' }).click();
    await chamber.selectOption(chamberId!);
    await apply.click();
    const incident = page.getByRole('row').filter({ has: page.getByRole('cell', { name: '-9', exact: true }) });
    await expect(incident).toContainText('Температура и влажность');
    expect(await downloadCsv(page, 'climate-incidents')).toMatch(/,"-9(?:\.0+)?","45(?:\.0+)?",/);

    await page.getByRole('button', { name: 'Журнал аудита' }).click();
    await page.getByLabel('Тип автора').selectOption('DEPOSITOR');
    await page.getByLabel('Код действия').fill('BATCH_CREATED');
    await page.getByLabel('ID партии').fill(String(batch.id));
    await apply.click();
    await expect(page.getByRole('row')).toHaveCount(2);
    const auditEvent = page.getByRole('row').filter({ hasText: 'BATCH_CREATED' });
    await expect(auditEvent).toContainText(batch.number);
    await auditEvent.getByRole('link', { name: String(batch.id), exact: true }).click();
    await expect(page.getByRole('heading', { name: 'История партии' })).toBeVisible();
  } finally {
    if (activeKeyId) await page.request.delete('/api/admin/gateway-keys/' + activeKeyId, { headers });
    await context.close();
  }
});
