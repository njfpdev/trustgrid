import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { api } from '../api/client';
import NavBar from '../components/NavBar';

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

  return (
    <div style={{ fontFamily: 'sans-serif' }}>
      <NavBar title="Agent" />
      <div style={{ padding: '0 24px', display: 'flex', gap: 40 }}>
        <div style={{ minWidth: 280 }}>
          <h3>Record a payment</h3>
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <input
              placeholder="Customer ID"
              value={form.customerId}
              onChange={(e) => setForm({ ...form, customerId: e.target.value })}
              required
              style={{ padding: 8 }}
            />
            <input
              type="number"
              placeholder="Amount (NGN)"
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
              required
              min="1"
              style={{ padding: 8 }}
            />
            <select
              value={form.channel}
              onChange={(e) => setForm({ ...form, channel: e.target.value })}
              style={{ padding: 8 }}
            >
              <option value="agent_cash">Cash</option>
              <option value="ussd">USSD</option>
              <option value="mobile_money">Mobile money</option>
              <option value="bank_transfer">Bank transfer</option>
            </select>
            {error && <div style={{ color: '#b00020', fontSize: 13 }}>{error}</div>}
            <button type="submit" disabled={submitting} style={{ padding: 10, cursor: 'pointer' }}>
              {submitting ? 'Recording...' : 'Record payment'}
            </button>
          </form>
        </div>

        <div style={{ flex: 1 }}>
          <h3>Recent transactions (this session)</h3>
          {transactions.length === 0 && <p style={{ color: '#666', fontSize: 14 }}>No transactions recorded yet.</p>}
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: '1px solid #eee' }}>
                <th style={{ padding: 6 }}>Customer</th>
                <th style={{ padding: 6 }}>Amount</th>
                <th style={{ padding: 6 }}>Channel</th>
                <th style={{ padding: 6 }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {transactions.map((t) => (
                <tr key={t.payment_id} style={{ borderBottom: '1px solid #f5f5f5' }}>
                  <td style={{ padding: 6 }}>{t.customer_id}</td>
                  <td style={{ padding: 6 }}>₦{t.amount}</td>
                  <td style={{ padding: 6 }}>{t.channel}</td>
                  <td style={{ padding: 6 }}>{t.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
