// /register — customers only. Staff accounts are created by the admin.
import { Link, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { api } from '../api/client';
import { setUser } from '../store/authSlice';
import { Alert, Button } from '../components/ui';
import { TextField, useForm } from '../components/Field';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { PharmacyLogo } from '../components/PharmacyLogo';
import { t } from '../i18n';

export default function Register() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const form = useForm({ name: '', email: '', phone: '', date_of_birth: '', address: '', password: '' });
  const language = useSelector((state) => state.language.current);

  const handleSubmit = form.submit(async (values) => {
    // The language chosen on this page becomes the account's language.
    const { user } = await api.post('/auth/register', { ...values, language });
    dispatch(setUser(user)); // the server logged the new customer in
    navigate('/products', { replace: true });
  });

  return (
    <div className="auth-page">
      <div className="card card-lg auth-card">
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 16 }}>
          <Link to="/" className="auth-home-link" aria-label={t('Pharmacie du Jasmin, home page')}>
            <PharmacyLogo size={24} />
          </Link>
          <LanguageSwitcher />
        </div>
        <h1>{t('Create an account')}</h1>
        <p className="text-secondary" style={{ marginBottom: 16 }}>
          {t('Order online, pay and collect in the pharmacy.')}
        </p>
        <form className="form" onSubmit={handleSubmit} noValidate>
          {form.error && <Alert type="error">{form.error}</Alert>}
          <TextField label={t('Full name')} autoComplete="name" required error={form.errors.name} {...form.field('name')} />
          <TextField label={t('Email')} type="email" autoComplete="email" required error={form.errors.email} {...form.field('email')} />
          <TextField
            label={t('Phone')}
            type="tel"
            autoComplete="tel"
            required
            help={t('One account per phone number. The pharmacy calls it about your orders.')}
            error={form.errors.phone}
            {...form.field('phone')}
          />
          <TextField
            label={t('Date of birth')}
            type="date"
            autoComplete="bday"
            required
            help={t('You must be 18 or older to order.')}
            error={form.errors.date_of_birth}
            {...form.field('date_of_birth')}
          />
          <TextField
            label={t('Address')}
            autoComplete="street-address"
            required
            help={t('Street, number and city.')}
            error={form.errors.address}
            {...form.field('address')}
          />
          <TextField
            label={t('Password')}
            type="password"
            autoComplete="new-password"
            required
            help={t('At least 8 characters.')}
            error={form.errors.password}
            {...form.field('password')}
          />
          <Button type="submit" variant="primary" block loading={form.submitting}>
            {t('Create account')}
          </Button>
          <p className="caption">
            {t('Already have an account?')} <Link to="/login">{t('Log in')}</Link>
          </p>
        </form>
      </div>
    </div>
  );
}
