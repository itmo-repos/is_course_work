'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { PageHeader } from '@/components/page-header';
import { useApp } from '@/components/providers';
import { api, ApiError } from '@/lib/api.mjs';
import { roleLabels } from '@/lib/employee-roles';
import type { PageData } from '@/lib/types';
import { useApiData } from '@/lib/use-api-data';
import { Pagination } from '../../pagination';

type Employee = {
  id: number;
  fullName: string;
  email: string;
  phone: string | null;
  hiredAt: string;
  active: boolean;
  roles: string[];
};
type Role = { code: string; name: string };
type Change = { roles: string[] } | { active: boolean };

function EmployeeStatus({ active }: { active: boolean }) {
  const { t } = useApp();
  return <span className="workspace-status" data-status={active ? 'ACTIVE' : 'DISABLED'}>
    {active ? t('Активна', 'Active') : t('Отключена', 'Disabled')}
  </span>;
}

function EmployeeEditor({ employee, onSaved }: { employee: Employee; onSaved: (employee: Employee) => void }) {
  const { user, setUser, t } = useApp();
  const roles = useApiData<Role[]>('/admin/roles');
  const [selected, setSelected] = useState(employee.roles);
  const [busy, setBusy] = useState(false);
  const [confirmDisable, setConfirmDisable] = useState(false);
  const [notice, setNotice] = useState<'roles' | 'status' | 'conflict' | 'error'>();
  const ownAccount = user?.id === employee.id;
  const rolesChanged = selected.length !== employee.roles.length ||
    selected.some(code => !employee.roles.includes(code));

  async function save(change: Change) {
    if (busy) return;
    const changingRoles = 'roles' in change;
    setBusy(true);
    setNotice(undefined);
    try {
      const updated: Employee = await api.request(
        '/admin/employees/' + employee.id + (changingRoles ? '/roles' : '/status'),
        { method: changingRoles ? 'PUT' : 'PATCH', body: JSON.stringify(change) },
      );
      onSaved(updated);
      if (changingRoles) setSelected(updated.roles);
      setNotice(changingRoles ? 'roles' : 'status');
      if (ownAccount && user) setUser(updated.active ? { ...user, roles: updated.roles } : null);
    } catch (error) {
      setNotice(error instanceof ApiError && error.status === 409 ? 'conflict' : 'error');
    } finally {
      setBusy(false);
      setConfirmDisable(false);
    }
  }

  function saveRoles(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (roles.data && rolesChanged && !confirmDisable) void save({ roles: selected });
  }

  return <section className="workspace-panel" aria-label={t('Карточка сотрудника', 'Employee details')}>
    <h2>{employee.fullName}</h2>
    <dl className="workspace-facts batch-facts">
      <div><dt>Email</dt><dd>{employee.email}</dd></div>
      <div><dt>{t('Телефон', 'Phone')}</dt><dd>{employee.phone ?? '—'}</dd></div>
      <div><dt>{t('Дата найма', 'Hire date')}</dt><dd>{employee.hiredAt}</dd></div>
      <div><dt>{t('Учётная запись', 'Account')}</dt><dd><EmployeeStatus active={employee.active} /></dd></div>
    </dl>
    <form className="form" onSubmit={saveRoles}>
      {roles.failed ? <div role="alert">
        <p>{t('Не удалось загрузить роли.', 'Could not load roles.')}</p>
        <button type="button" className="secondary" onClick={roles.reload}>{t('Повторить', 'Retry')}</button>
      </div> : !roles.data ? <p role="status">{t('Загрузка ролей…', 'Loading roles…')}</p> : <>
        <fieldset className="employee-roles" disabled={busy || confirmDisable}>
          <legend>{t('Роли сотрудника', 'Employee roles')}</legend>
          {roles.data.map(role => <label key={role.code}>
            <input type="checkbox" checked={selected.includes(role.code)} onChange={event => {
              const checked = event.target.checked;
              setNotice(undefined);
              setSelected(current => checked ? [...current, role.code] : current.filter(code => code !== role.code));
            }} />{' '}{roleLabels[role.code] ? t(...roleLabels[role.code]) : role.name}
          </label>)}
        </fieldset>
        {ownAccount && employee.roles.includes('ADMIN') && !selected.includes('ADMIN') &&
          <p>{t('После сохранения вы потеряете доступ к администрированию.',
            'Saving will remove your access to administration.')}</p>}
        <button disabled={busy || confirmDisable || !rolesChanged}>{t('Сохранить роли', 'Save roles')}</button>
      </>}
    </form>
    <div className="employee-access">
      {confirmDisable ? <>
        <p>{t('Сотрудник выйдет из всех текущих сессий.',
          'The employee will be signed out of all current sessions.')}</p>
        <div className="workspace-actions">
          <button type="button" disabled={busy} onClick={() => save({ active: false })}>
            {t('Подтвердить отключение', 'Confirm disable')}
          </button>
          <button type="button" className="secondary" disabled={busy} onClick={() => setConfirmDisable(false)}>
            {t('Отмена', 'Cancel')}
          </button>
        </div>
      </> : <button type="button" className="secondary" disabled={busy}
        onClick={() => employee.active ? setConfirmDisable(true) : void save({ active: true })}>
        {employee.active ? t('Отключить учётную запись', 'Disable account') : t('Включить учётную запись', 'Enable account')}
      </button>}
    </div>
    {busy && <p role="status">{t('Сохраняем…', 'Saving…')}</p>}
    {notice === 'roles' && <p role="status">{t('Роли сохранены.', 'Roles saved.')}</p>}
    {notice === 'status' && <p role="status">{t('Статус учётной записи обновлён.', 'Account status updated.')}</p>}
    {notice === 'conflict' && <p role="alert">{t('Должен остаться хотя бы один активный администратор.',
      'At least one active administrator must remain.')}</p>}
    {notice === 'error' && <p role="alert">{t('Не удалось сохранить изменение. Обновите список, чтобы проверить результат.',
      'Could not save the change. Refresh the list to check the result.')}</p>}
  </section>;
}

