// /products/:id — one product: description, price, prescription badge.
import { useParams } from 'react-router-dom';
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

  const badges = (
    <div className="row row-wrap">
      <Badge color={badge.color}>{badge.label}</Badge>
      {product.requires_prescription && <RxBadge />}
      {staff && !product.is_active && <Badge color="gray">{t('Inactive')}</Badge>}
    </div>
  );

  const facts = (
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
  );

  function handleAdd() {
    dispatch(addToCart(product));
    dispatch(showToast(t('Added to cart: {product}', { product: `${product.name} ${product.dosage}` })));
  }

  return (
    <>
      <PageHeader
        title={`${product.name} ${product.dosage}`}
        breadcrumb={breadcrumb}
        action={
          staff &&
          MANAGER_ROLES.includes(user.role) && (
            <div className="row">
              <Button to={`/inventory/${product.id}/edit`}>{t('Edit product')}</Button>
              <Button variant="primary" to={`/inventory/${product.id}/receive`}>
                {t('Receive batch')}
              </Button>
            </div>
          )
        }
      />

      {staff ? (
        // Staff layout: unchanged (DESIGN.md, Staff style).
        <div className="card card-lg stack" style={{ maxWidth: 720 }}>
          <ProductImage product={product} size="large" />
          {badges}
          <p className="stat-number">{formatMoney(product.price)}</p>
          {product.description && <p>{product.description}</p>}
          {facts}
        </div>
      ) : (
        // Storefront: the big photo on the left, everything else on the right.
        <div className="product-detail">
          <ProductImage product={product} size="large" />
          <div className="product-detail-info">
            {badges}
            <p className="product-detail-price">{formatMoney(product.price)}</p>
            <div>
              {product.in_stock ? (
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
              )}
            </div>
            {product.description && <p>{product.description}</p>}
            <section className="card">{facts}</section>
            {product.requires_prescription && (
              <Alert type="info">
                {t('Prescription required. You can order it online; a pharmacist approves the order, and you bring your prescription when you collect.')}
              </Alert>
            )}
            {!product.in_stock && (
              <Alert type="info">
                {waitingList.isWaiting(product.id)
                  ? t('You are on the waiting list. The pharmacy will call you when this medicine is back in stock.')
                  : t('Out of stock. Click "Notify me when available" and the pharmacy will call you when it is back.')}
              </Alert>
            )}
            <p className="caption">{t('Reserve online, then pay and collect in the pharmacy.')}</p>
          </div>
        </div>
      )}
    </>
  );
}
