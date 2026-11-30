'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { PageHeader } from '@/components/page-header';
import { useApp } from '@/components/providers';
import { useApiData } from '@/lib/use-api-data';
import type { Chamber, ChamberMap, MappedPlace } from '@/lib/types';
import { BoxStatus } from '../../batches/box-storage';
import { ChamberSummary, PlaceFacts, RackMap, StorageMap } from '../../intake/storage-map';

const root = '/workspace/storage';

function Chambers() {
  const { t } = useApp();
  const chambers = useApiData<Chamber[]>('/curator/chambers?includeInactive=true');

  return <>
    <PageHeader title={t('Хранилище', 'Storage')} />
    <section className="workspace-panel">
      <h2>{t('Камеры', 'Chambers')}</h2>
      {chambers.failed ? <div role="alert">
        <p>{t('Не удалось загрузить камеры.', 'Could not load chambers.')}</p>
        <button className="secondary" onClick={chambers.reload}>{t('Повторить', 'Retry')}</button>
      </div> : !chambers.data ? <p role="status">{t('Загрузка…', 'Loading…')}</p>
        : !chambers.data.length ? <p>{t('Камер пока нет.', 'There are no chambers yet.')}</p>
        : <table>
          <thead><tr>
            <th>{t('Камера', 'Chamber')}</th><th>{t('Статус', 'Status')}</th><th>{t('Свободных мест', 'Free places')}</th>
          </tr></thead>
          <tbody>{chambers.data.map(chamber => <tr key={chamber.id}>
            <td><Link href={root + '/' + chamber.id}>{chamber.code} · {chamber.name}</Link></td>
            <td>{chamber.status === 'ACTIVE' ? t('Активна', 'Active') : t('Законсервирована', 'Mothballed')}</td>
            <td>{chamber.freePlaceCount}</td>
          </tr>)}</tbody>
        </table>}
    </section>
  </>;
}

function Rack({ places, path }: { places: MappedPlace[]; path: string }) {
  const { t } = useApp();
  const assigned = places.filter(place => place.box);
  return <>
    <section className="workspace-panel">
      <h2>{t('Схема стеллажа', 'Rack layout')}</h2>
      <RackMap places={places} placeHref={id => path + '/' + id} />
    </section>
    <section className="workspace-panel">
      <h2>{t('Коробки на стеллаже', 'Boxes assigned to the rack')}</h2>
      {!assigned.length ? <p>{t('Коробок пока нет.', 'No boxes assigned.')}</p>
        : <ul>{assigned.map(({ id, shelfNo, rowNo, box }) => box && <li key={id}>
          <Link href={path + '/' + id}>
            {box.barcode ?? (t('Коробка ', 'Box ') + box.seqNo)} · {t('полка', 'shelf')} {shelfNo} · {t('ряд', 'row')} {rowNo}
          </Link>{' '}<BoxStatus status={box.status} /> · {box.batchNumber}
        </li>)}</ul>}
    </section>
  </>;
}

function Place({ place, chamber, reload }: {
  place: MappedPlace; chamber: ChamberMap; reload: () => void;
}) {
  const { t } = useApp();
  const [working, setWorking] = useState(false);

  return <>
    <section className="workspace-panel">
      <h2>{t('Состояние места', 'Place details')}</h2>
      {!working && <PlaceFacts place={place} chamberCode={chamber.code} />}
      {place.box && <button className="secondary" onClick={() => {
        if (working) reload();
        setWorking(!working);
      }}>
        {working ? t('Закрыть карту операций', 'Close operations map') : t('Открыть карту операций', 'Open operations map')}
      </button>}
    </section>
    {working && <StorageMap initial={{ chamberId: chamber.chamberId, placeId: place.id }} />}
  </>;
}

function ChamberDetails({ chamberId, rackNo, placeId }: {
  chamberId: number; rackNo?: number; placeId?: number;
}) {
  const { t } = useApp();
  const map = useApiData<ChamberMap>('/curator/chambers/' + chamberId + '/places');
  const chamber = map.data;
  const chamberPath = root + '/' + chamberId;
  const rackPath = chamberPath + '/' + rackNo;
  const places = chamber?.places.filter(place => place.rackNo === rackNo) ?? [];
  const selected = places.find(place => place.id === placeId);
  const title = selected ? t('Место', 'Place') + ` ${rackNo}–${selected.shelfNo}–${selected.rowNo}`
    : rackNo !== undefined ? t('Стеллаж', 'Rack') + ' ' + rackNo
    : chamber ? chamber.code + ' · ' + chamber.name : t('Камера', 'Chamber');

  return <>
    <PageHeader title={title} />
    <nav className="workspace-actions" aria-label={t('Расположение', 'Location')}>
      <Link href={root}>{t('Хранилище', 'Storage')}</Link>
      {rackNo !== undefined && <Link href={chamberPath}>{chamber?.code ?? t('Камера', 'Chamber')}</Link>}
      {placeId !== undefined && <Link href={rackPath}>{t('Стеллаж', 'Rack')} {rackNo}</Link>}
    </nav>
    {map.failed ? <div className="workspace-panel" role="alert">
      <p>{t('Не удалось загрузить карту камеры.', 'Could not load the chamber map.')}</p>
      <button className="secondary" onClick={map.reload}>{t('Повторить', 'Retry')}</button>
    </div> : !chamber ? <p role="status">{t('Загрузка…', 'Loading…')}</p>
      : placeId !== undefined ? selected ? <Place place={selected} chamber={chamber} reload={map.reload} />
        : <p>{t('Место в этом стеллаже не найдено.', 'This place was not found on the rack.')}</p>
      : rackNo !== undefined ? places.length ? <Rack places={places} path={rackPath} />
        : <p>{t('Стеллаж не найден.', 'Rack not found.')}</p>
      : <>
        <ChamberSummary chamber={chamber} />
        <section className="workspace-panel">
          <h2>{t('Стеллажи', 'Racks')}</h2>
          {chamber.places.length ? <ul>
            {[...new Set(chamber.places.map(place => place.rackNo))].map(rack => <li key={rack}>
              <Link href={chamberPath + '/' + rack}>{t('Стеллаж', 'Rack')} {rack}</Link>
            </li>)}
          </ul> : <p>{t('В камере нет мест хранения.', 'This chamber has no storage places.')}</p>}
        </section>
      </>}
  </>;
}

export default function StoragePage() {
  const { t, user, authLoading } = useApp();
  const { location = [] } = useParams<{ location?: string[] }>();
  const [chamberId, rackNo, placeId] = location.map(Number);
  const valid = location.length <= 3 && location.every(part =>
    /^\d+$/.test(part) && Number.isSafeInteger(Number(part)) && Number(part) > 0);

  if (authLoading || !user?.roles.includes('CURATOR') || !valid) {
    return <>
      <PageHeader title={t('Хранилище', 'Storage')} />
      {authLoading ? <p role="status">{t('Загрузка…', 'Loading…')}</p>
        : !user ? <Link href="/login">{t('Войти', 'Sign in')}</Link>
        : !user.roles.includes('CURATOR') ? <p>{t('Раздел доступен кураторам.', 'This section is available to curators.')}</p>
        : <p><Link href={root}>{t('Перейти к списку камер', 'Go to the chamber list')}</Link></p>}
    </>;
  }
  return chamberId === undefined ? <Chambers key={user.id} />
    : <ChamberDetails key={user.id + ':' + location.join('/')} {...{ chamberId, rackNo, placeId }} />;
}
