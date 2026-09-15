const express = require('express');
const { authenticate, requireRole } = require('../middleware/auth');

// Phase 6: per-site multi-dashboard technical detail + cross-site portfolio
// analytics. Read-only - every value here is either a stored configuration
// row (pv_configs/battery_configs/equipment_assets), a genuine simulated
// telemetry reading already persisted by the ingestion pipeline, or a
// straightforward aggregation/derivation over those (clearly a calculation,
// not an AI/ML output - the AI service's own endpoints are ai.routes.js).
const DASHBOARD_ROLES = ['operator', 'investor', 'regulator', 'admin'];

function deriveAssetStatus(latest) {
  // A simple, disclosed RULE (not a model) that lets the Equipment/Asset
  // dashboard show a live status without a second round-trip per asset:
  // the most recent reading's fault/grid/voltage/frequency flags decide
  // whether an asset reads operational, warning, or fault right now.
  if (!latest) return { pv_array: 'offline', inverter: 'offline', battery_bank: 'offline', smart_meter: 'offline' };
  const fault = latest.fault_type;
  const gridDown = latest.grid_available === false;
  return {
    pv_array: fault && fault.startsWith('voltage') ? 'warning' : (fault === 'equipment_fault' ? 'fault' : 'operational'),
    inverter: fault === 'equipment_fault' ? 'fault' : (fault && fault.startsWith('frequency') ? 'warning' : 'operational'),
    battery_bank: Number(latest.soc_pct) <= 22 ? 'warning' : 'operational',
    smart_meter: 'operational',
    transformer_or_grid_link: gridDown ? 'offline' : 'operational',
  };
}

