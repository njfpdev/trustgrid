import { useEffect, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { api } from '../api/client';
import Layout from '../components/Layout';
import { Card, KpiCard, Badge, ErrorBanner, EmptyState, Skeleton } from '../components/ui';
import {
  IconBuilding, IconAlertTriangle, IconGauge, IconInbox, IconCheck, IconX, IconFileText,
} from '../components/icons';

export default function Operator() {
  const [sites, setSites] = useState([]);
  const [selectedSiteId, setSelectedSiteId] = useState(null);
  const [anomalies, setAnomalies] = useState(null);
  const [risk, setRisk] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.listSites().then((data) => {
      setSites(data);
      if (data.length > 0) setSelectedSiteId(data[0].site_id);
    }).catch((err) => setError(err.message)).finally(() => setLoading(false));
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
  const pendingCount = reviews.filter((r) => r.status === 'draft_pending_human_review').length;

  return (
    <Layout title="Operations overview" subtitle="Fleet health, anomaly detection and revenue risk">
      <ErrorBanner>{error}</ErrorBanner>

      {loading ? (
        <div className="grid grid-kpi" style={{ marginBottom: 24 }}>
          <Skeleton height={94} /><Skeleton height={94} /><Skeleton height={94} /><Skeleton height={94} />
        </div>
      ) : (
        <div className="grid grid-kpi" style={{ marginBottom: 24 }}>
          <KpiCard label="Sites monitored" value={sites.length} icon={IconBuilding} tone="primary" />
          <KpiCard
            label="Anomalies (selected site)"
            value={anomalies?.count ?? '—'}
            icon={IconAlertTriangle}
            tone={anomalies?.count ? 'danger' : 'success'}
          />
          <KpiCard
            label="Revenue risk (selected site)"
            value={risk ? (risk.high_risk ? 'High' : 'Normal') : '—'}
            icon={IconGauge}
            tone={risk?.high_risk ? 'danger' : 'success'}
          />
          <KpiCard label="Pending LLM reviews" value={pendingCount} icon={IconInbox} tone={pendingCount ? 'warning' : 'success'} />
        </div>
      )}

      <Card title={`Sites (${sites.length})`} desc="Capacity by site" style={{ marginBottom: 24 }}>
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={siteChartData}>
            <CartesianGrid strokeDasharray="3 3" stroke="#eef0f4" />
            <XAxis dataKey="name" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
            <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} width={32} />
            <Tooltip contentStyle={{ borderRadius: 10, border: '1px solid #e5e7eb', fontSize: 12 }} />
            <Bar dataKey="capacity_kw" fill="#6366f1" radius={[6, 6, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>

        <div className="field" style={{ marginTop: 16, maxWidth: 280 }}>
          <label className="field-label">Viewing site</label>
          <select
            className="select"
            value={selectedSiteId || ''}
            onChange={(e) => setSelectedSiteId(e.target.value)}
          >
            {sites.map((s) => (
              <option key={s.site_id} value={s.site_id}>{s.name}</option>
            ))}
          </select>
        </div>
      </Card>

      <div className="grid grid-2" style={{ marginBottom: 24 }}>
        <Card title="Anomaly alerts" desc="Rolling z-score deviations in meter readings">
          {anomalies && anomalies.count === 0 && (
            <EmptyState icon={IconCheck} title="No anomalies flagged" desc="Readings for this site are within normal bounds." />
          )}
          {anomalies?.anomalies?.map((a, i) => (
            <div key={i} style={{ border: '1px solid #fecaca', background: 'var(--color-danger-light)', borderRadius: 10, padding: 12, marginBottom: 8, fontSize: 13 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong className="mono">{a.ts}</strong>
                <Badge tone="danger">z = {a.z_score}</Badge>
              </div>
              <div style={{ marginTop: 4 }}>kWh produced: {a.kwh_produced}</div>
              <div className="text-muted">rolling mean {a.rolling_mean} · rolling std {a.rolling_std}</div>
              <div className="text-muted" style={{ marginTop: 4 }}>{a.reason}</div>
            </div>
          ))}
        </Card>

        <Card title="Revenue risk" desc="Live SVM classifier output">
          {risk && (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
                <Badge tone={risk.high_risk ? 'danger' : 'success'}>
                  {risk.high_risk ? 'HIGH RISK' : 'NORMAL'}
                </Badge>
                {risk.risk_probability != null && (
                  <span className="text-muted mono" style={{ fontSize: 13 }}>p = {risk.risk_probability.toFixed(2)}</span>
                )}
                <span className="text-faint" style={{ fontSize: 12 }}>model: {risk.model_used}</span>
              </div>
              <div className="table-wrap">
                <table className="data-table">
                  <tbody>
                    {Object.entries(risk.feature_values || {}).map(([k, v]) => (
                      <tr key={k}>
                        <td className="text-muted" style={{ padding: '8px 4px' }}>{k.replace(/_/g, ' ')}</td>
                        <td className="mono" style={{ padding: '8px 4px', textAlign: 'right' }}>{v}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </Card>
      </div>

      <Card
        title="Pending review queue"
        desc="LLM-drafted content — nothing here has been shown to households, regulators, or investors. Approving is a distinct, logged action; nothing is sent automatically."
      >
        {reviews.length === 0 ? (
          <EmptyState icon={IconFileText} title="Queue is empty" desc="Drafts generated by the LLM reporting pipeline will appear here for human review." />
        ) : (
          reviews.map((r) => (
            <div key={r.review_id} className="card" style={{ marginBottom: 10, boxShadow: 'none' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ fontSize: 13, fontWeight: 600 }}>{r.kind}</span>
                <Badge tone="warning">{r.status.replace(/_/g, ' ')}</Badge>
              </div>
              <pre style={{ fontSize: 12, whiteSpace: 'pre-wrap', background: 'var(--color-surface-alt)', padding: 10, borderRadius: 8, marginBottom: r.status === 'draft_pending_human_review' ? 10 : 0 }}>
                {JSON.stringify(r.payload, null, 2)}
              </pre>
              {r.status === 'draft_pending_human_review' && (
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn btn-primary btn-sm" onClick={() => handleApprove(r.review_id)}>
                    <IconCheck width={14} height={14} /> Approve
                  </button>
                  <button className="btn btn-danger-outline btn-sm" onClick={() => handleReject(r.review_id)}>
                    <IconX width={14} height={14} /> Reject
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </Card>
    </Layout>
  );
}
