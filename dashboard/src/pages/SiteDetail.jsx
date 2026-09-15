import { useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from 'recharts';
import { api } from '../api/client';
import Layout from '../components/Layout';
import { Card, KpiCard, Badge, ErrorBanner, EmptyState, Skeleton } from '../components/ui';
import {
  IconBuilding, IconBolt, IconBattery, IconSun, IconBroadcast, IconSparkles, IconAlertTriangle,
  IconClock, IconSettings, IconGauge, IconThermometer, IconLeaf, IconInbox,
} from '../components/icons';

const AXIS = { tick: { fontSize: 11 }, tickLine: false, axisLine: false };
const GRID_STROKE = '#eef0f4';
const TOOLTIP_STYLE = { borderRadius: 10, border: '1px solid #e5e7eb', fontSize: 12 };

function fmtTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

const TABS = [
  { key: 'overview', label: 'Site Overview', icon: IconBuilding },
  { key: 'pv', label: 'Solar / PV', icon: IconSun },
  { key: 'battery', label: 'Battery / BESS', icon: IconBattery },
  { key: 'electrical', label: 'Metering / Electrical', icon: IconBroadcast },
  { key: 'equipment', label: 'Equipment / Assets', icon: IconSettings },
  { key: 'ai', label: 'AI Analytics', icon: IconSparkles },
  { key: 'alarms', label: 'Alarms / Faults', icon: IconAlertTriangle },
  { key: 'historical', label: 'Historical / Trend', icon: IconClock },
];

export default function SiteDetail() {
  const { siteId } = useParams();
  const navigate = useNavigate();
  const [tab, setTab] = useState('overview');
  const [profile, setProfile] = useState(null);
  const [pv, setPv] = useState(null);
  const [battery, setBattery] = useState(null);
  const [electrical, setElectrical] = useState(null);
  const [equipment, setEquipment] = useState(null);
  const [anomalies, setAnomalies] = useState(null);
  const [forecast, setForecast] = useState(null);
  const [risk, setRisk] = useState(null);
  const [historical, setHistorical] = useState(null);
  const [historyPeriod, setHistoryPeriod] = useState('hour');
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      api.getTechnicalProfile(siteId),
      api.getPvConfig(siteId).catch(() => null),
      api.getBattery(siteId).catch(() => null),
      api.getElectrical(siteId).catch(() => null),
      api.getEquipment(siteId).catch(() => null),
      api.getAnomalies(siteId).catch(() => null),
      api.getForecast(siteId).catch(() => null),
      api.getRevenueRisk(siteId).catch(() => null),
    ]).then(([p, pvc, batt, elec, equip, anom, fc, rr]) => {
      setProfile(p); setPv(pvc); setBattery(batt); setElectrical(elec);
      setEquipment(equip); setAnomalies(anom); setForecast(fc); setRisk(rr);
    }).catch((err) => setError(err.message)).finally(() => setLoading(false));
  }, [siteId]);

  useEffect(() => {
    api.getHistorical(siteId, historyPeriod).then(setHistorical).catch((err) => setError(err.message));
  }, [siteId, historyPeriod]);

  const socSeries = useMemo(() => (battery?.series || []).map((r) => ({ t: fmtTime(r.ts), soc: r.soc_pct, power: r.battery_power_kw })), [battery]);
  const elecSeries = useMemo(() => (electrical?.series || []).map((r) => ({
    t: fmtTime(r.ts), voltage: r.voltage_v, current: r.current_a, frequency: r.frequency_hz, pf: r.power_factor,
  })), [electrical]);
  const histSeries = useMemo(() => (historical?.series || []).map((r) => ({
    t: fmtTime(r.bucket_ts), generation: Number(r.kwh_produced), consumption: Number(r.kwh_consumed),
    soc: r.avg_soc_pct != null ? Number(r.avg_soc_pct) : null,
  })), [historical]);

  if (loading) {
    return (
      <Layout title="Loading site…" subtitle={siteId}>
        <div className="grid grid-kpi"><Skeleton height={94} /><Skeleton height={94} /><Skeleton height={94} /><Skeleton height={94} /></div>
      </Layout>
    );
  }

  if (!profile) {
    return (
      <Layout title="Site not found" subtitle={siteId}>
        <ErrorBanner>{error || 'Could not load this site.'}</ErrorBanner>
      </Layout>
    );
  }

  return (
    <Layout
      title={profile.name}
      subtitle={`${profile.location || ''} · ${profile.installed_capacity_kw} kW installed · ${profile.operational_status.toUpperCase()}`}
      actions={<button className="btn btn-outline btn-sm" onClick={() => navigate('/operator/sites')}>← All sites</button>}
    >
      <ErrorBanner>{error}</ErrorBanner>

      <div className="tab-strip" style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 20, borderBottom: '1px solid var(--color-border)', paddingBottom: 4 }}>
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`btn btn-sm ${active ? 'btn-primary' : 'btn-ghost'}`}
              style={{ display: 'flex', alignItems: 'center', gap: 6 }}
            >
              <Icon width={14} height={14} /> {t.label}
            </button>
          );
        })}
      </div>

      {tab === 'overview' && <OverviewTab profile={profile} pv={pv} battery={battery} />}
      {tab === 'pv' && <PvTab pv={pv} />}
      {tab === 'battery' && <BatteryTab battery={battery} socSeries={socSeries} />}
      {tab === 'electrical' && <ElectricalTab electrical={electrical} elecSeries={elecSeries} />}
      {tab === 'equipment' && <EquipmentTab equipment={equipment} />}
      {tab === 'ai' && <AiTab anomalies={anomalies} forecast={forecast} risk={risk} />}
      {tab === 'alarms' && <AlarmsTab profile={profile} equipment={equipment} anomalies={anomalies} />}
      {tab === 'historical' && (
        <HistoricalTab
          histSeries={histSeries}
          period={historyPeriod}
          onPeriodChange={setHistoryPeriod}
        />
      )}
    </Layout>
  );
}

