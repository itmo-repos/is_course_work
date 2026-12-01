'use client';

import { useState, type FormEvent } from 'react';
import { useApp } from '@/components/providers';
import { api } from '@/lib/api.mjs';
import { useApiData } from '@/lib/use-api-data';
import { chamberLabel, dateInput, statusOf, type AccessChamber, type AccessEvent, type PageData } from './access-data';
import { Pagination } from '../pagination';

function EventTable({ events, chambers, details = false }: {
  events: AccessEvent[]; chambers: AccessChamber[]; details?: boolean;
}) {
  const { t, lang } = useApp();
  if (!events.length) return <p>{t('Событий нет.', 'No events.')}</p>;
  return <table>
    <thead><tr>
      <th>{t('Время', 'Time')}</th><th>{t('Пропуск', 'Pass')}</th>
      <th>{t('Владелец', 'Holder')}</th><th>{t('Камера', 'Chamber')}</th>
      <th>{t('Действие', 'Action')}</th>
      {details && <><th>{t('Зарегистрировал', 'Registered by')}</th><th>{t('Комментарий', 'Comment')}</th></>}
    </tr></thead>
    <tbody>{events.map(event => <tr key={event.id}>
      <td><time dateTime={event.occurredAt}>{new Date(event.occurredAt).toLocaleString(lang)}</time></td>
      <td>№ {event.passId}</td>
      <td>{event.employeeId === null ? t('Посетитель', 'Visitor') : t('Сотрудник № ', 'Employee #') + event.employeeId}</td>
      <td>{chamberLabel(chambers, event.chamberId)}</td>
      <td>{event.direction === 'IN' ? t('Вход', 'Entry') : t('Выход', 'Exit')}</td>
      {details && <><td>{event.registeredBy ?? '—'}</td><td>{event.comment || '—'}</td></>}
    </tr>)}</tbody>
  </table>;
}

function RecordAccess({ chambers, onRecorded }: {
  chambers: AccessChamber[]; onRecorded: (event: AccessEvent) => void;
}) {
  const { t } = useApp();
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; text: string }>();
  const active = chambers.filter(chamber => chamber.status === 'ACTIVE');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const passCode = String(fields.get('passCode') ?? '').trim();
    if (!/^[A-Za-z0-9_-]{43}$/.test(passCode)) {
      setNotice({ error: true, text: t('Проверьте код пропуска: должно быть 43 символа.',
        'Check the pass code: it must contain 43 characters.') });
      return;
    }
    setSaving(true);
    setNotice(undefined);
    try {
      const result: AccessEvent = await api.request('/security/access-events', {
        method: 'POST',
        body: JSON.stringify({
          passCode, chamberId: Number(fields.get('chamberId')), direction: fields.get('direction'),
          comment: String(fields.get('comment') ?? '').trim() || null,
        }),
      });
      const codeInput = form.elements.namedItem('passCode') as HTMLInputElement;
      codeInput.value = '';
      setNotice({ error: false, text: t('Проход зарегистрирован.', 'Access event recorded.') });
      onRecorded(result);
    } catch (error) {
      const status = statusOf(error);
      setNotice({ error: true, text: status === 404 ? t('Пропуск не найден.', 'Pass not found.')
        : status === 409
          ? t('Проход не разрешён. Проверьте срок и статус пропуска, камеру и владельца.',
            'Access denied. Check the pass validity and status, chamber and holder.')
          : t('Не удалось зарегистрировать проход. Проверьте журнал перед повторной попыткой.',
            'Could not record access. Check the journal before retrying.') });
    } finally {
      setSaving(false);
    }
  }

  return <section className="workspace-panel">
    <h2>{t('Регистрация прохода', 'Record access')}</h2>
    {!active.length ? <p>{t('Активных камер нет.', 'There are no active chambers.')}</p>
      : <form className="form" onSubmit={submit}>
        <label htmlFor="access-code">{t('Код пропуска', 'Pass code')}</label>
        <input id="access-code" name="passCode" type="password" autoComplete="off" spellCheck={false}
          required disabled={saving} aria-describedby="code-source" />
        <small id="code-source">{t('Вставьте код из QR или используйте сканер с клавиатурным вводом.',
          'Paste the QR payload or use a keyboard-input scanner.')}</small>
        <label htmlFor="access-chamber">{t('Камера', 'Chamber')}</label>
        <select id="access-chamber" name="chamberId" required disabled={saving} defaultValue="">
          <option value="">{t('Выберите камеру', 'Select a chamber')}</option>
          {active.map(chamber => <option key={chamber.id} value={chamber.id}>{chamberLabel(chambers, chamber.id)}</option>)}
        </select>
        <label htmlFor="access-direction">{t('Направление', 'Direction')}</label>
        <select id="access-direction" name="direction" required disabled={saving} defaultValue="">
          <option value="">{t('Выберите направление', 'Select a direction')}</option>
          <option value="IN">{t('Вход', 'Entry')}</option><option value="OUT">{t('Выход', 'Exit')}</option>
        </select>
        <label htmlFor="access-comment">{t('Комментарий', 'Comment')}</label>
        <textarea id="access-comment" name="comment" maxLength={5000} disabled={saving} />
        <button disabled={saving}>{t('Зарегистрировать проход', 'Record access')}</button>
      </form>}
    {notice && <p role={notice.error ? 'alert' : 'status'}>{notice.text}</p>}
  </section>;
}

