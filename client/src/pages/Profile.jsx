// /profile — edit own details and change own password (all roles).
import { useDispatch, useSelector } from 'react-redux';
import { api } from '../api/client';
import { setUser } from '../store/authSlice';
import { showToast } from '../store/toastSlice';
import { Alert, Button, PageHeader } from '../components/ui';
import { TextField, useForm } from '../components/Field';
import { ROLE_LABELS } from '../format';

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
    dispatch(showToast('Profile saved'));
  });

  const savePassword = password.submit(async (values) => {
    await api.put('/auth/password', values);
    password.setValues({ current_password: '', new_password: '' });
    dispatch(showToast('Password changed'));
  });

  return (
    <>
      <PageHeader title="Profile" />

      <div className="stack" style={{ maxWidth: 560 }}>
        <section className="card card-lg">
          <h2 style={{ marginBottom: 16 }}>Your details</h2>
          <form className="form" onSubmit={saveDetails} noValidate>
            {details.error && <Alert type="error">{details.error}</Alert>}
            <TextField label="Email" value={user.email} disabled readOnly help={`Role: ${ROLE_LABELS[user.role]}. The email cannot be changed.`} />
            <TextField label="Full name" required autoComplete="name" error={details.errors.name} {...details.field('name')} />
            <TextField
              label="Phone"
              type="tel"
              autoComplete="tel"
              required={isCustomer}
              help="One account per phone number."
              error={details.errors.phone}
              {...details.field('phone')}
            />
            <TextField
              label="Date of birth"
              type="date"
              autoComplete="bday"
              required={isCustomer}
              error={details.errors.date_of_birth}
              {...details.field('date_of_birth')}
            />
            <TextField
              label="Address"
              autoComplete="street-address"
              required={isCustomer}
              error={details.errors.address}
              {...details.field('address')}
            />
            <div className="form-actions">
              <Button type="submit" variant="primary" loading={details.submitting}>
                Save details
              </Button>
            </div>
          </form>
        </section>

        <section className="card card-lg">
          <h2 style={{ marginBottom: 16 }}>Change password</h2>
          <form className="form" onSubmit={savePassword} noValidate>
            {password.error && <Alert type="error">{password.error}</Alert>}
            <TextField
              label="Current password"
              type="password"
              required
              autoComplete="current-password"
              error={password.errors.current_password}
              {...password.field('current_password')}
            />
            <TextField
              label="New password"
              type="password"
              required
              autoComplete="new-password"
              help="At least 8 characters."
              error={password.errors.new_password}
              {...password.field('new_password')}
            />
            <div className="form-actions">
              <Button type="submit" loading={password.submitting}>
                Change password
              </Button>
            </div>
          </form>
        </section>
      </div>
    </>
  );
}
