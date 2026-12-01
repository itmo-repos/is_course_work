import { useApp } from '@/components/providers';
import { useApiData } from '@/lib/use-api-data';
import { actors } from './report-definitions';

const optionPaths: Record<string, string> = {
  chamberId: '/engineer/chambers',
  depositorId: '/admin/depositors',
  countryCode: '/samples/countries',
};

type Choice = { id?: number; code?: string; legalName?: string; name?: string };

function LookupSelect({ field, label, activeDepositorsOnly }: { field: string; label: string; activeDepositorsOnly: boolean }) {
  const { t } = useApp();
  const options = useApiData<Choice[]>(optionPaths[field] + (field === 'depositorId' && activeDepositorsOnly ? '?status=ACTIVE' : ''));
  return <div className="report-field">
    <label htmlFor={'report-' + field}>{label}</label>
    <select id={'report-' + field} name={field} disabled={!options.data}>
      <option value="">{t('Все', 'All')}</option>
      {options.data?.map(item => {
        const value = item.id ?? item.code;
        const name = item.legalName ?? item.name;
        return <option key={value} value={value}>{field === 'chamberId' ? item.code + ' — ' : ''}{name}</option>;
      })}
    </select>
    {options.failed && <button className="secondary" type="button" onClick={options.reload}>
      {t('Повторить загрузку списка', 'Retry loading options')}
    </button>}
  </div>;
}

export function ReportSelect({ field, label, activeDepositorsOnly }: { field: string; label: string; activeDepositorsOnly: boolean }) {
  const { t } = useApp();
  if (field !== 'actorType') return <LookupSelect field={field} label={label} activeDepositorsOnly={activeDepositorsOnly} />;
  return <label className="report-field">{label}
    <select name={field}>
      <option value="">{t('Все', 'All')}</option>
      {Object.entries(actors).map(([code, label]) => <option key={code} value={code}>{t(...label)}</option>)}
    </select>
  </label>;
}
