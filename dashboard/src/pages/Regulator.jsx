import { useEffect, useState } from 'react';
import { api } from '../api/client';
import NavBar from '../components/NavBar';

export default function Regulator() {
  const [report, setReport] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    api.getQamfReport().then(setReport).catch((err) => setError(err.message));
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

  return (
    <div style={{ fontFamily: 'sans-serif' }}>
      <NavBar title="Regulator" />
      <div style={{ padding: '0 24px' }}>
        {error && <p style={{ color: '#b00020' }}>{error}</p>}
        <h3>QAMF Report</h3>
        {report && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16, maxWidth: 700 }}>
              {[
                ['Total sites', report.total_sites],
                ['Tamper events (total)', report.tamper_events_total],
                ['Open maintenance tickets', report.open_maintenance_tickets],
                ['Completed payments', report.completed_payments],
                ['Completed payments total', `₦${report.completed_payments_total}`],
                ['Generated at', new Date(report.generated_at).toLocaleString()],
              ].map(([label, value]) => (
                <div key={label} style={{ border: '1px solid #eee', borderRadius: 8, padding: 14 }}>
                  <div style={{ fontSize: 12, color: '#666' }}>{label}</div>
                  <div style={{ fontSize: 18, fontWeight: 600 }}>{value}</div>
                </div>
              ))}
            </div>
            <button onClick={handleExport} style={{ marginTop: 20, padding: '8px 16px', cursor: 'pointer' }}>
              Export report (JSON)
            </button>
          </>
        )}
      </div>
    </div>
  );
}
