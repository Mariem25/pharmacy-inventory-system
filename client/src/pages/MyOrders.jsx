// /my-orders — the customer's own orders: status, and the reason if rejected.
import { useState } from 'react';
import { useDispatch } from 'react-redux';
import { api } from '../api/client';
import { useApi } from '../hooks/useApi';
import { showToast } from '../store/toastSlice';
import { Alert, Badge, Button, PageHeader, RxBadge } from '../components/ui';
import { EmptyState, ErrorState, SkeletonBlocks } from '../components/States';
import { ConfirmDialog } from '../components/Modal';
import { formatDateTime, formatMoney, ORDER_STATUS } from '../format';

// One plain sentence per status, so the customer knows what happens next.
const NEXT_STEP = {
  pending: 'Waiting for a pharmacist to check your order.',
  approved: 'Approved. Your items are reserved and being prepared.',
  ready: 'Ready. Come to the pharmacy to pay and collect it.',
  completed: 'Collected and paid. Thank you.',
  cancelled: 'This order was cancelled.',
};

export default function MyOrders() {
  const dispatch = useDispatch();
  const { data, loading, error, reload } = useApi(() => api.get('/orders/mine'), []);
  const [cancelling, setCancelling] = useState(null); // the order being cancelled
  const [busy, setBusy] = useState(false);
  const [cancelError, setCancelError] = useState('');
  const orders = data?.orders || [];

  async function cancelOrder() {
    setBusy(true);
    setCancelError('');
    try {
      await api.post(`/orders/${cancelling.id}/cancel`);
      dispatch(showToast(`Order #${cancelling.id} cancelled`));
      setCancelling(null);
      reload();
    } catch (err) {
      setCancelError(err.message);
    } finally {
      setBusy(false);
    }
  }

  let content;
  if (loading) {
    content = <SkeletonBlocks count={3} />;
  } else if (error) {
    content = <ErrorState error={error} onRetry={reload} />;
  } else if (orders.length === 0) {
    content = <EmptyState message="You have no orders yet. Orders you place from the cart appear here." action={<Button to="/products">Browse the catalog</Button>} />;
  } else {
    content = (
      <div className="stack">
        {orders.map((order) => {
          const status = ORDER_STATUS[order.status];
          // An order can be cancelled until it is collected (PLAN.md, order lifecycle).
          const canCancel = ['pending', 'approved', 'ready'].includes(order.status);
          return (
            <article key={order.id} className="card stack">
              <div className="row row-wrap">
                <h3>Order #{order.id}</h3>
                <Badge color={status.color}>{status.label}</Badge>
                <span className="spacer" />
                <span className="caption">Placed {formatDateTime(order.created_at)}</span>
              </div>

              {order.status === 'rejected' ? (
                <Alert type="error">Rejected by the pharmacist: {order.rejection_reason}</Alert>
              ) : (
                <p className="text-secondary">{NEXT_STEP[order.status]}</p>
              )}

              <div>
                {order.items.map((item) => (
                  <div key={item.product_id} className="summary-line">
                    <span>
                      {item.quantity} × {item.name} {item.dosage} {item.requires_prescription && <RxBadge />}
                    </span>
                    <span>{formatMoney((item.quantity * Math.round(item.unit_price * 1000)) / 1000)}</span>
                  </div>
                ))}
              </div>

              {order.needs_prescription && ['pending', 'approved', 'ready'].includes(order.status) && (
                <Alert type="info">Bring your prescription when you collect this order.</Alert>
              )}

              <p className="caption">
                Collected by: {order.pickup_name} · {order.pickup_phone}
              </p>

              <div className="summary-line summary-total">
                <span>Total, paid at pickup</span>
                <span>{formatMoney(order.total)}</span>
              </div>

              {canCancel && (
                <div>
                  <Button onClick={() => { setCancelError(''); setCancelling(order); }}>Cancel order</Button>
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
      <PageHeader title="My orders" />
      <div style={{ maxWidth: 720 }}>{content}</div>

      {cancelling && (
        <ConfirmDialog
          title={`Cancel order #${cancelling.id}`}
          confirmLabel="Cancel order"
          danger
          loading={busy}
          error={cancelError}
          onConfirm={cancelOrder}
          onClose={() => setCancelling(null)}
        >
          {cancelling.status === 'pending'
            ? 'Your order has not been approved yet, so nothing is reserved. Cancelling cannot be undone; you would need to place a new order.'
            : 'Cancelling releases the items reserved for you. This cannot be undone; you would need to place a new order.'}
        </ConfirmDialog>
      )}
    </>
  );
}
