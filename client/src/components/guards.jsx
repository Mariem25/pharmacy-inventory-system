// Route guards: decide who may see a page.
//
// Important: these only decide what React SHOWS. They are not security.
// The server checks the role again on every API request, so opening a
// page you should not see would only show an error from the API.
import { Navigate, useLocation } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { homeFor, isStaff } from '../store/authSlice';
import { StaffLayout } from '../layouts/StaffLayout';
import { CustomerLayout } from '../layouts/CustomerLayout';
import { SkeletonBlocks } from './States';

// Wraps every page that needs a login. Picks the layout from the role:
// sidebar for staff, top bar for customers.
export function RequireAuth() {
  const { user, status } = useSelector((state) => state.auth);
  const location = useLocation();

  // The app just started and is still asking the server who we are.
  if (status === 'loading') {
    return (
      <div style={{ maxWidth: 640, margin: '48px auto', padding: 16 }}>
        <SkeletonBlocks count={4} />
      </div>
    );
  }
  if (!user) {
    // Remember where the user wanted to go (with ?category=... and the like),
    // to return there after login.
    return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />;
  }
  return isStaff(user) ? <StaffLayout /> : <CustomerLayout />;
}

// <RequireRole roles={['pharmacist', 'admin']}><Inventory /></RequireRole>
// A role that is not in the list is sent to its own home page.
export function RequireRole({ roles, children }) {
  const user = useSelector((state) => state.auth.user);
  if (!roles.includes(user.role)) {
    return <Navigate to={homeFor(user)} replace />;
  }
  return children;
}

// Login and register: someone already logged in goes straight to their home page.
export function GuestOnly({ children }) {
  const { user, status } = useSelector((state) => state.auth);
  if (status === 'loading') return null;
  if (user) return <Navigate to={homeFor(user)} replace />;
  return children;
}
