// Shared pieces of the owner pages: the period filter, number cards with
// their change, the charts (Recharts) and a CSV download.
import { useSearchParams } from 'react-router-dom';
import {
  ResponsiveContainer, LineChart, Line, BarChart, Bar, Cell, XAxis, YAxis, CartesianGrid, Tooltip,
} from 'recharts';
import { t } from '../i18n';
import { formatMoney, formatNumber, ltr } from '../format';
import { keyLabel } from './labels';

// ------------------------------------------------------------ period filter

const PRESETS = [
  { value: 'this_week', label: 'This week' },
  { value: 'this_month', label: 'This month' },
  { value: 'last_month', label: 'Last month' },
  { value: 'last_3_months', label: 'Last 3 months' },
  { value: 'custom', label: 'Custom dates' },
];

// The period lives in the address (?period=last_month), so a page can be
// reloaded or shared and keeps its filter. Returns the query parameters to
// send to the server and a function to change them.
export function usePeriod() {
  const [params, setParams] = useSearchParams();
  const period = params.get('period') || 'this_month';
  const from = params.get('from') || '';
  const to = params.get('to') || '';
  const query = period === 'custom' ? { period, from, to } : { period };
  const ready = period !== 'custom' || (from && to);
  const update = (changes) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    next.delete('page');
    setParams(next, { replace: true });
  };
  return { period, from, to, query, ready, key: JSON.stringify(query), update };
}

export function PeriodFilter({ value, range }) {
  return (
    <div className="period-filter" role="group" aria-label={t('Period')}>
      <select
        className="input input-small"
        aria-label={t('Period')}
        value={value.period}
        onChange={(event) => value.update({ period: event.target.value })}
      >
        {PRESETS.map((preset) => (
          <option key={preset.value} value={preset.value}>
            {t(preset.label)}
          </option>
        ))}
      </select>
      {value.period === 'custom' && (
        <>
          <input
            type="date"
            className="input input-small"
            aria-label={t('From')}
            value={value.from}
            onChange={(event) => value.update({ from: event.target.value })}
          />
          <input
            type="date"
            className="input input-small"
            aria-label={t('To')}
            value={value.to}
            onChange={(event) => value.update({ to: event.target.value })}
          />
        </>
      )}
      {range && (
        <span className="caption">
          {t('{from} to {to}, compared with {prevFrom} to {prevTo}', {
            from: ltr(range.from),
            to: ltr(range.to),
            prevFrom: ltr(range.prevFrom),
            prevTo: ltr(range.prevTo),
          })}
        </span>
      )}
    </div>
  );
}

// ------------------------------------------------------------ numbers

export function formatValue(value, format) {
  if (value === null || value === undefined) return '—';
  switch (format) {
    case 'money':
      return formatMoney(value);
    case 'percent':
      return `${formatNumber(value, 1)}%`;
    case 'rating':
      return t('{rating} / 5', { rating: formatNumber(value, 1) });
    case 'minutes':
      return t('{minutes} min', { minutes: formatNumber(value) });
    default:
      return typeof value === 'number' ? formatNumber(value, 2) : String(value);
  }
}

// "+12.5% vs previous period", or nothing to compare with.
// lowerIsBetter flips the color (for example approval time).
export function Change({ value, lowerIsBetter = false }) {
  if (value === null || value === undefined) {
    return <span className="change change-none">{t('No previous data')}</span>;
  }
  const good = lowerIsBetter ? value < 0 : value > 0;
  const tone = value === 0 ? 'change-none' : good ? 'change-up' : 'change-down';
  const sign = value > 0 ? '+' : '';
  return (
    <span className={`change ${tone}`}>
      {t('{change} vs previous period', { change: ltr(`${sign}${formatNumber(value, 1)}%`) })}
    </span>
  );
}

// A number card. `change` is the percentage from the server (or null).
export function KpiCard({ label, value, format = 'number', change, context, lowerIsBetter }) {
  return (
    <div className="card stat-card kpi-card">
      <span className="label-upper">{label}</span>
      <span className="stat-number">{formatValue(value, format)}</span>
      {change !== undefined ? <Change value={change} lowerIsBetter={lowerIsBetter} /> : null}
      {context && <span className="caption">{context}</span>}
    </div>
  );
}

