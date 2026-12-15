// All the routes of the app, and who may open each one (PLAN.md, "Pages").
import { Fragment, Suspense, lazy, useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { fetchMe, clearUser, homeFor, STAFF_ROLES, MANAGER_ROLES } from './store/authSlice';
import { RequireAuth, RequireRole, GuestOnly } from './components/guards';
import { Toasts } from './components/Toasts';
import { LANGUAGES, saveLanguage, setCurrentLanguage } from './i18n';
import Home from './pages/Home';
import Login from './pages/Login';
import Register from './pages/Register';
import Catalog from './pages/Catalog';
import ProductDetail from './pages/ProductDetail';
import Profile from './pages/Profile';
import Cart from './pages/Cart';
import MyOrders from './pages/MyOrders';
import Dashboard from './pages/Dashboard';
import Pos from './pages/Pos';
import OrderQueue from './pages/OrderQueue';
import Inventory from './pages/Inventory';
import ProductForm from './pages/ProductForm';
import ReceiveBatch from './pages/ReceiveBatch';
import Alerts from './pages/Alerts';
import Suppliers from './pages/Suppliers';
import PurchaseOrders from './pages/PurchaseOrders';
import Reports from './pages/Reports';
import Users from './pages/Users';
import PharmacyInfo from './pages/PharmacyInfo';
import PharmacySettings from './pages/PharmacySettings';
import RepeatOrders from './pages/RepeatOrders';
import { SkeletonBlocks } from './components/States';

// The owner area is loaded only when the owner opens it (lazy), so the chart
// library never reaches the customers' and cashiers' browsers.
const OwnerOverview = lazy(() => import('./pages/owner/Overview'));
const OwnerEmployees = lazy(() => import('./pages/owner/Employees'));
const OwnerEmployeeDetail = lazy(() => import('./pages/owner/EmployeeDetail'));
const OwnerSchedule = lazy(() => import('./pages/owner/Schedule'));
const OwnerSales = lazy(() => import('./pages/owner/Sales'));
const OwnerReviews = lazy(() => import('./pages/owner/Reviews'));
const OwnerMeetings = lazy(() => import('./pages/owner/Meetings'));
const OwnerReports = lazy(() => import('./pages/owner/OwnerReports'));
const OwnerReportView = lazy(() => import('./pages/owner/ReportView'));

const CUSTOMER = ['customer'];
const ADMIN = ['admin'];

// Sends unknown addresses to the right first page for the role.
function HomeRedirect() {
  const user = useSelector((state) => state.auth.user);
  return <Navigate to={homeFor(user)} replace />;
}

export default function App() {
  const dispatch = useDispatch();
  const language = useSelector((state) => state.language.current);

  // Must run before the pages render below, so every t() uses this language.
  setCurrentLanguage(language);

  // Tell the browser the language and the writing direction (Arabic: right to left).
  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = LANGUAGES[language].dir;
    saveLanguage(language);
  }, [language]);

  useEffect(() => {
    // On start: ask the server who is logged in (the cookie is not readable from here).
    dispatch(fetchMe());
    // If any request later says the session has expired, forget the user;
    // RequireAuth then shows the login page.
    const onExpired = () => dispatch(clearUser());
    window.addEventListener('session-expired', onExpired);
    return () => window.removeEventListener('session-expired', onExpired);
  }, [dispatch]);

  // Shorthand: a page that only some roles may open.
  const only = (roles, page) => <RequireRole roles={roles}>{page}</RequireRole>;
  // An owner page: admin only, with a placeholder while its code downloads.
  const owner = (page) => only(ADMIN, <Suspense fallback={<SkeletonBlocks count={4} />}>{page}</Suspense>);

  // key={language}: switching language rebuilds the pages, so all their texts change at once.
  return (
    <Fragment key={language}>
      <Routes>
        {/* Public home page: no login needed. Logged-in users go to their own first page. */}
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
        <Route path="/register" element={<GuestOnly><Register /></GuestOnly>} />

        {/* Everything below needs a login. RequireAuth also picks the layout. */}
        <Route element={<RequireAuth />}>
          {/* All roles */}
          <Route path="/products" element={<Catalog />} />
          <Route path="/products/:id" element={<ProductDetail />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/pharmacy" element={<PharmacyInfo />} />

          {/* Customer */}
          <Route path="/cart" element={only(CUSTOMER, <Cart />)} />
          <Route path="/my-orders" element={only(CUSTOMER, <MyOrders />)} />
          <Route path="/repeat-orders" element={only(CUSTOMER, <RepeatOrders />)} />

          {/* All staff */}
          <Route path="/dashboard" element={only(STAFF_ROLES, <Dashboard />)} />
          <Route path="/pos" element={only(STAFF_ROLES, <Pos />)} />
          <Route path="/orders" element={only(STAFF_ROLES, <OrderQueue />)} />

          {/* Pharmacist and admin */}
          <Route path="/inventory" element={only(MANAGER_ROLES, <Inventory />)} />
          <Route path="/inventory/new" element={only(MANAGER_ROLES, <ProductForm key="new" />)} />
          <Route path="/inventory/:id/edit" element={only(MANAGER_ROLES, <ProductForm key="edit" />)} />
          <Route path="/inventory/:id/receive" element={only(MANAGER_ROLES, <ReceiveBatch />)} />
          <Route path="/alerts" element={only(MANAGER_ROLES, <Alerts />)} />
          <Route path="/suppliers" element={only(MANAGER_ROLES, <Suppliers />)} />
          <Route path="/purchase-orders" element={only(MANAGER_ROLES, <PurchaseOrders />)} />
          <Route path="/reports" element={only(MANAGER_ROLES, <Reports />)} />

          {/* Owner area (admin) */}
          <Route path="/owner" element={owner(<OwnerOverview />)} />
          <Route path="/owner/employees" element={owner(<OwnerEmployees />)} />
          <Route path="/owner/employees/:id" element={owner(<OwnerEmployeeDetail />)} />
          <Route path="/owner/schedule" element={owner(<OwnerSchedule />)} />
          <Route path="/owner/sales" element={owner(<OwnerSales />)} />
          <Route path="/owner/reviews" element={owner(<OwnerReviews />)} />
          <Route path="/owner/meetings" element={owner(<OwnerMeetings />)} />
          <Route path="/owner/reports" element={owner(<OwnerReports />)} />
          <Route path="/owner/reports/:id" element={owner(<OwnerReportView />)} />

          {/* Admin */}
          <Route path="/admin/users" element={only(ADMIN, <Users />)} />
          <Route path="/admin/pharmacy" element={only(ADMIN, <PharmacySettings />)} />

          <Route path="*" element={<HomeRedirect />} />
        </Route>
      </Routes>
      <Toasts />
    </Fragment>
  );
}
