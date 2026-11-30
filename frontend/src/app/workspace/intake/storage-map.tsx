import Link from 'next/link';
import { useState } from 'react';
import { useApp } from '@/components/providers';
import { api, ApiError } from '@/lib/api.mjs';
import type { Chamber, ChamberMap, MappedPlace, StoredBox } from '@/lib/types';
import { useApiData } from '@/lib/use-api-data';
import { BoxStatus, PlaceLabel } from '../batches/box-storage';
import { Metrics } from '../metrics';

export const placeLabels = {
  FREE: ['Свободно', 'Free'],
  RESERVED: ['Зарезервировано', 'Reserved'],
  OCCUPIED: ['Занято', 'Occupied'],
  UNSERVICEABLE: ['Неисправно', 'Out of service'],
} satisfies Record<string, [string, string]>;

export function placeState(place: MappedPlace) {
  return place.serviceable ? place.occupancy : 'UNSERVICEABLE';
}

function intakeCompleted(box: NonNullable<MappedPlace['box']>) {
  return box.batchStatus === 'PLACED' || box.batchStatus === 'PARTIALLY_PLACED';
}

export function RackMap({ places, selected, disabled, onSelect, placeHref }: {
  places: MappedPlace[];
  selected?: MappedPlace;
  disabled?: boolean;
  onSelect?: (id: number | null) => void;
  placeHref?: (id: number) => string;
}) {
  const { t } = useApp();
  const [rackNo, setRackNo] = useState<number | null>(null);
  const racks = [...new Set(places.map(place => place.rackNo))];
  const currentRack = selected?.rackNo ?? rackNo ?? racks[0];
  const shelves = new Map<number, MappedPlace[]>();
  for (const place of places) {
    if (place.rackNo !== currentRack) continue;
    const shelf = shelves.get(place.shelfNo);
    if (shelf) shelf.push(place);
    else shelves.set(place.shelfNo, [place]);
  }

  return <>
    {!placeHref && <div className="workspace-actions" role="group" aria-label={t('Стеллажи', 'Racks')}>
      {racks.map(rack => <button key={rack} type="button" className="secondary storage-choice"
        aria-pressed={rack === currentRack} disabled={disabled} onClick={() => { setRackNo(rack); onSelect?.(null); }}>
        {t('Стеллаж', 'Rack')} {rack}
      </button>)}
    </div>}
    <div className="storage-shelves">
      {[...shelves].map(([shelf, rows]) => <div className="storage-shelf" key={shelf}>
        <strong>{t('Полка', 'Shelf')} {shelf}</strong>
        <div className="storage-cells">
          {rows.map(place => {
            const label = t(...placeLabels[placeState(place)]);
            const coordinates = `${t('Стеллаж', 'Rack')} ${currentRack}, ${t('полка', 'shelf')} ${shelf}, ${t('ряд', 'row')} ${place.rowNo}`;
            return placeHref ? <Link key={place.id} href={placeHref(place.id)} className="storage-cell"
              data-state={placeState(place)} aria-current={selected?.id === place.id ? 'location' : undefined}
              aria-label={coordinates + ' — ' + label} title={label}>
              {place.rowNo}
            </Link> : <button key={place.id} type="button" className="storage-cell" data-state={placeState(place)}
              aria-label={coordinates + ' — ' + label} title={label} aria-pressed={selected?.id === place.id}
              disabled={disabled} onClick={() => { setRackNo(currentRack); onSelect?.(place.id); }}>
              {place.rowNo}
            </button>;
          })}
        </div>
      </div>)}
    </div>
    <ul className="storage-legend">
      {Object.entries(placeLabels).map(([state, label]) => <li key={state}>
        <span className="storage-cell" data-state={state} aria-hidden="true" /> {t(...label)}
      </li>)}
    </ul>
  </>;
}

type InitialPlace = { chamberId: number; placeId: number };

