// /profile — edit own details and change own password (all roles).
import { useDispatch, useSelector } from 'react-redux';
import { api } from '../api/client';
import { setUser } from '../store/authSlice';
import { showToast } from '../store/toastSlice';
import { Alert, Button, PageHeader } from '../components/ui';
import { TextField, useForm } from '../components/Field';
import { ROLE_LABELS } from '../format';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { t } from '../i18n';

export default function Profile() {
  const dispatch = useDispatch();
  const user = useSelector((state) => state.auth.user);
  const isCustomer = user.role === 'customer'; // the contact details are required for customers only
  const details = useForm({
    name: user.name,
    phone: user.phone || '',
    date_of_birth: user.date_of_birth || '',
    address: user.address || '',
  });
  const password = useForm({ current_password: '', new_password: '' });

  const saveDetails = details.submit(async (values) => {
    const { user: updated } = await api.put('/auth/profile', values);
    dispatch(setUser(updated)); // the name in the sidebar / top bar updates at once
    dispatch(showToast(t('Profile saved')));
  });

  const savePassword = password.submit(async (values) => {
    await api.put('/auth/password', values);
    password.setValues({ current_password: '', new_password: '' });
    dispatch(showToast(t('Password changed')));
  });

  return (
    <>
      <PageHeader title={t('Profile')} />

      <div className="stack" style={{ maxWidth: 560 }}>
        <section className="card card-lg">
          <h2 style={{ marginBottom: 16 }}>{t('Your details')}</h2>
          <form className="form" onSubmit={saveDetails} noValidate>
            {details.error && <Alert type="error">{details.error}</Alert>}
            <TextField label={t('Email')} value={user.email} disabled readOnly help={t('Role: {role}. The email cannot be changed.', { role: ROLE_LABELS[user.role] })} />
            <TextField label={t('Full name')} required autoComplete="name" error={details.errors.name} {...details.field('name')} />
            <TextField
              label={t('Phone')}
              type="tel"
              autoComplete="tel"
              required={isCustomer}
              help={t('One account per phone number.')}
              error={details.errors.phone}
              {...details.field('phone')}
            />
            <TextField
              label={t('Date of birth')}
              type="date"
              autoComplete="bday"
              required={isCustomer}
              error={details.errors.date_of_birth}
              {...details.field('date_of_birth')}
            />
            <TextField
              label={t('Address')}
              autoComplete="street-address"
              required={isCustomer}
              error={details.errors.address}
              {...details.field('address')}
            />
            <div className="form-actions">
              <Button type="submit" variant="primary" loading={details.submitting}>
                {t('Save details')}
              </Button>
            </div>
          </form>
        </section>

        <section className="card card-lg stack">
          <h2>{t('Language')}</h2>
          <p className="text-secondary">{t('The interface language is saved with your account.')}</p>
          <div>
            <LanguageSwitcher />
          </div>
        </section>

        <section className="card card-lg">
          <h2 style={{ marginBottom: 16 }}>{t('Change password')}</h2>
          <form className="form" onSubmit={savePassword} noValidate>
            {password.error && <Alert type="error">{password.error}</Alert>}
            <TextField
              label={t('Current password')}
              type="password"
              required
              autoComplete="current-password"
              error={password.errors.current_password}
              {...password.field('current_password')}
            />
            <TextField
              label={t('New password')}
              type="password"
              required
              autoComplete="new-password"
              help={t('At least 8 characters.')}
              error={password.errors.new_password}
              {...password.field('new_password')}
            />
            <div className="form-actions">
              <Button type="submit" loading={password.submitting}>
                {t('Change password')}
              </Button>
            </div>
          </form>
        </section>
      </div>
    </>
  );
}
