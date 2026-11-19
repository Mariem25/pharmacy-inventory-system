// /login
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { api } from '../api/client';
import { setUser, homeFor } from '../store/authSlice';
import { Alert, Button } from '../components/ui';
import { TextField, useForm } from '../components/Field';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { t } from '../i18n';

export default function Login() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const form = useForm({ email: '', password: '' });

  const handleSubmit = form.submit(async (values) => {
    const { user } = await api.post('/auth/login', values);
    dispatch(setUser(user));
    // Go back to the page the user first asked for, or to their home page.
    navigate(location.state?.from || homeFor(user), { replace: true });
  });

  return (
    <div className="auth-page">
      <div className="card card-lg auth-card">
        <div className="row" style={{ justifyContent: 'flex-end', marginBottom: 8 }}>
          <LanguageSwitcher />
        </div>
        <h1>{t('Log in')}</h1>
        <p className="text-secondary" style={{ marginBottom: 16 }}>
          Pharmacie du Jasmin
        </p>
        <form className="form" onSubmit={handleSubmit} noValidate>
          {form.error && <Alert type="error">{form.error}</Alert>}
          <TextField label={t('Email')} type="email" autoComplete="email" required error={form.errors.email} {...form.field('email')} />
          <TextField
            label={t('Password')}
            type="password"
            autoComplete="current-password"
            required
            error={form.errors.password}
            {...form.field('password')}
          />
          <Button type="submit" variant="primary" block loading={form.submitting}>
            {t('Log in')}
          </Button>
          <p className="caption">
            {t('New customer?')} <Link to="/register">{t('Create an account')}</Link>
          </p>
        </form>
      </div>
    </div>
  );
}
