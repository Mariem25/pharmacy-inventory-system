// /products — the catalog. Customers see price and "in stock / out of
// stock" and can add to the cart. Staff see the same cards with the stock
// numbers (the server only sends those numbers to staff).
// Search and category live in the address (?search=...&category=...), so
// the top-bar search box and the browser's back button both work.
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { SlidersHorizontal, X } from 'lucide-react';
import { api } from '../api/client';
import { useApi, useDebounced } from '../hooks/useApi';
import { isStaff } from '../store/authSlice';
import { addToCart } from '../store/cartSlice';
import { showToast } from '../store/toastSlice';
import { Badge, Button, PageHeader, Pagination, RxBadge, SearchInput } from '../components/ui';
import { EmptyState, ErrorState } from '../components/States';
import { formatMoney, pluralize, stockBadge } from '../format';

const PAGE_SIZE = 12;

export function ProductCard({ product, staff }) {
  const dispatch = useDispatch();
  const badge = staff ? stockBadge(product) : product.in_stock ? { label: 'In stock', color: 'green' } : { label: 'Out of stock', color: 'red' };

  function handleAdd() {
    dispatch(addToCart(product));
    dispatch(showToast(`Added to cart: ${product.name} ${product.dosage}`));
  }

  return (
    <article className="card catalog-card">
      <div className="row row-wrap">
        <Badge color={badge.color}>{badge.label}</Badge>
        {product.requires_prescription && <RxBadge />}
        {staff && !product.is_active && <Badge color="gray">Inactive</Badge>}
      </div>
      <h3>
        <Link to={`/products/${product.id}`}>
          {product.name} {product.dosage}
        </Link>
      </h3>
      <p className="text-secondary">{product.form}</p>
      <p className="caption">{product.category_name}</p>
      {staff && (
        <p className="caption">
          {product.available} available · {product.reserved} reserved · {product.on_hand} on hand
        </p>
      )}
      <div className="card-foot">
        <span className="price">{formatMoney(product.price)}</span>
        {!staff && (
          <Button small disabled={!product.in_stock} onClick={handleAdd}>
            Add to cart
          </Button>
        )}
      </div>
    </article>
  );
}

export default function Catalog() {
  const user = useSelector((state) => state.auth.user);
  const staff = isStaff(user);
  const [searchParams, setSearchParams] = useSearchParams();
  const search = searchParams.get('search') || '';
  const categoryId = searchParams.get('category') || '';
  const page = Number(searchParams.get('page')) || 1;
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Staff type in a search box on this page; it updates the address after a short pause.
  const [searchText, setSearchText] = useState(search);
  const debouncedText = useDebounced(searchText);
  useEffect(() => setSearchText(search), [search]);
  useEffect(() => {
    if (staff && debouncedText !== search) updateParams({ search: debouncedText });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedText]);

  // Changes one or more values in the address and goes back to page 1.
  function updateParams(changes) {
    const next = { search, category: categoryId, ...changes };
    const clean = {};
    for (const [key, value] of Object.entries(next)) {
      if (value) clean[key] = value;
    }
    setSearchParams(clean);
  }

  const categories = useApi(() => api.get('/categories'), []);
  const { data, loading, error, reload } = useApi(
    () => api.get('/products', { search, category_id: categoryId, page, page_size: PAGE_SIZE }),
    [search, categoryId, page]
  );
  const products = data?.products || [];
  const categoryList = categories.data?.categories || [];

  const chooseCategory = (id) => {
    updateParams({ category: id });
    setDrawerOpen(false);
  };

  const filters = (
    <aside className={`filters ${drawerOpen ? 'open' : ''}`} aria-label="Categories">
      <Button small className="drawer-close" icon={X} onClick={() => setDrawerOpen(false)}>
        Close
      </Button>
      <p className="label-upper" style={{ marginBottom: 8 }}>
        Categories
      </p>
      <div className="filter-list">
        <button className={`filter-item ${categoryId === '' ? 'active' : ''}`} onClick={() => chooseCategory('')}>
          All categories
        </button>
        {categoryList.map((category) => (
          <button
            key={category.id}
            className={`filter-item ${categoryId === String(category.id) ? 'active' : ''}`}
            onClick={() => chooseCategory(String(category.id))}
          >
            {category.name}
          </button>
        ))}
      </div>
    </aside>
  );

  let content;
  if (error) {
    content = <ErrorState error={error} onRetry={reload} />;
  } else if (loading) {
    content = (
      <div className="catalog-grid" aria-busy="true" aria-label="Loading">
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="skeleton-block" style={{ height: 168 }} />
        ))}
      </div>
    );
  } else if (products.length === 0) {
    content = (
      <EmptyState
        message={search || categoryId ? 'No medicine matches this search.' : 'The catalog is empty. Products added in the inventory appear here.'}
        action={(search || categoryId) && <Button onClick={() => setSearchParams({})}>Show all medicines</Button>}
      />
    );
  } else {
    content = (
      <div className="catalog-grid">
        {products.map((product) => (
          <ProductCard key={product.id} product={product} staff={staff} />
        ))}
      </div>
    );
  }

  return (
    <>
      <PageHeader title="Catalog">{search && <p className="text-secondary">Results for "{search}"</p>}</PageHeader>

      <div className="toolbar">
        {staff && (
          <SearchInput className="toolbar-search" value={searchText} onChange={setSearchText} placeholder="Search by name or ingredient" label="Search products" />
        )}
        <Button className="filter-toggle" icon={SlidersHorizontal} onClick={() => setDrawerOpen(true)}>
          Categories
        </Button>
        {data && <span className="toolbar-count">{pluralize(data.total, 'product')}</span>}
      </div>

      <div className="catalog-layout">
        {filters}
        <div>
          {content}
          {data && (
            <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} onPage={(next) => setSearchParams({ ...Object.fromEntries(searchParams), page: next })} />
          )}
        </div>
      </div>
      {drawerOpen && <div className="drawer-backdrop" onClick={() => setDrawerOpen(false)} />}
    </>
  );
}
