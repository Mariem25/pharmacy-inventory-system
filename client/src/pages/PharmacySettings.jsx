// /admin/pharmacy — the admin edits the pharmacy info page: contact,
// map position, opening hours, on-duty days and the note.
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { api } from '../api/client';
import { useApi } from '../hooks/useApi';
import { showToast } from '../store/toastSlice';
import { Alert, Button, PageHeader } from '../components/ui';
import { TextAreaField, TextField, useForm } from '../components/Field';
import { ErrorState, SkeletonBlocks } from '../components/States';
import { dayName } from './PharmacyInfo';
import { t } from '../i18n';

export default function PharmacySettings() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { data, loading, error, reload } = useApi(() => api.get('/pharmacy'), []);
  const form = useForm({ name: '', phone: '', email: '', address: '', latitude: '', longitude: '', hours_note: '' });
  const [hours, setHours] = useState([]);

  // Copy what the server sent into the form once it has loaded.
  useEffect(() => {
    if (!data) return;
    const p = data.pharmacy;
    form.setValues({
      name: p.name,
      phone: p.phone,
      email: p.email,
      address: p.address,
      latitude: String(p.latitude),
      longitude: String(p.longitude),
      hours_note: p.hours_note || '',
    });
    setHours(data.hours.map((day) => ({ ...day, opens_at: day.opens_at || '08:00', closes_at: day.closes_at || '19:00' })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const updateDay = (dayOfWeek, field, value) =>
    setHours((current) => current.map((day) => (day.day_of_week === dayOfWeek ? { ...day, [field]: value } : day)));

  const handleSubmit = form.submit(async (values) => {
    await api.put('/pharmacy', { ...values, hours });
    dispatch(showToast(t('Pharmacy info saved')));
    navigate('/pharmacy');
  });

  const breadcrumb = [{ label: t('Our pharmacy'), to: '/pharmacy' }, { label: t('Edit pharmacy info') }];

  if (loading) {
    return (
      <>
        <PageHeader title={t('Edit pharmacy info')} breadcrumb={breadcrumb} />
        <div style={{ maxWidth: 560 }}>
          <SkeletonBlocks count={6} />
        </div>
      </>
    );
  }
  if (error) {
    return (
      <>
        <PageHeader title={t('Edit pharmacy info')} breadcrumb={breadcrumb} />
        <ErrorState error={error} onRetry={reload} />
      </>
    );
  }

  // The server names the day whose times are wrong as hours_<day number>.
  const dayError = (dayOfWeek) => form.errors[`hours_${dayOfWeek}`];

  return (
    <>
      <PageHeader title={t('Edit pharmacy info')} breadcrumb={breadcrumb} />

      <form className="stack" onSubmit={handleSubmit} noValidate>
        {form.error && <Alert type="error">{form.error}</Alert>}

        <div className="form">
          <TextField label={t('Pharmacy name')} required error={form.errors.name} {...form.field('name')} />
          <TextField label={t('Phone')} type="tel" required error={form.errors.phone} {...form.field('phone')} />
          <TextField label={t('Email')} type="email" required error={form.errors.email} {...form.field('email')} />
          <TextField label={t('Address')} required error={form.errors.address} {...form.field('address')} />
          <TextField
            label={t('Latitude')}
            required
            numeric
            help={t('For the map. Example: 36.806500. In Google Maps, right-click the pharmacy to copy its coordinates.')}
            error={form.errors.latitude}
            {...form.field('latitude')}
          />
          <TextField label={t('Longitude')} required numeric help={t('Example: 10.181500')} error={form.errors.longitude} {...form.field('longitude')} />
        </div>

        <h2>{t('Opening hours')}</h2>
        <div className="table-wrap" style={{ maxWidth: 760 }}>
          <table className="table">
            <thead>
              <tr>
                <th>{t('Day')}</th>
                <th>{t('Open')}</th>
                <th>{t('Opens at')}</th>
                <th>{t('Closes at')}</th>
                <th>{t('On duty (de garde)')}</th>
              </tr>
            </thead>
            <tbody>
              {hours.map((day) => {
                const name = dayName(day.day_of_week);
                return (
                  <tr key={day.day_of_week}>
                    <td>
                      {name}
                      {dayError(day.day_of_week) && (
                        <span className="field-error" role="alert" style={{ display: 'block' }}>
                          {dayError(day.day_of_week)}
                        </span>
                      )}
                    </td>
                    <td>
                      <label className="checkbox">
                        <input type="checkbox" checked={day.is_open} onChange={(event) => updateDay(day.day_of_week, 'is_open', event.target.checked)} />
                        <span className="visually-hidden">{name}: </span>{t('Open')}
                      </label>
                    </td>
                    <td>
                      <input
                        className="input input-small"
                        type="time"
                        aria-label={t('{day} opens at', { day: name })}
                        disabled={!day.is_open}
                        value={day.opens_at}
                        onChange={(event) => updateDay(day.day_of_week, 'opens_at', event.target.value)}
                      />
                    </td>
                    <td>
                      <input
                        className="input input-small"
                        type="time"
                        aria-label={t('{day} closes at', { day: name })}
                        disabled={!day.is_open}
                        value={day.closes_at}
                        onChange={(event) => updateDay(day.day_of_week, 'closes_at', event.target.value)}
                      />
                    </td>
                    <td>
                      <label className="checkbox">
                        <input type="checkbox" checked={day.is_on_duty} onChange={(event) => updateDay(day.day_of_week, 'is_on_duty', event.target.checked)} />
                        <span className="visually-hidden">{name}: </span>{t('On duty')}
                      </label>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="form">
          <TextAreaField
            label={t('Note under the opening hours')}
            help={t('For example how on-duty days work, or holiday closures.')}
            error={form.errors.hours_note}
            {...form.field('hours_note')}
          />
          <div className="form-actions">
            <Button type="submit" variant="primary" loading={form.submitting}>
              {t('Save pharmacy info')}
            </Button>
            <Button to="/pharmacy">{t('Cancel')}</Button>
          </div>
        </div>
      </form>
    </>
  );
}
