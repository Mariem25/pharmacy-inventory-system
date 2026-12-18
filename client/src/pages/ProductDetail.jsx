// /products/:id — one product: description, price, prescription badge.
// Customers get the storefront layout (picture, buy box, key facts; DESIGN.md,
// "Storefront style"); staff keep the staff card with the stock numbers.
import { useParams } from 'react-router-dom';
import { Check, Store, Truck } from 'lucide-react';
import { useDispatch, useSelector } from 'react-redux';
import { api } from '../api/client';
import { useApi } from '../hooks/useApi';
import { useWaitingList } from '../hooks/useWaitingList';
import { isStaff, MANAGER_ROLES } from '../store/authSlice';
import { addToCart } from '../store/cartSlice';
import { showToast } from '../store/toastSlice';
import { Alert, Badge, Button, PageHeader, RxBadge } from '../components/ui';
import { ErrorState, SkeletonBlocks } from '../components/States';
import { formatMoney, stockBadge } from '../format';
import { t } from '../i18n';
import { ProductImage } from '../components/ProductImage';
import { CategoryDot } from '../components/Storefront';

export default function ProductDetail() {
  const { id } = useParams();
  const dispatch = useDispatch();
  const user = useSelector((state) => state.auth.user);
  const staff = isStaff(user);
  const { data, loading, error, reload } = useApi(() => api.get(`/products/${id}`), [id]);
  const waitingList = useWaitingList();
  const breadcrumb = [{ label: t('Catalog'), to: '/products' }, { label: data ? data.product.name : t('Product') }];

  if (loading) {
    return (
      <>
        <PageHeader title={t('Product')} breadcrumb={breadcrumb} />
        <SkeletonBlocks count={4} />
      </>
    );
  }
  if (error) {
    return (
      <>
        <PageHeader title={t('Product')} breadcrumb={breadcrumb} />
        <ErrorState error={error} onRetry={reload} />
      </>
    );
  }

  const product = data.product;
  const badge = staff ? stockBadge(product) : product.in_stock ? { label: t('In stock'), color: 'green' } : { label: t('Out of stock'), color: 'red' };

  function handleAdd() {
    dispatch(addToCart(product));
    dispatch(showToast(t('Added to cart: {product}', { product: `${product.name} ${product.dosage}` })));
  }

  if (!staff) {
    const waiting = waitingList.isWaiting(product.id);
    const category = { id: product.category_id, name: product.category_name };
    return (
      <div className="store-product-page">
        <PageHeader title={`${product.name} ${product.dosage}`} breadcrumb={breadcrumb}>
          <div className="store-chips">
            <span className="store-chip">
              <CategoryDot category={category} />
              {product.category_name}
            </span>
            {product.requires_prescription && <RxBadge />}
          </div>
        </PageHeader>

        <div className="store-product">
          <ProductImage product={product} size="large" />

          <div className="stack">
            <section className="buy-box" aria-label={t('Price and availability')}>
              <span className={`avail ${product.in_stock ? 'avail-in' : 'avail-out'}`}>
                {product.in_stock ? t('In stock') : t('Out of stock')}
              </span>
              <p className="buy-box-price">{formatMoney(product.price)}</p>
              {product.description && <p>{product.description}</p>}
              <p className="buy-box-note">
                {product.requires_prescription ? <Store size={16} aria-hidden="true" /> : <Truck size={16} aria-hidden="true" />}
                <span>
                  {product.requires_prescription
                    ? t('Pickup at the counter only. A pharmacist approves the order, and you bring your prescription when you collect.')
                    : t('Pickup at the counter, or delivery with cash on delivery.')}
                </span>
              </p>
              {!product.in_stock && (
                <Alert type="info">
                  {waiting
                    ? t('You are on the waiting list. The pharmacy will call you when this medicine is back in stock.')
                    : t('Out of stock. Click "Notify me when available" and the pharmacy will call you when it is back.')}
                </Alert>
              )}
              <div className="buy-box-action">
                {/* On a phone this bar stays at the bottom of the screen, so it repeats the price. */}
                <span className="buy-box-action-price" aria-hidden="true">
                  {formatMoney(product.price)}
                </span>
                {product.in_stock ? (
                  <Button variant="primary" block onClick={handleAdd}>
                    {t('Add to cart')}
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    block
                    disabled={waiting}
                    loading={waitingList.joiningId === product.id}
                    onClick={() => waitingList.join(product)}
                  >
                    {t('Notify me when available')}
                  </Button>
                )}
              </div>
            </section>

            <section className="key-facts" aria-labelledby="key-facts-title">
              <h2 id="key-facts-title">{t('Key facts')}</h2>
              <ul>
                <li>
                  <Check size={16} aria-hidden="true" />
                  <span>
                    <span className="key-facts-label">{t('Active ingredient')}:</span> {product.active_ingredient}
                  </span>
                </li>
                <li>
                  <Check size={16} aria-hidden="true" />
                  <span>
                    <span className="key-facts-label">{t('Dosage')}:</span> {product.dosage}
                  </span>
                </li>
                <li>
                  <Check size={16} aria-hidden="true" />
                  <span>
                    <span className="key-facts-label">{t('Form')}:</span> {product.form}
                  </span>
                </li>
                <li>
                  <Check size={16} aria-hidden="true" />
                  <span>
                    <span className="key-facts-label">{t('Category')}:</span> {product.category_name}
                  </span>
                </li>
                {product.requires_prescription && (
                  <li>
                    <Check size={16} aria-hidden="true" />
                    <strong>{t('Bring your prescription when you collect.')}</strong>
                  </li>
                )}
              </ul>
            </section>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <PageHeader
        title={`${product.name} ${product.dosage}`}
        breadcrumb={breadcrumb}
        action={
          staff ? (
            MANAGER_ROLES.includes(user.role) && (
              <div className="row">
                <Button to={`/inventory/${product.id}/edit`}>{t('Edit product')}</Button>
                <Button variant="primary" to={`/inventory/${product.id}/receive`}>
                  {t('Receive batch')}
                </Button>
              </div>
            )
          ) : product.in_stock ? (
            <Button variant="primary" onClick={handleAdd}>
              {t('Add to cart')}
            </Button>
          ) : (
            <Button
              variant="primary"
              disabled={waitingList.isWaiting(product.id)}
              loading={waitingList.joiningId === product.id}
              onClick={() => waitingList.join(product)}
            >
              {t('Notify me when available')}
            </Button>
          )
        }
      />

      <div className="card card-lg stack" style={{ maxWidth: 720 }}>
        <ProductImage product={product} size="large" />
        <div className="row row-wrap">
          <Badge color={badge.color}>{badge.label}</Badge>
          {product.requires_prescription && <RxBadge />}
          {staff && !product.is_active && <Badge color="gray">{t('Inactive')}</Badge>}
        </div>

        <p className="stat-number">{formatMoney(product.price)}</p>
        {product.description && <p>{product.description}</p>}

        <dl className="detail-list">
          <dt>{t('Active ingredient')}</dt>
          <dd>{product.active_ingredient}</dd>
          <dt>{t('Dosage')}</dt>
          <dd>{product.dosage}</dd>
          <dt>{t('Form')}</dt>
          <dd>{product.form}</dd>
          <dt>{t('Category')}</dt>
          <dd>{product.category_name}</dd>
          {staff && (
            <>
              <dt>{t('On hand')}</dt>
              <dd>{product.on_hand}</dd>
              <dt>{t('Reserved')}</dt>
              <dd>{product.reserved}</dd>
              <dt>{t('Available')}</dt>
              <dd>{product.available}</dd>
              <dt>{t('Low-stock threshold')}</dt>
              <dd>{product.low_stock_threshold}</dd>
            </>
          )}
        </dl>

        {product.requires_prescription && !staff && (
          <Alert type="info">
            {t('Prescription required. You can order it online; a pharmacist approves the order, and you bring your prescription when you collect.')}
          </Alert>
        )}
        {!staff && !product.in_stock && (
          <Alert type="info">
            {waitingList.isWaiting(product.id)
              ? t('You are on the waiting list. The pharmacy will call you when this medicine is back in stock.')
              : t('Out of stock. Click "Notify me when available" and the pharmacy will call you when it is back.')}
          </Alert>
        )}
        {!staff && <p className="caption">{t('Reserve online, then pay and collect in the pharmacy.')}</p>}
      </div>
    </>
  );
}