// ---------------------------------------------------------------------------

function OverviewTab({ profile, pv, battery }) {
  return (
    <>
      <div className="grid grid-kpi" style={{ marginBottom: 24 }}>
        <KpiCard label="Installed capacity" value={`${profile.installed_capacity_kw} kW`} icon={IconBolt} tone="primary" />
        <KpiCard label="Generation (instantaneous)" value={profile.current_generation_kw_proxy != null ? profile.current_generation_kw_proxy.toFixed(2) : '—'} icon={IconSun} tone="success" />
        <KpiCard label="Load (instantaneous)" value={profile.current_load_kw_proxy != null ? profile.current_load_kw_proxy.toFixed(2) : '—'} icon={IconGauge} tone="info" />
        <KpiCard label="Battery SOC" value={profile.battery_soc_pct != null ? `${profile.battery_soc_pct}%` : '—'} icon={IconBattery} tone="primary" />
        <KpiCard label="Grid status" value={profile.grid_available ? 'Available' : 'Unavailable'} icon={IconBroadcast} tone={profile.grid_available ? 'success' : 'danger'} />
        <KpiCard label="Renewable % (est.)" value={profile.renewable_pct_estimate != null ? `${profile.renewable_pct_estimate}%` : '—'} icon={IconLeaf} tone="success" />
        <KpiCard label="Active fault" value={profile.active_fault || 'None'} icon={IconAlertTriangle} tone={profile.active_fault ? 'danger' : 'success'} />
        <KpiCard label="Last telemetry" value={profile.last_telemetry_ts ? fmtTime(profile.last_telemetry_ts) : '—'} icon={IconClock} tone="neutral" />
      </div>

      <Card title="Site technical profile" style={{ marginBottom: 24 }}>
        <div className="table-wrap">
          <table className="data-table">
            <tbody>
              <tr><td className="text-muted">Site ID</td><td className="mono">{profile.site_id}</td></tr>
              <tr><td className="text-muted">Location</td><td>{profile.location}</td></tr>
              <tr><td className="text-muted">Commissioning date</td><td>{profile.commissioning_date}</td></tr>
              <tr><td className="text-muted">PV capacity</td><td className="mono">{profile.pv_capacity_kw} kW</td></tr>
              <tr><td className="text-muted">Battery capacity</td><td className="mono">{profile.battery_capacity_kwh ?? '—'} kWh</td></tr>
              <tr><td className="text-muted">Voltage</td><td className="mono">{profile.voltage_v != null ? `${profile.voltage_v.toFixed(1)} V` : '—'}</td></tr>
              <tr><td className="text-muted">Frequency</td><td className="mono">{profile.frequency_hz != null ? `${profile.frequency_hz.toFixed(2)} Hz` : '—'}</td></tr>
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Energy flow (current snapshot)" desc="Solar PV → Inverter → AC Bus → Load; Grid ↔ AC Bus; Battery ↔ PCS/Inverter ↔ AC Bus">
        <EnergyFlowDiagram profile={profile} pv={pv} battery={battery} />
      </Card>
    </>
  );
}

