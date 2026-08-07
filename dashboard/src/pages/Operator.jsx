import { useEffect, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { api } from '../api/client';
import NavBar from '../components/NavBar';

export default function Operator() {
  const [sites, setSites] = useState([]);
  const [selectedSiteId, setSelectedSiteId] = useState(null);
  const [anomalies, setAnomalies] = useState(null);
  const [risk, setRisk] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [error, setError] = useState(null);

  useEffect(() => {
    api.listSites().then((data) => {
      setSites(data);
      if (data.length > 0) setSelectedSiteId(data[0].site_id);
    }).catch((err) => setError(err.message));
    refreshReviews();
  }, []);

  useEffect(() => {
    if (!selectedSiteId) return;
    api.getAnomalies(selectedSiteId).then(setAnomalies).catch((err) => setError(err.message));
    api.getRevenueRisk(selectedSiteId).then(setRisk).catch((err) => setError(err.message));
  }, [selectedSiteId]);

  function refreshReviews() {
    api.listPendingReviews().then(setReviews).catch((err) => setError(err.message));
  }

  async function handleApprove(reviewId) {
    await api.approveReview(reviewId);
    refreshReviews();
  }

  async function handleReject(reviewId) {
    await api.rejectReview(reviewId);
    refreshReviews();
  }

  const siteChartData = sites.map((s) => ({ name: s.name, capacity_kw: Number(s.capacity_kw) }));

  return (
    <div style={{ fontFamily: 'sans-serif' }}>
      <NavBar title="Operator" />
      <div style={{ padding: '0 24px' }}>
        {error && <p style={{ color: '#b00020' }}>{error}</p>}

        <h3>Sites ({sites.length})</h3>
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={siteChartData}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="name" tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} />
            <Tooltip />
            <Bar dataKey="capacity_kw" fill="#2563eb" />
          </BarChart>
        </ResponsiveContainer>

        <select
          value={selectedSiteId || ''}
          onChange={(e) => setSelectedSiteId(e.target.value)}
          style={{ padding: 8, margin: '16px 0' }}
        >
          {sites.map((s) => (
            <option key={s.site_id} value={s.site_id}>{s.name}</option>
          ))}
        </select>

        <div style={{ display: 'flex', gap: 40 }}>
          <div style={{ flex: 1 }}>
            <h4>Anomaly alerts</h4>
            {anomalies && anomalies.count === 0 && <p style={{ color: '#666', fontSize: 14 }}>No anomalies flagged.</p>}
            {anomalies?.anomalies?.map((a, i) => (
              <div key={i} style={{ border: '1px solid #fca5a5', borderRadius: 6, padding: 10, marginBottom: 8, fontSize: 13 }}>
                <div><strong>{a.ts}</strong></div>
                <div>kWh produced: {a.kwh_produced} | z-score: {a.z_score}</div>
                <div>rolling mean: {a.rolling_mean} | rolling std: {a.rolling_std}</div>
                <div style={{ color: '#666' }}>{a.reason}</div>
              </div>
            ))}
          </div>

          <div style={{ flex: 1 }}>
            <h4>Revenue risk</h4>
            {risk && (
              <div style={{ border: '1px solid #eee', borderRadius: 6, padding: 12, fontSize: 13 }}>
                <div><strong>{risk.high_risk ? 'HIGH RISK' : 'Normal'}</strong>
                  {risk.risk_probability != null && ` (p=${risk.risk_probability.toFixed(2)})`}
                </div>
                <div style={{ marginTop: 6, color: '#666' }}>Model: {risk.model_used}</div>
                <table style={{ marginTop: 8, fontSize: 12 }}>
                  <tbody>
                    {Object.entries(risk.feature_values || {}).map(([k, v]) => (
                      <tr key={k}><td style={{ paddingRight: 8, color: '#666' }}>{k}</td><td>{v}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        <h3 style={{ marginTop: 32 }}>Pending review queue (LLM drafts)</h3>
        <p style={{ color: '#666', fontSize: 13 }}>
          Nothing here has been shown to households, regulators, or investors. Approving is a
          distinct, logged action - nothing is sent automatically.
        </p>
        {reviews.length === 0 && <p style={{ color: '#666', fontSize: 14 }}>Queue is empty.</p>}
        {reviews.map((r) => (
          <div key={r.review_id} style={{ border: '1px solid #eee', borderRadius: 6, padding: 12, marginBottom: 10 }}>
            <div style={{ fontSize: 13, color: '#666' }}>{r.kind} · {r.status}</div>
            <pre style={{ fontSize: 12, whiteSpace: 'pre-wrap', background: '#fafafa', padding: 8 }}>
              {JSON.stringify(r.payload, null, 2)}
            </pre>
            {r.status === 'draft_pending_human_review' && (
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={() => handleApprove(r.review_id)} style={{ padding: '6px 12px' }}>Approve</button>
                <button onClick={() => handleReject(r.review_id)} style={{ padding: '6px 12px' }}>Reject</button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
