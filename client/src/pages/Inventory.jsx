// /inventory — products with on-hand, reserved and available stock, and
// the batches of each product in an expandable row. Pharmacist and admin.
import { Fragment, useState } from 'react';
import { ChevronRight, ArrowUp, ArrowDown, Plus } from 'lucide-react';
import { api } from '../api/client';
import { useApi, useDebounced } from '../hooks/useApi';
import { Badge, Button, PageHeader, Pagination, RxBadge, SearchInput } from '../components/ui';
import { DataTable, EmptyState, ErrorState, SkeletonBlocks } from '../components/States';
import { BatchAdjustDialog } from '../components/BatchAdjustDialog';
import { expiryBadge, formatDate, formatMoney, pluralize, stockBadge } from '../format';
import { t } from '../i18n';
import { ProductImage } from '../components/ProductImage';

const PAGE_SIZE = 50;

// A column header that sorts the table when clicked, with an arrow on the active sort.
function SortHeader({ label, sortKey, sort, onSort }) {
  const active = sort.key === sortKey;
  const nextDirection = active && sort.direction === 'asc' ? 'desc' : 'asc';
  return (
    <button className="th-sort" onClick={() => onSort({ key: sortKey, direction: nextDirection })}>
      {t(label)}
      {active && (sort.direction === 'asc' ? <ArrowUp size={12} aria-label={t('ascending')} /> : <ArrowDown size={12} aria-label={t('descending')} />)}
    </button>
  );
}