function EnergyFlowDiagram({ profile, battery }) {
  const gen = profile.current_generation_kw_proxy ?? 0;
  const load = profile.current_load_kw_proxy ?? 0;
  const soc = profile.battery_soc_pct;
  const battPower = battery?.live?.battery_power_kw ?? 0;
  const gridFlag = profile.grid_available;
  const nodeStyle = (tone) => ({
    padding: '10px 14px', borderRadius: 10, fontSize: 12, fontWeight: 600, textAlign: 'center', minWidth: 110,
    background: tone === 'success' ? 'var(--color-success-light)' : tone === 'info' ? 'var(--color-info-light)' : tone === 'warning' ? 'var(--color-warning-light)' : 'var(--color-surface-alt)',
    color: tone === 'success' ? 'var(--color-success)' : tone === 'info' ? 'var(--color-info)' : tone === 'warning' ? 'var(--color-warning)' : 'var(--color-text)',
    border: '1px solid var(--color-border)',
  });
  const arrow = <span style={{ color: 'var(--color-text-faint)', fontSize: 18, padding: '0 6px' }}>→</span>;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 4 }}>
        <div style={nodeStyle('success')}>Solar PV<br /><span className="mono">{gen.toFixed(2)} kW</span></div>
        {arrow}
        <div style={nodeStyle('neutral')}>Inverter</div>
        {arrow}
        <div style={nodeStyle('info')}>AC Bus</div>
        {arrow}
        <div style={nodeStyle('info')}>Load<br /><span className="mono">{load.toFixed(2)} kW</span></div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 4 }}>
        <div style={nodeStyle(gridFlag ? 'success' : 'warning')}>Grid {gridFlag ? '(available)' : '(unavailable)'}</div>
        <span style={{ color: 'var(--color-text-faint)', fontSize: 18, padding: '0 6px' }}>↔</span>
        <div style={nodeStyle('neutral')}>Meter</div>
        <span style={{ color: 'var(--color-text-faint)', fontSize: 18, padding: '0 6px' }}>↔</span>
        <div style={nodeStyle('info')}>AC Bus</div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 4 }}>
        <div style={nodeStyle('primary')}>
          Battery {soc != null ? `(${soc}% SOC)` : ''}<br />
          <span className="mono">{battPower >= 0 ? 'charging' : 'discharging'} {Math.abs(battPower).toFixed(2)} kW</span>
        </div>
        <span style={{ color: 'var(--color-text-faint)', fontSize: 18, padding: '0 6px' }}>↔</span>
        <div style={nodeStyle('neutral')}>PCS / Inverter</div>
        <span style={{ color: 'var(--color-text-faint)', fontSize: 18, padding: '0 6px' }}>↔</span>
        <div style={nodeStyle('info')}>AC Bus</div>
      </div>
      <div className="text-faint" style={{ fontSize: 12 }}>
        Flow values reflect the site's most recent simulated tick and update on refresh; direction/emphasis shown here is illustrative of the architecture, not a live-animated flow.
      </div>
    </div>
  );
}

