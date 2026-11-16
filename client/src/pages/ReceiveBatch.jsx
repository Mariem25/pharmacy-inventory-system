// /inventory/:id/receive — record a delivery of one product as a new batch.
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { api } from '../api/client';
import { useApi } from '../hooks/useApi';
import { showToast } from '../store/toastSlice';
import { fetchCounts } from '../store/countsSlice';
import { Alert, Button, PageHeader } from '../components/ui';
import { SelectField, TextField, useForm } from '../components/Field';
import { ErrorState, SkeletonBlocks } from '../components/States';
import { pluralize } from '../format';

export default function ReceiveBatch() {
  const { id } = useParams();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const form = useForm({ supplier_id: '', batch_number: '', quantity: '', expiry_date: '', purchase_cost: '' });

  // The product (for the title) and the suppliers (for the select), loaded together.
  const { data, loading, error, reload } = useApi(
    () => Promise.all([api.get(`/products/${id}`), api.get('/suppliers')]),
    [id]
  );
  const product = data?.[0].product;
  const suppliers = data?.[1].suppliers || [];

  const handleSubmit = form.submit(async (values) => {
    await api.post(`/products/${id}/batches`, values);
    dispatch(
      showToast(`Batch ${values.batch_number} received: ${pluralize(Number(values.quantity), 'box', 'boxes')} of ${product.name} ${product.dosage}`)
    );
    dispatch(fetchCounts()); // a low-stock alert may have gone away
    navigate('/inventory');
  });

  const breadcrumb = [{ label: 'Inventory', to: '/inventory' }, { label: 'Receive batch' }];

  if (loading) {
    return (
      <>
        <PageHeader title="Receive batch" breadcrumb={breadcrumb} />
        <div style={{ maxWidth: 560 }}>
          <SkeletonBlocks count={5} />
        </div>
      </>
    );
  }
  if (error) {
    return (
      <>
        <PageHeader title="Receive batch" breadcrumb={breadcrumb} />
        <ErrorState error={error} onRetry={reload} />
      </>
    );
  }

  return (
    <>
      <PageHeader title="Receive batch" breadcrumb={breadcrumb}>
        <p className="text-secondary">
          {product.name} {product.dosage} · {product.form} · {product.on_hand} on hand
        </p>
      </PageHeader>

      <form className="form" onSubmit={handleSubmit} noValidate>
        {form.error && <Alert type="error">{form.error}</Alert>}
        {suppliers.length === 0 && (
          <Alert type="warning">
            There are no suppliers yet. <Link to="/suppliers">Add a supplier</Link> before receiving a batch.
          </Alert>
        )}

        <SelectField
          label="Supplier"
          required
          placeholder="Choose a supplier"
          options={suppliers.map((supplier) => ({ value: supplier.id, label: supplier.name }))}
          error={form.errors.supplier_id}
          {...form.field('supplier_id')}
        />
        <TextField
          label="Batch number"
          required
          help="Printed on the box by the manufacturer."
          error={form.errors.batch_number}
          {...form.field('batch_number')}
        />
        <TextField label="Quantity (boxes)" required numeric error={form.errors.quantity} {...form.field('quantity')} />
        <TextField label="Expiry date" required type="date" error={form.errors.expiry_date} {...form.field('expiry_date')} />
        <TextField
          label="Purchase cost per box (TND)"
          required
          numeric
          help="Up to 3 decimals, for example 1.300"
          error={form.errors.purchase_cost}
          {...form.field('purchase_cost')}
        />

        <div className="form-actions">
          <Button type="submit" variant="primary" loading={form.submitting}>
            Receive batch
          </Button>
          <Button to="/inventory">Cancel</Button>
        </div>
      </form>
    </>
  );
}
