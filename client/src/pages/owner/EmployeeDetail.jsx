// /owner/employees/:id — one employee: details and performance for a period.
// Cashiers are judged on sales; pharmacists on orders and stock work.
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../../api/client';
import { useApi } from '../../hooks/useApi';
import { Badge, Button, PageHeader } from '../../components/ui';
import { ErrorState, SkeletonBlocks } from '../../components/States';
import { formatDate, formatMoney, ROLE_LABELS } from '../../format';
import { t } from '../../i18n';
import { usePeriod, PeriodFilter, KpiCard } from '../../owner/kit';
import { employmentColor, employmentLabel, keyLabel } from '../../owner/labels';
import { EmployeeDialog } from './Employees';

// What each role is measured on. [key, format, lowerIsBetter]
const MEASURES = {
  cashier: [['sales_count'], ['revenue', 'money'], ['average_basket', 'money'], ['shifts_worked']],
  pharmacist: [
    ['orders_approved'], ['orders_rejected'], ['average_approval_minutes', 'minutes', true],
    ['batches_received'], ['write_offs'], ['write_off_value', 'money', true], ['sales_count'], ['shifts_worked'],
  ],
  admin: [['sales_count'], ['revenue', 'money'], ['orders_approved'], ['batches_received']],
};

export default function EmployeeDetail() {
  const id = Number(useParams().id);
  const period = usePeriod();
  const [editing, setEditing] = useState(false);
  const person = useApi(() => api.get(`/owner/employees/${id}`), [id]);
  const perf = useApi(
    () => (period.ready ? api.get(`/owner/employees/${id}/performance`, period.query) : Promise.resolve(null)),
    [id, period.key]
  );

  if (person.error) return <ErrorState error={person.error} onRetry={person.reload} />;
  if (person.loading) return <SkeletonBlocks />;
  const employee = person.data.employee;

  return (
    <>
      <PageHeader
        title={employee.name}
        breadcrumb={[{ label: t('Employees'), to: '/owner/employees' }, { label: employee.name }]}
        action={<Button onClick={() => setEditing(true)}>{t('Edit')}</Button>}
      >
        <div className="row-wrap caption" style={{ marginTop: 4 }}>
          <span>{ROLE_LABELS[employee.role]}</span>
          <Badge color={employmentColor(employee.employment_status)}>{employmentLabel(employee.employment_status)}</Badge>
          <span>{t('Hired {date}', { date: formatDate(employee.hire_date) })}</span>
          <span>{employee.phone || '—'}</span>
          <span>{t('Salary {amount} per month', { amount: employee.monthly_salary === null ? '—' : formatMoney(employee.monthly_salary) })}</span>
        </div>
      </PageHeader>

      <div className="stack">
        <PeriodFilter value={period} range={perf.data?.period} />
        {perf.error && <ErrorState error={perf.error} onRetry={perf.reload} />}
        {perf.loading || !perf.data ? (
          !perf.error && <SkeletonBlocks count={2} />
        ) : (
          <section className="kpi-grid" aria-label={t('Performance')}>
            {MEASURES[employee.role].map(([key, format = 'number', lowerIsBetter]) => (
              <KpiCard
                key={key}
                label={keyLabel(key)}
                value={perf.data.current[key]}
                format={format}
                change={perf.data.changes[key]}
                lowerIsBetter={lowerIsBetter}
              />
            ))}
          </section>
        )}
      </div>

      {editing && (
        <EmployeeDialog
          employee={employee}
          onClose={() => setEditing(false)}
          onDone={() => {
            setEditing(false);
            person.reload();
          }}
        />
      )}
    </>
  );
}