function ChamberStorage({ chambers, initial }: { chambers: Chamber[]; initial?: InitialPlace }) {
  const { t } = useApp();
  const [chamberId, setChamberId] = useState(() => initial?.chamberId ?? (chambers.find(chamber => chamber.status === 'ACTIVE') ?? chambers[0]).id);
  const [selectedId, setSelectedId] = useState<number | null>(initial?.placeId ?? null);
  const [source, setSource] = useState<{ boxId: number; label: string; place: MappedPlace; chamberCode: string } | null>(null);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; text: string } | null>(null);
  const map = useApiData<ChamberMap>('/curator/chambers/' + chamberId + '/places');
  const chamber = map.data?.chamberId === chamberId ? map.data : null;
  const selected = chamber?.places.find(place => place.id === selectedId);
  const box = selected?.box;
  const boxLabel = box?.barcode ?? (box ? t('Коробка ', 'Box ') + box.seqNo : '');
  const canMove = box?.status === 'PLACED' && intakeCompleted(box);
  const canConfirm = box?.status === 'AWAITING_PLACEMENT' && intakeCompleted(box)
    && chamber?.status === 'ACTIVE' && selected?.serviceable;

  async function save(boxId: number, target?: MappedPlace) {
    if (pending) return;
    setPending(true);
    setNotice(null);
    try {
      const updated: StoredBox = await api.request('/curator/boxes/' + boxId + (target ? '/move' : '/place'), {
        method: 'POST',
        body: target && JSON.stringify({ storagePlaceId: target.id }),
      });
      setSelectedId(updated.storagePlace?.id ?? null);
      setNotice({ error: false, text: target
        ? t('Новое место зарезервировано. Перенесите коробку и подтвердите размещение.',
          'The new place is reserved. Move the box and confirm placement.')
        : t('Размещение подтверждено.', 'Placement confirmed.') });
    } catch (failure) {
      setNotice({ error: true, text: failure instanceof ApiError && failure.status === 409
        ? t('Статус коробки или доступность места изменились. Проверьте данные на карте.',
          'The box status or place availability has changed. Check the map.')
        : t('Не удалось завершить запрос. Проверьте результат на обновлённой карте.',
          'The request failed. Check the result on the refreshed map.') });
    } finally {
      setSource(null);
      map.reload();
      setPending(false);
    }
  }

  return <>
    <div className="storage-toolbar">
      <div className="form">
        <label htmlFor="storage-chamber">{t('Камера', 'Chamber')}</label>
        <select id="storage-chamber" value={chamberId} disabled={pending} onChange={event => {
          setChamberId(Number(event.target.value));
          setSelectedId(null);
          setNotice(null);
          map.reload();
        }}>
          {chambers.map(chamber => <option key={chamber.id} value={chamber.id}>{chamber.code} — {chamber.name}</option>)}
        </select>
      </div>
      <button className="secondary" type="button" disabled={pending} onClick={map.reload}>{t('Обновить карту', 'Refresh map')}</button>
    </div>
    {source && <section className="workspace-panel">
      <h3>{t('Перемещение коробки', 'Moving box')} {source.label}</h3>
      <p>{t('Текущее место', 'Current place')} · <PlaceLabel place={{ ...source.place, chamberCode: source.chamberCode }} /></p>
      <div className="workspace-actions">
        <p>{t('Выберите свободное исправное место в активной камере.', 'Choose a free, serviceable place in an active chamber.')}</p>
        <button className="secondary" type="button" disabled={pending} onClick={() => setSource(null)}>{t('Отмена', 'Cancel')}</button>
      </div>
    </section>}
    {pending && <p role="status">{t('Сохраняем…', 'Saving…')}</p>}
    {notice && <p role={notice.error ? 'alert' : 'status'}>{notice.text}</p>}
    {map.failed ? <p role="alert">{t('Не удалось загрузить карту камеры.', 'Could not load the chamber map.')}</p>
      : !chamber ? <p role="status">{t('Загрузка карты…', 'Loading map…')}</p> : <>
        <ChamberSummary chamber={chamber} />
        <div className="storage-grid">
          <section className="workspace-panel">
            <h3>{chamber.code} — {chamber.name}</h3>
            {chamber.places.length
              ? <RackMap places={chamber.places} selected={selected} disabled={pending} onSelect={setSelectedId} />
              : <p>{t('В камере нет мест хранения.', 'This chamber has no storage places.')}</p>}
          </section>
          <section className="workspace-panel">
            <h3>{selected ? t('Выбранное место', 'Selected place') : t('Выберите место на карте', 'Select a place on the map')}</h3>
            {selected && <>
              <PlaceFacts place={selected} chamberCode={chamber.code} />
              <p><Link href={`/workspace/storage/${chamberId}/${selected.rackNo}/${selected.id}`}>
                {t('Открыть карточку места', 'Open place details')}
              </Link></p>
              {source && <button type="button" disabled={pending || !selected.available}
                onClick={() => save(source.boxId, selected)}>{t('Назначить новое место', 'Assign new place')}</button>}
              {!source && box && canMove &&
                <button type="button" disabled={pending}
                  onClick={() => {
                    setSource({ boxId: box.id, label: boxLabel, place: selected, chamberCode: chamber.code });
                    setNotice(null);
                  }}>{t('Переместить коробку', 'Move box')}</button>}
              {!source && box && canConfirm &&
                <button type="button" disabled={pending}
                  onClick={() => save(box.id)}>{t('Подтвердить размещение', 'Confirm placement')}</button>}
            </>}
          </section>
        </div>
      </>}
  </>;
}

