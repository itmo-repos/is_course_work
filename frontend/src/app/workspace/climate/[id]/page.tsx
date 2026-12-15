'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { PageHeader } from '@/components/page-header';
import { useApp } from '@/components/providers';
import { useApiData } from '@/lib/use-api-data';
import { EventTime } from '../../event-time';
import { chamberPath, type ChamberClimate } from '../climate-data';
import { ChamberSettings } from './chamber-settings';
import { GatewayKeys } from './gateway-keys';
import { ReadingHistory } from './reading-history';

function outside(value: number, min: number | null, max: number | null) {
  return min !== null && max !== null && (value < min || value > max);
}

function CurrentReading({ chamber }: { chamber: ChamberClimate }) {
  const { t } = useApp();
  const reading = chamber.latestReading;
  const temperatureAlert = reading && chamber.climateControlled &&
    outside(reading.temperature, chamber.minTemperature, chamber.maxTemperature);
  const humidityAlert = reading && chamber.climateControlled &&
    outside(reading.humidity, chamber.minHumidity, chamber.maxHumidity);

  return <section className="workspace-panel">
    <h2>{t('Последнее измерение', 'Latest reading')}</h2>
    <dl className="workspace-facts climate-facts">
      <div><dt>{t('Климат-контроль', 'Climate control')}</dt>
        <dd>{chamber.climateControlled ? t('Включён', 'Enabled') : t('Выключен', 'Disabled')}</dd></div>
      <div><dt>{t('Температура', 'Temperature')}</dt>
        <dd>{reading ? reading.temperature + ' °C' : '—'}</dd>
        {chamber.minTemperature !== null && chamber.maxTemperature !== null &&
          <dd className="climate-bound">{t('Границы', 'Bounds')} {chamber.minTemperature}…{chamber.maxTemperature} °C</dd>}
        {temperatureAlert && <dd className="workspace-status climate-alert">{t('Вне текущих границ', 'Outside current bounds')}</dd>}
      </div>
      <div><dt>{t('Влажность', 'Humidity')}</dt>
        <dd>{reading ? reading.humidity + ' %' : '—'}</dd>
        {chamber.minHumidity !== null && chamber.maxHumidity !== null &&
          <dd className="climate-bound">{t('Границы', 'Bounds')} {chamber.minHumidity}…{chamber.maxHumidity} %</dd>}
        {humidityAlert && <dd className="workspace-status climate-alert">{t('Вне текущих границ', 'Outside current bounds')}</dd>}
      </div>
      <div><dt>{t('Измерено', 'Measured')}</dt>
        <dd>{reading ? <EventTime value={reading.measuredAt} /> : t('Показаний пока нет', 'No readings yet')}</dd></div>
    </dl>
  </section>;
}

function ChamberDetails({ id, admin }: { id: string; admin: boolean }) {
  const { t } = useApp();
  const path = chamberPath + '/' + encodeURIComponent(id);
  const { data, setData, reload, failed } = useApiData<ChamberClimate>(path);
  return <>
    <p className="workspace-crumb"><Link href="/workspace/climate">{t('Климат', 'Climate')}</Link></p>
    <PageHeader title={data ? data.code + ' — ' + data.name : t('Климат камеры', 'Chamber climate')} />
    {failed ? <div role="alert">
      <p>{t('Не удалось загрузить камеру.', 'Could not load chamber.')}</p>
      <button className="secondary" type="button" onClick={reload}>{t('Повторить', 'Retry')}</button>
    </div> : !data ? <p role="status">{t('Загрузка камеры…', 'Loading chamber…')}</p>
      : <>
        <div className="workspace-actions">
          <span className="workspace-status" data-status={data.status}>{data.status === 'ACTIVE'
            ? t('Камера активна', 'Active chamber') : t('Камера законсервирована', 'Mothballed chamber')}</span>
          <button type="button" className="secondary" onClick={reload}>{t('Обновить камеру', 'Refresh chamber')}</button>
        </div>
        <CurrentReading chamber={data} />
        <ReadingHistory chamberUrl={path} />
        {admin && <>
          <ChamberSettings chamber={data} onSaved={setData} />
          <GatewayKeys chamberId={data.id} />
        </>}
      </>}
  </>;
}

export default function ChamberClimatePage() {
  const { id } = useParams<{ id: string }>();
  const { user, authLoading, t } = useApp();
  const admin = user?.roles.includes('ADMIN') ?? false;
  if (user && (admin || user.roles.includes('ENGINEER') || user.roles.includes('CURATOR'))) {
    return <ChamberDetails key={user.id + ':' + id} id={id} admin={admin} />;
  }
  return <>
    <PageHeader title={t('Климат камеры', 'Chamber climate')} />
    {authLoading ? <p role="status">{t('Загрузка…', 'Loading…')}</p>
      : !user ? <Link href="/login">{t('Войти', 'Sign in')}</Link>
      : <p>{t('У вас нет доступа к разделу.', 'You do not have access to this section.')}</p>}
  </>;
}
