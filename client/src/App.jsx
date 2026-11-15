// All the routes of the app, and who may open each one (PLAN.md, "Pages").
import { useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { fetchMe, clearUser, homeFor, STAFF_ROLES, MANAGER_ROLES } from './store/authSlice';
import { RequireAuth, RequireRole, GuestOnly } from './components/guards';
import { Toasts } from './components/Toasts';
import Login from './pages/Login';
import Register from './pages/Register';
import ComingSoon from './pages/ComingSoon';

const CUSTOMER = ['customer'];
const ADMIN = ['admin'];

// Sends "/" and unknown addresses to the right first page for the role.
function HomeRedirect() {
  const user = useSelector((state) => state.auth.user);
  return <Navigate to={homeFor(user)} replace />;
}

export default function App() {
  const dispatch = useDispatch();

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

  return (
    <>
      <Routes>
        <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
        <Route path="/register" element={<GuestOnly><Register /></GuestOnly>} />

        {/* Everything below needs a login. RequireAuth also picks the layout. */}
        <Route element={<RequireAuth />}>
          {/* All roles */}
          <Route path="/products" element={<ComingSoon title="Catalog" />} />
          <Route path="/products/:id" element={<ComingSoon title="Product" />} />
          <Route path="/profile" element={<ComingSoon title="Profile" />} />

          {/* Customer */}
          <Route path="/cart" element={only(CUSTOMER, <ComingSoon title="Cart" />)} />
          <Route path="/my-orders" element={only(CUSTOMER, <ComingSoon title="My orders" />)} />

          {/* All staff */}
          <Route path="/dashboard" element={only(STAFF_ROLES, <ComingSoon title="Dashboard" />)} />
          <Route path="/pos" element={only(STAFF_ROLES, <ComingSoon title="Point of sale" />)} />
          <Route path="/orders" element={only(STAFF_ROLES, <ComingSoon title="Order queue" />)} />

          {/* Pharmacist and admin */}
          <Route path="/inventory" element={only(MANAGER_ROLES, <ComingSoon title="Inventory" />)} />
          <Route path="/inventory/new" element={only(MANAGER_ROLES, <ComingSoon title="Add product" />)} />
          <Route path="/inventory/:id/edit" element={only(MANAGER_ROLES, <ComingSoon title="Edit product" />)} />
          <Route path="/inventory/:id/receive" element={only(MANAGER_ROLES, <ComingSoon title="Receive batch" />)} />
          <Route path="/alerts" element={only(MANAGER_ROLES, <ComingSoon title="Alerts" />)} />
          <Route path="/suppliers" element={only(MANAGER_ROLES, <ComingSoon title="Suppliers" />)} />
          <Route path="/purchase-orders" element={only(MANAGER_ROLES, <ComingSoon title="Purchase orders" />)} />
          <Route path="/reports" element={only(MANAGER_ROLES, <ComingSoon title="Reports" />)} />

          {/* Admin */}
          <Route path="/admin/users" element={only(ADMIN, <ComingSoon title="Users" />)} />

          <Route path="*" element={<HomeRedirect />} />
        </Route>
      </Routes>
      <Toasts />
    </>
  );
}
