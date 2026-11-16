// /cart — the customer's cart and checkout (a pickup order, paid in store,
// with a small refundable deposit paid online in DEMO mode).
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import { useApi } from '../hooks/useApi';
import { clearCart, removeFromCart, selectCartItems, selectCartTotal, setQuantity } from '../store/cartSlice';
import { showToast } from '../store/toastSlice';
import { Alert, Button, PageHeader, RxBadge } from '../components/ui';
import { TextField } from '../components/Field';
import { ConfirmDialog } from '../components/Modal';
import { EmptyState, ErrorState, SkeletonBlocks } from '../components/States';
import { formatMoney } from '../format';

export default function Cart() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const items = useSelector(selectCartItems);
  const total = useSelector(selectCartTotal);
  const needsPrescription = items.some((item) => item.requires_prescription);

  // The deposit amount and pickup window come from the server, not from this file.
  const info = useApi(() => api.get('/orders/checkout-info'), []);

  // Who will collect the order: prefilled with the customer, but it can be someone else.
  const user = useSelector((state) => state.auth.user);
  const [pickupName, setPickupName] = useState(user.name);
  const [pickupPhone, setPickupPhone] = useState(user.phone || '');
  const [fieldErrors, setFieldErrors] = useState({});
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Display only: the server computes the real amounts again.
  const deposit = info.data ? Math.min(info.data.deposit_amount, total) : 0;
  const dueAtPickup = (Math.round(total * 1000) - Math.round(deposit * 1000)) / 1000;

  // Runs when the customer clicks "Pay deposit (demo)" in the dialog.
  async function placeOrder() {
    setSubmitting(true);
    setError('');
    setFieldErrors({});
    try {
      const { order } = await api.post('/orders', {
        items: items.map((item) => ({ product_id: item.product_id, quantity: item.quantity })),
        pickup_name: pickupName,
        pickup_phone: pickupPhone,
        deposit_confirmed: true, // the click on "Pay deposit (demo)"
      });
      dispatch(clearCart());
      dispatch(showToast(`Order #${order.id} placed, deposit of ${formatMoney(order.deposit_amount)} paid (demo).`));
      navigate('/my-orders');
    } catch (err) {
      // For example "Only 2 of ... available": the customer can lower the quantity.
      setFieldErrors(err.details);
      if (Object.keys(err.details).length === 0) setError(err.message);
    } finally {
      setSubmitting(false);
      setConfirming(false);
    }
  }

  if (items.length === 0) {
    return (
      <>
        <PageHeader title="Cart" />
        <EmptyState message="Your cart is empty. Add medicines from the catalog to place a pickup order." action={<Button to="/products">Browse the catalog</Button>} />
      </>
    );
  }

  return (
    <>
      <PageHeader title="Cart" />

      <div className="split">
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Product</th>
                <th className="num">Price</th>
                <th>Quantity</th>
                <th className="num">Line total</th>
                <th>
                  <span className="visually-hidden">Remove</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.product_id}>
                  <td>
                    <span className="row">
                      {item.name} {item.dosage}
                      {item.requires_prescription && <RxBadge />}
                    </span>
                    <span className="cell-sub">{item.form}</span>
                  </td>
                  <td className="num">{formatMoney(item.price)}</td>
                  <td>
                    <div className="qty-control">
                      <button
                        className="icon-btn"
                        aria-label="One less"
                        disabled={item.quantity <= 1}
                        onClick={() => dispatch(setQuantity({ product_id: item.product_id, quantity: item.quantity - 1 }))}
                      >
                        <Minus size={16} aria-hidden="true" />
                      </button>
                      <input
                        className="input input-small input-num"
                        inputMode="numeric"
                        aria-label={`Quantity of ${item.name}`}
                        value={item.quantity}
                        onChange={(event) => dispatch(setQuantity({ product_id: item.product_id, quantity: event.target.value }))}
                      />
                      <button
                        className="icon-btn"
                        aria-label="One more"
                        onClick={() => dispatch(setQuantity({ product_id: item.product_id, quantity: item.quantity + 1 }))}
                      >
                        <Plus size={16} aria-hidden="true" />
                      </button>
                    </div>
                  </td>
                  <td className="num">{formatMoney((item.quantity * Math.round(item.price * 1000)) / 1000)}</td>
                  <td className="actions">
                    <button className="icon-btn" aria-label={`Remove ${item.name} from the cart`} onClick={() => dispatch(removeFromCart(item.product_id))}>
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <section className="card stack" aria-label="Order summary">
          <h2>Pickup order</h2>
          {error && <Alert type="error">{error}</Alert>}

          {info.loading && <SkeletonBlocks count={3} />}
          {info.error && <ErrorState error={info.error} onRetry={info.reload} boxed={false} />}

          {info.data && (
            <>
              <div>
                <div className="summary-line">
                  <span>Order total</span>
                  <span>{formatMoney(total)}</span>
                </div>
                <div className="summary-line">
                  <span>Refundable deposit, paid now (demo)</span>
                  <span>{formatMoney(deposit)}</span>
                </div>
              </div>
              <div className="summary-line summary-total">
                <span>To pay at pickup</span>
                <span>{formatMoney(dueAtPickup)}</span>
              </div>

              {/* The deposit rule, shown before the customer confirms. */}
              <Alert type="info">
                <strong>Deposit rule.</strong> A refundable deposit of {formatMoney(info.data.deposit_amount)} is required for every
                online order. It is deducted from what you pay at pickup. It is refunded if you or the pharmacy cancel the order, or
                if the pharmacist rejects it. If the order is ready and not collected within {info.data.pickup_window_hours} hours, it
                is closed and the deposit is kept.
              </Alert>

              {needsPrescription && (
                <Alert type="info">
                  Your cart has a prescription-only medicine (marked Rx). <strong>Bring your prescription when you collect.</strong>{' '}
                  The pharmacy checks it before handing over the order.
                </Alert>
              )}

              <h3>Who will collect?</h3>
              <TextField
                label="Name of the person collecting"
                required
                help="You, or someone you send. They may be asked for their name."
                error={fieldErrors.pickup_name}
                value={pickupName}
                onChange={(event) => setPickupName(event.target.value)}
              />
              <TextField
                label="Their phone number"
                type="tel"
                required
                help="The pharmacy calls this number if there is a question about the order."
                error={fieldErrors.pickup_phone}
                value={pickupPhone}
                onChange={(event) => setPickupPhone(event.target.value)}
              />

              <Button variant="primary" block onClick={() => setConfirming(true)}>
                Pay deposit (demo) and place order
              </Button>
              <p className="caption">Demo mode: no real payment is made and no card details are asked.</p>
              <Button block to="/products">
                Continue browsing
              </Button>
            </>
          )}
        </section>
      </div>

      {confirming && (
        <ConfirmDialog
          title="Pay deposit (demo)"
          confirmLabel="Pay deposit (demo)"
          loading={submitting}
          onConfirm={placeOrder}
          onClose={() => setConfirming(false)}
        >
          <div className="stack">
            <p>
              This places your pickup order and marks a deposit of <strong>{formatMoney(deposit)}</strong> as paid.{' '}
              <strong>This is a demo: no money is taken and no card details are needed.</strong>
            </p>
            <p>
              You then pay <strong>{formatMoney(dueAtPickup)}</strong> in the pharmacy when you collect. The deposit is refunded if the
              order is cancelled or rejected, and kept if a ready order is not collected within {info.data.pickup_window_hours} hours.
            </p>
          </div>
        </ConfirmDialog>
      )}
    </>
  );
}
