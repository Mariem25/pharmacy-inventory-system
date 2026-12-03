// Layout for customers: top bar (logo, search, cart, account) + centered content.
// The .storefront class switches on the storefront style (DESIGN.md) for every
// page shown inside it, and only for those.
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate, useSearchParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { ShoppingCart, ClipboardList, UserRound, LogOut, Store, Repeat } from 'lucide-react';
import { logout } from '../store/authSlice';
import { selectCartCount } from '../store/cartSlice';
import { Badge, SearchInput } from '../components/ui';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { t } from '../i18n';
import { PharmacyLogo } from '../components/PharmacyLogo';

export function CustomerLayout() {
  const user = useSelector((state) => state.auth.user);
  const cartCount = useSelector(selectCartCount);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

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

  const linkClass = ({ isActive }) => `topbar-link ${isActive ? 'active' : ''}`;

  return (
    <div className="storefront">
      <header className="topbar">
        <div className="topbar-inner">
          <Link to="/products" className="topbar-logo" aria-label={t('Pharmacie du Jasmin, catalog')}>
            <PharmacyLogo />
          </Link>

          <form className="topbar-search" onSubmit={handleSearch} role="search">
            <SearchInput value={search} onChange={setSearch} placeholder={t('Search medicines')} label={t('Search medicines')} />
          </form>

          <nav className="topbar-links" aria-label={t('Account')}>
            <NavLink to="/cart" className={linkClass} title={t('Cart')}>
              <ShoppingCart size={20} aria-hidden="true" />
              <span className="nav-label">{t('Cart')}</span>
              {cartCount > 0 && <Badge color="blue">{cartCount}</Badge>}
            </NavLink>
            <NavLink to="/my-orders" className={linkClass} title={t('My orders')}>
              <ClipboardList size={20} aria-hidden="true" />
              <span className="nav-label">{t('My orders')}</span>
            </NavLink>
            <NavLink to="/repeat-orders" className={linkClass} title={t('Repeat orders')}>
              <Repeat size={20} aria-hidden="true" />
              <span className="nav-label">{t('Repeat orders')}</span>
            </NavLink>
            <NavLink to="/pharmacy" className={linkClass} title={t('Our pharmacy')}>
              <Store size={20} aria-hidden="true" />
              <span className="nav-label">{t('Our pharmacy')}</span>
            </NavLink>
            <NavLink to="/profile" className={linkClass} title={t('Profile')}>
              <UserRound size={20} aria-hidden="true" />
              <span className="nav-label">{user.name}</span>
            </NavLink>
            <LanguageSwitcher compact />
            <button className="topbar-link" onClick={handleLogout} title={t('Log out')}>
              <LogOut size={20} aria-hidden="true" />
              <span className="nav-label">{t('Log out')}</span>
            </button>
          </nav>
        </div>
      </header>

      <main className="customer-content">
        <Outlet />
      </main>

      <footer className="site-footer">
        <div className="site-footer-inner">
          <PharmacyLogo size={24} />
          <Link to="/pharmacy">{t('Address, map and opening hours')}</Link>
        </div>
      </footer>
    </div>
  );
}
