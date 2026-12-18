// Layout for customers (DESIGN.md, "Storefront style"): a service strip, the
// header (name, search, links), a category bar, then the centered content.
// The .storefront class scopes every storefront rule to these pages, so the
// same catalog or product page inside the staff layout keeps the staff style.
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { Check, ShoppingCart, ClipboardList, UserRound, LogOut, Store, Repeat, Search } from 'lucide-react';
import { api } from '../api/client';
import { useApi } from '../hooks/useApi';
import { logout } from '../store/authSlice';
import { selectCartCount } from '../store/cartSlice';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { CategoryDot } from '../components/Storefront';
import { timeRange } from '../format';
import { PharmacyLogo } from '../components/PharmacyLogo';
import { t } from '../i18n';

// JavaScript counts days from Sunday = 0; the database from Monday = 1.
const todayNumber = () => ((new Date().getDay() + 6) % 7) + 1;

// "Open today 08:00–19:30" or "Closed today", from the pharmacy's own hours.
function todayHours(hours) {
  const today = hours?.find((day) => day.day_of_week === todayNumber());
  if (!today) return null;
  return today.is_open ? t('Open today {hours}', { hours: timeRange(today.opens_at, today.closes_at) }) : t('Closed today');
}

export function CustomerLayout() {
  const user = useSelector((state) => state.auth.user);
  const cartCount = useSelector(selectCartCount);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const pharmacy = useApi(() => api.get('/pharmacy'), []);
  const categories = useApi(() => api.get('/categories'), []);

  // The search box mirrors ?search= in the address, which the catalog reads.
  const [search, setSearch] = useState(searchParams.get('search') || '');
  useEffect(() => {
    setSearch(searchParams.get('search') || '');
  }, [searchParams]);

  function handleSearch(event) {
    event.preventDefault();
    const text = search.trim();
    navigate(text ? `/products?search=${encodeURIComponent(text)}` : '/products');
  }

  async function handleLogout() {
    await dispatch(logout());
    navigate('/login');
  }

  const linkClass = ({ isActive }) => `store-link ${isActive ? 'active' : ''}`;
  const hours = todayHours(pharmacy.data?.hours);
  // Which category the catalog shows now, to mark it in the category bar.
  const onCatalog = location.pathname === '/products';
  const currentCategory = onCatalog ? searchParams.get('category') : null;

  return (
    <div className="storefront">
      <a className="skip-link" href="#main">
        {t('Skip to content')}
      </a>

      {/* Service strip (DocMorris): only facts that are true for this pharmacy. */}
      <div className="store-strip">
        <ul className="store-strip-inner">
          <li className="store-strip-extra">
            <Check size={14} aria-hidden="true" />
            {t('Pickup at the counter')}
          </li>
          <li className="store-strip-extra">
            <Check size={14} aria-hidden="true" />
            {t('Delivery for items without a prescription')}
          </li>
          {hours && (
            <li>
              <Check size={14} aria-hidden="true" />
              <Link to="/pharmacy">{hours}</Link>
            </li>
          )}
        </ul>
      </div>

      <header className="store-header">
        <div className="store-header-inner">
          <Link to="/products" className="store-logo">
            <PharmacyLogo size={32} />
          </Link>

          <form className="store-search" onSubmit={handleSearch} role="search">
            <label className="visually-hidden" htmlFor="store-search-input">
              {t('Search medicines')}
            </label>
            <input
              id="store-search-input"
              className="input"
              type="search"
              name="search"
              autoComplete="off"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t('Search medicines…')}
            />
            <button type="submit" className="btn btn-primary store-search-button">
              <Search size={16} aria-hidden="true" />
              <span className="store-search-label">{t('Search')}</span>
            </button>
          </form>

          <nav className="store-links" aria-label={t('Account')}>
            <NavLink to="/cart" className={linkClass} aria-label={cartCount > 0 ? t('Cart, {count} items', { count: cartCount }) : t('Cart')}>
              <span className="store-link-icon">
                <ShoppingCart size={20} aria-hidden="true" />
                {cartCount > 0 && (
                  <span className="store-count" aria-hidden="true">
                    {cartCount}
                  </span>
                )}
              </span>
              <span className="store-link-label">{t('Cart')}</span>
            </NavLink>
            <NavLink to="/my-orders" className={linkClass} title={t('My orders')}>
              <span className="store-link-icon">
                <ClipboardList size={20} aria-hidden="true" />
              </span>
              <span className="store-link-label">{t('My orders')}</span>
            </NavLink>
            <NavLink to="/repeat-orders" className={linkClass} title={t('Repeat orders')}>
              <span className="store-link-icon">
                <Repeat size={20} aria-hidden="true" />
              </span>
              <span className="store-link-label">{t('Repeat orders')}</span>
            </NavLink>
            <NavLink to="/pharmacy" className={linkClass} title={t('Our pharmacy')}>
              <span className="store-link-icon">
                <Store size={20} aria-hidden="true" />
              </span>
              <span className="store-link-label">{t('Our pharmacy')}</span>
            </NavLink>
            <NavLink to="/profile" className={linkClass} title={t('Profile')} aria-label={t('Profile')}>
              <span className="store-link-icon">
                <UserRound size={20} aria-hidden="true" />
              </span>
              <span className="store-link-label">{user.name.split(' ')[0]}</span>
            </NavLink>
            <LanguageSwitcher compact />
            <button type="button" className="store-link" onClick={handleLogout} title={t('Log out')}>
              <span className="store-link-icon">
                <LogOut size={20} aria-hidden="true" />
              </span>
              <span className="store-link-label">{t('Log out')}</span>
            </button>
          </nav>
        </div>

        {/* Category bar (Shop Apotheke): scrolls sideways on a phone. */}
        {categories.data && (
          <nav className="store-categories" aria-label={t('Categories')}>
            <ul className="store-categories-inner">
              <li>
                <Link
                  to="/products?category=all"
                  className={`store-category ${currentCategory === 'all' ? 'active' : ''}`}
                  aria-current={currentCategory === 'all' ? 'page' : undefined}
                >
                  {t('All categories')}
                </Link>
              </li>
              {categories.data.categories.map((category) => {
                const active = currentCategory === String(category.id);
                return (
                  <li key={category.id}>
                    <Link
                      to={`/products?category=${category.id}`}
                      className={`store-category ${active ? 'active' : ''}`}
                      aria-current={active ? 'page' : undefined}
                    >
                      <CategoryDot category={category} />
                      {category.name}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        )}
      </header>

      <main id="main" className="customer-content" tabIndex={-1}>
        <Outlet />
      </main>

      <footer className="site-footer">
        <div className="site-footer-inner">
          <span>Pharmacie du Jasmin</span>
          <Link to="/pharmacy">{t('Address, map and opening hours')}</Link>
        </div>
      </footer>
    </div>
  );
}
