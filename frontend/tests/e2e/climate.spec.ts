import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Пароль', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await expect(page).toHaveURL(/\/workspace$/);
  const csrf = await (await page.request.get('/api/auth/csrf')).json();
  return { [csrf.headerName]: csrf.token };
}

test('admin configures a chamber and revokes its key while engineer views alerts and downloads history', async ({
  page, browser, baseURL,
}) => {
  const adminEmail = process.env.SLICE3_TEST_ADMIN_EMAIL;
  const adminPassword = process.env.SLICE3_TEST_ADMIN_PASSWORD;
  const engineerEmail = process.env.CLIMATE_TEST_ENGINEER_EMAIL;
  const engineerPassword = process.env.CLIMATE_TEST_ENGINEER_PASSWORD;
  test.skip(!adminEmail || !adminPassword || !engineerEmail || !engineerPassword,
    'Requires test administrator and engineer accounts');

  await signIn(page, adminEmail!, adminPassword!);
  await page.getByRole('link', { name: 'Климат', exact: true }).click();
  const chamberLink = page.getByRole('link', { name: /^CH-2 —/ });
  await expect(chamberLink).toBeVisible();
  const chamberId = (await chamberLink.getAttribute('href'))!.split('/').at(-1);
  await chamberLink.click();
  const minimum = page.getByLabel('Минимальная температура, °C');
  await minimum.fill('-15');
  const save = page.getByRole('button', { name: 'Сохранить настройки' });
  await save.click();
  await expect(page.getByText('Минимум должен быть меньше максимума.')).toBeVisible();
  await page.getByLabel('Климат-контроль включён').check();
  await minimum.fill('-20');
  await page.getByLabel('Максимальная температура, °C').fill('-16');
  await page.getByLabel('Минимальная влажность, %').fill('20');
  await page.getByLabel('Максимальная влажность, %').fill('30');
  await save.click();
  await expect(page.getByText('Настройки сохранены.')).toBeVisible();

  const keyName = 'Test sensor ' + randomUUID();
  await page.getByLabel('Название ключа').fill(keyName);
  await page.getByRole('button', { name: 'Выпустить ключ' }).click();
  const issued = page.getByLabel('Новый ключ шлюза');
  await expect(issued).toBeVisible();
  const token = await issued.inputValue();
  const measuredAt = new Date(Date.now() - 1500).toISOString();
  const response = await page.request.post('/api/gateway/readings', {
    headers: { Authorization: 'Bearer ' + token },
    data: { measuredAt, temperature: -10, humidity: 45 },
  });
  expect(response.status()).toBe(200);
  expect(await response.json()).toMatchObject({ chamberId: Number(chamberId) });

  const context = await browser.newContext({ baseURL });
  try {
    const engineer = await context.newPage();
    const headers = await signIn(engineer, engineerEmail!, engineerPassword!);
    expect((await engineer.request.get('/api/admin/chambers/' + chamberId + '/gateway-keys')).status()).toBe(403);
    expect((await engineer.request.put('/api/admin/chambers/' + chamberId + '/settings', { headers, data: {
      status: 'ACTIVE', climateControlled: true, minTemperature: -20, maxTemperature: -16, minHumidity: 20, maxHumidity: 30,
    } })).status()).toBe(403);

    await engineer.getByRole('link', { name: 'Уведомления', exact: true }).click();
    const alert = engineer.getByRole('listitem').filter({ has: engineer.getByRole('link', { name: 'Открыть' }) })
      .filter({ hasText: 'Климат' }).first();
    await alert.getByRole('link', { name: 'Открыть' }).click();
    await expect(engineer).toHaveURL(new RegExp('/workspace/climate/' + chamberId + '$'));
    await expect(engineer.getByText('Вне текущих границ', { exact: true })).toHaveCount(2);
    await expect(engineer.getByRole('heading', { name: 'Настройки камеры' })).toHaveCount(0);

    const date = new Date(measuredAt).toLocaleDateString('sv-SE');
    await engineer.getByLabel('С даты').fill(date);
    await engineer.getByLabel('По дату').fill(date);
    await engineer.getByRole('button', { name: 'Показать', exact: true }).click();
    await expect(engineer.getByRole('cell', { name: '-10', exact: true }).first()).toBeVisible();
    const downloaded = engineer.waitForEvent('download');
    await engineer.getByRole('link', { name: 'Скачать CSV' }).click();
    const file = await downloaded;
    expect(file.suggestedFilename()).toBe('chamber-' + chamberId + '-climate.csv');
    const csv = await readFile(await file.path(), 'utf8');
    expect(csv).toContain('chamberId,measuredAt,temperature,humidity');
    expect(csv).toMatch(/,-10(?:\.0+)?,45(?:\.0+)?/);
  } finally {
    await context.close();
  }

  await page.reload();
  await expect(page.getByLabel('Новый ключ шлюза')).toHaveCount(0);
  const row = page.getByRole('row').filter({ hasText: keyName });
  await row.getByRole('button', { name: 'Отозвать', exact: true }).click();
  await row.getByRole('button', { name: 'Подтвердить отзыв' }).click();
  await expect(page.getByText('Ключ отозван.')).toBeVisible();
  await expect(row).toHaveCount(0);
  expect((await page.request.post('/api/gateway/readings', {
    headers: { Authorization: 'Bearer ' + token },
    data: { measuredAt, temperature: -10, humidity: 45 },
  })).status()).toBe(401);
});