function Employees() {
  const { t } = useApp();
  const [page, setPage] = useState(0);
  const [selectedId, setSelectedId] = useState<number>();
  const { data, setData, failed, reload } = useApiData<PageData<Employee>>('/admin/employees?size=20&page=' + page);
  const employee = data?.items.find(entry => entry.id === selectedId);

  function changePage(next: number) {
    setSelectedId(undefined);
    setPage(next);
    reload();
  }

  function update(updated: Employee) {
    setData(current => current && { ...current, items: current.items.map(entry => entry.id === updated.id ? updated : entry) });
  }

  return <>
    <section className="workspace-panel">
      <div className="workspace-section-heading">
        <h2>{t('Список сотрудников', 'Employee list')}</h2>
        <button type="button" className="secondary" onClick={reload}>{t('Обновить список', 'Refresh list')}</button>
      </div>
      {failed ? <p role="alert">{t('Не удалось загрузить сотрудников.', 'Could not load employees.')}</p>
        : !data ? <p role="status">{t('Загрузка сотрудников…', 'Loading employees…')}</p>
        : !data.items.length ? <p>{t('Сотрудников пока нет.', 'No employees yet.')}</p>
        : <>
          <table>
            <thead><tr>
              <th>{t('Сотрудник', 'Employee')}</th><th>Email</th><th>{t('Роли', 'Roles')}</th><th>{t('Статус', 'Status')}</th>
            </tr></thead>
            <tbody>{data.items.map(entry => <tr key={entry.id}>
              <td><button className="secondary" type="button" aria-pressed={selectedId === entry.id}
                onClick={() => setSelectedId(entry.id)}>{entry.fullName}</button></td>
              <td>{entry.email}</td>
              <td>{entry.roles.map(code => roleLabels[code] ? t(...roleLabels[code]) : code).join(', ') || '—'}</td>
              <td><EmployeeStatus active={entry.active} /></td>
            </tr>)}</tbody>
          </table>
          <Pagination data={data} onChange={changePage} />
        </>}
    </section>
    {employee && <EmployeeEditor key={employee.id} employee={employee} onSaved={update} />}
  </>;
}

export default function EmployeesPage() {
  const { t, user, authLoading } = useApp();
  const admin = user?.roles.includes('ADMIN');
  return <>
    {admin && <p className="workspace-crumb">
      <Link href="/workspace/admin">{t('Администрирование', 'Administration')}</Link>
    </p>}
    <PageHeader title={t('Сотрудники и роли', 'Employees and roles')} />
    {authLoading ? <p role="status">{t('Загрузка…', 'Loading…')}</p>
      : !user ? <Link href="/login">{t('Войти', 'Sign in')}</Link>
      : admin ? <Employees key={user.id} />
      : <p>{t('Раздел доступен только администратору.', 'Only administrators can access this section.')}</p>}
  </>;
}
