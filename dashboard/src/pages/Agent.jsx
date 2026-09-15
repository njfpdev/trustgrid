import { useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { api } from '../api/client';
import Layout from '../components/Layout';
import { Card, KpiCard, Badge, ErrorBanner, EmptyState } from '../components/ui';
import { IconWallet, IconCreditCard, IconCheck, IconInbox } from '../components/icons';

const CHANNEL_LABEL = {
  agent_cash: 'Cash',
  ussd: 'USSD',
  mobile_money: 'Mobile money',
  bank_transfer: 'Bank transfer',
};

function statusTone(status) {
  if (status === 'completed') return 'success';
  if (status === 'pending') return 'warning';
  if (status === 'failed') return 'danger';
  return 'neutral';
}

export default function Agent() {
  const { siteId, agentId } = useAuth();
  const [form, setForm] = useState({ customerId: '', amount: '', channel: 'agent_cash' });
  const [transactions, setTransactions] = useState([]);
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const payment = await api.submitPayment(siteId, {
        customerId: form.customerId,
        amount: Number(form.amount),
        channel: form.channel,
        agentId,
      });
      setTransactions((prev) => [payment, ...prev].slice(0, 20));
      setForm({ customerId: '', amount: '', channel: form.channel });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const stats = useMemo(() => {
    const total = transactions.reduce((s, t) => s + Number(t.amount || 0), 0);
    const completed = transactions.filter((t) => t.status === 'completed').length;
    return { total, count: transactions.length, completed };
  }, [transactions]);

  return (
    <Layout title="Collections" subtitle="Record customer payments in the field">
      <ErrorBanner>{error}</ErrorBanner>

      <div className="grid grid-kpi" style={{ marginBottom: 24 }}>
        <KpiCard label="Collected (this session)" value={`₦${stats.total.toLocaleString()}`} icon={IconWallet} tone="primary" />
        <KpiCard label="Transactions" value={stats.count} icon={IconCreditCard} tone="info" />
        <KpiCard label="Completed" value={stats.completed} icon={IconCheck} tone="success" />
      </div>

      <div className="grid" style={{ gridTemplateColumns: '320px 1fr' }}>
        <Card title="Record a payment" desc="Logged against your assigned site">
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="field">
              <label className="field-label">Customer ID</label>
              <input
                className="input"
                placeholder="e.g. CUST-1042"
                value={form.customerId}
                onChange={(e) => setForm({ ...form, customerId: e.target.value })}
                required
              />
            </div>
            <div className="field">
              <label className="field-label">Amount (NGN)</label>
              <input
                className="input"
                type="number"
                placeholder="0"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                required
                min="1"
              />
            </div>
            <div className="field">
              <label className="field-label">Channel</label>
              <select
                className="select"
                value={form.channel}
                onChange={(e) => setForm({ ...form, channel: e.target.value })}
              >
                <option value="agent_cash">Cash</option>
                <option value="ussd">USSD</option>
                <option value="mobile_money">Mobile money</option>
                <option value="bank_transfer">Bank transfer</option>
              </select>
            </div>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Recording…' : 'Record payment'}
            </button>
          </form>
        </Card>

        <Card title="Recent transactions" desc="This session only">
          {transactions.length === 0 ? (
            <EmptyState icon={IconInbox} title="No transactions yet" desc="Payments you record will appear here immediately." />
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Customer</th>
                    <th>Amount</th>
                    <th>Channel</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {transactions.map((t) => (
                    <tr key={t.payment_id}>
                      <td className="mono">{t.customer_id}</td>
                      <td className="mono">₦{Number(t.amount).toLocaleString()}</td>
                      <td>{CHANNEL_LABEL[t.channel] || t.channel}</td>
                      <td><Badge tone={statusTone(t.status)}>{t.status}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </Layout>
  );
}