// The figures that are not in the lead row: one compact list of rows,
// label on the start side, value and change on the end side.
// rows: [{ key, label, value, format, change, context, lowerIsBetter }]
export function KpiList({ title, rows }) {
  return (
    <section className="card kpi-list-card" aria-label={title}>
      <h2 className="chart-title">{title}</h2>
      <dl className="kpi-list">
        {rows.map((row) => (
          <div key={row.key} className="kpi-row">
            <dt>{row.label}</dt>
            <dd>
              <span className="kpi-row-value">{formatValue(row.value, row.format)}</span>
              {row.change !== undefined ? <Change value={row.change} lowerIsBetter={row.lowerIsBetter} /> : null}
              {row.context && <span className="caption">{row.context}</span>}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

// ------------------------------------------------------------ charts
// One series per chart, in the primary teal (DESIGN.md, 6.0:1 on white).
// Thin marks, 4px rounded bar tops, hairline grid, a tooltip on hover, and
// no animation so the chart is complete when the page is printed.

// One accent per chart (DESIGN.md, "Charts"): a line in teal; in a bar chart
// the largest bar in teal and the others in a neutral grey (3.0:1 on white).
const COLORS = { primary: '#1b6e6b', neutral: '#8c9693', hairline: '#e1e5e3', slate: '#545c59' };
const AXIS = { stroke: COLORS.hairline, tick: { fill: COLORS.slate, fontSize: 12 }, tickLine: false };

function ChartTooltip({ active, payload, label, labelFormat, valueFormat, valueLabel }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tooltip">
      <div className="caption">{labelFormat ? labelFormat(label) : label}</div>
      <div className="chart-tooltip-value">
        {valueLabel}: <strong>{formatValue(payload[0].value, valueFormat)}</strong>
      </div>
    </div>
  );
}

const compact = (format) => (value) =>
  format === 'money' ? (value >= 1000 ? `${Math.round(value / 100) / 10}k` : String(Math.round(value))) : String(value);

export function LineChartCard({ title, data, x, y, format = 'money', xFormat, height = 240, domain }) {
  return (
    <figure className="card chart-card">
      <figcaption className="chart-title">{title}</figcaption>
      <ResponsiveContainer width="100%" height={height}>
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke={COLORS.hairline} />
          <XAxis dataKey={x} {...AXIS} tickFormatter={xFormat} minTickGap={24} />
          <YAxis {...AXIS} axisLine={false} width={48} tickFormatter={compact(format)} domain={domain} />
          <Tooltip
            cursor={{ stroke: COLORS.slate, strokeDasharray: '3 3' }}
            content={<ChartTooltip labelFormat={xFormat} valueFormat={format} valueLabel={keyLabel(y)} />}
          />
          <Line
            type="linear"
            dataKey={y}
            stroke={COLORS.primary}
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 5, stroke: '#fff', strokeWidth: 2 }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </figure>
  );
}

export function BarChartCard({ title, data, x, y, format = 'money', xFormat, height = 240, horizontal = false }) {
  const rowHeight = 30;
  // The bar that leads gets the accent, so the eye lands on it first.
  const leader = data.reduce((best, entry, index) => (Number(entry[y]) > Number(data[best]?.[y] ?? -Infinity) ? index : best), 0);
  const chartHeight = horizontal ? Math.max(120, data.length * rowHeight + 24) : height;
  return (
    <figure className="card chart-card">
      <figcaption className="chart-title">{title}</figcaption>
      <ResponsiveContainer width="100%" height={chartHeight}>
        <BarChart
          data={data}
          layout={horizontal ? 'vertical' : 'horizontal'}
          margin={{ top: 8, right: 12, bottom: 0, left: 0 }}
          barCategoryGap={horizontal ? 6 : '20%'}
        >
          <CartesianGrid vertical={horizontal} horizontal={!horizontal} stroke={COLORS.hairline} />
          {horizontal ? (
            <>
              <XAxis type="number" {...AXIS} tickFormatter={compact(format)} />
              <YAxis type="category" dataKey={x} {...AXIS} axisLine={false} width={150} tickFormatter={xFormat} interval={0} />
            </>
          ) : (
            <>
              <XAxis dataKey={x} {...AXIS} tickFormatter={xFormat} interval={0} />
              <YAxis {...AXIS} axisLine={false} width={48} tickFormatter={compact(format)} />
            </>
          )}
          <Tooltip
            cursor={{ fill: 'rgba(27, 110, 107, 0.08)' }}
            content={<ChartTooltip labelFormat={xFormat} valueFormat={format} valueLabel={keyLabel(y)} />}
          />
          <Bar
            dataKey={y}
            fill={COLORS.neutral}
            radius={horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]}
            maxBarSize={40}
            isAnimationActive={false}
          >
            {data.map((entry, index) => (
              <Cell key={index} fill={index === leader ? COLORS.primary : COLORS.neutral} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </figure>
  );
}

// ------------------------------------------------------------ CSV

// Builds a CSV file in the browser and downloads it. Excel opens it
// correctly because of the BOM at the start (accents, Arabic).
export function downloadCsv(filename, columns, rows) {
  const escape = (value) => {
    const text = value === null || value === undefined ? '' : String(value);
    return /[",\n;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const lines = [columns.map((c) => escape(c.label)).join(',')];
  for (const row of rows) lines.push(columns.map((c) => escape(c.value(row))).join(','));
  const blob = new Blob([`﻿${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export const shortDate = (value) => (value ? String(value).slice(5, 10) : '');
