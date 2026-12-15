// On the staff dashboard: my shifts for the next 14 days and the meetings I
// am invited to, where I answer "attending" or "can't attend".
import { useState } from 'react';
import { useDispatch } from 'react-redux';
import { api } from '../api/client';
import { useApi } from '../hooks/useApi';
import { showToast } from '../store/toastSlice';
import { Badge, Button } from './ui';
import { t } from '../i18n';
import { responseColor, responseLabel, shiftLabel, weekdayLabel } from '../owner/labels';

const weekdayOf = (day) => weekdayLabel((new Date(`${day}T00:00:00`).getDay() + 6) % 7);

export function MySchedule() {
  const dispatch = useDispatch();
  const shifts = useApi(() => api.get('/me/shifts'), []);
  const meetings = useApi(() => api.get('/me/meetings'), []);
  const [busyId, setBusyId] = useState(null);

  async function answer(meeting, response) {
    setBusyId(meeting.id);
    try {
      await api.put(`/me/meetings/${meeting.id}/response`, { response });
      dispatch(showToast(t('Answer saved: {answer}', { answer: responseLabel(response) })));
      meetings.reload();
    } catch (err) {
      dispatch(showToast(err.message, 'error'));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="owner-grid">
      <section className="card">
        <h2 className="chart-title">{t('My shifts (next 14 days)')}</h2>
        {shifts.data?.shifts.length === 0 && <p className="caption">{t('No shift planned.')}</p>}
        <ul className="short-list">
          {(shifts.data?.shifts || []).map((shift) => (
            <li key={shift.id}>
              <span>{weekdayOf(shift.shift_date)} {shift.shift_date}</span>
              <span className="num">{shiftLabel(shift.shift_type)}</span>
            </li>
          ))}
        </ul>
      </section>
      <section className="card">
        <h2 className="chart-title">{t('My meetings')}</h2>
        {meetings.data?.meetings.length === 0 && <p className="caption">{t('No upcoming meeting.')}</p>}
        <ul className="short-list">
          {(meetings.data?.meetings || []).map((meeting) => (
            <li key={meeting.id} style={{ flexDirection: 'column', alignItems: 'stretch' }}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <strong>{meeting.title}</strong>
                <Badge color={responseColor(meeting.response)}>{responseLabel(meeting.response)}</Badge>
              </div>
              <span className="caption">
                {meeting.starts_at} · {t('{minutes} min', { minutes: meeting.duration_minutes })} · {meeting.location}
              </span>
              {meeting.agenda && <span className="caption" style={{ whiteSpace: 'pre-line' }}>{meeting.agenda}</span>}
              <div className="row" style={{ marginTop: 4 }}>
                <Button small disabled={meeting.response === 'attending'} loading={busyId === meeting.id} onClick={() => answer(meeting, 'attending')}>
                  {t('Attending')}
                </Button>
                <Button small disabled={meeting.response === 'declined'} onClick={() => answer(meeting, 'declined')}>
                  {t("Can't attend")}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
