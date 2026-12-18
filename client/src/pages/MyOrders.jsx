// /my-orders — the customer's own orders: status, and the reason if rejected.
import { useState } from 'react';
import { useDispatch } from 'react-redux';
import { api } from '../api/client';
import { Link } from 'react-router-dom';
import { useApi } from '../hooks/useApi';
import { useWaitingList } from '../hooks/useWaitingList';
import { showToast } from '../store/toastSlice';
import { Alert, Badge, Button, PageHeader, RxBadge } from '../components/ui';
import { EmptyState, ErrorState, SkeletonBlocks } from '../components/States';
import { ConfirmDialog } from '../components/Modal';
import { DEPOSIT_STATUS, formatDateTime, formatMoney, ORDER_STATUS } from '../format';
import { t } from '../i18n';
import { OrderReview } from '../components/Reviews';
import { ProductImage } from '../components/ProductImage';

// One plain sentence per status, so the customer knows what happens next.
// (English sentences; t() translates them when they are shown.)
const NEXT_STEP = {
  pending: 'Waiting for a pharmacist to check your order.',
  approved: 'Approved. Your items are reserved and being prepared.',
  ready: 'Ready. Come to the pharmacy to pay and collect it.',
  out_for_delivery: 'On its way to you. Pay the courier in cash.',
  delivered: 'Delivered and paid. Thank you.',
  completed: 'Collected and paid. Thank you.',
  cancelled: 'This order was cancelled. Your deposit was refunded.',
  not_collected: 'This order was ready but not collected in time. It was closed and the deposit was kept.',
};

