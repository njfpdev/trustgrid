import { useEffect, useMemo, useState } from 'react';
import {
  AreaChart, Area, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from 'recharts';
import { useAuth } from '../context/AuthContext';
import { api } from '../api/client';
import Layout from '../components/Layout';
import { Card, KpiCard, ErrorBanner, Skeleton, EmptyState } from '../components/ui';
import { IconWallet, IconBolt, IconTrendUp, IconSparkles, IconInbox } from '../components/icons';

function pct(a, b) {
  if (!b) return null;
  return Math.round(((a - b) / b) * 1000) / 10;
}

export default function Household() {
  const { siteId } = useAuth();
  const [summary, setSummary] = useState(null);
  const [forecast, setForecast] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!siteId) {
      setError('No site is associated with this account.');
      setLoading(false);
      return;
    }
    Promise.all([
      api.getUsageSummary(siteId).then(setSummary).catch((err) => setError(err.message)),
      api.getForecast(siteId).then(setForecast).catch(() => setForecast(null)),
    ]).finally(() => setLoading(false));
  }, [siteId]);

  const analysis = useMemo(() => {
    const series = summary?.usage_series || [];
    if (series.length < 4) return null;
    const half = Math.floor(series.length / 2);
    const recent = series.slice(half);
    const prior = series.slice(0, half);
    const avg = (arr) => arr.reduce((s, d) => s + Number(d.kwh_consumed || 0), 0) / (arr.length || 1);
    const recentAvg = avg(recent);
    const priorAvg = avg(prior);
    const delta = pct(recentAvg, priorAvg);
    const dailyAvg = avg(series);
    return { recentAvg, priorAvg, delta, dailyAvg };
  }, [summary]);

  const combinedChart = useMemo(() => {
    const hist = (summary?.usage_series || []).map((d) => ({ date: d.date, actual: Number(d.kwh_consumed) }));
    const fc = (forecast?.forecast || []).map((d) => ({ date: d.date, forecast: d.yhat, band: [d.yhat_lower, d.yhat_upper] }));
    return [...hist, ...fc];
  }, [summary, forecast]);

  return (
    <Layout title="My site" subtitle="Usage, balance and forecast for your connection">
      <ErrorBanner>{error}</ErrorBanner>

      {loading && (
        <div className="grid grid-kpi" style={{ marginBottom: 24 }}>
          <Skeleton height={94} /><Skeleton height={94} /><Skeleton height={94} />
        </div>
      )}

      {summary && (
        <>
          <div className="grid grid-kpi" style={{ marginBottom: 24 }}>
            <KpiCard
              label="Estimated balance"
              value={`₦${Number(summary.estimated_balance).toLocaleString()}`}
              icon={IconWallet}
              tone="primary"
            />
            <KpiCard
              label="Consumption (30d)"
              value={`${summary.total_consumed_kwh_30d} kWh`}
              icon={IconBolt}
              tone="info"
            />
            {analysis && (
              <KpiCard
                label="Daily average"
                value={`${analysis.dailyAvg.toFixed(1)} kWh`}
                icon={IconTrendUp}
                tone="success"
                delta={analysis.delta}
                deltaLabel="vs earlier period"
              />
            )}
          </div>

          {analysis && (
            <Card
              title="Usage analysis"
              desc={
                analysis.delta > 5
                  ? `Consumption has risen ${analysis.delta}% recently — averaging ${analysis.recentAvg.toFixed(1)} kWh/day, up from ${analysis.priorAvg.toFixed(1)} kWh/day.`
                  : analysis.delta < -5
                  ? `Consumption has fallen ${Math.abs(analysis.delta)}% recently — averaging ${analysis.recentAvg.toFixed(1)} kWh/day, down from ${analysis.priorAvg.toFixed(1)} kWh/day.`
                  : `Usage has been steady, averaging ${analysis.dailyAvg.toFixed(1)} kWh/day over the period shown.`
              }
              style={{ marginBottom: 24 }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: 'var(--color-text-faint)' }}>
                <IconSparkles width={14} height={14} />
                Generated from live meter readings — no manual input.
              </div>
            </Card>
          )}

          <div className="grid grid-2">
            <Card title="Recent usage" desc="Daily kWh consumed, last 30 days">
              <ResponsiveContainer width="100%" height={240}>
                <AreaChart data={(summary.usage_series || []).map((d) => ({ date: d.date, kwh: Number(d.kwh_consumed) }))}>
                  <defs>
                    <linearGradient id="usageFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#eef0f4" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                  <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} width={32} />
                  <Tooltip contentStyle={{ borderRadius: 10, border: '1px solid #e5e7eb', fontSize: 12 }} />
                  <Area type="monotone" dataKey="kwh" stroke="#6366f1" strokeWidth={2} fill="url(#usageFill)" />
                </AreaChart>
              </ResponsiveContainer>
            </Card>

            <Card
              title="7-day forecast"
              desc={forecast ? `Method: ${forecast.method?.replace(/_/g, ' ')}` : 'Projected demand'}
            >
              {forecast?.forecast?.length ? (
                <ResponsiveContainer width="100%" height={240}>
                  <LineChart data={forecast.forecast}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#eef0f4" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                    <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} width={32} />
                    <Tooltip contentStyle={{ borderRadius: 10, border: '1px solid #e5e7eb', fontSize: 12 }} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Line type="monotone" dataKey="yhat_upper" name="Upper bound" stroke="#c7d2fe" strokeWidth={1} dot={false} />
                    <Line type="monotone" dataKey="yhat" name="Forecast" stroke="#4f46e5" strokeWidth={2.5} dot={false} />
                    <Line type="monotone" dataKey="yhat_lower" name="Lower bound" stroke="#c7d2fe" strokeWidth={1} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <EmptyState icon={IconInbox} title="Not enough history yet" desc="Forecasts appear once enough daily readings have been recorded for this site." />
              )}
            </Card>
          </div>
        </>
      )}
    </Layout>
  );
}
