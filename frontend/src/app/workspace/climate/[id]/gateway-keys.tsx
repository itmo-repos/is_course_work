import { useState, type FormEvent } from 'react';
import { useApp } from '@/components/providers';
import { api } from '@/lib/api.mjs';
import { useApiData } from '@/lib/use-api-data';
import { EventTime } from '../../event-time';

type GatewayKey = { id: number; name: string; issuedAt: string };
type IssuedKey = { key: GatewayKey; token: string };

export function GatewayKeys({ chamberId }: { chamberId: number }) {
  const { t } = useApp();
  const path = '/admin/chambers/' + chamberId + '/gateway-keys';
  const { data, failed, reload } = useApiData<GatewayKey[]>(path);
  const [name, setName] = useState('');
  const [issued, setIssued] = useState<IssuedKey | null>(null);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<'issue' | 'revoke' | 'revoked' | null>(null);

  async function issue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || issued || !name.trim()) return;
    setPending(true);
    setMessage(null);
    try {
      setIssued(await api.request(path, { method: 'POST', body: JSON.stringify({ name: name.trim() }) }));
      setName('');
    } catch {
      setMessage('issue');
    } finally {
      reload();
      setPending(false);
    }
  }

  async function revoke(id: number) {
    if (pending || confirmId !== id) return;
    setPending(true);
    setMessage(null);
    try {
      await api.request('/admin/gateway-keys/' + id, { method: 'DELETE' });
      setIssued(value => value?.key.id === id ? null : value);
      setMessage('revoked');
    } catch {
      setMessage('revoke');
    } finally {
      setConfirmId(null);
      reload();
      setPending(false);
    }
  }

  return <section className="workspace-panel">
    <div className="workspace-section-heading">
      <h2>{t('Ключи шлюза', 'Gateway keys')}</h2>
      <button className="secondary" type="button" disabled={pending} onClick={reload}>{t('Обновить список', 'Refresh list')}</button>
    </div>
    {issued ? <div className="form">
      <label htmlFor="issued-gateway-key">{t('Новый ключ шлюза', 'New gateway key')}</label>
      <input id="issued-gateway-key" value={issued.token} readOnly onFocus={event => event.currentTarget.select()} />
      <p>{t('Скопируйте ключ сейчас. После закрытия он больше не будет показан.',
        'Copy the key now. Once dismissed, it will no longer be shown.')}</p>
      <button className="secondary" type="button" onClick={() => setIssued(null)}>{t('Скрыть ключ', 'Hide key')}</button>
    </div> : <form className="form" onSubmit={issue}>
      <label htmlFor="gateway-name">{t('Название ключа', 'Key name')}</label>
      <input id="gateway-name" value={name} onChange={event => setName(event.target.value)} maxLength={100} required disabled={pending} />
      <button disabled={pending || !name.trim()}>{t('Выпустить ключ', 'Issue key')}</button>
    </form>}
    {message === 'issue' && <p role="alert">{t('Не удалось выпустить ключ. Проверьте обновлённый список.',
      'Could not issue the key. Check the refreshed list.')}</p>}
    {message === 'revoke' && <p role="alert">{t('Не удалось отозвать ключ. Проверьте обновлённый список.',
      'Could not revoke the key. Check the refreshed list.')}</p>}
    {message === 'revoked' && <p role="status">{t('Ключ отозван.', 'Key revoked.')}</p>}
    {failed ? <p role="alert">{t('Не удалось загрузить ключи.', 'Could not load keys.')}</p>
      : !data ? <p role="status">{t('Загрузка ключей…', 'Loading keys…')}</p>
      : !data.length ? <p>{t('Ключей пока нет.', 'No keys yet.')}</p>
      : <table>
        <thead><tr><th>{t('Название', 'Name')}</th><th>{t('Выпущен', 'Issued')}</th><th>{t('Действия', 'Actions')}</th></tr></thead>
        <tbody>{data.map(key => <tr key={key.id}>
          <td>{key.name}</td><td><EventTime value={key.issuedAt} /></td>
          <td>{confirmId === key.id ? <div className="workspace-actions">
            <button type="button" disabled={pending} onClick={() => revoke(key.id)}>{t('Подтвердить отзыв', 'Confirm revoke')}</button>
            <button type="button" className="secondary" disabled={pending}
              onClick={() => setConfirmId(null)}>{t('Отмена', 'Cancel')}</button>
          </div> : <button type="button" className="secondary" disabled={pending}
            onClick={() => setConfirmId(key.id)}>{t('Отозвать', 'Revoke')}</button>}</td>
        </tr>)}</tbody>
      </table>}
  </section>;
}