function PvTab({ pv }) {
  if (!pv) return <EmptyState icon={IconSun} title="No PV configuration recorded" desc="This site has no pv_configs row yet." />;
  const c = pv.config;
  const live = pv.live;
  return (
    <>
      <div className="grid grid-kpi" style={{ marginBottom: 24 }}>
        <KpiCard label="Installed capacity" value={`${c.total_capacity_kw} kW`} icon={IconBolt} tone="primary" />
        <KpiCard label="Irradiance" value={live ? `${live.irradiance_wm2?.toFixed(0)} W/m²` : '—'} icon={IconSun} tone="warning" />
        <KpiCard label="Panel temperature" value={live ? `${live.panel_temp_c?.toFixed(1)}°C` : '—'} icon={IconThermometer} tone="danger" />
        <KpiCard label="Performance ratio" value={live?.performance_ratio != null ? live.performance_ratio.toFixed(2) : '—'} icon={IconGauge} tone="success" />
      </div>
      <div className="alert" style={{ marginBottom: 16, fontSize: 12 }}>{c.notes}</div>
      <Card title="PV array configuration">
        <div className="table-wrap">
          <table className="data-table">
            <tbody>
              <tr><td className="text-muted">Panel manufacturer / model</td><td>{c.panel_manufacturer} — {c.panel_model}</td></tr>
              <tr><td className="text-muted">Rated power per panel</td><td className="mono">{c.panel_rated_power_w} W</td></tr>
              <tr><td className="text-muted">Panel count</td><td className="mono">{c.panel_count}</td></tr>
              <tr><td className="text-muted">Array configuration</td><td className="mono">{c.strings} strings × {c.modules_per_string} modules/string</td></tr>
              <tr><td className="text-muted">Voc / Isc</td><td className="mono">{c.voc_v} V / {c.isc_a} A</td></tr>
              <tr><td className="text-muted">Vmp / Imp</td><td className="mono">{c.vmp_v} V / {c.imp_a} A</td></tr>
              <tr><td className="text-muted">Array DC voltage</td><td className="mono">{c.array_dc_voltage_v} V</td></tr>
              <tr><td className="text-muted">Inverter</td><td>{c.inverter_manufacturer} — {c.inverter_model}</td></tr>
              <tr><td className="text-muted">Inverter rated power</td><td className="mono">{c.inverter_rated_kw} kW</td></tr>
              <tr><td className="text-muted">Inverter efficiency</td><td className="mono">{c.inverter_efficiency_pct}%</td></tr>
              <tr><td className="text-muted">Estimated generation (live)</td><td className="mono">{live ? `${live.estimated_generation_kw_proxy?.toFixed(2)} kW` : '—'}</td></tr>
              <tr><td className="text-muted">Ambient temperature (live)</td><td className="mono">{live ? `${live.ambient_temp_c?.toFixed(1)} °C` : '—'}</td></tr>
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

function BatteryTab({ battery, socSeries }) {
  if (!battery) return <EmptyState icon={IconBattery} title="No battery configuration recorded" desc="This site has no battery_configs row yet." />;
  const c = battery.config;
  const live = battery.live;
  return (
    <>
      <div className="grid grid-kpi" style={{ marginBottom: 24 }}>
        <KpiCard label="State of charge" value={live ? `${live.soc_pct}%` : '—'} icon={IconBattery} tone="primary" />
        <KpiCard label="Status" value={live ? live.status : '—'} icon={IconGauge} tone={live?.status === 'charging' ? 'success' : live?.status === 'discharging' ? 'warning' : 'neutral'} />
        <KpiCard label="Battery power" value={live ? `${live.battery_power_kw?.toFixed(2)} kW` : '—'} icon={IconBolt} tone="info" />
        <KpiCard label="Rated capacity" value={`${c.rated_capacity_kwh} kWh`} icon={IconBattery} tone="neutral" />
      </div>
      <div className="alert" style={{ marginBottom: 16, fontSize: 12 }}>{c.notes}</div>
      <div className="grid grid-2" style={{ marginBottom: 24 }}>
        <Card title="State of charge over time (last 24h)">
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={socSeries}>
              <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} />
              <XAxis dataKey="t" {...AXIS} />
              <YAxis {...AXIS} width={36} domain={[0, 100]} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Line type="monotone" dataKey="soc" name="SOC %" stroke="#02C39A" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </Card>
        <Card title="Battery power (charge/discharge) over time">
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={socSeries}>
              <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} />
              <XAxis dataKey="t" {...AXIS} />
              <YAxis {...AXIS} width={36} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Line type="monotone" dataKey="power" name="kW (+ charge / − discharge)" stroke="#028090" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </Card>
      </div>
      <Card title="Battery configuration">
        <div className="table-wrap">
          <table className="data-table">
            <tbody>
              <tr><td className="text-muted">Technology</td><td>{c.technology}</td></tr>
              <tr><td className="text-muted">Usable capacity</td><td className="mono">{c.usable_capacity_kwh} kWh</td></tr>
              <tr><td className="text-muted">Nominal voltage</td><td className="mono">{c.nominal_voltage_v} V</td></tr>
              <tr><td className="text-muted">Max charge / discharge rate</td><td className="mono">{c.max_charge_rate_kw} kW / {c.max_discharge_rate_kw} kW</td></tr>
              <tr><td className="text-muted">Min / max SOC threshold</td><td className="mono">{c.min_soc_pct}% / {c.max_soc_pct}%</td></tr>
              <tr><td className="text-muted">Cycle count</td><td className="mono">{c.cycle_count}</td></tr>
              <tr><td className="text-muted">Voltage (live)</td><td className="mono">{live ? `${live.voltage_v?.toFixed(1)} V` : '—'}</td></tr>
              <tr><td className="text-muted">Current (live)</td><td className="mono">{live ? `${live.current_a?.toFixed(2)} A` : '—'}</td></tr>
              <tr><td className="text-muted">Battery temperature (proxy: panel temp)</td><td className="mono">{live ? `${live.panel_temp_c?.toFixed(1)} °C` : '—'}</td></tr>
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

function ElectricalTab({ electrical, elecSeries }) {
  if (!electrical?.live) return <EmptyState icon={IconBroadcast} title="No electrical telemetry yet" desc="This site has not transmitted a reading with electrical fields yet." />;
  const l = electrical.live;
  return (
    <>
      <div className="grid grid-kpi" style={{ marginBottom: 24 }}>
        <KpiCard label="Voltage" value={`${l.voltage_v?.toFixed(1)} V`} icon={IconBolt} tone="primary" />
        <KpiCard label="Current" value={`${l.current_a?.toFixed(2)} A`} icon={IconBroadcast} tone="info" />
        <KpiCard label="Frequency" value={`${l.frequency_hz?.toFixed(2)} Hz`} icon={IconGauge} tone="neutral" />
        <KpiCard label="Power factor" value={l.power_factor?.toFixed(2)} icon={IconGauge} tone="neutral" />
        <KpiCard label="Active power" value={`${l.active_power_kw?.toFixed(2)} kW`} icon={IconBolt} tone="success" />
        <KpiCard label="Reactive power" value={`${l.reactive_power_kvar?.toFixed(2)} kVAr`} icon={IconBolt} tone="info" />
        <KpiCard label="Apparent power" value={`${l.apparent_power_kva?.toFixed(2)} kVA`} icon={IconBolt} tone="info" />
        <KpiCard label="Phase imbalance" value={l.phase_imbalance_pct != null ? `${l.phase_imbalance_pct}%` : 'single-phase'} icon={IconAlertTriangle} tone={l.phase_imbalance_pct > 10 ? 'warning' : 'success'} />
      </div>

      {l.phase_a?.voltage_v > 0 && (
        <Card title="Three-phase detail" style={{ marginBottom: 24 }}>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Phase</th><th>Voltage</th><th>Current</th></tr></thead>
              <tbody>
                <tr><td>A</td><td className="mono">{l.phase_a.voltage_v.toFixed(1)} V</td><td className="mono">{l.phase_a.current_a.toFixed(2)} A</td></tr>
                <tr><td>B</td><td className="mono">{l.phase_b.voltage_v.toFixed(1)} V</td><td className="mono">{l.phase_b.current_a.toFixed(2)} A</td></tr>
                <tr><td>C</td><td className="mono">{l.phase_c.voltage_v.toFixed(1)} V</td><td className="mono">{l.phase_c.current_a.toFixed(2)} A</td></tr>
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <div className="grid grid-2">
        <Card title="Voltage trend (last 24h)">
          <ResponsiveContainer width="100%" height={200}>
            <LineChart data={elecSeries}>
              <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} />
              <XAxis dataKey="t" {...AXIS} />
              <YAxis {...AXIS} width={36} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Line type="monotone" dataKey="voltage" stroke="#F9A826" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </Card>
        <Card title="Current trend (last 24h)">
          <ResponsiveContainer width="100%" height={200}>
            <LineChart data={elecSeries}>
              <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} />
              <XAxis dataKey="t" {...AXIS} />
              <YAxis {...AXIS} width={36} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Line type="monotone" dataKey="current" stroke="#028090" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </Card>
        <Card title="Frequency trend (last 24h)">
          <ResponsiveContainer width="100%" height={200}>
            <LineChart data={elecSeries}>
              <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} />
              <XAxis dataKey="t" {...AXIS} />
              <YAxis {...AXIS} width={36} domain={[48, 52]} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Line type="monotone" dataKey="frequency" stroke="#E1483F" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </Card>
        <Card title="Power factor trend (last 24h)">
          <ResponsiveContainer width="100%" height={200}>
            <LineChart data={elecSeries}>
              <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} />
              <XAxis dataKey="t" {...AXIS} />
              <YAxis {...AXIS} width={36} domain={[0.5, 1]} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Line type="monotone" dataKey="pf" stroke="#02C39A" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </Card>
      </div>
    </>
  );
}