export function ChamberSummary({ chamber }: { chamber: ChamberMap }) {
  const { t } = useApp();
  return <>
    <p className="workspace-status" data-status={chamber.status}>{chamber.status === 'ACTIVE'
      ? t('Камера активна', 'Chamber active') : t('Камера законсервирована', 'Chamber mothballed')}</p>
    <Metrics items={[
      { label: t('Всего мест', 'Total places'), value: chamber.summary.total },
      { label: t('Доступно', 'Available'), value: chamber.summary.available },
      { label: t('Зарезервировано', 'Reserved'), value: chamber.summary.reserved },
      { label: t('Занято', 'Occupied'), value: chamber.summary.occupied },
      { label: t('Неисправно', 'Out of service'), value: chamber.summary.unserviceable },
    ]} />
  </>;
}

export function PlaceFacts({ place, chamberCode }: { place: MappedPlace; chamberCode: string }) {
  const { t } = useApp();
  const box = place.box;
  const boxLabel = box?.barcode ?? (box ? t('Коробка ', 'Box ') + box.seqNo : '');
  return <dl className="workspace-facts">
    <div><dt>{t('Координаты', 'Coordinates')}</dt><dd><PlaceLabel place={{ ...place, chamberCode }} /></dd></div>
    <div><dt>{t('Статус места', 'Place status')}</dt><dd>{t(...placeLabels[place.occupancy])}
      {!place.serviceable && <> · {t('Неисправно', 'Out of service')}</>}</dd></div>
    {box && <>
      <div><dt>{t('Коробка', 'Box')}</dt><dd>{boxLabel} <BoxStatus status={box.status} /></dd></div>
      <div><dt>{t('Партия', 'Batch')}</dt><dd>{box.batchNumber}</dd></div>
      <div><dt>{t('Депозитор', 'Depositor')}</dt><dd>{box.depositorName}</dd></div>
    </>}
  </dl>;
}

export function StorageMap({ initial }: { initial?: InitialPlace }) {
  const { t } = useApp();
  const chambers = useApiData<Chamber[]>('/curator/chambers?includeInactive=true');
  return <section>
    <h2>{t('Карта камер', 'Chamber map')}</h2>
    {chambers.failed ? <div role="alert">
      <p>{t('Не удалось загрузить камеры.', 'Could not load chambers.')}</p>
      <button className="secondary" type="button" onClick={chambers.reload}>{t('Повторить', 'Retry')}</button>
    </div> : !chambers.data ? <p role="status">{t('Загрузка камер…', 'Loading chambers…')}</p>
      : chambers.data.length ? <ChamberStorage chambers={chambers.data} initial={initial} />
        : <p>{t('Камер пока нет.', 'There are no chambers yet.')}</p>}
  </section>;
}
