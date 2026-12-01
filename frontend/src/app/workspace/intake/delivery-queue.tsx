import Link from 'next/link';
import { Fragment, useState, type FormEvent } from 'react';
import { useApp } from '@/components/providers';
import { api } from '@/lib/api.mjs';
import type { Batch } from '@/lib/types';
import { useApiData } from '@/lib/use-api-data';
import { BatchStatus } from '../batches/batch-status';
import { IntakePlanEditor } from './intake-plan-editor';

function DeliveryStatusForm({ batch, onSaved }: { batch: Batch; onSaved: (batch: Batch) => void }) {
  const { t } = useApp();
  const [state, setState] = useState<'ready' | 'pending' | 'failed'>('ready');
  const shipping = batch.status === 'CONFIRMED';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state === 'pending') return;
    const fields = new FormData(event.currentTarget);
    const trackingNumber = shipping ? String(fields.get('trackingNumber') ?? '').trim() : undefined;
    setState('pending');
    try {
      const updated: Batch = await api.request('/curator/batches/' + batch.id + '/tracking-status', {
        method: 'PATCH',
        body: JSON.stringify({ status: shipping ? 'IN_TRANSIT' : 'ARRIVED', trackingNumber }),
      });
      setState('ready');
      onSaved(updated);
    } catch {
      setState('failed');
    }
  }

  return (
    <form className="form" onSubmit={submit}>
      {shipping && <>
        <label htmlFor="tracking-number">{t('Трек-номер (необязательно)', 'Tracking number (optional)')}</label>
        <input id="tracking-number" name="trackingNumber" maxLength={64}
          defaultValue={batch.trackingNumber ?? ''} disabled={state === 'pending'} />
      </>}
      <button disabled={state === 'pending'}>
        {shipping ? t('Отметить отправку', 'Mark dispatched') : t('Отметить прибытие', 'Mark arrived')}
      </button>
      {state === 'pending' && <p role="status">{t('Сохраняем…', 'Saving…')}</p>}
      {state === 'failed' && <p role="alert">
        {t('Не удалось обновить статус. При необходимости обновите список партий.', 'Could not update the status. Refresh the batch list if needed.')}
      </p>}
    </form>
  );
}

function DeliveryDetails({ batch, onSaved }: { batch: Batch; onSaved: (batch: Batch) => void }) {
  const { t } = useApp();

  return (
    <section className="workspace-panel" id="delivery-details">
      <h3>{t('Партия', 'Batch')} {batch.number}</h3>
      <dl className="workspace-facts batch-facts">
        <div><dt>{t('Статус', 'Status')}</dt><dd><BatchStatus status={batch.status} /></dd></div>
        <div><dt>{t('Трек-номер', 'Tracking number')}</dt><dd>{batch.trackingNumber || '—'}</dd></div>
      </dl>
      <p><Link href={'/workspace/batches/' + batch.id + '/history'}>{t('История партии', 'Batch history')}</Link></p>
      {batch.status !== 'ARRIVED' && <DeliveryStatusForm key={batch.status} batch={batch} onSaved={onSaved} />}
      <IntakePlanEditor batch={batch} />
    </section>
  );
}

export function DeliveryQueue() {
  const { t } = useApp();
  const { data, setData, failed, reload } = useApiData<Batch[]>('/curator/batches');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const batches = data?.filter(batch =>
    batch.status === 'CONFIRMED' || batch.status === 'IN_TRANSIT' || batch.status === 'ARRIVED');
  const selected = batches?.find(batch => batch.id === selectedId);

  function onSaved(updated: Batch) {
    setData(current => current?.map(batch => batch.id === updated.id ? updated : batch) ?? null);
  }

  return (
    <section>
      <div className="workspace-section-heading">
        <h2>{t('Доставка и планирование приёма', 'Delivery and intake planning')}</h2>
        {data && <button className="secondary" onClick={reload}>{t('Обновить список', 'Refresh list')}</button>}
      </div>
      {failed ? <div role="alert">
        <p>{t('Не удалось загрузить партии.', 'Could not load batches.')}</p>
        <button onClick={reload}>{t('Повторить', 'Retry')}</button>
      </div> : !batches ? <p role="status">{t('Загрузка партий…', 'Loading batches…')}</p>
        : batches.length === 0 ? <p>{t('Нет партий на этапе доставки.', 'No batches at the delivery stage.')}</p>
        : <table>
          <thead><tr>
            <th>{t('Номер партии', 'Batch number')}</th>
            <th>{t('Статус', 'Status')}</th>
            <th>{t('Желаемая дата отправки', 'Desired shipment date')}</th>
            <th>{t('Действия', 'Actions')}</th>
          </tr></thead>
          <tbody>{batches.map(batch => <Fragment key={batch.id}>
            <tr>
              <td>{batch.number}</td><td><BatchStatus status={batch.status} /></td><td>{batch.desiredShipmentDate}</td>
              <td><button className="secondary" aria-expanded={selectedId === batch.id}
                onClick={() => setSelectedId(selectedId === batch.id ? null : batch.id)}>
                {selectedId === batch.id ? t('Свернуть', 'Collapse') : t('Открыть партию', 'Open batch')}
              </button></td>
            </tr>
            {selected?.id === batch.id && <tr><td colSpan={4}>
              <DeliveryDetails batch={selected} onSaved={onSaved} />
            </td></tr>}
          </Fragment>)}</tbody>
        </table>}
    </section>
  );
}
