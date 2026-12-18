// /pos — point of sale: search products, build a sale, take payment.
// The page only collects product ids and quantities. Prices, stock checks
// and the choice of batch (first expiry first) all happen on the server.
import { useState } from 'react';
import { useDispatch } from 'react-redux';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import { useApi, useDebounced } from '../hooks/useApi';
import { showToast } from '../store/toastSlice';
import { fetchCounts } from '../store/countsSlice';
import { Alert, Badge, Button, PageHeader, RxBadge, SearchInput } from '../components/ui';
import { DataTable, EmptyState } from '../components/States';
import { ConfirmDialog } from '../components/Modal';
import { formatDate, formatMoney, pluralize, stockBadge } from '../format';
import { t } from '../i18n';
import { ProductImage } from '../components/ProductImage';

export default function Pos() {
  const dispatch = useDispatch();
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounced(search);
  const [lines, setLines] = useState([]); // [{ product, quantity }]
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saleError, setSaleError] = useState('');
  const [lastSale, setLastSale] = useState(null); // receipt of the sale just recorded

  const { data, loading, error, reload } = useApi(
    () => api.get('/products', { search: debouncedSearch, page_size: 8 }),
    [debouncedSearch]
  );
  const results = data?.products || [];

  const quantityInSale = (productId) => lines.find((line) => line.product.id === productId)?.quantity || 0;
  const itemCount = lines.reduce((sum, line) => sum + line.quantity, 0);
  // Display only: the server computes the real total from its own prices.
  const total = lines.reduce((sum, line) => sum + line.quantity * Math.round(line.product.price * 1000), 0) / 1000;
  const hasPrescriptionItem = lines.some((line) => line.product.requires_prescription);

  function addProduct(product) {
    setLastSale(null);
    setSaleError('');
    setLines((current) => {
      const existing = current.find((line) => line.product.id === product.id);
      if (!existing) return [...current, { product, quantity: 1 }];
      return current.map((line) =>
        line.product.id === product.id ? { ...line, quantity: Math.min(product.available, line.quantity + 1) } : line
      );
    });
  }

  function setQuantity(productId, quantity) {
    setLines((current) =>
      current.map((line) => {
        if (line.product.id !== productId) return line;
        const clean = Math.max(1, Math.min(line.product.available, Math.floor(Number(quantity)) || 1));
        return { ...line, quantity: clean };
      })
    );
  }

  const removeLine = (productId) => setLines((current) => current.filter((line) => line.product.id !== productId));

  function startNewSale() {
    setLines([]);
    setLastSale(null);
    setSaleError('');
    setSearch('');
  }

  async function completeSale() {
    setSaving(true);
    setSaleError('');
    try {
      const { sale } = await api.post('/sales', {
        payment_method: paymentMethod,
        items: lines.map((line) => ({ product_id: line.product.id, quantity: line.quantity })),
      });
      dispatch(showToast(t('Sale recorded: {items}, {amount}', { items: pluralize(itemCount, 'item'), amount: formatMoney(sale.total) })));
      dispatch(fetchCounts());
      setLastSale(sale);
      setLines([]);
      setConfirming(false);
      reload(); // the stock numbers in the search results changed
    } catch (err) {
      // For example another cashier just sold the last boxes.
      setSaleError(err.message);
      setConfirming(false);
      reload();
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PageHeader title={t('Point of sale')} action={<Button variant="primary" icon={Plus} onClick={startNewSale}>{t('New sale')}</Button>} />

      <div className="split">
        {/* Left: find products */}
        <section>
          <div className="toolbar">
            <SearchInput
              className="toolbar-search"
              value={search}
              onChange={setSearch}
              placeholder={t('Search by name or ingredient')}
              label={t('Search products')}
            />
            {data && <span className="toolbar-count">{data.total > results.length ? t('Showing {shown} of {total}', { shown: results.length, total: data.total }) : pluralize(data.total, 'product')}</span>}
          </div>
          <DataTable
            columns={[
              { label: 'Product' },
              { label: 'Status' },
              { label: 'Available', num: true },
              { label: 'Price', num: true },
              { label: 'Actions', header: <span className="visually-hidden">{t('Actions')}</span> },
            ]}
            loading={loading}
            error={error}
            onRetry={reload}
            skeletonRows={8}
            isEmpty={results.length === 0}
            emptyMessage={search ? t('No product matches "{search}".', { search }) : t('There are no products to sell yet.')}
          >
            {results.map((product) => {
              const badge = stockBadge(product);
              const soldOut = product.available - quantityInSale(product.id) <= 0;
              return (
                <tr key={product.id} className="data-row">
                  <td>
                    <div className="product-cell">
                      <ProductImage product={product} size="thumb" />
                      <div>
                        <span className="row">
                          {product.name} {product.dosage}
                          {product.requires_prescription && <RxBadge />}
                        </span>
                        <span className="cell-sub">{product.form}</span>
                      </div>
                    </div>
                  </td>
                  <td>
                    <Badge color={badge.color}>{badge.label}</Badge>
                  </td>
                  <td className="num">{product.available}</td>
                  <td className="num">{formatMoney(product.price)}</td>
                  <td className="actions">
                    <Button small disabled={soldOut} onClick={() => addProduct(product)}>
                      {t('Add to sale')}
                    </Button>
                  </td>
                </tr>
              );
            })}
          </DataTable>
        </section>

        {/* Right: the sale being built, or the receipt of the last one */}
        <section className="card stack" aria-label={t('Current sale')}>
          <h2>{t('Current sale')}</h2>
          {saleError && <Alert type="error">{saleError}</Alert>}

          {lines.length === 0 && !lastSale && (
            <EmptyState boxed={false} message={t('No items yet. Search for a product and add it to the sale.')} />
          )}

          {lines.length > 0 && (
            <>
              {lines.map((line) => (
                <div key={line.product.id}>
                  <div className="summary-line">
                    <span>
                      {line.product.name} {line.product.dosage} {line.product.requires_prescription && <RxBadge />}
                    </span>
                    <strong>{formatMoney((line.quantity * Math.round(line.product.price * 1000)) / 1000)}</strong>
                  </div>
                  <div className="row" style={{ marginTop: 4 }}>
                    <div className="qty-control">
                      <button className="icon-btn" aria-label={t('One less')} disabled={line.quantity <= 1} onClick={() => setQuantity(line.product.id, line.quantity - 1)}>
                        <Minus size={16} aria-hidden="true" />
                      </button>
                      <input
                        className="input input-small input-num"
                        inputMode="numeric"
                        aria-label={t('Quantity of {name}', { name: line.product.name })}
                        value={line.quantity}
                        onChange={(event) => setQuantity(line.product.id, event.target.value)}
                      />
                      <button
                        className="icon-btn"
                        aria-label={t('One more')}
                        disabled={line.quantity >= line.product.available}
                        onClick={() => setQuantity(line.product.id, line.quantity + 1)}
                      >
                        <Plus size={16} aria-hidden="true" />
                      </button>
                    </div>
                    <span className="caption">
                      × {formatMoney(line.product.price)} · {t('{count} available', { count: line.product.available })}
                    </span>
                    <span className="spacer" />
                    <button className="icon-btn" aria-label={t('Remove {name}', { name: line.product.name })} onClick={() => removeLine(line.product.id)}>
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}

              {hasPrescriptionItem && (
                <Alert type="warning">{t("This sale contains a prescription-only medicine. Check the customer's paper prescription first.")}</Alert>
              )}

              <div className="summary-line summary-total">
                <span>{t('Total')}</span>
                <span>{formatMoney(total)}</span>
              </div>

              <label className="field">
                <span className="field-label">{t('Payment method')}</span>
                <select className="input" value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}>
                  <option value="cash">{t('Cash')}</option>
                  <option value="card">{t('Card')}</option>
                </select>
              </label>

              <Button variant="primary" block onClick={() => setConfirming(true)}>
                {t('Complete sale')}
              </Button>
            </>
          )}

          {/* Receipt: shows which batch every box came from (traceability). */}
          {lastSale && lines.length === 0 && (
            <>
              <Alert type="success">
                {t('Sale #{id} recorded: {amount} paid by {method}.', {
                  id: lastSale.id,
                  amount: formatMoney(lastSale.total),
                  method: t(lastSale.payment_method === 'card' ? 'Card' : 'Cash'),
                })}
              </Alert>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{t('Product')}</th>
                      <th>{t('Batch')}</th>
                      <th>{t('Expiry')}</th>
                      <th className="num">{t('Qty')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lastSale.items.map((item) => (
                      <tr key={item.batch_id}>
                        <td>
                          {item.product_name} {item.dosage}
                        </td>
                        <td className="stamp-cell">{item.batch_number}</td>
                        <td className="stamp-cell">{formatDate(item.expiry_date)}</td>
                        <td className="num">{item.quantity}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="caption">{t('Boxes were taken from the batch that expires first.')}</p>
            </>
          )}
        </section>
      </div>

      {confirming && (
        <ConfirmDialog
          title={t('Complete sale')}
          confirmLabel={t('Complete sale')}
          loading={saving}
          onConfirm={completeSale}
          onClose={() => setConfirming(false)}
        >
          {t('Record a sale of {items} for {amount}, paid by {method}. Stock is deducted immediately and the sale cannot be undone.', {
            items: pluralize(itemCount, 'item'),
            amount: formatMoney(total),
            method: t(paymentMethod === 'card' ? 'Card' : 'Cash'),
          })}
        </ConfirmDialog>
      )}
    </>
  );
}