export default function MyOrders() {
  const dispatch = useDispatch();
  const { data, loading, error, reload } = useApi(() => api.get('/orders/mine'), []);
  const [cancelling, setCancelling] = useState(null); // the order being cancelled
  const [busy, setBusy] = useState(false);
  const [cancelError, setCancelError] = useState('');
  const orders = data?.orders || [];
  const waitingList = useWaitingList();

  async function cancelOrder() {
    setBusy(true);
    setCancelError('');
    try {
      await api.post(`/orders/${cancelling.id}/cancel`);
      dispatch(showToast(t('Order #{id} cancelled, deposit refunded', { id: cancelling.id })));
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
    content = (
      <EmptyState
        message={t('You have no orders yet. Orders you place from the cart appear here.')}
        action={<Button to="/products">{t('Browse the catalog')}</Button>}
      />
    );
  } else {
    content = (
      <div className="stack">
        {orders.map((order) => {
          const status = ORDER_STATUS[order.status];
          const isDelivery = order.fulfillment === 'delivery';
          // An order can be cancelled until it is collected (PLAN.md, order lifecycle).
          const canCancel = ['pending', 'approved', 'ready'].includes(order.status);
          return (
            <article key={order.id} className="card stack">
              <div className="row row-wrap">
                <h3>{t('Order #{id}', { id: order.id })}</h3>
                <Badge color={status.color}>{status.label}</Badge>
                {order.recurring_order_id && <Badge color="gray">{t('Repeat order')}</Badge>}
                <span className="spacer" />
                <span className="caption">{t('Placed {date}', { date: formatDateTime(order.created_at) })}</span>
              </div>

              {order.status === 'rejected' ? (
                <Alert type="error">{t('Rejected by the pharmacist: {reason}', { reason: order.rejection_reason })}</Alert>
              ) : (
                <p className="text-secondary">
                  {isDelivery && order.status === 'ready' ? t('Ready. It will leave with the courier soon.') : t(NEXT_STEP[order.status])}
                  {order.status === 'ready' &&
                    !isDelivery &&
                    order.pickup_deadline &&
                    ' ' + t('Collect it before {date}.', { date: formatDateTime(order.pickup_deadline) })}
                </p>
              )}

              <ul className="order-lines">
                {order.items.map((item) => (
                  <li key={item.product_id} className="order-line">
                    <ProductImage product={item} size="thumb" />
                    <span className="order-line-name">
                      {item.quantity} × {item.name} {item.dosage} {item.requires_prescription && <RxBadge />}
                    </span>
                    <span className="order-line-price">{formatMoney((item.quantity * Math.round(item.unit_price * 1000)) / 1000)}</span>
                  </li>
                ))}
              </ul>

              {order.needs_prescription && ['pending', 'approved', 'ready'].includes(order.status) && (
                <Alert type="info">{t('Bring your prescription when you collect this order.')}</Alert>
              )}

              <p className="caption">
                {isDelivery
                  ? t('Delivery to {address} · for {name} · {phone}', {
                      address: order.delivery_address,
                      name: order.pickup_name,
                      phone: order.pickup_phone,
                    })
                  : t('Collected by: {name} · {phone}', { name: order.pickup_name, phone: order.pickup_phone })}
              </p>

              <div>
                <div className="summary-line">
                  <span>{t('Medicines')}</span>
                  <span>{formatMoney(order.total)}</span>
                </div>
                {isDelivery && (
                  <div className="summary-line">
                    <span>{t('Delivery fee')}</span>
                    <span>{formatMoney(order.delivery_fee)}</span>
                  </div>
                )}
                <div className="summary-line">
                  <span className="row">
                    {t('Deposit')}{' '}
                    <Badge color={DEPOSIT_STATUS[order.deposit_status].color}>{DEPOSIT_STATUS[order.deposit_status].label}</Badge>
                  </span>
                  <span>{formatMoney(order.deposit_amount)}</span>
                </div>
              </div>
              {order.amount_due !== null && (
                <div className="summary-line summary-total">
                  <span>{isDelivery ? t('To pay on delivery') : t('To pay at pickup')}</span>
                  <span>{formatMoney(order.amount_due)}</span>
                </div>
              )}

              {canCancel && (
                <div>
                  <Button
                    onClick={() => {
                      setCancelError('');
                      setCancelling(order);
                    }}
                  >
                    {t('Cancel order')}
                  </Button>
                </div>
              )}

              <OrderReview order={order} onSaved={reload} />
            </article>
          );
        })}
      </div>
    );
  }

  return (
    <>
      <PageHeader title={t('My orders')} />
      <div className="stack" style={{ maxWidth: 720 }}>
        {/* "Notify me when available": what the customer is waiting for. */}
        {waitingList.entries.length > 0 && (
          <section className="card stack">
            <h2>{t('Waiting list')}</h2>
            {waitingList.entries.map((entry) => (
              <div key={entry.id} className="row row-wrap">
                <Link to={`/products/${entry.product_id}`}>
                  {entry.product_name} {entry.dosage}
                </Link>
                {entry.back_in_stock ? <Badge color="green">{t('Back in stock')}</Badge> : <Badge color="yellow">{t('Waiting')}</Badge>}
                <span className="spacer" />
                <span className="caption">
                  {entry.back_in_stock
                    ? t('You can order it now.')
                    : t('Asked on {date}. We will call you.', { date: formatDateTime(entry.created_at).slice(0, 10) })}
                </span>
              </div>
            ))}
          </section>
        )}
        {content}
      </div>

      {cancelling && (
        <ConfirmDialog
          title={t('Cancel order #{id}', { id: cancelling.id })}
          confirmLabel={t('Cancel order')}
          danger
          loading={busy}
          error={cancelError}
          onConfirm={cancelOrder}
          onClose={() => setCancelling(null)}
        >
          {cancelling.status === 'pending'
            ? t('Your order has not been approved yet, so nothing is reserved.')
            : t('Cancelling releases the items reserved for you.')}{' '}
          {t('Your deposit of {amount} is refunded. This cannot be undone; you would need to place a new order.', {
            amount: formatMoney(cancelling.deposit_amount),
          })}
        </ConfirmDialog>
      )}
    </>
  );
}
