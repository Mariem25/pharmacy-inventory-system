// /purchase-orders — orders the pharmacy sends to a supplier.
// draft -> sent -> received. Receiving creates one batch per line.
import { useState } from 'react';
import { useDispatch } from 'react-redux';
import { Plus, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import { useApi } from '../hooks/useApi';
import { showToast } from '../store/toastSlice';
import { fetchCounts } from '../store/countsSlice';
import { Alert, Badge, Button, PageHeader } from '../components/ui';
import { DataTable, ErrorState, SkeletonBlocks } from '../components/States';
import { ConfirmDialog, Modal } from '../components/Modal';
import { formatDate, formatMoney, pluralize, PURCHASE_ORDER_STATUS } from '../format';
import { t } from '../i18n';

const lineSummary = (order) => order.items.map((item) => `${item.quantity} × ${item.name} ${item.dosage}`).join(', ');

// ------------------------- New purchase order -------------------------
function NewOrderDialog({ onDone, onClose }) {
  const dispatch = useDispatch();
  // Suppliers and products for the two selects, loaded together.
  const { data, loading, error, reload } = useApi(
    () => Promise.all([api.get('/suppliers'), api.get('/products', { page_size: 100 })]),
    []
  );
  const [supplierId, setSupplierId] = useState('');
  const [lines, setLines] = useState([{ product_id: '', quantity: '', unit_cost: '' }]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const updateLine = (index, field, value) =>
    setLines((current) => current.map((line, i) => (i === index ? { ...line, [field]: value } : line)));

  async function handleSubmit(event) {
    event.preventDefault();
    // Simple checks here for quick feedback; the server validates again.
    if (!supplierId) return setFormError(t('Choose a supplier.'));
    if (lines.some((line) => !line.product_id || !line.quantity || line.unit_cost === '')) {
      return setFormError(t('Fill in the product, quantity and unit cost on every line.'));
    }
    setSaving(true);
    setFormError('');
    try {
      const { id } = await api.post('/purchase-orders', { supplier_id: supplierId, items: lines });
      dispatch(showToast(t('Purchase order #{id} created as a draft', { id })));
      onDone();
    } catch (err) {
      const firstFieldProblem = Object.values(err.details)[0];
      setFormError(firstFieldProblem ? `${err.message} ${firstFieldProblem}` : err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal wide title={t('New purchase order')} onClose={saving ? () => {} : onClose}>
      {loading && <SkeletonBlocks count={3} />}
      {error && <ErrorState error={error} onRetry={reload} boxed={false} />}
      {data && (
        <form className="stack" onSubmit={handleSubmit} noValidate>
          {formError && <Alert type="error">{formError}</Alert>}
          <label className="field">
            <span className="field-label">{t('Supplier')} *</span>
            <select className="input" value={supplierId} onChange={(event) => setSupplierId(event.target.value)}>
              <option value="">{t('Choose a supplier')}</option>
              {data[0].suppliers.map((supplier) => (
                <option key={supplier.id} value={supplier.id}>
                  {supplier.name}
                </option>
              ))}
            </select>
          </label>

          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t('Product')} *</th>
                  <th className="num" style={{ width: 120 }}>{t('Quantity')} *</th>
                  <th className="num" style={{ width: 150 }}>{t('Unit cost (TND)')} *</th>
                  <th style={{ width: 56 }} />
                </tr>
              </thead>
              <tbody>
                {lines.map((line, index) => (
                  <tr key={index}>
                    <td>
                      <select
                        className="input input-small"
                        aria-label={t('Product on line {n}', { n: index + 1 })}
                        value={line.product_id}
                        onChange={(event) => updateLine(index, 'product_id', event.target.value)}
                      >
                        <option value="">{t('Choose a product')}</option>
                        {data[1].products
                          // A product can appear on one line only.
                          .filter((p) => String(p.id) === line.product_id || !lines.some((other) => other.product_id === String(p.id)))
                          .map((product) => (
                            <option key={product.id} value={product.id}>
                              {product.name} {product.dosage} ({t('{count} available', { count: product.available })})
                            </option>
                          ))}
                      </select>
                    </td>
                    <td>
                      <input
                        className="input input-small input-num"
                        inputMode="numeric"
                        aria-label={t('Quantity on line {n}', { n: index + 1 })}
                        value={line.quantity}
                        onChange={(event) => updateLine(index, 'quantity', event.target.value)}
                      />
                    </td>
                    <td>
                      <input
                        className="input input-small input-num"
                        inputMode="decimal"
                        aria-label={t('Unit cost on line {n}', { n: index + 1 })}
                        value={line.unit_cost}
                        onChange={(event) => updateLine(index, 'unit_cost', event.target.value)}
                      />
                    </td>
                    <td>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={t('Remove line {n}', { n: index + 1 })}
                        disabled={lines.length === 1}
                        onClick={() => setLines((current) => current.filter((_, i) => i !== index))}
                      >
                        <Trash2 size={16} aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div>
            <Button small icon={Plus} onClick={() => setLines((current) => [...current, { product_id: '', quantity: '', unit_cost: '' }])}>
              {t('Add line')}
            </Button>
          </div>

          <div className="modal-actions">
            <Button onClick={onClose} disabled={saving}>
              {t('Cancel')}
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              {t('Create draft')}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

// --------------------------- Receive delivery ---------------------------
// The pharmacist types the batch number and expiry date printed on each
// delivered product. Quantities and costs come from the purchase order.
function ReceiveDialog({ order, onDone, onClose }) {
  const dispatch = useDispatch();
  const [info, setInfo] = useState(() =>
    order.items.map((item) => ({ product_id: item.product_id, batch_number: '', expiry_date: '' }))
  );
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const update = (index, field, value) =>
    setInfo((current) => current.map((entry, i) => (i === index ? { ...entry, [field]: value } : entry)));

  async function handleSubmit(event) {
    event.preventDefault();
    if (info.some((entry) => !entry.batch_number.trim() || !entry.expiry_date)) {
      return setFormError(t('Enter the batch number and expiry date for every line.'));
    }
    setSaving(true);
    setFormError('');
    try {
      await api.post(`/purchase-orders/${order.id}/receive`, { items: info });
      dispatch(showToast(t('Purchase order #{id} received: {batches} added to stock', { id: order.id, batches: pluralize(order.items.length, 'batch', 'batches') })));
      dispatch(fetchCounts());
      onDone();
    } catch (err) {
      const firstFieldProblem = Object.values(err.details).find((value) => typeof value === 'string');
      setFormError(firstFieldProblem || err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal wide title={t('Receive purchase order #{id}', { id: order.id })} onClose={saving ? () => {} : onClose}>
      <form className="stack" onSubmit={handleSubmit} noValidate>
        <p>
          {t('Receiving adds {batches} from {supplier} to stock. This cannot be undone.', {
            batches: pluralize(order.items.length, 'batch', 'batches'),
            supplier: order.supplier_name,
          })}
        </p>
        {formError && <Alert type="error">{formError}</Alert>}
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>{t('Product')}</th>
                <th className="num">{t('Quantity')}</th>
                <th>{t('Batch number')} *</th>
                <th>{t('Expiry date')} *</th>
              </tr>
            </thead>
            <tbody>
              {order.items.map((item, index) => (
                <tr key={item.product_id}>
                  <td>
                    {item.name} {item.dosage}
                  </td>
                  <td className="num">{item.quantity}</td>
                  <td>
                    <input
                      className="input input-small"
                      aria-label={t('Batch number for {name}', { name: item.name })}
                      value={info[index].batch_number}
                      onChange={(event) => update(index, 'batch_number', event.target.value)}
                    />
                  </td>
                  <td>
                    <input
                      className="input input-small"
                      type="date"
                      aria-label={t('Expiry date for {name}', { name: item.name })}
                      value={info[index].expiry_date}
                      onChange={(event) => update(index, 'expiry_date', event.target.value)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="modal-actions">
          <Button onClick={onClose} disabled={saving}>
            {t('Go back')}
          </Button>
          <Button type="submit" variant="primary" loading={saving}>
            {t('Receive delivery')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

// -------------------------------- Page --------------------------------
export default function PurchaseOrders() {
  const dispatch = useDispatch();
  const { data, loading, error, reload } = useApi(() => api.get('/purchase-orders'), []);
  const orders = data?.purchase_orders || [];
  const [dialog, setDialog] = useState(null); // { type: 'new' | 'send' | 'receive', order }
  const [busy, setBusy] = useState(false);
  const [sendError, setSendError] = useState('');

  const closeAndReload = () => {
    setDialog(null);
    reload();
  };

  async function sendOrder() {
    setBusy(true);
    setSendError('');
    try {
      await api.post(`/purchase-orders/${dialog.order.id}/send`);
      dispatch(showToast(t('Purchase order #{id} marked as sent', { id: dialog.order.id })));
      closeAndReload();
    } catch (err) {
      setSendError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const newButton = (variant) => (
    <Button variant={variant} icon={Plus} onClick={() => setDialog({ type: 'new' })}>
      {t('New purchase order')}
    </Button>
  );

  return (
    <>
      <PageHeader title={t('Purchase orders')} action={newButton('primary')} />

      <div className="toolbar">
        <Button variant="ghost" to="/suppliers">
          {t('Go to suppliers')}
        </Button>
        {data && <span className="toolbar-count">{pluralize(orders.length, 'purchase order')}</span>}
      </div>

      <DataTable
        columns={[
          { label: 'Order' },
          { label: 'Supplier' },
          { label: 'Lines' },
          { label: 'Total cost', num: true },
          { label: 'Created' },
          { label: 'Status' },
          { label: 'Actions', header: <span className="visually-hidden">{t('Actions')}</span> },
        ]}
        loading={loading}
        error={error}
        onRetry={reload}
        isEmpty={orders.length === 0}
        emptyMessage={t('No purchase orders yet. Create one to restock from a supplier.')}
        emptyAction={newButton('secondary')}
      >
        {orders.map((order) => {
          const status = PURCHASE_ORDER_STATUS[order.status];
          return (
            <tr key={order.id} className="data-row">
              <td>#{order.id}</td>
              <td>{order.supplier_name}</td>
              <td>{lineSummary(order)}</td>
              <td className="num">{formatMoney(order.total_cost)}</td>
              <td>
                <span className="nowrap">{formatDate(order.created_at)}</span>
                <span className="cell-sub">{t('by {name}', { name: order.created_by_name })}</span>
              </td>
              <td>
                <Badge color={status.color}>{status.label}</Badge>
                {order.received_at && <span className="cell-sub nowrap">{formatDate(order.received_at)}</span>}
              </td>
              <td className="actions">
                {order.status === 'draft' && (
                  <Button small onClick={() => setDialog({ type: 'send', order })}>
                    {t('Mark as sent')}
                  </Button>
                )}
                {order.status === 'sent' && (
                  <Button small onClick={() => setDialog({ type: 'receive', order })}>
                    {t('Receive delivery')}
                  </Button>
                )}
              </td>
            </tr>
          );
        })}
      </DataTable>

      {dialog?.type === 'new' && <NewOrderDialog onClose={() => setDialog(null)} onDone={closeAndReload} />}
      {dialog?.type === 'receive' && <ReceiveDialog order={dialog.order} onClose={() => setDialog(null)} onDone={closeAndReload} />}
      {dialog?.type === 'send' && (
        <ConfirmDialog
          title={t('Send purchase order #{id}', { id: dialog.order.id })}
          confirmLabel={t('Mark as sent')}
          loading={busy}
          error={sendError}
          onConfirm={sendOrder}
          onClose={() => setDialog(null)}
        >
          {t('This records that the order was sent to {supplier}. A sent order can no longer be changed; the next step is to receive the delivery.', {
            supplier: dialog.order.supplier_name,
          })}
        </ConfirmDialog>
      )}
    </>
  );
}
