// /register — customers only. Staff accounts are created by the admin.
import { Link, useNavigate } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { api } from '../api/client';
import { setUser } from '../store/authSlice';
import { Alert, Button } from '../components/ui';
import { TextField, useForm } from '../components/Field';

export default function Register() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const form = useForm({ name: '', email: '', phone: '', password: '' });

  const handleSubmit = form.submit(async (values) => {
    const { user } = await api.post('/auth/register', values);
    dispatch(setUser(user)); // the server logged the new customer in
    navigate('/products', { replace: true });
  });

  return (
    <div className="auth-page">
      <div className="card card-lg auth-card">
        <h1>Create an account</h1>
        <p className="text-secondary" style={{ marginBottom: 16 }}>
          Order online, pay and collect in the pharmacy.
        </p>
        <form className="form" onSubmit={handleSubmit} noValidate>
          {form.error && <Alert type="error">{form.error}</Alert>}
          <TextField label="Full name" autoComplete="name" required error={form.errors.name} {...form.field('name')} />
          <TextField label="Email" type="email" autoComplete="email" required error={form.errors.email} {...form.field('email')} />
          <TextField
            label="Phone"
            type="tel"
            autoComplete="tel"
            help="Optional. Used to tell you when your order is ready."
            error={form.errors.phone}
            {...form.field('phone')}
          />
          <TextField
            label="Password"
            type="password"
            autoComplete="new-password"
            required
            help="At least 8 characters."
            error={form.errors.password}
            {...form.field('password')}
          />
          <Button type="submit" variant="primary" block loading={form.submitting}>
            Create account
          </Button>
          <p className="caption">
            Already have an account? <Link to="/login">Log in</Link>
          </p>
        </form>
      </div>
    </div>
  );
}
