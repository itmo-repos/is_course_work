import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { useApp } from '@/components/providers';
import { api, ApiError } from '@/lib/api.mjs';
import type { BatchIdentification, IntakePlan, IntakeSession, StoragePlace, StoredBox } from '@/lib/types';
import { useApiData } from '@/lib/use-api-data';
import { BatchStatus } from '../batches/batch-status';
import { BoxStatus, PlaceLabel } from '../batches/box-storage';

type InspectionDetails = {
  batch: BatchIdentification;
  plan: IntakePlan | undefined;
  session: IntakeSession | null;
};

type BoxAction = 'storage-place' | 'place' | 'write-off';

function barcodePath(barcode: string) {
  return '/curator/batches/by-barcode/' + encodeURIComponent(barcode);
}

function loadSession(id: number): Promise<IntakeSession> {
  return api.request('/curator/intake-sessions/' + id);
}

function BoxActions({ box, chamberId, disabled, onAction }: {
  box: StoredBox;
  chamberId: number;
  disabled: boolean;
  onAction: (action: BoxAction, body?: { storagePlaceId: number } | { reason: string }) => void;
}) {
  const { t } = useApp();
  const places = useApiData<StoragePlace[]>('/curator/chambers/' + chamberId + '/free-places');
  const [placeId, setPlaceId] = useState('');
  const [reason, setReason] = useState('');

  function changePlace(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || !places.data?.some(place => String(place.id) === placeId)) return;
    onAction('storage-place', { storagePlaceId: Number(placeId) });
  }

  function writeOff(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || !reason.trim()) return;
    onAction('write-off', { reason: reason.trim() });
  }

  return <>
    <div className="inspection-box-action">
      <button type="button" disabled={disabled || !!placeId || !box.storagePlace}
        onClick={() => onAction('place')}>{t('Подтвердить размещение', 'Confirm placement')}</button>
    </div>
    <h4>{t('Свободные места в камере приёма', 'Free places in the intake chamber')}</h4>
    {places.failed ? <>
      <p role="alert">{t('Не удалось загрузить свободные места.', 'Could not load free places.')}</p>
      <button className="secondary" type="button" disabled={disabled}
        onClick={places.reload}>{t('Повторить', 'Retry')}</button>
    </> : !places.data ? <p role="status">{t('Загрузка мест…', 'Loading places…')}</p>
      : places.data.length === 0 ? <p>{t('Свободных мест нет.', 'There are no free places.')}</p>
        : <form className="form" onSubmit={changePlace}>
          <label htmlFor="inspection-place">{t('Новое место', 'New place')}</label>
          <select id="inspection-place" value={placeId} disabled={disabled}
            onChange={event => setPlaceId(event.target.value)} required>
            <option value="">{t('Выберите место', 'Select a place')}</option>
            {places.data.map(place => <option key={place.id} value={place.id}><PlaceLabel place={place} /></option>)}
          </select>
          <button className="secondary" disabled={disabled || !placeId}>{t('Сохранить новое место', 'Save new place')}</button>
        </form>}
    <form className="form inspection-write-off" onSubmit={writeOff}>
      <label htmlFor="inspection-reason">{t('Причина списания', 'Reason for write-off')}</label>
      <textarea id="inspection-reason" value={reason} maxLength={2000} rows={3}
        onChange={event => setReason(event.target.value)} disabled={disabled} required />
      <button className="secondary" disabled={disabled || !reason.trim()}>{t('Списать коробку', 'Write off box')}</button>
    </form>
  </>;
}

