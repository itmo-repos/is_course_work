'use client';

import Link from 'next/link';
import { useState } from 'react';
import { PageHeader } from '@/components/page-header';
import { useApp } from '@/components/providers';
import { api } from '@/lib/api.mjs';
import type { PageData, User } from '@/lib/types';
import { useApiData } from '@/lib/use-api-data';
import { EventTime } from '../event-time';
import { Pagination } from '../pagination';

type Notification = {
  id: number;
  type: 'CONTRACT' | 'BATCH' | 'WITHDRAWAL' | 'CLIMATE_ALERT';
  message: string;
  read: boolean;
  createdAt: string;
  batchId: number | null;
  chamberId: number | null;
};

const typeLabels: Record<Notification['type'], [string, string]> = {
  CONTRACT: ['Регистрация и договор', 'Registration and agreement'],
  BATCH: ['Партия', 'Batch'],
  WITHDRAWAL: ['Изъятие', 'Withdrawal'],
  CLIMATE_ALERT: ['Климат', 'Climate'],
};

function notificationLink(item: Notification, user: User) {
  const depositor = user.type === 'DEPOSITOR';
  const admin = user.roles.includes('ADMIN');
  const curator = user.roles.includes('CURATOR');
  if (item.type === 'CLIMATE_ALERT' && item.chamberId && (admin || user.roles.includes('ENGINEER'))) {
    return '/workspace/climate/' + item.chamberId;
  }
  if (item.type === 'CONTRACT') return depositor ? '/workspace' : admin ? '/workspace/admin' : null;
  if (item.type === 'WITHDRAWAL' && (depositor || admin || curator)) return '/workspace/withdrawals';
  if (item.type === 'BATCH' && item.batchId && (depositor || admin || curator)) {
    return '/workspace/batches/' + item.batchId + (depositor ? '' : '/history');
  }
  return null;
}

function Notifications({ user }: { user: User }) {
  const { t } = useApp();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(0);
  const { data, setData, failed, reload } = useApiData<PageData<Notification>>(
    '/notifications?size=20&page=' + page + '&unreadOnly=' + unreadOnly,
  );
  const [pendingId, setPendingId] = useState<number | null>(null);
  const [failedId, setFailedId] = useState<number | null>(null);

  function changePage(nextPage: number) {
    setPage(nextPage);
    setFailedId(null);
    reload();
  }

  async function markRead(id: number) {
    if (pendingId !== null || !data) return;
    setPendingId(id);
    setFailedId(null);
    try {
      const updated: Notification = await api.request('/notifications/' + id + '/read', { method: 'PATCH' });
      if (unreadOnly) {
        const lastPage = Math.max(0, Math.ceil((data.total - 1) / data.size) - 1);
        changePage(Math.min(page, lastPage));
      } else {
        setData(current => current && { ...current, items: current.items.map(item => item.id === id ? updated : item) });
      }
    } catch {
      setFailedId(id);
    } finally {
      setPendingId(null);
    }
  }

  return <section className="workspace-panel" aria-label={t('Список уведомлений', 'Notification list')}>
    <div className="workspace-actions">
      <label><input type="checkbox" checked={unreadOnly} disabled={pendingId !== null}
        onChange={event => { setUnreadOnly(event.target.checked); changePage(0); }} />{' '}
        {t('Только непрочитанные', 'Unread only')}</label>
      <button className="secondary" type="button" disabled={pendingId !== null} onClick={() => changePage(0)}>
        {t('Обновить список', 'Refresh list')}
      </button>
    </div>
    {failed ? <p role="alert">{t('Не удалось загрузить уведомления.', 'Could not load notifications.')}</p>
      : !data ? <p role="status">{t('Загрузка уведомлений…', 'Loading notifications…')}</p>
      : !data.items.length ? <p className="workspace-empty">{unreadOnly
        ? t('Непрочитанных уведомлений нет.', 'No unread notifications.') : t('Уведомлений пока нет.', 'No notifications yet.')}</p>
      : <ul className="workspace-event-list" role="list">{data.items.map(item => {
        const href = notificationLink(item, user);
        return <li key={item.id}>
          <div className="workspace-actions">
            <strong>{t(...typeLabels[item.type])}</strong>
            <span className="workspace-status" data-status={item.read ? undefined : 'UNREAD'}>
              {item.read ? t('Прочитано', 'Read') : t('Непрочитано', 'Unread')}
            </span>
            <EventTime value={item.createdAt} />
          </div>
          <p>{item.message}</p>
          <div className="workspace-actions">
            {href && <Link href={href}>{t('Открыть', 'Open')}</Link>}
            {!item.read && <button className="secondary" type="button" disabled={pendingId !== null}
              onClick={() => markRead(item.id)}>
              {pendingId === item.id ? t('Сохраняем…', 'Saving…') : t('Отметить прочитанным', 'Mark as read')}
            </button>}
          </div>
          {failedId === item.id && <p role="alert">{t('Не удалось отметить уведомление. Повторите попытку.',
            'Could not mark the notification as read. Try again.')}</p>}
        </li>;
      })}</ul>}
    {data && <Pagination data={data} onChange={changePage} disabled={pendingId !== null} />}
  </section>;
}

export default function NotificationsPage() {
  const { t, user, authLoading } = useApp();
  return <>
    <PageHeader title={t('Уведомления', 'Notifications')} />
    {authLoading ? <p role="status">{t('Загрузка…', 'Loading…')}</p>
      : user ? <Notifications key={user.type + ':' + user.id} user={user} />
      : <Link href="/login">{t('Войти', 'Sign in')}</Link>}
  </>;
}
