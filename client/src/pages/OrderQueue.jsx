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
      <PageHeader title="Order queue" />

      <div className="toolbar">
        <div className="tabs" role="tablist" aria-label="Order status">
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
          { label: 'Actions', header: <span className="visually-hidden">Actions</span> },
        ]}
        loading={loading}
        error={error}
        onRetry={reload}
        isEmpty={visible.length === 0}
        emptyMessage={`No ${ORDER_STATUS[tab].label.toLowerCase()} orders. New customer orders appear under Pending.`}
      >
        {visible.map((order) => (
          <tr key={order.id} className="data-row">
            <td>#{order.id}</td>
            <td>
              {order.customer_name}
              <span className="cell-sub">{order.customer_phone || 'No phone'}</span>
            </td>
            <td>
              {order.pickup_name}
              <span className="cell-sub">{order.pickup_phone}</span>
            </td>
            <td>
              {itemSummary(order)}
{order.needs_prescription && <span className="cell-sub">Prescription to check at pickup</span>}
              {order.fulfillment === 'delivery' && <span className="cell-sub">Delivery to {order.delivery_address}</span>}
            </td>
            <td className="num">{formatMoney(order.total)}</td>
            <td className="nowrap">{formatDateTime(order.created_at)}</td>
            <td>
              <Badge color={ORDER_STATUS[order.status].color}>{ORDER_STATUS[order.status].label}</Badge>
            </td>
            <td className="actions">
              <Button variant="ghost" small onClick={() => open('detail', order)}>
                View
              </Button>
            </td>
          </tr>
        ))}
      </DataTable>

      {/* ------------------------- Order details ------------------------- */}
      {selected && dialog.type === 'detail' && (
        <Modal wide title={`Order #${selected.id}`} onClose={() => setDialog(null)}>
          <div className="stack">
            <div className="row row-wrap">
              <Badge color={ORDER_STATUS[selected.status].color}>{ORDER_STATUS[selected.status].label}</Badge>
              {selected.recurring_order_id && <Badge color="gray">Repeat order (created automatically)</Badge>}
              <span className="text-secondary">
                Ordered by {selected.customer_name} · {selected.customer_phone || 'no phone'} · placed {formatDateTime(selected.created_at)}
              </span>
            </div>

            <dl className="detail-list">
              <dt>Fulfillment</dt>
              <dd>
                {selected.fulfillment === 'delivery' ? <Badge color="blue">Delivery, cash on delivery</Badge> : <Badge color="gray">Pickup</Badge>}
              </dd>
              {selected.fulfillment === 'delivery' && (
                <>
                  <dt>Delivery address</dt>
                  <dd>{selected.delivery_address}</dd>
                  <dt>Delivery fee</dt>
                  <dd>{formatMoney(selected.delivery_fee)}</dd>
                </>
              )}
              <dt>{selected.fulfillment === 'delivery' ? 'Recipient' : 'Pickup person'}</dt>
              <dd>{selected.pickup_name}</dd>
              <dt>{selected.fulfillment === 'delivery' ? 'Recipient phone' : 'Pickup phone'}</dt>
              <dd>{selected.pickup_phone}</dd>
              <dt>Deposit</dt>
              <dd>
                {formatMoney(selected.deposit_amount)}{' '}
                <Badge color={DEPOSIT_STATUS[selected.deposit_status].color}>{DEPOSIT_STATUS[selected.deposit_status].label}</Badge>
              </dd>
              {selected.amount_due !== null && (
                <>
                  <dt>To pay {selected.fulfillment === 'delivery' ? 'on delivery' : 'at pickup'}</dt>
                  <dd>{formatMoney(selected.amount_due)}</dd>
                </>
              )}
              {selected.status === 'ready' && selected.fulfillment === 'pickup' && selected.pickup_deadline && (
                <>
                  <dt>Collect before</dt>
                  <dd>{formatDateTime(selected.pickup_deadline)} (then closed automatically, deposit kept)</dd>
                </>
              )}
            </dl>

            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th className="num">Qty</th>
                    <th className="num">Unit price</th>
                    <th className="num">Line total</th>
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
                      <strong>Total</strong>
                    </td>
                    <td className="num">
                      <strong>{formatMoney(selected.total)}</strong>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {selected.status === 'rejected' && <Alert type="error">Rejected: {selected.rejection_reason}</Alert>}

{selected.needs_prescription && selected.status !== 'completed' && (
              <Alert type="info">
                This order contains a prescription-only medicine. The customer brings the prescription, and it must be checked
                before the order is handed over.
              </Alert>
            )}
            {selected.prescription_checked_at && (
              <p className="caption">Prescription checked at pickup on {formatDateTime(selected.prescription_checked_at)}.</p>
            )}

            {actionError && <Alert type="error">{actionError}</Alert>}
            {selected.status === 'pending' && !canApprove && (
              <p className="caption">Waiting for a pharmacist to approve or reject this order.</p>
            )}
          </div>

          <div className="modal-actions">
            <Button onClick={() => setDialog(null)}>Close</Button>

            {/* Any staff member may cancel a pending order (for example when the customer phones). */}
            {selected.status === 'pending' && <Button onClick={() => open('cancel', selected)}>Cancel order</Button>}

            {selected.status === 'pending' && canApprove && (
              <>
                <Button onClick={() => open('reject', selected)}>Reject order</Button>
                <Button
                  variant="primary"
                  loading={busy}
                  onClick={() => run('approve', {}, `Order #${selected.id} approved: ${pluralize(boxesIn(selected), 'box', 'boxes')} reserved`)}
                >
                  Approve order
                </Button>
              </>
            )}

            {selected.status === 'approved' && (
              <>
                <Button onClick={() => open('cancel', selected)}>Cancel order</Button>
                <Button variant="primary" loading={busy} onClick={() => run('ready', {}, `Order #${selected.id} is ready for pickup`)}>
                  Mark as ready
                </Button>
              </>
            )}

            {selected.status === 'ready' && selected.fulfillment === 'pickup' && (
              <>
                <Button onClick={() => open('cancel', selected)}>Cancel order</Button>
                <Button variant="primary" onClick={() => open('complete', selected)}>
                  Mark as picked up
                </Button>
              </>
            )}

            {selected.status === 'ready' && selected.fulfillment === 'delivery' && (
              <>
                <Button onClick={() => open('cancel', selected)}>Cancel order</Button>
                <Button variant="primary" loading={busy} onClick={() => run('out-for-delivery', {}, `Order #${selected.id} is out for delivery`)}>
                  Send out for delivery
                </Button>
              </>
            )}

            {selected.status === 'out_for_delivery' && (
              <>
                <Button onClick={() => open('cancel', selected)}>Cancel order (failed delivery)</Button>
                <Button variant="primary" onClick={() => open('delivered', selected)}>
                  Mark as delivered
                </Button>
              </>
            )}
          </div>
        </Modal>
      )}

      {/* ----------------------------- Reject ----------------------------- */}
      {selected && dialog.type === 'reject' && (
        <ConfirmDialog
          title={`Reject order #${selected.id}`}
          confirmLabel="Reject order"
          danger
          loading={busy}
          onConfirm={() => run('reject', { reason }, `Order #${selected.id} rejected`)}
          onClose={() => open('detail', selected)}
        >
          <div className="stack">
            <p>
              The customer will see this reason in "My orders" and their deposit of {formatMoney(selected.deposit_amount)} is refunded. A
              rejected order cannot be reopened.
            </p>
            <TextAreaField
              label="Reason for the customer"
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
          title={`Cancel order #${selected.id}`}
          confirmLabel="Cancel order"
          danger
          loading={busy}
          error={actionError}
          onConfirm={() =>
            run(
              'cancel',
              {},
              selected.status === 'pending'
                ? `Order #${selected.id} cancelled`
                : `Order #${selected.id} cancelled: ${pluralize(boxesIn(selected), 'box', 'boxes')} released`
            )
          }
          onClose={() => open('detail', selected)}
        >
          {selected.status === 'pending'
            ? 'This order is still pending, so no stock is reserved for it. Cancelling cannot be undone; the customer would need to place a new order.'
            : `Cancelling releases ${pluralize(boxesIn(selected), 'reserved box', 'reserved boxes')} back to available stock. This cannot be undone.`}{' '}
          The deposit of {formatMoney(selected.deposit_amount)} is refunded to the customer.
        </ConfirmDialog>
      )}

      {/* ---------------------------- Delivered ---------------------------- */}
      {selected && dialog.type === 'delivered' && (
        <ConfirmDialog
          title={`Delivered: order #${selected.id}`}
          confirmLabel="Mark as delivered"
          loading={busy}
          error={actionError}
          onConfirm={() => run('delivered', {}, `Order #${selected.id} delivered: ${formatMoney(selected.amount_due ?? selected.grand_total)} taken in cash`)}
          onClose={() => open('detail', selected)}
        >
          <div className="stack">
            <p>
              Confirm that <strong>{selected.pickup_name}</strong> received the order at {selected.delivery_address} and paid in cash.
              Stock is deducted now, from the batches that expire first.
            </p>
            <div>
              <div className="summary-line">
                <span>Medicines</span>
                <span>{formatMoney(selected.total)}</span>
              </div>
              <div className="summary-line">
                <span>Delivery fee</span>
                <span>{formatMoney(selected.delivery_fee)}</span>
              </div>
              <div className="summary-line">
                <span>Deposit already paid online</span>
                <span>− {formatMoney(selected.deposit_amount)}</span>
              </div>
              <div className="summary-line summary-total">
                <span>Cash taken</span>
                <span>{formatMoney(selected.amount_due ?? selected.grand_total)}</span>
              </div>
            </div>
          </div>
        </ConfirmDialog>
      )}

      {/* ---------------------------- Complete ---------------------------- */}
      {selected && dialog.type === 'complete' && (
        <ConfirmDialog
          title={`Pick up order #${selected.id}`}
          confirmLabel="Mark as picked up"
          loading={busy}
          error={actionError}
          confirmDisabled={selected.needs_prescription && !prescriptionChecked}
          onConfirm={() =>
            run(
              'complete',
              { payment_method: paymentMethod, prescription_checked: prescriptionChecked },
              `Order #${selected.id} completed: ${formatMoney(selected.amount_due ?? selected.total)} taken, deposit deducted`
            )
          }
          onClose={() => open('detail', selected)}
        >
          <div className="stack">
            <p>
              Hand the order to <strong>{selected.pickup_name}</strong> ({selected.pickup_phone}).
              Stock is deducted now, from the batches that expire first.
            </p>
            {/* Receipt lines: the deposit paid online is taken off the amount to pay now. */}
            <div>
              <div className="summary-line">
                <span>Order total</span>
                <span>{formatMoney(selected.total)}</span>
              </div>
              <div className="summary-line">
                <span>Deposit already paid online</span>
                <span>− {formatMoney(selected.deposit_amount)}</span>
              </div>
              <div className="summary-line summary-total">
                <span>To take now</span>
                <span>{formatMoney(selected.amount_due ?? selected.total)}</span>
              </div>
            </div>
            <label className="field">
              <span className="field-label">Payment method</span>
              <select className="input" value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}>
                <option value="cash">Cash</option>
                <option value="card">Card</option>
              </select>
            </label>
            {/* The server refuses the pickup of an Rx order unless this is ticked. */}
            {selected.needs_prescription && (
              <label className="checkbox">
                <input type="checkbox" checked={prescriptionChecked} onChange={(event) => setPrescriptionChecked(event.target.checked)} />
                Prescription checked (required: this order has a prescription-only medicine)
              </label>
            )}
          </div>
        </ConfirmDialog>
      )}
    </>
  );
}
