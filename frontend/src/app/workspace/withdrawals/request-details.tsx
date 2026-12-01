'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { useApp } from '@/components/providers';
import { ApiError, api } from '@/lib/api.mjs';
import type { StoredBox } from '@/lib/types';
import { useApiData } from '@/lib/use-api-data';
import { BoxStatus, PlaceLabel } from '../batches/box-storage';
import { SessionDateForm, type SessionSummary, sessionStatusLabels } from './session-date-form';

const labels = {
  SUBMITTED: ['Подана', 'Submitted'],
  CURATOR_REVIEW: ['На проверке у куратора', 'Under curator review'],
  LEGAL_APPROVAL: ['На утверждении у администратора', 'Awaiting administrator approval'],
  APPROVED: ['Одобрена', 'Approved'],
  REJECTED: ['Отклонена', 'Rejected'],
  FULFILLED: ['Выполнена', 'Fulfilled'],
} satisfies Record<string, [string, string]>;

export type Withdrawal = {
  id: number;
  batchId: number;
  batchNumber: string;
  depositorName: string;
  status: keyof typeof labels;
  desiredDate: string;
  session: SessionSummary | null;
  submittedAt: string;
  curatorDecisionAt: string | null;
  adminDecisionAt: string | null;
  reason: string;
  rejectionReason: string | null;
  boxes: Pick<StoredBox, 'id' | 'seqNo' | 'barcode' | 'status' | 'storagePlace'>[];
};

export type Scope = 'depositors/me' | 'curator' | 'admin';

export function RequestStatus({ status }: { status: Withdrawal['status'] }) {
  const { t } = useApp();
  return <span className="workspace-status" data-status={status}>{t(...labels[status])}</span>;
}

function Decision({ scope, request, path, onUpdated }: {
  scope: Scope; request: Withdrawal; path: string; onUpdated: (request: Withdrawal) => void;
}) {
  const { t } = useApp();
  const [saving, setSaving] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [error, setError] = useState('');
  const canReview = scope === 'curator' && request.status === 'SUBMITTED';
  const canDecide = (scope === 'curator' && request.status === 'CURATOR_REVIEW') ||
    (scope === 'admin' && request.status === 'LEGAL_APPROVAL');

  if (!canReview && !canDecide) return null;

  async function act(action: 'review' | 'approve' | 'reject', reason?: string) {
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      onUpdated(await api.request(path + '/' + action, {
        method: 'POST',
        body: reason ? JSON.stringify({ reason }) : undefined,
      }));
    } catch (failure) {
      setError(failure instanceof ApiError && failure.status === 409
        ? t('Статус заявки или коробок изменился. Обновите карточку.',
          'The request or box status has changed. Refresh request details.')
        : t('Не удалось сохранить решение.', 'Could not save the decision.'));
    } finally {
      setSaving(false);
    }
  }

  function reject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = String(new FormData(event.currentTarget).get('reason') ?? '').trim();
    if (reason) void act('reject', reason);
  }

  return <>
    <div className="workspace-actions">
      {canReview && <button disabled={saving} onClick={() => act('review')}>
        {t('Начать проверку', 'Start review')}
      </button>}
      {canDecide && !rejecting && <>
        <button disabled={saving} onClick={() => act('approve')}>
          {scope === 'curator' ? t('Передать на утверждение', 'Forward for approval') : t('Одобрить', 'Approve')}
        </button>
        <button className="secondary" disabled={saving} onClick={() => setRejecting(true)}>
          {t('Отклонить', 'Reject')}
        </button>
      </>}
    </div>
    {rejecting && <form className="form" onSubmit={reject}>
      <label htmlFor="withdrawal-rejection">{t('Причина отклонения', 'Reason for rejection')}</label>
      <textarea id="withdrawal-rejection" name="reason" maxLength={2000} required disabled={saving}
        onChange={event => event.currentTarget.setCustomValidity(
          event.currentTarget.value.trim() ? '' : t('Укажите причину.', 'Enter a reason.'))} />
      <div className="workspace-actions">
        <button disabled={saving}>{t('Подтвердить отказ', 'Confirm rejection')}</button>
        <button type="button" className="secondary" disabled={saving} onClick={() => setRejecting(false)}>
          {t('Отмена', 'Cancel')}
        </button>
      </div>
    </form>}
    {error && <p role="alert">{error}</p>}
  </>;
}

export function RequestDetails({ scope, id, onUpdated }: {
  scope: Scope; id: number; onUpdated: (request: Withdrawal) => void;
}) {
  const { t } = useApp();
  const path = '/' + scope + '/withdrawal-requests/' + id;
  const { data, setData, failed, reload } = useApiData<Withdrawal>(path);

  function updated(request: Withdrawal) {
    setData(request);
    onUpdated(request);
  }

  return <section className="workspace-panel" aria-label={t('Карточка заявки', 'Request details')}>
    <div className="workspace-section-heading">
      <h2>{t('Заявка', 'Request')} № {id}</h2>
      <button className="secondary" onClick={reload}>{t('Обновить карточку', 'Refresh request details')}</button>
    </div>
    {failed ? <p role="alert">{t('Не удалось загрузить заявку.', 'Could not load the request.')}</p>
      : !data ? <p role="status">{t('Загрузка…', 'Loading…')}</p>
      : <>
        <dl className="workspace-facts">
          <div><dt>{t('Партия', 'Batch')}</dt><dd>
            <Link href={'/workspace/batches/' + data.batchId + (scope === 'depositors/me' ? '' : '/history')}>{data.batchNumber}</Link>
          </dd></div>
          <div><dt>{t('Депозитор', 'Depositor')}</dt><dd>{data.depositorName}</dd></div>
          <div><dt>{t('Статус', 'Status')}</dt><dd><RequestStatus status={data.status} /></dd></div>
          <div><dt>{t('Желаемая дата', 'Desired date')}</dt><dd>{data.desiredDate}</dd></div>
          <div><dt>{t('Причина изъятия', 'Reason for withdrawal')}</dt><dd>{data.reason}</dd></div>
          {data.rejectionReason && <div>
            <dt>{t('Причина отклонения', 'Reason for rejection')}</dt><dd>{data.rejectionReason}</dd>
          </div>}
        </dl>
        <h3>{t('Коробки', 'Boxes')}</h3>
        <ul>{data.boxes.map(box => <li key={box.id}>
          № {box.seqNo}{box.barcode && ' · ' + box.barcode}{' '}<BoxStatus status={box.status} />
          {box.storagePlace && <> · <PlaceLabel place={box.storagePlace} /></>}
        </li>)}</ul>
        {data.session && <p>
          {t('Сессия выдачи', 'Handover session')} · {data.session.plannedDate} · {t(...sessionStatusLabels[data.session.status])}
          {scope === 'curator' && <> · <Link href={`/workspace/withdrawals/sessions/${data.session.id}`}>
            {t('Открыть сессию', 'Open session')}
          </Link></>}
        </p>}
        {scope === 'curator' && data.status === 'APPROVED' && !data.session &&
          <SessionDateForm date={data.desiredDate} path={path + '/sessions'} onSaved={reload} />}
        <Decision key={data.status} request={data} scope={scope} path={path} onUpdated={updated} />
      </>}
  </section>;
}