function EquipmentTab({ equipment }) {
  if (!equipment || equipment.count === 0) return <EmptyState icon={IconSettings} title="No equipment recorded" desc="This site has no equipment_assets rows yet." />;
  const toneFor = (status) => (status === 'operational' ? 'success' : status === 'warning' ? 'warning' : status === 'fault' ? 'danger' : 'neutral');
  return (
    <Card title={`Equipment / asset inventory (${equipment.count})`} desc="live_status is derived from the most recent telemetry reading's fault/voltage/frequency/grid flags — a disclosed rule, not an AI prediction">
      <div className="table-wrap">
        <table className="data-table">
          <thead><tr><th>Asset</th><th>Type</th><th>Rating</th><th>Manufacturer / model</th><th>Recorded status</th><th>Live status</th></tr></thead>
          <tbody>
            {equipment.assets.map((a) => (
              <tr key={a.asset_id}>
                <td style={{ fontWeight: 600 }}>{a.name}</td>
                <td className="text-muted">{a.asset_type.replace(/_/g, ' ')}</td>
                <td className="mono">{a.rating || '—'}</td>
                <td>{a.manufacturer ? `${a.manufacturer}${a.model ? ` — ${a.model}` : ''}` : '—'}</td>
                <td><Badge tone={toneFor(a.status)}>{a.status}</Badge></td>
                <td><Badge tone={toneFor(a.live_status)}>{a.live_status}</Badge></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function AiTab({ anomalies, forecast, risk }) {
  return (
    <div className="grid grid-2">
      <Card title="Anomaly detection" desc="Rolling z-score deviations in meter readings (ai-service/app/models/anomaly.py)">
        {anomalies && anomalies.count === 0 && <EmptyState icon={IconSparkles} title="No anomalies flagged" desc="Readings for this site are within normal bounds." />}
        {anomalies?.anomalies?.map((a, i) => (
          <div key={i} style={{ border: '1px solid #fecaca', background: 'var(--color-danger-light)', borderRadius: 10, padding: 12, marginBottom: 8, fontSize: 13 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <strong className="mono">{a.ts}</strong>
              <Badge tone="danger">z = {a.z_score}</Badge>
            </div>
            <div className="text-muted" style={{ marginTop: 4 }}>{a.reason}</div>
          </div>
        ))}
      </Card>
      <Card title="Demand forecast" desc={forecast ? `Method: ${forecast.method}` : ''}>
        {forecast ? (
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={forecast.forecast}>
              <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} />
              <XAxis dataKey="date" {...AXIS} />
              <YAxis {...AXIS} width={36} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Line type="monotone" dataKey="yhat" name="Predicted" stroke="#028090" strokeWidth={2} dot={false} />
              <Line type="monotone" dataKey="yhat_upper" name="Upper bound" stroke="#02C39A" strokeWidth={1} dot={false} strokeDasharray="4 3" />
              <Line type="monotone" dataKey="yhat_lower" name="Lower bound" stroke="#F9A826" strokeWidth={1} dot={false} strokeDasharray="4 3" />
              <Legend wrapperStyle={{ fontSize: 11 }} />
            </LineChart>
          </ResponsiveContainer>
        ) : <EmptyState icon={IconClock} title="No forecast available" />}
      </Card>
      <Card title="Revenue-risk classification" desc="Live SVM classifier output" style={{ gridColumn: '1 / -1' }}>
        {risk ? (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
              <Badge tone={risk.high_risk ? 'danger' : 'success'}>{risk.high_risk ? 'HIGH RISK' : 'NORMAL'}</Badge>
              {risk.risk_probability != null && <span className="text-muted mono" style={{ fontSize: 13 }}>p = {risk.risk_probability.toFixed(2)}</span>}
              <span className="text-faint" style={{ fontSize: 12 }}>model: {risk.model_used}</span>
            </div>
          </>
        ) : <EmptyState icon={IconGauge} title="No revenue-risk data" />}
      </Card>
    </div>
  );
}

function AlarmsTab({ profile, equipment, anomalies }) {
  const rows = [];
  if (profile.active_fault) rows.push({ source: 'Telemetry', type: profile.active_fault, severity: 'critical', ts: profile.last_telemetry_ts });
  (equipment?.assets || []).forEach((a) => {
    if (a.live_status === 'fault') rows.push({ source: a.name, type: 'Equipment fault', severity: 'critical', ts: profile.last_telemetry_ts });
    else if (a.live_status === 'warning') rows.push({ source: a.name, type: 'Equipment warning', severity: 'warning', ts: profile.last_telemetry_ts });
  });
  (anomalies?.anomalies || []).forEach((a) => rows.push({ source: 'AI anomaly detector', type: `z=${a.z_score}`, severity: 'warning', ts: a.ts }));

  return (
    <Card title={`Active alarms & faults (${rows.length})`}>
      {rows.length === 0 ? (
        <EmptyState icon={IconAlertTriangle} title="No active alarms" desc="This site currently has no faults, equipment warnings, or flagged anomalies." />
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Source</th><th>Type</th><th>Severity</th><th>Time</th></tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td>{r.source}</td>
                  <td className="mono">{r.type}</td>
                  <td><Badge tone={r.severity === 'critical' ? 'danger' : 'warning'}>{r.severity}</Badge></td>
                  <td className="text-muted mono">{r.ts}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function HistoricalTab({ histSeries, period, onPeriodChange }) {
  return (
    <>
      <div className="field" style={{ marginBottom: 16, maxWidth: 220 }}>
        <label className="field-label">Period</label>
        <select className="select" value={period} onChange={(e) => onPeriodChange(e.target.value)}>
          <option value="minute">Realtime (minute)</option>
          <option value="hour">Hourly</option>
          <option value="day">Daily</option>
          <option value="week">Weekly</option>
          <option value="month">Monthly</option>
        </select>
      </div>
      <Card title="Generation vs consumption" style={{ marginBottom: 24 }}>
        <ResponsiveContainer width="100%" height={240}>
          <BarChart data={histSeries}>
            <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} />
            <XAxis dataKey="t" {...AXIS} />
            <YAxis {...AXIS} width={36} />
            <Tooltip contentStyle={TOOLTIP_STYLE} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="generation" name="Generation (kWh)" fill="#00A896" radius={[4, 4, 0, 0]} />
            <Bar dataKey="consumption" name="Consumption (kWh)" fill="#028090" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </Card>
      <Card title="Battery SOC trend">
        <ResponsiveContainer width="100%" height={220}>
          <LineChart data={histSeries}>
            <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} />
            <XAxis dataKey="t" {...AXIS} />
            <YAxis {...AXIS} width={36} domain={[0, 100]} />
            <Tooltip contentStyle={TOOLTIP_STYLE} />
            <Line type="monotone" dataKey="soc" stroke="#02C39A" strokeWidth={2} dot={false} />
          </LineChart>
        </ResponsiveContainer>
      </Card>
    </>
  );
}
