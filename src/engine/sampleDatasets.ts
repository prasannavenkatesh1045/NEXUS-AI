import { DataRow, DatasetMetadata } from '../types/nexus';

export interface SampleDatasetBundle {
  meta: DatasetMetadata;
  columns: string[];
  rows: DataRow[];
}

function createRng(seed: number) {
  let a = seed >>> 0;
  return function next(): number {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normal(rng: () => number, mean = 0, std = 1): number {
  const u1 = Math.max(1e-9, rng());
  const u2 = rng();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return mean + z * std;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round(v: number, digits = 2): number {
  const f = Math.pow(10, digits);
  return Math.round(v * f) / f;
}

function buildRetailDataset(): SampleDatasetBundle {
  const rng = createRng(1042);
  const devices = ['Desktop', 'Mobile', 'Tablet'];
  const regions = ['North America', 'Europe', 'Asia-Pacific', 'Latin America'];
  const tiers = ['Standard', 'Express', 'Priority'];
  const rows: DataRow[] = [];

  for (let i = 0; i < 420; i++) {
    const itemsCount = Math.max(1, Math.round(clamp(normal(rng, 3.6, 1.8), 1, 12)));
    const tenureMonths = Math.round(clamp(rng() * 60 + 1, 1, 60));
    const sessionMin = round(clamp(normal(rng, 8.5 + itemsCount * 1.4, 3.2), 1.2, 35), 1);
    const discountPct = round(clamp(rng() < 0.35 ? 0 : normal(rng, 14, 7), 0, 40), 1);
    const marketingSpend = round(clamp(normal(rng, 18 + itemsCount * 2.5, 6.5), 2, 60), 2);
    const device = devices[Math.floor(rng() * devices.length)];
    const region = regions[Math.floor(rng() * regions.length)];
    const tier = tiers[rng() < 0.55 ? 0 : rng() < 0.8 ? 1 : 2];
    const baseValue =
      38 * itemsCount +
      0.85 * tenureMonths +
      1.9 * sessionMin +
      0.75 * marketingSpend -
      1.4 * discountPct +
      (tier === 'Priority' ? 28 : tier === 'Express' ? 12 : 0) +
      normal(rng, 0, 18);
    let orderValue = round(clamp(baseValue, 15, 780), 2);

    // Inject realistic anomalies
    if (i === 24 || i === 187 || i === 341) {
      orderValue = round(orderValue * 3.4 + 450, 2);
    }

    rows.push({
      order_value_usd: rng() < 0.025 ? null : orderValue,
      items_count: itemsCount,
      discount_pct: rng() < 0.02 ? null : discountPct,
      marketing_attribution_usd: marketingSpend,
      session_duration_min: rng() < 0.02 ? null : sessionMin,
      customer_tenure_months: tenureMonths,
      device_category: device,
      region,
      shipping_tier: tier,
    });
  }
  // Inject 2 realistic duplicate rows for data-cleaning demonstration
  rows.push({ ...rows[10] });
  rows.push({ ...rows[45] });

  return {
    meta: {
      id: 'retail_ecommerce',
      name: 'Retail & E-Commerce Orders',
      domain: 'Retail & E-Commerce',
      description:
        'Synthetic transactional e-commerce dataset modeling order value from basket size, session engagement, discount depth, marketing attribution, and customer tenure.',
      sourceLabel: 'Synthetic Curated Dataset',
      suitableAnalyses: ['Regression', 'EDA', 'Clustering', 'Decision What-If', 'Anomaly Detection'],
      recommendedTarget: 'order_value_usd',
      recommendedTask: 'regression',
      rowCount: rows.length,
      columnCount: 9,
      createdAt: '2026-01-15T00:00:00Z',
    },
    columns: Object.keys(rows[0]),
    rows,
  };
}

function buildChurnDataset(): SampleDatasetBundle {
  const rng = createRng(2089);
  const contracts = ['Month-to-Month', 'One Year', 'Two Year'];
  const payments = ['Credit Card', 'Bank Transfer', 'Digital Wallet', 'Invoice'];
  const rows: DataRow[] = [];

  for (let i = 0; i < 450; i++) {
    const tenure = Math.round(clamp(rng() * 72 + 1, 1, 72));
    const contract = contracts[rng() < 0.5 ? 0 : rng() < 0.78 ? 1 : 2];
    const payment = payments[Math.floor(rng() * payments.length)];
    const monthlyCharge = round(clamp(normal(rng, 72, 24), 19, 149), 2);
    const usageHours = round(clamp(normal(rng, 14 + (contract === 'Two Year' ? 5 : 0), 6.2), 0.5, 42), 1);
    const tickets = Math.max(0, Math.round(clamp(normal(rng, contract === 'Month-to-Month' ? 2.6 : 1.1, 1.5), 0, 10)));
    const satisfaction = round(clamp(normal(rng, 3.6 - tickets * 0.28 + tenure * 0.01, 0.75), 1, 5), 1);
    const autoRenew = contract !== 'Month-to-Month' ? (rng() < 0.85 ? 'Yes' : 'No') : rng() < 0.45 ? 'Yes' : 'No';
    const totalSpend = round(monthlyCharge * tenure * clamp(normal(rng, 1, 0.05), 0.85, 1.15), 2);

    const logit =
      -0.35 -
      0.048 * tenure +
      0.022 * monthlyCharge +
      0.52 * tickets -
      0.08 * usageHours -
      0.58 * satisfaction +
      (contract === 'Month-to-Month' ? 0.95 : contract === 'One Year' ? -0.3 : -0.95) +
      (autoRenew === 'No' ? 0.65 : -0.25);
    const prob = 1 / (1 + Math.exp(-logit));
    const churned = rng() < prob ? 'Churned' : 'Retained';

    rows.push({
      tenure_months: tenure,
      monthly_charge_usd: rng() < 0.02 ? null : monthlyCharge,
      total_spend_usd: totalSpend,
      support_tickets_90d: tickets,
      weekly_usage_hours: rng() < 0.025 ? null : usageHours,
      satisfaction_score: satisfaction,
      contract_type: contract,
      payment_method: payment,
      auto_renew: autoRenew,
      churn_status: churned,
    });
  }
  rows.push({ ...rows[19] });
  rows.push({ ...rows[77] });

  return {
    meta: {
      id: 'customer_churn',
      name: 'Customer Churn & Retention',
      domain: 'Customer Churn',
      description:
        'Synthetic SaaS subscription lifecycle dataset capturing tenure, billing load, support friction, engagement hours, and retention outcomes.',
      sourceLabel: 'Synthetic Curated Dataset',
      suitableAnalyses: ['Classification', 'Explainable AI', 'Clustering', 'Decision What-If'],
      recommendedTarget: 'churn_status',
      recommendedTask: 'classification',
      rowCount: rows.length,
      columnCount: 10,
      createdAt: '2026-01-15T00:00:00Z',
    },
    columns: Object.keys(rows[0]),
    rows,
  };
}

function buildFinancialDataset(): SampleDatasetBundle {
  const rng = createRng(3317);
  const channels = ['POS Chip', 'Online Web', 'Mobile App', 'ATM', 'Contactless'];
  const rows: DataRow[] = [];

  for (let i = 0; i < 480; i++) {
    const isAnomalyInjected = i % 29 === 0 && i > 0;
    const amount = isAnomalyInjected
      ? round(clamp(normal(rng, 2450, 620), 950, 5200), 2)
      : round(clamp(Math.exp(normal(rng, 4.1, 0.85)), 4, 900), 2);
    const accountAge = Math.round(clamp(rng() * 2400 + 15, 15, 2500));
    const tx24h = isAnomalyInjected
      ? Math.round(clamp(normal(rng, 11, 3), 5, 22))
      : Math.max(1, Math.round(clamp(normal(rng, 2.2, 1.3), 1, 7)));
    const distanceKm = isAnomalyInjected
      ? round(clamp(normal(rng, 680, 210), 120, 1800), 1)
      : round(clamp(Math.abs(normal(rng, 12, 18)), 0.1, 95), 1);
    const merchantRisk = round(
      clamp(normal(rng, isAnomalyInjected ? 0.78 : 0.22, 0.14), 0.02, 0.99),
      2
    );
    const hour = isAnomalyInjected
      ? Math.floor(rng() * 5)
      : Math.floor(clamp(normal(rng, 14, 4.2), 0, 23));
    const channel = channels[Math.floor(rng() * channels.length)];
    const cardPresent = channel === 'POS Chip' || channel === 'ATM' || channel === 'Contactless' ? 'Yes' : 'No';

    const riskLogit =
      -3.4 +
      0.0018 * amount +
      0.34 * tx24h +
      0.005 * distanceKm +
      3.1 * merchantRisk +
      (cardPresent === 'No' ? 0.55 : -0.3) -
      0.0005 * accountAge;
    const prob = 1 / (1 + Math.exp(-riskLogit));
    const flagged = isAnomalyInjected || rng() < prob ? 'Flagged' : 'Legitimate';

    rows.push({
      amount_usd: rng() < 0.015 ? null : amount,
      account_age_days: accountAge,
      tx_count_24h: tx24h,
      distance_from_home_km: rng() < 0.02 ? null : distanceKm,
      merchant_risk_index: merchantRisk,
      hour_of_day: hour,
      channel,
      card_present: cardPresent,
      is_flagged: flagged,
    });
  }

  return {
    meta: {
      id: 'financial_transactions',
      name: 'Financial Transactions & Risk',
      domain: 'Financial Transactions',
      description:
        'Synthetic payment monitoring ledger containing velocity metrics, geospatial distance, merchant risk scores, and anomalous high-value events.',
      sourceLabel: 'Synthetic Curated Dataset',
      suitableAnalyses: ['Anomaly Detection', 'Classification', 'Explainable AI', 'EDA'],
      recommendedTarget: 'is_flagged',
      recommendedTask: 'classification',
      rowCount: rows.length,
      columnCount: 9,
      createdAt: '2026-01-15T00:00:00Z',
    },
    columns: Object.keys(rows[0]),
    rows,
  };
}

function buildHealthcareDataset(): SampleDatasetBundle {
  const rng = createRng(4491);
  const rows: DataRow[] = [];

  for (let i = 0; i < 400; i++) {
    const age = Math.round(clamp(normal(rng, 58, 15), 21, 90));
    const bmi = round(clamp(normal(rng, 27.8, 5.2), 17, 46), 1);
    const systolicBp = Math.round(clamp(normal(rng, 118 + (age - 40) * 0.45 + (bmi - 25) * 0.8, 14), 90, 195));
    const cholesterol = Math.round(clamp(normal(rng, 198 + (age - 45) * 0.6, 36), 115, 340));
    const hba1c = round(clamp(normal(rng, 5.7 + (bmi - 26) * 0.08, 0.9), 4.2, 11.4), 2);
    const activityHrs = round(clamp(normal(rng, 3.8 - (age - 50) * 0.03, 2.1), 0, 12), 1);
    const lengthOfStay = Math.max(1, Math.round(clamp(normal(rng, 3.5 + (age - 50) * 0.06, 2.2), 1, 18)));
    const priorVisits = Math.max(0, Math.round(clamp(normal(rng, 1.4 + (hba1c - 5.5) * 0.45, 1.3), 0, 9)));
    const smoker = rng() < 0.24 ? 'Yes' : 'No';

    const logit =
      -3.8 +
      0.025 * age +
      0.04 * bmi +
      0.015 * (systolicBp - 120) +
      0.42 * hba1c +
      0.34 * priorVisits +
      0.16 * lengthOfStay -
      0.18 * activityHrs +
      (smoker === 'Yes' ? 0.55 : 0);
    const readmitted = rng() < 1 / (1 + Math.exp(-logit)) ? 'Readmitted' : 'Not Readmitted';

    rows.push({
      age_years: age,
      bmi: rng() < 0.025 ? null : bmi,
      systolic_bp_mmhg: systolicBp,
      cholesterol_mg_dl: rng() < 0.02 ? null : cholesterol,
      hba1c_pct: hba1c,
      weekly_activity_hrs: activityHrs,
      length_of_stay_days: lengthOfStay,
      prior_visits_12m: priorVisits,
      smoker_status: smoker,
      readmitted_30d: readmitted,
    });
  }

  return {
    meta: {
      id: 'healthcare_research',
      name: 'Clinical Readmission Research',
      domain: 'Healthcare Research',
      description:
        'Synthetic clinical cohort dataset tracking patient vitals, glycemic markers, hospitalization duration, and 30-day readmission outcomes.',
      sourceLabel: 'Synthetic Curated Dataset',
      suitableAnalyses: ['Classification', 'Explainable AI', 'EDA', 'Clustering'],
      recommendedTarget: 'readmitted_30d',
      recommendedTask: 'classification',
      rowCount: rows.length,
      columnCount: 10,
      createdAt: '2026-01-15T00:00:00Z',
    },
    columns: Object.keys(rows[0]),
    rows,
  };
}

function buildAttritionDataset(): SampleDatasetBundle {
  const rng = createRng(5521);
  const depts = ['Engineering', 'Sales', 'Operations', 'Product', 'Customer Success'];
  const rows: DataRow[] = [];

  for (let i = 0; i < 400; i++) {
    const dept = depts[Math.floor(rng() * depts.length)];
    const age = Math.round(clamp(normal(rng, 35, 8.5), 22, 62));
    const yearsAtCo = Math.round(clamp(rng() * Math.min(18, age - 20), 0, 18));
    const monthlyIncome = Math.round(
      clamp(normal(rng, dept === 'Engineering' ? 8600 : 6400 + yearsAtCo * 290, 1850), 2800, 18500)
    );
    const overtimeHrs = Math.max(0, Math.round(clamp(normal(rng, dept === 'Sales' ? 14 : 9, 7.5), 0, 38)));
    const jobSat = Math.round(clamp(normal(rng, 3.3 - overtimeHrs * 0.04, 0.9), 1, 5));
    const workLife = Math.round(clamp(normal(rng, 3.4 - overtimeHrs * 0.05, 0.85), 1, 5));
    const trainings = Math.max(0, Math.round(clamp(normal(rng, 2.5, 1.4), 0, 8)));
    const commuteKm = round(clamp(Math.abs(normal(rng, 14, 10)), 1, 55), 1);

    const logit =
      -0.65 -
      0.00022 * monthlyIncome -
      0.11 * yearsAtCo +
      0.11 * overtimeHrs -
      0.52 * jobSat -
      0.42 * workLife +
      0.028 * commuteKm -
      0.12 * trainings;
    const attrition = rng() < 1 / (1 + Math.exp(-logit)) ? 'Left' : 'Stayed';

    rows.push({
      age,
      monthly_income_usd: rng() < 0.02 ? null : monthlyIncome,
      years_at_company: yearsAtCo,
      monthly_overtime_hrs: overtimeHrs,
      job_satisfaction: jobSat,
      work_life_balance: workLife,
      trainings_last_year: trainings,
      commute_distance_km: rng() < 0.02 ? null : commuteKm,
      department: dept,
      attrition,
    });
  }

  return {
    meta: {
      id: 'employee_attrition',
      name: 'Workforce Attrition Analytics',
      domain: 'Employee Attrition',
      description:
        'Synthetic HR people-analytics dataset capturing compensation, overtime load, commute friction, satisfaction surveys, and turnover.',
      sourceLabel: 'Synthetic Curated Dataset',
      suitableAnalyses: ['Classification', 'Explainable AI', 'Decision What-If', 'Segmentation'],
      recommendedTarget: 'attrition',
      recommendedTask: 'classification',
      rowCount: rows.length,
      columnCount: 10,
      createdAt: '2026-01-15T00:00:00Z',
    },
    columns: Object.keys(rows[0]),
    rows,
  };
}

function buildEnergyDataset(): SampleDatasetBundle {
  const rng = createRng(6712);
  const rows: DataRow[] = [];
  const start = new Date('2025-01-01T00:00:00Z');

  for (let i = 0; i < 365; i++) {
    const d = new Date(start.getTime() + i * 86400000);
    const dateStr = d.toISOString().slice(0, 10);
    const dayOfWeek = d.getUTCDay();
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
    const seasonalWave = Math.sin((2 * Math.PI * i) / 365 - Math.PI / 2);
    const tempC = round(16 + 11 * seasonalWave + normal(rng, 0, 2.8), 1);
    const humidity = round(clamp(normal(rng, 62 - seasonalWave * 10, 11), 20, 96), 1);
    const solar = round(clamp(normal(rng, 420 + seasonalWave * 190, 95), 40, 880), 0);
    const occupancy = round(clamp(normal(rng, isWeekend ? 34 : 82, 9), 15, 100), 1);
    const industrialIndex = round(clamp(normal(rng, isWeekend ? 45 : 78, 12), 20, 110), 1);
    const peakTariff = !isWeekend && (tempC > 25 || tempC < 7) ? 'Peak' : 'Standard';

    const coolingHeatingLoad = Math.abs(tempC - 19.5) * 14.5;
    let kwh =
      420 +
      coolingHeatingLoad +
      3.8 * occupancy +
      2.6 * industrialIndex -
      0.18 * solar +
      0.9 * humidity +
      normal(rng, 0, 24);
    if (i === 94 || i === 240) {
      kwh += 540; // grid spike anomaly
    }

    rows.push({
      date: dateStr,
      outdoor_temp_c: rng() < 0.015 ? null : tempC,
      humidity_pct: humidity,
      solar_irradiance_wm2: solar,
      building_occupancy_pct: rng() < 0.02 ? null : occupancy,
      industrial_load_index: industrialIndex,
      day_type: isWeekend ? 'Weekend' : 'Weekday',
      tariff_window: peakTariff,
      kwh_consumed: round(clamp(kwh, 180, 1950), 1),
    });
  }

  return {
    meta: {
      id: 'energy_consumption',
      name: 'Smart Grid Energy Consumption',
      domain: 'Energy Consumption',
      description:
        '365-day synthetic utility telemetry series modeling daily kWh demand across temperature swings, solar generation, occupancy, and industrial load.',
      sourceLabel: 'Synthetic Curated Dataset',
      suitableAnalyses: ['Regression', 'Trend Analysis', 'Anomaly Detection', 'Decision What-If'],
      recommendedTarget: 'kwh_consumed',
      recommendedTask: 'regression',
      rowCount: rows.length,
      columnCount: 9,
      createdAt: '2026-01-15T00:00:00Z',
    },
    columns: Object.keys(rows[0]),
    rows,
  };
}

function buildWaterDataset(): SampleDatasetBundle {
  const rng = createRng(7823);
  const zones = ['Residential', 'Commercial', 'Mixed Urban', 'Agro-Periurban'];
  const rows: DataRow[] = [];
  const start = new Date('2025-01-01T00:00:00Z');

  for (let i = 0; i < 365; i++) {
    const d = new Date(start.getTime() + i * 86400000);
    const dateStr = d.toISOString().slice(0, 10);
    const seasonalWave = Math.sin((2 * Math.PI * i) / 365 - Math.PI / 2);
    const avgTemp = round(18 + 9.5 * seasonalWave + normal(rng, 0, 2.4), 1);
    const rainfallMm = round(Math.max(0, rng() < 0.65 ? 0 : normal(rng, 9 - seasonalWave * 4, 6)), 1);
    const popIndex = round(clamp(100 + i * 0.03 + normal(rng, 0, 1.5), 95, 115), 1);
    const agroDemand = round(clamp(normal(rng, 32 + seasonalWave * 14 - rainfallMm * 0.7, 6), 5, 68), 1);
    const pipePressure = round(clamp(normal(rng, 58, 4.5), 36, 74), 1);
    const reservoirPct = round(clamp(74 - seasonalWave * 12 + rainfallMm * 0.25 + normal(rng, 0, 3), 28, 98), 1);
    const zone = zones[i % zones.length];

    let megaliters =
      42 +
      0.95 * avgTemp -
      0.48 * rainfallMm +
      0.38 * popIndex +
      0.55 * agroDemand +
      0.22 * pipePressure +
      (zone === 'Mixed Urban' ? 8 : zone === 'Agro-Periurban' ? 11 : 0) +
      normal(rng, 0, 3.6);
    if (i === 132 || i === 299) {
      megaliters += 46; // main break leak spike
    }

    rows.push({
      date: dateStr,
      avg_temp_c: avgTemp,
      rainfall_mm: rng() < 0.02 ? null : rainfallMm,
      population_index: popIndex,
      agricultural_demand_idx: agroDemand,
      pipe_pressure_psi: rng() < 0.02 ? null : pipePressure,
      reservoir_level_pct: reservoirPct,
      supply_zone: zone,
      megaliters_used: round(clamp(megaliters, 25, 220), 2),
    });
  }

  return {
    meta: {
      id: 'water_consumption',
      name: 'Municipal Water Distribution',
      domain: 'Water Consumption',
      description:
        '365-day synthetic municipal water flow dataset capturing weather patterns, agricultural draw, pipe pressure, reservoir storage, and leak anomalies.',
      sourceLabel: 'Synthetic Curated Dataset',
      suitableAnalyses: ['Regression', 'Trend Analysis', 'Anomaly Detection', 'Clustering'],
      recommendedTarget: 'megaliters_used',
      recommendedTask: 'regression',
      rowCount: rows.length,
      columnCount: 9,
      createdAt: '2026-01-15T00:00:00Z',
    },
    columns: Object.keys(rows[0]),
    rows,
  };
}

let cachedSamples: SampleDatasetBundle[] | null = null;

export function getSampleDatasets(): SampleDatasetBundle[] {
  if (!cachedSamples) {
    cachedSamples = [
      buildRetailDataset(),
      buildChurnDataset(),
      buildFinancialDataset(),
      buildHealthcareDataset(),
      buildAttritionDataset(),
      buildEnergyDataset(),
      buildWaterDataset(),
    ];
  }
  return cachedSamples;
}

export function getSampleDatasetById(id: string): SampleDatasetBundle | undefined {
  return getSampleDatasets().find((d) => d.meta.id === id);
}
