import { useEffect, useState } from 'react';
import { api } from '../api/client';
import Layout from '../components/Layout';
import { Card, KpiCard, ErrorBanner, Skeleton } from '../components/ui';
import {
  IconBuilding, IconAlertTriangle, IconClock, IconCheck, IconWallet, IconDownload,
} from '../components/icons';

export default function Regulator() {
  const [report, setReport] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.getQamfReport().then(setReport).catch((err) => setError(err.message)).finally(() => setLoading(false));
  }, []);

  function handleExport() {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `qamf-report-${report.generated_at}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const completionRate = report && report.completed_payments != null && report.total_sites
    ? Math.round((report.completed_payments / Math.max(1, report.completed_payments + report.open_maintenance_tickets)) * 100)
    : null;

  return (
    <Layout
      title="QAMF compliance report"
      subtitle="Quality Assurance & Monitoring Framework — network-wide"
      actions={
        <button className="btn btn-secondary btn-sm" onClick={handleExport} disabled={!report}>
          <IconDownload width={14} height={14} /> Export JSON
        </button>
      }
    >
      <ErrorBanner>{error}</ErrorBanner>

      {loading && (
        <div className="grid grid-kpi">
          <Skeleton height={94} /><Skeleton height={94} /><Skeleton height={94} />
          <Skeleton height={94} /><Skeleton height={94} /><Skeleton height={94} />
        </div>
      )}

      {report && (
        <>
          <div className="grid grid-kpi" style={{ marginBottom: 24 }}>
            <KpiCard label="Total sites" value={report.total_sites} icon={IconBuilding} tone="primary" />
            <KpiCard
              label="Tamper events (total)"
              value={report.tamper_events_total}
              icon={IconAlertTriangle}
              tone={report.tamper_events_total > 0 ? 'danger' : 'success'}
            />
            <KpiCard
              label="Open maintenance tickets"
              value={report.open_maintenance_tickets}
              icon={IconClock}
              tone={report.open_maintenance_tickets > 0 ? 'warning' : 'success'}
            />
            <KpiCard label="Completed payments" value={report.completed_payments} icon={IconCheck} tone="success" />
            <KpiCard
              label="Completed payments total"
              value={`₦${Number(report.completed_payments_total).toLocaleString()}`}
              icon={IconWallet}
              tone="info"
            />
            <KpiCard label="Report generated" value={new Date(report.generated_at).toLocaleString()} />
          </div>

          <Card
            title="Assessment"
            desc="Automated read of the current network posture, for context only — not a substitute for on-site audit."
          >
            <p style={{ fontSize: 13.5, lineHeight: 1.7, color: 'var(--color-text)' }}>
              The network currently spans <strong>{report.total_sites}</strong> registered site{report.total_sites === 1 ? '' : 's'}
              {report.tamper_events_total > 0
                ? <> with <strong>{report.tamper_events_total}</strong> recorded tamper event{report.tamper_events_total === 1 ? '' : 's'} — flagged for follow-up.</>
                : <> with no recorded tamper events to date.</>}
              {' '}There {report.open_maintenance_tickets === 1 ? 'is' : 'are'} currently{' '}
              <strong>{report.open_maintenance_tickets}</strong> open maintenance ticket{report.open_maintenance_tickets === 1 ? '' : 's'}.
              A total of <strong>{report.completed_payments}</strong> payments have completed successfully,
              representing <strong>₦{Number(report.completed_payments_total).toLocaleString()}</strong> in verified revenue.
            </p>
          </Card>
        </>
      )}
    </Layout>
  );
}
