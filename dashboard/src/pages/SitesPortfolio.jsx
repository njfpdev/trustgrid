import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from 'recharts';
import { api } from '../api/client';
import Layout from '../components/Layout';
import { Card, KpiCard, Badge, ErrorBanner, EmptyState, Skeleton } from '../components/ui';
import {
  IconBuilding, IconAlertTriangle, IconBolt, IconBattery, IconLeaf, IconGauge,
  IconChevronRight, IconSparkles, IconInbox,
} from '../components/icons';

const AXIS = { tick: { fontSize: 11 }, tickLine: false, axisLine: false };
const GRID_STROKE = '#eef0f4';
const TOOLTIP_STYLE = { borderRadius: 10, border: '1px solid #e5e7eb', fontSize: 12 };

function statusTone(status) {
  if (status === 'online') return 'success';
  if (status === 'warning') return 'warning';
  if (status === 'no_data' || status === 'offline') return 'neutral';
  return 'danger';
}

/**
 * Cross-site TrustGrid portfolio dashboard: the expanded "main dashboard"
 * (section 10 of the Phase 6 spec) plus the site selector (section 2) that
 * opens into SiteDetail's per-site multi-dashboard view.
 */
export default function SitesPortfolio() {
  const navigate = useNavigate();
  const [summary, setSummary] = useState(null);
  const [comparison, setComparison] = useState([]);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([api.getPortfolioSummary(), api.getPortfolioComparison()])
      .then(([s, c]) => { setSummary(s); setComparison(c.sites); })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  return (
    <Layout title="TrustGrid Multi-Site Portfolio" subtitle="Cross-site analytics across every simulated mini-grid site">
      <ErrorBanner>{error}</ErrorBanner>

      {loading ? (
        <div className="grid grid-kpi" style={{ marginBottom: 24 }}>
          {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} height={94} />)}
        </div>
      ) : summary && (
        <div className="grid grid-kpi" style={{ marginBottom: 24 }}>
          <KpiCard label="Total sites" value={summary.total_sites} icon={IconBuilding} tone="primary" />
          <KpiCard label="Online sites" value={summary.online_sites} icon={IconGauge} tone="success" />
          <KpiCard label="Sites with warnings" value={summary.sites_with_warnings} icon={IconAlertTriangle} tone={summary.sites_with_warnings ? 'warning' : 'success'} />
          <KpiCard label="Critical alarms" value={summary.sites_with_critical_alarms} icon={IconAlertTriangle} tone={summary.sites_with_critical_alarms ? 'danger' : 'success'} />
          <KpiCard label="Installed PV capacity" value={`${summary.total_installed_pv_capacity_kw} kW`} icon={IconBolt} tone="info" />
          <KpiCard label="Battery capacity (fleet)" value={`${summary.total_battery_capacity_kwh} kWh`} icon={IconBattery} tone="info" />
          <KpiCard label="Average battery SOC" value={summary.average_battery_soc_pct != null ? `${summary.average_battery_soc_pct}%` : '—'} icon={IconBattery} tone="primary" />
          <KpiCard label="Renewable contribution (est.)" value={summary.renewable_contribution_pct_estimate != null ? `${summary.renewable_contribution_pct_estimate}%` : '—'} icon={IconLeaf} tone="success" />
        </div>
      )}

      <div className="grid grid-2" style={{ marginBottom: 24 }}>
        <Card title="Generation by site" desc="Instantaneous power at the latest simulated reading">
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={comparison}>
              <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} />
              <XAxis dataKey="name" {...AXIS} interval={0} angle={-20} textAnchor="end" height={60} />
              <YAxis {...AXIS} width={36} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Bar dataKey="generation_kw_proxy" name="Generation" fill="#00A896" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
        <Card title="Consumption by site" desc="Instantaneous power at the latest simulated reading">
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={comparison}>
              <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} />
              <XAxis dataKey="name" {...AXIS} interval={0} angle={-20} textAnchor="end" height={60} />
              <YAxis {...AXIS} width={36} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Bar dataKey="consumption_kw_proxy" name="Consumption" fill="#028090" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
        <Card title="Battery SOC by site" desc="State of charge at last telemetry">
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={comparison}>
              <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} />
              <XAxis dataKey="name" {...AXIS} interval={0} angle={-20} textAnchor="end" height={60} />
              <YAxis {...AXIS} width={36} domain={[0, 100]} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Bar dataKey="soc_pct" name="SOC %" fill="#02C39A" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
        <Card title="Site efficiency comparison" desc="Generation as a percentage of installed capacity (estimate)">
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={comparison}>
              <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} />
              <XAxis dataKey="name" {...AXIS} interval={0} angle={-20} textAnchor="end" height={60} />
              <YAxis {...AXIS} width={36} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Bar dataKey="efficiency_estimate_pct" name="Efficiency %" fill="#5C7A7E" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
      </div>

      <Card title="Grid import (proxy) and alarm count by site" style={{ marginBottom: 24 }}>
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={comparison}>
            <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} />
            <XAxis dataKey="name" {...AXIS} interval={0} angle={-20} textAnchor="end" height={60} />
            <YAxis {...AXIS} width={36} />
            <Tooltip contentStyle={TOOLTIP_STYLE} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="grid_import_kw_proxy" name="Grid import (proxy)" fill="#F9A826" radius={[6, 6, 0, 0]} />
            <Bar dataKey="alarm_count" name="Alarm count" fill="#E1483F" radius={[6, 6, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </Card>

      <Card title={`Sites (${comparison.length})`} desc="Select a site to open its full multi-dashboard technical view">
        {comparison.length === 0 ? (
          <EmptyState icon={IconInbox} title="No sites provisioned" desc="Run the site simulator's provisioning step to populate this portfolio." />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Site</th>
                  <th>Capacity</th>
                  <th>Generation</th>
                  <th>Load</th>
                  <th>Battery SOC</th>
                  <th>Voltage</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {comparison.map((s) => (
                  <tr
                    key={s.site_id}
                    style={{ cursor: 'pointer' }}
                    onClick={() => navigate(`/operator/sites/${s.site_id}`)}
                  >
                    <td style={{ fontWeight: 600 }}>{s.name}</td>
                    <td className="mono">{s.capacity_kw} kW</td>
                    <td className="mono">{s.generation_kw_proxy?.toFixed?.(2) ?? '—'}</td>
                    <td className="mono">{s.consumption_kw_proxy?.toFixed?.(2) ?? '—'}</td>
                    <td className="mono">{s.soc_pct != null ? `${s.soc_pct}%` : '—'}</td>
                    <td className="mono">{s.voltage_v != null ? `${s.voltage_v} V` : '—'}</td>
                    <td>
                      <Badge tone={s.fault_count_active ? 'danger' : 'success'}>
                        {s.fault_count_active ? 'Alert' : 'Normal'}
                      </Badge>
                    </td>
                    <td><IconChevronRight width={16} height={16} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </Layout>
  );
}
