import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  IconBolt, IconCreditCard, IconGauge, IconShield, IconTrendUp, IconBuilding, IconLogOut, IconBroadcast,
} from './icons';

const SIMULATOR_URL = import.meta.env.VITE_SIMULATOR_URL || 'http://localhost:8090/ui/';
const SIMULATOR_VISIBLE_ROLES = new Set(['operator', 'admin']);
const SITES_VISIBLE_ROLES = new Set(['operator', 'admin', 'investor', 'regulator']);

const ROLE_META = {
  household: { label: 'Household', icon: IconBolt, section: 'My site' },
  agent: { label: 'Field Agent', icon: IconCreditCard, section: 'Collections' },
  operator: { label: 'Operator', icon: IconGauge, section: 'Operations' },
  regulator: { label: 'Regulator', icon: IconShield, section: 'Compliance' },
  investor: { label: 'Investor', icon: IconTrendUp, section: 'Portfolio' },
  admin: { label: 'Admin', icon: IconGauge, section: 'Operations' },
};

function initials(str) {
  if (!str) return '?';
  return str.slice(0, 2).toUpperCase();
}

export default function Layout({ title, subtitle, actions, children }) {
  const { role, siteId, agentId, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const meta = ROLE_META[role] || { label: role, icon: IconGauge, section: 'Overview' };
  const RoleIcon = meta.icon;

  const idLine = agentId ? `Agent ${agentId.slice(0, 8)}` : siteId ? `Site ${siteId.slice(0, 8)}` : 'TrustGrid network';

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <div className="sidebar-brand-mark">TG</div>
          <span className="sidebar-brand-text">TrustGrid</span>
        </div>

        <div className="sidebar-nav">
          <div className="sidebar-section-label">{meta.section}</div>
          <div
            className={`sidebar-link ${!location.pathname.startsWith('/operator/sites') ? 'active' : ''}`}
            style={{ cursor: 'pointer' }}
            onClick={() => navigate(`/${role === 'admin' ? 'operator' : role}`)}
          >
            <RoleIcon width={16} height={16} />
            <span>Overview</span>
          </div>

          {SITES_VISIBLE_ROLES.has(role) && (
            <div
              className={`sidebar-link ${location.pathname.startsWith('/operator/sites') ? 'active' : ''}`}
              style={{ cursor: 'pointer' }}
              onClick={() => navigate('/operator/sites')}
            >
              <IconBuilding width={16} height={16} />
              <span>Sites (multi-dashboard)</span>
            </div>
          )}

          {SIMULATOR_VISIBLE_ROLES.has(role) && (
            <>
              <div className="sidebar-section-label" style={{ marginTop: 18 }}>Demo tools</div>
              <a
                className="sidebar-link"
                href={SIMULATOR_URL}
                target="_blank"
                rel="noopener noreferrer"
                title="Opens the Live Mini-Grid Site Simulator's control panel in a new tab"
              >
                <IconBroadcast width={16} height={16} />
                <span>Live Site Simulator</span>
              </a>
            </>
          )}
        </div>

        <div className="sidebar-spacer" />

        <div className="sidebar-status">
          <span className="status-dot" />
          <span>All systems operational</span>
        </div>

        <div className="sidebar-user">
          <div className="sidebar-avatar">{initials(meta.label)}</div>
          <div className="sidebar-user-info">
            <div className="sidebar-user-role">{meta.label}</div>
            <div className="sidebar-user-sub" title={idLine}>{idLine}</div>
          </div>
          <button
            className="sidebar-logout"
            title="Log out"
            onClick={() => { logout(); navigate('/login'); }}
          >
            <IconLogOut width={16} height={16} />
          </button>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div>
            <div className="topbar-title">{title}</div>
            {subtitle && <div className="topbar-subtitle">{subtitle}</div>}
          </div>
          {actions && <div style={{ display: 'flex', gap: 10 }}>{actions}</div>}
        </header>
        <main className="content">{children}</main>
      </div>
    </div>
  );
}
