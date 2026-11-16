// /cart — the customer's cart and checkout (a pickup order, paid in store).
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import { clearCart, removeFromCart, selectCartItems, selectCartTotal, setQuantity } from '../store/cartSlice';
import { showToast } from '../store/toastSlice';
import { Alert, Button, PageHeader, RxBadge } from '../components/ui';
import { TextField } from '../components/Field';
import { EmptyState } from '../components/States';
import { formatMoney } from '../format';

export default function Cart() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const items = useSelector(selectCartItems);
  const total = useSelector(selectCartTotal);
  const needsPrescription = items.some((item) => item.requires_prescription);

  // Who will collect the order: prefilled with the customer, but it can be someone else.
  const user = useSelector((state) => state.auth.user);
  const [pickupName, setPickupName] = useState(user.name);
  const [pickupPhone, setPickupPhone] = useState(user.phone || '');
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function placeOrder() {
    setSubmitting(true);
    setError('');
    setFieldErrors({});
    try {
const { order } = await api.post('/orders', {
        items: items.map((item) => ({ product_id: item.product_id, quantity: item.quantity })),
        pickup_name: pickupName,
        pickup_phone: pickupPhone,
      });
      dispatch(clearCart());
      dispatch(showToast(`Order #${order.id} placed. We will prepare it once a pharmacist approves it.`));
      navigate('/my-orders');
    } catch (err) {
      // For example "Only 2 of ... available": the customer can lower the quantity.
      setFieldErrors(err.details);
      if (Object.keys(err.details).length === 0) setError(err.message);
    } finally {
      setSubmitting(false);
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

          <div className="summary-line summary-total" style={{ borderTop: 'none', paddingTop: 0 }}>
            <span>Total</span>
            <span>{formatMoney(total)}</span>
          </div>
          <p className="caption">You pay in the pharmacy when you collect your order. Nothing is charged online.</p>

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

{needsPrescription && (
            <Alert type="info">
              Your cart has a prescription-only medicine (marked Rx). <strong>Bring your prescription when you collect.</strong>{' '}
              The pharmacy checks it before handing over the order.
            </Alert>
          )}

          <Button variant="primary" block loading={submitting} onClick={placeOrder}>
            Place pickup order
          </Button>
          <Button block to="/products">
            Continue browsing
          </Button>
        </section>
      </div>
    </>
  );
}
