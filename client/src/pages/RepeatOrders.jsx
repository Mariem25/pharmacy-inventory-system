// /repeat-orders — the customer's repeat orders: a list of items ordered
// again every week or every 4 weeks. On each due date the server creates a
// normal pending order from it; nothing is created from this page directly.
import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Plus, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import { useApi } from '../hooks/useApi';
import { selectCartItems } from '../store/cartSlice';
import { showToast } from '../store/toastSlice';
import { Alert, Badge, Button, PageHeader, RxBadge } from '../components/ui';
import { EmptyState, ErrorState, SkeletonBlocks } from '../components/States';
import { ProductImage } from '../components/ProductImage';
import { ConfirmDialog, Modal } from '../components/Modal';
import { formatDate, formatMoney } from '../format';
import { t } from '../i18n';

// English labels; t() translates them where they are shown.
export const FREQUENCY_LABELS = { weekly: 'Every week', every_4_weeks: 'Every 4 weeks' };
const STATUS = {
  active: { label: 'Active', color: 'green' },
  paused: { label: 'Paused', color: 'yellow' },
  cancelled: { label: 'Cancelled', color: 'gray' },
};

// Today as YYYY-MM-DD, for the earliest allowed start date.
function today() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

// ------------------------- Create / edit form -------------------------
// `existing` is the repeat order being edited, or null for a new one.
function RepeatOrderDialog({ existing, onDone, onClose }) {
  const dispatch = useDispatch();
  const user = useSelector((state) => state.auth.user);
  const cartItems = useSelector(selectCartItems);
  const products = useApi(() => api.get('/products', { page_size: 100 }), []);

  const [lines, setLines] = useState(
    existing
      ? existing.items.map((item) => ({ product_id: String(item.product_id), quantity: String(item.quantity) }))
      : [{ product_id: '', quantity: '1' }]
  );
  const [frequency, setFrequency] = useState(existing?.frequency || 'every_4_weeks');
  const [startDate, setStartDate] = useState(existing && existing.next_run_date >= today() ? existing.next_run_date : today());
  const [pickupName, setPickupName] = useState(existing?.pickup_name || user.name);
  const [pickupPhone, setPickupPhone] = useState(existing?.pickup_phone || user.phone || '');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const updateLine = (index, field, value) =>
    setLines((current) => current.map((line, i) => (i === index ? { ...line, [field]: value } : line)));

  async function handleSubmit(event) {
    event.preventDefault();
    if (lines.some((line) => !line.product_id || !line.quantity)) {
      return setFormError(t('Choose a product and a quantity on every line.'));
    }
    setSaving(true);
    setFormError('');
    const body = { items: lines, frequency, start_date: startDate, pickup_name: pickupName, pickup_phone: pickupPhone };
    try {
      if (existing) {
        await api.put(`/recurring-orders/${existing.id}`, body);
        dispatch(showToast(t('Repeat order saved')));
      } else {
        await api.post('/recurring-orders', body);
        dispatch(showToast(t('Repeat order created. The first order will be placed on {date}.', { date: startDate })));
      }
      onDone();
    } catch (err) {
      const firstFieldProblem = Object.values(err.details).find((value) => typeof value === 'string');
      setFormError(firstFieldProblem ? `${err.message} ${firstFieldProblem}` : err.message);
    } finally {
      setSaving(false);
    }
  }

  const productList = products.data?.products || [];

  return (
    <Modal wide title={existing ? t('Edit repeat order') : t('New repeat order')} onClose={saving ? () => {} : onClose}>
      {products.loading && <SkeletonBlocks count={3} />}
      {products.error && <ErrorState error={products.error} onRetry={products.reload} boxed={false} />}
      {products.data && (
        <form className="stack" onSubmit={handleSubmit} noValidate>
          {formError && <Alert type="error">{formError}</Alert>}

          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t('Product')} *</th>
                  <th className="num" style={{ width: 120 }}>{t('Quantity')} *</th>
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
                        {productList
                          // A product can appear on one line only.
                          .filter((p) => String(p.id) === line.product_id || !lines.some((other) => other.product_id === String(p.id)))
                          .map((product) => (
                            <option key={product.id} value={product.id}>
                              {product.name} {product.dosage}
                              {product.requires_prescription ? ' (Rx)' : ''} · {formatMoney(product.price)}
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
          <div className="row row-wrap">
            <Button small icon={Plus} onClick={() => setLines((current) => [...current, { product_id: '', quantity: '1' }])}>
              {t('Add line')}
            </Button>
            {!existing && cartItems.length > 0 && (
              <Button
                small
                onClick={() => setLines(cartItems.map((item) => ({ product_id: String(item.product_id), quantity: String(item.quantity) })))}
              >
                {t('Copy the items in my cart')}
              </Button>
            )}
          </div>

          <div className="form">
            <label className="field">
              <span className="field-label">{t('How often')} *</span>
              <select className="input" value={frequency} onChange={(event) => setFrequency(event.target.value)}>
                {Object.entries(FREQUENCY_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {t(label)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">{existing ? t('Next order date') : t('First order date')} *</span>
              <input className="input" type="date" min={today()} value={startDate} onChange={(event) => setStartDate(event.target.value)} />
              <span className="field-help">{t('An order is placed for you on this date, then again at the chosen rhythm.')}</span>
            </label>
            <label className="field">
              <span className="field-label">{t('Name of the person collecting')} *</span>
              <input className="input" value={pickupName} onChange={(event) => setPickupName(event.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">{t('Their phone number')} *</span>
              <input className="input" type="tel" value={pickupPhone} onChange={(event) => setPickupPhone(event.target.value)} />
            </label>
          </div>

          <Alert type="info">
            {t('Each order made from this list is a normal order: a pharmacist approves it, the refundable deposit applies (marked as paid automatically in demo mode), and you bring your prescription for any Rx item when you collect.')}
          </Alert>

          <div className="modal-actions">
            <Button onClick={onClose} disabled={saving}>
              {t('Cancel')}
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              {existing ? t('Save repeat order') : t('Create repeat order')}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

// -------------------------------- Page --------------------------------
export default function RepeatOrders() {
  const dispatch = useDispatch();
  const { data, loading, error, reload } = useApi(() => api.get('/recurring-orders'), []);
  const repeatOrders = data?.recurring_orders || [];
  const [dialog, setDialog] = useState(null); // { type: 'form' | 'cancel', order }
  const [busyId, setBusyId] = useState(null);
  const [cancelError, setCancelError] = useState('');

  const closeAndReload = () => {
    setDialog(null);
    reload();
  };

  // action: 'pause' | 'resume' | 'cancel'
  async function changeStatus(order, action, message) {
    setBusyId(order.id);
    setCancelError('');
    try {
      await api.post(`/recurring-orders/${order.id}/${action}`);
      dispatch(showToast(message));
      closeAndReload();
    } catch (err) {
      if (action === 'cancel') setCancelError(err.message);
      else dispatch(showToast(err.message, 'error'));
    } finally {
      setBusyId(null);
    }
  }

  const newButton = (variant) => (
    <Button variant={variant} icon={Plus} onClick={() => setDialog({ type: 'form', order: null })}>
      {t('New repeat order')}
    </Button>
  );

  let content;
  if (loading) {
    content = <SkeletonBlocks count={2} />;
  } else if (error) {
    content = <ErrorState error={error} onRetry={reload} />;
  } else if (repeatOrders.length === 0) {
    content = (
      <EmptyState
        message={t('No repeat orders yet. Set one up for medicines you take regularly, and an order is placed for you each time.')}
        action={newButton('secondary')}
      />
    );
  } else {
    content = (
      <div className="stack">
        {repeatOrders.map((order) => {
          const status = STATUS[order.status];
          const total = order.items.reduce((sum, item) => sum + item.quantity * Math.round(item.price * 1000), 0) / 1000;
          return (
            <article key={order.id} className="card stack">
              <div className="row row-wrap">
                <h3>{t(FREQUENCY_LABELS[order.frequency])}</h3>
                <Badge color={status.color}>{t(status.label)}</Badge>
                <span className="spacer" />
                {order.status === 'active' && <span className="caption">{t('Next order on {date}', { date: formatDate(order.next_run_date) })}</span>}
              </div>

              <ul className="order-lines">
                {order.items.map((item) => (
                  <li key={item.product_id} className="order-line">
                    <ProductImage product={item} size="thumb" />
                    <span className="order-line-name">
                      {item.quantity} × {item.name} {item.dosage} {item.requires_prescription && <RxBadge />}{' '}
                      {!item.is_active && <Badge color="gray">{t('No longer sold')}</Badge>}
                    </span>
                    <span className="order-line-price">{formatMoney((item.quantity * Math.round(item.price * 1000)) / 1000)}</span>
                  </li>
                ))}
              </ul>
              <div className="summary-line summary-total">
                <span>{t("Each order, at today's prices")}</span>
                <span>{formatMoney(total)}</span>
              </div>
              <p className="caption">
                {t('Collected by: {name} · {phone}', { name: order.pickup_name, phone: order.pickup_phone })}
                {order.last_order_id && ' · ' + t('Last order placed: #{id}', { id: order.last_order_id })}
              </p>

              {order.status !== 'cancelled' && (
                <div className="row row-wrap">
                  {order.status === 'active' ? (
                    <Button loading={busyId === order.id} onClick={() => changeStatus(order, 'pause', t('Repeat order paused'))}>
                      {t('Pause')}
                    </Button>
                  ) : (
                    <Button loading={busyId === order.id} onClick={() => changeStatus(order, 'resume', t('Repeat order resumed'))}>
                      {t('Resume')}
                    </Button>
                  )}
                  <Button onClick={() => setDialog({ type: 'form', order })}>{t('Edit')}</Button>
                  <Button
                    onClick={() => {
                      setCancelError('');
                      setDialog({ type: 'cancel', order });
                    }}
                  >
                    {t('Cancel repeat order')}
                  </Button>
                </div>
              )}
            </article>
          );
        })}
      </div>
    );
  }

  return (
    <>
      <PageHeader title={t('Repeat orders')} action={newButton('primary')}>
        <p className="text-secondary">{t('Medicines you need regularly, ordered for you every week or every 4 weeks.')}</p>
      </PageHeader>
      <div style={{ maxWidth: 720 }}>{content}</div>

      {dialog?.type === 'form' && <RepeatOrderDialog existing={dialog.order} onClose={() => setDialog(null)} onDone={closeAndReload} />}
      {dialog?.type === 'cancel' && (
        <ConfirmDialog
          title={t('Cancel repeat order')}
          confirmLabel={t('Cancel repeat order')}
          danger
          loading={busyId === dialog.order.id}
          error={cancelError}
          onConfirm={() => changeStatus(dialog.order, 'cancel', t('Repeat order cancelled'))}
          onClose={() => setDialog(null)}
        >
          {t('No more orders will be placed from this list. Orders already placed are not affected; cancel those from "My orders" if needed. This cannot be undone.')}
        </ConfirmDialog>
      )}
    </>
  );
}
