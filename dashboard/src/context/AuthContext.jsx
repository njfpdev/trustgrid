import { createContext, useContext, useState, useCallback } from 'react';
import { api } from '../api/client';

function decodeClaims(token) {
  try {
    const payload = JSON.parse(atob(token.split('.')[1]));
    return {
      role: payload.role || null,
      siteId: payload.site_id || null,
      customerId: payload.customer_id || null,
      agentId: payload.agent_id || null,
    };
  } catch {
    return { role: null, siteId: null, customerId: null, agentId: null };
  }
}

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const initialToken = sessionStorage.getItem('trustgrid_token');
  const [token, setToken] = useState(initialToken);
  const [claims, setClaims] = useState(() => (initialToken ? decodeClaims(initialToken) : {
    role: null, siteId: null, customerId: null, agentId: null,
  }));

  const login = useCallback(async (email, password) => {
    const { token: newToken } = await api.login(email, password);
    sessionStorage.setItem('trustgrid_token', newToken);
    setToken(newToken);
    const decoded = decodeClaims(newToken);
    setClaims(decoded);
    return decoded.role;
  }, []);

  const logout = useCallback(() => {
    sessionStorage.removeItem('trustgrid_token');
    setToken(null);
    setClaims({ role: null, siteId: null, customerId: null, agentId: null });
  }, []);

  return (
    <AuthContext.Provider value={{ token, ...claims, login, logout, isAuthenticated: Boolean(token) }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
