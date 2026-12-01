'use client';

import { useState, type FormEvent } from 'react';
import { useApp } from '@/components/providers';
import { api } from '@/lib/api.mjs';
import { useApiData } from '@/lib/use-api-data';
import { chamberLabel, dateInput, statusOf, type AccessChamber, type IssuedPass, type PageData, type Pass } from './access-data';
import { Pagination } from '../pagination';

const labels: Record<Pass['status'], [string, string]> = {
  ACTIVE: ['Активен', 'Active'], EXPIRED: ['Истёк', 'Expired'], REVOKED: ['Отозван', 'Revoked'],
};

function PassStatus({ pass }: { pass: Pass }) {
  const { t } = useApp();
  const [now] = useState(Date.now);
  const future = pass.status === 'ACTIVE' && new Date(pass.validFrom).getTime() > now;
  return <span className="workspace-status" data-status={pass.status}>{future
    ? t('Ещё не действует', 'Not yet valid') : t(...labels[pass.status])}</span>;
}

function IssueForm({ chambers, onIssued }: { chambers: AccessChamber[]; onIssued: (pass: Pass) => void }) {
  const { t } = useApp();
  const [defaults] = useState(() => ({ from: dateInput(new Date()), to: dateInput(new Date(Date.now() + 3600000)) }));
  const [saving, setSaving] = useState(false);
  const [issued, setIssued] = useState<IssuedPass>();
  const [error, setError] = useState('');
  const active = chambers.filter(chamber => chamber.status === 'ACTIVE');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || issued) return;
    const fields = new FormData(event.currentTarget);
    const from = new Date(String(fields.get('validFrom')));
    const to = new Date(String(fields.get('validTo')));
    const chamberIds = fields.getAll('chamberIds').map(Number);
    const employeeId = fields.get('employeeId');
    if (!chamberIds.length || chamberIds.length > 100) {
      setError(t('Выберите от одной до 100 камер.', 'Select between one and 100 chambers.'));
      return;
    }
    if (!Number.isFinite(+from) || !Number.isFinite(+to) || to <= from || +to <= Date.now()) {
      setError(t('Конец действия должен быть позже начала и текущего времени.',
        'The expiry must be after the start and the current time.'));
      return;
    }
    setSaving(true);
    setError('');
    try {
      const result: IssuedPass = await api.request('/security/passes', {
        method: 'POST',
        body: JSON.stringify({
          employeeId: employeeId ? Number(employeeId) : null, chamberIds,
          validFrom: from.toISOString(), validTo: to.toISOString(),
          comment: String(fields.get('comment') ?? '').trim() || null,
        }),
      });
      setIssued(result);
      onIssued(result.pass);
    } catch (failure) {
      const status = statusOf(failure);
      setError(status === 404 ? t('Сотрудник или камера не найдены.', 'Employee or chamber not found.')
        : status === 409 ? t('Проверьте, что выбранные камеры активны.', 'Check that the selected chambers are active.')
        : t('Не удалось выпустить пропуск. Проверьте список перед повторной попыткой.',
          'Could not issue the pass. Check the list before retrying.'));
    } finally {
      setSaving(false);
    }
  }

  return <section className="workspace-panel">
    <h2>{t('Выпуск пропуска', 'Issue a pass')}</h2>
    {issued ? <>
      <p role="status">{t('Выпущен пропуск', 'Pass issued')} № {issued.pass.id}.</p>
      <p>{t('Скачайте QR или скопируйте код сейчас. Они доступны только при выпуске.',
        'Download the QR or copy the code now. They are only available when the pass is issued.')}</p>
      <div className="form">
        <label htmlFor="issued-code">{t('Код пропуска', 'Pass code')}</label>
        <input id="issued-code" value={issued.code} readOnly onFocus={event => event.currentTarget.select()} />
      </div>
      <div className="workspace-actions">
        <a className="workspace-action" download={`pass-${issued.pass.id}.svg`}
          href={'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(issued.qrSvg)}>
          {t('Скачать QR', 'Download QR')}
        </a>
        <button className="secondary" onClick={() => setIssued(undefined)}>{t('Закрыть код', 'Close the code')}</button>
      </div>
    </> : !active.length ? <p>{t('Активных камер нет.', 'There are no active chambers.')}</p>
      : <form className="form" onSubmit={submit}>
        <label htmlFor="issue-employee">{t('Номер сотрудника', 'Employee number')}</label>
        <input id="issue-employee" name="employeeId" type="number" step={1} min={1} disabled={saving}
          aria-describedby="issue-holder" />
        <small id="issue-holder">{t('Оставьте пустым для пропуска посетителя.', 'Leave blank for a visitor pass.')}</small>
        <label htmlFor="issue-from">{t('Действует с', 'Valid from')}</label>
        <input id="issue-from" name="validFrom" type="datetime-local" required defaultValue={defaults.from} disabled={saving} />
        <label htmlFor="issue-to">{t('Действует до', 'Valid until')}</label>
        <input id="issue-to" name="validTo" type="datetime-local" required defaultValue={defaults.to} disabled={saving} />
        <fieldset disabled={saving}>
          <legend>{t('Разрешённые камеры', 'Allowed chambers')}</legend>
          {active.map(chamber => <div key={chamber.id}><label>
            <input type="checkbox" name="chamberIds" value={chamber.id} /> {chamberLabel(chambers, chamber.id)}
          </label></div>)}
        </fieldset>
        <label htmlFor="issue-comment">{t('Комментарий', 'Comment')}</label>
        <textarea id="issue-comment" name="comment" maxLength={5000} disabled={saving} />
        {error && <p role="alert">{error}</p>}
        <button disabled={saving}>{t('Выпустить пропуск', 'Issue pass')}</button>
      </form>}
  </section>;
}

