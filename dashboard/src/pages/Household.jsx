import { useEffect, useState } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { useAuth } from '../context/AuthContext';
import { api } from '../api/client';
import NavBar from '../components/NavBar';

export default function Household() {
  const { siteId } = useAuth();
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!siteId) {
      setError('No site is associated with this account.');
      return;
    }
    api.getUsageSummary(siteId).then(setSummary).catch((err) => setError(err.message));
  }, [siteId]);

  return (
    <div style={{ fontFamily: 'sans-serif' }}>
      <NavBar title="Household" />
      <div style={{ padding: '0 24px' }}>
        {error && <p style={{ color: '#b00020' }}>{error}</p>}
        {summary && (
          <>
            <div style={{ display: 'flex', gap: 24, marginBottom: 32 }}>
              <div style={{ border: '1px solid #eee', borderRadius: 8, padding: 16, minWidth: 200 }}>
                <div style={{ fontSize: 13, color: '#666' }}>Estimated balance</div>
                <div style={{ fontSize: 28, fontWeight: 600 }}>₦{summary.estimated_balance}</div>
              </div>
              <div style={{ border: '1px solid #eee', borderRadius: 8, padding: 16, minWidth: 200 }}>
                <div style={{ fontSize: 13, color: '#666' }}>Consumption (30 days)</div>
                <div style={{ fontSize: 28, fontWeight: 600 }}>{summary.total_consumed_kwh_30d} kWh</div>
              </div>
            </div>
            <h3>Recent usage</h3>
            <ResponsiveContainer width="100%" height={280}>
              <LineChart data={summary.usage_series}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Line type="monotone" dataKey="kwh_consumed" stroke="#2563eb" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </>
        )}
      </div>
    </div>
  );
}
