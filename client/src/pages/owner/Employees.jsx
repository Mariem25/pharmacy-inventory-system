// /owner/employees — staff list with salaries (owner only), add and edit.
// Deactivating = status "left": the account can no longer log in, and its
// history (sales, approvals, shifts) stays. Nobody is ever deleted.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { CalendarDays, Plus } from 'lucide-react';
import { api } from '../../api/client';
import { useApi } from '../../hooks/useApi';
import { showToast } from '../../store/toastSlice';
import { Alert, Badge, Button, PageHeader } from '../../components/ui';
import { DataTable } from '../../components/States';
import { Modal } from '../../components/Modal';
import { SelectField, TextField, useForm } from '../../components/Field';
import { formatDate, formatMoney, pluralize, ROLE_LABELS } from '../../format';
import { t } from '../../i18n';
import { EMPLOYMENT_STATUSES, employmentColor, employmentLabel } from '../../owner/labels';

const STAFF_ROLES = ['cashier', 'pharmacist', 'admin'];
const today = () => new Date().toISOString().slice(0, 10);

export function EmployeeDialog({ employee, onDone, onClose }) {
  const dispatch = useDispatch();
  const me = useSelector((state) => state.auth.user);
  const isNew = !employee;
  const isMe = employee?.id === me.id;
  const form = useForm(
    employee
      ? { ...employee, phone: employee.phone || '', hire_date: formatDate(employee.hire_date), monthly_salary: employee.monthly_salary ?? '' }
      : { name: '', email: '', password: '', phone: '', role: 'cashier', hire_date: today(), monthly_salary: '', employment_status: 'active' }
  );

  const handleSubmit = form.submit(async (values) => {
    const body = {
      name: values.name,
      phone: values.phone,
      role: values.role,
      hire_date: values.hire_date,
      monthly_salary: values.monthly_salary,
      employment_status: values.employment_status,
    };
    if (isNew) {
      await api.post('/owner/employees', { ...body, email: values.email, password: values.password });
      dispatch(showToast(t('{name} was added to the team.', { name: values.name })));
    } else {
      await api.put(`/owner/employees/${employee.id}`, body);
      dispatch(showToast(t('{name} was updated.', { name: values.name })));
    }
    onDone();
  });

  return (
    <Modal title={isNew ? t('Add employee') : t('Edit employee')} onClose={onClose}>
      <form className="stack" onSubmit={handleSubmit} noValidate>
        {form.error && <Alert type="error">{form.error}</Alert>}
        <TextField label={t('Full name')} required error={form.errors.name} {...form.field('name')} />
        {isNew && (
          <>
            <TextField label={t('Email')} type="email" required autoComplete="off" error={form.errors.email} {...form.field('email')} />
            <TextField
              label={t('Temporary password')}
              type="password"
              required
              autoComplete="new-password"
              help={t('At least 8 characters. The person can change it on their Profile page.')}
              error={form.errors.password}
              {...form.field('password')}
            />
          </>
        )}
        <TextField label={t('Phone')} type="tel" error={form.errors.phone} {...form.field('phone')} />
        <div className="split">
          <SelectField
            label={t('Role')}
            required
            disabled={isMe}
            options={STAFF_ROLES.map((role) => ({ value: role, label: ROLE_LABELS[role] }))}
            error={form.errors.role}
            {...form.field('role')}
          />
          <SelectField
            label={t('Status')}
            required
            disabled={isMe}
            options={EMPLOYMENT_STATUSES.map((status) => ({ value: status, label: employmentLabel(status) }))}
            error={form.errors.employment_status}
            {...form.field('employment_status')}
          />
        </div>
        <div className="split">
          <TextField label={t('Hire date')} type="date" required error={form.errors.hire_date} {...form.field('hire_date')} />
          <TextField
            label={t('Monthly salary (TND)')}
            numeric
            inputMode="decimal"
            required
            error={form.errors.monthly_salary}
            {...form.field('monthly_salary')}
          />
        </div>
        {form.values.employment_status === 'left' && !isMe && (
          <Alert type="warning">{t('This deactivates the account: the person can no longer log in. Their history is kept.')}</Alert>
        )}
        <div className="modal-actions">
          <Button onClick={onClose}>{t('Cancel')}</Button>
          <Button type="submit" variant="primary" loading={form.submitting}>
            {isNew ? t('Add employee') : t('Save')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export default function Employees() {
  const { data, loading, error, reload } = useApi(() => api.get('/owner/employees'), []);
  const employees = data?.employees || [];
  const [editing, setEditing] = useState(null); // null, 'new' or an employee
  const payroll = employees.filter((e) => e.employment_status !== 'left').reduce((sum, e) => sum + Number(e.monthly_salary || 0), 0);

  return (
    <>
      <PageHeader
        title={t('Employees')}
        action={
          <div className="row">
            <Button icon={CalendarDays} to="/owner/schedule">{t('Shift schedule')}</Button>
            <Button variant="primary" icon={Plus} onClick={() => setEditing('new')}>{t('Add employee')}</Button>
          </div>
        }
      />
      <div className="toolbar">
        <span className="caption">{t('Monthly payroll (active and on leave): {amount}', { amount: formatMoney(payroll) })}</span>
        {data && <span className="toolbar-count">{pluralize(employees.length, 'employee')}</span>}
      </div>
      <DataTable
        columns={[
          { label: 'Name' }, { label: 'Role' }, { label: 'Phone' }, { label: 'Hire date' }, { label: 'Status' },
          { label: 'Monthly salary', num: true }, { label: '' },
        ]}
        loading={loading}
        error={error}
        onRetry={reload}
        isEmpty={employees.length === 0}
        emptyMessage={t('No employees yet.')}
      >
        {employees.map((employee) => (
          <tr key={employee.id} className="data-row">
            <td>
              <Link to={`/owner/employees/${employee.id}`}>{employee.name}</Link>
              <div className="caption">{employee.email}</div>
            </td>
            <td>{ROLE_LABELS[employee.role]}</td>
            <td className="nowrap">{employee.phone || '—'}</td>
            <td className="nowrap">{formatDate(employee.hire_date)}</td>
            <td>
              <Badge color={employmentColor(employee.employment_status)}>{employmentLabel(employee.employment_status)}</Badge>
            </td>
            <td className="num">{employee.monthly_salary === null ? '—' : formatMoney(employee.monthly_salary)}</td>
            <td className="num">
              <Button small onClick={() => setEditing(employee)}>{t('Edit')}</Button>
            </td>
          </tr>
        ))}
      </DataTable>
      {editing && (
        <EmployeeDialog
          employee={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            reload();
          }}
        />
      )}
    </>
  );
}
