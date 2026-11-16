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
        <PageHeader title="Dashboard" />
        <ErrorState error={error} onRetry={reload} />
      </>
    );
  }

  if (loading) {
    return (
      <>
        <PageHeader title="Dashboard" />
        <div className="stat-grid" aria-busy="true" aria-label="Loading">
          {Array.from({ length: 8 }, (_, index) => (
            <div key={index} className="skeleton-block" style={{ height: 104 }} />
          ))}
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader title="Dashboard" />

      <div className="stack">
        {canManageStock && data.expired_count > 0 && (
          <Alert type="warning">
            {pluralize(data.expired_count, 'expired batch still has', 'expired batches still have')} stock on the shelf.{' '}
            <Link to="/alerts#expired">View expired batches</Link>
          </Alert>
        )}

        <section>
          <h2 style={{ marginBottom: 12 }}>Orders</h2>
          <div className="stat-grid">
            <StatCard
              title="Pending orders"
              value={data.pending_orders}
              context={data.pending_orders > 0 ? 'Waiting for a pharmacist' : 'Nothing waiting for approval'}
              to="/orders?status=pending"
            />
            <StatCard
              title="Approved, to pack"
              value={data.approved_orders}
              context="Stock is reserved for these"
              to="/orders?status=approved"
            />
            <StatCard
              title="Ready for pickup"
              value={data.ready_orders}
              context="Packed, waiting for the customer"
              to="/orders?status=ready"
            />
            <StatCard
              title="Sales today"
              value={data.sales_today_count}
              context={`${formatMoney(data.sales_today_total)} taken today`}
              to={canManageStock ? '/reports' : undefined}
            />
          </div>
        </section>

        <section>
          <h2 style={{ marginBottom: 12 }}>Stock alerts</h2>
          <div className="stat-grid">
            <StatCard
              title="Customers to call"
              value={data.to_call_count}
              context="Waiting-list products back in stock"
              to={canManageStock ? '/alerts?tab=calls' : undefined}
            />
            <StatCard
              title="Low stock"
              value={data.low_stock_count}
              context={`${pluralize(data.low_stock_count, 'product')} below the threshold`}
              to={canManageStock ? '/alerts#low-stock' : undefined}
            />
            <StatCard
              title="Expiring soon"
              value={data.expiring_count}
              context={`${pluralize(data.expiring_count, 'batch expires', 'batches expire')} within 30 days`}
              to={canManageStock ? '/alerts#expiring' : undefined}
            />
            <StatCard
              title="Expired"
              value={data.expired_count}
              context={`${pluralize(data.expired_count, 'batch', 'batches')} to write off`}
              to={canManageStock ? '/alerts#expired' : undefined}
            />
          </div>
        </section>
      </div>
    </>
  );
}
