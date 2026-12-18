// /owner/reports/:id — one generated report as a clean printable page.
// "Print / Save as PDF" calls window.print(); styles/owner.css hides the
// sidebar and buttons and sets an A4 page without the browser's header,
// footer or page numbers. Each table can also be downloaded as CSV.
import { useParams } from 'react-router-dom';
import { Download, Printer } from 'lucide-react';
import { api } from '../../api/client';
import { useApi } from '../../hooks/useApi';
import { Button } from '../../components/ui';
import { ErrorState, SkeletonBlocks } from '../../components/States';
import { PharmacyLogo } from '../../components/PharmacyLogo';
import { DEPOSIT_STATUS, ORDER_STATUS, formatDate, formatMoney, ltr } from '../../format';
import { t } from '../../i18n';
import { BarChartCard, Change, LineChartCard, downloadCsv, formatValue, shortDate } from '../../owner/kit';
import { channelLabel, keyLabel, paymentLabel, reportLabel } from '../../owner/labels';

// How one cell is shown, by the column's format.
function cellText(value, format) {
  if (value === null || value === undefined || value === '') return '—';
  switch (format) {
    case 'money':
      return formatMoney(value);
    case 'date':
      return formatDate(value);
    case 'channel':
      return channelLabel(value);
    case 'payment':
      return paymentLabel(value);
    case 'order_status':
      return ORDER_STATUS[value]?.label || value;
    case 'deposit_status':
      return DEPOSIT_STATUS[value]?.label || value;
    case 'rating':
      return `${'★'.repeat(value)} ${value}`;
    default:
      return formatValue(value, format);
  }
}
const isNumeric = (format) => ['number', 'money', 'rating'].includes(format);

export default function ReportView() {
  const { id } = useParams();
  const { data, loading, error, reload } = useApi(() => api.get(`/owner/reports/${id}`), [id]);
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (loading) return <SkeletonBlocks count={4} />;
  const report = data.report;
  const fileBase = `${report.report_type}-${report.period_start}`;

  return (
    <div className="stack">
      <div className="row no-print">
        <Button to="/owner/reports">{t('Back to reports')}</Button>
        <Button variant="primary" icon={Printer} onClick={() => window.print()}>{t('Print / Save as PDF')}</Button>
      </div>

      <article className="report-sheet">
        <header className="report-head">
          <div>
            <div className="report-brand"><PharmacyLogo /></div>
            <h1 className="report-title">{reportLabel(report.report_type)}</h1>
            <div className="report-period">
              {report.period_type === 'weekly' ? t('Weekly') : t('Monthly')}
              {' · '}
              <span className="stamp">
                {t('{from} to {to}', { from: ltr(formatDate(report.period_start)), to: ltr(formatDate(report.period_end)) })}
              </span>
            </div>
          </div>
          <div className="report-meta">
            <div>{t('Generated {date}', { date: ltr(report.generated_at) })}</div>
            <div>{t('By {name}', { name: report.generated_by })}</div>
          </div>
        </header>

        {report.sections.map((section) => (
          <section key={section.key} className="report-section">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <h2>{keyLabel(section.key)}</h2>
              {section.table && section.table.rows.length > 0 && (
                <Button
                  small
                  icon={Download}
                  className="no-print"
                  onClick={() =>
                    downloadCsv(
                      `${fileBase}-${section.key}.csv`,
                      section.table.columns.map((c) => ({
                        label: keyLabel(c.header),
                        value: (row) => (['money'].includes(c.format) ? Number(row[c.key]).toFixed(3) : cellText(row[c.key], c.format === 'rating' ? 'number' : c.format)),
                      })),
                      section.table.rows
                    )
                  }
                >
                  {t('Download CSV')}
                </Button>
              )}
            </div>

            {section.stats && (
              <div className="report-stats">
                {section.stats.map((stat) => (
                  <div key={stat.key} className="report-stat">
                    <div className="label-upper">{keyLabel(stat.key)}</div>
                    <div className="stat-number">{formatValue(stat.value, stat.format)}</div>
                    {'change' in stat && <Change value={stat.change} />}
                  </div>
                ))}
              </div>
            )}

            {section.chart && section.table.rows.length > 0 && (
              section.chart.kind === 'line' ? (
                <LineChartCard title={keyLabel(section.chart.y)} data={section.table.rows} x={section.chart.x} y={section.chart.y} xFormat={shortDate} height={200} />
              ) : (
                <BarChartCard
                  title={keyLabel(section.chart.y)}
                  data={section.table.rows}
                  x={section.chart.x}
                  y={section.chart.y}
                  format={section.table.columns.find((c) => c.key === section.chart.y)?.format || 'number'}
                  xFormat={(value) => cellText(value, section.table.columns.find((c) => c.key === section.chart.x)?.format)}
                  horizontal={section.table.rows.length > 6}
                />
              )
            )}

            {section.table && (
              <div className={`table-wrap ${section.hide_table_in_print ? 'hide-in-print' : ''}`}>
                {section.table.rows.length === 0 ? (
                  <p className="caption">{t('Nothing in this period.')}</p>
                ) : (
                  <table className="table">
                    <thead>
                      <tr>
                        {section.table.columns.map((c) => (
                          <th key={c.key} className={isNumeric(c.format) ? 'num' : undefined}>{keyLabel(c.header)}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {section.table.rows.map((row, index) => (
                        <tr key={index}>
                          {section.table.columns.map((c) => (
                            <td key={c.key} className={isNumeric(c.format) ? 'num' : undefined}>{cellText(row[c.key], c.format)}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </section>
        ))}
      </article>
    </div>
  );
}
