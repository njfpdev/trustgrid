const express = require('express');

function healthRoutes() {
  const router = express.Router();
  router.get('/health', (req, res) => {
    res.json({ status: 'ok', service: 'trustgrid-api', time: new Date().toISOString() });
  });
  return router;
}

module.exports = healthRoutes;
