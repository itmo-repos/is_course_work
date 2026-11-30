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

test('curator reserves and changes a place, stores one box and writes off another', async ({ page, browser, baseURL }) => {
  const depositorEmail = process.env.BATCH_TEST_DEPOSITOR_EMAIL;
  const depositorPassword = process.env.BATCH_TEST_DEPOSITOR_PASSWORD;
  const curatorEmail = process.env.BATCH_TEST_CURATOR_EMAIL;
  const curatorPassword = process.env.BATCH_TEST_CURATOR_PASSWORD;
  test.skip(!depositorEmail || !depositorPassword || !curatorEmail || !curatorPassword,
    'Requires a test backend with an active depositor, curator and free places');

  const depositorHeaders = await signIn(page, depositorEmail!, depositorPassword!);
  const [species] = await (await page.request.get('/api/samples/species')).json();
  const today = new Date().toLocaleDateString('sv-SE');
  const futureDate = (new Date().getFullYear() + 1) + '-01-10';
  const sample = { speciesId: species.id, originCountryCode: 'NO', collectionYear: 2024, seedQuantity: 10 };
  const created = await page.request.post('/api/depositors/me/batches', {
    headers: depositorHeaders,
    data: { desiredShipmentDate: today, boxes: [{ samples: [sample] }, { samples: [sample] }] },
  });
  expect(created.status()).toBe(201);
  const batch = await created.json();
  const batchPath = '/api/curator/batches/' + batch.id;

  const context = await browser.newContext({ baseURL });
  try {
    const curator = await context.newPage();
    const headers = await signIn(curator, curatorEmail!, curatorPassword!);
    const confirmed = await curator.request.post(batchPath + '/confirm', { headers });
    expect(confirmed.status()).toBe(200);
    const [firstBox, secondBox] = (await confirmed.json()).boxes;
    const lookupPath = '/api/curator/batches/by-barcode/' + encodeURIComponent(firstBox.barcode);
    expect((await page.request.get(lookupPath)).status()).toBe(403);
    for (const status of ['IN_TRANSIT', 'ARRIVED']) {
      const tracked = await curator.request.patch(batchPath + '/tracking-status', { headers, data: { status } });
      expect(tracked.status()).toBe(200);
    }
    const chambers = await (await curator.request.get('/api/curator/chambers')).json();
    const chamber = chambers.find((item: { freePlaceCount: number }) => item.freePlaceCount >= 3);
    expect(chamber).toBeDefined();
    const planned = await curator.request.post(batchPath + '/intake-sessions', {
      headers, data: { chamberId: chamber.id, plannedDate: futureDate },
    });
    expect(planned.status()).toBe(201);
    const sessionPath = '/api/curator/intake-sessions/' + (await planned.json()).id;

    await curator.getByRole('link', { name: 'Приём и склад' }).click();
    await curator.getByRole('button', { name: 'Досмотр и размещение' }).click();
    const alert = curator.getByRole('main').getByRole('alert');
    const barcode = curator.getByLabel('Штрихкод коробки');
    await barcode.fill('UNKNOWN-BOX');
    await barcode.press('Enter');
    await expect(alert).toHaveText('Партия по этому штрихкоду не найдена.');
    await barcode.fill(firstBox.barcode);
    await barcode.press('Enter');
    await expect(curator.getByRole('heading', { name: 'Партия ' + batch.number })).toBeVisible();
    const start = curator.getByRole('button', { name: 'Начать досмотр' });
    await start.click();
    await expect(alert).toContainText('проверьте дату приёма');
    expect((await (await curator.request.get(sessionPath)).json()).batchStatus).toBe('ARRIVED');

    const rescheduled = await curator.request.patch(sessionPath, {
      headers, data: { chamberId: chamber.id, plannedDate: today },
    });
    expect(rescheduled.status()).toBe(200);
    await curator.getByRole('button', { name: 'Обновить данные партии' }).click();
    await start.click();
    await expect(curator.getByText('На досмотре', { exact: true })).toBeVisible();
    const started = await (await curator.request.get(sessionPath)).json();
    expect(started.boxes).toEqual([
      expect.objectContaining({ status: 'AWAITING_PLACEMENT', storagePlace: expect.objectContaining({ chamberId: chamber.id }) }),
      expect.objectContaining({ status: 'AWAITING_PLACEMENT', storagePlace: expect.objectContaining({ chamberId: chamber.id }) }),
    ]);
    const place = curator.getByLabel('Новое место');
    await expect(place).toBeVisible();
    const freeId = Number(await place.getByRole('option').nth(1).getAttribute('value'));
    expect(freeId).toBeGreaterThan(0);
    await place.selectOption(String(freeId));
    await expect(curator.getByRole('button', { name: 'Подтвердить размещение' })).toBeDisabled();
    const changed = curator.waitForResponse(response => response.request().method() === 'PATCH' &&
      response.url().endsWith('/boxes/' + firstBox.id + '/storage-place'));
    await curator.getByRole('button', { name: 'Сохранить новое место' }).click();
    expect((await changed).status()).toBe(200);
    await curator.getByRole('button', { name: 'Подтвердить размещение' }).click();
    await expect(curator.getByRole('button', { name: firstBox.barcode + ' Размещена' })).toBeVisible();

    await curator.getByRole('button', { name: new RegExp(secondBox.barcode) }).click();
    const writeOff = curator.getByRole('button', { name: 'Списать коробку' });
    await expect(writeOff).toBeDisabled();
    await curator.getByLabel('Причина списания').fill('Повреждена упаковка');
    await writeOff.click();
    await expect(curator.getByText('Приём завершён.')).toBeVisible();
    await expect(curator.getByText('Размещена частично', { exact: true })).toBeVisible();
    await expect(curator.getByText('Повреждена упаковка', { exact: false })).toBeVisible();
    const result = await (await curator.request.get(sessionPath)).json();
    expect(result).toMatchObject({
      status: 'COMPLETED', batchStatus: 'PARTIALLY_PLACED',
      boxes: [
        { id: firstBox.id, status: 'PLACED', storagePlace: { id: freeId } },
        { id: secondBox.id, status: 'WRITTEN_OFF', storagePlace: null, writeOffReason: 'Повреждена упаковка' },
      ],
    });
    const freePlaces = await (await curator.request.get('/api/curator/chambers/' + chamber.id + '/free-places')).json();
    expect(freePlaces).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: started.boxes[0].storagePlace.id }),
      expect.objectContaining({ id: started.boxes[1].storagePlace.id }),
    ]));
    const catalog = await (await page.request.get('/api/samples', { params: { species: species.latinName, country: 'NO' } })).json();
    const codes = catalog.map((item: { accessionCode: string }) => item.accessionCode);
    expect(codes).toContain(firstBox.samples[0].accessionCode);
    expect(codes).not.toContain(secondBox.samples[0].accessionCode);

    await curator.reload();
    await curator.getByRole('button', { name: 'Досмотр и размещение' }).click();
    await barcode.fill(secondBox.barcode);
    await barcode.press('Enter');
    await expect(curator.getByText('Приём завершён.')).toBeVisible();
    await expect(curator.getByRole('button', { name: secondBox.barcode + ' Списана' })).toHaveAttribute('aria-pressed', 'true');
  } finally {
    await context.close();
  }
});
