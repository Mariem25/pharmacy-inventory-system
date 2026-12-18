// /cart — the customer's cart and checkout. Two ways to receive the order:
//   pickup   -> pay and collect in the pharmacy
//   delivery -> non-prescription items only, 4.000 TND fee, cash on delivery
// Both take a small refundable deposit online, in DEMO mode (no card data).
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
import { ErrorState, SkeletonBlocks } from '../components/States';
import { formatMoney } from '../format';
import { t } from '../i18n';
import { ProductImage } from '../components/ProductImage';
import { OrderServiceFacts } from '../components/Storefront';

// Adds or subtracts amounts in millimes, so 0.1 + 0.2 never gives 0.30000000000000004.
const addMoney = (...amounts) => amounts.reduce((sum, amount) => sum + Math.round(amount * 1000), 0) / 1000;

export default function Cart() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const items = useSelector(selectCartItems);
  const total = useSelector(selectCartTotal);
  const needsPrescription = items.some((item) => item.requires_prescription);

  // The deposit, delivery fee and pickup window come from the server, not from this file.
  const info = useApi(() => api.get('/orders/checkout-info'), []);

  const user = useSelector((state) => state.auth.user);
  const [fulfillment, setFulfillment] = useState('pickup');
  // The person collecting (pickup) or receiving (delivery): prefilled with the customer.
  const [pickupName, setPickupName] = useState(user.name);
  const [pickupPhone, setPickupPhone] = useState(user.phone || '');
  const [deliveryAddress, setDeliveryAddress] = useState(user.address || '');
  const [fieldErrors, setFieldErrors] = useState({});
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Delivery is not possible with a prescription-only item (the server refuses it too).
  const isDelivery = fulfillment === 'delivery' && !needsPrescription;

  // Display only: the server computes the real amounts again.
  const deliveryFee = info.data && isDelivery ? info.data.delivery_fee : 0;
  const grandTotal = addMoney(total, deliveryFee);
  const deposit = info.data ? Math.min(info.data.deposit_amount, grandTotal) : 0;
  const amountDue = addMoney(grandTotal, -deposit);
  const hours = info.data?.pickup_window_hours;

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
        fulfillment: isDelivery ? 'delivery' : 'pickup',
        delivery_address: isDelivery ? deliveryAddress : undefined,
        deposit_confirmed: true, // the click on "Pay deposit (demo)"
      });
      dispatch(clearCart());
      dispatch(
        showToast(t('Order #{id} placed, deposit of {amount} paid (demo).', { id: order.id, amount: formatMoney(order.deposit_amount) }))
      );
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
        <PageHeader title={t('Cart')} />
        {/* DocMorris: a plain information box, then how ordering works. No drawing. */}
        <div className="stack">
          <Alert type="info">{t('Your cart is empty. Add medicines from the catalog to place an order.')}</Alert>
          <div>
            <Button variant="primary" to="/products">
              {t('Browse the catalog')}
            </Button>
          </div>
          <OrderServiceFacts />
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader title={t('Cart')} />

      <div className="split">
        <div className="stack">
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>{t('Product')}</th>
                <th className="num">{t('Price')}</th>
                <th>{t('Quantity')}</th>
                <th className="num">{t('Line total')}</th>
                <th>
                  <span className="visually-hidden">{t('Remove')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.product_id}>
                  <td>
                    <div className="product-cell">
                      {/* The cart stores product_id; ProductImage reads name, dosage and image_url. */}
                      <ProductImage product={item} size="thumb" />
                      <div>
                        <span className="row">
                          {item.name} {item.dosage}
                          {item.requires_prescription && <RxBadge />}
                        </span>
                        <span className="cell-sub">{item.form}</span>
                      </div>
                    </div>
                  </td>
                  <td className="num">{formatMoney(item.price)}</td>
                  <td>
                    <div className="qty-control">
                      <button
                        className="icon-btn"
                        aria-label={t('One less')}
                        disabled={item.quantity <= 1}
                        onClick={() => dispatch(setQuantity({ product_id: item.product_id, quantity: item.quantity - 1 }))}
                      >
                        <Minus size={16} aria-hidden="true" />
                      </button>
                      <input
                        className="input input-small input-num"
                        inputMode="numeric"
                        aria-label={t('Quantity of {name}', { name: item.name })}
                        value={item.quantity}
                        onChange={(event) => dispatch(setQuantity({ product_id: item.product_id, quantity: event.target.value }))}
                      />
                      <button
                        className="icon-btn"
                        aria-label={t('One more')}
                        onClick={() => dispatch(setQuantity({ product_id: item.product_id, quantity: item.quantity + 1 }))}
                      >
                        <Plus size={16} aria-hidden="true" />
                      </button>
                    </div>
                  </td>
                  <td className="num">{formatMoney((item.quantity * Math.round(item.price * 1000)) / 1000)}</td>
                  <td className="actions">
                    <button
                      className="icon-btn"
                      aria-label={t('Remove {name} from the cart', { name: item.name })}
                      onClick={() => dispatch(removeFromCart(item.product_id))}
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <OrderServiceFacts />
        </div>

        <section className="card stack store-summary" aria-label={t('Order summary')}>
          <h2>{t('Your order')}</h2>
          {error && <Alert type="error">{error}</Alert>}

          {info.loading && <SkeletonBlocks count={3} />}
          {info.error && <ErrorState error={info.error} onRetry={info.reload} boxed={false} />}

          {info.data && (
            <>
              {/* Pickup or delivery */}
              <fieldset className="choice-group">
                <legend className="field-label">{t('How do you want to receive it?')}</legend>
                <label className="checkbox">
                  <input type="radio" name="fulfillment" value="pickup" checked={!isDelivery} onChange={() => setFulfillment('pickup')} />
                  {t('Pickup in the pharmacy')}
                </label>
                <label className="checkbox">
                  <input
                    type="radio"
                    name="fulfillment"
                    value="delivery"
                    checked={isDelivery}
                    disabled={needsPrescription}
                    onChange={() => setFulfillment('delivery')}
                  />
                  {t('Delivery, {fee} fee, cash on delivery', { fee: formatMoney(info.data.delivery_fee) })}
                </label>
                {needsPrescription && (
                  <span className="field-help">{t('Delivery is not available because your cart has a prescription-only medicine (Rx).')}</span>
                )}
              </fieldset>

              <div>
                <div className="summary-line">
                  <span>{t('Medicines')}</span>
                  <span>{formatMoney(total)}</span>
                </div>
                {isDelivery && (
                  <div className="summary-line">
                    <span>{t('Delivery fee')}</span>
                    <span>{formatMoney(deliveryFee)}</span>
                  </div>
                )}
                <div className="summary-line">
                  <span>{t('Refundable deposit, paid now (demo)')}</span>
                  <span>− {formatMoney(deposit)}</span>
                </div>
              </div>
              <div className="summary-line summary-total">
                <span>{isDelivery ? t('To pay on delivery') : t('To pay at pickup')}</span>
                <span>{formatMoney(amountDue)}</span>
              </div>

              {/* The deposit rule, shown before the customer confirms. */}
              <Alert type="info">
                <strong>{t('Deposit rule.')}</strong>{' '}
                {isDelivery
                  ? t(
                      'A refundable deposit of {amount} is required for every online order. It is deducted from what you pay on delivery. It is refunded if you or the pharmacy cancel the order, or if the pharmacist rejects it.',
                      { amount: formatMoney(info.data.deposit_amount) }
                    )
                  : t(
                      'A refundable deposit of {amount} is required for every online order. It is deducted from what you pay at pickup. It is refunded if you or the pharmacy cancel the order, or if the pharmacist rejects it. If the order is ready and not collected within {hours} hours, it is closed and the deposit is kept.',
                      { amount: formatMoney(info.data.deposit_amount), hours }
                    )}
              </Alert>

              {needsPrescription && (
                <Alert type="info">
                  {t('Your cart has a prescription-only medicine (marked Rx).')} <strong>{t('Bring your prescription when you collect.')}</strong>{' '}
                  {t('The pharmacy checks it before handing over the order.')}
                </Alert>
              )}

              <h3>{isDelivery ? t('Who will receive it?') : t('Who will collect?')}</h3>
              <TextField
                label={isDelivery ? t('Name of the person receiving') : t('Name of the person collecting')}
                required
                help={isDelivery ? t('The courier asks for this person.') : t('You, or someone you send. They may be asked for their name.')}
                error={fieldErrors.pickup_name}
                value={pickupName}
                onChange={(event) => setPickupName(event.target.value)}
              />
              <TextField
                label={t('Their phone number')}
                type="tel"
                required
                help={t('The pharmacy calls this number if there is a question about the order.')}
                error={fieldErrors.pickup_phone}
                value={pickupPhone}
                onChange={(event) => setPickupPhone(event.target.value)}
              />
              {isDelivery && (
                <TextField
                  label={t('Delivery address')}
                  required
                  autoComplete="street-address"
                  help={t('Prefilled from your profile. Street, number and city.')}
                  error={fieldErrors.delivery_address}
                  value={deliveryAddress}
                  onChange={(event) => setDeliveryAddress(event.target.value)}
                />
              )}

              <Button variant="primary" block onClick={() => setConfirming(true)}>
                {t('Pay deposit (demo) and place order')}
              </Button>
              <p className="caption">{t('Demo mode: no real payment is made and no card details are asked.')}</p>
              <Button block to="/products">
                {t('Continue browsing')}
              </Button>
            </>
          )}
        </section>
      </div>

      {confirming && (
        <ConfirmDialog
          title={t('Pay deposit (demo)')}
          confirmLabel={t('Pay deposit (demo)')}
          loading={submitting}
          onConfirm={placeOrder}
          onClose={() => setConfirming(false)}
        >
          <div className="stack">
            <p>
              {isDelivery
                ? t('This places your delivery order and marks a deposit of {amount} as paid.', { amount: formatMoney(deposit) })
                : t('This places your pickup order and marks a deposit of {amount} as paid.', { amount: formatMoney(deposit) })}{' '}
              <strong>{t('This is a demo: no money is taken and no card details are needed.')}</strong>
            </p>
            <p>
              {isDelivery
                ? t('You then pay {amount} in cash to the courier at {address}. The deposit is refunded if the order is cancelled or rejected.', {
                    amount: formatMoney(amountDue),
                    address: deliveryAddress,
                  })
                : t(
                    'You then pay {amount} in the pharmacy when you collect. The deposit is refunded if the order is cancelled or rejected, and kept if a ready order is not collected within {hours} hours.',
                    { amount: formatMoney(amountDue), hours }
                  )}
            </p>
          </div>
        </ConfirmDialog>
      )}
    </>
  );
}
