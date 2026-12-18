// /alerts — two tabs: stock alerts (low stock, expiring, expired) and
// "Customers to call" (waiting-list customers whose product is back).
import { useEffect, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { showToast } from '../store/toastSlice';
import { fetchCounts } from '../store/countsSlice';
import { api } from '../api/client';
import { useApi } from '../hooks/useApi';
import { Badge, Button, PageHeader } from '../components/ui';
import { DataTable } from '../components/States';
import { BatchAdjustDialog } from '../components/BatchAdjustDialog';
import { expiryBadge, formatDate, formatDateTime, formatMoney } from '../format';
import { t } from '../i18n';

export default function Alerts() {
  const { data, loading, error, reload } = useApi(() => api.get('/alerts'), []);
  const [writeOff, setWriteOff] = useState(null); // the batch being written off
  const dispatch = useDispatch();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get('tab') === 'calls' ? 'calls' : 'stock';

  // Second tab: customers who asked "notify me" and whose product is back.
  const calls = useApi(() => api.get('/waiting-list/to-call'), []);
  const toCall = calls.data?.entries || [];
  const [callingId, setCallingId] = useState(null);

  async function markCalled(entry) {
    setCallingId(entry.id);
    try {
      await api.post(`/waiting-list/${entry.id}/called`);
      dispatch(showToast(t('{name} marked as called', { name: entry.customer_name })));
      dispatch(fetchCounts());
      calls.reload();
    } catch (err) {
      dispatch(showToast(err.message, 'error'));
    } finally {
      setCallingId(null);
    }
  }
  const location = useLocation();

  // The dashboard links to /alerts#expired etc.: scroll to that section.
  useEffect(() => {
    if (!loading && location.hash) {
      document.getElementById(location.hash.slice(1))?.scrollIntoView();
    }
  }, [loading, location.hash]);

  const lowStock = data?.low_stock || [];
  const expiring = data?.expiring || [];
  const expired = data?.expired || [];
  const tableState = { loading, error, onRetry: reload, skeletonRows: 3 };

  return (
    <>
      <PageHeader title={t('Alerts')} />

      <div className="toolbar">
        <div className="tabs" role="tablist" aria-label={t('Alert type')}>
          <button role="tab" aria-selected={tab === 'stock'} className={`tab ${tab === 'stock' ? 'active' : ''}`} onClick={() => setSearchParams({})}>
            {t('Stock alerts')}
            {data && <Badge color={lowStock.length + expiring.length + expired.length > 0 ? 'orange' : 'gray'}>{lowStock.length + expiring.length + expired.length}</Badge>}
          </button>
          <button role="tab" aria-selected={tab === 'calls'} className={`tab ${tab === 'calls' ? 'active' : ''}`} onClick={() => setSearchParams({ tab: 'calls' })}>
            {t('Customers to call')}
            {calls.data && <Badge color={toCall.length > 0 ? 'orange' : 'gray'}>{toCall.length}</Badge>}
          </button>
        </div>
      </div>

      {tab === 'calls' && (
        <section className="section">
          <DataTable
            columns={[
              { label: 'Customer' },
              { label: 'Phone' },
              { label: 'Product' },
              { label: 'Asked on' },
              { label: 'Back in stock since' },
              { label: 'Actions', header: <span className="visually-hidden">{t('Actions')}</span> },
            ]}
            loading={calls.loading}
            error={calls.error}
            onRetry={calls.reload}
            skeletonRows={3}
            isEmpty={toCall.length === 0}
            emptyMessage={t('Nobody to call. Customers who asked to be notified appear here when a batch of their product is received.')}
          >
            {toCall.map((entry) => (
              <tr key={entry.id} className="data-row">
                <td>{entry.customer_name}</td>
                <td className="nowrap">{entry.customer_phone ? <a href={`tel:${entry.customer_phone}`}>{entry.customer_phone}</a> : t('No phone')}</td>
                <td>
                  {entry.product_name} {entry.dosage}
                </td>
                <td className="nowrap">{formatDate(entry.created_at)}</td>
                <td className="nowrap">{formatDateTime(entry.notified_at)}</td>
                <td className="actions">
                  <Button small loading={callingId === entry.id} onClick={() => markCalled(entry)}>
                    {t('Called')}
                  </Button>
                </td>
              </tr>
            ))}
          </DataTable>
          <p className="caption" style={{ marginTop: 8 }}>
            {t('Oldest request first. Click "Called" once you have phoned the customer.')}
          </p>
        </section>
      )}

      {tab === 'stock' && (
        <>
      <section className="section" id="low-stock">
        <div className="section-title">
          <h2>{t('Low stock')}</h2>
          {data && <Badge color={lowStock.length > 0 ? 'orange' : 'gray'}>{lowStock.length}</Badge>}
        </div>
        <DataTable
          {...tableState}
          columns={[
            { label: 'Product' },
            { label: 'Status' },
            { label: 'Available', num: true },
            { label: 'Reserved', num: true },
            { label: 'Threshold', num: true },
            { label: 'Actions', header: <span className="visually-hidden">{t('Actions')}</span> },
          ]}
          isEmpty={lowStock.length === 0}
          emptyMessage={t('No product is below its low-stock threshold.')}
        >
          {lowStock.map((product) => (
            <tr key={product.id} className="data-row">
              <td>
                {product.name} {product.dosage}
              </td>
              <td>{product.available === 0 ? <Badge color="red">{t('Out of stock')}</Badge> : <Badge color="orange">{t('Low stock')}</Badge>}</td>
              <td className="num">{product.available}</td>
              <td className="num">{product.reserved}</td>
              <td className="num">{product.low_stock_threshold}</td>
              <td className="actions">
                <Button variant="ghost" small to={`/inventory/${product.id}/receive`}>
                  {t('Receive batch')}
                </Button>
              </td>
            </tr>
          ))}
        </DataTable>
      </section>

      <section className="section" id="expiring">
        <div className="section-title">
          <h2>{t('Expiring within 30 days')}</h2>
          {data && <Badge color={expiring.length > 0 ? 'orange' : 'gray'}>{expiring.length}</Badge>}
        </div>
        <DataTable
          {...tableState}
          columns={[
            { label: 'Product' },
            { label: 'Batch number' },
            { label: 'Expiry date' },
            { label: 'Status' },
            { label: 'Remaining', num: true },
            { label: 'Purchase value', num: true },
          ]}
          isEmpty={expiring.length === 0}
          emptyMessage={t('No batch expires in the next 30 days.')}
        >
          {expiring.map((batch) => {
            const badge = expiryBadge(batch.days_left);
            return (
              <tr key={batch.id} className="data-row">
                <td>
                  {batch.name} {batch.dosage}
                </td>
                <td className="stamp-cell">{batch.batch_number}</td>
                <td className="stamp-cell">{formatDate(batch.expiry_date)}</td>
                <td>
                  <Badge color={badge.color}>{badge.label}</Badge>
                </td>
                <td className="num">{batch.quantity_remaining}</td>
                <td className="num">{formatMoney(batch.quantity_remaining * batch.purchase_cost)}</td>
              </tr>
            );
          })}
        </DataTable>
        <p className="caption" style={{ marginTop: 8 }}>
          {t('These batches are sold first automatically (first expiry, first out).')}
        </p>
      </section>

      <section className="section" id="expired">
        <div className="section-title">
          <h2>{t('Expired')}</h2>
          {data && <Badge color={expired.length > 0 ? 'red' : 'gray'}>{expired.length}</Badge>}
        </div>
        <DataTable
          {...tableState}
          columns={[
            { label: 'Product' },
            { label: 'Batch number' },
            { label: 'Expiry date' },
            { label: 'Status' },
            { label: 'Remaining', num: true },
            { label: 'Purchase value', num: true },
            { label: 'Actions', header: <span className="visually-hidden">{t('Actions')}</span> },
          ]}
          isEmpty={expired.length === 0}
          emptyMessage={t('No expired batch has stock left.')}
        >
          {expired.map((batch) => (
            <tr key={batch.id} className="data-row">
              <td>
                {batch.name} {batch.dosage}
              </td>
              <td className="stamp-cell">{batch.batch_number}</td>
              <td className="stamp-cell">{formatDate(batch.expiry_date)}</td>
              <td>
                <Badge color="red">{t('Expired')}</Badge>
              </td>
              <td className="num">{batch.quantity_remaining}</td>
              <td className="num">{formatMoney(batch.quantity_remaining * batch.purchase_cost)}</td>
              <td className="actions">
                <Button small onClick={() => setWriteOff(batch)}>
                  {t('Write off')}
                </Button>
              </td>
            </tr>
          ))}
        </DataTable>
        <p className="caption" style={{ marginTop: 8 }}>
          {t('Expired batches are never sold and do not count as stock. Write them off once they are removed from the shelf.')}
        </p>
      </section>

        </>
      )}

      {writeOff && (
        <BatchAdjustDialog
          batch={writeOff}
          mode="writeoff"
          productName={`${writeOff.name} ${writeOff.dosage}`}
          onClose={() => setWriteOff(null)}
          onDone={() => {
            setWriteOff(null);
            reload();
          }}
        />
      )}
    </>
  );
}
