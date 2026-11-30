import { expect, test, type Page } from '@playwright/test';
import type { Batch, Chamber, ChamberMap, MappedPlace, StoredBox } from '../../src/lib/types';

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Пароль', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await expect(page).toHaveURL(/\/workspace$/);
  const csrf = await (await page.request.get('/api/auth/csrf')).json();
  return { [csrf.headerName]: csrf.token };
}

function mapCell(page: Page, place: MappedPlace, status: string) {
  return page.getByRole('button', {
    name: `Стеллаж ${place.rackNo}, полка ${place.shelfNo}, ряд ${place.rowNo} — ${status}`,
    exact: true,
  });
}

test('curator moves a box across chambers and depositor sees the confirmed location', async ({ page, browser, baseURL }) => {
  const depositorEmail = process.env.BATCH_TEST_DEPOSITOR_EMAIL;
  const depositorPassword = process.env.BATCH_TEST_DEPOSITOR_PASSWORD;
  const curatorEmail = process.env.BATCH_TEST_CURATOR_EMAIL;
  const curatorPassword = process.env.BATCH_TEST_CURATOR_PASSWORD;
  test.skip(!depositorEmail || !depositorPassword || !curatorEmail || !curatorPassword,
    'Requires an active test depositor, curator and two active chambers with free places');

  const depositorHeaders = await signIn(page, depositorEmail!, depositorPassword!);
  const [{ id: speciesId }] = await (await page.request.get('/api/samples/species')).json();
  const today = new Date().toLocaleDateString('sv-SE');
  const created = await page.request.post('/api/depositors/me/batches', {
    headers: depositorHeaders,
    data: { desiredShipmentDate: today, boxes: [{ samples: [{ speciesId, originCountryCode: 'NO', collectionYear: 2024, seedQuantity: 10 }] }] },
  });
  expect(created.status()).toBe(201);
  const batch: Batch = await created.json();
  const batchPath = '/api/curator/batches/' + batch.id;
  const mapPath = (id: number) => '/api/curator/chambers/' + id + '/places';

  const context = await browser.newContext({ baseURL });
  try {
    const curator = await context.newPage();
    const headers = await signIn(curator, curatorEmail!, curatorPassword!);
    const chambers: Chamber[] = await (await curator.request.get('/api/curator/chambers')).json();
    const [from, to] = chambers.filter(chamber => chamber.freePlaceCount > 0);
    expect(from && to).toBeTruthy();
    expect((await page.request.get(mapPath(from.id))).status()).toBe(403);
    const confirmed = await curator.request.post(batchPath + '/confirm', { headers });
    expect(confirmed.status()).toBe(200);
    const [box] = (await confirmed.json() as Batch).boxes;
    for (const status of ['IN_TRANSIT', 'ARRIVED']) {
      expect((await curator.request.patch(batchPath + '/tracking-status', { headers, data: { status } })).status()).toBe(200);
    }
    const planned = await curator.request.post(batchPath + '/intake-sessions', {
      headers, data: { chamberId: from.id, plannedDate: today },
    });
    expect(planned.status()).toBe(201);
    const barcodePath = '/api/curator/batches/by-barcode/' + encodeURIComponent(box.barcode!);
    expect((await curator.request.post(barcodePath + '/arrive', { headers })).status()).toBe(200);
    const boxPath = '/api/curator/boxes/' + box.id;
    const placed = await curator.request.post(boxPath + '/place', { headers });
    expect(placed.status()).toBe(200);
    const initial: StoredBox = await placed.json();
    const oldMap: ChamberMap = await (await curator.request.get(mapPath(from.id))).json();
    const newMap: ChamberMap = await (await curator.request.get(mapPath(to.id))).json();
    const oldPlace = oldMap.places.find(place => place.id === initial.storagePlace!.id)!;
    const newPlace = newMap.places.find(place => place.available)!;
    const location = (chamber: Chamber, place: MappedPlace) =>
      `${chamber.code} · стеллаж ${place.rackNo} · полка ${place.shelfNo} · ряд ${place.rowNo}`;

    await page.goto('/workspace/batches/' + batch.id);
    await expect(page.locator('.box-storage')).toContainText(location(from, oldPlace));
    await curator.getByRole('link', { name: 'Приём и склад' }).click();
    const tab = curator.getByRole('button', { name: 'Карта камер', exact: true });
    await tab.click();
    const chamber = curator.getByLabel('Камера', { exact: true });
    await chamber.selectOption(String(from.id));
    await curator.getByRole('button', { name: 'Стеллаж ' + oldPlace.rackNo, exact: true }).click();
    await mapCell(curator, oldPlace, 'Занято').click();
    await curator.getByRole('button', { name: 'Переместить коробку' }).click();
    const assign = curator.getByRole('button', { name: 'Назначить новое место' });
    await expect(assign).toBeDisabled();
    await chamber.selectOption(String(to.id));
    await curator.getByRole('button', { name: 'Стеллаж ' + newPlace.rackNo, exact: true }).click();
    await mapCell(curator, newPlace, 'Свободно').click();
    await assign.click();
    await expect(mapCell(curator, newPlace, 'Зарезервировано')).toHaveAttribute('aria-pressed', 'true');
    await expect(curator.getByText('Ожидает размещения', { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.locator('.box-storage')).toHaveText('Ожидает размещения');
    const updatedOldMap: ChamberMap = await (await curator.request.get(mapPath(from.id))).json();
    expect(updatedOldMap.places.find(place => place.id === oldPlace.id)).toMatchObject({ occupancy: 'FREE', box: null });

    await curator.reload();
    await tab.click();
    await chamber.selectOption(String(to.id));
    await curator.getByRole('button', { name: 'Стеллаж ' + newPlace.rackNo, exact: true }).click();
    await mapCell(curator, newPlace, 'Зарезервировано').click();
    await curator.getByRole('button', { name: 'Подтвердить размещение' }).click();
    await expect(mapCell(curator, newPlace, 'Занято')).toHaveAttribute('aria-pressed', 'true');
    await expect(curator.getByText('Размещение подтверждено.', { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.locator('.box-storage')).toContainText(location(to, newPlace));
    const result = await (await page.request.get('/api/depositors/me/batches/' + batch.id)).json();
    expect(result.status).toBe('PLACED');
  } finally {
    await context.close();
  }
});
