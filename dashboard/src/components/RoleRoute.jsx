import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

// Client-side gating for UX only - the API re-checks the role on every
// request server-side, so this component is not a security boundary,
// just a routing convenience.
export default function RoleRoute({ allowedRoles, children }) {
  const { isAuthenticated, role } = useAuth();
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (!allowedRoles.includes(role)) return <Navigate to="/login" replace />;
  return children;
}
