// /cart — the customer's cart and checkout (a pickup order, paid in store).
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import { clearCart, removeFromCart, selectCartItems, selectCartTotal, setQuantity } from '../store/cartSlice';
import { showToast } from '../store/toastSlice';
import { Alert, Button, PageHeader, RxBadge } from '../components/ui';
import { EmptyState } from '../components/States';
import { formatMoney } from '../format';

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export default function Cart() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const items = useSelector(selectCartItems);
  const total = useSelector(selectCartTotal);
  const needsPrescription = items.some((item) => item.requires_prescription);

  const [file, setFile] = useState(null);
  const [fileError, setFileError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Quick checks in the browser for a fast answer; the server checks again.
  function handleFile(event) {
    const chosen = event.target.files[0] || null;
    setFileError('');
    if (chosen && !ALLOWED_TYPES.includes(chosen.type)) {
      setFile(null);
      return setFileError('The prescription must be a JPG, PNG or WebP image.');
    }
    if (chosen && chosen.size > MAX_FILE_BYTES) {
      setFile(null);
      return setFileError('The image is too large. The maximum is 5 MB.');
    }
    setFile(chosen);
  }

  async function placeOrder() {
    if (needsPrescription && !file) {
      return setFileError('Upload a photo of your prescription to order prescription-only medicines.');
    }
    setSubmitting(true);
    setError('');
    try {
      // multipart/form-data, because the request may carry the image.
      const form = new FormData();
      form.append('items', JSON.stringify(items.map((item) => ({ product_id: item.product_id, quantity: item.quantity }))));
      if (needsPrescription && file) form.append('prescription', file);

      const { order } = await api.postForm('/orders', form);
      dispatch(clearCart());
      dispatch(showToast(`Order #${order.id} placed. We will prepare it once a pharmacist approves it.`));
      navigate('/my-orders');
    } catch (err) {
      // For example "Only 2 of ... available": the customer can lower the quantity.
      setError(err.message);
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

          {needsPrescription && (
            <label className="field">
              <span className="field-label">Prescription photo *</span>
              <input
                className={`input ${fileError ? 'has-error' : ''}`}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleFile}
                style={{ height: 'auto' }}
              />
              {!fileError && (
                <span className="field-help">
                  Your cart has a prescription-only medicine (marked Rx). JPG, PNG or WebP, up to 5 MB. Only the pharmacist sees it.
                </span>
              )}
              {fileError && (
                <span className="field-error" role="alert">
                  {fileError}
                </span>
              )}
            </label>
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
