import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function NavBar({ title }) {
  const { role, logout } = useAuth();
  const navigate = useNavigate();

  return (
    <header style={{
      display: 'flex', justifyContent: 'space-between', alignItems: 'center',
      padding: '12px 24px', borderBottom: '1px solid #e2e2e2', marginBottom: 24,
    }}>
      <div>
        <strong>TrustGrid</strong>
        <span style={{ marginLeft: 12, color: '#666' }}>{title}</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span style={{ fontSize: 13, color: '#666', textTransform: 'capitalize' }}>{role}</span>
        <button
          onClick={() => { logout(); navigate('/login'); }}
          style={{ padding: '6px 12px', cursor: 'pointer' }}
        >
          Log out
        </button>
      </div>
    </header>
  );
}
