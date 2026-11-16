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

export default function ProductDetail() {
  const { id } = useParams();
  const dispatch = useDispatch();
  const user = useSelector((state) => state.auth.user);
  const staff = isStaff(user);
  const { data, loading, error, reload } = useApi(() => api.get(`/products/${id}`), [id]);
  const waitingList = useWaitingList();
  const breadcrumb = [{ label: 'Catalog', to: '/products' }, { label: data ? data.product.name : 'Product' }];

  if (loading) {
    return (
      <>
        <PageHeader title="Product" breadcrumb={breadcrumb} />
        <SkeletonBlocks count={4} />
      </>
    );
  }
  if (error) {
    return (
      <>
        <PageHeader title="Product" breadcrumb={breadcrumb} />
        <ErrorState error={error} onRetry={reload} />
      </>
    );
  }

  const product = data.product;
  const badge = staff ? stockBadge(product) : product.in_stock ? { label: 'In stock', color: 'green' } : { label: 'Out of stock', color: 'red' };

  function handleAdd() {
    dispatch(addToCart(product));
    dispatch(showToast(`Added to cart: ${product.name} ${product.dosage}`));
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
                <Button to={`/inventory/${product.id}/edit`}>Edit product</Button>
                <Button variant="primary" to={`/inventory/${product.id}/receive`}>
                  Receive batch
                </Button>
              </div>
            )
          ) : product.in_stock ? (
            <Button variant="primary" onClick={handleAdd}>
              Add to cart
            </Button>
          ) : (
            <Button
              variant="primary"
              disabled={waitingList.isWaiting(product.id)}
              loading={waitingList.joiningId === product.id}
              onClick={() => waitingList.join(product)}
            >
              Notify me when available
            </Button>
          )
        }
      />

      <div className="card card-lg stack" style={{ maxWidth: 720 }}>
        <div className="row row-wrap">
          <Badge color={badge.color}>{badge.label}</Badge>
          {product.requires_prescription && <RxBadge />}
          {staff && !product.is_active && <Badge color="gray">Inactive</Badge>}
        </div>

        <p className="stat-number">{formatMoney(product.price)}</p>
        {product.description && <p>{product.description}</p>}

        <dl className="detail-list">
          <dt>Active ingredient</dt>
          <dd>{product.active_ingredient}</dd>
          <dt>Dosage</dt>
          <dd>{product.dosage}</dd>
          <dt>Form</dt>
          <dd>{product.form}</dd>
          <dt>Category</dt>
          <dd>{product.category_name}</dd>
          {staff && (
            <>
              <dt>On hand</dt>
              <dd>{product.on_hand}</dd>
              <dt>Reserved</dt>
              <dd>{product.reserved}</dd>
              <dt>Available</dt>
              <dd>{product.available}</dd>
              <dt>Low-stock threshold</dt>
              <dd>{product.low_stock_threshold}</dd>
            </>
          )}
        </dl>

        {product.requires_prescription && !staff && (
          <Alert type="info">
            Prescription required. You can order it online; a pharmacist approves the order, and you bring your prescription when
            you collect.
          </Alert>
        )}
        {!staff && !product.in_stock && (
          <Alert type="info">
            {waitingList.isWaiting(product.id)
              ? 'You are on the waiting list. The pharmacy will call you when this medicine is back in stock.'
              : 'Out of stock. Click "Notify me when available" and the pharmacy will call you when it is back.'}
          </Alert>
        )}
        {!staff && <p className="caption">Reserve online, then pay and collect in the pharmacy.</p>}
      </div>
    </>
  );
}
