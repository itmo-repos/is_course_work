import { useApp } from '@/components/providers';
import type { StoragePlace, StoredBox } from '@/lib/types';

const boxStatusLabels: Record<StoredBox['status'], [string, string]> = {
  FORMED: ['Сформирована', 'Created'],
  AWAITING_PLACEMENT: ['Ожидает размещения', 'Awaiting placement'],
  PLACED: ['Размещена', 'Stored'],
  WRITTEN_OFF: ['Списана', 'Written off'],
  WITHDRAWN: ['Изъята', 'Withdrawn'],
};

export function BoxStatus({ status }: { status: StoredBox['status'] }) {
  const { t } = useApp();
  return <span className="workspace-status" data-status={status}>{t(...boxStatusLabels[status])}</span>;
}

export function PlaceLabel({ place }: { place: Omit<StoragePlace, 'chamberId'> }) {
  const { t } = useApp();
  return <>{place.chamberCode} · {t('стеллаж', 'rack')} {place.rackNo} · {t('полка', 'shelf')} {place.shelfNo} · {t('ряд', 'row')} {place.rowNo}</>;
}
