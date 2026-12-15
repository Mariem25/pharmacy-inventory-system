// /owner/schedule — the weekly shift grid: one row per employee, one column
// per day. The owner adds a shift with the small menu in a cell and removes
// one with its ×. Staff see their own shifts on their dashboard.
import { useState } from 'react';
import { useDispatch } from 'react-redux';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { api } from '../../api/client';
import { useApi } from '../../hooks/useApi';
import { showToast } from '../../store/toastSlice';
import { Badge, Button, PageHeader } from '../../components/ui';
import { ErrorState, SkeletonBlocks } from '../../components/States';
import { ROLE_LABELS } from '../../format';
import { t } from '../../i18n';
import { SHIFT_TYPES, shiftLabel, weekdayLabel, employmentLabel } from '../../owner/labels';

const SHIFT_COLORS = { morning: 'blue', afternoon: 'green', night_duty: 'orange' };

// Dates as YYYY-MM-DD in local time.
const pad = (n) => String(n).padStart(2, '0');
const text = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (day, n) => {
  const d = new Date(`${day}T00:00:00`);
  d.setDate(d.getDate() + n);
  return text(d);
};
const mondayOf = (d) => {
  const copy = new Date(d);
  copy.setDate(copy.getDate() - ((copy.getDay() + 6) % 7));
  return text(copy);
};

export default function Schedule() {
  const dispatch = useDispatch();
  const [week, setWeek] = useState(() => mondayOf(new Date()));
  const { data, loading, error, reload } = useApi(() => api.get('/owner/shifts', { week }), [week]);
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const today = text(new Date());

  async function add(userId, date, type) {
    try {
      await api.post('/owner/shifts', { user_id: userId, shift_date: date, shift_type: type });
      reload();
    } catch (err) {
      dispatch(showToast(err.message, 'error'));
    }
  }
  async function remove(shift) {
    try {
      await api.del(`/owner/shifts/${shift.id}`);
      reload();
    } catch (err) {
      dispatch(showToast(err.message, 'error'));
    }
  }

  return (
    <>
      <PageHeader
        title={t('Shift schedule')}
        breadcrumb={[{ label: t('Employees'), to: '/owner/employees' }, { label: t('Shift schedule') }]}
      />
      <div className="toolbar">
        <div className="row">
          <Button small icon={ChevronLeft} onClick={() => setWeek(addDays(week, -7))} aria-label={t('Previous week')} />
          <strong>{t('Week of {date}', { date: week })}</strong>
          <Button small icon={ChevronRight} onClick={() => setWeek(addDays(week, 7))} aria-label={t('Next week')} />
          <Button small onClick={() => setWeek(mondayOf(new Date()))}>{t('This week')}</Button>
        </div>
        <span className="caption">{t('Morning 08:00–14:00 · Afternoon 14:00–20:00 · Night duty 20:00–08:00')}</span>
      </div>

      {error && <ErrorState error={error} onRetry={reload} />}
      {loading && !data && <SkeletonBlocks />}
      {data && (
        <div className="table-wrap">
          <table className="table week-grid">
            <thead>
              <tr>
                <th>{t('Employee')}</th>
                {days.map((day, index) => (
                  <th key={day} className={day === today ? 'today' : undefined}>
                    {weekdayLabel(index)} <span className="caption">{day.slice(5)}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.employees.map((person) => (
                <tr key={person.id}>
                  <td>
                    {person.name}
                    <div className="caption">
                      {ROLE_LABELS[person.role]}
                      {person.employment_status === 'on_leave' && ` · ${employmentLabel('on_leave')}`}
                    </div>
                  </td>
                  {days.map((day) => {
                    const shifts = data.shifts.filter((s) => s.user_id === person.id && s.shift_date === day);
                    const free = SHIFT_TYPES.filter((type) => !shifts.some((s) => s.shift_type === type));
                    return (
                      <td key={day} className={`shift-cell ${day === today ? 'today' : ''}`}>
                        {shifts.map((shift) => (
                          <span key={shift.id} className="shift-chip">
                            <Badge color={SHIFT_COLORS[shift.shift_type]}>
                              {shiftLabel(shift.shift_type)}{' '}
                              <button
                                type="button"
                                onClick={() => remove(shift)}
                                aria-label={t('Remove {shift} shift of {name} on {date}', {
                                  shift: shiftLabel(shift.shift_type),
                                  name: person.name,
                                  date: day,
                                })}
                              >
                                ×
                              </button>
                            </Badge>
                          </span>
                        ))}
                        {free.length > 0 && (
                          <select
                            className="input input-small"
                            value=""
                            aria-label={t('Add a shift for {name} on {date}', { name: person.name, date: day })}
                            onChange={(event) => add(person.id, day, event.target.value)}
                          >
                            <option value="">{t('+ Add')}</option>
                            {free.map((type) => (
                              <option key={type} value={type}>{shiftLabel(type)}</option>
                            ))}
                          </select>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
