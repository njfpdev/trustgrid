/**
 * Provisions a small, varied portfolio of sites + meters for the Live
 * Mini-Grid Site Simulator (site_simulator/), then prints a ready-to-use
 * sites.yaml body to stdout so it can be dropped straight into
 * site_simulator/sites.yaml.
 *
 * The simulator is a pure HTTP client of the real ingestion API - it never
 * touches the database directly - so these sites/meters have to exist for
 * real, exactly as if a field team had physically commissioned them. This
 * script is the one-time (or re-runnable) provisioning step that stands in
 * for that commissioning.
 *
 * Usage (from inside the api container or with DATABASE_URL set locally):
 *   node src/db/seedSimulatorSites.js > ../site_simulator/sites.yaml.out
 *
 * Deliberately does NOT touch the demo users created by seed.js, and is
 * safe to re-run - it always creates fresh sites/meters rather than
 * mutating existing ones, so re-running just grows the portfolio (delete
 * old rows manually if you want a clean slate).
 */
const pool = require('./pool');
const sitesModel = require('../models/sites')(pool);
const metersModel = require('../models/meters')(pool);
const pvConfigsModel = require('../models/pvConfigs')(pool);
const batteryConfigsModel = require('../models/batteryConfigs')(pool);
const equipmentAssetsModel = require('../models/equipmentAssets')(pool);

// Representative 440 Wp monocrystalline PERC module electrical
// characteristics. These are TYPICAL/REPRESENTATIVE figures for this panel
// class (cross-checked against several current commercial 440W mono PERC
// datasheets), not a specific verified purchased product for this project -
// labelled as such wherever this config is displayed or reported.
const PANEL_RATED_W = 440;
const PANEL_VOC_V = 49.5;
const PANEL_ISC_A = 11.34;
const PANEL_VMP_V = 41.3;
const PANEL_IMP_A = 10.65;
const MODULES_PER_STRING = 12;

function buildPvConfig(capacityKw) {
  const panelCount = Math.ceil((capacityKw * 1000) / PANEL_RATED_W);
  const strings = Math.max(1, Math.ceil(panelCount / MODULES_PER_STRING));
  const arrayDcVoltage = MODULES_PER_STRING * PANEL_VMP_V;
  const inverterRatedKw = Math.ceil(capacityKw * 1.1 * 10) / 10;
  return {
    panelManufacturer: 'Representative / assumed (not a verified purchased product)',
    panelModel: `Generic 440 Wp Mono PERC (assumed spec, ${panelCount}x)`,
    panelRatedPowerW: PANEL_RATED_W,
    panelCount,
    strings,
    modulesPerString: MODULES_PER_STRING,
    vocV: PANEL_VOC_V,
    iscA: PANEL_ISC_A,
    vmpV: PANEL_VMP_V,
    impA: PANEL_IMP_A,
    arrayDcVoltageV: Math.round(arrayDcVoltage * 10) / 10,
    inverterManufacturer: 'Representative / assumed (not a verified purchased product)',
    inverterModel: `Generic grid-forming hybrid inverter, ${inverterRatedKw}kW (assumed spec)`,
    inverterRatedKw,
    inverterEfficiencyPct: 97.5,
    totalCapacityKw: capacityKw,
    notes: 'Panel and inverter model/manufacturer are representative simulation inputs for this synthetic deployment, not a verified real-world purchase record.',
  };
}

function buildBatteryConfig(batteryCapacityKwh) {
  const usable = Math.round(batteryCapacityKwh * 0.9 * 10) / 10;
  const maxRateKw = Math.round(batteryCapacityKwh * 0.5 * 10) / 10;
  return {
    technology: 'LiFePO4 (Lithium Iron Phosphate) - assumed',
    ratedCapacityKwh: batteryCapacityKwh,
    usableCapacityKwh: usable,
    nominalVoltageV: 48,
    maxChargeRateKw: maxRateKw,
    maxDischargeRateKw: maxRateKw,
    minSocPct: 20,
    maxSocPct: 100,
    cycleCount: 0,
    notes: 'LiFePO4 assumed as a representative technology for this capacity class; not a verified purchased battery model.',
  };
}

async function seedEquipment(site, meter, capacityKw, batteryCapacityKwh) {
  await pvConfigsModel.upsert(site.site_id, buildPvConfig(capacityKw));
  await batteryConfigsModel.upsert(site.site_id, buildBatteryConfig(batteryCapacityKwh));
  const assets = [
    { assetType: 'pv_array', name: `${site.name} PV Array`, rating: `${capacityKw} kWp` },
    { assetType: 'inverter', name: `${site.name} Grid-Forming Inverter`, rating: `${Math.ceil(capacityKw * 1.1)} kW` },
    { assetType: 'battery_bank', name: `${site.name} Battery Bank`, rating: `${batteryCapacityKwh} kWh` },
    { assetType: 'smart_meter', name: `${site.name} Smart Meter`, rating: meter.serial_number, manufacturer: 'NEMSA-certified (per meters.nemsa_certified)' },
    { assetType: 'gateway', name: `${site.name} Communication Gateway`, rating: 'Cellular/GSM uplink' },
    { assetType: 'controller', name: `${site.name} Site Controller`, rating: 'Hybrid charge/inverter controller' },
  ];
  for (const a of assets) {
    // eslint-disable-next-line no-await-in-loop
    await equipmentAssetsModel.create({ siteId: site.site_id, installDate: '2025-01-01', status: 'operational', ...a });
  }
}

