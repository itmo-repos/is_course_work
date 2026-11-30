'use client';

import { useState, type FormEvent } from 'react';
import { useApp } from '@/components/providers';
import { ApiError, api } from '@/lib/api.mjs';
import type { Batch, DepositorApplication, StoredBox } from '@/lib/types';
import { useApiData } from '@/lib/use-api-data';
import { PlaceLabel } from '../batches/box-storage';
import type { Withdrawal } from './request-details';

type Created = (request: Withdrawal) => void;

function BoxForm({ batchId, onCreated }: { batchId: string; onCreated: Created }) {
  const { t } = useApp();
  const boxes = useApiData<StoredBox[]>('/depositors/me/batches/' + batchId + '/boxes');
  const [selected, setSelected] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const placed = boxes.data?.filter(box => box.status === 'PLACED');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const reason = String(fields.get('reason') ?? '').trim();
    if (!selected.length || !reason || saving) return;
    setSaving(true);
    setError('');
    try {
      const request: Withdrawal = await api.request('/depositors/me/withdrawal-requests', {
        method: 'POST',
        body: JSON.stringify({
          batchId: Number(batchId), boxIds: selected, reason, desiredDate: fields.get('desiredDate'),
        }),
      });
      form.reset();
      setSelected([]);
      onCreated(request);
    } catch (failure) {
      setError(failure instanceof ApiError && failure.status === 409
        ? t('Проверьте статус коробок и наличие активной заявки на них.',
          'Check the box status and whether an active request already includes them.')
        : t('Не удалось подать заявку. Проверьте дату и данные.',
          'Could not submit the request. Check the date and details.'));
    } finally {
      setSaving(false);
    }
  }

  if (boxes.failed) return <p role="alert">{t('Не удалось загрузить коробки.', 'Could not load boxes.')}
    {' '}<button className="secondary" onClick={boxes.reload}>{t('Повторить', 'Retry')}</button></p>;
  if (!placed) return <p role="status">{t('Загрузка коробок…', 'Loading boxes…')}</p>;
  if (!placed.length) return <p>{t('В партии нет размещённых коробок.', 'The batch has no stored boxes.')}</p>;

  return <form className="form" onSubmit={submit}>
    <fieldset disabled={saving}>
      <legend>{t('Коробки к изъятию (до 100)', 'Boxes to withdraw (up to 100)')}</legend>
      {placed.map(box => <div key={box.id}><label>
        <input type="checkbox" checked={selected.includes(box.id)}
          disabled={selected.length === 100 && !selected.includes(box.id)}
          onChange={event => {
            const checked = event.target.checked;
            setSelected(current => checked ? [...current, box.id] : current.filter(id => id !== box.id));
          }} />
        {' '}№ {box.seqNo}{box.barcode && ' · ' + box.barcode}
        {box.storagePlace && <> · <PlaceLabel place={box.storagePlace} /></>}
      </label></div>)}
    </fieldset>
    <label htmlFor="withdrawal-date">{t('Желаемая дата', 'Desired date')}</label>
    <input id="withdrawal-date" name="desiredDate" type="date" required disabled={saving} />
    <label htmlFor="withdrawal-reason">{t('Причина изъятия', 'Reason for withdrawal')}</label>
    <textarea id="withdrawal-reason" name="reason" maxLength={2000} required disabled={saving}
      onChange={event => event.currentTarget.setCustomValidity(
        event.currentTarget.value.trim() ? '' : t('Укажите причину.', 'Enter a reason.'))} />
    {error && <p role="alert">{error}</p>}
    <button disabled={saving || !selected.length}>{t('Подать заявку', 'Submit request')}</button>
  </form>;
}

function BatchPicker({ onCreated }: { onCreated: Created }) {
  const { t } = useApp();
  const batches = useApiData<Batch[]>('/depositors/me/batches');
  const [batchId, setBatchId] = useState('');
  const eligible = batches.data?.filter(batch => ['PLACED', 'PARTIALLY_PLACED'].includes(batch.status));

  if (batches.failed) return <p role="alert">{t('Не удалось загрузить партии.', 'Could not load batches.')}
    {' '}<button className="secondary" onClick={batches.reload}>{t('Повторить', 'Retry')}</button></p>;
  if (!eligible) return <p role="status">{t('Загрузка партий…', 'Loading batches…')}</p>;
  if (!eligible.length) return <p>{t('Нет партий с размещёнными коробками.', 'There are no batches with stored boxes.')}</p>;
  return <>
    <div className="form">
      <label htmlFor="withdrawal-batch">{t('Партия', 'Batch')}</label>
      <select id="withdrawal-batch" value={batchId} onChange={event => setBatchId(event.target.value)}>
        <option value="">{t('Выберите партию', 'Select a batch')}</option>
        {eligible.map(batch => <option key={batch.id} value={batch.id}>{batch.number}</option>)}
      </select>
    </div>
    {batchId && <BoxForm key={batchId} batchId={batchId} onCreated={onCreated} />}
  </>;
}

export function RequestForm({ onCreated }: { onCreated: Created }) {
  const { t } = useApp();
  const profile = useApiData<DepositorApplication>('/depositors/me');
  return <section className="workspace-panel">
    <h2>{t('Новая заявка', 'New request')}</h2>
    {profile.failed ? <p role="alert">{t('Не удалось загрузить статус депозитора.', 'Could not load depositor status.')}
      {' '}<button className="secondary" onClick={profile.reload}>{t('Повторить', 'Retry')}</button></p>
      : !profile.data ? <p role="status">{t('Загрузка…', 'Loading…')}</p>
      : profile.data.status === 'ACTIVE' ? <BatchPicker onCreated={onCreated} />
      : <p>{t('Подать заявку может только активный депозитор.', 'Only active depositors can submit requests.')}</p>}
  </section>;
}
