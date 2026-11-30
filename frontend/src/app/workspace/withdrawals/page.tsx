'use client';

import Link from 'next/link';
import { useState } from 'react';
import { PageHeader } from '@/components/page-header';
import { useApp } from '@/components/providers';
import { useApiData } from '@/lib/use-api-data';
import { RequestForm } from './request-form';
import { RequestDetails, RequestStatus, type Scope, type Withdrawal } from './request-details';

function Requests({ scope }: { scope: Scope }) {
  const { t } = useApp();
  const path = '/' + scope + '/withdrawal-requests';
  const { data, failed, reload } = useApiData<Withdrawal[]>(path);
  const [selected, setSelected] = useState<number>();
  const [pendingOnly, setPendingOnly] = useState(true);
  const pending = scope === 'admin' ? ['LEGAL_APPROVAL'] : ['SUBMITTED', 'CURATOR_REVIEW', 'APPROVED'];
  const rows = data?.filter(row => scope === 'depositors/me' || !pendingOnly || pending.includes(row.status));

  function updated(request: Withdrawal) {
    setSelected(request.id);
    reload();
  }

  return <>
    {scope === 'depositors/me' && <RequestForm onCreated={updated} />}
    <section className="workspace-panel">
      <h2>{t('Заявки на изъятие', 'Withdrawal requests')}</h2>
      <div className="workspace-actions">
        {scope !== 'depositors/me' && <label>
          <input type="checkbox" checked={pendingOnly} onChange={event => setPendingOnly(event.target.checked)} />
          {' '}{scope === 'curator' ? t('Только заявки в работе', 'Active requests only')
            : t('Только ожидающие решения', 'Pending decisions only')}
        </label>}
        <button className="secondary" onClick={reload}>{t('Обновить список', 'Refresh list')}</button>
      </div>
      {failed ? <p role="alert">{t('Не удалось загрузить заявки.', 'Could not load requests.')}</p>
        : !rows ? <p role="status">{t('Загрузка…', 'Loading…')}</p>
        : !rows.length ? <p>{t('Заявок нет.', 'No requests.')}</p>
        : <table>
          <thead><tr>
            <th>{t('Заявка', 'Request')}</th><th>{t('Партия', 'Batch')}</th>
            {scope !== 'depositors/me' && <th>{t('Депозитор', 'Depositor')}</th>}
            <th>{t('Желаемая дата', 'Desired date')}</th><th>{t('Статус', 'Status')}</th>
          </tr></thead>
          <tbody>{rows.map(row => <tr key={row.id}>
            <td><button className="secondary" type="button" aria-pressed={selected === row.id}
              onClick={() => setSelected(row.id)}>№ {row.id}</button></td>
            <td>{row.batchNumber}</td>
            {scope !== 'depositors/me' && <td>{row.depositorName}</td>}
            <td>{row.desiredDate}</td><td><RequestStatus status={row.status} /></td>
          </tr>)}</tbody>
        </table>}
    </section>
    {selected !== undefined && <RequestDetails key={selected} scope={scope} id={selected} onUpdated={updated} />}
  </>;
}

export default function Withdrawals() {
  const { t, user, authLoading } = useApp();
  const [staffScope, setStaffScope] = useState<'admin' | 'curator'>();
  const admin = user?.roles.includes('ADMIN');
  const curator = user?.roles.includes('CURATOR');
  const scope = user?.type === 'DEPOSITOR' ? 'depositors/me'
    : admin && curator ? staffScope ?? 'admin'
    : admin ? 'admin' : curator ? 'curator' : undefined;

  return <>
    <PageHeader title={t('Изъятия', 'Withdrawals')} />
    {authLoading ? <p role="status">{t('Загрузка…', 'Loading…')}</p>
      : !user ? <Link href="/login">{t('Войти', 'Sign in')}</Link>
      : !scope ? <p>{t('У вас нет доступа к разделу.', 'You do not have access to this section.')}</p>
      : <>
        {admin && curator && <div className="workspace-tabs" role="group" aria-label={t('Очередь заявок', 'Request queue')}>
          <button type="button" aria-pressed={scope === 'admin'} onClick={() => setStaffScope('admin')}>
            {t('Администратор', 'Administrator')}
          </button>
          <button type="button" aria-pressed={scope === 'curator'} onClick={() => setStaffScope('curator')}>
            {t('Куратор', 'Curator')}
          </button>
        </div>}
        <Requests key={user.id + ':' + scope} scope={scope} />
      </>}
  </>;
}
