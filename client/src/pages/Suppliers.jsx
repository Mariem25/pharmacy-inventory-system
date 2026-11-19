// /suppliers — list, add and edit the wholesalers the pharmacy buys from.
import { useState } from 'react';
import { useDispatch } from 'react-redux';
import { Plus } from 'lucide-react';
import { api } from '../api/client';
import { useApi } from '../hooks/useApi';
import { showToast } from '../store/toastSlice';
import { Alert, Button, PageHeader } from '../components/ui';
import { DataTable } from '../components/States';
import { Modal } from '../components/Modal';
import { TextField, useForm } from '../components/Field';
import { pluralize } from '../format';
import { t } from '../i18n';

// The add / edit form, shown in a modal. `supplier` is null when adding.
function SupplierDialog({ supplier, onDone, onClose }) {
  const dispatch = useDispatch();
  const form = useForm({
    name: supplier?.name || '',
    phone: supplier?.phone || '',
    email: supplier?.email || '',
    address: supplier?.address || '',
  });

  const handleSubmit = form.submit(async (values) => {
    if (supplier) {
      await api.put(`/suppliers/${supplier.id}`, values);
      dispatch(showToast(t('Supplier saved: {name}', { name: values.name })));
    } else {
      await api.post('/suppliers', values);
      dispatch(showToast(t('Supplier added: {name}', { name: values.name })));
    }
    onDone();
  });

  return (
    <Modal title={supplier ? t('Edit supplier') : t('Add supplier')} onClose={onClose}>
      <form className="stack" onSubmit={handleSubmit} noValidate>
        {form.error && <Alert type="error">{form.error}</Alert>}
        <TextField label={t('Name')} required error={form.errors.name} {...form.field('name')} />
        <TextField label={t('Phone')} type="tel" error={form.errors.phone} {...form.field('phone')} />
        <TextField label={t('Email')} type="email" error={form.errors.email} {...form.field('email')} />
        <TextField label={t('Address')} error={form.errors.address} {...form.field('address')} />
        <div className="modal-actions">
          <Button onClick={onClose}>{t('Cancel')}</Button>
          <Button type="submit" variant="primary" loading={form.submitting}>
            {supplier ? t('Save supplier') : t('Add supplier')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export default function Suppliers() {
  const { data, loading, error, reload } = useApi(() => api.get('/suppliers'), []);
  const [dialog, setDialog] = useState(null); // { supplier } (supplier is null when adding)
  const suppliers = data?.suppliers || [];
  const addButton = (variant) => (
    <Button variant={variant} icon={Plus} onClick={() => setDialog({ supplier: null })}>
      {t('Add supplier')}
    </Button>
  );

  return (
    <>
      <PageHeader title={t('Suppliers')} action={addButton('primary')} />

      <div className="toolbar">
        <Button variant="ghost" to="/purchase-orders">
          {t('Go to purchase orders')}
        </Button>
        {data && <span className="toolbar-count">{pluralize(suppliers.length, 'supplier')}</span>}
      </div>

      <DataTable
        columns={[
          { label: 'Name' },
          { label: 'Phone' },
          { label: 'Email' },
          { label: 'Address' },
          { label: 'Actions', header: <span className="visually-hidden">{t('Actions')}</span> },
        ]}
        loading={loading}
        error={error}
        onRetry={reload}
        isEmpty={suppliers.length === 0}
        emptyMessage={t('No suppliers yet. Add one to receive batches and create purchase orders.')}
        emptyAction={addButton('secondary')}
      >
        {suppliers.map((supplier) => (
          <tr key={supplier.id} className="data-row">
            <td>{supplier.name}</td>
            <td className="nowrap">{supplier.phone || '—'}</td>
            <td>{supplier.email || '—'}</td>
            <td>{supplier.address || '—'}</td>
            <td className="actions">
              <Button variant="ghost" small onClick={() => setDialog({ supplier })}>
                {t('Edit')}
              </Button>
            </td>
          </tr>
        ))}
      </DataTable>

      {dialog && (
        <SupplierDialog
          supplier={dialog.supplier}
          onClose={() => setDialog(null)}
          onDone={() => {
            setDialog(null);
            reload();
          }}
        />
      )}
    </>
  );
}
