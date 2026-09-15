import { useEffect, useMemo, useState } from 'react';
import {
  PieChart, Pie, Cell, Tooltip, Legend, ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid,
} from 'recharts';
import { api } from '../api/client';
import Layout from '../components/Layout';
import { Card, KpiCard, Badge, ErrorBanner, EmptyState, Skeleton } from '../components/ui';
import { IconBuilding, IconAlertTriangle, IconLeaf, IconUsers, IconInbox } from '../components/icons';

const RISK_COLORS = ['#ef4444', '#10b981'];
const CLUSTER_TONES = ['primary', 'warning', 'info', 'success'];

export default function Investor() {
  const [sites, setSites] = useState([]);
  const [riskBySite, setRiskBySite] = useState([]);
  const [carbonBySite, setCarbonBySite] = useState([]);
  const [segments, setSegments] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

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
    }).catch((err) => setError(err.message)).finally(() => setLoading(false));

    api.getAgentSegments().then(setSegments).catch(() => {});
  }, []);

  const highRiskCount = riskBySite.filter((r) => r.high_risk).length;
  const riskPieData = [
    { name: 'High risk', value: highRiskCount },
    { name: 'Normal', value: Math.max(0, riskBySite.length - highRiskCount) },
  ];

  const avgCarbon = carbonBySite.length
    ? Math.round(carbonBySite.reduce((s, c) => s + Number(c.score || 0), 0) / carbonBySite.length)
    : null;

  const clusterSummary = useMemo(() => {
    if (!segments?.agents?.length) return [];
    const byCluster = {};
    for (const a of segments.agents) {
      const key = a.cluster;
      if (!byCluster[key]) byCluster[key] = { cluster: key, count: 0, agents: [] };
      byCluster[key].count += 1;
      byCluster[key].agents.push(a);
    }
    return Object.values(byCluster).sort((a, b) => a.cluster - b.cluster);
  }, [segments]);

  return (
    <Layout title="Portfolio" subtitle="Risk, carbon-readiness and agent performance across the network">
      <ErrorBanner>{error}</ErrorBanner>

      {loading ? (
        <div className="grid grid-kpi" style={{ marginBottom: 24 }}>
          <Skeleton height={94} /><Skeleton height={94} /><Skeleton height={94} /><Skeleton height={94} />
        </div>
      ) : (
        <div className="grid grid-kpi" style={{ marginBottom: 24 }}>
          <KpiCard label="Sites in portfolio" value={sites.length} icon={IconBuilding} tone="primary" />
          <KpiCard
            label="High-risk sites"
            value={highRiskCount}
            icon={IconAlertTriangle}
            tone={highRiskCount > 0 ? 'danger' : 'success'}
            delta={riskBySite.length ? `${Math.round((highRiskCount / riskBySite.length) * 100)}%` : null}
            deltaLabel="of portfolio"
          />
          <KpiCard
            label="Avg. carbon-readiness"
            value={avgCarbon != null ? `${avgCarbon}%` : '—'}
            icon={IconLeaf}
            tone="success"
          />
          <KpiCard label="Active agents" value={segments?.agents?.length ?? '—'} icon={IconUsers} tone="info" />
        </div>
      )}

      <div className="grid grid-2" style={{ marginBottom: 24 }}>
        <Card title="Portfolio revenue-risk" desc={`Across ${sites.length} site${sites.length === 1 ? '' : 's'}`}>
          {riskBySite.length === 0 ? (
            <EmptyState icon={IconInbox} title="No risk data yet" />
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <PieChart>
                <Pie data={riskPieData} dataKey="value" nameKey="name" innerRadius={54} outerRadius={82} paddingAngle={2}>
                  {riskPieData.map((_, i) => <Cell key={i} fill={RISK_COLORS[i % RISK_COLORS.length]} />)}
                </Pie>
                <Tooltip contentStyle={{ borderRadius: 10, border: '1px solid #e5e7eb', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          )}
        </Card>

        <Card title="Carbon-readiness by site" desc="Composite score, 0-100">
          {carbonBySite.length === 0 ? (
            <EmptyState icon={IconInbox} title="No carbon-readiness data yet" />
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={carbonBySite} layout="vertical" margin={{ left: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#eef0f4" horizontal={false} />
                <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} width={110} />
                <Tooltip contentStyle={{ borderRadius: 10, border: '1px solid #e5e7eb', fontSize: 12 }} />
                <Bar dataKey="score" fill="#10b981" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </Card>
      </div>

      <Card
        title="Agent segment breakdown"
        desc={segments ? `k-means clustering across ${segments.count} agent${segments.count === 1 ? '' : 's'} · silhouette ${clusterSummary[0]?.agents?.[0]?.model_silhouette_score?.toFixed?.(2) ?? '—'}` : undefined}
      >
        {!segments?.agents?.length ? (
          <EmptyState icon={IconUsers} title="No agent segment data available" />
        ) : (
          <>
            <div className="grid grid-kpi" style={{ marginBottom: 18 }}>
              {clusterSummary.map((c, i) => (
                <KpiCard
                  key={c.cluster}
                  label={`Segment ${c.cluster}`}
                  value={c.count}
                  icon={IconUsers}
                  tone={CLUSTER_TONES[i % CLUSTER_TONES.length]}
                  deltaLabel="agents"
                />
              ))}
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Agent</th>
                    <th>Segment</th>
                    <th>Txns/week</th>
                    <th>Reversal rate</th>
                    <th>Avg top-up</th>
                  </tr>
                </thead>
                <tbody>
                  {segments.agents.map((a) => (
                    <tr key={a.agent_id}>
                      <td className="mono">{a.agent_id?.slice(0, 8)}</td>
                      <td><Badge tone={CLUSTER_TONES[a.cluster % CLUSTER_TONES.length]}>Segment {a.cluster}</Badge></td>
                      <td className="mono">{a.feature_values?.txn_per_week}</td>
                      <td className="mono">{(Number(a.feature_values?.reversal_rate || 0) * 100).toFixed(1)}%</td>
                      <td className="mono">₦{Number(a.feature_values?.avg_topup_ngn || 0).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>
    </Layout>
  );
}
