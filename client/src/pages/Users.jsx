// /admin/users — the admin creates staff accounts and changes roles.
import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Plus } from 'lucide-react';
import { api } from '../api/client';
import { useApi } from '../hooks/useApi';
import { showToast } from '../store/toastSlice';
import { Alert, Badge, Button, PageHeader } from '../components/ui';
import { DataTable } from '../components/States';
import { ConfirmDialog, Modal } from '../components/Modal';
import { SelectField, TextField, useForm } from '../components/Field';
import { formatDate, pluralize, ROLE_LABELS } from '../format';
import { t } from '../i18n';

// A function, not a constant: the labels must be read in the current language each time.
const staffRoleOptions = () => ['cashier', 'pharmacist', 'admin'].map((role) => ({ value: role, label: ROLE_LABELS[role] }));
const ALL_ROLES = ['customer', 'cashier', 'pharmacist', 'admin'];
const ROLE_COLORS = { admin: 'blue', pharmacist: 'green', cashier: 'yellow', customer: 'gray' };

function NewStaffDialog({ onDone, onClose }) {
  const dispatch = useDispatch();
  const form = useForm({ name: '', email: '', phone: '', role: 'cashier', password: '' });

  const handleSubmit = form.submit(async (values) => {
    await api.post('/users', values);
    dispatch(showToast(t('Staff account created: {name} ({role})', { name: values.name, role: ROLE_LABELS[values.role] })));
    onDone();
  });

  return (
    <Modal title={t('Add staff account')} onClose={onClose}>
      <form className="stack" onSubmit={handleSubmit} noValidate>
        {form.error && <Alert type="error">{form.error}</Alert>}
        <TextField label={t('Full name')} required error={form.errors.name} {...form.field('name')} />
        <TextField label={t('Email')} type="email" required autoComplete="off" error={form.errors.email} {...form.field('email')} />
        <TextField label={t('Phone')} type="tel" error={form.errors.phone} {...form.field('phone')} />
        <SelectField label={t('Role')} required options={staffRoleOptions()} error={form.errors.role} {...form.field('role')} />
        <TextField
          label={t('Temporary password')}
          type="password"
          required
          autoComplete="new-password"
          help={t('At least 8 characters. The person can change it on their Profile page.')}
          error={form.errors.password}
          {...form.field('password')}
        />
        <div className="modal-actions">
          <Button onClick={onClose}>{t('Cancel')}</Button>
          <Button type="submit" variant="primary" loading={form.submitting}>
            {t('Create account')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export default function Users() {
  const dispatch = useDispatch();
  const me = useSelector((state) => state.auth.user);
  const { data, loading, error, reload } = useApi(() => api.get('/users'), []);
  const users = data?.users || [];
  const [adding, setAdding] = useState(false);
  const [roleChange, setRoleChange] = useState(null); // { user, role }
  const [busy, setBusy] = useState(false);
  const [roleError, setRoleError] = useState('');

  async function confirmRoleChange() {
    setBusy(true);
    setRoleError('');
    try {
      await api.put(`/users/${roleChange.user.id}/role`, { role: roleChange.role });
      dispatch(showToast(t('{name} is now {role}', { name: roleChange.user.name, role: ROLE_LABELS[roleChange.role] })));
      setRoleChange(null);
      reload();
    } catch (err) {
      setRoleError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        title={t('Users')}
        action={
          <Button variant="primary" icon={Plus} onClick={() => setAdding(true)}>
            {t('Add staff account')}
          </Button>
        }
      />

      <div className="toolbar">
        <span className="caption">{t('Customers register themselves. Staff accounts are created here.')}</span>
        {data && <span className="toolbar-count">{pluralize(users.length, 'user')}</span>}
      </div>

      <DataTable
        columns={[{ label: 'Name' }, { label: 'Email' }, { label: 'Phone' }, { label: 'Role' }, { label: 'Created' }, { label: 'Change role' }]}
        loading={loading}
        error={error}
        onRetry={reload}
        isEmpty={users.length === 0}
        emptyMessage={t('No users yet.')}
      >
        {users.map((user) => (
          <tr key={user.id} className="data-row">
            <td>
              {user.name} {user.id === me.id && <span className="caption">{t('(you)')}</span>}
            </td>
            <td>{user.email}</td>
            <td className="nowrap">{user.phone || '—'}</td>
            <td>
              <Badge color={ROLE_COLORS[user.role]}>{ROLE_LABELS[user.role]}</Badge>
            </td>
            <td className="nowrap">{formatDate(user.created_at)}</td>
            <td>
              {user.id === me.id ? (
                <span className="caption">{t('You cannot change your own role')}</span>
              ) : (
                <select
                  className="input input-small"
                  style={{ width: 150 }}
                  aria-label={t('Role of {name}', { name: user.name })}
                  value={user.role}
                  onChange={(event) => {
                    setRoleError('');
                    setRoleChange({ user, role: event.target.value });
                  }}
                >
                  {ALL_ROLES.map((role) => (
                    <option key={role} value={role}>
                      {ROLE_LABELS[role]}
                    </option>
                  ))}
                </select>
              )}
            </td>
          </tr>
        ))}
      </DataTable>

      {adding && (
        <NewStaffDialog
          onClose={() => setAdding(false)}
          onDone={() => {
            setAdding(false);
            reload();
          }}
        />
      )}

      {roleChange && (
        <ConfirmDialog
          title={t('Change role')}
          confirmLabel={t('Make {role}', { role: ROLE_LABELS[roleChange.role] })}
          loading={busy}
          error={roleError}
          onConfirm={confirmRoleChange}
          onClose={() => setRoleChange(null)}
        >
          {t('{name} changes from {from} to {to}. The new permissions apply the next time they open the app.', {
            name: roleChange.user.name,
            from: ROLE_LABELS[roleChange.user.role],
            to: ROLE_LABELS[roleChange.role],
          })}
        </ConfirmDialog>
      )}
    </>
  );
}
