// /products — the catalog. It opens on a grid of category tiles ("All
// categories" first, each with its number of products). Clicking a tile, or
// searching from the top bar, shows the product list.
// Customers see price and "in stock / out of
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
import { useWaitingList } from '../hooks/useWaitingList';
import { isStaff } from '../store/authSlice';
import { addToCart } from '../store/cartSlice';
import { showToast } from '../store/toastSlice';
import { Badge, Button, PageHeader, Pagination, RxBadge, SearchInput } from '../components/ui';
import { EmptyState, ErrorState } from '../components/States';
import { formatMoney, pluralize, stockBadge } from '../format';
import { t } from '../i18n';
import { ProductImage } from '../components/ProductImage';
import { CategoryDot, CategoryLabel } from '../components/Storefront';
import { categoryAccent, ALL_CATEGORIES_ICON } from '../categoryAccent';

const PAGE_SIZE = 12;

// The customer's product card (DESIGN.md, "Storefront style"): the DocMorris
// grid card with the Parapharmacie.tn full-width button. Staff keep ProductCard.
// showCategory: false inside one category, where every card would repeat it.
export function StoreProductCard({ product, waitingList, showCategory = true }) {
  const dispatch = useDispatch();
  const name = `${product.name} ${product.dosage}`;

  function handleAdd() {
    dispatch(addToCart(product));
    dispatch(showToast(t('Added to cart: {product}', { product: name })));
  }

  return (
    <article className="store-card">
      <Link to={`/products/${product.id}`} tabIndex={-1} aria-hidden="true">
        <ProductImage product={product} size="card" />
      </Link>
      {product.requires_prescription && (
        <div>
          <RxBadge />
        </div>
      )}
      <h2 className="store-card-name">
        <Link to={`/products/${product.id}`}>{name}</Link>
      </h2>
      <p className="store-card-meta">{product.form}</p>
      {showCategory && <CategoryLabel category={{ id: product.category_id, name: product.category_name }} />}
      <div className="store-card-buy">
        <span className={`avail ${product.in_stock ? 'avail-in' : 'avail-out'}`}>{product.in_stock ? t('In stock') : t('Out of stock')}</span>
        <span className="store-price">{formatMoney(product.price)}</span>
        {product.in_stock ? (
          <Button variant="primary" block onClick={handleAdd} aria-label={t('Add {product} to the cart', { product: name })}>
            {t('Add to cart')}
          </Button>
        ) : waitingList?.isWaiting(product.id) ? (
          <span className="store-card-meta">{t('We will call you')}</span>
        ) : (
          <Button block loading={waitingList?.joiningId === product.id} onClick={() => waitingList?.join(product)}>
            {t('Notify me')}
          </Button>
        )}
      </div>
    </article>
  );
}

