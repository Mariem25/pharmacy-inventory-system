// /inventory/new and /inventory/:id/edit — add or edit a product.
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { api } from '../api/client';
import { useApi } from '../hooks/useApi';
import { showToast } from '../store/toastSlice';
import { Alert, Button, PageHeader } from '../components/ui';
import { SelectField, TextAreaField, TextField, useForm } from '../components/Field';
import { ConfirmDialog } from '../components/Modal';
import { ErrorState, SkeletonBlocks } from '../components/States';
import { t } from '../i18n';
import { ProductImage } from '../components/ProductImage';

const EMPTY_PRODUCT = {
  name: '',
  active_ingredient: '',
  dosage: '',
  form: '',
  description: '',
  category_id: '',
  price: '',
  requires_prescription: false,
  low_stock_threshold: '10',
};

export default function ProductForm() {
  const { id } = useParams(); // undefined on /inventory/new
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const form = useForm(EMPTY_PRODUCT);
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);
  // The picture chosen in this form (uploaded when the product is saved), and its preview.
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [imageError, setImageError] = useState('');
  const [removeImage, setRemoveImage] = useState(false);
  const [deactivating, setDeactivating] = useState(false);
  const [deactivateError, setDeactivateError] = useState('');

  const categories = useApi(() => api.get('/categories'), []);
  // When editing, load the product and copy it into the form.
  const existing = useApi(() => (isEdit ? api.get(`/products/${id}`) : Promise.resolve(null)), [id]);
  const product = existing.data?.product;

  useEffect(() => {
    if (product) {
      form.setValues({
        name: product.name,
        active_ingredient: product.active_ingredient,
        dosage: product.dosage,
        form: product.form,
        description: product.description || '',
        category_id: String(product.category_id),
        price: String(product.price),
        requires_prescription: product.requires_prescription,
        low_stock_threshold: String(product.low_stock_threshold),
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product]);

  // A quick check in the browser; the server checks the type and size again.
  function chooseImage(event) {
    const file = event.target.files[0] || null;
    setImageError('');
    if (file && !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      return setImageError(t('The picture must be a JPG, PNG or WebP image.'));
    }
    if (file && file.size > 2 * 1024 * 1024) {
      return setImageError(t('The picture is too large. The maximum is 2 MB.'));
    }
    setImageFile(file);
    setRemoveImage(false);
    setImagePreview(file ? URL.createObjectURL(file) : null);
  }

  const handleSubmit = form.submit(async (values) => {
    let productId = id;
    if (isEdit) {
      await api.put(`/products/${id}`, values);
    } else {
      productId = (await api.post('/products', values)).id;
    }
    // The picture is saved after the product, because a new product needs its id first.
    if (imageFile) {
      const data = new FormData();
      data.append('image', imageFile);
      await api.postForm(`/products/${productId}/image`, data);
    } else if (removeImage) {
      await api.del(`/products/${productId}/image`);
    }
    dispatch(
      showToast(
        isEdit
          ? t('Product saved: {product}', { product: `${values.name} ${values.dosage}` })
          : t('Product added: {product}. Receive a batch to give it stock.', { product: `${values.name} ${values.dosage}` })
      )
    );
    navigate('/inventory');
  });

  async function setActive(isActive) {
    setDeactivating(true);
    setDeactivateError('');
    try {
      if (isActive) {
        await api.put(`/products/${id}`, { ...form.values, is_active: true });
      } else {
        await api.del(`/products/${id}`);
      }
      dispatch(showToast(isActive ? t('{product} is active again', { product: product.name }) : t('{product} deactivated', { product: product.name })));
      navigate('/inventory');
    } catch (err) {
      setDeactivateError(err.message);
    } finally {
      setDeactivating(false);
    }
  }

  const title = isEdit ? t('Edit product') : t('Add product');
  const breadcrumb = [{ label: t('Inventory'), to: '/inventory' }, { label: title }];

  if (existing.loading || categories.loading) {
    return (
      <>
        <PageHeader title={title} breadcrumb={breadcrumb} />
        <div style={{ maxWidth: 560 }}>
          <SkeletonBlocks count={6} />
        </div>
      </>
    );
  }
  if (existing.error || categories.error) {
    return (
      <>
        <PageHeader title={title} breadcrumb={breadcrumb} />
        <ErrorState error={existing.error || categories.error} onRetry={existing.error ? existing.reload : categories.reload} />
      </>
    );
  }

  return (
    <>
      <PageHeader title={title} breadcrumb={breadcrumb} />

      <form className="form" onSubmit={handleSubmit} noValidate>
        {form.error && <Alert type="error">{form.error}</Alert>}
        {isEdit && !product.is_active && (
          <Alert type="warning">{t('This product is inactive. Customers cannot see it and it cannot be sold.')}</Alert>
        )}

        <TextField label={t('Name')} required error={form.errors.name} {...form.field('name')} />
        <TextField label={t('Active ingredient')} required error={form.errors.active_ingredient} {...form.field('active_ingredient')} />
        <TextField label={t('Dosage')} required help={t('For example 500 mg')} error={form.errors.dosage} {...form.field('dosage')} />
        <TextField label={t('Form')} required help={t('For example Tablet, box of 16')} error={form.errors.form} {...form.field('form')} />
        <SelectField
          label={t('Category')}
          required
          placeholder={t('Choose a category')}
          options={categories.data.categories.map((category) => ({ value: category.id, label: category.name }))}
          error={form.errors.category_id}
          {...form.field('category_id')}
        />
        <TextField label={t('Price (TND)')} required numeric help={t('Up to 3 decimals, for example 2.150')} error={form.errors.price} {...form.field('price')} />
        <TextField
          label={t('Low-stock threshold')}
          required
          numeric
          help={t('An alert appears when available stock falls below this number of boxes.')}
          error={form.errors.low_stock_threshold}
          {...form.field('low_stock_threshold')}
        />
        <label className="checkbox">
          <input
            type="checkbox"
            name="requires_prescription"
            checked={form.values.requires_prescription}
            onChange={form.field('requires_prescription').onChange}
          />
          {t('Prescription required (the prescription is checked when the order is collected)')}
        </label>
        <TextAreaField label={t('Description')} help={t('Shown to customers on the product page.')} error={form.errors.description} {...form.field('description')} />

        {/* Picture of the box: the preview shows the new file, or the current picture. */}
        <div className="field">
          <span className="field-label">{t('Picture')}</span>
          <div className="row row-wrap" style={{ alignItems: 'flex-start', gap: 16 }}>
            <div style={{ width: 160 }}>
              <ProductImage
                product={{
                  name: form.values.name,
                  dosage: form.values.dosage,
                  image_url: imagePreview || (removeImage ? null : product?.image_url),
                }}
                size="card"
              />
            </div>
            <div className="stack" style={{ gap: 8 }}>
              <input
                className={`input ${imageError ? 'has-error' : ''}`}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                aria-label={t('Picture')}
                onChange={chooseImage}
                style={{ height: 'auto' }}
              />
              {isEdit && product?.image_url && !imageFile && !removeImage && (
                <div>
                  <Button small onClick={() => setRemoveImage(true)}>
                    {t('Remove picture')}
                  </Button>
                </div>
              )}
              {imageError ? (
                <span className="field-error" role="alert">
                  {imageError}
                </span>
              ) : (
                <span className="field-help">{t('A photo of the box. JPG, PNG or WebP, up to 2 MB. Saved with the product.')}</span>
              )}
            </div>
          </div>
        </div>

        <div className="form-actions">
          <Button type="submit" variant="primary" loading={form.submitting}>
            {isEdit ? t('Save product') : t('Add product')}
          </Button>
          <Button to="/inventory">{t('Cancel')}</Button>
          <span className="spacer" />
          {isEdit && product.is_active && <Button onClick={() => setConfirmDeactivate(true)}>{t('Deactivate product')}</Button>}
          {isEdit && !product.is_active && (
            <Button loading={deactivating} onClick={() => setActive(true)}>
              {t('Reactivate product')}
            </Button>
          )}
        </div>
      </form>

      {confirmDeactivate && (
        <ConfirmDialog
          title={t('Deactivate product')}
          confirmLabel={t('Deactivate product')}
          danger
          loading={deactivating}
          error={deactivateError}
          onConfirm={() => setActive(false)}
          onClose={() => setConfirmDeactivate(false)}
        >
          {t('{product} will disappear from the catalog and can no longer be sold or ordered. Its batches and past sales are kept, and you can reactivate it later from the inventory (tick "Show inactive").', {
            product: `${product.name} ${product.dosage}`,
          })}
        </ConfirmDialog>
      )}
    </>
  );
}