function siteDetailRoutes({ pool, sitesModel, readingsModel, pvConfigsModel, batteryConfigsModel, equipmentAssetsModel }) {
  const router = express.Router();

  router.get('/sites/:siteId/technical-profile', authenticate, requireRole(...DASHBOARD_ROLES), async (req, res, next) => {
    try {
      const { siteId } = req.params;
      const site = await sitesModel.get(siteId);
      if (!site) return res.status(404).json({ error: 'Site not found' });
      const latest = await readingsModel.latestForSite(siteId);
      const battery = await batteryConfigsModel.get(siteId);
      const pv = await pvConfigsModel.get(siteId);

      // True instantaneous power (kW), sent by the simulator alongside the
      // per-tick energy fields (migration 003). Falls back to the older
      // energy-as-proxy approximation only for rows written before that
      // migration, so historical data does not simply disappear.
      const genKw = latest ? (latest.generation_kw != null ? Number(latest.generation_kw) : Number(latest.kwh_produced)) : null;
      const loadKw = latest ? (latest.load_kw != null ? Number(latest.load_kw) : Number(latest.kwh_consumed)) : null;
      const gridAvailable = latest ? latest.grid_available !== false : true;
      const renewablePct = genKw != null && loadKw != null && (genKw + loadKw) > 0
        ? Math.round((genKw / (genKw + (gridAvailable ? 0 : loadKw))) * 100)
        : null;

      return res.json({
        site_id: site.site_id,
        name: site.name,
        location: site.location,
        commissioning_date: site.commissioning_date,
        installed_capacity_kw: Number(site.capacity_kw),
        operational_status: latest ? (latest.fault_type ? 'warning' : 'online') : 'no_data',
        last_telemetry_ts: latest ? latest.ts : null,
        current_generation_kw_proxy: genKw,
        current_load_kw_proxy: loadKw,
        battery_soc_pct: latest ? Number(latest.soc_pct) : null,
        battery_power_kw: latest ? Number(latest.battery_power_kw) : null,
        grid_available: gridAvailable,
        voltage_v: latest ? Number(latest.voltage_v) : null,
        frequency_hz: latest ? Number(latest.frequency_hz) : null,
        active_fault: latest ? latest.fault_type : null,
        renewable_pct_estimate: renewablePct,
        battery_capacity_kwh: battery ? Number(battery.rated_capacity_kwh) : null,
        pv_capacity_kw: pv ? Number(pv.total_capacity_kw) : Number(site.capacity_kw),
      });
    } catch (err) { return next(err); }
  });

  router.get('/sites/:siteId/pv-config', authenticate, requireRole(...DASHBOARD_ROLES), async (req, res, next) => {
    try {
      const { siteId } = req.params;
      const cfg = await pvConfigsModel.get(siteId);
      if (!cfg) return res.status(404).json({ error: 'No PV configuration recorded for this site' });
      const latest = await readingsModel.latestForSite(siteId);
      return res.json({
        config: cfg,
        live: latest ? {
          irradiance_wm2: Number(latest.irradiance_wm2),
          panel_temp_c: Number(latest.panel_temp_c),
          ambient_temp_c: Number(latest.ambient_temp_c),
          estimated_generation_kw_proxy: latest.generation_kw != null ? Number(latest.generation_kw) : Number(latest.kwh_produced),
          performance_ratio: latest.irradiance_wm2 && Number(latest.irradiance_wm2) > 50
            ? Math.min(1.1, (latest.generation_kw != null ? Number(latest.generation_kw) : Number(latest.kwh_produced)) / (Number(cfg.total_capacity_kw) * (Number(latest.irradiance_wm2) / 1000)))
            : null,
          ts: latest.ts,
        } : null,
      });
    } catch (err) { return next(err); }
  });

  router.get('/sites/:siteId/battery', authenticate, requireRole(...DASHBOARD_ROLES), async (req, res, next) => {
    try {
      const { siteId } = req.params;
      const cfg = await batteryConfigsModel.get(siteId);
      if (!cfg) return res.status(404).json({ error: 'No battery configuration recorded for this site' });
      const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const history = await readingsModel.listForSite(siteId, { since, limit: 2000 });
      const series = history.map((r) => ({
        ts: r.ts,
        soc_pct: r.soc_pct != null ? Number(r.soc_pct) : null,
        battery_power_kw: r.battery_power_kw != null ? Number(r.battery_power_kw) : null,
        voltage_v: r.voltage_v != null ? Number(r.voltage_v) : null,
        current_a: r.current_a != null ? Number(r.current_a) : null,
      }));
      const latest = history[history.length - 1] || null;
      return res.json({
        config: cfg,
        live: latest ? {
          soc_pct: Number(latest.soc_pct),
          battery_power_kw: Number(latest.battery_power_kw),
          status: latest.battery_power_kw > 0.05 ? 'charging' : (latest.battery_power_kw < -0.05 ? 'discharging' : 'idle'),
          voltage_v: Number(latest.voltage_v),
          current_a: Number(latest.current_a),
          panel_temp_c: Number(latest.panel_temp_c),
          ts: latest.ts,
        } : null,
        series,
      });
    } catch (err) { return next(err); }
  });

  router.get('/sites/:siteId/electrical', authenticate, requireRole(...DASHBOARD_ROLES), async (req, res, next) => {
    try {
      const { siteId } = req.params;
      const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const history = await readingsModel.listForSite(siteId, { since, limit: 2000 });
      const latest = history[history.length - 1] || null;
      const series = history.map((r) => ({
        ts: r.ts,
        voltage_v: r.voltage_v != null ? Number(r.voltage_v) : null,
        current_a: r.current_a != null ? Number(r.current_a) : null,
        frequency_hz: r.frequency_hz != null ? Number(r.frequency_hz) : null,
        power_factor: r.power_factor != null ? Number(r.power_factor) : null,
        active_power_kw: r.load_kw != null ? Number(r.load_kw) : Number(r.kwh_consumed),
        reactive_power_kvar: r.reactive_power_kvar != null ? Number(r.reactive_power_kvar) : null,
        apparent_power_kva: r.apparent_power_kva != null ? Number(r.apparent_power_kva) : null,
      }));
      const phaseImbalancePct = latest && latest.phase_a_current_a
        ? Number((100 * (Math.max(latest.phase_a_current_a, latest.phase_b_current_a, latest.phase_c_current_a) -
            Math.min(latest.phase_a_current_a, latest.phase_b_current_a, latest.phase_c_current_a)) /
            (latest.phase_a_current_a || 1)).toFixed(1))
        : null;
      return res.json({
        live: latest ? {
          voltage_v: Number(latest.voltage_v),
          current_a: Number(latest.current_a),
          frequency_hz: Number(latest.frequency_hz),
          power_factor: Number(latest.power_factor),
          active_power_kw: latest.load_kw != null ? Number(latest.load_kw) : Number(latest.kwh_consumed),
          reactive_power_kvar: Number(latest.reactive_power_kvar),
          apparent_power_kva: Number(latest.apparent_power_kva),
          phase_a: { voltage_v: Number(latest.phase_a_voltage_v), current_a: Number(latest.phase_a_current_a) },
          phase_b: { voltage_v: Number(latest.phase_b_voltage_v), current_a: Number(latest.phase_b_current_a) },
          phase_c: { voltage_v: Number(latest.phase_c_voltage_v), current_a: Number(latest.phase_c_current_a) },
          phase_imbalance_pct: phaseImbalancePct,
          ts: latest.ts,
        } : null,
        series,
      });
    } catch (err) { return next(err); }
  });

  router.get('/sites/:siteId/equipment', authenticate, requireRole(...DASHBOARD_ROLES), async (req, res, next) => {
    try {
      const { siteId } = req.params;
      const assets = await equipmentAssetsModel.listForSite(siteId);
      const latest = await readingsModel.latestForSite(siteId);
      const liveStatus = deriveAssetStatus(latest);
      const enriched = assets.map((a) => ({
        ...a,
        live_status: liveStatus[a.asset_type] || a.status,
      }));
      return res.json({ assets: enriched, count: enriched.length });
    } catch (err) { return next(err); }
  });

  router.get('/sites/:siteId/historical', authenticate, requireRole(...DASHBOARD_ROLES), async (req, res, next) => {
    try {
      const { siteId } = req.params;
      const bucket = ['minute', 'hour', 'day', 'week', 'month'].includes(req.query.period) ? req.query.period : 'hour';
      const series = await readingsModel.aggregateForSite(siteId, { bucket, limit: 500 });
      return res.json({ bucket, series });
    } catch (err) { return next(err); }
  });

  // -- Cross-site portfolio analytics (main/expanded dashboard) -----------

  router.get('/portfolio/summary', authenticate, requireRole(...DASHBOARD_ROLES), async (req, res, next) => {
    try {
      const sites = await sitesModel.list();
      const rows = await Promise.all(sites.map(async (s) => ({
        site: s,
        latest: await readingsModel.latestForSite(s.site_id),
      })));

      let online = 0, offline = 0, warning = 0, critical = 0;
      let totalGen = 0, totalLoad = 0, totalCapacity = 0, totalBatteryCap = 0, socSum = 0, socCount = 0;
      for (const { site, latest } of rows) {
        totalCapacity += Number(site.capacity_kw) || 0;
        if (!latest) { offline += 1; continue; }
        const staleMs = Date.now() - new Date(latest.ts).getTime();
        if (staleMs > 5 * 60 * 1000) { offline += 1; continue; }
        if (latest.fault_type === 'equipment_fault' || latest.fault_type === 'grid_unavailable') critical += 1;
        else if (latest.fault_type) warning += 1;
        else online += 1;
        totalGen += Number(latest.generation_kw != null ? latest.generation_kw : latest.kwh_produced) || 0;
        totalLoad += Number(latest.load_kw != null ? latest.load_kw : latest.kwh_consumed) || 0;
        if (latest.soc_pct != null) { socSum += Number(latest.soc_pct); socCount += 1; }
      }
      const battConfigs = await Promise.all(sites.map((s) => batteryConfigsModel.get(s.site_id)));
      totalBatteryCap = battConfigs.reduce((sum, b) => sum + (b ? Number(b.rated_capacity_kwh) : 0), 0);

      return res.json({
        total_sites: sites.length,
        online_sites: online,
        offline_sites: offline,
        sites_with_warnings: warning,
        sites_with_critical_alarms: critical,
        total_installed_pv_capacity_kw: Number(totalCapacity.toFixed(1)),
        total_current_generation_kw_proxy: Number(totalGen.toFixed(2)),
        total_current_load_kw_proxy: Number(totalLoad.toFixed(2)),
        total_battery_capacity_kwh: Number(totalBatteryCap.toFixed(1)),
        average_battery_soc_pct: socCount ? Number((socSum / socCount).toFixed(1)) : null,
        renewable_contribution_pct_estimate: (totalGen + totalLoad) > 0
          ? Number(((totalGen / (totalGen + totalLoad)) * 100).toFixed(1)) : null,
      });
    } catch (err) { return next(err); }
  });

  router.get('/portfolio/comparison', authenticate, requireRole(...DASHBOARD_ROLES), async (req, res, next) => {
    try {
      const sites = await sitesModel.list();
      const equipmentCounts = await equipmentAssetsModel.countBySite();
      const countsBySite = Object.fromEntries(equipmentCounts.map((c) => [c.site_id, c]));
      const rows = await Promise.all(sites.map(async (s) => {
        const latest = await readingsModel.latestForSite(s.site_id);
        const counts = countsBySite[s.site_id];
        return {
          site_id: s.site_id,
          name: s.name,
          capacity_kw: Number(s.capacity_kw),
          generation_kw_proxy: latest ? Number(latest.generation_kw != null ? latest.generation_kw : latest.kwh_produced) : 0,
          consumption_kw_proxy: latest ? Number(latest.load_kw != null ? latest.load_kw : latest.kwh_consumed) : 0,
          grid_import_kw_proxy: latest && latest.grid_available === false ? 0 : (latest ? Math.max(0, Number(latest.load_kw != null ? latest.load_kw : latest.kwh_consumed) - Number(latest.generation_kw != null ? latest.generation_kw : latest.kwh_produced)) : 0),
          soc_pct: latest && latest.soc_pct != null ? Number(latest.soc_pct) : null,
          voltage_v: latest && latest.voltage_v != null ? Number(latest.voltage_v) : null,
          fault_count_active: latest && latest.fault_type ? 1 : 0,
          alarm_count: (counts ? counts.fault_count + counts.warning_count : 0) + (latest && latest.fault_type ? 1 : 0),
          efficiency_estimate_pct: latest && Number(latest.generation_kw != null ? latest.generation_kw : latest.kwh_produced) > 0
            ? Math.min(100, Number(((Number(latest.generation_kw != null ? latest.generation_kw : latest.kwh_produced) / (Number(s.capacity_kw) || 1)) * 100).toFixed(1)))
            : null,
        };
      }));
      return res.json({ sites: rows });
    } catch (err) { return next(err); }
  });

  return router;
}

module.exports = siteDetailRoutes;
