// /login — two steps:
//   1. choose who you are (customer, cashier, pharmacist, admin)
//   2. email and password, with the form titled for that role
//
// The chosen role is a convenience: it is remembered in this browser so
// staff skip step 1 next time, and /login?role=pharmacist opens step 2
// directly. It is NOT security: the server checks the password first, then
// refuses the login if the account's real role is different (WRONG_ROLE).
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { UserRound, ScanBarcode, Stethoscope, ShieldCheck, ArrowLeft } from 'lucide-react';
import { api } from '../api/client';
import { setUser, homeFor } from '../store/authSlice';
import { Alert, Button } from '../components/ui';
import { TextField, useForm } from '../components/Field';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { PharmacyLogo } from '../components/PharmacyLogo';
import { t } from '../i18n';

// The four doors. Texts are English and translated with t() when shown.
const ROLES = {
  customer: {
    icon: UserRound,
    label: 'Customer',
    description: 'Order medicines online and collect them in the pharmacy.',
    title: 'Log in as a customer',
  },
  cashier: {
    icon: ScanBarcode,
    label: 'Cashier',
    description: 'Sell at the counter and hand over ready orders.',
    title: 'Log in as a cashier',
  },
  pharmacist: {
    icon: Stethoscope,
    label: 'Pharmacist',
    description: 'Approve orders, manage stock, batches and suppliers.',
    title: 'Log in as a pharmacist',
  },
  admin: {
    icon: ShieldCheck,
    label: 'Admin',
    description: 'Manage staff accounts, reports and the pharmacy info.',
    title: 'Log in as an admin',
  },
};

const STORAGE_KEY = 'pharmacy-login-role';

function loadSavedRole() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return ROLES[saved] ? saved : null;
  } catch {
    return null;
  }
}

function saveRole(role) {
  try {
    localStorage.setItem(STORAGE_KEY, role);
  } catch {
    // Storage blocked: the user simply chooses again next time.
  }
}

// Demo accounts from the seed. Shown only by the Vite dev server
// (import.meta.env.DEV); a production build removes this code entirely,
// and nothing here ever fills in the form.
const DEMO_EMAILS = {
  customer: 'customer@jasmin.example',
  cashier: 'cashier@jasmin.example',
  pharmacist: 'pharmacist@jasmin.example',
  admin: 'admin@jasmin.example',
};

export default function Login() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  // ?role=pharmacist in the address wins; otherwise the role chosen last time.
  const linkedRole = ROLES[searchParams.get('role')] ? searchParams.get('role') : null;
  const [role, setRole] = useState(linkedRole || loadSavedRole());
  const form = useForm({ email: '', password: '' });

  // A link to /login?role=... while this page is already open switches the form too.
  useEffect(() => {
    if (linkedRole) setRole(linkedRole);
  }, [linkedRole]);

  function chooseRole(newRole) {
    saveRole(newRole);
    setRole(newRole);
  }

  const handleSubmit = form.submit(async (values) => {
    const { user } = await api.post('/auth/login', { ...values, role });
    dispatch(setUser(user));
    // Go back to the page the user first asked for, or to their home page.
    navigate(location.state?.from || homeFor(user), { replace: true });
  });

  return (
    <div className="auth-page">
      <div className={`card card-lg auth-card ${role ? '' : 'auth-card-wide'}`}>
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 16 }}>
          <Link to="/" className="auth-home-link" aria-label={t('Pharmacie du Jasmin, home page')}>
            <PharmacyLogo size={24} />
          </Link>
          <LanguageSwitcher />
        </div>

        {!role ? (
          // ------------------------- Step 1: who are you? -------------------------
          <>
            <h1>{t('Log in')}</h1>
            <p className="text-secondary" style={{ marginBottom: 16 }}>
              {t('Pharmacie du Jasmin. Choose how you use the pharmacy.')}
            </p>
            <div className="role-grid">
              {Object.entries(ROLES).map(([key, { icon: Icon, label, description }]) => (
                <button key={key} type="button" className="role-choice" onClick={() => chooseRole(key)}>
                  <Icon size={24} aria-hidden="true" />
                  <span className="role-choice-label">{t(label)}</span>
                  <span className="caption">{t(description)}</span>
                </button>
              ))}
            </div>
          </>
        ) : (
          // ------------------------- Step 2: email and password -------------------------
          <>
            <button type="button" className="link-button" onClick={() => setRole(null)}>
              <ArrowLeft size={16} aria-hidden="true" />
              {t('Change role')}
            </button>
            <h1 style={{ marginTop: 8 }}>{t(ROLES[role].title)}</h1>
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

              {/* Registration is for customers only; staff accounts are created by the admin. */}
              {role === 'customer' && (
                <p className="caption">
                  {t('New customer?')} <Link to="/register">{t('Create an account')}</Link>
                </p>
              )}

              {import.meta.env.DEV && (
                <p className="caption">
                  {t('Development only. Demo account: {email}, password {password}', { email: DEMO_EMAILS[role], password: 'Pharma2026!' })}
                </p>
              )}
            </form>
          </>
        )}
      </div>
    </div>
  );
}
