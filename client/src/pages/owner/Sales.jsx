// /owner/sales — revenue and margin over time and by category, product,
// payment method, channel and employee; busiest days and hours; and the
// list of individual sales with the batches each line came from.
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download } from 'lucide-react';
import { api } from '../../api/client';
import { useApi } from '../../hooks/useApi';
import { Button, PageHeader, Pagination } from '../../components/ui';
import { DataTable, ErrorState, SkeletonBlocks } from '../../components/States';
import { Modal } from '../../components/Modal';
import { formatDate, formatMoney } from '../../format';
import { t } from '../../i18n';
import { usePeriod, PeriodFilter, KpiCard, LineChartCard, BarChartCard, shortDate, downloadCsv } from '../../owner/kit';
import { channelLabel, keyLabel, paymentLabel, weekdayLabel } from '../../owner/labels';

export default function Sales() {
  const period = usePeriod();
  const { data, loading, error, reload } = useApi(
    () => (period.ready ? api.get('/owner/sales', period.query) : Promise.resolve(null)),
    [period.key]
  );

  const header = (
    <PageHeader title={t('Sales')}>
      <PeriodFilter value={period} range={data?.period} />
    </PageHeader>
  );
  if (error) return <>{header}<ErrorState error={error} onRetry={reload} /></>;
  if (loading || !data) return <>{header}<SkeletonBlocks count={4} /></>;
  const { current: now, changes } = data;

  return (
    <>
      {header}
      <div className="stack">
        <section className="kpi-grid kpi-grid-3" aria-label={t('Key numbers')}>
          <KpiCard label={keyLabel('revenue')} value={now.revenue} format="money" change={changes.revenue} />
          <KpiCard label={keyLabel('gross_margin')} value={now.gross_margin} format="money" change={changes.gross_margin} />
          <KpiCard label={keyLabel('margin_percent')} value={now.margin_percent} format="percent" />
          <KpiCard label={keyLabel('sales_count')} value={now.sales_count} change={changes.sales_count} />
          <KpiCard label={keyLabel('average_basket')} value={now.average_basket} format="money" change={changes.average_basket} />
          <KpiCard label={keyLabel('delivery_fees')} value={now.delivery_fees} format="money" change={changes.delivery_fees} />
        </section>

        <div className="owner-grid">
          <LineChartCard title={t('Revenue')} data={data.series.points} x="date" y="revenue" xFormat={shortDate} />
          <LineChartCard title={t('Gross margin')} data={data.series.points} x="date" y="margin" xFormat={shortDate} />
        </div>

        <div className="owner-grid">
          <BarChartCard title={t('Revenue by category')} data={data.by_category} x="label" y="revenue" horizontal />
          <BarChartCard title={t('Top 10 products by revenue')} data={data.by_product.slice(0, 10)} x="label" y="revenue" horizontal />
        </div>

        <div className="owner-grid-3">
          <BarChartCard title={t('By channel')} data={data.by_channel} x="id" y="revenue" xFormat={channelLabel} height={200} />
          <BarChartCard title={t('By payment method')} data={data.by_payment} x="id" y="revenue" xFormat={paymentLabel} height={200} />
          <BarChartCard title={t('By employee')} data={data.by_employee} x="label" y="revenue" horizontal />
        </div>

        <div className="owner-grid">
          <BarChartCard
            title={t('Busiest days of the week')}
            data={data.by_weekday}
            x="weekday"
            y="sales_count"
            format="number"
            xFormat={weekdayLabel}
          />
          <BarChartCard
            title={t('Busiest hours of the day')}
            data={data.by_hour}
            x="hour"
            y="sales_count"
            format="number"
            xFormat={(hour) => `${String(hour).padStart(2, '0')}h`}
          />
        </div>

        <SplitTable title={t('By category')} rows={data.by_category} nameKey="category" withMargin />
        <SplitTable title={t('By product (top 20)')} rows={data.by_product} nameKey="product" withMargin />
        <SalesList period={period} employees={data.by_employee} />
      </div>
    </>
  );
}

function SplitTable({ title, rows, nameKey, withMargin }) {
  const columns = [
    { label: keyLabel(nameKey), value: (r) => r.label },
    { label: keyLabel('quantity'), value: (r) => r.quantity },
    { label: keyLabel('revenue'), value: (r) => r.revenue.toFixed(3) },
    ...(withMargin ? [{ label: keyLabel('margin'), value: (r) => r.margin.toFixed(3) }] : []),
  ];
  return (
    <section>
      <div className="toolbar">
        <h2 className="chart-title" style={{ margin: 0 }}>{title}</h2>
        <Button small icon={Download} onClick={() => downloadCsv(`${nameKey}.csv`, columns, rows)}>
          {t('Download CSV')}
        </Button>
      </div>
      <DataTable
        columns={[{ header: keyLabel(nameKey) }, { header: keyLabel('quantity'), num: true }, { header: keyLabel('revenue'), num: true }, { header: keyLabel('margin'), num: true }]}
        isEmpty={rows.length === 0}
        emptyMessage={t('No sales in this period.')}
      >
        {rows.map((row) => (
          <tr key={row.id}>
            <td>{row.label}</td>
            <td className="num">{row.quantity}</td>
            <td className="num">{formatMoney(row.revenue)}</td>
            <td className="num">{formatMoney(row.margin)}</td>
          </tr>
        ))}
      </DataTable>
    </section>
  );
}

