'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { PageHeader } from '@/components/page-header';
import { useApp } from '@/components/providers';
import { ApiError, api } from '@/lib/api.mjs';
import { useApiData } from '@/lib/use-api-data';
import type { ChamberMap, StoragePlace } from '@/lib/types';
import { BoxStatus, PlaceLabel } from '../../../batches/box-storage';
import { RackMap } from '../../../intake/storage-map';
import { RequestStatus, type Withdrawal } from '../../request-details';
import { SessionDateForm, type SessionSummary, localToday, sessionStatusLabels } from '../../session-date-form';

type Session = SessionSummary & {
  requestId: number;
  curatorId: number;
  requestStatus: Withdrawal['status'];
  boxes: (Withdrawal['boxes'][number] & { withdrawnAt: string | null })[];
};

function placeHref(place: StoragePlace) {
  return `/workspace/storage/${place.chamberId}/${place.rackNo}/${place.id}`;
}

function RackLocation({ place }: { place: StoragePlace }) {
  const { t } = useApp();
  const map = useApiData<ChamberMap>(`/curator/chambers/${place.chamberId}/places`);
  const places = map.data?.places.filter(item => item.rackNo === place.rackNo);
  return <section className="workspace-panel">
    <h2>{t('Расположение коробки', 'Box location')}</h2>
    <p><Link href={placeHref(place)}><PlaceLabel place={place} /></Link></p>
    {map.failed ? <div role="alert">
      <p>{t('Не удалось загрузить схему.', 'Could not load the rack layout.')}</p>
      <button className="secondary" onClick={map.reload}>{t('Повторить', 'Retry')}</button>
    </div> : !places ? <p role="status">{t('Загрузка…', 'Loading…')}</p>
      : !places.length ? <p>{t('Стеллаж не найден.', 'Rack not found.')}</p>
      : <RackMap places={places} selected={places.find(item => item.id === place.id)}
        placeHref={id => placeHref({ ...place, id })} />}
  </section>;
}

function Milestones({ requestId, completedAt }: { requestId: number; completedAt: string | null }) {
  const { t, lang } = useApp();
  const request = useApiData<Withdrawal>(`/curator/withdrawal-requests/${requestId}`);
  const entries = [
    [request.data?.submittedAt, t('Заявка подана', 'Request submitted')],
    [request.data?.curatorDecisionAt, t('Куратор передал заявку на утверждение', 'Curator forwarded for approval')],
    [request.data?.adminDecisionAt, t('Администратор одобрил заявку', 'Administrator approved the request')],
    [completedAt, t('Выдача завершена', 'Handover completed')],
  ];
  return <section className="workspace-panel">
    <h2>{t('Этапы подготовки и выдачи', 'Preparation and handover milestones')}</h2>
    {request.failed ? <div role="alert">
      <p>{t('Не удалось загрузить данные заявки.', 'Could not load request details.')}</p>
      <button className="secondary" onClick={request.reload}>{t('Повторить', 'Retry')}</button>
    </div> : !request.data ? <p role="status">{t('Загрузка…', 'Loading…')}</p>
      : <ol>{entries.map(([date, label]) => date && <li key={label}>
        <time dateTime={date}>{new Date(date).toLocaleString(lang)}</time> · {label}
      </li>)}</ol>}
  </section>;
}

