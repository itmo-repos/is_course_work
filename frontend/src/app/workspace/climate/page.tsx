'use client';

import Link from 'next/link';
import { PageHeader } from '@/components/page-header';
import { useApp } from '@/components/providers';
import { useApiData } from '@/lib/use-api-data';
import { EventTime } from '../event-time';
import { chamberPath, type ChamberClimate } from './climate-data';

function Chambers() {
  const { t } = useApp();
  const { data, failed, reload } = useApiData<ChamberClimate[]>(chamberPath);
  return <section className="workspace-panel">
    <div className="workspace-section-heading">
      <h2>{t('Камеры хранения', 'Storage chambers')}</h2>
      <button className="secondary" type="button" onClick={reload}>{t('Обновить', 'Refresh')}</button>
    </div>
    {failed ? <p role="alert">{t('Не удалось загрузить камеры.', 'Could not load chambers.')}</p>
      : !data ? <p role="status">{t('Загрузка камер…', 'Loading chambers…')}</p>
      : !data.length ? <p>{t('Камер пока нет.', 'No chambers yet.')}</p>
      : <table>
        <thead><tr>
          <th>{t('Камера', 'Chamber')}</th><th>{t('Климат-контроль', 'Climate control')}</th>
          <th>{t('Температура, °C', 'Temperature, °C')}</th><th>{t('Влажность, %', 'Humidity, %')}</th>
          <th>{t('Измерено', 'Measured')}</th>
        </tr></thead>
        <tbody>{data.map(chamber => <tr key={chamber.id}>
          <td><Link href={'/workspace/climate/' + chamber.id}>{chamber.code} — {chamber.name}</Link></td>
          <td>{chamber.climateControlled ? t('Включён', 'Enabled') : t('Выключен', 'Disabled')}</td>
          <td>{chamber.latestReading?.temperature ?? '—'}</td>
          <td>{chamber.latestReading?.humidity ?? '—'}</td>
          <td>{chamber.latestReading ? <EventTime value={chamber.latestReading.measuredAt} /> : '—'}</td>
        </tr>)}</tbody>
      </table>}
  </section>;
}

export default function ClimatePage() {
  const { t, user, authLoading } = useApp();
  return <>
    <PageHeader title={t('Климат', 'Climate')} />
    {authLoading ? <p role="status">{t('Загрузка…', 'Loading…')}</p>
      : !user ? <Link href="/login">{t('Войти', 'Sign in')}</Link>
      : user.roles.some(role => role === 'ENGINEER' || role === 'ADMIN' || role === 'CURATOR') ? <Chambers key={user.id} />
      : <p>{t('У вас нет доступа к разделу.', 'You do not have access to this section.')}</p>}
  </>;
}
