// /pharmacy — where the pharmacy is, how to reach it and when it is open.
// Everything shown here comes from the database (GET /api/pharmacy); the
// admin edits it on /admin/pharmacy.
import { useSelector } from 'react-redux';
import { ExternalLink } from 'lucide-react';
import { api } from '../api/client';
import { useApi } from '../hooks/useApi';
import { Alert, Badge, Button, PageHeader } from '../components/ui';
import { ErrorState, SkeletonBlocks } from '../components/States';

export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

// JavaScript counts days from Sunday = 0; the database from Monday = 1.
const todayNumber = () => ((new Date().getDay() + 6) % 7) + 1;

// Address of the embedded OpenStreetMap: a small box around the point, with a marker on it.
function mapUrl(latitude, longitude) {
  const d = 0.004; // about 400 m each way
  const box = [longitude - d, latitude - d, longitude + d, latitude + d].join(',');
  return `https://www.openstreetmap.org/export/embed.html?bbox=${box}&layer=mapnik&marker=${latitude},${longitude}`;
}

export default function PharmacyInfo() {
  const user = useSelector((state) => state.auth.user);
  const { data, loading, error, reload } = useApi(() => api.get('/pharmacy'), []);
  const editButton = user.role === 'admin' && <Button to="/admin/pharmacy">Edit pharmacy info</Button>;

  if (loading) {
    return (
      <>
        <PageHeader title="Our pharmacy" />
        <SkeletonBlocks count={5} />
      </>
    );
  }
  if (error) {
    return (
      <>
        <PageHeader title="Our pharmacy" />
        <ErrorState error={error} onRetry={reload} />
      </>
    );
  }

  const { pharmacy, hours } = data;
  const today = hours.find((day) => day.day_of_week === todayNumber());

  return (
    <>
      <PageHeader title={pharmacy.name} action={editButton} />

      <div className="stack" style={{ maxWidth: 880 }}>
        {today &&
          (today.is_open ? (
            <Alert type={today.is_on_duty ? 'warning' : 'info'}>
              Open today from {today.opens_at} to {today.closes_at}.
              {today.is_on_duty && ' The pharmacy is on duty (de garde) today.'}
            </Alert>
          ) : (
            <Alert type="warning">Closed today.</Alert>
          ))}

        <section className="card card-lg">
          <h2 style={{ marginBottom: 12 }}>Contact</h2>
          <dl className="detail-list">
            <dt>Phone</dt>
            <dd>
              <a href={`tel:${pharmacy.phone}`}>{pharmacy.phone}</a>
            </dd>
            <dt>Email</dt>
            <dd>
              <a href={`mailto:${pharmacy.email}`}>{pharmacy.email}</a>
            </dd>
            <dt>Address</dt>
            <dd>{pharmacy.address}</dd>
          </dl>
        </section>

        <section className="card card-lg stack">
          <h2>Where to find us</h2>
          <iframe
            className="map-frame"
            title={`Map showing ${pharmacy.name}`}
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
              Open in Google Maps
            </a>
            <span className="caption">Map data from OpenStreetMap. The link opens in a new tab.</span>
          </div>
        </section>

        <section>
          <h2 style={{ marginBottom: 12 }}>Opening hours</h2>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Day</th>
                  <th>Hours</th>
                  <th>On duty (de garde)</th>
                </tr>
              </thead>
              <tbody>
                {hours.map((day) => (
                  <tr key={day.day_of_week} className={day.day_of_week === todayNumber() ? 'selected' : undefined}>
                    <td>
                      {DAY_NAMES[day.day_of_week - 1]}
                      {day.day_of_week === todayNumber() && <span className="cell-sub">Today</span>}
                    </td>
                    <td>{day.is_open ? `${day.opens_at} – ${day.closes_at}` : <Badge color="gray">Closed</Badge>}</td>
                    <td>{day.is_on_duty ? <Badge color="orange">On duty</Badge> : <span className="text-secondary">No</span>}</td>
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
      </div>
    </>
  );
}
