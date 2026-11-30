import { useApp } from '@/components/providers';
import type { PageData } from './access-data';

export function Pagination({ data, onChange }: { data: PageData<unknown>; onChange: (page: number) => void }) {
  const { t } = useApp();
  const pages = Math.ceil(data.total / data.size);
  if (pages <= 1) return null;
  return <nav className="workspace-actions" aria-label={t('Страницы', 'Pages')}>
    <button className="secondary" disabled={data.page <= 0} onClick={() => onChange(data.page - 1)}>
      {t('Назад', 'Previous')}
    </button>
    <span>{data.page + 1} / {pages}</span>
    <button className="secondary" disabled={data.page + 1 >= pages} onClick={() => onChange(data.page + 1)}>
      {t('Вперёд', 'Next')}
    </button>
  </nav>;
}
