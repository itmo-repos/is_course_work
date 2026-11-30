import { useState, type FormEvent } from 'react';
import { useApp } from '@/components/providers';
import { api } from '@/lib/api.mjs';
import type { Batch, Chamber, IntakePlan } from '@/lib/types';
import { useApiData } from '@/lib/use-api-data';

type PlanResponse = { issuedPass?: { qrSvg: string } };

export function IntakePlanEditor({ batch }: { batch: Batch }) {
  const { t } = useApp();
  const plan = useApiData<IntakePlan | undefined>('/curator/batches/' + batch.id + '/intake-plan');
  const chambers = useApiData<Chamber[]>('/curator/chambers');
  const [qrSvg, setQrSvg] = useState<string | null>(null);
  const [state, setState] = useState<'idle' | 'pending' | 'saved' | 'failed'>('idle');
  const activeChambers = chambers.data ?? [];
  const existing = plan.data;
  const today = new Date().toLocaleDateString('sv-SE');

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state === 'pending') return;
    const fields = new FormData(event.currentTarget);
    const path = existing
      ? '/curator/intake-sessions/' + existing.id
      : '/curator/batches/' + batch.id + '/intake-sessions';
    setState('pending');
    try {
      const result: PlanResponse = await api.request(path, {
        method: existing ? 'PATCH' : 'POST',
        body: JSON.stringify({
          plannedDate: fields.get('plannedDate'),
          chamberId: Number(fields.get('chamberId')),
        }),
      });
      if (result.issuedPass) setQrSvg(result.issuedPass.qrSvg);
      setState('saved');
      plan.reload();
    } catch {
      setState('failed');
    }
  }

  return (
    <section className="intake-plan">
      <h3>{t('План приёма', 'Intake plan')}</h3>
      {state === 'saved' && <p role="status">{t('План приёма сохранён.', 'Intake plan saved.')}</p>}
      {qrSvg && <div className="intake-pass">
        <a className="workspace-action secondary"
          href={'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(qrSvg)}
          download={batch.number + '-intake-pass.svg'}>
          {t('Скачать QR-пропуск', 'Download QR pass')}
        </a>
        <p>{t('Скачайте QR-пропуск перед закрытием страницы. Сервер выдаёт изображение один раз.',
          'Download the QR pass before leaving this page. The server returns the image only once.')}</p>
      </div>}
      {plan.failed ? <div role="alert">
        <p>{t('Не удалось загрузить план приёма.', 'Could not load the intake plan.')}</p>
        <button onClick={plan.reload}>{t('Повторить', 'Retry')}</button>
      </div> : plan.data === null ? <p role="status">{t('Загрузка плана…', 'Loading plan…')}</p>
        : existing && <dl className="workspace-facts batch-facts">
          <div><dt>{t('Дата приёма', 'Intake date')}</dt><dd>{existing.plannedDate}</dd></div>
          <div><dt>{t('Камера приёма', 'Intake chamber')}</dt><dd>{existing.chamberCode} — {existing.chamberName}</dd></div>
        </dl>}

      {plan.data !== null && (!existing || existing.status === 'PLANNED') && (
        chambers.failed ? <div role="alert">
          <p>{t('Не удалось загрузить камеры.', 'Could not load chambers.')}</p>
          <button onClick={chambers.reload}>{t('Повторить', 'Retry')}</button>
        </div> : !chambers.data ? <p role="status">{t('Загрузка камер…', 'Loading chambers…')}</p>
          : !activeChambers.length ? <p>{t('Нет активных камер для приёма.', 'No active chambers are available for intake.')}</p>
          : <form className="form" onSubmit={save}>
            <label htmlFor="planned-date">{t('Плановая дата приёма', 'Planned intake date')}</label>
            <input id="planned-date" name="plannedDate" type="date" required min={today}
              defaultValue={existing?.plannedDate} disabled={state === 'pending'} />
            <label htmlFor="intake-chamber">{t('Камера', 'Chamber')}</label>
            <select id="intake-chamber" name="chamberId" required disabled={state === 'pending'}
              defaultValue={activeChambers.some(chamber => chamber.id === existing?.chamberId) ? existing?.chamberId : ''}>
              <option value="">{t('Выберите камеру', 'Select a chamber')}</option>
              {activeChambers.map(chamber => <option value={chamber.id} key={chamber.id}>{chamber.code} — {chamber.name}</option>)}
            </select>
            <button disabled={state === 'pending'}>
              {existing ? t('Перенести приём', 'Reschedule intake') : t('Запланировать приём', 'Schedule intake')}
            </button>
          </form>
      )}
      {state === 'pending' && <p role="status">{t('Сохраняем…', 'Saving…')}</p>}
      {state === 'failed' && <div role="alert">
        <p>{t('Не удалось сохранить план. Проверьте дату и камеру или обновите план.',
          'Could not save the plan. Check the date and chamber or refresh the plan.')}</p>
        <button className="secondary" onClick={() => { setState('idle'); plan.reload(); chambers.reload(); }}>
          {t('Обновить план', 'Refresh plan')}
        </button>
      </div>}
    </section>
  );
}
