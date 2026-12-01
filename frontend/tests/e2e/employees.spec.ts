import { expect, test, type Page } from '@playwright/test';

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Пароль', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await expect(page).toHaveURL(/\/workspace$/);
}

test('admin changes employee roles and revokes an existing session without disabling the last admin', async ({
  page, browser, baseURL,
}) => {
  const adminEmail = process.env.SLICE3_TEST_ADMIN_EMAIL;
  const adminPassword = process.env.SLICE3_TEST_ADMIN_PASSWORD;
  const employeeEmail = process.env.EMPLOYEE_TEST_EMAIL;
  const employeePassword = process.env.EMPLOYEE_TEST_PASSWORD;
  test.skip(!adminEmail || !adminPassword || !employeeEmail || !employeePassword,
    'Requires a test database with one active admin and a separate engineer');

  await signIn(page, adminEmail!, adminPassword!);
  await page.getByRole('link', { name: 'Администрирование', exact: true }).click();
  await page.getByRole('link', { name: 'Сотрудники и роли' }).click();
  const details = page.getByRole('region', { name: 'Карточка сотрудника' });
  const employeeRow = (email: string) =>
    page.getByRole('row').filter({ has: page.getByRole('cell', { name: email, exact: true }) });
  await employeeRow(adminEmail!).getByRole('button').click();
  await details.getByLabel('Администратор', { exact: true }).uncheck();
  await details.getByRole('button', { name: 'Сохранить роли' }).click();
  await expect(details.getByRole('alert')).toHaveText('Должен остаться хотя бы один активный администратор.');
  await details.getByRole('button', { name: 'Отключить учётную запись' }).click();
  await details.getByRole('button', { name: 'Подтвердить отключение' }).click();
  await expect(details.getByRole('alert')).toHaveText('Должен остаться хотя бы один активный администратор.');

  const context = await browser.newContext({ baseURL });
  try {
    const employee = await context.newPage();
    await signIn(employee, employeeEmail!, employeePassword!);
    const climate = employee.getByRole('link', { name: 'Климат', exact: true });
    const intake = employee.getByRole('link', { name: 'Приём и склад', exact: true });
    await expect(climate).toBeVisible();
    expect((await employee.request.get('/api/admin/employees')).status()).toBe(403);

    const row = employeeRow(employeeEmail!);
    await row.getByRole('button').click();
    await details.getByLabel('Инженер', { exact: true }).uncheck();
    await details.getByRole('button', { name: 'Сохранить роли' }).click();
    await expect(row.getByRole('cell', { name: '—', exact: true })).toBeVisible();
    await employee.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(climate).toHaveCount(0);

    await details.getByLabel('Курирующий сотрудник', { exact: true }).check();
    await details.getByRole('button', { name: 'Сохранить роли' }).click();
    await expect(row.getByRole('cell', { name: 'Курирующий сотрудник', exact: true })).toBeVisible();
    await employee.getByRole('link', { name: 'Уведомления', exact: true }).click();
    await expect(intake).toBeVisible();
    expect((await employee.request.get('/api/curator/batches')).status()).toBe(200);

    await details.getByRole('button', { name: 'Отключить учётную запись' }).click();
    await details.getByRole('button', { name: 'Подтвердить отключение' }).click();
    await expect(row.getByText('Отключена', { exact: true })).toBeVisible();
    await employee.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(employee.getByRole('main').getByRole('link', { name: 'Войти', exact: true })).toBeVisible();
    expect((await employee.request.get('/api/auth/me')).status()).toBe(401);

    await details.getByRole('button', { name: 'Включить учётную запись' }).click();
    await expect(row.getByText('Активна', { exact: true })).toBeVisible();
    expect((await employee.request.get('/api/auth/me')).status()).toBe(401);
    await signIn(employee, employeeEmail!, employeePassword!);
    await expect(intake).toBeVisible();

    await details.getByLabel('Курирующий сотрудник', { exact: true }).uncheck();
    await details.getByLabel('Инженер', { exact: true }).check();
    await details.getByRole('button', { name: 'Сохранить роли' }).click();
    await expect(row.getByRole('cell', { name: 'Инженер', exact: true })).toBeVisible();
  } finally {
    await context.close();
  }
});
