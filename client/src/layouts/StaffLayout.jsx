// Layout for cashier, pharmacist and admin: fixed sidebar + page content.
import { Fragment, useEffect } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import {
  LayoutDashboard,
  ShoppingCart,
  ClipboardList,
  Pill,
  Package,
  TriangleAlert,
  Truck,
  FileText,
  ChartColumn,
  Users,
  UserRound,
  LogOut,
  Store,
  Gauge,
  IdCard,
  TrendingUp,
  Star,
  CalendarClock,
  FileChartColumn,
} from 'lucide-react';
import { logout, STAFF_ROLES, MANAGER_ROLES } from '../store/authSlice';
import { fetchCounts } from '../store/countsSlice';
import { Badge } from '../components/ui';
import { ROLE_LABELS } from '../format';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { LogoMark } from '../components/PharmacyLogo';
import { t } from '../i18n';

// Every staff page, with the roles that may open it (labels in English, translated with t() below). The sidebar shows
// only the pages the logged-in role can use. (The server checks the role
// again on every request; this list is only about what to display.)
const NAV_ITEMS = [
  // The owner's own pages (admin), first in the sidebar. i18n-keys: ['Owner', 'Pharmacy']
  { to: '/owner', label: 'Overview', icon: Gauge, roles: ['admin'], group: 'Owner', end: true },
  { to: '/owner/employees', label: 'Employees', icon: IdCard, roles: ['admin'], group: 'Owner' },
  { to: '/owner/sales', label: 'Sales', icon: TrendingUp, roles: ['admin'], group: 'Owner' },
  { to: '/owner/reviews', label: 'Reviews', icon: Star, roles: ['admin'], group: 'Owner' },
  { to: '/owner/meetings', label: 'Meetings', icon: CalendarClock, roles: ['admin'], group: 'Owner' },
  { to: '/owner/reports', label: 'Owner reports', icon: FileChartColumn, roles: ['admin'], group: 'Owner' },
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: STAFF_ROLES, group: 'Pharmacy' },
  { to: '/pos', label: 'Point of sale', icon: ShoppingCart, roles: STAFF_ROLES },
  { to: '/orders', label: 'Order queue', icon: ClipboardList, roles: STAFF_ROLES, count: 'orders' },
  { to: '/products', label: 'Catalog', icon: Pill, roles: STAFF_ROLES },
  { to: '/inventory', label: 'Inventory', icon: Package, roles: MANAGER_ROLES },
  { to: '/alerts', label: 'Alerts', icon: TriangleAlert, roles: MANAGER_ROLES, count: 'alerts' },
  { to: '/suppliers', label: 'Suppliers', icon: Truck, roles: MANAGER_ROLES },
  { to: '/purchase-orders', label: 'Purchase orders', icon: FileText, roles: MANAGER_ROLES },
  { to: '/reports', label: 'Reports', icon: ChartColumn, roles: MANAGER_ROLES },
  { to: '/admin/users', label: 'Users', icon: Users, roles: ['admin'] },
  { to: '/pharmacy', label: 'Pharmacy info', icon: Store, roles: STAFF_ROLES },
  { to: '/profile', label: 'Profile', icon: UserRound, roles: STAFF_ROLES },
];

export function StaffLayout() {
  const user = useSelector((state) => state.auth.user);
  const counts = useSelector((state) => state.counts.data);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();

  // Refresh the badge numbers each time the user moves to another page.
  useEffect(() => {
    dispatch(fetchCounts());
  }, [dispatch, location.pathname]);

  const badgeNumbers = counts && {
    orders: counts.pending_orders,
    alerts: counts.low_stock_count + counts.expiring_count + counts.expired_count + counts.to_call_count,
  };

  async function handleLogout() {
    await dispatch(logout());
    navigate('/login');
  }

  return (
    <div className="staff-layout">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <LogoMark size={28} />
          <span className="sidebar-brand-text">
            Pharmacie du Jasmin
            <small>{t('Staff')}</small>
          </span>
        </div>

        <nav className="sidebar-nav" aria-label={t('Main')}>
          {NAV_ITEMS.filter((item) => item.roles.includes(user.role)).map((item, index, visible) => {
            const number = item.count && badgeNumbers ? badgeNumbers[item.count] : null;
            // The admin sees two groups: a small heading where a group starts.
            const showGroup = user.role === 'admin' && item.group && item.group !== visible[index - 1]?.group;
            return (
              <Fragment key={item.to}>
              {showGroup && <div className="nav-group">{t(item.group)}</div>}
              <NavLink
                end={item.end}
                to={item.to}
                title={t(item.label)}
                className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
              >
                <item.icon size={18} aria-hidden="true" />
                <span className="nav-label">{t(item.label)}</span>
                {/* Gray when zero, orange when something is waiting. */}
                {number !== null && <Badge color={number > 0 ? 'orange' : 'gray'}>{number}</Badge>}
              </NavLink>
              </Fragment>
            );
          })}
        </nav>

        <div className="sidebar-user">
          <div className="sidebar-language">
            <LanguageSwitcher compact />
          </div>
          <div className="sidebar-user-name">
            <strong>{user.name}</strong>
            {ROLE_LABELS[user.role]}
          </div>
          <button className="nav-item" style={{ width: '100%', border: 'none', background: 'none', cursor: 'pointer' }} onClick={handleLogout} title={t('Log out')}>
            <LogOut size={18} aria-hidden="true" />
            <span className="nav-label" style={{ textAlign: 'start' }}>{t('Log out')}</span>
          </button>
        </div>
      </aside>

      <main className="staff-main">
        <div className="staff-content">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
