import { useState, type FormEvent } from 'react';
import { useApp } from '@/components/providers';
import { api, ApiError } from '@/lib/api.mjs';
import type { ChamberClimate, ClimateSettings } from '../climate-data';

const bounds = [
  { field: 'minTemperature', label: ['Минимальная температура, °C', 'Minimum temperature, °C'], min: -80, max: 60 },
  { field: 'maxTemperature', label: ['Максимальная температура, °C', 'Maximum temperature, °C'], min: -80, max: 60 },
  { field: 'minHumidity', label: ['Минимальная влажность, %', 'Minimum humidity, %'], min: 0, max: 100 },
  { field: 'maxHumidity', label: ['Максимальная влажность, %', 'Maximum humidity, %'], min: 0, max: 100 },
] as const;

export function ChamberSettings({ chamber, onSaved }: { chamber: ChamberClimate; onSaved: (value: ChamberClimate) => void }) {
  const { t } = useApp();
  const [controlled, setControlled] = useState(chamber.climateControlled);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<'saved' | 'bounds' | 'conflict' | 'failed' | null>(null);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const fields = new FormData(event.currentTarget);
    const number = (field: typeof bounds[number]['field']) => {
      const value = fields.get(field);
      return value === '' ? null : Number(value);
    };
    const settings: ClimateSettings = {
      status: fields.get('status') === 'MOTHBALLED' ? 'MOTHBALLED' : 'ACTIVE',
      climateControlled: controlled,
      minTemperature: number('minTemperature'),
      maxTemperature: number('maxTemperature'),
      minHumidity: number('minHumidity'),
      maxHumidity: number('maxHumidity'),
    };
    const inverted = (min: number | null, max: number | null) => min !== null && max !== null && min >= max;
    if (inverted(settings.minTemperature, settings.maxTemperature) || inverted(settings.minHumidity, settings.maxHumidity)) {
      setMessage('bounds');
      return;
    }
    setPending(true);
    setMessage(null);
    try {
      onSaved(await api.request('/admin/chambers/' + chamber.id + '/settings', {
        method: 'PUT', body: JSON.stringify(settings),
      }));
      setMessage('saved');
    } catch (error) {
      setMessage(error instanceof ApiError && error.status === 409 ? 'conflict' : 'failed');
    } finally {
      setPending(false);
    }
  }

  return <section className="workspace-panel">
    <h2>{t('Настройки камеры', 'Chamber settings')}</h2>
    <form className="form" onSubmit={save} onChange={() => setMessage(null)}>
      <label htmlFor="climate-status">{t('Статус камеры', 'Chamber status')}</label>
      <select id="climate-status" name="status" defaultValue={chamber.status} disabled={pending}>
        <option value="ACTIVE">{t('Активна', 'Active')}</option>
        <option value="MOTHBALLED">{t('Законсервирована', 'Mothballed')}</option>
      </select>
      <label><input type="checkbox" checked={controlled} onChange={event => setControlled(event.target.checked)}
        disabled={pending} />{' '}{t('Климат-контроль включён', 'Climate control enabled')}</label>
      {bounds.map(({ field, label, min, max }) => <div className="climate-field" key={field}>
        <label htmlFor={field}>{t(label[0], label[1])}</label>
        <input id={field} name={field} type="number" defaultValue={chamber[field] ?? ''}
          min={min} max={max} step="0.01" required={controlled} disabled={pending} />
      </div>)}
      <button disabled={pending}>{pending ? t('Сохраняем…', 'Saving…') : t('Сохранить настройки', 'Save settings')}</button>
      {message === 'saved' && <p role="status">{t('Настройки сохранены.', 'Settings saved.')}</p>}
      {message === 'bounds' && <p role="alert">{t('Минимум должен быть меньше максимума.',
        'Each minimum must be lower than its maximum.')}</p>}
      {message === 'conflict' && <p role="alert">{t('Камеру с размещёнными или зарезервированными коробками нельзя законсервировать.',
        'A chamber with occupied or reserved places cannot be mothballed.')}</p>}
      {message === 'failed' && <p role="alert">{t('Не удалось сохранить настройки.', 'Could not save settings.')}</p>}
    </form>
  </section>;
}
