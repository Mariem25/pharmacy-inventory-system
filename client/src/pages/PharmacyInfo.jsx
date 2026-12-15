// /pharmacy — where the pharmacy is, how to reach it and when it is open.
// Everything shown here comes from the database (GET /api/pharmacy); the
// admin edits it on /admin/pharmacy.
import { useSelector } from 'react-redux';
import { Clock, ExternalLink, Moon } from 'lucide-react';
import { isStaff } from '../store/authSlice';
import { api } from '../api/client';
import { useApi } from '../hooks/useApi';
import { Alert, Badge, Button, PageHeader } from '../components/ui';
import { ErrorState, SkeletonBlocks } from '../components/States';
import { t } from '../i18n';
import { PublicReviews } from '../components/Reviews';

// English names; dayName() translates them.
export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const dayName = (dayOfWeek) => t(DAY_NAMES[dayOfWeek - 1]);

// JavaScript counts days from Sunday = 0; the database from Monday = 1.
export const todayNumber = () => ((new Date().getDay() + 6) % 7) + 1;

// Today's line of the week (also used by the public home page).
export const todayHours = (hours) => hours.find((day) => day.day_of_week === todayNumber());

// The storefront's "today" panel: mint when open, peach on a duty day,
// rose when closed (DESIGN.md, Storefront style, "Pharmacy page").
export function TodayPanel({ today }) {
  if (!today) return null;
  const tint = !today.is_open ? 'rose' : today.is_on_duty ? 'peach' : 'mint';
  const Icon = today.is_on_duty ? Moon : Clock;
  return (
    <div className={`today-panel tint-${tint}`} role="status">
      <span className="today-panel-icon" aria-hidden="true">
        <Icon size={22} />
      </span>
      <div>
        <p className="today-panel-title">
          {today.is_open ? t('Open today from {from} to {to}.', { from: today.opens_at, to: today.closes_at }) : t('Closed today.')}
        </p>
        {today.is_on_duty && <p>{t('The pharmacy is on duty (de garde) today.')}</p>}
      </div>
    </div>
  );
}

// Address of the embedded OpenStreetMap: a small box around the point, with a marker on it.
export function mapUrl(latitude, longitude) {
  const d = 0.004; // about 400 m each way
  const box = [longitude - d, latitude - d, longitude + d, latitude + d].join(',');
  return `https://www.openstreetmap.org/export/embed.html?bbox=${box}&layer=mapnik&marker=${latitude},${longitude}`;
}

export default function PharmacyInfo() {
  const user = useSelector((state) => state.auth.user);
  const storefront = !isStaff(user);
  const { data, loading, error, reload } = useApi(() => api.get('/pharmacy'), []);
  const editButton = user.role === 'admin' && <Button to="/admin/pharmacy">{t('Edit pharmacy info')}</Button>;

  if (loading) {
    return (
      <>
        <PageHeader title={t('Our pharmacy')} />
        <SkeletonBlocks count={5} />
      </>
    );
  }
  if (error) {
    return (
      <>
        <PageHeader title={t('Our pharmacy')} />
        <ErrorState error={error} onRetry={reload} />
      </>
    );
  }

  const { pharmacy, hours } = data;
  const today = todayHours(hours);

  const contact = (
    <section className="card card-lg">
      <h2 style={{ marginBottom: 12 }}>{t('Contact')}</h2>
      <dl className="detail-list">
        <dt>{t('Phone')}</dt>
        <dd>
          <a href={`tel:${pharmacy.phone}`}>{pharmacy.phone}</a>
        </dd>
        <dt>{t('Email')}</dt>
        <dd>
          <a href={`mailto:${pharmacy.email}`}>{pharmacy.email}</a>
        </dd>
        <dt>{t('Address')}</dt>
        <dd>{pharmacy.address}</dd>
      </dl>
    </section>
  );

  const map = (
    <section className="card card-lg stack">
      <h2>{t('Where to find us')}</h2>
      <iframe
        className="map-frame"
        title={t('Map showing {name}', { name: pharmacy.name })}
        src={mapUrl(pharmacy.latitude, pharmacy.longitude)}
        loading="lazy"
        referrerPolicy="no-referrer"
      />
      <div className="row row-wrap">
        <a
          className="btn btn-secondary"
          href={`https://www.google.com/maps?q=${pharmacy.latitude},${pharmacy.longitude}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          <ExternalLink size={16} aria-hidden="true" />
          {t('Open in Google Maps')}
        </a>
        <span className="caption">{t('Map data from OpenStreetMap. The link opens in a new tab.')}</span>
      </div>
    </section>
  );

  const week = (
    <section>
      <h2 style={{ marginBottom: 12 }}>{t('Opening hours')}</h2>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>{t('Day')}</th>
              <th>{t('Hours')}</th>
              <th>{t('On duty (de garde)')}</th>
            </tr>
          </thead>
          <tbody>
            {hours.map((day) => (
              <tr key={day.day_of_week} className={day.day_of_week === todayNumber() ? 'selected' : undefined}>
                <td>
                  {dayName(day.day_of_week)}
                  {day.day_of_week === todayNumber() && <span className="cell-sub">{t('Today')}</span>}
                </td>
                <td>{day.is_open ? `${day.opens_at} – ${day.closes_at}` : <Badge color="gray">{t('Closed')}</Badge>}</td>
                <td>{day.is_on_duty ? <Badge color="orange">{t('On duty')}</Badge> : <span className="text-secondary">{t('No')}</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pharmacy.hours_note && (
        <p className="caption" style={{ marginTop: 8 }}>
          {pharmacy.hours_note}
        </p>
      )}
    </section>
  );

  if (storefront) {
    return (
      <>
        <PageHeader title={pharmacy.name} />
        <div className="stack">
          <TodayPanel today={today} />
          <div className="pharmacy-grid">
            <div className="stack">
              {contact}
              {week}
            </div>
            {map}
          </div>
          <PublicReviews />
        </div>
      </>
    );
  }

  // Staff layout: unchanged (DESIGN.md, Staff style).
  return (
    <>
      <PageHeader title={pharmacy.name} action={editButton} />

      <div className="stack" style={{ maxWidth: 880 }}>
        {today &&
          (today.is_open ? (
            <Alert type={today.is_on_duty ? 'warning' : 'info'}>
              {t('Open today from {from} to {to}.', { from: today.opens_at, to: today.closes_at })}
              {today.is_on_duty && ' ' + t('The pharmacy is on duty (de garde) today.')}
            </Alert>
          ) : (
            <Alert type="warning">{t('Closed today.')}</Alert>
          ))}

        {contact}
        {map}
        {week}
        <PublicReviews />
      </div>
    </>
  );
}
