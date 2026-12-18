// /reports — sales per day or week, best sellers, value of expiring stock.
import { useState } from 'react';
import { api } from '../api/client';
import { useApi } from '../hooks/useApi';
import { Badge, PageHeader } from '../components/ui';
import { DataTable } from '../components/States';
import { formatDate, formatMoney } from '../format';
import { t } from '../i18n';

// A plain bar showing a value as a share of the largest value in the table.
function Bar({ value, max }) {
  const percent = max > 0 ? Math.round((value / max) * 100) : 0;
  return (
    <div className="bar-track" aria-hidden="true">
      <div className="bar-fill" style={{ width: `${percent}%` }} />
    </div>
  );
}

export default function Reports() {
  const [group, setGroup] = useState('day');
  const [days, setDays] = useState('30');

  const sales = useApi(() => api.get('/reports/sales', { group, days }), [group, days]);
  const top = useApi(() => api.get('/reports/top-products', { days }), [days]);
  const expiring = useApi(() => api.get('/reports/expiring-value'), []);

  const salesRows = sales.data?.rows || [];
  const topRows = top.data?.rows || [];
  const batches = expiring.data?.batches || [];
  const maxSales = Math.max(0, ...salesRows.map((row) => row.total));
  const maxSold = Math.max(0, ...topRows.map((row) => row.quantity_sold));
  const periodTotal = salesRows.reduce((sum, row) => sum + Math.round(row.total * 1000), 0) / 1000;

  return (
    <>
      <PageHeader title={t('Reports')} />

      <div className="toolbar">
        <select className="input" value={days} onChange={(event) => setDays(event.target.value)} aria-label={t('Period')}>
          <option value="7">{t('Last 7 days')}</option>
          <option value="30">{t('Last 30 days')}</option>
          <option value="90">{t('Last 90 days')}</option>
        </select>
        <select className="input" value={group} onChange={(event) => setGroup(event.target.value)} aria-label={t('Group sales by')}>
          <option value="day">{t('Sales per day')}</option>
          <option value="week">{t('Sales per week')}</option>
        </select>
        {sales.data && <span className="toolbar-count">{t('{amount} in this period', { amount: formatMoney(periodTotal) })}</span>}
      </div>

      <section className="section">
        <div className="section-title">
          <h2>{group === 'week' ? t('Sales per week') : t('Sales per day')}</h2>
        </div>
        <DataTable
          columns={[{ label: group === 'week' ? 'Week starting' : 'Date' }, { label: 'Sales', num: true }, { label: 'Total', num: true }, { label: 'Share of best period' }]}
          loading={sales.loading}
          error={sales.error}
          onRetry={sales.reload}
          skeletonRows={4}
          isEmpty={salesRows.length === 0}
          emptyMessage={t('No sales in this period. Sales made at the point of sale and completed pickups appear here.')}
        >
          {salesRows.map((row) => (
            <tr key={row.period} className="data-row">
              <td>{row.period}</td>
              <td className="num">{row.sales_count}</td>
              <td className="num">{formatMoney(row.total)}</td>
              <td>
                <Bar value={row.total} max={maxSales} />
              </td>
            </tr>
          ))}
        </DataTable>
      </section>

      <section className="section">
        <div className="section-title">
          <h2>{t('Best-selling products')}</h2>
        </div>
        <DataTable
          columns={[{ label: 'Rank', width: 72 }, { label: 'Product' }, { label: 'Boxes sold', num: true }, { label: 'Revenue', num: true }, { label: 'Share of best seller' }]}
          loading={top.loading}
          error={top.error}
          onRetry={top.reload}
          skeletonRows={4}
          isEmpty={topRows.length === 0}
          emptyMessage={t('No products were sold in this period.')}
        >
          {topRows.map((row, index) => (
            <tr key={row.id} className="data-row">
              <td>{index + 1}</td>
              <td>
                {row.name} {row.dosage}
              </td>
              <td className="num">{row.quantity_sold}</td>
              <td className="num">{formatMoney(row.revenue)}</td>
              <td>
                <Bar value={row.quantity_sold} max={maxSold} />
              </td>
            </tr>
          ))}
        </DataTable>
      </section>

      <section className="section">
        <div className="section-title">
          <h2>{t('Value of stock expiring soon')}</h2>
        </div>
        {expiring.data && (
          <div className="stat-grid" style={{ marginBottom: 12 }}>
            <div className="card stat-card">
              <span className="label-upper">{t('Expiring within 30 days')}</span>
              <span className="stat-number">{formatMoney(expiring.data.expiring_value)}</span>
              <span className="caption">{t('Purchase cost of stock still sellable')}</span>
            </div>
            <div className="card stat-card">
              <span className="label-upper">{t('Already expired')}</span>
              <span className="stat-number">{formatMoney(expiring.data.expired_value)}</span>
              <span className="caption">{t('Purchase cost of stock to write off')}</span>
            </div>
          </div>
        )}
        <DataTable
          columns={[{ label: 'Product' }, { label: 'Batch number' }, { label: 'Expiry date' }, { label: 'Status' }, { label: 'Remaining', num: true }, { label: 'Cost per box', num: true }, { label: 'Value', num: true }]}
          loading={expiring.loading}
          error={expiring.error}
          onRetry={expiring.reload}
          skeletonRows={4}
          isEmpty={batches.length === 0}
          emptyMessage={t('No stock is expired or expiring within 30 days.')}
        >
          {batches.map((batch) => (
            <tr key={`${batch.name}-${batch.batch_number}`} className="data-row">
              <td>
                {batch.name} {batch.dosage}
              </td>
              <td className="stamp-cell">{batch.batch_number}</td>
              <td className="stamp-cell">{formatDate(batch.expiry_date)}</td>
              <td>{batch.is_expired ? <Badge color="red">{t('Expired')}</Badge> : <Badge color="orange">{t('Expiring soon')}</Badge>}</td>
              <td className="num">{batch.quantity_remaining}</td>
              <td className="num">{formatMoney(batch.purchase_cost)}</td>
              <td className="num">{formatMoney(batch.value)}</td>
            </tr>
          ))}
        </DataTable>
      </section>
    </>
  );
}