function PassDetails({ id, chambers, onRevoked }: { id: number; chambers: AccessChamber[]; onRevoked: () => void }) {
  const { t, lang } = useApp();
  const path = '/security/passes/' + id;
  const { data, setData, reload, failed } = useApiData<Pass>(path);
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function revoke() {
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      setData(await api.request(path + '/revoke', { method: 'POST' }));
      setConfirming(false);
      onRevoked();
    } catch (failure) {
      setError(statusOf(failure) === 409 ? t('Пропуск уже недействителен. Обновите карточку.',
        'The pass is no longer active. Refresh the details.')
        : t('Не удалось отозвать пропуск.', 'Could not revoke the pass.'));
    } finally {
      setSaving(false);
    }
  }

  return <section className="workspace-panel">
    <div className="workspace-section-heading">
      <h2>{t('Пропуск', 'Pass')} № {id}</h2>
      <button className="secondary" disabled={saving} onClick={reload}>{t('Обновить карточку', 'Refresh details')}</button>
    </div>
    {failed ? <p role="alert">{t('Не удалось загрузить пропуск.', 'Could not load the pass.')}</p>
      : !data ? <p role="status">{t('Загрузка…', 'Loading…')}</p> : <>
        <dl className="workspace-facts">
          <div><dt>{t('Статус', 'Status')}</dt><dd><PassStatus pass={data} /></dd></div>
          <div><dt>{t('Владелец', 'Holder')}</dt><dd>{data.employeeId === null
            ? t('Посетитель', 'Visitor') : t('Сотрудник № ', 'Employee #') + data.employeeId}</dd></div>
          <div><dt>{t('Выдал сотрудник', 'Issued by employee')}</dt><dd>№ {data.issuedBy}</dd></div>
          <div><dt>{t('Камеры', 'Chambers')}</dt><dd>{data.chamberIds.map(id => chamberLabel(chambers, id)).join(', ')}</dd></div>
          <div><dt>{t('Срок действия', 'Validity')}</dt><dd>{new Date(data.validFrom).toLocaleString(lang)}
            {' — '}{new Date(data.validTo).toLocaleString(lang)}</dd></div>
          {data.intakeSessionId !== null && <div><dt>{t('Сессия приёма', 'Intake session')}</dt><dd>№ {data.intakeSessionId}</dd></div>}
          {data.comment && <div><dt>{t('Комментарий', 'Comment')}</dt><dd>{data.comment}</dd></div>}
          {data.revokedAt && <div><dt>{t('Отозван', 'Revoked')}</dt>
            <dd>{new Date(data.revokedAt).toLocaleString(lang)}
              {data.revokedBy !== null && ' · ' + t('Сотрудник № ', 'Employee #') + data.revokedBy}</dd></div>}
        </dl>
        {data.status === 'ACTIVE' && (confirming ? <div className="workspace-actions">
          <button disabled={saving} onClick={revoke}>{t('Подтвердить отзыв', 'Confirm revocation')}</button>
          <button className="secondary" disabled={saving} onClick={() => setConfirming(false)}>{t('Отмена', 'Cancel')}</button>
        </div> : <button className="secondary" onClick={() => setConfirming(true)}>{t('Отозвать пропуск', 'Revoke pass')}</button>)}
        {error && <p role="alert">{error}</p>}
      </>}
  </section>;
}

function PassList({ page, setPage, selected, select }: {
  page: number; setPage: (page: number) => void; selected?: number; select: (id: number) => void;
}) {
  const { t, lang } = useApp();
  const list = useApiData<PageData<Pass>>('/security/passes?size=20&page=' + page);
  return <section className="workspace-panel">
    <div className="workspace-section-heading">
      <h2>{t('Пропуска', 'Passes')}</h2>
      <button className="secondary" onClick={list.reload}>{t('Обновить список', 'Refresh list')}</button>
    </div>
    {list.failed ? <p role="alert">{t('Не удалось загрузить пропуска.', 'Could not load passes.')}</p>
      : !list.data ? <p role="status">{t('Загрузка…', 'Loading…')}</p>
      : !list.data.items.length ? <p>{t('Пропусков нет.', 'No passes.')}</p> : <>
        <table>
          <thead><tr><th>{t('Номер', 'Number')}</th><th>{t('Владелец', 'Holder')}</th>
            <th>{t('Действует до', 'Valid until')}</th><th>{t('Статус', 'Status')}</th></tr></thead>
          <tbody>{list.data.items.map(pass => <tr key={pass.id}>
            <td><button className="secondary" aria-pressed={selected === pass.id} onClick={() => select(pass.id)}>№ {pass.id}</button></td>
            <td>{pass.employeeId === null ? t('Посетитель', 'Visitor') : t('Сотрудник № ', 'Employee #') + pass.employeeId}</td>
            <td>{new Date(pass.validTo).toLocaleString(lang)}</td><td><PassStatus pass={pass} /></td>
          </tr>)}</tbody>
        </table>
        <Pagination data={list.data} onChange={setPage} />
      </>}
  </section>;
}

export function Passes({ chambers }: { chambers: AccessChamber[] }) {
  const [page, setPage] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState<number>();
  const reload = () => setAttempt(value => value + 1);

  return <>
    <IssueForm chambers={chambers} onIssued={pass => {
      setPage(0);
      setSelected(pass.id);
      reload();
    }} />
    <PassList key={page + ':' + attempt} page={page} setPage={setPage} selected={selected} select={setSelected} />
    {selected !== undefined && <PassDetails key={selected} id={selected} chambers={chambers} onRevoked={reload} />}
  </>;
}
