const axios = require('axios');
const env = require('../config/env');

const client = axios.create({ baseURL: env.aiServiceBaseUrl, timeout: 10000 });

module.exports = {
  forecast: (payload) => client.post('/forecast', payload).then((r) => r.data),
  anomalies: (payload) => client.post('/anomalies', payload).then((r) => r.data),
  carbonReadiness: (payload) => client.post('/carbon-readiness', payload).then((r) => r.data),
  revenueRisk: (payload) => client.post('/revenue-risk', payload).then((r) => r.data),
  agentSegments: (payload) => client.post('/agent-segments', payload).then((r) => r.data),
  dailyMonitor: () => client.post('/daily-monitor').then((r) => r.data),
};