// The individual sales, with filters kept in the address.
function SalesList({ period, employees }) {
  const [params, setParams] = useSearchParams();
  const filters = {
    channel: params.get('channel') || '',
    payment_method: params.get('payment_method') || '',
    cashier_id: params.get('cashier_id') || '',
    page: Number(params.get('page') || 1),
  };
  const setFilter = (key, value) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== 'page') next.delete('page');
    setParams(next, { replace: true });
  };
  const [openId, setOpenId] = useState(null);
  const { data, loading, error, reload } = useApi(
    () => api.get('/owner/sales/list', { ...period.query, ...filters }),
    [period.key, filters.channel, filters.payment_method, filters.cashier_id, filters.page]
  );
  const sales = data?.sales || [];

  return (
    <section>
      <div className="toolbar">
        <h2 className="chart-title" style={{ margin: 0 }}>{t('Individual sales')}</h2>
        <div className="row-wrap">
          <select className="input input-small" aria-label={keyLabel('channel')} value={filters.channel} onChange={(e) => setFilter('channel', e.target.value)}>
            <option value="">{t('All channels')}</option>
            {['in_store', 'pickup', 'delivery'].map((c) => <option key={c} value={c}>{channelLabel(c)}</option>)}
          </select>
          <select className="input input-small" aria-label={keyLabel('payment_method')} value={filters.payment_method} onChange={(e) => setFilter('payment_method', e.target.value)}>
            <option value="">{t('All payment methods')}</option>
            {['cash', 'card'].map((p) => <option key={p} value={p}>{paymentLabel(p)}</option>)}
          </select>
          <select className="input input-small" aria-label={keyLabel('employee')} value={filters.cashier_id} onChange={(e) => setFilter('cashier_id', e.target.value)}>
            <option value="">{t('All employees')}</option>
            {employees.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}
          </select>
        </div>
      </div>
      <DataTable
        columns={[{ label: 'Sale' }, { label: 'Date' }, { header: keyLabel('channel') }, { header: keyLabel('payment_method') }, { header: keyLabel('employee') }, { label: 'Items', num: true }, { label: 'Total', num: true }]}
        loading={loading}
        error={error}
        onRetry={reload}
        isEmpty={sales.length === 0}
        emptyMessage={t('No sales match these filters.')}
      >
        {sales.map((sale) => (
          <tr key={sale.id} className="data-row">
            <td>
              <button type="button" className="link-button" onClick={() => setOpenId(sale.id)}>#{sale.id}</button>
            </td>
            <td className="nowrap">{sale.created_at}</td>
            <td>{channelLabel(sale.channel)}</td>
            <td>{paymentLabel(sale.payment_method)}</td>
            <td>{sale.cashier_name}</td>
            <td className="num">{sale.items}</td>
            <td className="num">{formatMoney(sale.total)}</td>
          </tr>
        ))}
      </DataTable>
      {data && <Pagination page={data.page} pageSize={data.page_size} total={data.total} onPage={(page) => setFilter('page', page > 1 ? String(page) : '')} />}
      {openId && <SaleDetail id={openId} onClose={() => setOpenId(null)} />}
    </section>
  );
}

function SaleDetail({ id, onClose }) {
  const { data, loading, error, reload } = useApi(() => api.get(`/owner/sales/${id}`), [id]);
  const sale = data?.sale;
  return (
    <Modal title={t('Sale #{id}', { id })} wide onClose={onClose}>
      {error && <ErrorState error={error} onRetry={reload} />}
      {loading && <SkeletonBlocks count={2} />}
      {sale && (
        <div className="stack">
          <div className="row-wrap caption">
            <span>{sale.created_at}</span>
            <span>{channelLabel(sale.channel)}</span>
            <span>{paymentLabel(sale.payment_method)}</span>
            <span>{sale.cashier_name}</span>
            {sale.order_id && <span>{t('Order #{id}', { id: sale.order_id })}</span>}
          </div>
          <DataTable
            columns={[{ label: 'Product' }, { label: 'Batch' }, { label: 'Expiry date' }, { label: 'Quantity', num: true }, { label: 'Unit price', num: true }, { label: 'Purchase cost', num: true }, { header: keyLabel('margin'), num: true }]}
            isEmpty={false}
          >
            {sale.lines.map((line) => (
              <tr key={line.id}>
                <td>{line.name} {line.dosage}</td>
                <td className="stamp-cell">{line.batch_number}</td>
                <td className="stamp-cell">{formatDate(line.expiry_date)}</td>
                <td className="num">{line.quantity}</td>
                <td className="num">{formatMoney(line.unit_price)}</td>
                <td className="num">{formatMoney(line.purchase_cost)}</td>
                <td className="num">{formatMoney(line.margin)}</td>
              </tr>
            ))}
          </DataTable>
          <div className="summary-line">
            <span>{t('Total')}</span>
            <strong>{formatMoney(sale.total)}</strong>
          </div>
          {sale.delivery_fee > 0 && (
            <div className="summary-line"><span>{keyLabel('delivery_fees')}</span><span>{formatMoney(sale.delivery_fee)}</span></div>
          )}
        </div>
      )}
    </Modal>
  );
}