// Deliberately varied - not identical clones - per Phase 4 of the build
// spec. "Kaduna North Demo Site" (from seed.js) is left alone; these are
// additional sites purpose-built for the simulator's demo portfolio.
const PORTFOLIO = [
  {
    name: 'Sabon Gari Market Cluster',
    capacityKw: 30,
    baseLoadKw: 10,
    batteryCapacityKwh: 60,
    paymentAvgIntervalMin: 20,
    paymentAvgAmount: 1800,
  },
  {
    name: 'Riverside Fishing Community',
    capacityKw: 8,
    baseLoadKw: 6, // deliberately under-provisioned vs load -> visible battery stress
    batteryCapacityKwh: 15,
    paymentAvgIntervalMin: 35,
    paymentAvgAmount: 900,
  },
  {
    name: 'Tudun Wada Residential Feeder',
    capacityKw: 18,
    baseLoadKw: 7,
    batteryCapacityKwh: 35,
    paymentAvgIntervalMin: 15, // higher payment frequency -> stronger agent/revenue signal
    paymentAvgAmount: 1200,
  },
  {
    name: 'Zango Agro-Processing Hub',
    capacityKw: 40,
    baseLoadKw: 22,
    batteryCapacityKwh: 80,
    paymentAvgIntervalMin: 30,
    paymentAvgAmount: 3500,
  },
  {
    name: 'Unguwar Rimi Primary Health Centre',
    capacityKw: 12,
    baseLoadKw: 4,
    batteryCapacityKwh: 30,
    paymentAvgIntervalMin: 40,
    paymentAvgAmount: 1600,
  },
  {
    name: 'Hayin Banki Cold-Storage Depot',
    capacityKw: 22,
    baseLoadKw: 13,
    batteryCapacityKwh: 45,
    paymentAvgIntervalMin: 25,
    paymentAvgAmount: 2200,
  },
];

function ymlEscape(str) {
  return `"${String(str).replace(/"/g, '\\"')}"`;
}

async function run() {
  const results = [];
  let counter = 1;
  for (const p of PORTFOLIO) {
    // eslint-disable-next-line no-await-in-loop
    const site = await sitesModel.create({
      name: p.name,
      capacityKw: p.capacityKw,
      commissioningDate: '2025-01-01',
      location: `${(9 + Math.random()).toFixed(4)},${(7 + Math.random()).toFixed(4)}`,
    });
    // eslint-disable-next-line no-await-in-loop
    const meter = await metersModel.create({
      siteId: site.site_id,
      serialNumber: `MTR-SIM-${String(counter).padStart(4, '0')}`,
      nemsaCertified: true,
      installDate: '2025-01-01',
    });
    // eslint-disable-next-line no-await-in-loop
    await seedEquipment(site, meter, p.capacityKw, p.batteryCapacityKwh);
    results.push({ site, meter, cfg: p });
    counter += 1;
  }

  const lines = [];
  lines.push('# Auto-generated by api/src/db/seedSimulatorSites.js');
  lines.push('# Do not hand-edit site_id/meter_id - they must match real rows in the');
  lines.push('# TrustGrid database. Re-run the provisioning script to regenerate.');
  lines.push('time_acceleration: 10   # 1 real second = 10 simulated minutes (1 day ~2.4 min)');
  lines.push('sites:');
  for (const r of results) {
    const customerPool = Array.from(
      { length: 8 },
      (_, i) => `CUST-${r.site.site_id.slice(0, 6)}-${i + 1}`
    );
    lines.push(`  - site_id: ${ymlEscape(r.site.site_id)}`);
    lines.push(`    meter_id: ${ymlEscape(r.meter.meter_id)}`);
    lines.push(`    name: ${ymlEscape(r.cfg.name)}`);
    lines.push(`    capacity_kw: ${r.cfg.capacityKw}`);
    lines.push(`    base_load_kw: ${r.cfg.baseLoadKw}`);
    lines.push(`    battery_capacity_kwh: ${r.cfg.batteryCapacityKwh}`);
    lines.push('    min_reserve_pct: 20');
    lines.push('    initial_soc_pct: 55');
    lines.push(`    payment_avg_interval_min: ${r.cfg.paymentAvgIntervalMin}`);
    lines.push(`    payment_avg_amount: ${r.cfg.paymentAvgAmount}`);
    lines.push('    tamper_probability: 0.002');
    lines.push(`    customer_pool: [${customerPool.map(ymlEscape).join(', ')}]`);
  }

  process.stdout.write(lines.join('\n') + '\n');
  await pool.end();
}

run().catch((err) => {
  console.error('seedSimulatorSites failed:', err);
  process.exit(1);
});
