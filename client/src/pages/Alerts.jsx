// /alerts — low stock, batches expiring within 30 days, expired batches.
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { api } from '../api/client';
import { useApi } from '../hooks/useApi';
import { Badge, Button, PageHeader } from '../components/ui';
import { DataTable } from '../components/States';
import { BatchAdjustDialog } from '../components/BatchAdjustDialog';
import { expiryBadge, formatDate, formatMoney } from '../format';

export default function Alerts() {
  const { data, loading, error, reload } = useApi(() => api.get('/alerts'), []);
  const [writeOff, setWriteOff] = useState(null); // the batch being written off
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
      <PageHeader title="Alerts" />

      <section className="section" id="low-stock">
        <div className="section-title">
          <h2>Low stock</h2>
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
            { label: 'Actions', header: <span className="visually-hidden">Actions</span> },
          ]}
          isEmpty={lowStock.length === 0}
          emptyMessage="No product is below its low-stock threshold."
        >
          {lowStock.map((product) => (
            <tr key={product.id} className="data-row">
              <td>
                {product.name} {product.dosage}
              </td>
              <td>{product.available === 0 ? <Badge color="red">Out of stock</Badge> : <Badge color="orange">Low stock</Badge>}</td>
              <td className="num">{product.available}</td>
              <td className="num">{product.reserved}</td>
              <td className="num">{product.low_stock_threshold}</td>
              <td className="actions">
                <Button variant="ghost" small to={`/inventory/${product.id}/receive`}>
                  Receive batch
                </Button>
              </td>
            </tr>
          ))}
        </DataTable>
      </section>

      <section className="section" id="expiring">
        <div className="section-title">
          <h2>Expiring within 30 days</h2>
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
          emptyMessage="No batch expires in the next 30 days."
        >
          {expiring.map((batch) => {
            const badge = expiryBadge(batch.days_left);
            return (
              <tr key={batch.id} className="data-row">
                <td>
                  {batch.name} {batch.dosage}
                </td>
                <td>{batch.batch_number}</td>
                <td className="nowrap">{formatDate(batch.expiry_date)}</td>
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
          These batches are sold first automatically (first expiry, first out).
        </p>
      </section>

      <section className="section" id="expired">
        <div className="section-title">
          <h2>Expired</h2>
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
            { label: 'Actions', header: <span className="visually-hidden">Actions</span> },
          ]}
          isEmpty={expired.length === 0}
          emptyMessage="No expired batch has stock left."
        >
          {expired.map((batch) => (
            <tr key={batch.id} className="data-row">
              <td>
                {batch.name} {batch.dosage}
              </td>
              <td>{batch.batch_number}</td>
              <td className="nowrap">{formatDate(batch.expiry_date)}</td>
              <td>
                <Badge color="red">Expired</Badge>
              </td>
              <td className="num">{batch.quantity_remaining}</td>
              <td className="num">{formatMoney(batch.quantity_remaining * batch.purchase_cost)}</td>
              <td className="actions">
                <Button small onClick={() => setWriteOff(batch)}>
                  Write off
                </Button>
              </td>
            </tr>
          ))}
        </DataTable>
        <p className="caption" style={{ marginTop: 8 }}>
          Expired batches are never sold and do not count as stock. Write them off once they are removed from the shelf.
        </p>
      </section>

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