function RecentEvents({ chambers, recent }: { chambers: AccessChamber[]; recent?: AccessEvent }) {
  const { t } = useApp();
  const [range, setRange] = useState(() => new URLSearchParams({
    from: new Date(Date.now() - 86400000).toISOString(), to: new Date().toISOString(), size: '10',
  }).toString());
  const log = useApiData<PageData<AccessEvent>>('/security/access-events?' + range);
  const rows = log.data?.items ?? [];
  const visible = recent && !rows.some(row => row.id === recent.id) ? [recent, ...rows].slice(0, 10) : rows;

  function refresh() {
    const next = new URLSearchParams(range);
    next.set('to', new Date().toISOString());
    next.set('from', new Date(Date.now() - 86400000).toISOString());
    setRange(next.toString());
    log.reload();
  }
  return <section className="workspace-panel">
    <div className="workspace-section-heading">
      <h2>{t('Последние события за 24 часа', 'Latest events in the last 24 hours')}</h2>
      <button className="secondary" onClick={refresh}>{t('Обновить', 'Refresh')}</button>
    </div>
    {log.failed && <p role="alert">{t('Не удалось загрузить события.', 'Could not load events.')}</p>}
    {!log.data && !log.failed && !recent && <p role="status">{t('Загрузка…', 'Loading…')}</p>}
    {(log.data || recent) && <EventTable events={visible} chambers={chambers} />}
  </section>;
}

export function SecurityDesk({ chambers }: { chambers: AccessChamber[] }) {
  const [recent, setRecent] = useState<AccessEvent>();
  return <>
    <RecordAccess chambers={chambers} onRecorded={setRecent} />
    <RecentEvents chambers={chambers} key={recent?.id ?? 0} recent={recent} />
  </>;
}

function JournalResults({ query, page, setPage, chambers }: {
  query: string; page: number; setPage: (page: number) => void; chambers: AccessChamber[];
}) {
  const { t } = useApp();
  const log = useApiData<PageData<AccessEvent>>('/security/access-events?' + query + '&page=' + page);
  return <section className="workspace-panel">
    {log.failed ? <div role="alert">
      <p>{t('Не удалось загрузить журнал.', 'Could not load the journal.')}</p>
      <button className="secondary" onClick={log.reload}>{t('Повторить', 'Retry')}</button>
    </div> : !log.data ? <p role="status">{t('Загрузка…', 'Loading…')}</p>
      : <>
        <EventTable events={log.data.items} chambers={chambers} details />
        <Pagination data={log.data} onChange={setPage} />
      </>}
  </section>;
}

export function AccessJournal({ chambers }: { chambers: AccessChamber[] }) {
  const { t } = useApp();
  const [initial] = useState(() => ({
    from: dateInput(new Date(Date.now() - 86400000), true), to: dateInput(new Date(Math.ceil(Date.now() / 1000) * 1000), true),
  }));
  const [query, setQuery] = useState(() => new URLSearchParams({
    from: new Date(initial.from).toISOString(), to: new Date(initial.to).toISOString(), size: '20',
  }).toString());
  const [page, setPage] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState('');

  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const from = new Date(String(fields.get('from')));
    const to = new Date(String(fields.get('to')));
    if (!Number.isFinite(+from) || !Number.isFinite(+to) || from > to) {
      setError(t('Проверьте границы периода.', 'Check the date range.'));
      return;
    }
    setError('');
    const params = new URLSearchParams({ from: from.toISOString(), to: to.toISOString(), size: '20' });
    for (const field of ['employeeId', 'passId', 'chamberId']) {
      const value = fields.get(field);
      if (value) params.set(field, String(value));
    }
    setPage(0);
    setQuery(params.toString());
    setAttempt(value => value + 1);
  }

  return <>
    <section className="workspace-panel">
      <h2>{t('Журнал доступа', 'Access journal')}</h2>
      <form className="form" onSubmit={filter}>
        <label htmlFor="journal-from">{t('С', 'From')}</label>
        <input id="journal-from" name="from" type="datetime-local" step={1} required defaultValue={initial.from} />
        <label htmlFor="journal-to">{t('По', 'To')}</label>
        <input id="journal-to" name="to" type="datetime-local" step={1} required defaultValue={initial.to} />
        <label htmlFor="journal-pass">{t('Номер пропуска', 'Pass number')}</label>
        <input id="journal-pass" name="passId" type="number" min={1} step={1} />
        <label htmlFor="journal-employee">{t('Номер сотрудника', 'Employee number')}</label>
        <input id="journal-employee" name="employeeId" type="number" min={1} step={1} />
        <label htmlFor="journal-chamber">{t('Камера', 'Chamber')}</label>
        <select id="journal-chamber" name="chamberId">
          <option value="">{t('Все камеры', 'All chambers')}</option>
          {chambers.map(chamber => <option key={chamber.id} value={chamber.id}>{chamberLabel(chambers, chamber.id)}</option>)}
        </select>
        {error && <p role="alert">{error}</p>}
        <button>{t('Применить фильтры', 'Apply filters')}</button>
      </form>
    </section>
    <JournalResults key={attempt + ':' + page} query={query} page={page} setPage={setPage} chambers={chambers} />
  </>;
}
