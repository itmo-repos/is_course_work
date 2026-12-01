import { useState, type FormEvent } from 'react';
import { useApp } from '@/components/providers';
import { dateRange, dateRangeParams } from '@/lib/date-range';
import type { PageData } from '@/lib/types';
import { useApiData } from '@/lib/use-api-data';
import { EventTime } from '../../event-time';
import { Pagination } from '../../pagination';
import type { Reading } from '../climate-data';

function readingsQuery(from: string, to: string) {
  return new URLSearchParams(dateRangeParams(from, to)).toString();
}

function Readings({ path, query }: { path: string; query: string }) {
  const { t } = useApp();
  const [page, setPage] = useState(0);
  const { data, failed, reload } = useApiData<PageData<Reading>>(path + '?' + query + '&size=50&page=' + page);
  return <>
    {failed ? <div role="alert">
      <p>{t('Не удалось загрузить показания.', 'Could not load readings.')}</p>
      <button className="secondary" type="button" onClick={reload}>{t('Повторить', 'Retry')}</button>
    </div> : !data ? <p role="status">{t('Загрузка показаний…', 'Loading readings…')}</p>
      : !data.items.length ? <p>{t('За этот период показаний нет.', 'No readings in this period.')}</p>
      : <>
        <table>
          <thead><tr>
            <th>{t('Дата и время', 'Date and time')}</th>
            <th>{t('Температура, °C', 'Temperature, °C')}</th>
            <th>{t('Влажность, %', 'Humidity, %')}</th>
          </tr></thead>
          <tbody>{data.items.map(reading => <tr key={reading.id}>
            <td><EventTime value={reading.measuredAt} /></td><td>{reading.temperature}</td><td>{reading.humidity}</td>
          </tr>)}</tbody>
        </table>
        <Pagination data={data} onChange={next => { setPage(next); reload(); }} />
      </>}
  </>;
}

export function ReadingHistory({ chamberUrl }: { chamberUrl: string }) {
  const { t } = useApp();
  const [dates] = useState(() => dateRange(7));
  const [filter, setFilter] = useState(() => ({ query: readingsQuery(dates.from, dates.to), revision: 0 }));
  const [invalid, setInvalid] = useState(false);

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = new FormData(event.currentTarget);
    const from = String(input.get('from'));
    const to = String(input.get('to'));
    setInvalid(from > to);
    if (from <= to) setFilter(current => ({ query: readingsQuery(from, to), revision: current.revision + 1 }));
  }

  return <section className="workspace-panel">
    <h2>{t('История показаний', 'Reading history')}</h2>
    <form className="workspace-actions climate-filter" onSubmit={apply}>
      <label>{t('С даты', 'From date')} <input name="from" type="date" defaultValue={dates.from} required /></label>
      <label>{t('По дату', 'To date')} <input name="to" type="date" defaultValue={dates.to} required /></label>
      <button className="secondary">{t('Показать', 'Show')}</button>
      <a className="workspace-action secondary" href={'/api' + chamberUrl + '/readings.csv?' + filter.query}>
        {t('Скачать CSV', 'Download CSV')}
      </a>
    </form>
    {invalid && <p role="alert">{t('Дата начала должна быть не позже даты окончания.', 'The start date must be on or before the end date.')}</p>}
    <Readings key={filter.revision} path={chamberUrl + '/readings'} query={filter.query} />
  </section>;
}
