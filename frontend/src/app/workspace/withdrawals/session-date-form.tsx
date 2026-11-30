'use client';

import { useState, type FormEvent } from 'react';
import { useApp } from '@/components/providers';
import { ApiError, api } from '@/lib/api.mjs';

export const sessionStatusLabels = {
  PLANNED: ['Запланирована', 'Scheduled'],
  COMPLETED: ['Завершена', 'Completed'],
  CANCELLED: ['Отменена', 'Cancelled'],
} satisfies Record<string, [string, string]>;

export type SessionSummary = {
  id: number;
  plannedDate: string;
  status: keyof typeof sessionStatusLabels;
  completedAt: string | null;
};

export function localToday() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

export function SessionDateForm({ date, path, rescheduling = false, disabled, onSaved }: {
  date: string; path: string; rescheduling?: boolean; disabled?: boolean;
  onSaved: () => void;
}) {
  const { t } = useApp();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const today = localToday();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || disabled) return;
    const plannedDate = new FormData(event.currentTarget).get('plannedDate');
    setError('');
    setSaving(true);
    try {
      await api.request(path, {
        method: rescheduling ? 'PATCH' : 'POST',
        body: JSON.stringify({ plannedDate }),
      });
      onSaved();
    } catch (failure) {
      setError(failure instanceof ApiError && failure.status === 409
        ? t('Состояние заявки или коробок изменилось. Обновите данные.',
          'The request or box status has changed. Refresh the data.')
        : t('Не удалось сохранить дату выдачи.', 'Could not save the handover date.'));
    } finally {
      setSaving(false);
    }
  }

  return <form className="form" onSubmit={submit}>
    <label htmlFor="handover-date">{t('Дата выдачи', 'Handover date')}</label>
    <input id="handover-date" name="plannedDate" type="date" min={today}
      defaultValue={date < today ? today : date} required disabled={saving || disabled} />
    {error && <p role="alert">{error}</p>}
    <button disabled={saving || disabled}>{rescheduling
      ? t('Перенести выдачу', 'Reschedule handover')
      : t('Запланировать выдачу', 'Schedule handover')}</button>
  </form>;
}
