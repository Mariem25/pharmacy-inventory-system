// /owner/meetings — the owner plans meetings and sees them as a month or week
// calendar, or as a list. A meeting can be edited or cancelled, and once it
// has taken place the owner writes the notes.
import { useState } from 'react';
import { useDispatch } from 'react-redux';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { api } from '../../api/client';
import { useApi } from '../../hooks/useApi';
import { showToast } from '../../store/toastSlice';
import { Alert, Badge, Button, PageHeader } from '../../components/ui';
import { DataTable, ErrorState } from '../../components/States';
import { ConfirmDialog, Modal } from '../../components/Modal';
import { TextAreaField, TextField, useForm } from '../../components/Field';
import { ROLE_LABELS } from '../../format';
import { t } from '../../i18n';
import { responseColor, responseLabel, weekdayLabel } from '../../owner/labels';

const pad = (n) => String(n).padStart(2, '0');
const text = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (day, n) => {
  const d = new Date(`${day}T00:00:00`);
  d.setDate(d.getDate() + n);
  return text(d);
};
const mondayOf = (day) => addDays(day, -((new Date(`${day}T00:00:00`).getDay() + 6) % 7));

// The days shown: a whole month (from the Monday before the 1st) or a week.
function visibleDays(view, anchor) {
  if (view === 'week') {
    const start = mondayOf(anchor);
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }
  const first = `${anchor.slice(0, 7)}-01`;
  const start = mondayOf(first);
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

export default function Meetings() {
  const dispatch = useDispatch();
  const today = text(new Date());
  const [view, setView] = useState('month'); // month | week | list
  const [anchor, setAnchor] = useState(today);
  const [editing, setEditing] = useState(null); // 'new' or a meeting
  const [open, setOpen] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  const [busy, setBusy] = useState(false);

  const days = visibleDays(view === 'week' ? 'week' : 'month', anchor);
  // The list shows 60 days back and 90 days ahead.
  const from = view === 'list' ? addDays(today, -60) : days[0];
  const to = view === 'list' ? addDays(today, 90) : days.at(-1);
  const { data, error, reload } = useApi(() => api.get('/owner/meetings', { from, to }), [from, to]);
  const meetings = data?.meetings || [];
  const employees = useApi(() => api.get('/owner/employees'), []);

  const move = (direction) => {
    if (view === 'week') setAnchor(addDays(anchor, 7 * direction));
    else {
      const d = new Date(`${anchor.slice(0, 7)}-01T00:00:00`);
      d.setMonth(d.getMonth() + direction);
      setAnchor(text(d));
    }
  };

  async function confirmCancel() {
    setBusy(true);
    try {
      await api.post(`/owner/meetings/${cancelling.id}/cancel`);
      dispatch(showToast(t('The meeting was cancelled.')));
      setCancelling(null);
      setOpen(null);
      reload();
    } catch (err) {
      dispatch(showToast(err.message, 'error'));
    } finally {
      setBusy(false);
    }
  }

  const title = view === 'week' ? t('Week of {date}', { date: mondayOf(anchor) }) : anchor.slice(0, 7);

  return (
    <>
      <PageHeader
        title={t('Meetings')}
        action={<Button variant="primary" icon={Plus} onClick={() => setEditing('new')}>{t('Plan a meeting')}</Button>}
      />
      <div className="toolbar">
        <div className="tabs" role="tablist">
          {[['month', t('Month')], ['week', t('Week')], ['list', t('List')]].map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={view === key} className={`tab ${view === key ? 'active' : ''}`} onClick={() => setView(key)}>
              {label}
            </button>
          ))}
        </div>
        {view !== 'list' && (
          <div className="row">
            <Button small icon={ChevronLeft} onClick={() => move(-1)} aria-label={t('Previous')} />
            <strong>{title}</strong>
            <Button small icon={ChevronRight} onClick={() => move(1)} aria-label={t('Next')} />
            <Button small onClick={() => setAnchor(today)}>{t('Today')}</Button>
          </div>
        )}
      </div>

      {error && <ErrorState error={error} onRetry={reload} />}

      {view === 'list' ? (
        <DataTable
          columns={[{ label: 'Date' }, { label: 'Title' }, { label: 'Place' }, { label: 'Invited' }, { label: 'Status' }]}
          loading={!data && !error}
          isEmpty={meetings.length === 0}
          emptyMessage={t('No meeting in the last 60 or next 90 days.')}
        >
          {[...meetings].reverse().map((m) => (
            <tr key={m.id} className="data-row">
              <td className="nowrap">{m.starts_at}</td>
              <td><button type="button" className="link-button" onClick={() => setOpen(m)}>{m.title}</button></td>
              <td>{m.location}</td>
              <td>{t('{attending} of {invited} attending', { attending: m.invites.filter((i) => i.response === 'attending').length, invited: m.invites.length })}</td>
              <td><MeetingStatus meeting={m} /></td>
            </tr>
          ))}
        </DataTable>
      ) : (
        <div className={`calendar ${view === 'week' ? 'calendar-week' : ''}`}>
          {Array.from({ length: 7 }, (_, i) => <div key={i} className="calendar-head">{weekdayLabel(i)}</div>)}
          {days.map((day) => {
            const items = meetings.filter((m) => m.starts_at.startsWith(day));
            const otherMonth = view === 'month' && day.slice(0, 7) !== anchor.slice(0, 7);
            return (
              <div key={day} className={`calendar-day ${otherMonth ? 'other-month' : ''} ${day === today ? 'today' : ''}`}>
                <span className="calendar-date">{Number(day.slice(8))}</span>
                {items.map((m) => (
                  <button key={m.id} type="button" className={`calendar-event ${m.status === 'cancelled' ? 'cancelled' : ''}`} onClick={() => setOpen(m)} title={m.title}>
                    {m.starts_at.slice(11)} {m.title}
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      )}

      {open && (
        <MeetingDetail
          meeting={open}
          onClose={() => setOpen(null)}
          onEdit={() => {
            setEditing(open);
            setOpen(null);
          }}
          onCancel={() => setCancelling(open)}
          onSaved={() => {
            setOpen(null);
            reload();
          }}
        />
      )}
      {editing && (
        <MeetingDialog
          meeting={editing === 'new' ? null : editing}
          employees={(employees.data?.employees || []).filter((e) => e.employment_status !== 'left')}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            reload();
          }}
        />
      )}
      {cancelling && (
        <ConfirmDialog
          title={t('Cancel meeting')}
          confirmLabel={t('Cancel meeting')}
          danger
          loading={busy}
          onConfirm={confirmCancel}
          onClose={() => setCancelling(null)}
        >
          {t('"{title}" will be shown as cancelled to everyone invited.', { title: cancelling.title })}
        </ConfirmDialog>
      )}
    </>
  );
}

function MeetingStatus({ meeting }) {
  if (meeting.status === 'cancelled') return <Badge color="gray">{t('Cancelled')}</Badge>;
  if (meeting.is_past) return <Badge color="green">{t('Held')}</Badge>;
  return <Badge color="blue">{t('Planned')}</Badge>;
}

function MeetingDetail({ meeting, onClose, onEdit, onCancel, onSaved }) {
  const dispatch = useDispatch();
  const [notes, setNotes] = useState(meeting.notes || '');
  const [saving, setSaving] = useState(false);
  const canEdit = meeting.status === 'scheduled' && !meeting.is_past;
  const canWriteNotes = meeting.status === 'scheduled' && meeting.is_past;

  async function saveNotes() {
    setSaving(true);
    try {
      await api.put(`/owner/meetings/${meeting.id}/notes`, { notes });
      dispatch(showToast(t('Notes saved.')));
      onSaved();
    } catch (err) {
      dispatch(showToast(err.message, 'error'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title={meeting.title} wide onClose={onClose}>
      <div className="stack">
        <div className="row-wrap">
          <MeetingStatus meeting={meeting} />
          <span>{meeting.starts_at}</span>
          <span className="caption">{t('{minutes} min', { minutes: meeting.duration_minutes })}</span>
          <span className="caption">{meeting.location}</span>
        </div>
        {meeting.agenda && (
          <div>
            <div className="label-upper">{t('Agenda')}</div>
            <p style={{ whiteSpace: 'pre-line' }}>{meeting.agenda}</p>
          </div>
        )}
        <div>
          <div className="label-upper">{t('Invited')}</div>
          <ul className="short-list">
            {meeting.invites.map((invite) => (
              <li key={invite.user_id}>
                <span>{invite.name} <span className="caption">{ROLE_LABELS[invite.role]}</span></span>
                <Badge color={responseColor(invite.response)}>{responseLabel(invite.response)}</Badge>
              </li>
            ))}
          </ul>
        </div>
        {canWriteNotes && (
          <TextAreaField
            label={t('Notes after the meeting')}
            value={notes}
            rows={5}
            onChange={(event) => setNotes(event.target.value)}
          />
        )}
        {!canWriteNotes && meeting.notes && <p style={{ whiteSpace: 'pre-line' }}>{meeting.notes}</p>}
        <div className="modal-actions">
          {canEdit && <Button variant="danger" onClick={onCancel}>{t('Cancel meeting')}</Button>}
          {canEdit && <Button onClick={onEdit}>{t('Edit')}</Button>}
          {canWriteNotes && <Button variant="primary" loading={saving} onClick={saveNotes}>{t('Save notes')}</Button>}
          {!canWriteNotes && <Button onClick={onClose}>{t('Close')}</Button>}
        </div>
      </div>
    </Modal>
  );
}

function MeetingDialog({ meeting, employees, onClose, onDone }) {
  const dispatch = useDispatch();
  const form = useForm(
    meeting
      ? {
          title: meeting.title,
          date: meeting.starts_at.slice(0, 10),
          time: meeting.starts_at.slice(11, 16),
          duration_minutes: String(meeting.duration_minutes),
          location: meeting.location,
          agenda: meeting.agenda || '',
          invited_ids: meeting.invites.map((i) => i.user_id),
        }
      : { title: '', date: addDays(text(new Date()), 1), time: '08:00', duration_minutes: '45', location: '', agenda: '', invited_ids: [] }
  );
  const invited = form.values.invited_ids;
  const toggle = (id) =>
    form.setValues((v) => ({ ...v, invited_ids: invited.includes(id) ? invited.filter((x) => x !== id) : [...invited, id] }));

  const handleSubmit = form.submit(async (values) => {
    const body = { ...values, duration_minutes: Number(values.duration_minutes) };
    if (meeting) await api.put(`/owner/meetings/${meeting.id}`, body);
    else await api.post('/owner/meetings', body);
    dispatch(showToast(meeting ? t('The meeting was updated.') : t('The meeting was planned.')));
    onDone();
  });

  return (
    <Modal title={meeting ? t('Edit meeting') : t('Plan a meeting')} wide onClose={onClose}>
      <form className="stack" onSubmit={handleSubmit} noValidate>
        {form.error && <Alert type="error">{form.error}</Alert>}
        <TextField label={t('Title')} required error={form.errors.title} {...form.field('title')} />
        <div className="split">
          <TextField label={t('Date')} type="date" required error={form.errors.date} {...form.field('date')} />
          <TextField label={t('Time')} type="time" required error={form.errors.time} {...form.field('time')} />
          <TextField label={t('Duration (minutes)')} numeric inputMode="numeric" required error={form.errors.duration_minutes} {...form.field('duration_minutes')} />
        </div>
        <TextField
          label={t('Place or online link')}
          required
          help={t('For example: Back office, or a video call link.')}
          error={form.errors.location}
          {...form.field('location')}
        />
        <TextAreaField label={t('Agenda')} rows={4} error={form.errors.agenda} {...form.field('agenda')} />
        <fieldset className="field">
          <legend className="field-label">{t('Invited employees')}</legend>
          <div className="row-wrap">
            {employees.map((e) => (
              <label key={e.id} className="checkbox">
                <input type="checkbox" checked={invited.includes(e.id)} onChange={() => toggle(e.id)} /> {e.name}
                <span className="caption"> · {ROLE_LABELS[e.role]}</span>
              </label>
            ))}
          </div>
          {form.errors.invited_ids && <span className="field-error">{form.errors.invited_ids}</span>}
        </fieldset>
        <div className="modal-actions">
          <Button onClick={onClose}>{t('Cancel')}</Button>
          <Button type="submit" variant="primary" loading={form.submitting}>{meeting ? t('Save') : t('Plan meeting')}</Button>
        </div>
      </form>
    </Modal>
  );
}
