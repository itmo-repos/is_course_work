'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { PageHeader } from '@/components/page-header';
import { useApp } from '@/components/providers';
import { dateRange, dateRangeParams } from '@/lib/date-range';
import type { PageData } from '@/lib/types';
import { useApiData } from '@/lib/use-api-data';
import { EventTime } from '../event-time';
import { Pagination } from '../pagination';
import { reports, valueLabels, type Column } from './report-definitions';
import { ReportSelect } from './report-select';

type ReportId = keyof typeof reports;
type Row = Record<string, string | number | null>;
type ReportData = PageData<Row> & { generatedAt?: string };

function ReportCell({ row, column }: { row: Row; column: Column }) {
  const { t, lang } = useApp();
  const [field, , format] = column;
  const value = row[field];
  if (value == null || value === '') return '—';
  if (format === 'time' && typeof value === 'string') return <EventTime value={value} />;
  if (format === 'percent' && typeof value === 'number') return value.toLocaleString(lang) + ' %';
  const label = format === 'value-label' ? valueLabels[value] : undefined;
  if (label) return t(...label);
  if (format === 'batch') return <Link href={'/workspace/batches/' + row.batchId + '/history'}>{value}</Link>;
  if (format === 'details') return <details>
    <summary>{t('Показать', 'Show')}</summary><p className="report-details">{value}</p>
  </details>;
  return value;
}

function ReportResults({ id, query }: { id: ReportId; query: string }) {
  const { t } = useApp();
  const [page, setPage] = useState(0);
  const isAudit = id === 'audit';
  const definition = reports[id];
  const path = isAudit ? '/admin/audit' : '/admin/reports/' + id;
  const params = new URLSearchParams(query);
  params.set('size', '50');
  params.set('page', String(page));
  const result = useApiData<ReportData>(path + '?' + params);
  const { data } = result;

  if (result.failed) return <div role="alert">
    <p>{t('Не удалось загрузить данные. Проверьте фильтры или повторите запрос.',
      'Could not load data. Check the filters or try again.')}</p>
    <button className="secondary" type="button" onClick={result.reload}>{t('Повторить', 'Retry')}</button>
  </div>;
  if (!data) return <p role="status">{t('Загрузка…', 'Loading…')}</p>;

  return <>
    <div className="workspace-actions report-summary">
      <span>{t('Записей', 'Records')} {data.total}</span>
      {data.generatedAt && <span>{t('Сформирован', 'Generated')} <EventTime value={data.generatedAt} /></span>}
      {!isAudit && <a className="workspace-action secondary" href={'/api' + path + '.csv' + (query ? '?' + query : '')}>
        {t('Скачать CSV', 'Download CSV')}
      </a>}
    </div>
    {!data.items.length ? <p>{t('По заданным фильтрам записей нет.', 'No records match the filters.')}</p> : <>
      <div className="report-table">
        <table aria-label={t(...definition.title)}>
          <thead><tr>{definition.columns.map(([field, label]) =>
            <th key={field} scope="col">{t(label[0], label[1])}</th>)}</tr></thead>
          <tbody>{data.items.map((row, index) => <tr key={row.id ?? row.eventId ?? row.sessionId ?? row.readingId ?? 'row-' + index}>
            {definition.columns.map(column => <td key={column[0]}><ReportCell row={row} column={column} /></td>)}
          </tr>)}</tbody>
        </table>
      </div>
      <Pagination data={data} onChange={next => { setPage(next); result.reload(); }} />
    </>}
  </>;
}

function ReportPanel({ id }: { id: ReportId }) {
  const { t } = useApp();
  const { period, filters } = reports[id];
  const [dates] = useState(() => period === 'required' ? dateRange(30) : { from: '', to: '' });
  const [filter, setFilter] = useState(() => ({
    query: dates.from ? new URLSearchParams(dateRangeParams(dates.from, dates.to)).toString() : '',
    revision: 0,
  }));
  const [invalidPeriod, setInvalidPeriod] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const from = String(fields.get('from') ?? '');
    const to = String(fields.get('to') ?? '');
    if (Boolean(from) !== Boolean(to) || (from && from > to)) {
      setInvalidPeriod(true);
      return;
    }
    const params = new URLSearchParams(from && to ? dateRangeParams(from, to) : undefined);
    for (const [field] of filters) {
      const value = String(fields.get(field) ?? '').trim();
      if (value) params.set(field, value);
    }
    setInvalidPeriod(false);
    setFilter(current => ({ query: params.toString(), revision: current.revision + 1 }));
  }

  return <section className="workspace-panel">
    <h2>{t(...reports[id].title)}</h2>
    <form className="workspace-actions report-filters" onSubmit={submit}>
      {period !== 'none' && <>
        <label className="report-field">{t('С даты', 'From date')}
          <input type="date" name="from" defaultValue={dates.from} required={period === 'required'} /></label>
        <label className="report-field">{t('По дату', 'To date')}
          <input type="date" name="to" defaultValue={dates.to} required={period === 'required'} /></label>
      </>}
      {filters.map(([field, label, kind, maxLength]) =>
        kind === 'select' ? <ReportSelect key={field} field={field} label={t(...label)} activeDepositorsOnly={id === 'depositors'} />
          : <label key={field} className="report-field">{t(...label)}
            {kind === 'id' ? <input type="text" inputMode="numeric" name={field} pattern="[1-9][0-9]*" maxLength={19} />
              : <input name={field} maxLength={maxLength} />}
          </label>)}
      <button>{t('Применить фильтры', 'Apply filters')}</button>
    </form>
    {invalidPeriod && <p role="alert">{t('Укажите обе даты. Дата начала должна быть не позже даты окончания.',
      'Enter both dates. The start date must be on or before the end date.')}</p>}
    <ReportResults key={filter.revision} id={id} query={filter.query} />
  </section>;
}

export default function ReportsPage() {
  const { t, user, authLoading } = useApp();
  const [report, setReport] = useState<ReportId>('occupancy');
  return <>
    <PageHeader title={t('Отчёты и аудит', 'Reports and audit')} />
    {authLoading ? <p role="status">{t('Загрузка…', 'Loading…')}</p>
      : !user ? <Link href="/login">{t('Войти', 'Sign in')}</Link>
      : user.roles.includes('ADMIN') ? <>
        <div className="workspace-tabs" role="group" aria-label={t('Виды отчётов', 'Report types')}>
          {(Object.keys(reports) as ReportId[]).map(id => <button key={id} type="button"
            aria-pressed={report === id} onClick={() => setReport(id)}>{t(...reports[id].title)}</button>)}
        </div>
        <ReportPanel key={user.id + ':' + report} id={report} />
      </> : <p>{t('Раздел доступен только администратору.', 'Only administrators can access this section.')}</p>}
  </>;
}
