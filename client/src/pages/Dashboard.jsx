// /dashboard — the staff home page: counts that need attention today.
// Every number comes from GET /api/dashboard (real queries, no placeholders).
import { Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { api } from '../api/client';
import { useApi } from '../hooks/useApi';
import { MANAGER_ROLES } from '../store/authSlice';
import { Alert, PageHeader } from '../components/ui';
import { ErrorState } from '../components/States';
import { formatMoney, pluralize } from '../format';
import { t } from '../i18n';
import { MySchedule } from '../components/MySchedule';

// One stat card. With `to`, the whole card is a link to the matching list.
function StatCard({ title, value, context, to }) {
  const content = (
    <>
      <span className="label-upper">{title}</span>
      <span className="stat-number">{value}</span>
      <span className="caption">{context}</span>
    </>
  );
  return to ? (
    <Link to={to} className="card stat-card">
      {content}
    </Link>
  ) : (
    <div className="card stat-card">{content}</div>
  );
}

export default function Dashboard() {
  const user = useSelector((state) => state.auth.user);
  const canManageStock = MANAGER_ROLES.includes(user.role); // cashiers cannot open /alerts
  const { data, loading, error, reload } = useApi(() => api.get('/dashboard'), []);

  if (error) {
    return (
      <>
        <PageHeader title={t('Dashboard')} />
        <ErrorState error={error} onRetry={reload} />
      </>
    );
  }

  if (loading) {
    return (
      <>
        <PageHeader title={t('Dashboard')} />
        <div className="stat-grid" aria-busy="true" aria-label={t('Loading')}>
          {Array.from({ length: 8 }, (_, index) => (
            <div key={index} className="skeleton-block" style={{ height: 104 }} />
          ))}
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader title={t('Dashboard')} />

      <div className="stack">
        {canManageStock && data.expired_count > 0 && (
          <Alert type="warning">
            {t('{batches} stock on the shelf.', {
              batches: pluralize(data.expired_count, 'expired batch still has', 'expired batches still have'),
            })}{' '}
            <Link to="/alerts#expired">{t('View expired batches')}</Link>
          </Alert>
        )}

        <MySchedule />

        <section>
          <h2 style={{ marginBottom: 12 }}>{t('Orders')}</h2>
          <div className="stat-grid">
            <StatCard
              title={t('Pending orders')}
              value={data.pending_orders}
              context={data.pending_orders > 0 ? t('Waiting for a pharmacist') : t('Nothing waiting for approval')}
              to="/orders?status=pending"
            />
            <StatCard
              title={t('Approved, to pack')}
              value={data.approved_orders}
              context={t('Stock is reserved for these')}
              to="/orders?status=approved"
            />
            <StatCard
              title={t('Ready for pickup')}
              value={data.ready_orders}
              context={t('Packed, waiting for the customer')}
              to="/orders?status=ready"
            />
            <StatCard
              title={t('Sales today')}
              value={data.sales_today_count}
              context={t('{amount} taken today', { amount: formatMoney(data.sales_today_total) })}
              to={canManageStock ? '/reports' : undefined}
            />
          </div>
        </section>

        <section>
          <h2 style={{ marginBottom: 12 }}>{t('Stock alerts')}</h2>
          <div className="stat-grid">
            <StatCard
              title={t('Customers to call')}
              value={data.to_call_count}
              context={t('Waiting-list products back in stock')}
              to={canManageStock ? '/alerts?tab=calls' : undefined}
            />
            <StatCard
              title={t('Low stock')}
              value={data.low_stock_count}
              context={t('{products} below the threshold', { products: pluralize(data.low_stock_count, 'product') })}
              to={canManageStock ? '/alerts#low-stock' : undefined}
            />
            <StatCard
              title={t('Expiring soon')}
              value={data.expiring_count}
              context={t('{batches} within 30 days', { batches: pluralize(data.expiring_count, 'batch expires', 'batches expire') })}
              to={canManageStock ? '/alerts#expiring' : undefined}
            />
            <StatCard
              title={t('Expired')}
              value={data.expired_count}
              context={t('{batches} to write off', { batches: pluralize(data.expired_count, 'batch', 'batches') })}
              to={canManageStock ? '/alerts#expired' : undefined}
            />
          </div>
        </section>
      </div>
    </>
  );
}