// The nested table of batches under one product.
function BatchRows({ product, onStockChanged }) {
  const { data, loading, error, reload } = useApi(() => api.get(`/products/${product.id}/batches`), [product.id]);
  const [dialog, setDialog] = useState(null); // { batch, mode }
  const productName = `${product.name} ${product.dosage}`;

  if (loading) return <SkeletonBlocks count={2} />;
  if (error) return <ErrorState error={error} onRetry={reload} boxed={false} />;
  if (data.batches.length === 0) {
    return (
      <EmptyState
        boxed={false}
        message={t('No batches yet. Receive the first delivery to add stock.')}
        action={<Button to={`/inventory/${product.id}/receive`}>{t('Receive batch')}</Button>}
      />
    );
  }

  return (
    <>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>{t('Batch number')}</th>
              <th>{t('Supplier')}</th>
              <th>{t('Expiry date')}</th>
              <th>{t('Status')}</th>
              <th className="num">{t('Remaining')}</th>
              <th className="num">{t('Cost per box')}</th>
              <th>{t('Received')}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {data.batches.map((batch) => {
              const badge = batch.quantity_remaining === 0 ? { label: t('Empty'), color: 'gray' } : expiryBadge(batch.days_left);
              return (
                <tr key={batch.id}>
                  <td className="stamp-cell">{batch.batch_number}</td>
                  <td>{batch.supplier_name}</td>
                  <td className="stamp-cell">{formatDate(batch.expiry_date)}</td>
                  <td>{badge ? <Badge color={badge.color}>{badge.label}</Badge> : <Badge color="green">{t('OK')}</Badge>}</td>
                  <td className="num">{batch.quantity_remaining}</td>
                  <td className="num">{formatMoney(batch.purchase_cost)}</td>
                  <td className="nowrap">{formatDate(batch.received_at)}</td>
                  <td className="actions">
                    <Button variant="ghost" small onClick={() => setDialog({ batch, mode: 'adjust' })}>
                      {t('Adjust')}
                    </Button>
                    {batch.quantity_remaining > 0 && (
                      <Button variant="ghost" small onClick={() => setDialog({ batch, mode: 'writeoff' })}>
                        {t('Write off')}
                      </Button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {dialog && (
        <BatchAdjustDialog
          batch={dialog.batch}
          mode={dialog.mode}
          productName={productName}
          onClose={() => setDialog(null)}
          onDone={() => {
            setDialog(null);
            reload(); // this product's batches
            onStockChanged(); // and the totals in the main table
          }}
        />
      )}
    </>
  );
}

export default function Inventory() {
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [includeInactive, setIncludeInactive] = useState(false);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState({ key: 'name', direction: 'asc' });
  const [expandedId, setExpandedId] = useState(null);
  const debouncedSearch = useDebounced(search);

  const categories = useApi(() => api.get('/categories'), []);
  const { data, loading, error, reload } = useApi(
    () =>
      api.get('/products', {
        search: debouncedSearch,
        category_id: categoryId,
        include_inactive: includeInactive ? 1 : '',
        page,
        page_size: PAGE_SIZE,
      }),
    [debouncedSearch, categoryId, includeInactive, page]
  );

  // Sort the rows of the current page in the browser.
  const products = [...(data?.products || [])].sort((a, b) => {
    const result = typeof a[sort.key] === 'string' ? a[sort.key].localeCompare(b[sort.key]) : a[sort.key] - b[sort.key];
    return sort.direction === 'asc' ? result : -result;
  });

  const columns = [
    { label: 'Details', header: <span className="visually-hidden">{t('Batch details')}</span>, width: 52 },
    { label: 'Product', header: <SortHeader label="Product" sortKey="name" sort={sort} onSort={setSort} /> },
    { label: 'Category' },
    { label: 'On hand', num: true, header: <SortHeader label="On hand" sortKey="on_hand" sort={sort} onSort={setSort} /> },
    { label: 'Reserved', num: true },
    { label: 'Available', num: true, header: <SortHeader label="Available" sortKey="available" sort={sort} onSort={setSort} /> },
    { label: 'Status' },
    { label: 'Price', num: true, header: <SortHeader label="Price" sortKey="price" sort={sort} onSort={setSort} /> },
    { label: 'Actions', header: <span className="visually-hidden">{t('Actions')}</span> },
  ];

  // Changing a filter goes back to the first page.
  const changeFilter = (setter) => (value) => {
    setter(value);
    setPage(1);
  };

  return (
    <>
      <PageHeader
        title={t('Inventory')}
        action={
          <Button variant="primary" icon={Plus} to="/inventory/new">
            {t('Add product')}
          </Button>
        }
      />

      <div className="toolbar">
        <SearchInput className="toolbar-search" value={search} onChange={changeFilter(setSearch)} placeholder={t('Search by name or ingredient')} label={t('Search products')} />
        <select className="input" value={categoryId} onChange={(event) => changeFilter(setCategoryId)(event.target.value)} aria-label={t('Filter by category')}>
          <option value="">{t('All categories')}</option>
          {(categories.data?.categories || []).map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </select>
        <label className="checkbox">
          <input type="checkbox" checked={includeInactive} onChange={(event) => changeFilter(setIncludeInactive)(event.target.checked)} />
          {t('Show inactive')}
        </label>
        {data && <span className="toolbar-count">{pluralize(data.total, 'product')}</span>}
      </div>

      <DataTable
        columns={columns}
        loading={loading}
        error={error}
        onRetry={reload}
        isEmpty={products.length === 0}
        emptyMessage={
          search || categoryId
            ? t('No products match this search.')
            : t('No products yet. Add the first product, then receive a batch to give it stock.')
        }
        emptyAction={!search && !categoryId && <Button to="/inventory/new">{t('Add product')}</Button>}
      >
        {products.map((product) => {
          const expanded = expandedId === product.id;
          const badge = product.is_active ? stockBadge(product) : { label: t('Inactive'), color: 'gray' };
          return (
            <Fragment key={product.id}>
              <tr className="data-row">
                <td>
                  <button
                    className="expand-btn"
                    aria-expanded={expanded}
                    aria-label={(expanded ? t('Hide batches of {product}') : t('Show batches of {product}')).replace('{product}', `${product.name} ${product.dosage}`)}
                    onClick={() => setExpandedId(expanded ? null : product.id)}
                  >
                    <ChevronRight size={16} aria-hidden="true" />
                  </button>
                </td>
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
                <td>{product.category_name}</td>
                <td className="num">{product.on_hand}</td>
                <td className="num">{product.reserved}</td>
                <td className="num">{product.available}</td>
                <td>
                  <Badge color={badge.color}>{badge.label}</Badge>
                </td>
                <td className="num">{formatMoney(product.price)}</td>
                <td className="actions">
                  <Button variant="ghost" small to={`/inventory/${product.id}/receive`}>
                    {t('Receive batch')}
                  </Button>
                  <Button variant="ghost" small to={`/inventory/${product.id}/edit`}>
                    {t('Edit')}
                  </Button>
                </td>
              </tr>
              {expanded && (
                <tr className="nested-row">
                  <td colSpan={columns.length}>
                    <BatchRows product={product} onStockChanged={reload} />
                  </td>
                </tr>
              )}
            </Fragment>
          );
        })}
      </DataTable>

      {data && <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} onPage={setPage} />}
    </>
  );
}
