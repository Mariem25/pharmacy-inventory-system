// /owner — the owner's landing page: the business at a glance for a period.
// Every number comes from GET /api/owner/overview (computed on the server).
import { Link } from 'react-router-dom';
import { api } from '../../api/client';
import { useApi } from '../../hooks/useApi';
import { PageHeader } from '../../components/ui';
import { ErrorState, SkeletonBlocks } from '../../components/States';
import { formatMoney, pluralize } from '../../format';
import { t } from '../../i18n';
import { usePeriod, PeriodFilter, KpiCard, KpiList, LineChartCard, BarChartCard, shortDate } from '../../owner/kit';
import { channelLabel, keyLabel } from '../../owner/labels';

export default function Overview() {
  const period = usePeriod();
  const { data, loading, error, reload } = useApi(
    () => (period.ready ? api.get('/owner/overview', period.query) : Promise.resolve(null)),
    [period.key]
  );

  const header = (
    <PageHeader title={t('Overview')}>
      <PeriodFilter value={period} range={data?.period} />
    </PageHeader>
  );
  if (error) return <>{header}<ErrorState error={error} onRetry={reload} /></>;
  if (loading || !data) return <>{header}<SkeletonBlocks count={4} /></>;

  const { current: now, changes, stock } = data;
  const kpi = (key, format = 'number') => (
    <KpiCard key={key} label={keyLabel(key)} value={now[key]} format={format} change={changes[key]} />
  );

  return (
    <>
      {header}
      <div className="stack">
        {/* Four figures lead; the revenue chart is the page's main picture;
            the other figures follow as one compact list (DESIGN.md, "Owner pages"). */}
        <section aria-label={t('Key numbers')} className="kpi-grid kpi-grid-lead">
          {kpi('revenue', 'money')}
          {kpi('sales_count')}
          {kpi('average_basket', 'money')}
          <KpiCard
            label={keyLabel('gross_margin')}
            value={now.gross_margin}
            format="money"
            change={changes.gross_margin}
            context={now.margin_percent !== null ? t('{percent}% of revenue', { percent: now.margin_percent }) : null}
          />
        </section>

        <LineChartCard
          title={data.series.unit === 'week' ? t('Revenue per week') : t('Revenue per day')}
          data={data.series.points}
          x="date"
          y="revenue"
          xFormat={shortDate}
          height={320}
        />

        <KpiList
          title={t('Other figures')}
          rows={[
            { key: 'online_orders', label: keyLabel('online_orders'), value: now.online_orders, change: changes.online_orders },
            { key: 'deliveries', label: keyLabel('deliveries'), value: now.deliveries, change: changes.deliveries },
            { key: 'new_customers', label: keyLabel('new_customers'), value: now.new_customers, change: changes.new_customers },
            {
              key: 'forfeited_deposits',
              label: keyLabel('forfeited_deposits'),
              value: now.forfeited_deposits,
              format: 'money',
              change: changes.forfeited_deposits,
            },
            {
              key: 'average_rating',
              label: keyLabel('average_rating'),
              value: now.average_rating,
              format: 'rating',
              change: changes.average_rating,
              context: pluralize(now.review_count, 'review'),
            },
            { key: 'stock_value', label: keyLabel('stock_value'), value: stock.stock_value, format: 'money', context: t('At purchase cost, today') },
            {
              key: 'expiring_value',
              label: keyLabel('expiring_value'),
              value: stock.expiring_value,
              format: 'money',
              context: t('Stock that expires within 30 days'),
            },
          ]}
        />

        <div className="owner-grid">
          <BarChartCard title={t('Revenue by category')} data={data.by_category} x="label" y="revenue" horizontal />
          <BarChartCard
            title={t('In store, pickup and delivery')}
            data={data.by_channel}
            x="id"
            y="revenue"
            xFormat={channelLabel}
          />
        </div>

        <div className="owner-grid">
          <ShortList
            title={t('Top 5 products')}
            items={data.top_products}
            empty={t('No sales in this period.')}
            render={(p) => [p.label, formatMoney(p.revenue)]}
          />
          <ShortList
            title={t('5 slowest-moving products')}
            items={data.slow_products}
            empty={t('No products in stock.')}
            render={(p) => [p.label, t('{sold} sold, {stock} in stock', { sold: p.quantity, stock: p.on_hand })]}
          />
          <ShortList
            title={t('Low stock')}
            link={{ to: '/alerts#low-stock', label: t('{count} in total', { count: data.alerts.low_stock_count }) }}
            items={data.alerts.low_stock}
            empty={t('No product is below its threshold.')}
            render={(p) => [p.label, t('{available} left (threshold {threshold})', { available: p.available, threshold: p.low_stock_threshold })]}
          />
          <ShortList
            title={t('Expiring soon')}
            link={{ to: '/alerts#expiring', label: t('{count} in total', { count: data.alerts.expiring_count }) }}
            items={data.alerts.expiring}
            empty={t('No batch expires within 30 days.')}
            render={(b) => [
              <>
                {b.label} <span className="stamp">{b.batch_number}</span>
              </>,
              t('{days} days', { days: b.days_left }),
            ]}
          />
          <ShortList
            title={t('Next meetings')}
            link={{ to: '/owner/meetings', label: t('All meetings') }}
            items={data.meetings}
            empty={t('No meeting planned.')}
            render={(m) => [m.title, `${m.starts_at} · ${t('{attending} of {invited} attending', m)}`]}
          />
        </div>
      </div>
    </>
  );
}

function ShortList({ title, items, render, empty, link }) {
  return (
    <section className="card">
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
        <h2 className="chart-title" style={{ margin: 0 }}>{title}</h2>
        {link && <Link to={link.to} className="caption">{link.label}</Link>}
      </div>
      {items.length === 0 ? (
        <p className="caption">{empty}</p>
      ) : (
        <ul className="short-list">
          {items.map((item) => {
            const [name, value] = render(item);
            return (
              <li key={item.id}>
                <span>{name}</span>
                <span className="num">{value}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