function SessionDetails({ session, path, onChanged }: {
  session: Session; path: string; onChanged: () => void;
}) {
  const { t } = useApp();
  const [selectedId, setSelectedId] = useState<number>();
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const selected = session.boxes.find(box => box.id === selectedId) ??
    session.boxes.find(box => box.storagePlace);
  const canEdit = session.status === 'PLANNED' && session.requestStatus === 'APPROVED';
  const dateReached = session.plannedDate <= localToday();
  const ready = session.boxes.length > 0 && session.boxes.every(box => box.status === 'PLACED' && box.storagePlace);

  async function complete() {
    if (!canEdit || !dateReached || !ready || saving) return;
    setSaving(true);
    setError('');
    try {
      await api.request(path + '/complete', { method: 'POST' });
      onChanged();
    } catch (failure) {
      setError(failure instanceof ApiError && failure.status === 409
        ? t('Сервер отклонил выдачу. Обновите сессию и проверьте дату, статус заявки и коробок.',
          'The server rejected the handover. Refresh the session and check its date, request and boxes.')
        : t('Не удалось завершить выдачу.', 'Could not complete the handover.'));
    } finally {
      setSaving(false);
    }
  }

  return <>
    <section className="workspace-panel">
      <h2>{t('Коробки к выдаче', 'Handover boxes')}</h2>
      <table>
        <thead><tr>
          <th>{t('Коробка', 'Box')}</th><th>{t('Место хранения', 'Storage place')}</th><th>{t('Статус', 'Status')}</th>
        </tr></thead>
        <tbody>{session.boxes.map(box => <tr key={box.id}>
          <td>{box.barcode ?? ('№ ' + box.seqNo)}</td>
          <td>{box.storagePlace ? <button className="secondary" aria-pressed={selected?.id === box.id}
            onClick={() => setSelectedId(box.id)}><PlaceLabel place={box.storagePlace} /></button> : '—'}</td>
          <td><BoxStatus status={box.status} /> {box.withdrawnAt &&
            <time dateTime={box.withdrawnAt}>{new Date(box.withdrawnAt).toLocaleString()}</time>}</td>
        </tr>)}</tbody>
      </table>
    </section>
    {selected?.storagePlace && <RackLocation key={selected.storagePlace.chamberId + ':' + selected.storagePlace.id}
      place={selected.storagePlace} />}
    <section className="workspace-panel">
      <h2>{t('Параметры сессии', 'Session details')}</h2>
      <dl className="workspace-facts">
        <div><dt>{t('Заявка', 'Request')}</dt><dd>№ {session.requestId} · <RequestStatus status={session.requestStatus} /></dd></div>
        <div><dt>{t('Куратор', 'Curator')}</dt><dd>№ {session.curatorId}</dd></div>
        <div><dt>{t('Дата выдачи', 'Handover date')}</dt><dd>{session.plannedDate}</dd></div>
        <div><dt>{t('Статус сессии', 'Session status')}</dt><dd>{t(...sessionStatusLabels[session.status])}</dd></div>
      </dl>
      {canEdit && <>
        {!confirming && <SessionDateForm date={session.plannedDate} path={path} rescheduling onSaved={onChanged} />}
        {!dateReached && <p>{t('Завершить выдачу можно с запланированной даты.', 'Handover can be completed starting on the scheduled date.')}</p>}
        {!ready && <p>{t('Для выдачи все коробки должны быть размещены.', 'All boxes must have a storage place before handover.')}</p>}
        {confirming ? <>
          <p>{t('Подтвердите выдачу всех коробок. Их места на складе будут освобождены.',
            'Confirm handover of all boxes. Their storage places will be released.')}</p>
          <div className="workspace-actions">
            <button disabled={saving || !ready || !dateReached} onClick={complete}>{t('Подтвердить выдачу', 'Confirm handover')}</button>
            <button className="secondary" disabled={saving} onClick={() => setConfirming(false)}>{t('Отмена', 'Cancel')}</button>
          </div>
        </> : <button disabled={!ready || !dateReached} onClick={() => setConfirming(true)}>{t('Завершить выдачу', 'Complete handover')}</button>}
        {error && <p role="alert">{error}</p>}
      </>}
    </section>
    <Milestones requestId={session.requestId} completedAt={session.completedAt} />
  </>;
}

function SessionPageContent({ id }: { id: string }) {
  const { t } = useApp();
  const path = '/curator/withdrawal-sessions/' + id;
  const session = useApiData<Session>(path);
  return <>
    <PageHeader title={t('Сессия изъятия', 'Withdrawal session') + ' № ' + id} />
    <div className="workspace-actions">
      <Link href="/workspace/withdrawals">{t('К заявкам на изъятие', 'Back to withdrawal requests')}</Link>
      <button className="secondary" onClick={session.reload}>{t('Обновить сессию', 'Refresh session')}</button>
    </div>
    {session.failed ? <p role="alert">{t('Не удалось загрузить сессию.', 'Could not load the session.')}</p>
      : !session.data ? <p role="status">{t('Загрузка…', 'Loading…')}</p>
      : <SessionDetails session={session.data} path={path} onChanged={session.reload} />}
  </>;
}

export default function WithdrawalSessionPage() {
  const { t, user, authLoading } = useApp();
  const { id } = useParams<{ id: string }>();
  if (user?.roles.includes('CURATOR') && /^\d+$/.test(id) && Number.isSafeInteger(Number(id)) && Number(id) > 0) {
    return <SessionPageContent key={user.id + ':' + id} id={id} />;
  }
  return <>
    <PageHeader title={t('Сессия изъятия', 'Withdrawal session')} />
    {authLoading ? <p role="status">{t('Загрузка…', 'Loading…')}</p>
      : !user ? <Link href="/login">{t('Войти', 'Sign in')}</Link>
      : !user.roles.includes('CURATOR') ? <p>{t('Раздел доступен кураторам.', 'Only curators can access this section.')}</p>
      : <Link href="/workspace/withdrawals">{t('К заявкам на изъятие', 'Back to withdrawal requests')}</Link>}
  </>;
}
