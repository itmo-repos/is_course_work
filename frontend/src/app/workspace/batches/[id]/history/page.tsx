'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { PageHeader } from '@/components/page-header';
import { useApp } from '@/components/providers';
import type { PageData } from '@/lib/types';
import { useApiData } from '@/lib/use-api-data';
import { EventTime } from '../../../event-time';
import { Pagination } from '../../../pagination';

type BatchEvent = { id: number; message: string; occurredAt: string };

function History({ path }: { path: string }) {
  const { t } = useApp();
  const [page, setPage] = useState(0);
  const { data, failed, reload } = useApiData<PageData<BatchEvent>>(path + '?size=20&page=' + page);

  return <section className="workspace-panel" aria-label={t('События партии', 'Batch events')}>
    {failed ? <div role="alert">
      <p>{t('Не удалось открыть историю этой партии.', 'Could not open this batch history.')}</p>
      <button className="secondary" type="button" onClick={reload}>{t('Повторить', 'Retry')}</button>
    </div> : !data ? <p role="status">{t('Загрузка истории…', 'Loading history…')}</p>
      : !data.items.length ? <p>{t('В истории партии пока нет событий.', 'There are no events in the batch history yet.')}</p>
        : <ol className="workspace-event-list" role="list">{data.items.map(event => <li key={event.id}>
          <EventTime value={event.occurredAt} />
          <p>{event.message}</p>
        </li>)}</ol>}
    {data && <Pagination data={data} onChange={next => { setPage(next); reload(); }} />}
  </section>;
}

export default function BatchHistoryPage() {
  const { id } = useParams<{ id: string }>();
  const { user, authLoading, t } = useApp();
  const batchId = encodeURIComponent(id);
  const depositor = user?.type === 'DEPOSITOR';
  const curator = user?.roles.includes('CURATOR');
  const scope = depositor ? 'depositors/me' : curator ? 'curator' : user?.roles.includes('ADMIN') ? 'admin' : null;

  return <>
    {scope && <p className="workspace-crumb">
      <Link href={depositor ? '/workspace/batches/' + batchId : curator ? '/workspace/intake' : '/workspace/admin'}>
        {depositor ? t('К карточке партии', 'Back to batch') : curator
          ? t('Приём и склад', 'Intake and storage') : t('Администрирование', 'Administration')}
      </Link>
    </p>}
    <PageHeader title={t('История партии', 'Batch history')} />
    {authLoading ? <p role="status">{t('Загрузка…', 'Loading…')}</p>
      : !user ? <Link href="/login">{t('Войти', 'Sign in')}</Link>
      : scope ? <History key={scope + ':' + user.id + ':' + batchId} path={'/' + scope + '/batches/' + batchId + '/history'} />
      : <p>{t('У вас нет доступа к разделу.', 'You do not have access to this section.')}</p>}
  </>;
}
