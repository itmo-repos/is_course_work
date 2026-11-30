'use client';

import Link from 'next/link';
import { useState } from 'react';
import { PageHeader } from '@/components/page-header';
import { useApp } from '@/components/providers';
import { useApiData } from '@/lib/use-api-data';
import type { AccessChamber } from './access-data';
import { AccessJournal, SecurityDesk } from './access-events';
import { Passes } from './passes';

const sections = {
  desk: ['Пост охраны', 'Security desk'],
  journal: ['Журнал доступа', 'Access journal'],
  passes: ['Пропуска', 'Passes'],
} satisfies Record<string, [string, string]>;

function AccessWorkspace() {
  const { t } = useApp();
  const [section, setSection] = useState<keyof typeof sections>('desk');
  const chambers = useApiData<AccessChamber[]>('/security/chambers');

  return <>
    <PageHeader title={t(...sections[section])} />
    <div className="workspace-tabs" role="group" aria-label={t('Разделы охраны', 'Security sections')}>
      {(Object.keys(sections) as (keyof typeof sections)[]).map(key =>
        <button type="button" key={key} aria-pressed={section === key} onClick={() => setSection(key)}>
          {t(...sections[key])}
        </button>)}
    </div>
    {chambers.failed ? <div role="alert">
      <p>{t('Не удалось загрузить камеры.', 'Could not load chambers.')}</p>
      <button className="secondary" onClick={chambers.reload}>{t('Повторить', 'Retry')}</button>
    </div> : !chambers.data ? <p role="status">{t('Загрузка камер…', 'Loading chambers…')}</p>
      : section === 'desk' ? <SecurityDesk chambers={chambers.data} />
      : section === 'journal' ? <AccessJournal chambers={chambers.data} />
      : <Passes chambers={chambers.data} />}
  </>;
}

export default function AccessPage() {
  const { t, user, authLoading } = useApp();
  if (user?.roles.some(role => role === 'SECURITY' || role === 'ADMIN')) {
    return <AccessWorkspace key={user.id} />;
  }
  return <>
    <PageHeader title={t('Пост охраны', 'Security desk')} />
    {authLoading ? <p role="status">{t('Загрузка…', 'Loading…')}</p>
      : !user ? <Link href="/login">{t('Войти', 'Sign in')}</Link>
      : <p>{t('Раздел доступен охране и администратору.', 'Only security and administrators can access this section.')}</p>}
  </>;
}
