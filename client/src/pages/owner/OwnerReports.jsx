// /owner/reports — choose a report type and a week or month, generate it
// (computed on the server), and reopen any report generated before.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../api/client';
import { useApi } from '../../hooks/useApi';
import { Alert, Button, PageHeader } from '../../components/ui';
import { DataTable } from '../../components/States';
import { SelectField, TextField, useForm } from '../../components/Field';
import { formatDate } from '../../format';
import { t } from '../../i18n';
import { REPORT_TYPES, reportLabel } from '../../owner/labels';

const pad = (n) => String(n).padStart(2, '0');
const text = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// Last complete week (its Monday) and last complete month, as defaults.
function defaults() {
  const now = new Date();
  const monday = new Date(now);
  monday.setDate(now.getDate() - ((now.getDay() + 6) % 7) - 7);
  const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return { week: text(monday), month: `${lastMonth.getFullYear()}-${pad(lastMonth.getMonth() + 1)}` };
}

export default function OwnerReports() {
  const navigate = useNavigate();
  const start = defaults();
  const form = useForm({ report_type: 'sales', period_type: 'monthly', week: start.week, month: start.month });
  const { data, loading, error, reload } = useApi(() => api.get('/owner/reports'), []);
  const [weekNote, setWeekNote] = useState('');

  const handleSubmit = form.submit(async (values) => {
    const periodStart = values.period_type === 'weekly' ? values.week : `${values.month}-01`;
    const result = await api.post('/owner/reports', {
      report_type: values.report_type,
      period_type: values.period_type,
      period_start: periodStart,
    });
    navigate(`/owner/reports/${result.id}`);
  });

  // A weekly report starts on a Monday: any day picked moves to its Monday.
  const weekField = form.field('week');
  const onWeekChange = (event) => {
    const value = event.target.value;
    if (!value) return weekField.onChange(event);
    const d = new Date(`${value}T00:00:00`);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    const monday = text(d);
    setWeekNote(monday !== value ? t('Weeks start on Monday: {date}.', { date: monday }) : '');
    form.setValues((v) => ({ ...v, week: monday }));
  };

  return (
    <>
      <PageHeader title={t('Owner reports')} />
      <div className="stack">
        <form className="card stack" onSubmit={handleSubmit} noValidate>
          <h2 className="chart-title" style={{ margin: 0 }}>{t('Generate a report')}</h2>
          {form.error && <Alert type="error">{form.error}</Alert>}
          <div className="split">
            <SelectField
              label={t('Report')}
              required
              options={REPORT_TYPES.map((type) => ({ value: type, label: reportLabel(type) }))}
              {...form.field('report_type')}
            />
            <SelectField
              label={t('Period type')}
              required
              options={[{ value: 'weekly', label: t('Weekly') }, { value: 'monthly', label: t('Monthly') }]}
              {...form.field('period_type')}
            />
            {form.values.period_type === 'weekly' ? (
              <TextField label={t('Week starting')} type="date" required help={weekNote} error={form.errors.period_start} {...weekField} onChange={onWeekChange} />
            ) : (
              <TextField label={t('Month')} type="month" required error={form.errors.period_start} {...form.field('month')} />
            )}
          </div>
          <div>
            <Button type="submit" variant="primary" loading={form.submitting}>{t('Generate report')}</Button>
          </div>
        </form>

        <section>
          <h2 className="chart-title">{t('Generated reports')}</h2>
          <DataTable
            columns={[{ label: 'Report' }, { label: 'Period' }, { label: 'Generated' }, { label: 'By' }, { label: '' }]}
            loading={loading}
            error={error}
            onRetry={reload}
            isEmpty={(data?.reports || []).length === 0}
            emptyMessage={t('No report generated yet.')}
          >
            {(data?.reports || []).map((report) => (
              <tr key={report.id} className="data-row">
                <td>{reportLabel(report.report_type)}</td>
                <td className="nowrap">
                  {report.period_type === 'weekly' ? t('Weekly') : t('Monthly')} · {formatDate(report.period_start)} → {formatDate(report.period_end)}
                </td>
                <td className="nowrap">{report.generated_at}</td>
                <td>{report.generated_by}</td>
                <td className="num"><Button small to={`/owner/reports/${report.id}`}>{t('Open')}</Button></td>
              </tr>
            ))}
          </DataTable>
        </section>
      </div>
    </>
  );
}