export function Inspection() {
  const { t } = useApp();
  const [input, setInput] = useState('');
  const [barcode, setBarcode] = useState('');
  const [details, setDetails] = useState<InspectionDetails | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [loadKey, setLoadKey] = useState(0);
  const [pending, setPending] = useState(false);
  const [stale, setStale] = useState(false);
  const [error, setError] = useState('');
  const status = details?.session?.batchStatus ?? details?.batch.currentStatus;
  const session = details?.session;
  const selected = session?.boxes.find(box => box.id === selectedId);
  const canStart = status === 'ARRIVED' && details?.plan?.status === 'PLANNED';
  const inspecting = status === 'INSPECTION' && session?.status === 'PLANNED';

  async function lookup(code: string, refresh = false) {
    if (!code || pending) return;
    setPending(true);
    setError('');
    if (!refresh) setDetails(null);
    try {
      const batch: BatchIdentification = await api.request(barcodePath(code));
      const plan: IntakePlan | undefined = await api.request('/curator/batches/' + batch.batchId + '/intake-plan');
      const updated = plan ? await loadSession(plan.id) : null;
      setDetails({ batch, plan, session: updated });
      setBarcode(code);
      setSelectedId(current => (refresh ? current : null) ?? updated?.boxes.find(box => box.barcode === code)?.id ?? null);
      setLoadKey(current => current + 1);
      setStale(false);
    } catch (failure) {
      setError(failure instanceof ApiError && failure.status === 404 && !refresh
        ? t('Партия по этому штрихкоду не найдена.', 'No batch was found for this barcode.')
        : t('Не удалось загрузить данные партии.', 'Could not load batch details.'));
    } finally {
      setPending(false);
    }
  }

  async function save(path: string, options: RequestInit, conflict: string) {
    if (pending || stale || !details?.plan) return;
    setPending(true);
    setError('');
    try {
      await api.request(path, options);
    } catch (failure) {
      setError(failure instanceof ApiError && failure.status === 409
        ? conflict
        : t('Не удалось выполнить действие. Обновите данные партии.', 'The action failed. Refresh the batch details.'));
      setStale(true);
      setPending(false);
      return;
    }
    try {
      const updated = await loadSession(details.plan.id);
      setDetails({ ...details, session: updated });
    } catch {
      setStale(true);
      setError(t('Действие сохранено. Обновите данные партии, чтобы увидеть результат.', 'Action saved. Refresh the batch details to see the result.'));
    } finally {
      setPending(false);
    }
  }

  return <section>
    <div className="workspace-section-heading"><h2>{t('Досмотр и размещение', 'Inspection and placement')}</h2></div>
    <form className="form" onSubmit={event => { event.preventDefault(); void lookup(input.trim()); }}>
      <label htmlFor="inspection-barcode">{t('Штрихкод коробки', 'Box barcode')}</label>
      <input id="inspection-barcode" value={input} onChange={event => setInput(event.target.value)}
        maxLength={64} required disabled={pending} />
      <button disabled={pending || !input.trim()}>{t('Найти партию', 'Find batch')}</button>
    </form>
    {pending && <p role="status">{t('Обновляем данные…', 'Updating details…')}</p>}
    {error && <p role="alert">{error}</p>}
    {details && status && <>
      <section className="workspace-panel">
        <div className="workspace-section-heading">
          <h3>{t('Партия', 'Batch')} {details.batch.batchNumber}</h3>
          <button className="secondary" type="button" disabled={pending}
            onClick={() => lookup(barcode, true)}>{t('Обновить данные партии', 'Refresh batch details')}</button>
        </div>
        <dl className="workspace-facts batch-facts">
          <div><dt>{t('Депозитор', 'Depositor')}</dt><dd>{details.batch.depositorName}</dd></div>
          <div><dt>{t('Статус партии', 'Batch status')}</dt><dd><BatchStatus status={status} /></dd></div>
          <div><dt>{t('Коробок', 'Boxes')}</dt><dd>{details.batch.boxCount}</dd></div>
          {details.plan && <>
            <div><dt>{t('Дата приёма', 'Intake date')}</dt><dd>{session?.plannedDate ?? details.plan.plannedDate}</dd></div>
            <div><dt>{t('Камера приёма', 'Intake chamber')}</dt><dd>{details.plan.chamberCode} — {details.plan.chamberName}</dd></div>
          </>}
        </dl>
        <p><Link href={'/workspace/batches/' + details.batch.batchId + '/history'}>{t('История партии', 'Batch history')}</Link></p>
        {canStart && <button type="button" disabled={pending || stale} onClick={() => save(
          barcodePath(barcode) + '/arrive', { method: 'POST' },
          t('Не удалось начать досмотр. Обновите данные и проверьте дату приёма и наличие мест в камере.',
            'Could not start inspection. Refresh the batch and check the intake date and available places.'),
        )}>{t('Начать досмотр', 'Start inspection')}</button>}
        {status === 'ARRIVED' && !details.plan && <p>{t('Запланируйте приём партии во вкладке «Доставка и приём».',
          'Schedule the batch in the Delivery and intake tab.')}</p>}
        {(status === 'CONFIRMED' || status === 'IN_TRANSIT') && <p>{t('Отметьте прибытие партии во вкладке «Доставка и приём».',
          'Record the batch arrival in the Delivery and intake tab.')}</p>}
        {session?.status === 'CANCELLED' && <p>{t('Приём отменён.', 'Intake was cancelled.')}</p>}
        {session?.status === 'COMPLETED' && <p role="status">{t('Приём завершён.', 'Intake is complete.')}</p>}
      </section>
      {session && (inspecting || session.status === 'COMPLETED') && <div className="inspection-grid">
        <section className="workspace-panel">
          <h3>{t('Коробки партии', 'Batch boxes')}</h3>
          <p>{t('Размещено', 'Stored')}: {session.boxes.filter(box => box.status === 'PLACED').length} / {session.boxes.length}</p>
          <ul className="inspection-boxes">
            {session.boxes.map(box => <li key={box.id}>
              <button type="button" className="secondary" aria-pressed={box.id === selectedId} disabled={pending}
                onClick={() => setSelectedId(box.id)}>
                <span>{box.barcode ?? t('Коробка ', 'Box ') + box.seqNo}</span>
                <BoxStatus status={box.status} />
              </button>
            </li>)}
          </ul>
        </section>
        <section className="workspace-panel">
          <h3>{selected ? selected.barcode ?? t('Коробка ', 'Box ') + selected.seqNo : t('Выберите коробку', 'Select a box')}</h3>
          {selected?.storagePlace && <p><strong>{selected.status === 'AWAITING_PLACEMENT'
            ? t('Зарезервированное место', 'Reserved place') : t('Место хранения', 'Storage place')}</strong><br />
            <Link href={`/workspace/storage/${selected.storagePlace.chamberId}/${selected.storagePlace.rackNo}/${selected.storagePlace.id}`}>
              <PlaceLabel place={selected.storagePlace} />
            </Link></p>}
          {selected?.writeOffReason && <p><strong>{t('Причина списания', 'Reason for write-off')}</strong><br />
            {selected.writeOffReason}</p>}
          {inspecting && selected?.status === 'AWAITING_PLACEMENT' &&
            <BoxActions key={loadKey + ':' + selected.id + ':' + selected.storagePlace?.id} box={selected}
              chamberId={session.chamberId} disabled={pending || stale}
              onAction={(action, body) => save('/curator/boxes/' + selected.id + '/' + action, {
                method: action === 'storage-place' ? 'PATCH' : 'POST',
                body: body && JSON.stringify(body),
              }, t('Статус коробки или доступность места изменились. Обновите данные партии.',
                'The box status or place availability has changed. Refresh the batch details.'))} />}
        </section>
      </div>}
    </>}
  </section>;
}
