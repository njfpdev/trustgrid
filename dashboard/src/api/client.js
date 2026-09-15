// Typed-ish API client. Base URL comes from an env var, never hardcoded, so
// the same build can point at localhost in dev and the real EC2 domain in
// production (see .env.example / VITE_API_BASE_URL).
const BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000';

function getToken() {
  return sessionStorage.getItem('trustgrid_token');
}

async function request(path, { method = 'GET', body, auth = true } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (auth) {
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const isJson = res.headers.get('content-type')?.includes('application/json');
  const data = isJson ? await res.json() : null;
  if (!res.ok) {
    const err = new Error(data?.error || `Request failed: ${res.status}`);
    err.status = res.status;
    err.body = data;
    throw err;
  }
  return data;
}

export const api = {
  login: (email, password) => request('/api/auth/login', { method: 'POST', body: { email, password }, auth: false }),

  listSites: () => request('/api/sites'),
  getForecast: (siteId) => request(`/api/sites/${siteId}/forecast`),
  getUsageSummary: (siteId) => request(`/api/sites/${siteId}/usage-summary`),
  getAnomalies: (siteId) => request(`/api/sites/${siteId}/anomalies`),
  getCarbonReadiness: (siteId) => request(`/api/sites/${siteId}/carbon-readiness`),
  getRevenueRisk: (siteId) => request(`/api/sites/${siteId}/revenue-risk`),
  getAgentSegments: () => request('/api/agents/segments'),
  getQamfReport: () => request('/api/reports/qamf'),

  submitPayment: (siteId, payload) => request(`/api/sites/${siteId}/payments`, { method: 'POST', body: payload }),
  submitReading: (siteId, readings) => request(`/api/sites/${siteId}/readings`, { method: 'POST', body: { readings } }),
  createTicket: (siteId, payload) => request(`/api/sites/${siteId}/tickets`, { method: 'POST', body: payload }),

  listPendingReviews: () => request('/api/reviews'),
  approveReview: (reviewId) => request(`/api/reviews/${reviewId}/approve`, { method: 'POST' }),
  rejectReview: (reviewId) => request(`/api/reviews/${reviewId}/reject`, { method: 'POST' }),

  triggerAudit: (payload) => request('/api/audit/anchor', { method: 'POST', body: payload }),

  // Phase 6: per-site multi-dashboard technical detail + portfolio analytics
  getTechnicalProfile: (siteId) => request(`/api/sites/${siteId}/technical-profile`),
  getPvConfig: (siteId) => request(`/api/sites/${siteId}/pv-config`),
  getBattery: (siteId) => request(`/api/sites/${siteId}/battery`),
  getElectrical: (siteId) => request(`/api/sites/${siteId}/electrical`),
  getEquipment: (siteId) => request(`/api/sites/${siteId}/equipment`),
  getHistorical: (siteId, period = 'hour') => request(`/api/sites/${siteId}/historical?period=${period}`),
  getPortfolioSummary: () => request('/api/portfolio/summary'),
  getPortfolioComparison: () => request('/api/portfolio/comparison'),
};

export { getToken };
