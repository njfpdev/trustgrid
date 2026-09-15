import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import RoleRoute from './components/RoleRoute';
import Login from './pages/Login';
import Household from './pages/Household';
import Agent from './pages/Agent';
import Operator from './pages/Operator';
import Regulator from './pages/Regulator';
import Investor from './pages/Investor';
import SitesPortfolio from './pages/SitesPortfolio';
import SiteDetail from './pages/SiteDetail';

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route
            path="/household"
            element={<RoleRoute allowedRoles={['household']}><Household /></RoleRoute>}
          />
          <Route
            path="/agent"
            element={<RoleRoute allowedRoles={['agent']}><Agent /></RoleRoute>}
          />
          <Route
            path="/operator"
            element={<RoleRoute allowedRoles={['operator', 'admin']}><Operator /></RoleRoute>}
          />
          <Route
            path="/regulator"
            element={<RoleRoute allowedRoles={['regulator']}><Regulator /></RoleRoute>}
          />
          <Route
            path="/investor"
            element={<RoleRoute allowedRoles={['investor']}><Investor /></RoleRoute>}
          />
          <Route
            path="/operator/sites"
            element={<RoleRoute allowedRoles={['operator', 'admin', 'investor', 'regulator']}><SitesPortfolio /></RoleRoute>}
          />
          <Route
            path="/operator/sites/:siteId"
            element={<RoleRoute allowedRoles={['operator', 'admin', 'investor', 'regulator']}><SiteDetail /></RoleRoute>}
          />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
