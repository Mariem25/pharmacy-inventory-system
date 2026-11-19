// /orders — the staff order queue: approve, reject, mark ready, complete, cancel.
// Which buttons appear depends on the order's status and the user's role;
// the server enforces the same rules (services/orderStates.js).
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { api } from '../api/client';
import { useApi } from '../hooks/useApi';
import { showToast } from '../store/toastSlice';
import { fetchCounts } from '../store/countsSlice';
import { MANAGER_ROLES } from '../store/authSlice';
import { Alert, Badge, Button, PageHeader, RxBadge } from '../components/ui';
import { DataTable } from '../components/States';
import { ConfirmDialog, Modal } from '../components/Modal';
import { TextAreaField } from '../components/Field';
import { DEPOSIT_STATUS, formatDateTime, formatMoney, ORDER_STATUS, pluralize } from '../format';
import { t } from '../i18n';

const TABS = ['pending', 'approved', 'ready', 'out_for_delivery', 'completed', 'delivered', 'rejected', 'cancelled', 'not_collected'];

const boxesIn = (order) => order.items.reduce((sum, item) => sum + item.quantity, 0);
const itemSummary = (order) => order.items.map((item) => `${item.quantity} × ${item.name} ${item.dosage}`).join(', ');

export default function OrderQueue() {
  const dispatch = useDispatch();
  const user = useSelector((state) => state.auth.user);
  const canApprove = MANAGER_ROLES.includes(user.role); // pharmacist or admin
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = TABS.includes(searchParams.get('status')) ? searchParams.get('status') : 'pending';

  // All recent orders are loaded once; the tabs filter them in the browser.
  const { data, loading, error, reload } = useApi(() => api.get('/orders'), []);
  const orders = data?.orders || [];
  const visible = orders.filter((order) => order.status === tab);
  const countOf = (status) => orders.filter((order) => order.status === status).length;

  // Which window is open: { type: 'detail' | 'reject' | 'cancel' | 'complete', orderId }
  const [dialog, setDialog] = useState(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [reason, setReason] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [prescriptionChecked, setPrescriptionChecked] = useState(false);
  const selected = dialog && orders.find((order) => order.id === dialog.orderId);

  function open(type, order) {
    setActionError('');
    setReason('');
    setPrescriptionChecked(false);
    setDialog({ type, orderId: order.id });
  }

  // Runs one action on the selected order, then refreshes the list.
  async function run(action, body, successMessage) {
    setBusy(true);
    setActionError('');
    try {
      await api.post(`/orders/${selected.id}/${action}`, body);
      dispatch(showToast(successMessage));
      dispatch(fetchCounts());
      setDialog(null);
      reload();
    } catch (err) {
      setActionError(err.details?.reason || err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title={t('Order queue')} />

      <div className="toolbar">
        <div className="tabs" role="tablist" aria-label={t('Order status')}>
          {TABS.map((status) => (
            <button
              key={status}
              role="tab"
              aria-selected={tab === status}
              className={`tab ${tab === status ? 'active' : ''}`}
              onClick={() => setSearchParams({ status })}
            >
              {ORDER_STATUS[status].label}
              {data && <Badge color={status === 'pending' && countOf(status) > 0 ? 'orange' : 'gray'}>{countOf(status)}</Badge>}
            </button>
          ))}
        </div>
        {data && <span className="toolbar-count">{pluralize(visible.length, 'order')}</span>}
      </div>

      <DataTable
        columns={[
          { label: 'Order' },
          { label: 'Customer' },
          { label: 'Pickup person' },
          { label: 'Items' },
          { label: 'Total', num: true },
          { label: 'Placed' },
          { label: 'Status' },
          { label: 'Actions', header: <span className="visually-hidden">{t('Actions')}</span> },
        ]}
        loading={loading}
        error={error}
        onRetry={reload}
        isEmpty={visible.length === 0}
        emptyMessage={t('No orders in "{status}". New customer orders appear under Pending.', { status: ORDER_STATUS[tab].label })}
      >
        {visible.map((order) => (
          <tr key={order.id} className="data-row">
            <td>#{order.id}</td>
            <td>
              {order.customer_name}
              <span className="cell-sub">{order.customer_phone || t('No phone')}</span>
            </td>
            <td>
              {order.pickup_name}
              <span className="cell-sub">{order.pickup_phone}</span>
            </td>
            <td>
              {itemSummary(order)}
{order.needs_prescription && <span className="cell-sub">{t('Prescription to check at pickup')}</span>}
              {order.fulfillment === 'delivery' && <span className="cell-sub">{t('Delivery to {address}', { address: order.delivery_address })}</span>}
            </td>
            <td className="num">{formatMoney(order.total)}</td>
            <td className="nowrap">{formatDateTime(order.created_at)}</td>
            <td>
              <Badge color={ORDER_STATUS[order.status].color}>{ORDER_STATUS[order.status].label}</Badge>
            </td>
            <td className="actions">
              <Button variant="ghost" small onClick={() => open('detail', order)}>
                {t('View')}
              </Button>
            </td>
          </tr>
        ))}
      </DataTable>

      {/* ------------------------- Order details ------------------------- */}
      {selected && dialog.type === 'detail' && (
        <Modal wide title={t('Order #{id}', { id: selected.id })} onClose={() => setDialog(null)}>
          <div className="stack">
            <div className="row row-wrap">
              <Badge color={ORDER_STATUS[selected.status].color}>{ORDER_STATUS[selected.status].label}</Badge>
              {selected.recurring_order_id && <Badge color="gray">{t('Repeat order (created automatically)')}</Badge>}
              <span className="text-secondary">
                {t('Ordered by {name} · {phone} · placed {date}', {
                  name: selected.customer_name,
                  phone: selected.customer_phone || t('No phone'),
                  date: formatDateTime(selected.created_at),
                })}
              </span>
            </div>

            <dl className="detail-list">
              <dt>{t('Fulfillment')}</dt>
              <dd>
                {selected.fulfillment === 'delivery' ? <Badge color="blue">{t('Delivery, cash on delivery')}</Badge> : <Badge color="gray">{t('Pickup')}</Badge>}
              </dd>
              {selected.fulfillment === 'delivery' && (
                <>
                  <dt>{t('Delivery address')}</dt>
                  <dd>{selected.delivery_address}</dd>
                  <dt>{t('Delivery fee')}</dt>
                  <dd>{formatMoney(selected.delivery_fee)}</dd>
                </>
              )}
              <dt>{selected.fulfillment === 'delivery' ? t('Recipient') : t('Pickup person')}</dt>
              <dd>{selected.pickup_name}</dd>
              <dt>{selected.fulfillment === 'delivery' ? t('Recipient phone') : t('Pickup phone')}</dt>
              <dd>{selected.pickup_phone}</dd>
              <dt>{t('Deposit')}</dt>
              <dd>
                {formatMoney(selected.deposit_amount)}{' '}
                <Badge color={DEPOSIT_STATUS[selected.deposit_status].color}>{DEPOSIT_STATUS[selected.deposit_status].label}</Badge>
              </dd>
              {selected.amount_due !== null && (
                <>
                  <dt>{selected.fulfillment === 'delivery' ? t('To pay on delivery') : t('To pay at pickup')}</dt>
                  <dd>{formatMoney(selected.amount_due)}</dd>
                </>
              )}
              {selected.status === 'ready' && selected.fulfillment === 'pickup' && selected.pickup_deadline && (
                <>
                  <dt>{t('Collect before')}</dt>
                  <dd>{t('{date} (then closed automatically, deposit kept)', { date: formatDateTime(selected.pickup_deadline) })}</dd>
                </>
              )}
            </dl>

            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>{t('Product')}</th>
                    <th className="num">{t('Qty')}</th>
                    <th className="num">{t('Unit price')}</th>
                    <th className="num">{t('Line total')}</th>
                  </tr>
                </thead>
                <tbody>
                  {selected.items.map((item) => (
                    <tr key={item.product_id}>
                      <td>
                        <span className="row">
                          {item.name} {item.dosage}
                          {item.requires_prescription && <RxBadge />}
                        </span>
                      </td>
                      <td className="num">{item.quantity}</td>
                      <td className="num">{formatMoney(item.unit_price)}</td>
                      <td className="num">{formatMoney((item.quantity * Math.round(item.unit_price * 1000)) / 1000)}</td>
                    </tr>
                  ))}
                  <tr>
                    <td colSpan={3}>
                      <strong>{t('Total')}</strong>
                    </td>
                    <td className="num">
                      <strong>{formatMoney(selected.total)}</strong>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {selected.status === 'rejected' && <Alert type="error">{t('Rejected: {reason}', { reason: selected.rejection_reason })}</Alert>}

{selected.needs_prescription && selected.status !== 'completed' && (
              <Alert type="info">
                {t('This order contains a prescription-only medicine. The customer brings the prescription, and it must be checked before the order is handed over.')}
              </Alert>
            )}
            {selected.prescription_checked_at && (
              <p className="caption">{t('Prescription checked at pickup on {date}.', { date: formatDateTime(selected.prescription_checked_at) })}</p>
            )}

            {actionError && <Alert type="error">{actionError}</Alert>}
            {selected.status === 'pending' && !canApprove && (
              <p className="caption">{t('Waiting for a pharmacist to approve or reject this order.')}</p>
            )}
          </div>

          <div className="modal-actions">
            <Button onClick={() => setDialog(null)}>{t('Close')}</Button>

            {/* Any staff member may cancel a pending order (for example when the customer phones). */}
            {selected.status === 'pending' && <Button onClick={() => open('cancel', selected)}>{t('Cancel order')}</Button>}

            {selected.status === 'pending' && canApprove && (
              <>
                <Button onClick={() => open('reject', selected)}>{t('Reject order')}</Button>
                <Button
                  variant="primary"
                  loading={busy}
                  onClick={() => run('approve', {}, t('Order #{id} approved: {boxes} reserved', { id: selected.id, boxes: pluralize(boxesIn(selected), 'box', 'boxes') }))}
                >
                  {t('Approve order')}
                </Button>
              </>
            )}

            {selected.status === 'approved' && (
              <>
                <Button onClick={() => open('cancel', selected)}>{t('Cancel order')}</Button>
                <Button variant="primary" loading={busy} onClick={() => run('ready', {}, t('Order #{id} is ready', { id: selected.id }))}>
                  {t('Mark as ready')}
                </Button>
              </>
            )}

            {selected.status === 'ready' && selected.fulfillment === 'pickup' && (
              <>
                <Button onClick={() => open('cancel', selected)}>{t('Cancel order')}</Button>
                <Button variant="primary" onClick={() => open('complete', selected)}>
                  {t('Mark as picked up')}
                </Button>
              </>
            )}

            {selected.status === 'ready' && selected.fulfillment === 'delivery' && (
              <>
                <Button onClick={() => open('cancel', selected)}>{t('Cancel order')}</Button>
                <Button variant="primary" loading={busy} onClick={() => run('out-for-delivery', {}, t('Order #{id} is out for delivery', { id: selected.id }))}>
                  {t('Send out for delivery')}
                </Button>
              </>
            )}

            {selected.status === 'out_for_delivery' && (
              <>
                <Button onClick={() => open('cancel', selected)}>{t('Cancel order (failed delivery)')}</Button>
                <Button variant="primary" onClick={() => open('delivered', selected)}>
                  {t('Mark as delivered')}
                </Button>
              </>
            )}
          </div>
        </Modal>
      )}

      {/* ----------------------------- Reject ----------------------------- */}
      {selected && dialog.type === 'reject' && (
        <ConfirmDialog
          title={t('Reject order #{id}', { id: selected.id })}
          confirmLabel={t('Reject order')}
          danger
          loading={busy}
          onConfirm={() => run('reject', { reason }, t('Order #{id} rejected', { id: selected.id }))}
          onClose={() => open('detail', selected)}
        >
          <div className="stack">
            <p>
              {t('The customer will see this reason in "My orders" and their deposit of {amount} is refunded. A rejected order cannot be reopened.', {
                amount: formatMoney(selected.deposit_amount),
              })}
            </p>
            <TextAreaField
              label={t('Reason for the customer')}
              required
              error={actionError}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </div>
        </ConfirmDialog>
      )}

      {/* ----------------------------- Cancel ----------------------------- */}
      {selected && dialog.type === 'cancel' && (
        <ConfirmDialog
          title={t('Cancel order #{id}', { id: selected.id })}
          confirmLabel={t('Cancel order')}
          danger
          loading={busy}
          error={actionError}
          onConfirm={() =>
            run(
              'cancel',
              {},
              selected.status === 'pending'
                ? t('Order #{id} cancelled', { id: selected.id })
                : t('Order #{id} cancelled: {boxes} released', { id: selected.id, boxes: pluralize(boxesIn(selected), 'box', 'boxes') })
            )
          }
          onClose={() => open('detail', selected)}
        >
          {selected.status === 'pending'
            ? t('This order is still pending, so no stock is reserved for it. Cancelling cannot be undone; the customer would need to place a new order.')
            : t('Cancelling releases {boxes} back to available stock. This cannot be undone.', {
                boxes: pluralize(boxesIn(selected), 'reserved box', 'reserved boxes'),
              })}{' '}
          {t('The deposit of {amount} is refunded to the customer.', { amount: formatMoney(selected.deposit_amount) })}
        </ConfirmDialog>
      )}

      {/* ---------------------------- Delivered ---------------------------- */}
      {selected && dialog.type === 'delivered' && (
        <ConfirmDialog
          title={t('Delivered: order #{id}', { id: selected.id })}
          confirmLabel={t('Mark as delivered')}
          loading={busy}
          error={actionError}
          onConfirm={() => run('delivered', {}, t('Order #{id} delivered: {amount} taken in cash', { id: selected.id, amount: formatMoney(selected.amount_due ?? selected.grand_total) }))}
          onClose={() => open('detail', selected)}
        >
          <div className="stack">
            <p>
              {t('Confirm that {name} received the order at {address} and paid in cash.', {
                name: selected.pickup_name,
                address: selected.delivery_address,
              })}{' '}
              {t('Stock is deducted now, from the batches that expire first.')}
            </p>
            <div>
              <div className="summary-line">
                <span>{t('Medicines')}</span>
                <span>{formatMoney(selected.total)}</span>
              </div>
              <div className="summary-line">
                <span>{t('Delivery fee')}</span>
                <span>{formatMoney(selected.delivery_fee)}</span>
              </div>
              <div className="summary-line">
                <span>{t('Deposit already paid online')}</span>
                <span>− {formatMoney(selected.deposit_amount)}</span>
              </div>
              <div className="summary-line summary-total">
                <span>{t('Cash taken')}</span>
                <span>{formatMoney(selected.amount_due ?? selected.grand_total)}</span>
              </div>
            </div>
          </div>
        </ConfirmDialog>
      )}

      {/* ---------------------------- Complete ---------------------------- */}
      {selected && dialog.type === 'complete' && (
        <ConfirmDialog
          title={t('Pick up order #{id}', { id: selected.id })}
          confirmLabel={t('Mark as picked up')}
          loading={busy}
          error={actionError}
          confirmDisabled={selected.needs_prescription && !prescriptionChecked}
          onConfirm={() =>
            run(
              'complete',
              { payment_method: paymentMethod, prescription_checked: prescriptionChecked },
              t('Order #{id} completed: {amount} taken, deposit deducted', { id: selected.id, amount: formatMoney(selected.amount_due ?? selected.total) })
            )
          }
          onClose={() => open('detail', selected)}
        >
          <div className="stack">
            <p>
              {t('Hand the order to {name} ({phone}).', { name: selected.pickup_name, phone: selected.pickup_phone })}{' '}
              {t('Stock is deducted now, from the batches that expire first.')}
            </p>
            {/* Receipt lines: the deposit paid online is taken off the amount to pay now. */}
            <div>
              <div className="summary-line">
                <span>{t('Order total')}</span>
                <span>{formatMoney(selected.total)}</span>
              </div>
              <div className="summary-line">
                <span>{t('Deposit already paid online')}</span>
                <span>− {formatMoney(selected.deposit_amount)}</span>
              </div>
              <div className="summary-line summary-total">
                <span>{t('To take now')}</span>
                <span>{formatMoney(selected.amount_due ?? selected.total)}</span>
              </div>
            </div>
            <label className="field">
              <span className="field-label">{t('Payment method')}</span>
              <select className="input" value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}>
                <option value="cash">{t('Cash')}</option>
                <option value="card">{t('Card')}</option>
              </select>
            </label>
            {/* The server refuses the pickup of an Rx order unless this is ticked. */}
            {selected.needs_prescription && (
              <label className="checkbox">
                <input type="checkbox" checked={prescriptionChecked} onChange={(event) => setPrescriptionChecked(event.target.checked)} />
                {t('Prescription checked (required: this order has a prescription-only medicine)')}
              </label>
            )}
          </div>
        </ConfirmDialog>
      )}
    </>
  );
}