// waitingList (customers only): lets an out-of-stock card offer "Notify me".
export function ProductCard({ product, staff, waitingList }) {
  const dispatch = useDispatch();
  const badge = staff ? stockBadge(product) : product.in_stock ? { label: t('In stock'), color: 'green' } : { label: t('Out of stock'), color: 'red' };

  function handleAdd() {
    dispatch(addToCart(product));
    dispatch(showToast(t('Added to cart: {product}', { product: `${product.name} ${product.dosage}` })));
  }

  return (
    <article className="card catalog-card">
      <Link to={`/products/${product.id}`} tabIndex={-1} aria-hidden="true">
        <ProductImage product={product} size="card" />
      </Link>
      <div className="row row-wrap">
        <Badge color={badge.color}>{badge.label}</Badge>
        {product.requires_prescription && <RxBadge />}
        {staff && !product.is_active && <Badge color="gray">{t('Inactive')}</Badge>}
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
          {t('{available} available · {reserved} reserved · {onHand} on hand', {
            available: product.available,
            reserved: product.reserved,
            onHand: product.on_hand,
          })}
        </p>
      )}
      <div className="card-foot">
        <span className="price">{formatMoney(product.price)}</span>
        {!staff && product.in_stock && (
          <Button small onClick={handleAdd}>
            {t('Add to cart')}
          </Button>
        )}
        {!staff && !product.in_stock && waitingList && (
          waitingList.isWaiting(product.id) ? (
            <span className="caption">{t('We will call you')}</span>
          ) : (
            <Button small loading={waitingList.joiningId === product.id} onClick={() => waitingList.join(product)}>
              {t('Notify me')}
            </Button>
          )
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
  // ?category=3 is one category, ?category=all is every product, and no
  // category at all (and no search) means "show the category tiles".
  const categoryParam = searchParams.get('category') || '';
  const categoryId = categoryParam === 'all' ? '' : categoryParam;
  const showTiles = !search && !categoryParam;
  const page = Number(searchParams.get('page')) || 1;
  const [drawerOpen, setDrawerOpen] = useState(false);
  const waitingList = useWaitingList();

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
    const next = { search, category: categoryParam, ...changes };
    const clean = {};
    for (const [key, value] of Object.entries(next)) {
      if (value) clean[key] = value;
    }
    setSearchParams(clean);
  }

  const categories = useApi(() => api.get('/categories'), []);
  const { data, loading, error, reload } = useApi(
    // Nothing to load while the tiles are shown.
    () => (showTiles ? Promise.resolve(null) : api.get('/products', { search, category_id: categoryId, page, page_size: PAGE_SIZE })),
    [search, categoryId, page, showTiles]
  );
  const products = data?.products || [];
  const categoryList = categories.data?.categories || [];

  const chooseCategory = (id) => {
    updateParams({ category: id });
    setDrawerOpen(false);
  };

  const filters = (
    <aside className={`filters ${drawerOpen ? 'open' : ''}`} aria-label={t('Categories')}>
      <Button small className="drawer-close" icon={X} onClick={() => setDrawerOpen(false)}>
        {t('Close')}
      </Button>
      <p className="label-upper" style={{ marginBottom: 8 }}>
        {t('Categories')}
      </p>
      <div className="filter-list">
        <button className={`filter-item ${categoryId === '' ? 'active' : ''}`} onClick={() => chooseCategory('all')}>
          {t('All categories')}
        </button>
        {categoryList.map((category) => (
          <button
            key={category.id}
            className={`filter-item ${categoryId === String(category.id) ? 'active' : ''}`}
            onClick={() => chooseCategory(String(category.id))}
          >
            {!staff && <CategoryDot category={category} />}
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
      <div className="catalog-grid" aria-busy="true" aria-label={t('Loading')}>
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="skeleton-block" style={{ height: staff ? 168 : 360 }} />
        ))}
      </div>
    );
  } else if (products.length === 0) {
    content = (
      <EmptyState
        message={search || categoryId ? t('No medicine matches this search.') : t('The catalog is empty. Products added in the inventory appear here.')}
        action={(search || categoryId) && <Button onClick={() => setSearchParams({ category: 'all' })}>{t('Show all medicines')}</Button>}
      />
    );
  } else {
    content = (
      <div className="catalog-grid">
        {products.map((product) =>
          staff ? (
            <ProductCard key={product.id} product={product} staff waitingList={waitingList} />
          ) : (
            <StoreProductCard key={product.id} product={product} waitingList={waitingList} showCategory={!categoryId} />
          )
        )}
      </div>
    );
  }

  // ------------------------- Landing: category tiles -------------------------
  if (showTiles) {
    let tiles;
    if (categories.error) {
      tiles = <ErrorState error={categories.error} onRetry={categories.reload} />;
    } else if (categories.loading) {
      tiles = (
        <div className="category-grid" aria-busy="true" aria-label={t('Loading')}>
          {Array.from({ length: 9 }, (_, index) => (
            <div key={index} className="skeleton-block" style={{ height: 88 }} />
          ))}
        </div>
      );
    } else if (categoryList.length === 0) {
      tiles = <EmptyState message={t('There are no categories yet. Products added in the inventory appear here.')} />;
    } else if (!staff) {
      // Customers: tiles in the category's accent with its icon (DESIGN.md, "Storefront style").
      tiles = (
        <div className="store-tiles">
          <Link to="/products?category=all" className="store-tile tile-all">
            <span className="store-tile-icon" aria-hidden="true">
              <ALL_CATEGORIES_ICON size={22} />
            </span>
            <span>
              <span className="store-tile-name">{t('All categories')}</span>
              <span className="store-tile-count">{pluralize(categories.data.total_products, 'product')}</span>
            </span>
          </Link>
          {categoryList.map((category) => {
            const { accent, icon: Icon } = categoryAccent(category);
            return (
              <Link key={category.id} to={`/products?category=${category.id}`} className={`store-tile tile-${accent}`}>
                <span className="store-tile-icon" aria-hidden="true">
                  <Icon size={22} />
                </span>
                <span>
                  <span className="store-tile-name">{category.name}</span>
                  <span className="store-tile-count">{pluralize(category.product_count, 'product')}</span>
                </span>
              </Link>
            );
          })}
        </div>
      );
    } else {
      tiles = (
        <div className="category-grid">
          <Link to="/products?category=all" className="card category-tile">
            <h3>{t('All categories')}</h3>
            <span className="caption">{pluralize(categories.data.total_products, 'product')}</span>
          </Link>
          {categoryList.map((category) => (
            <Link key={category.id} to={`/products?category=${category.id}`} className="card category-tile">
              <h3>{category.name}</h3>
              <span className="caption">{pluralize(category.product_count, 'product')}</span>
            </Link>
          ))}
        </div>
      );
    }
    return (
      <>
        <PageHeader title={t('Catalog')}>
          <p className="text-secondary">{staff ? t('Choose a category or search below.') : t('Choose a category, or search from the top bar.')}</p>
        </PageHeader>
        {staff && (
          <div className="toolbar">
            <SearchInput className="toolbar-search" value={searchText} onChange={setSearchText} placeholder={t('Search by name or ingredient')} label={t('Search products')} />
          </div>
        )}
        {tiles}
      </>
    );
  }

  // ----------------------------- Product list -----------------------------
  const currentCategory = categoryList.find((category) => String(category.id) === categoryId);
  const listTitle = search ? t('Search results') : currentCategory ? currentCategory.name : t('All categories');

  return (
    <>
      <PageHeader title={listTitle} breadcrumb={[{ label: t('Catalog'), to: '/products' }, { label: listTitle }]}>
        {search && <p className="text-secondary">{t('Results for "{search}"', { search })}</p>}
      </PageHeader>

      <div className="toolbar">
        {staff && (
          <SearchInput className="toolbar-search" value={searchText} onChange={setSearchText} placeholder={t('Search by name or ingredient')} label={t('Search products')} />
        )}
        <Button className="filter-toggle" icon={SlidersHorizontal} onClick={() => setDrawerOpen(true)}>
          {t('Categories')}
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
