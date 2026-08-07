import { useEffect, useState } from 'react';
import { PieChart, Pie, Cell, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { api } from '../api/client';
import NavBar from '../components/NavBar';

const COLORS = ['#2563eb', '#f59e0b', '#10b981'];

export default function Investor() {
  const [sites, setSites] = useState([]);
  const [riskBySite, setRiskBySite] = useState([]);
  const [carbonBySite, setCarbonBySite] = useState([]);
  const [segments, setSegments] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    api.listSites().then(async (siteList) => {
      setSites(siteList);
      const risks = await Promise.all(
        siteList.map((s) => api.getRevenueRisk(s.site_id).then((r) => ({ name: s.name, ...r })).catch(() => null))
      );
      setRiskBySite(risks.filter(Boolean));

      const carbon = await Promise.all(
        siteList.map((s) => api.getCarbonReadiness(s.site_id).then((c) => ({ name: s.name, ...c })).catch(() => null))
      );
      setCarbonBySite(carbon.filter(Boolean));
    }).catch((err) => setError(err.message));

    api.getAgentSegments().then(setSegments).catch(() => {});
  }, []);

  const highRiskCount = riskBySite.filter((r) => r.high_risk).length;
  const riskPieData = [
    { name: 'High risk', value: highRiskCount },
    { name: 'Normal', value: Math.max(0, riskBySite.length - highRiskCount) },
  ];

  return (
    <div style={{ fontFamily: 'sans-serif' }}>
      <NavBar title="Investor" />
      <div style={{ padding: '0 24px' }}>
        {error && <p style={{ color: '#b00020' }}>{error}</p>}

        <div style={{ display: 'flex', gap: 40, flexWrap: 'wrap' }}>
          <div>
            <h4>Portfolio revenue-risk ({sites.length} sites)</h4>
            <ResponsiveContainer width={280} height={220}>
              <PieChart>
                <Pie data={riskPieData} dataKey="value" nameKey="name" outerRadius={80} label>
                  {riskPieData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div>
            <h4>Carbon-readiness by site</h4>
            <table style={{ fontSize: 13, borderCollapse: 'collapse' }}>
              <thead>
                <tr><th style={{ textAlign: 'left', padding: 6 }}>Site</th><th style={{ padding: 6 }}>Score</th></tr>
              </thead>
              <tbody>
                {carbonBySite.map((c) => (
                  <tr key={c.name} style={{ borderTop: '1px solid #eee' }}>
                    <td style={{ padding: 6 }}>{c.name}</td>
                    <td style={{ padding: 6 }}>{c.score}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <h4 style={{ marginTop: 32 }}>Agent segment breakdown</h4>
        {segments ? (
          <pre style={{ fontSize: 12, background: '#fafafa', padding: 10 }}>{JSON.stringify(segments, null, 2)}</pre>
        ) : (
          <p style={{ color: '#666', fontSize: 14 }}>No agent segment data available.</p>
        )}
      </div>
    </div>
  );
}
