// server.ts
import express from "express";
import fs from "fs";
import path from "path";
import multer from "multer";
import Papa from "papaparse";
import * as XLSX from "@e965/xlsx";
import dotenv from "dotenv";

// src/engine/sampleDatasets.ts
function createRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = a + 1831565813 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function normal(rng, mean = 0, std = 1) {
  const u1 = Math.max(1e-9, rng());
  const u2 = rng();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return mean + z * std;
}
function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}
function round(v, digits = 2) {
  const f = Math.pow(10, digits);
  return Math.round(v * f) / f;
}
function buildRetailDataset() {
  const rng = createRng(1042);
  const devices = ["Desktop", "Mobile", "Tablet"];
  const regions = ["North America", "Europe", "Asia-Pacific", "Latin America"];
  const tiers = ["Standard", "Express", "Priority"];
  const rows = [];
  for (let i = 0; i < 420; i++) {
    const itemsCount = Math.max(1, Math.round(clamp(normal(rng, 3.6, 1.8), 1, 12)));
    const tenureMonths = Math.round(clamp(rng() * 60 + 1, 1, 60));
    const sessionMin = round(clamp(normal(rng, 8.5 + itemsCount * 1.4, 3.2), 1.2, 35), 1);
    const discountPct = round(clamp(rng() < 0.35 ? 0 : normal(rng, 14, 7), 0, 40), 1);
    const marketingSpend = round(clamp(normal(rng, 18 + itemsCount * 2.5, 6.5), 2, 60), 2);
    const device = devices[Math.floor(rng() * devices.length)];
    const region = regions[Math.floor(rng() * regions.length)];
    const tier = tiers[rng() < 0.55 ? 0 : rng() < 0.8 ? 1 : 2];
    const baseValue = 38 * itemsCount + 0.85 * tenureMonths + 1.9 * sessionMin + 0.75 * marketingSpend - 1.4 * discountPct + (tier === "Priority" ? 28 : tier === "Express" ? 12 : 0) + normal(rng, 0, 18);
    let orderValue = round(clamp(baseValue, 15, 780), 2);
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
      shipping_tier: tier
    });
  }
  rows.push({ ...rows[10] });
  rows.push({ ...rows[45] });
  return {
    meta: {
      id: "retail_ecommerce",
      name: "Retail & E-Commerce Orders",
      domain: "Retail & E-Commerce",
      description: "Synthetic transactional e-commerce dataset modeling order value from basket size, session engagement, discount depth, marketing attribution, and customer tenure.",
      sourceLabel: "Synthetic Curated Dataset",
      suitableAnalyses: ["Regression", "EDA", "Clustering", "Decision What-If", "Anomaly Detection"],
      recommendedTarget: "order_value_usd",
      recommendedTask: "regression",
      rowCount: rows.length,
      columnCount: 9,
      createdAt: "2026-01-15T00:00:00Z"
    },
    columns: Object.keys(rows[0]),
    rows
  };
}
function buildChurnDataset() {
  const rng = createRng(2089);
  const contracts = ["Month-to-Month", "One Year", "Two Year"];
  const payments = ["Credit Card", "Bank Transfer", "Digital Wallet", "Invoice"];
  const rows = [];
  for (let i = 0; i < 450; i++) {
    const tenure = Math.round(clamp(rng() * 72 + 1, 1, 72));
    const contract = contracts[rng() < 0.5 ? 0 : rng() < 0.78 ? 1 : 2];
    const payment = payments[Math.floor(rng() * payments.length)];
    const monthlyCharge = round(clamp(normal(rng, 72, 24), 19, 149), 2);
    const usageHours = round(clamp(normal(rng, 14 + (contract === "Two Year" ? 5 : 0), 6.2), 0.5, 42), 1);
    const tickets = Math.max(0, Math.round(clamp(normal(rng, contract === "Month-to-Month" ? 2.6 : 1.1, 1.5), 0, 10)));
    const satisfaction = round(clamp(normal(rng, 3.6 - tickets * 0.28 + tenure * 0.01, 0.75), 1, 5), 1);
    const autoRenew = contract !== "Month-to-Month" ? rng() < 0.85 ? "Yes" : "No" : rng() < 0.45 ? "Yes" : "No";
    const totalSpend = round(monthlyCharge * tenure * clamp(normal(rng, 1, 0.05), 0.85, 1.15), 2);
    const logit = -0.35 - 0.048 * tenure + 0.022 * monthlyCharge + 0.52 * tickets - 0.08 * usageHours - 0.58 * satisfaction + (contract === "Month-to-Month" ? 0.95 : contract === "One Year" ? -0.3 : -0.95) + (autoRenew === "No" ? 0.65 : -0.25);
    const prob = 1 / (1 + Math.exp(-logit));
    const churned = rng() < prob ? "Churned" : "Retained";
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
      churn_status: churned
    });
  }
  rows.push({ ...rows[19] });
  rows.push({ ...rows[77] });
  return {
    meta: {
      id: "customer_churn",
      name: "Customer Churn & Retention",
      domain: "Customer Churn",
      description: "Synthetic SaaS subscription lifecycle dataset capturing tenure, billing load, support friction, engagement hours, and retention outcomes.",
      sourceLabel: "Synthetic Curated Dataset",
      suitableAnalyses: ["Classification", "Explainable AI", "Clustering", "Decision What-If"],
      recommendedTarget: "churn_status",
      recommendedTask: "classification",
      rowCount: rows.length,
      columnCount: 10,
      createdAt: "2026-01-15T00:00:00Z"
    },
    columns: Object.keys(rows[0]),
    rows
  };
}
function buildFinancialDataset() {
  const rng = createRng(3317);
  const channels = ["POS Chip", "Online Web", "Mobile App", "ATM", "Contactless"];
  const rows = [];
  for (let i = 0; i < 480; i++) {
    const isAnomalyInjected = i % 29 === 0 && i > 0;
    const amount = isAnomalyInjected ? round(clamp(normal(rng, 2450, 620), 950, 5200), 2) : round(clamp(Math.exp(normal(rng, 4.1, 0.85)), 4, 900), 2);
    const accountAge = Math.round(clamp(rng() * 2400 + 15, 15, 2500));
    const tx24h = isAnomalyInjected ? Math.round(clamp(normal(rng, 11, 3), 5, 22)) : Math.max(1, Math.round(clamp(normal(rng, 2.2, 1.3), 1, 7)));
    const distanceKm = isAnomalyInjected ? round(clamp(normal(rng, 680, 210), 120, 1800), 1) : round(clamp(Math.abs(normal(rng, 12, 18)), 0.1, 95), 1);
    const merchantRisk = round(
      clamp(normal(rng, isAnomalyInjected ? 0.78 : 0.22, 0.14), 0.02, 0.99),
      2
    );
    const hour = isAnomalyInjected ? Math.floor(rng() * 5) : Math.floor(clamp(normal(rng, 14, 4.2), 0, 23));
    const channel = channels[Math.floor(rng() * channels.length)];
    const cardPresent = channel === "POS Chip" || channel === "ATM" || channel === "Contactless" ? "Yes" : "No";
    const riskLogit = -3.4 + 18e-4 * amount + 0.34 * tx24h + 5e-3 * distanceKm + 3.1 * merchantRisk + (cardPresent === "No" ? 0.55 : -0.3) - 5e-4 * accountAge;
    const prob = 1 / (1 + Math.exp(-riskLogit));
    const flagged = isAnomalyInjected || rng() < prob ? "Flagged" : "Legitimate";
    rows.push({
      amount_usd: rng() < 0.015 ? null : amount,
      account_age_days: accountAge,
      tx_count_24h: tx24h,
      distance_from_home_km: rng() < 0.02 ? null : distanceKm,
      merchant_risk_index: merchantRisk,
      hour_of_day: hour,
      channel,
      card_present: cardPresent,
      is_flagged: flagged
    });
  }
  return {
    meta: {
      id: "financial_transactions",
      name: "Financial Transactions & Risk",
      domain: "Financial Transactions",
      description: "Synthetic payment monitoring ledger containing velocity metrics, geospatial distance, merchant risk scores, and anomalous high-value events.",
      sourceLabel: "Synthetic Curated Dataset",
      suitableAnalyses: ["Anomaly Detection", "Classification", "Explainable AI", "EDA"],
      recommendedTarget: "is_flagged",
      recommendedTask: "classification",
      rowCount: rows.length,
      columnCount: 9,
      createdAt: "2026-01-15T00:00:00Z"
    },
    columns: Object.keys(rows[0]),
    rows
  };
}
function buildHealthcareDataset() {
  const rng = createRng(4491);
  const rows = [];
  for (let i = 0; i < 400; i++) {
    const age = Math.round(clamp(normal(rng, 58, 15), 21, 90));
    const bmi = round(clamp(normal(rng, 27.8, 5.2), 17, 46), 1);
    const systolicBp = Math.round(clamp(normal(rng, 118 + (age - 40) * 0.45 + (bmi - 25) * 0.8, 14), 90, 195));
    const cholesterol = Math.round(clamp(normal(rng, 198 + (age - 45) * 0.6, 36), 115, 340));
    const hba1c = round(clamp(normal(rng, 5.7 + (bmi - 26) * 0.08, 0.9), 4.2, 11.4), 2);
    const activityHrs = round(clamp(normal(rng, 3.8 - (age - 50) * 0.03, 2.1), 0, 12), 1);
    const lengthOfStay = Math.max(1, Math.round(clamp(normal(rng, 3.5 + (age - 50) * 0.06, 2.2), 1, 18)));
    const priorVisits = Math.max(0, Math.round(clamp(normal(rng, 1.4 + (hba1c - 5.5) * 0.45, 1.3), 0, 9)));
    const smoker = rng() < 0.24 ? "Yes" : "No";
    const logit = -3.8 + 0.025 * age + 0.04 * bmi + 0.015 * (systolicBp - 120) + 0.42 * hba1c + 0.34 * priorVisits + 0.16 * lengthOfStay - 0.18 * activityHrs + (smoker === "Yes" ? 0.55 : 0);
    const readmitted = rng() < 1 / (1 + Math.exp(-logit)) ? "Readmitted" : "Not Readmitted";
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
      readmitted_30d: readmitted
    });
  }
  return {
    meta: {
      id: "healthcare_research",
      name: "Clinical Readmission Research",
      domain: "Healthcare Research",
      description: "Synthetic clinical cohort dataset tracking patient vitals, glycemic markers, hospitalization duration, and 30-day readmission outcomes.",
      sourceLabel: "Synthetic Curated Dataset",
      suitableAnalyses: ["Classification", "Explainable AI", "EDA", "Clustering"],
      recommendedTarget: "readmitted_30d",
      recommendedTask: "classification",
      rowCount: rows.length,
      columnCount: 10,
      createdAt: "2026-01-15T00:00:00Z"
    },
    columns: Object.keys(rows[0]),
    rows
  };
}
function buildAttritionDataset() {
  const rng = createRng(5521);
  const depts = ["Engineering", "Sales", "Operations", "Product", "Customer Success"];
  const rows = [];
  for (let i = 0; i < 400; i++) {
    const dept = depts[Math.floor(rng() * depts.length)];
    const age = Math.round(clamp(normal(rng, 35, 8.5), 22, 62));
    const yearsAtCo = Math.round(clamp(rng() * Math.min(18, age - 20), 0, 18));
    const monthlyIncome = Math.round(
      clamp(normal(rng, dept === "Engineering" ? 8600 : 6400 + yearsAtCo * 290, 1850), 2800, 18500)
    );
    const overtimeHrs = Math.max(0, Math.round(clamp(normal(rng, dept === "Sales" ? 14 : 9, 7.5), 0, 38)));
    const jobSat = Math.round(clamp(normal(rng, 3.3 - overtimeHrs * 0.04, 0.9), 1, 5));
    const workLife = Math.round(clamp(normal(rng, 3.4 - overtimeHrs * 0.05, 0.85), 1, 5));
    const trainings = Math.max(0, Math.round(clamp(normal(rng, 2.5, 1.4), 0, 8)));
    const commuteKm = round(clamp(Math.abs(normal(rng, 14, 10)), 1, 55), 1);
    const logit = -0.65 - 22e-5 * monthlyIncome - 0.11 * yearsAtCo + 0.11 * overtimeHrs - 0.52 * jobSat - 0.42 * workLife + 0.028 * commuteKm - 0.12 * trainings;
    const attrition = rng() < 1 / (1 + Math.exp(-logit)) ? "Left" : "Stayed";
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
      attrition
    });
  }
  return {
    meta: {
      id: "employee_attrition",
      name: "Workforce Attrition Analytics",
      domain: "Employee Attrition",
      description: "Synthetic HR people-analytics dataset capturing compensation, overtime load, commute friction, satisfaction surveys, and turnover.",
      sourceLabel: "Synthetic Curated Dataset",
      suitableAnalyses: ["Classification", "Explainable AI", "Decision What-If", "Segmentation"],
      recommendedTarget: "attrition",
      recommendedTask: "classification",
      rowCount: rows.length,
      columnCount: 10,
      createdAt: "2026-01-15T00:00:00Z"
    },
    columns: Object.keys(rows[0]),
    rows
  };
}
function buildEnergyDataset() {
  const rng = createRng(6712);
  const rows = [];
  const start = /* @__PURE__ */ new Date("2025-01-01T00:00:00Z");
  for (let i = 0; i < 365; i++) {
    const d = new Date(start.getTime() + i * 864e5);
    const dateStr = d.toISOString().slice(0, 10);
    const dayOfWeek = d.getUTCDay();
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
    const seasonalWave = Math.sin(2 * Math.PI * i / 365 - Math.PI / 2);
    const tempC = round(16 + 11 * seasonalWave + normal(rng, 0, 2.8), 1);
    const humidity = round(clamp(normal(rng, 62 - seasonalWave * 10, 11), 20, 96), 1);
    const solar = round(clamp(normal(rng, 420 + seasonalWave * 190, 95), 40, 880), 0);
    const occupancy = round(clamp(normal(rng, isWeekend ? 34 : 82, 9), 15, 100), 1);
    const industrialIndex = round(clamp(normal(rng, isWeekend ? 45 : 78, 12), 20, 110), 1);
    const peakTariff = !isWeekend && (tempC > 25 || tempC < 7) ? "Peak" : "Standard";
    const coolingHeatingLoad = Math.abs(tempC - 19.5) * 14.5;
    let kwh = 420 + coolingHeatingLoad + 3.8 * occupancy + 2.6 * industrialIndex - 0.18 * solar + 0.9 * humidity + normal(rng, 0, 24);
    if (i === 94 || i === 240) {
      kwh += 540;
    }
    rows.push({
      date: dateStr,
      outdoor_temp_c: rng() < 0.015 ? null : tempC,
      humidity_pct: humidity,
      solar_irradiance_wm2: solar,
      building_occupancy_pct: rng() < 0.02 ? null : occupancy,
      industrial_load_index: industrialIndex,
      day_type: isWeekend ? "Weekend" : "Weekday",
      tariff_window: peakTariff,
      kwh_consumed: round(clamp(kwh, 180, 1950), 1)
    });
  }
  return {
    meta: {
      id: "energy_consumption",
      name: "Smart Grid Energy Consumption",
      domain: "Energy Consumption",
      description: "365-day synthetic utility telemetry series modeling daily kWh demand across temperature swings, solar generation, occupancy, and industrial load.",
      sourceLabel: "Synthetic Curated Dataset",
      suitableAnalyses: ["Regression", "Trend Analysis", "Anomaly Detection", "Decision What-If"],
      recommendedTarget: "kwh_consumed",
      recommendedTask: "regression",
      rowCount: rows.length,
      columnCount: 9,
      createdAt: "2026-01-15T00:00:00Z"
    },
    columns: Object.keys(rows[0]),
    rows
  };
}
function buildWaterDataset() {
  const rng = createRng(7823);
  const zones = ["Residential", "Commercial", "Mixed Urban", "Agro-Periurban"];
  const rows = [];
  const start = /* @__PURE__ */ new Date("2025-01-01T00:00:00Z");
  for (let i = 0; i < 365; i++) {
    const d = new Date(start.getTime() + i * 864e5);
    const dateStr = d.toISOString().slice(0, 10);
    const seasonalWave = Math.sin(2 * Math.PI * i / 365 - Math.PI / 2);
    const avgTemp = round(18 + 9.5 * seasonalWave + normal(rng, 0, 2.4), 1);
    const rainfallMm = round(Math.max(0, rng() < 0.65 ? 0 : normal(rng, 9 - seasonalWave * 4, 6)), 1);
    const popIndex = round(clamp(100 + i * 0.03 + normal(rng, 0, 1.5), 95, 115), 1);
    const agroDemand = round(clamp(normal(rng, 32 + seasonalWave * 14 - rainfallMm * 0.7, 6), 5, 68), 1);
    const pipePressure = round(clamp(normal(rng, 58, 4.5), 36, 74), 1);
    const reservoirPct = round(clamp(74 - seasonalWave * 12 + rainfallMm * 0.25 + normal(rng, 0, 3), 28, 98), 1);
    const zone = zones[i % zones.length];
    let megaliters = 42 + 0.95 * avgTemp - 0.48 * rainfallMm + 0.38 * popIndex + 0.55 * agroDemand + 0.22 * pipePressure + (zone === "Mixed Urban" ? 8 : zone === "Agro-Periurban" ? 11 : 0) + normal(rng, 0, 3.6);
    if (i === 132 || i === 299) {
      megaliters += 46;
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
      megaliters_used: round(clamp(megaliters, 25, 220), 2)
    });
  }
  return {
    meta: {
      id: "water_consumption",
      name: "Municipal Water Distribution",
      domain: "Water Consumption",
      description: "365-day synthetic municipal water flow dataset capturing weather patterns, agricultural draw, pipe pressure, reservoir storage, and leak anomalies.",
      sourceLabel: "Synthetic Curated Dataset",
      suitableAnalyses: ["Regression", "Trend Analysis", "Anomaly Detection", "Clustering"],
      recommendedTarget: "megaliters_used",
      recommendedTask: "regression",
      rowCount: rows.length,
      columnCount: 9,
      createdAt: "2026-01-15T00:00:00Z"
    },
    columns: Object.keys(rows[0]),
    rows
  };
}
var cachedSamples = null;
function getSampleDatasets() {
  if (!cachedSamples) {
    cachedSamples = [
      buildRetailDataset(),
      buildChurnDataset(),
      buildFinancialDataset(),
      buildHealthcareDataset(),
      buildAttritionDataset(),
      buildEnergyDataset(),
      buildWaterDataset()
    ];
  }
  return cachedSamples;
}
function getSampleDatasetById(id) {
  return getSampleDatasets().find((d) => d.meta.id === id);
}

// src/engine/profiler.ts
function isMissing(val) {
  if (val === null || val === void 0) return true;
  if (typeof val === "number") return Number.isNaN(val) || !Number.isFinite(val);
  if (typeof val === "string") {
    const t = val.trim().toLowerCase();
    return t === "" || t === "null" || t === "nan" || t === "na" || t === "n/a" || t === "undefined";
  }
  return false;
}
function parseNumeric(val) {
  if (isMissing(val)) return null;
  if (typeof val === "number") return Number.isFinite(val) ? val : null;
  if (typeof val === "boolean") return val ? 1 : 0;
  const cleaned = String(val).replace(/[$,%\s,]/g, "");
  if (cleaned === "") return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}
function isLikelyDate(val) {
  if (typeof val !== "string") return false;
  const s = val.trim();
  if (s.length < 8 || s.length > 30) return false;
  if (/^\d+(\.\d+)?$/.test(s)) return false;
  if (!/[-/:T]/.test(s)) return false;
  const t = Date.parse(s);
  return !Number.isNaN(t);
}
function quantile(sortedAsc, p) {
  if (sortedAsc.length === 0) return 0;
  if (sortedAsc.length === 1) return sortedAsc[0];
  const idx = (sortedAsc.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  const w = idx - lo;
  return sortedAsc[lo] * (1 - w) + sortedAsc[hi] * w;
}
function detectColumnType(values) {
  const nonNull = values.filter((v) => !isMissing(v));
  if (nonNull.length === 0) return "categorical";
  let boolCount = 0;
  let numCount = 0;
  let dateCount = 0;
  for (const v of nonNull) {
    if (typeof v === "boolean") {
      boolCount++;
      continue;
    }
    const str = String(v).trim().toLowerCase();
    if (str === "true" || str === "false") {
      boolCount++;
      continue;
    }
    if (isLikelyDate(v)) {
      dateCount++;
      continue;
    }
    if (parseNumeric(v) !== null) {
      numCount++;
    }
  }
  const ratio = (c) => c / nonNull.length;
  if (ratio(boolCount) >= 0.9) return "boolean";
  if (ratio(dateCount) >= 0.8) return "datetime";
  if (ratio(numCount) >= 0.8) return "numeric";
  return "categorical";
}
function normalizeRowValues(rows, columns) {
  const columnTypes = {};
  for (const col of columns) {
    columnTypes[col] = detectColumnType(rows.map((r) => r[col]));
  }
  const normalized = rows.map((row) => {
    const out = {};
    for (const col of columns) {
      const val = row[col];
      if (isMissing(val)) {
        out[col] = null;
      } else if (columnTypes[col] === "numeric") {
        const n = parseNumeric(val);
        out[col] = n !== null ? n : String(val).trim();
      } else if (columnTypes[col] === "boolean") {
        if (typeof val === "boolean") out[col] = val;
        else out[col] = String(val).trim().toLowerCase() === "true";
      } else {
        out[col] = String(val).trim();
      }
    }
    return out;
  });
  return { rows: normalized, columnTypes };
}
function profileDataset(rows, columns) {
  const rowCount = rows.length;
  const columnCount = columns.length;
  const totalCells = rowCount * columnCount;
  const seen = /* @__PURE__ */ new Set();
  let duplicateRows = 0;
  for (const r of rows) {
    const key = columns.map((c) => isMissing(r[c]) ? "__NULL__" : String(r[c])).join("");
    if (seen.has(key)) duplicateRows++;
    else seen.add(key);
  }
  let totalMissing = 0;
  let totalTypeMismatches = 0;
  const colProfiles = [];
  const suggestions = [];
  if (duplicateRows > 0) {
    suggestions.push({
      id: "sug_duplicates",
      column: null,
      severity: duplicateRows > rowCount * 0.03 ? "high" : "medium",
      issue: `${duplicateRows} exact duplicate row${duplicateRows === 1 ? "" : "s"} detected`,
      actionLabel: "Remove Duplicates",
      operation: "drop_duplicates"
    });
  }
  for (const col of columns) {
    const rawValues = rows.map((r) => r[col]);
    const detectedType = detectColumnType(rawValues);
    const missingCount = rawValues.filter((v) => isMissing(v)).length;
    totalMissing += missingCount;
    const missingPct2 = rowCount > 0 ? missingCount / rowCount * 100 : 0;
    const nonMissing = rawValues.filter((v) => !isMissing(v));
    const uniqueSet = new Set(nonMissing.map((v) => String(v)));
    const uniqueCount = uniqueSet.size;
    const sampleValues = nonMissing.slice(0, 4);
    const profile = {
      name: col,
      detectedType,
      missingCount,
      missingPct: missingPct2,
      uniqueCount,
      sampleValues
    };
    if (detectedType === "numeric") {
      const nums = [];
      let nonNumericStrCount = 0;
      for (const v of nonMissing) {
        const n = parseNumeric(v);
        if (n !== null) nums.push(n);
        else nonNumericStrCount++;
      }
      totalTypeMismatches += nonNumericStrCount;
      if (nonNumericStrCount > 0) {
        suggestions.push({
          id: `sug_convert_${col}`,
          column: col,
          severity: "medium",
          issue: `${col}: ${nonNumericStrCount} non-numeric string value(s) in a numeric column`,
          actionLabel: "Coerce to Numeric",
          operation: "convert_numeric"
        });
      }
      if (nums.length > 0) {
        const sorted = [...nums].sort((a, b) => a - b);
        const min = sorted[0];
        const max = sorted[sorted.length - 1];
        const mean = nums.reduce((s, x) => s + x, 0) / nums.length;
        const variance = nums.reduce((s, x) => s + (x - mean) ** 2, 0) / Math.max(1, nums.length - 1);
        const std = Math.sqrt(variance);
        const q1 = quantile(sorted, 0.25);
        const median = quantile(sorted, 0.5);
        const q3 = quantile(sorted, 0.75);
        const iqr = q3 - q1;
        const loFence = q1 - 1.5 * iqr;
        const hiFence = q3 + 1.5 * iqr;
        const outlierCount = iqr > 0 ? nums.filter((x) => x < loFence || x > hiFence).length : 0;
        let skew = 0;
        if (std > 1e-9 && nums.length > 2) {
          const m3 = nums.reduce((s, x) => s + ((x - mean) / std) ** 3, 0) / nums.length;
          skew = m3;
        }
        profile.min = min;
        profile.max = max;
        profile.mean = mean;
        profile.median = median;
        profile.std = std;
        profile.q1 = q1;
        profile.q3 = q3;
        profile.iqr = iqr;
        profile.skewness = skew;
        profile.outlierCount = outlierCount;
        if (outlierCount > Math.max(3, rowCount * 0.04)) {
          suggestions.push({
            id: `sug_outlier_${col}`,
            column: col,
            severity: "low",
            issue: `${col}: ${outlierCount} IQR outliers beyond [${loFence.toFixed(1)}, ${hiFence.toFixed(1)}]`,
            actionLabel: "Winsorize Outliers (IQR)",
            operation: "clip_outliers"
          });
        }
      }
      if (missingCount > 0) {
        suggestions.push({
          id: `sug_missing_${col}`,
          column: col,
          severity: missingPct2 > 10 ? "high" : "medium",
          issue: `${col}: ${missingCount} missing value(s) (${missingPct2.toFixed(1)}%)`,
          actionLabel: "Impute with Median",
          operation: "impute_median"
        });
      }
    } else {
      const counts = /* @__PURE__ */ new Map();
      for (const v of nonMissing) {
        const key = String(v);
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
      profile.topValues = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([value, count]) => ({
        value,
        count,
        pct: nonMissing.length > 0 ? count / nonMissing.length * 100 : 0
      }));
      if (missingCount > 0) {
        suggestions.push({
          id: `sug_missing_cat_${col}`,
          column: col,
          severity: missingPct2 > 10 ? "high" : "medium",
          issue: `${col}: ${missingCount} missing categorical value(s) (${missingPct2.toFixed(1)}%)`,
          actionLabel: "Impute with Mode",
          operation: "impute_mode"
        });
      }
    }
    colProfiles.push(profile);
  }
  const missingPct = totalCells > 0 ? totalMissing / totalCells * 100 : 0;
  const completenessScore = Math.max(0, Math.min(100, 100 - missingPct * 2.2));
  const uniquenessScore = rowCount > 0 ? Math.max(0, Math.min(100, 100 - duplicateRows / rowCount * 200)) : 100;
  const validityScore = totalCells > 0 ? Math.max(0, Math.min(100, 100 - totalTypeMismatches / totalCells * 400)) : 100;
  const qualityScore = Math.round(
    (completenessScore * 0.5 + uniquenessScore * 0.25 + validityScore * 0.25) * 10
  ) / 10;
  return {
    rowCount,
    columnCount,
    totalCells,
    missingCells: totalMissing,
    missingPct,
    duplicateRows,
    qualityScore,
    qualityBreakdown: {
      completenessScore: Math.round(completenessScore * 10) / 10,
      uniquenessScore: Math.round(uniquenessScore * 10) / 10,
      validityScore: Math.round(validityScore * 10) / 10
    },
    columns: colProfiles,
    suggestions
  };
}
function applyCleaningOperation(rows, columns, operation, targetColumn) {
  const nextRows = rows.map((r) => ({ ...r }));
  if (operation === "drop_duplicates") {
    const seen = /* @__PURE__ */ new Set();
    const deduped = [];
    for (const r of nextRows) {
      const key = columns.map((c) => isMissing(r[c]) ? "__NULL__" : String(r[c])).join("");
      if (!seen.has(key)) {
        seen.add(key);
        deduped.push(r);
      }
    }
    const removed = nextRows.length - deduped.length;
    return {
      rows: deduped,
      logMessage: `Removed ${removed} duplicate row${removed === 1 ? "" : "s"}`
    };
  }
  if (operation === "drop_missing_rows") {
    const filtered = nextRows.filter((r) => {
      if (targetColumn) return !isMissing(r[targetColumn]);
      return columns.every((c) => !isMissing(r[c]));
    });
    const removed = nextRows.length - filtered.length;
    return {
      rows: filtered,
      logMessage: targetColumn ? `Dropped ${removed} rows with missing values in "${targetColumn}"` : `Dropped ${removed} rows containing missing values`
    };
  }
  if (!targetColumn) {
    return { rows: nextRows, logMessage: "No column selected for operation" };
  }
  if (operation === "convert_numeric") {
    let converted = 0;
    let nulled = 0;
    for (const r of nextRows) {
      if (isMissing(r[targetColumn])) continue;
      const n = parseNumeric(r[targetColumn]);
      if (n !== null) {
        if (typeof r[targetColumn] !== "number") converted++;
        r[targetColumn] = n;
      } else {
        r[targetColumn] = null;
        nulled++;
      }
    }
    return {
      rows: nextRows,
      logMessage: `Converted "${targetColumn}" to numeric (${converted} parsed, ${nulled} invalid set to null)`
    };
  }
  if (operation === "convert_categorical") {
    for (const r of nextRows) {
      if (!isMissing(r[targetColumn])) {
        r[targetColumn] = String(r[targetColumn]);
      }
    }
    return {
      rows: nextRows,
      logMessage: `Converted "${targetColumn}" values to categorical text`
    };
  }
  if (operation === "impute_median" || operation === "impute_mean") {
    const nums = nextRows.map((r) => parseNumeric(r[targetColumn])).filter((v) => v !== null).sort((a, b) => a - b);
    if (nums.length === 0) {
      return { rows: nextRows, logMessage: `Skipped "${targetColumn}": no valid numeric values` };
    }
    const fillValue = operation === "impute_median" ? Math.round(quantile(nums, 0.5) * 1e3) / 1e3 : Math.round(nums.reduce((s, x) => s + x, 0) / nums.length * 1e3) / 1e3;
    let filled = 0;
    for (const r of nextRows) {
      if (isMissing(r[targetColumn])) {
        r[targetColumn] = fillValue;
        filled++;
      }
    }
    return {
      rows: nextRows,
      logMessage: `Imputed ${filled} missing value(s) in "${targetColumn}" with ${operation === "impute_median" ? "median" : "mean"} (${fillValue})`
    };
  }
  if (operation === "impute_mode") {
    const counts = /* @__PURE__ */ new Map();
    for (const r of nextRows) {
      if (!isMissing(r[targetColumn])) {
        const k = String(r[targetColumn]);
        counts.set(k, (counts.get(k) ?? 0) + 1);
      }
    }
    const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
    if (sorted.length === 0) {
      return { rows: nextRows, logMessage: `Skipped "${targetColumn}": no non-missing values` };
    }
    const mode = sorted[0][0];
    let filled = 0;
    for (const r of nextRows) {
      if (isMissing(r[targetColumn])) {
        r[targetColumn] = mode;
        filled++;
      }
    }
    return {
      rows: nextRows,
      logMessage: `Imputed ${filled} missing value(s) in "${targetColumn}" with mode ("${mode}")`
    };
  }
  if (operation === "clip_outliers") {
    const nums = nextRows.map((r) => parseNumeric(r[targetColumn])).filter((v) => v !== null).sort((a, b) => a - b);
    if (nums.length < 4) {
      return { rows: nextRows, logMessage: `Not enough numeric values in "${targetColumn}"` };
    }
    const q1 = quantile(nums, 0.25);
    const q3 = quantile(nums, 0.75);
    const iqr = q3 - q1;
    const lo = q1 - 1.5 * iqr;
    const hi = q3 + 1.5 * iqr;
    let clipped = 0;
    for (const r of nextRows) {
      const n = parseNumeric(r[targetColumn]);
      if (n !== null) {
        if (n < lo) {
          r[targetColumn] = Math.round(lo * 100) / 100;
          clipped++;
        } else if (n > hi) {
          r[targetColumn] = Math.round(hi * 100) / 100;
          clipped++;
        }
      }
    }
    return {
      rows: nextRows,
      logMessage: `Winsorized ${clipped} IQR outlier(s) in "${targetColumn}" to [${lo.toFixed(2)}, ${hi.toFixed(2)}]`
    };
  }
  return { rows: nextRows, logMessage: "Operation completed" };
}

// src/engine/eda.ts
function pearsonCorrelation(xs, ys) {
  const n = xs.length;
  if (n < 3) return 0;
  const meanX = xs.reduce((s, v) => s + v, 0) / n;
  const meanY = ys.reduce((s, v) => s + v, 0) / n;
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < n; i++) {
    const a = xs[i] - meanX;
    const b = ys[i] - meanY;
    num += a * b;
    dx += a * a;
    dy += b * b;
  }
  const den = Math.sqrt(dx * dy);
  return den > 1e-12 ? num / den : 0;
}
function buildHistogram(values, binCount = 14) {
  if (values.length === 0) return [];
  let min = values[0];
  let max = values[0];
  for (const v of values) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (Math.abs(max - min) < 1e-9) {
    return [{ label: `${min.toFixed(2)}`, min, max, count: values.length }];
  }
  const width = (max - min) / binCount;
  const bins = [];
  for (let i = 0; i < binCount; i++) {
    const bMin = min + i * width;
    const bMax = i === binCount - 1 ? max : min + (i + 1) * width;
    bins.push({
      label: `${bMin.toFixed(1)}\u2013${bMax.toFixed(1)}`,
      min: bMin,
      max: bMax,
      count: 0
    });
  }
  for (const v of values) {
    const idx = Math.min(binCount - 1, Math.max(0, Math.floor((v - min) / width)));
    bins[idx].count++;
  }
  return bins;
}
function computeEDA(rows, profile) {
  const numericColumns = profile.columns.filter((c) => c.detectedType === "numeric").map((c) => c.name);
  const categoricalColumns = profile.columns.filter((c) => c.detectedType === "categorical" || c.detectedType === "boolean").map((c) => c.name);
  const datetimeColumns = profile.columns.filter((c) => c.detectedType === "datetime").map((c) => c.name);
  const histograms = {};
  const boxPlots = {};
  const outlierSummary = [];
  for (const col of numericColumns) {
    const vals = rows.map((r) => parseNumeric(r[col])).filter((v) => v !== null);
    histograms[col] = buildHistogram(vals, 14);
    if (vals.length > 0) {
      const sorted = [...vals].sort((a, b) => a - b);
      const q1 = quantile(sorted, 0.25);
      const median = quantile(sorted, 0.5);
      const q3 = quantile(sorted, 0.75);
      const iqr = q3 - q1;
      const lo = q1 - 1.5 * iqr;
      const hi = q3 + 1.5 * iqr;
      const mean = vals.reduce((s, x) => s + x, 0) / vals.length;
      const std = Math.sqrt(vals.reduce((s, x) => s + (x - mean) ** 2, 0) / Math.max(1, vals.length - 1));
      const iqrOutliers = iqr > 0 ? vals.filter((x) => x < lo || x > hi) : [];
      const zOutliers = std > 1e-9 ? vals.filter((x) => Math.abs((x - mean) / std) > 3) : [];
      const inliers = iqr > 0 ? sorted.filter((x) => x >= lo && x <= hi) : sorted;
      boxPlots[col] = {
        min: inliers.length > 0 ? inliers[0] : sorted[0],
        q1,
        median,
        q3,
        max: inliers.length > 0 ? inliers[inliers.length - 1] : sorted[sorted.length - 1],
        outliers: iqrOutliers.slice(0, 40)
      };
      outlierSummary.push({
        column: col,
        iqrOutliers: iqrOutliers.length,
        zOutliers: zOutliers.length,
        pct: vals.length > 0 ? iqrOutliers.length / vals.length * 100 : 0
      });
    }
  }
  const corrCols = numericColumns.slice(0, 12);
  const corrValues = corrCols.map(() => new Array(corrCols.length).fill(0));
  for (let i = 0; i < corrCols.length; i++) {
    corrValues[i][i] = 1;
    for (let j = i + 1; j < corrCols.length; j++) {
      const xs = [];
      const ys = [];
      for (const r of rows) {
        const a = parseNumeric(r[corrCols[i]]);
        const b = parseNumeric(r[corrCols[j]]);
        if (a !== null && b !== null) {
          xs.push(a);
          ys.push(b);
        }
      }
      const c = Math.round(pearsonCorrelation(xs, ys) * 1e3) / 1e3;
      corrValues[i][j] = c;
      corrValues[j][i] = c;
    }
  }
  const categoricalDistributions = {};
  for (const col of categoricalColumns) {
    const counts = /* @__PURE__ */ new Map();
    let total = 0;
    for (const r of rows) {
      if (!isMissing(r[col])) {
        const k = String(r[col]);
        counts.set(k, (counts.get(k) ?? 0) + 1);
        total++;
      }
    }
    categoricalDistributions[col] = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([value, count]) => ({
      value,
      count,
      pct: total > 0 ? count / total * 100 : 0
    }));
  }
  const missingByColumn = profile.columns.map((c) => ({
    column: c.name,
    missingCount: c.missingCount,
    missingPct: Math.round(c.missingPct * 100) / 100
  }));
  let trendSeries;
  if (datetimeColumns.length > 0 && numericColumns.length > 0) {
    const dateCol = datetimeColumns[0];
    const valueCol = numericColumns[numericColumns.length - 1];
    const valid = rows.filter((r) => !isMissing(r[dateCol]) && parseNumeric(r[valueCol]) !== null).map((r) => ({
      label: String(r[dateCol]),
      ts: Date.parse(String(r[dateCol])),
      value: parseNumeric(r[valueCol])
    })).filter((p) => !Number.isNaN(p.ts)).sort((a, b) => a.ts - b.ts);
    if (valid.length >= 5) {
      const step = Math.max(1, Math.floor(valid.length / 90));
      const pts = [];
      for (let i = 0; i < valid.length; i += step) {
        const winStart = Math.max(0, i - 6);
        const slice = valid.slice(winStart, i + 1);
        const ma = slice.reduce((s, p) => s + p.value, 0) / slice.length;
        pts.push({
          label: valid[i].label,
          value: Math.round(valid[i].value * 100) / 100,
          movingAvg: Math.round(ma * 100) / 100
        });
      }
      trendSeries = { dateColumn: dateCol, valueColumn: valueCol, points: pts };
    }
  }
  const observations = [];
  observations.push(
    `Dataset contains ${profile.rowCount.toLocaleString()} records across ${profile.columnCount} columns (${numericColumns.length} numeric, ${categoricalColumns.length} categorical, ${datetimeColumns.length} datetime). Overall data quality score is ${profile.qualityScore.toFixed(1)}/100.`
  );
  let bestPair = null;
  for (let i = 0; i < corrCols.length; i++) {
    for (let j = i + 1; j < corrCols.length; j++) {
      const r = corrValues[i][j];
      if (!bestPair || Math.abs(r) > Math.abs(bestPair.r)) {
        bestPair = { a: corrCols[i], b: corrCols[j], r };
      }
    }
  }
  if (bestPair && Math.abs(bestPair.r) >= 0.15) {
    const strength = Math.abs(bestPair.r) >= 0.7 ? "strong" : Math.abs(bestPair.r) >= 0.4 ? "moderate" : "mild";
    const dir = bestPair.r >= 0 ? "positive" : "negative";
    observations.push(
      `Strongest linear association is a ${strength} ${dir} correlation between "${bestPair.a}" and "${bestPair.b}" (r = ${bestPair.r.toFixed(3)}).`
    );
  }
  const skewed = profile.columns.filter((c) => c.detectedType === "numeric" && typeof c.skewness === "number" && Math.abs(c.skewness) > 1).sort((a, b) => Math.abs(b.skewness ?? 0) - Math.abs(a.skewness ?? 0));
  if (skewed.length > 0) {
    const top = skewed[0];
    observations.push(
      `"${top.name}" shows notable ${(top.skewness ?? 0) > 0 ? "right" : "left"} skewness (skew = ${(top.skewness ?? 0).toFixed(2)}), indicating median (${top.median?.toFixed(2)}) better represents the central tendency than mean (${top.mean?.toFixed(2)}).`
    );
  }
  const highOutliers = [...outlierSummary].sort((a, b) => b.iqrOutliers - a.iqrOutliers)[0];
  if (highOutliers && highOutliers.iqrOutliers > 0) {
    observations.push(
      `"${highOutliers.column}" contains ${highOutliers.iqrOutliers} statistical IQR outliers (${highOutliers.pct.toFixed(1)}% of valid rows), making it a strong candidate for anomaly inspection or winsorization.`
    );
  }
  const mostMissing = [...missingByColumn].sort((a, b) => b.missingCount - a.missingCount)[0];
  if (mostMissing && mostMissing.missingCount > 0) {
    observations.push(
      `Highest missingness occurs in "${mostMissing.column}" with ${mostMissing.missingCount} missing entries (${mostMissing.missingPct.toFixed(1)}%).`
    );
  } else {
    observations.push("No missing values remain in the active dataset across any column.");
  }
  if (trendSeries && trendSeries.points.length >= 6) {
    const first = trendSeries.points[0].movingAvg;
    const last = trendSeries.points[trendSeries.points.length - 1].movingAvg;
    const pctChange = first !== 0 ? (last - first) / Math.abs(first) * 100 : 0;
    observations.push(
      `Time-series trend of "${trendSeries.valueColumn}" across "${trendSeries.dateColumn}" moves from a 7-point moving average of ${first.toFixed(1)} to ${last.toFixed(1)} (${pctChange >= 0 ? "+" : ""}${pctChange.toFixed(1)}%).`
    );
  }
  return {
    numericColumns,
    categoricalColumns,
    datetimeColumns,
    histograms,
    boxPlots,
    correlationMatrix: { columns: corrCols, values: corrValues },
    categoricalDistributions,
    missingByColumn,
    outlierSummary,
    trendSeries,
    observations
  };
}

// src/engine/mlModels.ts
function createRng2(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = a + 1831565813 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function shuffleIndices(n, seed) {
  const rng = createRng2(seed);
  const idx = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return idx;
}
function fitPreprocessor(trainRows, featureColumns, numericFeatures, categoricalFeatures) {
  const imputedNumerics = {};
  const scalers = {};
  for (const col of numericFeatures) {
    const vals = trainRows.map((r) => parseNumeric(r[col])).filter((v) => v !== null);
    const sorted = [...vals].sort((a, b) => a - b);
    const med = sorted.length > 0 ? quantile(sorted, 0.5) : 0;
    imputedNumerics[col] = med;
    const filled = trainRows.map((r) => parseNumeric(r[col]) ?? med);
    const mean = filled.length > 0 ? filled.reduce((s, x) => s + x, 0) / filled.length : 0;
    const variance = filled.length > 1 ? filled.reduce((s, x) => s + (x - mean) ** 2, 0) / (filled.length - 1) : 1;
    const std = Math.sqrt(variance) > 1e-8 ? Math.sqrt(variance) : 1;
    scalers[col] = { mean, std };
  }
  const imputedCategoricals = {};
  const encodedCategories = {};
  for (const col of categoricalFeatures) {
    const counts = /* @__PURE__ */ new Map();
    for (const r of trainRows) {
      if (!isMissing(r[col])) {
        const s = String(r[col]);
        counts.set(s, (counts.get(s) ?? 0) + 1);
      }
    }
    const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
    imputedCategoricals[col] = sorted.length > 0 ? sorted[0][0] : "Unknown";
    encodedCategories[col] = sorted.slice(0, 10).map((e) => e[0]);
  }
  const expandedFeatureNames = [];
  const originalFeatureMap = [];
  for (const col of numericFeatures) {
    expandedFeatureNames.push(col);
    originalFeatureMap.push(featureColumns.indexOf(col));
  }
  for (const col of categoricalFeatures) {
    const cats = encodedCategories[col];
    const origIdx = featureColumns.indexOf(col);
    for (const cat of cats) {
      expandedFeatureNames.push(`${col}=${cat}`);
      originalFeatureMap.push(origIdx);
    }
  }
  return {
    numericFeatures,
    categoricalFeatures,
    imputedNumerics,
    imputedCategoricals,
    scalers,
    encodedCategories,
    expandedFeatureNames,
    originalFeatureMap
  };
}
function transformRows(rows, prep) {
  return rows.map((r) => {
    const vec = [];
    for (const col of prep.numericFeatures) {
      const val = parseNumeric(r[col]) ?? prep.imputedNumerics[col] ?? 0;
      const { mean, std } = prep.scalers[col];
      vec.push((val - mean) / std);
    }
    for (const col of prep.categoricalFeatures) {
      const val = isMissing(r[col]) ? prep.imputedCategoricals[col] : String(r[col]);
      const cats = prep.encodedCategories[col];
      for (const cat of cats) {
        vec.push(val === cat ? 1 : 0);
      }
    }
    return vec;
  });
}
function giniImpurity(counts, total) {
  if (total === 0) return 0;
  let sumSq = 0;
  for (const c of counts) {
    const p = c / total;
    sumSq += p * p;
  }
  return 1 - sumSq;
}
function trainDecisionTree(X, y, taskType, numClasses, options) {
  const nFeatures = X[0]?.length ?? 0;
  const rng = options.rng ?? createRng2(42);
  function build(indices, depth) {
    const n = indices.length;
    if (taskType === "classification") {
      const counts = new Array(numClasses).fill(0);
      for (const i of indices) counts[y[i]]++;
      const probs = counts.map((c) => c / Math.max(1, n));
      const parentImp = giniImpurity(counts, n);
      if (depth >= options.maxDepth || n < options.minSamplesSplit || parentImp < 1e-6) {
        let bestCls = 0;
        for (let c = 1; c < numClasses; c++) if (counts[c] > counts[bestCls]) bestCls = c;
        return { isLeaf: true, value: bestCls, classProbs: probs };
      }
      let candidateFeatures = Array.from({ length: nFeatures }, (_, k) => k);
      if (options.featureSubsample && options.featureSubsample < nFeatures) {
        for (let i = 0; i < options.featureSubsample; i++) {
          const j = i + Math.floor(rng() * (nFeatures - i));
          [candidateFeatures[i], candidateFeatures[j]] = [candidateFeatures[j], candidateFeatures[i]];
        }
        candidateFeatures = candidateFeatures.slice(0, options.featureSubsample);
      }
      let bestGain = 0;
      let bestFeat = -1;
      let bestThresh = 0;
      let bestLeft = [];
      let bestRight = [];
      for (const f of candidateFeatures) {
        const vals = indices.map((i) => X[i][f]);
        const sortedUnique = Array.from(new Set(vals)).sort((a, b) => a - b);
        if (sortedUnique.length < 2) continue;
        const step = Math.max(1, Math.floor(sortedUnique.length / 16));
        for (let tIdx = 0; tIdx < sortedUnique.length - 1; tIdx += step) {
          const thresh = (sortedUnique[tIdx] + sortedUnique[tIdx + 1]) / 2;
          const leftCounts = new Array(numClasses).fill(0);
          const rightCounts = new Array(numClasses).fill(0);
          let lN = 0;
          let rN = 0;
          for (const i of indices) {
            if (X[i][f] <= thresh) {
              leftCounts[y[i]]++;
              lN++;
            } else {
              rightCounts[y[i]]++;
              rN++;
            }
          }
          if (lN === 0 || rN === 0) continue;
          const gain = parentImp - lN / n * giniImpurity(leftCounts, lN) - rN / n * giniImpurity(rightCounts, rN);
          if (gain > bestGain) {
            bestGain = gain;
            bestFeat = f;
            bestThresh = thresh;
          }
        }
      }
      if (bestFeat === -1 || bestGain <= 1e-7) {
        let bestCls = 0;
        for (let c = 1; c < numClasses; c++) if (counts[c] > counts[bestCls]) bestCls = c;
        return { isLeaf: true, value: bestCls, classProbs: probs };
      }
      bestLeft = [];
      bestRight = [];
      for (const i of indices) {
        if (X[i][bestFeat] <= bestThresh) bestLeft.push(i);
        else bestRight.push(i);
      }
      if (options.importancesOut) {
        options.importancesOut[bestFeat] += bestGain * n;
      }
      return {
        isLeaf: false,
        featureIdx: bestFeat,
        threshold: bestThresh,
        gain: bestGain * n,
        left: build(bestLeft, depth + 1),
        right: build(bestRight, depth + 1)
      };
    } else {
      const mean = indices.reduce((s, i) => s + y[i], 0) / Math.max(1, n);
      const totalVar = indices.reduce((s, i) => s + (y[i] - mean) ** 2, 0);
      if (depth >= options.maxDepth || n < options.minSamplesSplit || totalVar < 1e-9) {
        return { isLeaf: true, value: mean };
      }
      let candidateFeatures = Array.from({ length: nFeatures }, (_, k) => k);
      if (options.featureSubsample && options.featureSubsample < nFeatures) {
        for (let i = 0; i < options.featureSubsample; i++) {
          const j = i + Math.floor(rng() * (nFeatures - i));
          [candidateFeatures[i], candidateFeatures[j]] = [candidateFeatures[j], candidateFeatures[i]];
        }
        candidateFeatures = candidateFeatures.slice(0, options.featureSubsample);
      }
      let bestGain = 0;
      let bestFeat = -1;
      let bestThresh = 0;
      for (const f of candidateFeatures) {
        const vals = indices.map((i) => X[i][f]);
        const sortedUnique = Array.from(new Set(vals)).sort((a, b) => a - b);
        if (sortedUnique.length < 2) continue;
        const step = Math.max(1, Math.floor(sortedUnique.length / 16));
        for (let tIdx = 0; tIdx < sortedUnique.length - 1; tIdx += step) {
          const thresh = (sortedUnique[tIdx] + sortedUnique[tIdx + 1]) / 2;
          let lSum = 0;
          let lN = 0;
          let rSum = 0;
          let rN = 0;
          for (const i of indices) {
            if (X[i][f] <= thresh) {
              lSum += y[i];
              lN++;
            } else {
              rSum += y[i];
              rN++;
            }
          }
          if (lN === 0 || rN === 0) continue;
          const lMean = lSum / lN;
          const rMean = rSum / rN;
          const reduction = lN * lMean * lMean + rN * rMean * rMean - n * mean * mean;
          if (reduction > bestGain) {
            bestGain = reduction;
            bestFeat = f;
            bestThresh = thresh;
          }
        }
      }
      if (bestFeat === -1 || bestGain <= 1e-9) {
        return { isLeaf: true, value: mean };
      }
      const leftIdx = [];
      const rightIdx = [];
      for (const i of indices) {
        if (X[i][bestFeat] <= bestThresh) leftIdx.push(i);
        else rightIdx.push(i);
      }
      if (options.importancesOut) {
        options.importancesOut[bestFeat] += bestGain;
      }
      return {
        isLeaf: false,
        featureIdx: bestFeat,
        threshold: bestThresh,
        gain: bestGain,
        left: build(leftIdx, depth + 1),
        right: build(rightIdx, depth + 1)
      };
    }
  }
  return build(
    Array.from({ length: X.length }, (_, i) => i),
    0
  );
}
function evalTree(node, x) {
  let curr = node;
  while (!curr.isLeaf && curr.featureIdx !== void 0 && curr.threshold !== void 0) {
    curr = x[curr.featureIdx] <= curr.threshold ? curr.left : curr.right;
  }
  return curr;
}
function softmax(logits) {
  const maxL = Math.max(...logits);
  const exps = logits.map((v) => Math.exp(Math.min(30, v - maxL)));
  const sum = exps.reduce((s, e) => s + e, 0);
  return exps.map((e) => e / sum);
}
function trainLogisticRegression(X, y, numClasses, epochs = 260, lr = 0.12, l2 = 0.01) {
  const n = X.length;
  const d = X[0]?.length ?? 0;
  const weights = Array.from({ length: numClasses }, () => new Array(d).fill(0));
  const biases = new Array(numClasses).fill(0);
  for (let epoch = 0; epoch < epochs; epoch++) {
    const gradW = Array.from({ length: numClasses }, () => new Array(d).fill(0));
    const gradB = new Array(numClasses).fill(0);
    for (let i = 0; i < n; i++) {
      const logits = new Array(numClasses);
      for (let c = 0; c < numClasses; c++) {
        let z = biases[c];
        for (let j = 0; j < d; j++) z += weights[c][j] * X[i][j];
        logits[c] = z;
      }
      const probs = softmax(logits);
      for (let c = 0; c < numClasses; c++) {
        const err = probs[c] - (y[i] === c ? 1 : 0);
        gradB[c] += err;
        for (let j = 0; j < d; j++) {
          gradW[c][j] += err * X[i][j];
        }
      }
    }
    const step = lr / Math.max(1, n);
    for (let c = 0; c < numClasses; c++) {
      biases[c] -= step * gradB[c];
      for (let j = 0; j < d; j++) {
        weights[c][j] -= step * (gradW[c][j] + l2 * weights[c][j]);
      }
    }
  }
  return { weights, biases };
}
function trainLinearRegression(X, y, epochs = 320, lr = 0.12, l2 = 0.01) {
  const n = X.length;
  const d = X[0]?.length ?? 0;
  const weights = new Array(d).fill(0);
  let bias = y.reduce((s, v) => s + v, 0) / Math.max(1, n);
  const yScale = Math.max(1, Math.sqrt(y.reduce((s, v) => s + (v - bias) ** 2, 0) / Math.max(1, n)));
  for (let epoch = 0; epoch < epochs; epoch++) {
    const gradW = new Array(d).fill(0);
    let gradB = 0;
    for (let i = 0; i < n; i++) {
      let pred = bias;
      for (let j = 0; j < d; j++) pred += weights[j] * X[i][j];
      const err = (pred - y[i]) / yScale;
      gradB += err;
      for (let j = 0; j < d; j++) {
        gradW[j] += err * X[i][j];
      }
    }
    const step = lr * yScale / Math.max(1, n);
    bias -= step * gradB;
    for (let j = 0; j < d; j++) {
      weights[j] -= step * (gradW[j] + l2 * weights[j] / yScale);
    }
  }
  return { weights, bias };
}
function trainRandomForest(X, y, taskType, numClasses, seed, nTrees = 28) {
  const n = X.length;
  const d = X[0]?.length ?? 0;
  const rng = createRng2(seed);
  const featureSubsample = Math.max(1, Math.round(Math.sqrt(d)));
  const forest = [];
  const importances = new Array(d).fill(0);
  for (let t = 0; t < nTrees; t++) {
    const bootX = [];
    const bootY = [];
    for (let i = 0; i < n; i++) {
      const idx = Math.floor(rng() * n);
      bootX.push(X[idx]);
      bootY.push(y[idx]);
    }
    const tree = trainDecisionTree(bootX, bootY, taskType, numClasses, {
      maxDepth: 6,
      minSamplesSplit: 5,
      featureSubsample,
      rng,
      importancesOut: importances
    });
    forest.push(tree);
  }
  return { forest, importances };
}
function trainGradientBoosting(X, y, taskType, numClasses, nEstimators = 35, learningRate = 0.12) {
  const n = X.length;
  const d = X[0]?.length ?? 0;
  const importances = new Array(d).fill(0);
  if (taskType === "regression") {
    const meanY = y.reduce((s, v) => s + v, 0) / Math.max(1, n);
    const preds = new Array(n).fill(meanY);
    const trees2 = [];
    for (let m = 0; m < nEstimators; m++) {
      const residuals = y.map((yi, i) => yi - preds[i]);
      const tree = trainDecisionTree(X, residuals, "regression", 1, {
        maxDepth: 3,
        minSamplesSplit: 6,
        importancesOut: importances
      });
      trees2.push([tree]);
      for (let i = 0; i < n; i++) {
        const leaf = evalTree(tree, X[i]);
        preds[i] += learningRate * (leaf.value ?? 0);
      }
    }
    return { baseScore: [meanY], trees: trees2, importances };
  }
  const counts = new Array(numClasses).fill(0);
  for (const yi of y) counts[yi]++;
  const baseScore = counts.map((c) => Math.log(Math.max(1e-4, c / Math.max(1, n))));
  const rawF = Array.from({ length: n }, () => [...baseScore]);
  const trees = [];
  for (let m = 0; m < nEstimators; m++) {
    const stageTrees = [];
    const probs = rawF.map((logits) => softmax(logits));
    for (let c = 0; c < numClasses; c++) {
      const residuals = y.map((yi, i) => (yi === c ? 1 : 0) - probs[i][c]);
      const tree = trainDecisionTree(X, residuals, "regression", 1, {
        maxDepth: 3,
        minSamplesSplit: 6,
        importancesOut: importances
      });
      stageTrees.push(tree);
      for (let i = 0; i < n; i++) {
        const leaf = evalTree(tree, X[i]);
        rawF[i][c] += learningRate * (leaf.value ?? 0);
      }
    }
    trees.push(stageTrees);
  }
  return { baseScore, trees, importances };
}
function predictVector(payload, x) {
  if (payload.taskType === "regression") {
    if (payload.kind === "linear_regression" && payload.weights && payload.biases) {
      let yHat = payload.biases[0];
      for (let j = 0; j < x.length; j++) yHat += payload.weights[0][j] * x[j];
      return { value: yHat };
    }
    if (payload.kind === "decision_tree" && payload.tree) {
      return { value: evalTree(payload.tree, x).value ?? 0 };
    }
    if (payload.kind === "random_forest" && payload.forest) {
      const sum = payload.forest.reduce((s, t) => s + (evalTree(t, x).value ?? 0), 0);
      return { value: sum / Math.max(1, payload.forest.length) };
    }
    if (payload.kind === "gradient_boosting" && payload.gbTrees && payload.gbBaseScore) {
      let val = payload.gbBaseScore[0];
      const lr = payload.gbLearningRate ?? 0.12;
      for (const stage of payload.gbTrees) {
        val += lr * (evalTree(stage[0], x).value ?? 0);
      }
      return { value: val };
    }
    return { value: 0 };
  }
  const numClasses = payload.classLabels?.length ?? 2;
  if (payload.kind === "logistic_regression" && payload.weights && payload.biases) {
    const logits = new Array(numClasses);
    for (let c = 0; c < numClasses; c++) {
      let z = payload.biases[c];
      for (let j = 0; j < x.length; j++) z += payload.weights[c][j] * x[j];
      logits[c] = z;
    }
    const probs = softmax(logits);
    let bestC = 0;
    for (let c = 1; c < numClasses; c++) if (probs[c] > probs[bestC]) bestC = c;
    return { value: bestC, probs };
  }
  if (payload.kind === "decision_tree" && payload.tree) {
    const leaf = evalTree(payload.tree, x);
    const probs = leaf.classProbs ?? new Array(numClasses).fill(1 / numClasses);
    let bestC = 0;
    for (let c = 1; c < numClasses; c++) if (probs[c] > probs[bestC]) bestC = c;
    return { value: bestC, probs };
  }
  if (payload.kind === "random_forest" && payload.forest) {
    const avg = new Array(numClasses).fill(0);
    for (const t of payload.forest) {
      const leaf = evalTree(t, x);
      const p = leaf.classProbs ?? new Array(numClasses).fill(1 / numClasses);
      for (let c = 0; c < numClasses; c++) avg[c] += p[c];
    }
    for (let c = 0; c < numClasses; c++) avg[c] /= Math.max(1, payload.forest.length);
    let bestC = 0;
    for (let c = 1; c < numClasses; c++) if (avg[c] > avg[bestC]) bestC = c;
    return { value: bestC, probs: avg };
  }
  if (payload.kind === "gradient_boosting" && payload.gbTrees && payload.gbBaseScore) {
    const logits = [...payload.gbBaseScore];
    const lr = payload.gbLearningRate ?? 0.12;
    for (const stage of payload.gbTrees) {
      for (let c = 0; c < numClasses; c++) {
        logits[c] += lr * (evalTree(stage[c], x).value ?? 0);
      }
    }
    const probs = softmax(logits);
    let bestC = 0;
    for (let c = 1; c < numClasses; c++) if (probs[c] > probs[bestC]) bestC = c;
    return { value: bestC, probs };
  }
  return { value: 0, probs: new Array(numClasses).fill(1 / numClasses) };
}
function computeClassificationMetrics(yTrue, yPred, probMatrix, classLabels, positiveClassIdx) {
  const k = classLabels.length;
  const matrix = Array.from({ length: k }, () => new Array(k).fill(0));
  let correct = 0;
  for (let i = 0; i < yTrue.length; i++) {
    matrix[yTrue[i]][yPred[i]]++;
    if (yTrue[i] === yPred[i]) correct++;
  }
  const accuracy = yTrue.length > 0 ? correct / yTrue.length : 0;
  let precision = 0;
  let recall = 0;
  let f1Score = 0;
  if (k === 2) {
    const pos = positiveClassIdx;
    const neg = 1 - pos;
    const tp = matrix[pos][pos];
    const fp = matrix[neg][pos];
    const fn = matrix[pos][neg];
    precision = tp + fp > 0 ? tp / (tp + fp) : 0;
    recall = tp + fn > 0 ? tp / (tp + fn) : 0;
    f1Score = precision + recall > 0 ? 2 * precision * recall / (precision + recall) : 0;
  } else {
    let pSum = 0;
    let rSum = 0;
    let fSum = 0;
    for (let c = 0; c < k; c++) {
      const tp = matrix[c][c];
      let fp = 0;
      let fn = 0;
      for (let other = 0; other < k; other++) {
        if (other !== c) {
          fp += matrix[other][c];
          fn += matrix[c][other];
        }
      }
      const p = tp + fp > 0 ? tp / (tp + fp) : 0;
      const r = tp + fn > 0 ? tp / (tp + fn) : 0;
      const f = p + r > 0 ? 2 * p * r / (p + r) : 0;
      pSum += p;
      rSum += r;
      fSum += f;
    }
    precision = pSum / k;
    recall = rSum / k;
    f1Score = fSum / k;
  }
  let rocAuc = null;
  let rocCurve;
  if (k === 2 && yTrue.length > 4) {
    const pairs = yTrue.map((yt, i) => ({ isPos: yt === positiveClassIdx ? 1 : 0, score: probMatrix[i][positiveClassIdx] })).sort((a, b) => b.score - a.score);
    const totalPos = pairs.filter((p) => p.isPos === 1).length;
    const totalNeg = pairs.length - totalPos;
    if (totalPos > 0 && totalNeg > 0) {
      const pts = [{ fpr: 0, tpr: 0 }];
      let tp = 0;
      let fp = 0;
      for (let i = 0; i < pairs.length; i++) {
        if (pairs[i].isPos === 1) tp++;
        else fp++;
        if (i === pairs.length - 1 || pairs[i].score !== pairs[i + 1].score) {
          pts.push({ fpr: fp / totalNeg, tpr: tp / totalPos });
        }
      }
      let auc = 0;
      for (let i = 1; i < pts.length; i++) {
        auc += (pts[i].fpr - pts[i - 1].fpr) * (pts[i].tpr + pts[i - 1].tpr) / 2;
      }
      rocAuc = Math.round(auc * 1e4) / 1e4;
      const step = Math.max(1, Math.floor(pts.length / 30));
      rocCurve = pts.filter((_, idx) => idx === 0 || idx === pts.length - 1 || idx % step === 0);
    }
  }
  return {
    accuracy: Math.round(accuracy * 1e4) / 1e4,
    precision: Math.round(precision * 1e4) / 1e4,
    recall: Math.round(recall * 1e4) / 1e4,
    f1Score: Math.round(f1Score * 1e4) / 1e4,
    rocAuc,
    confusionMatrix: { labels: classLabels, matrix },
    rocCurve
  };
}
function computeRegressionMetrics(yTrue, yPred) {
  const n = yTrue.length;
  if (n === 0) return { mae: 0, mse: 0, rmse: 0, r2: 0, residualsSample: [] };
  let absSum = 0;
  let sqSum = 0;
  const meanY = yTrue.reduce((s, v) => s + v, 0) / n;
  let totSS = 0;
  for (let i = 0; i < n; i++) {
    const err = yTrue[i] - yPred[i];
    absSum += Math.abs(err);
    sqSum += err * err;
    totSS += (yTrue[i] - meanY) ** 2;
  }
  const mae = absSum / n;
  const mse = sqSum / n;
  const rmse = Math.sqrt(mse);
  const r2 = totSS > 1e-12 ? 1 - sqSum / totSS : 0;
  const step = Math.max(1, Math.floor(n / 60));
  const residualsSample = yTrue.map((actual, i) => ({
    actual: Math.round(actual * 100) / 100,
    predicted: Math.round(yPred[i] * 100) / 100,
    residual: Math.round((actual - yPred[i]) * 100) / 100
  })).filter((_, i) => i % step === 0).slice(0, 60);
  return {
    mae: Math.round(mae * 1e3) / 1e3,
    mse: Math.round(mse * 1e3) / 1e3,
    rmse: Math.round(rmse * 1e3) / 1e3,
    r2: Math.round(r2 * 1e4) / 1e4,
    residualsSample
  };
}
var ALGORITHM_LABELS = {
  logistic_regression: "Logistic Regression",
  linear_regression: "Ridge Linear Regression",
  decision_tree: "Decision Tree (CART)",
  random_forest: "Random Forest",
  gradient_boosting: "Gradient Boosting"
};
function fitSingleAlgorithm(algorithm, XTrain, yTrain, taskType, prep, classLabels, positiveClass, seed) {
  const numClasses = classLabels?.length ?? 1;
  const d = prep.expandedFeatureNames.length;
  const backgroundMeans = new Array(d).fill(0);
  for (const row of XTrain) {
    for (let j = 0; j < d; j++) backgroundMeans[j] += row[j];
  }
  for (let j = 0; j < d; j++) backgroundMeans[j] /= Math.max(1, XTrain.length);
  const bgStep = Math.max(1, Math.floor(XTrain.length / 25));
  const backgroundRows = XTrain.filter((_, i) => i % bgStep === 0).slice(0, 25);
  if (algorithm === "logistic_regression") {
    const { weights, biases } = trainLogisticRegression(XTrain, yTrain, numClasses);
    const rawImportances = new Array(d).fill(0);
    for (let j = 0; j < d; j++) {
      let s = 0;
      for (let c = 0; c < numClasses; c++) s += Math.abs(weights[c][j]);
      rawImportances[j] = s / numClasses;
    }
    return {
      payload: {
        kind: algorithm,
        taskType,
        classLabels,
        positiveClass,
        expandedFeatureNames: prep.expandedFeatureNames,
        originalFeatureMap: prep.originalFeatureMap,
        backgroundMeans,
        backgroundRows,
        weights,
        biases
      },
      rawImportances
    };
  }
  if (algorithm === "linear_regression") {
    const { weights, bias } = trainLinearRegression(XTrain, yTrain);
    const rawImportances = weights.map((w) => Math.abs(w));
    return {
      payload: {
        kind: algorithm,
        taskType,
        expandedFeatureNames: prep.expandedFeatureNames,
        originalFeatureMap: prep.originalFeatureMap,
        backgroundMeans,
        backgroundRows,
        weights: [weights],
        biases: [bias]
      },
      rawImportances
    };
  }
  if (algorithm === "decision_tree") {
    const rawImportances = new Array(d).fill(0);
    const tree = trainDecisionTree(XTrain, yTrain, taskType, numClasses, {
      maxDepth: 6,
      minSamplesSplit: 6,
      importancesOut: rawImportances
    });
    return {
      payload: {
        kind: algorithm,
        taskType,
        classLabels,
        positiveClass,
        expandedFeatureNames: prep.expandedFeatureNames,
        originalFeatureMap: prep.originalFeatureMap,
        backgroundMeans,
        backgroundRows,
        tree
      },
      rawImportances
    };
  }
  if (algorithm === "random_forest") {
    const { forest, importances: importances2 } = trainRandomForest(XTrain, yTrain, taskType, numClasses, seed, 28);
    return {
      payload: {
        kind: algorithm,
        taskType,
        classLabels,
        positiveClass,
        expandedFeatureNames: prep.expandedFeatureNames,
        originalFeatureMap: prep.originalFeatureMap,
        backgroundMeans,
        backgroundRows,
        forest
      },
      rawImportances: importances2
    };
  }
  const { baseScore, trees, importances } = trainGradientBoosting(XTrain, yTrain, taskType, numClasses, 32, 0.12);
  return {
    payload: {
      kind: "gradient_boosting",
      taskType,
      classLabels,
      positiveClass,
      expandedFeatureNames: prep.expandedFeatureNames,
      originalFeatureMap: prep.originalFeatureMap,
      backgroundMeans,
      backgroundRows,
      gbBaseScore: baseScore,
      gbLearningRate: 0.12,
      gbTrees: trees
    },
    rawImportances: importances
  };
}
function trainPredictiveModels(params) {
  const {
    datasetId,
    datasetName,
    rows,
    targetColumn,
    featureColumns,
    taskType,
    algorithms,
    testSplitRatio,
    cvFolds,
    seed
  } = params;
  const validRows = rows.filter((r) => !isMissing(r[targetColumn]));
  if (validRows.length < 20) {
    throw new Error("At least 20 valid non-missing target rows are required to train models.");
  }
  const numericFeatures = [];
  const categoricalFeatures = [];
  for (const col of featureColumns) {
    if (col === targetColumn) continue;
    const vals = validRows.map((r) => r[col]).filter((v) => !isMissing(v));
    if (vals.length === 0) continue;
    const numCount = vals.filter((v) => parseNumeric(v) !== null).length;
    if (numCount / vals.length >= 0.8) numericFeatures.push(col);
    else categoricalFeatures.push(col);
  }
  const cleanFeatureCols = [...numericFeatures, ...categoricalFeatures];
  if (cleanFeatureCols.length === 0) {
    throw new Error("No usable feature columns remain after excluding the target column.");
  }
  let yEncoded = [];
  let classLabels;
  let positiveClass;
  let positiveClassIdx = 1;
  if (taskType === "classification") {
    const rawLabels = validRows.map((r) => String(r[targetColumn]));
    const counts = /* @__PURE__ */ new Map();
    for (const l of rawLabels) counts.set(l, (counts.get(l) ?? 0) + 1);
    classLabels = Array.from(counts.keys()).sort();
    if (classLabels.length < 2) {
      throw new Error("Classification requires at least 2 distinct target classes.");
    }
    if (classLabels.length > 15) {
      throw new Error(
        `Target "${targetColumn}" has ${classLabels.length} unique categories. Consider Regression or grouping rare classes.`
      );
    }
    if (classLabels.length === 2) {
      const semanticPos = classLabels.find(
        (l) => /churn|flag|yes|true|1|readmit|left|positive|high|fraud/i.test(l)
      );
      positiveClass = semanticPos ?? (counts.get(classLabels[0]) <= counts.get(classLabels[1]) ? classLabels[0] : classLabels[1]);
      positiveClassIdx = classLabels.indexOf(positiveClass);
    }
    yEncoded = rawLabels.map((l) => classLabels.indexOf(l));
  } else {
    const filteredPairs = [];
    for (const r of validRows) {
      const n = parseNumeric(r[targetColumn]);
      if (n !== null) filteredPairs.push({ row: r, y: n });
    }
    if (filteredPairs.length < 20) {
      throw new Error("Regression requires at least 20 rows with numeric target values.");
    }
    validRows.splice(0, validRows.length, ...filteredPairs.map((p) => p.row));
    yEncoded = filteredPairs.map((p) => p.y);
  }
  const shuffled = shuffleIndices(validRows.length, seed);
  const testCount = Math.max(5, Math.round(validRows.length * testSplitRatio));
  const splitPoint = validRows.length - testCount;
  const trainIdx = shuffled.slice(0, splitPoint);
  const testIdx = shuffled.slice(splitPoint);
  const trainRows = trainIdx.map((i) => validRows[i]);
  const testRows = testIdx.map((i) => validRows[i]);
  const yTrain = trainIdx.map((i) => yEncoded[i]);
  const yTest = testIdx.map((i) => yEncoded[i]);
  const prep = fitPreprocessor(trainRows, cleanFeatureCols, numericFeatures, categoricalFeatures);
  const XTrain = transformRows(trainRows, prep);
  const XTest = transformRows(testRows, prep);
  const models = [];
  for (const algo of algorithms) {
    if (taskType === "classification" && algo === "linear_regression") continue;
    if (taskType === "regression" && algo === "logistic_regression") continue;
    const { payload, rawImportances } = fitSingleAlgorithm(
      algo,
      XTrain,
      yTrain,
      taskType,
      prep,
      classLabels,
      positiveClass,
      seed
    );
    const origImp = new Array(cleanFeatureCols.length).fill(0);
    for (let j = 0; j < rawImportances.length; j++) {
      const origIdx = prep.originalFeatureMap[j];
      if (origIdx >= 0) origImp[origIdx] += rawImportances[j];
    }
    const maxImp = Math.max(1e-9, ...origImp);
    const featureImportances = cleanFeatureCols.map((feat, idx) => {
      let dir = 0;
      if (numericFeatures.includes(feat)) {
        const xs = trainRows.map((r) => parseNumeric(r[feat]) ?? prep.imputedNumerics[feat]);
        const ys = yTrain.map((v) => taskType === "classification" ? v === positiveClassIdx ? 1 : 0 : v);
        const mx = xs.reduce((s, a) => s + a, 0) / xs.length;
        const my = ys.reduce((s, a) => s + a, 0) / ys.length;
        let num = 0;
        let dx = 0;
        let dy = 0;
        for (let i = 0; i < xs.length; i++) {
          num += (xs[i] - mx) * (ys[i] - my);
          dx += (xs[i] - mx) ** 2;
          dy += (ys[i] - my) ** 2;
        }
        dir = dx * dy > 1e-12 ? num / Math.sqrt(dx * dy) : 0;
      }
      return {
        feature: feat,
        importance: Math.round(origImp[idx] / maxImp * 1e4) / 1e4,
        signedDirection: Math.round(dir * 1e3) / 1e3
      };
    }).sort((a, b) => b.importance - a.importance);
    let classificationMetrics;
    let regressionMetrics;
    if (taskType === "classification" && classLabels) {
      const yPred = [];
      const probMatrix = [];
      for (let i = 0; i < XTest.length; i++) {
        const res = predictVector(payload, XTest[i]);
        yPred.push(res.value);
        probMatrix.push(res.probs ?? new Array(classLabels.length).fill(1 / classLabels.length));
      }
      classificationMetrics = computeClassificationMetrics(
        yTest,
        yPred,
        probMatrix,
        classLabels,
        positiveClassIdx
      );
    } else {
      const yPred = XTest.map((x) => predictVector(payload, x).value);
      regressionMetrics = computeRegressionMetrics(yTest, yPred);
    }
    const folds = Math.max(2, Math.min(cvFolds, 5, Math.floor(trainRows.length / 6)));
    const foldScores = [];
    for (let f = 0; f < folds; f++) {
      const valFoldRows = [];
      const trFoldRows = [];
      const valFoldY = [];
      const trFoldY = [];
      for (let i = 0; i < trainRows.length; i++) {
        if (i % folds === f) {
          valFoldRows.push(trainRows[i]);
          valFoldY.push(yTrain[i]);
        } else {
          trFoldRows.push(trainRows[i]);
          trFoldY.push(yTrain[i]);
        }
      }
      const foldPrep = fitPreprocessor(trFoldRows, cleanFeatureCols, numericFeatures, categoricalFeatures);
      const foldXTr = transformRows(trFoldRows, foldPrep);
      const foldXVal = transformRows(valFoldRows, foldPrep);
      const { payload: foldPayload } = fitSingleAlgorithm(
        algo,
        foldXTr,
        trFoldY,
        taskType,
        foldPrep,
        classLabels,
        positiveClass,
        seed + f + 1
      );
      if (taskType === "classification") {
        let ok = 0;
        for (let i = 0; i < foldXVal.length; i++) {
          if (predictVector(foldPayload, foldXVal[i]).value === valFoldY[i]) ok++;
        }
        foldScores.push(ok / Math.max(1, foldXVal.length));
      } else {
        const preds = foldXVal.map((x) => predictVector(foldPayload, x).value);
        foldScores.push(computeRegressionMetrics(valFoldY, preds).r2);
      }
    }
    const cvMean = foldScores.reduce((s, v) => s + v, 0) / Math.max(1, foldScores.length);
    const cvStd = Math.sqrt(
      foldScores.reduce((s, v) => s + (v - cvMean) ** 2, 0) / Math.max(1, foldScores.length)
    );
    const limitations = [
      `Trained on ${trainRows.length} rows and evaluated on ${testRows.length} held-out rows; generalization outside the observed feature range is uncertain.`,
      "Model captures statistical associations in the sample data, not causal mechanisms."
    ];
    if (algo === "logistic_regression" || algo === "linear_regression") {
      limitations.push("Linear model assumes additive, monotonic feature effects unless nonlinear interactions are engineered.");
    } else if (algo === "decision_tree") {
      limitations.push("Single decision trees create axis-aligned step boundaries and can exhibit higher variance than ensembles.");
    }
    if (validRows.length < 250) {
      limitations.push(`Modest dataset size (${validRows.length} rows) increases variance across cross-validation folds.`);
    }
    models.push({
      id: `mdl_${algo}_${Date.now()}_${Math.floor(Math.random() * 1e3)}`,
      name: `${ALGORITHM_LABELS[algo]} (${targetColumn})`,
      datasetId,
      datasetName,
      algorithm: algo,
      algorithmLabel: ALGORITHM_LABELS[algo],
      taskType,
      targetColumn,
      featureColumns: cleanFeatureCols,
      numericFeatures,
      categoricalFeatures,
      positiveClass,
      classLabels,
      testSplitRatio,
      cvFolds: folds,
      cvScoreMean: Math.round(cvMean * 1e4) / 1e4,
      cvScoreStd: Math.round(cvStd * 1e4) / 1e4,
      cvMetricName: taskType === "classification" ? "Accuracy" : "R\xB2",
      trainRows: trainRows.length,
      testRows: testRows.length,
      classificationMetrics,
      regressionMetrics,
      featureImportances,
      limitations,
      preprocessingSummary: {
        imputedNumerics: prep.imputedNumerics,
        imputedCategoricals: prep.imputedCategoricals,
        scalers: prep.scalers,
        encodedCategories: prep.encodedCategories
      },
      serializedModel: payload,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    });
  }
  let best = models[0];
  for (const m of models) {
    if (taskType === "classification") {
      const scoreM = (m.classificationMetrics?.f1Score ?? 0) + (m.classificationMetrics?.accuracy ?? 0);
      const scoreB = (best.classificationMetrics?.f1Score ?? 0) + (best.classificationMetrics?.accuracy ?? 0);
      if (scoreM > scoreB) best = m;
    } else {
      if ((m.regressionMetrics?.r2 ?? -999) > (best.regressionMetrics?.r2 ?? -999)) best = m;
    }
  }
  return {
    models,
    bestModelId: best?.id ?? "",
    leakageNotes: [
      "Train/test split performed prior to any preprocessing.",
      "Median/mode imputers, z-score scalers, and one-hot category vocabularies were fitted exclusively on the training partition.",
      `Cross-validation (${cvFolds}-fold) re-fitted preprocessing inside every fold independently.`
    ]
  };
}
function predictWithModel(model, inputRow) {
  const payload = model.serializedModel;
  const prep = {
    numericFeatures: model.numericFeatures,
    categoricalFeatures: model.categoricalFeatures,
    imputedNumerics: model.preprocessingSummary.imputedNumerics,
    imputedCategoricals: model.preprocessingSummary.imputedCategoricals,
    scalers: model.preprocessingSummary.scalers,
    encodedCategories: model.preprocessingSummary.encodedCategories,
    expandedFeatureNames: payload.expandedFeatureNames,
    originalFeatureMap: payload.originalFeatureMap
  };
  const [xVec] = transformRows([inputRow], prep);
  const pred = predictVector(payload, xVec);
  const targetClassIdx = model.taskType === "classification" && model.classLabels && model.positiveClass ? Math.max(0, model.classLabels.indexOf(model.positiveClass)) : 0;
  const evalScalar = (vec) => {
    const r = predictVector(payload, vec);
    if (model.taskType === "regression") return r.value;
    return r.probs ? r.probs[targetClassIdx] : 0;
  };
  const bgRows = payload.backgroundRows.length > 0 ? payload.backgroundRows : [payload.backgroundMeans];
  const baseValue = bgRows.reduce((s, b) => s + evalScalar(b), 0) / bgRows.length;
  const currentScalar = evalScalar(xVec);
  const origShap = new Array(model.featureColumns.length).fill(0);
  if ((payload.kind === "linear_regression" || payload.kind === "logistic_regression") && payload.weights) {
    const w = payload.kind === "linear_regression" ? payload.weights[0] : payload.weights[targetClassIdx];
    const rawContribs = xVec.map((xi, j) => w[j] * (xi - payload.backgroundMeans[j]));
    const sumRaw = rawContribs.reduce((s, c) => s + c, 0);
    const delta = currentScalar - baseValue;
    const scale = Math.abs(sumRaw) > 1e-8 ? delta / sumRaw : 1;
    for (let j = 0; j < rawContribs.length; j++) {
      const origIdx = payload.originalFeatureMap[j];
      if (origIdx >= 0) origShap[origIdx] += rawContribs[j] * scale;
    }
  } else {
    for (let fIdx = 0; fIdx < model.featureColumns.length; fIdx++) {
      const expandedColsForFeat = [];
      for (let j = 0; j < payload.originalFeatureMap.length; j++) {
        if (payload.originalFeatureMap[j] === fIdx) expandedColsForFeat.push(j);
      }
      let contribSum = 0;
      const sampleCount = Math.min(12, bgRows.length);
      for (let b = 0; b < sampleCount; b++) {
        const bg = bgRows[b];
        const bgPlus = [...bg];
        for (const j of expandedColsForFeat) bgPlus[j] = xVec[j];
        const forward = evalScalar(bgPlus) - evalScalar(bg);
        const xMinus = [...xVec];
        for (const j of expandedColsForFeat) xMinus[j] = bg[j];
        const backward = currentScalar - evalScalar(xMinus);
        contribSum += 0.5 * (forward + backward);
      }
      origShap[fIdx] = contribSum / Math.max(1, sampleCount);
    }
    const sumShap = origShap.reduce((s, v) => s + v, 0);
    const targetDelta = currentScalar - baseValue;
    if (Math.abs(sumShap) > 1e-9) {
      const factor = targetDelta / sumShap;
      for (let i = 0; i < origShap.length; i++) origShap[i] *= factor;
    }
  }
  const shapContributions = model.featureColumns.map((feature, idx) => {
    const rawVal = inputRow[feature];
    const safeVal = typeof rawVal === "boolean" ? String(rawVal) : rawVal ?? null;
    return {
      feature,
      rawValue: safeVal,
      contribution: Math.round(origShap[idx] * 1e4) / 1e4
    };
  }).sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution));
  const topDrivers = shapContributions.slice(0, 3);
  const driverText = topDrivers.map(
    (d) => `"${d.feature}" (${d.rawValue ?? "missing"}, ${d.contribution >= 0 ? "+" : ""}${d.contribution.toFixed(3)})`
  ).join(", ");
  if (model.taskType === "classification" && model.classLabels) {
    const predictedLabel = model.classLabels[pred.value] ?? model.classLabels[0];
    const probs = pred.probs ?? new Array(model.classLabels.length).fill(1 / model.classLabels.length);
    const classProbabilities = model.classLabels.map((label, i) => ({
      label,
      probability: Math.round(probs[i] * 1e4) / 1e4
    }));
    const targetProb = probs[targetClassIdx];
    const plainLanguageExplanation2 = `Model predicts "${predictedLabel}" (${(probs[pred.value] * 100).toFixed(1)}% confidence; P(${model.positiveClass ?? predictedLabel}) = ${(targetProb * 100).toFixed(1)}% vs baseline ${(baseValue * 100).toFixed(1)}%). Primary contributing inputs: ${driverText}.`;
    return {
      predictedValue: predictedLabel,
      probability: Math.round(targetProb * 1e4) / 1e4,
      classProbabilities,
      shapContributions,
      baseValue: Math.round(baseValue * 1e4) / 1e4,
      plainLanguageExplanation: plainLanguageExplanation2
    };
  }
  const predNum = Math.round(pred.value * 1e3) / 1e3;
  const plainLanguageExplanation = `Model predicts ${model.targetColumn} = ${predNum} (vs training baseline ${baseValue.toFixed(2)}). Largest shifts came from ${driverText}.`;
  return {
    predictedValue: predNum,
    shapContributions,
    baseValue: Math.round(baseValue * 1e3) / 1e3,
    plainLanguageExplanation
  };
}
function computeExplainability(model, rows) {
  const sampleStep = Math.max(1, Math.floor(rows.length / 30));
  const evalRows = rows.filter((_, i) => i % sampleStep === 0).slice(0, 30);
  const absTotals = {};
  for (const f of model.featureColumns) absTotals[f] = 0;
  const sampleExplanations = evalRows.map((row, idx) => {
    const res = predictWithModel(model, row);
    for (const c of res.shapContributions) {
      absTotals[c.feature] = (absTotals[c.feature] ?? 0) + Math.abs(c.contribution);
    }
    const rawTarget = row[model.targetColumn];
    return {
      rowIndex: idx * sampleStep,
      actualTarget: typeof rawTarget === "boolean" ? String(rawTarget) : rawTarget ?? null,
      predictedValue: res.predictedValue,
      probability: res.probability,
      baseValue: res.baseValue,
      contributions: res.shapContributions.map((c) => ({
        feature: c.feature,
        value: c.rawValue,
        shapValue: c.contribution
      })),
      narrative: res.plainLanguageExplanation
    };
  });
  const impMap = new Map(model.featureImportances.map((f) => [f.feature, f]));
  const globalFeatures = model.featureColumns.map((feature) => {
    const meanAbsShap = evalRows.length > 0 ? Math.round(absTotals[feature] / evalRows.length * 1e4) / 1e4 : 0;
    const imp = impMap.get(feature);
    const dir = imp?.signedDirection ?? 0;
    const dirText = Math.abs(dir) < 0.08 ? "non-linear or mixed association" : dir > 0 ? "generally moves predictions upward as values increase" : "generally moves predictions downward as values increase";
    return {
      feature,
      meanAbsShap,
      modelImportance: imp?.importance ?? 0,
      directionCorrelation: dir,
      summaryText: `Mean |SHAP| impact of ${meanAbsShap.toFixed(4)}; ${dirText} (r = ${dir.toFixed(2)}).`
    };
  }).sort((a, b) => b.meanAbsShap - a.meanAbsShap);
  return {
    modelId: model.id,
    modelName: model.name,
    globalFeatures,
    sampleExplanations: sampleExplanations.slice(0, 12),
    causationDisclaimer: "Important: Feature importance and SHAP attributions quantify how inputs influence this statistical model\u2019s predictions. They reflect observational correlation in the training data and do NOT prove cause-and-effect relationships."
  };
}

// src/engine/anomaly.ts
function createRng3(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = a + 1831565813 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function cFactor(n) {
  if (n <= 1) return 0;
  if (n === 2) return 1;
  return 2 * (Math.log(n - 1) + 0.5772156649) - 2 * (n - 1) / n;
}
function buildIsoTree(data, depth, maxDepth, rng) {
  const n = data.length;
  if (depth >= maxDepth || n <= 1) return { size: n };
  const d = data[0].length;
  const f = Math.floor(rng() * d);
  let min = data[0][f];
  let max = data[0][f];
  for (let i = 1; i < n; i++) {
    if (data[i][f] < min) min = data[i][f];
    if (data[i][f] > max) max = data[i][f];
  }
  if (Math.abs(max - min) < 1e-9) return { size: n };
  const splitValue = min + rng() * (max - min);
  const leftData = [];
  const rightData = [];
  for (const row of data) {
    if (row[f] < splitValue) leftData.push(row);
    else rightData.push(row);
  }
  return {
    size: n,
    splitFeature: f,
    splitValue,
    left: buildIsoTree(leftData, depth + 1, maxDepth, rng),
    right: buildIsoTree(rightData, depth + 1, maxDepth, rng)
  };
}
function pathLength(x, node, depth) {
  if (!node.left || !node.right || node.splitFeature === void 0 || node.splitValue === void 0) {
    return depth + cFactor(node.size);
  }
  if (x[node.splitFeature] < node.splitValue) return pathLength(x, node.left, depth + 1);
  return pathLength(x, node.right, depth + 1);
}
function project2D(X) {
  const n = X.length;
  const d = X[0]?.length ?? 0;
  if (n === 0 || d === 0) return { coords: [], varianceExplained: [0, 0] };
  if (d === 1) return { coords: X.map((r) => [r[0], 0]), varianceExplained: [100, 0] };
  const cov = Array.from({ length: d }, () => new Array(d).fill(0));
  for (let i = 0; i < n; i++) {
    for (let a = 0; a < d; a++) {
      for (let b = a; b < d; b++) {
        cov[a][b] += X[i][a] * X[i][b];
      }
    }
  }
  const denom = Math.max(1, n - 1);
  let totalVar = 0;
  for (let a = 0; a < d; a++) {
    for (let b = a; b < d; b++) {
      cov[a][b] /= denom;
      cov[b][a] = cov[a][b];
    }
    totalVar += cov[a][a];
  }
  const powerIteration = (mat) => {
    let v = Array.from({ length: d }, (_, i) => (i % 2 === 0 ? 1 : -0.7) / Math.sqrt(d));
    for (let iter = 0; iter < 35; iter++) {
      const next = new Array(d).fill(0);
      for (let r = 0; r < d; r++) {
        for (let c = 0; c < d; c++) next[r] += mat[r][c] * v[c];
      }
      const norm = Math.sqrt(next.reduce((s, val) => s + val * val, 0));
      if (norm < 1e-12) break;
      v = next.map((val) => val / norm);
    }
    const mv = new Array(d).fill(0);
    for (let r = 0; r < d; r++) for (let c = 0; c < d; c++) mv[r] += mat[r][c] * v[c];
    const eig = v.reduce((s, val, idx) => s + val * mv[idx], 0);
    return { vec: v, eig: Math.max(0, eig) };
  };
  const pc1 = powerIteration(cov);
  const cov2 = cov.map((row, r) => row.map((val, c) => val - pc1.eig * pc1.vec[r] * pc1.vec[c]));
  const pc2 = powerIteration(cov2);
  const coords = X.map((row) => [
    row.reduce((s, v, j) => s + v * pc1.vec[j], 0),
    row.reduce((s, v, j) => s + v * pc2.vec[j], 0)
  ]);
  const v1 = totalVar > 1e-9 ? Math.round(pc1.eig / totalVar * 1e3) / 10 : 50;
  const v2 = totalVar > 1e-9 ? Math.round(pc2.eig / totalVar * 1e3) / 10 : 25;
  return { coords, varianceExplained: [v1, v2] };
}
function detectAnomalies(params) {
  const { rows, columns, algorithm, contamination, seed = 42 } = params;
  const numericCols = columns.filter((c) => {
    const vals = rows.map((r) => r[c]).filter((v) => !isMissing(v));
    if (vals.length === 0) return false;
    return vals.filter((v) => parseNumeric(v) !== null).length / vals.length >= 0.85;
  });
  if (numericCols.length === 0) {
    throw new Error("Anomaly detection requires at least one numeric feature column.");
  }
  const rawMatrix = rows.map(() => new Array(numericCols.length).fill(0));
  const stats = [];
  for (let cIdx = 0; cIdx < numericCols.length; cIdx++) {
    const col = numericCols[cIdx];
    const valid = rows.map((r) => parseNumeric(r[col])).filter((v) => v !== null);
    const sorted = [...valid].sort((a, b) => a - b);
    const med = sorted.length > 0 ? quantile(sorted, 0.5) : 0;
    const filled = rows.map((r) => parseNumeric(r[col]) ?? med);
    const mean = filled.reduce((s, x) => s + x, 0) / Math.max(1, filled.length);
    const std = Math.sqrt(
      filled.reduce((s, x) => s + (x - mean) ** 2, 0) / Math.max(1, filled.length - 1)
    );
    const safeStd = std > 1e-8 ? std : 1;
    stats.push({ mean, std: safeStd, median: med });
    for (let i = 0; i < rows.length; i++) {
      rawMatrix[i][cIdx] = (filled[i] - mean) / safeStd;
    }
  }
  const n = rawMatrix.length;
  let scores = new Array(n).fill(0);
  if (algorithm === "isolation_forest") {
    const rng = createRng3(seed);
    const nTrees = 80;
    const sampleSize = Math.min(256, n);
    const maxDepth = Math.ceil(Math.log2(Math.max(2, sampleSize)));
    const forest = [];
    for (let t = 0; t < nTrees; t++) {
      const sample = [];
      for (let i = 0; i < sampleSize; i++) {
        sample.push(rawMatrix[Math.floor(rng() * n)]);
      }
      forest.push(buildIsoTree(sample, 0, maxDepth, rng));
    }
    const cPsi = Math.max(1e-6, cFactor(sampleSize));
    scores = rawMatrix.map((x) => {
      const avgPath = forest.reduce((s, tree) => s + pathLength(x, tree, 0), 0) / nTrees;
      return Math.pow(2, -avgPath / cPsi);
    });
  } else if (algorithm === "lof") {
    const k = Math.max(3, Math.min(12, n - 1));
    const distMat = Array.from({ length: n }, () => new Array(n).fill(0));
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let sq = 0;
        for (let d = 0; d < numericCols.length; d++) {
          const diff = rawMatrix[i][d] - rawMatrix[j][d];
          sq += diff * diff;
        }
        const dist = Math.sqrt(sq);
        distMat[i][j] = dist;
        distMat[j][i] = dist;
      }
    }
    const kDist = new Array(n).fill(0);
    const kNeighbors = new Array(n);
    for (let i = 0; i < n; i++) {
      const sorted = distMat[i].map((dist, idx) => ({ dist, idx })).filter((x) => x.idx !== i).sort((a, b) => a.dist - b.dist);
      kDist[i] = sorted[k - 1].dist;
      kNeighbors[i] = sorted.slice(0, k).map((x) => x.idx);
    }
    const lrd = new Array(n).fill(1);
    for (let i = 0; i < n; i++) {
      let sumReach = 0;
      for (const nb of kNeighbors[i]) {
        sumReach += Math.max(kDist[nb], distMat[i][nb]);
      }
      lrd[i] = sumReach > 1e-9 ? k / sumReach : 1;
    }
    const rawLof = new Array(n).fill(1);
    for (let i = 0; i < n; i++) {
      let sumRatio = 0;
      for (const nb of kNeighbors[i]) sumRatio += lrd[nb] / Math.max(1e-9, lrd[i]);
      rawLof[i] = sumRatio / k;
    }
    scores = rawLof.map((v) => 1 / (1 + Math.exp(-2.2 * (v - 1.35))));
  } else {
    scores = rawMatrix.map((x) => {
      const maxZ = Math.max(...x.map((v) => Math.abs(v)));
      const rmsZ = Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
      const composite = 0.6 * maxZ + 0.4 * rmsZ;
      return 1 / (1 + Math.exp(-1.5 * (composite - 2.3)));
    });
  }
  const sortedScores = [...scores].sort((a, b) => a - b);
  const threshold = quantile(sortedScores, 1 - contamination);
  const { coords } = project2D(rawMatrix);
  const records = rows.map((row, idx) => {
    const score = Math.round(scores[idx] * 1e4) / 1e4;
    const isAnomaly = score >= threshold;
    let worstCol = numericCols[0];
    let worstZ = 0;
    for (let c = 0; c < numericCols.length; c++) {
      const z = rawMatrix[idx][c];
      if (Math.abs(z) > Math.abs(worstZ)) {
        worstZ = z;
        worstCol = numericCols[c];
      }
    }
    const reason = isAnomaly ? `Extreme deviation in "${worstCol}" (${worstZ >= 0 ? "+" : ""}${worstZ.toFixed(2)}\u03C3 from mean)` : `Within nominal multivariate distribution (peak ${worstZ >= 0 ? "+" : ""}${worstZ.toFixed(2)}\u03C3)`;
    return {
      rowIndex: idx,
      score,
      isAnomaly,
      reason,
      row,
      projectionX: Math.round((coords[idx]?.[0] ?? 0) * 1e3) / 1e3,
      projectionY: Math.round((coords[idx]?.[1] ?? 0) * 1e3) / 1e3
    };
  });
  const anomalyRecords = records.filter((r) => r.isAnomaly);
  const normalRecords = records.filter((r) => !r.isAnomaly);
  const featureDeviationSummary = numericCols.map((feat, cIdx) => {
    const meanNorm = normalRecords.length > 0 ? normalRecords.reduce(
      (s, r) => s + (parseNumeric(r.row[feat]) ?? stats[cIdx].median),
      0
    ) / normalRecords.length : stats[cIdx].mean;
    const meanAnom = anomalyRecords.length > 0 ? anomalyRecords.reduce(
      (s, r) => s + (parseNumeric(r.row[feat]) ?? stats[cIdx].median),
      0
    ) / anomalyRecords.length : stats[cIdx].mean;
    const zShift = (meanAnom - meanNorm) / stats[cIdx].std;
    return {
      feature: feat,
      meanNormal: Math.round(meanNorm * 100) / 100,
      meanAnomaly: Math.round(meanAnom * 100) / 100,
      zShift: Math.round(zShift * 100) / 100
    };
  }).sort((a, b) => Math.abs(b.zShift) - Math.abs(a.zShift));
  const algoNames = {
    isolation_forest: "Isolation Forest (80 Trees)",
    lof: "Local Outlier Factor (k-NN Density)",
    statistical_zscore: "Multivariate Statistical Z-Score"
  };
  return {
    algorithm,
    algorithmLabel: algoNames[algorithm],
    contamination,
    totalRows: n,
    anomalyCount: anomalyRecords.length,
    anomalyPct: Math.round(anomalyRecords.length / Math.max(1, n) * 1e3) / 10,
    scoreThreshold: Math.round(threshold * 1e4) / 1e4,
    featureColumns: numericCols,
    records: [...records].sort((a, b) => b.score - a.score),
    scoreDistribution: buildHistogram(scores, 12),
    featureDeviationSummary
  };
}

// src/engine/clustering.ts
function createRng4(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = a + 1831565813 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function sqDist(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    s += d * d;
  }
  return s;
}
function runKMeans(X, k, seed) {
  const n = X.length;
  const d = X[0].length;
  const rng = createRng4(seed);
  const centroids = [[...X[Math.floor(rng() * n)]]];
  for (let c = 1; c < k; c++) {
    const dists = X.map((pt) => {
      let minD = Infinity;
      for (const cent of centroids) {
        const dd = sqDist(pt, cent);
        if (dd < minD) minD = dd;
      }
      return minD;
    });
    const total = dists.reduce((s, v) => s + v, 0);
    let r = rng() * total;
    let picked = 0;
    for (let i = 0; i < n; i++) {
      r -= dists[i];
      if (r <= 0) {
        picked = i;
        break;
      }
    }
    centroids.push([...X[picked]]);
  }
  let assignments = new Array(n).fill(0);
  for (let iter = 0; iter < 40; iter++) {
    let changed = false;
    for (let i = 0; i < n; i++) {
      let bestC = 0;
      let bestD = Infinity;
      for (let c = 0; c < k; c++) {
        const dd = sqDist(X[i], centroids[c]);
        if (dd < bestD) {
          bestD = dd;
          bestC = c;
        }
      }
      if (assignments[i] !== bestC) {
        assignments[i] = bestC;
        changed = true;
      }
    }
    const counts = new Array(k).fill(0);
    const sums = Array.from({ length: k }, () => new Array(d).fill(0));
    for (let i = 0; i < n; i++) {
      const c = assignments[i];
      counts[c]++;
      for (let j = 0; j < d; j++) sums[c][j] += X[i][j];
    }
    for (let c = 0; c < k; c++) {
      if (counts[c] > 0) {
        for (let j = 0; j < d; j++) centroids[c][j] = sums[c][j] / counts[c];
      }
    }
    if (!changed) break;
  }
  let inertia = 0;
  for (let i = 0; i < n; i++) {
    inertia += sqDist(X[i], centroids[assignments[i]]);
  }
  return { assignments, centroids, inertia };
}
function runHierarchical(X, k) {
  const n = X.length;
  const d = X[0].length;
  const step = Math.max(1, Math.floor(n / 220));
  const subIndices = Array.from({ length: n }, (_, i) => i).filter((i) => i % step === 0).slice(0, 220);
  let clusters = subIndices.map((idx) => ({
    members: [idx],
    centroid: [...X[idx]]
  }));
  while (clusters.length > k) {
    let bestI = 0;
    let bestJ = 1;
    let bestCost = Infinity;
    for (let i = 0; i < clusters.length; i++) {
      for (let j = i + 1; j < clusters.length; j++) {
        const nA = clusters[i].members.length;
        const nB = clusters[j].members.length;
        const cost = nA * nB / (nA + nB) * sqDist(clusters[i].centroid, clusters[j].centroid);
        if (cost < bestCost) {
          bestCost = cost;
          bestI = i;
          bestJ = j;
        }
      }
    }
    const a = clusters[bestI];
    const b = clusters[bestJ];
    const mergedMembers = [...a.members, ...b.members];
    const mergedCentroid = new Array(d).fill(0);
    for (const mIdx of mergedMembers) {
      for (let j = 0; j < d; j++) mergedCentroid[j] += X[mIdx][j];
    }
    for (let j = 0; j < d; j++) mergedCentroid[j] /= mergedMembers.length;
    clusters = clusters.filter((_, idx) => idx !== bestI && idx !== bestJ);
    clusters.push({ members: mergedMembers, centroid: mergedCentroid });
  }
  const centroids = clusters.map((c) => c.centroid);
  const assignments = X.map((pt) => {
    let bestC = 0;
    let bestD = Infinity;
    for (let c = 0; c < centroids.length; c++) {
      const dd = sqDist(pt, centroids[c]);
      if (dd < bestD) {
        bestD = dd;
        bestC = c;
      }
    }
    return bestC;
  });
  let inertia = 0;
  for (let i = 0; i < n; i++) inertia += sqDist(X[i], centroids[assignments[i]]);
  return { assignments, centroids, inertia };
}
function computeSilhouette(X, assignments, k) {
  const n = X.length;
  if (k <= 1 || n <= k) return 0;
  const step = Math.max(1, Math.floor(n / 240));
  const sampleIdx = Array.from({ length: n }, (_, i) => i).filter((i) => i % step === 0);
  let sumSil = 0;
  let validCount = 0;
  for (const i of sampleIdx) {
    const ownC = assignments[i];
    let aSum = 0;
    let aCount = 0;
    const bSums = new Array(k).fill(0);
    const bCounts = new Array(k).fill(0);
    for (const j of sampleIdx) {
      if (i === j) continue;
      const dist = Math.sqrt(sqDist(X[i], X[j]));
      const c = assignments[j];
      if (c === ownC) {
        aSum += dist;
        aCount++;
      } else {
        bSums[c] += dist;
        bCounts[c]++;
      }
    }
    if (aCount === 0) continue;
    const a = aSum / aCount;
    let b = Infinity;
    for (let c = 0; c < k; c++) {
      if (c !== ownC && bCounts[c] > 0) {
        const avg = bSums[c] / bCounts[c];
        if (avg < b) b = avg;
      }
    }
    if (!Number.isFinite(b)) continue;
    sumSil += (b - a) / Math.max(a, b, 1e-9);
    validCount++;
  }
  return validCount > 0 ? Math.round(sumSil / validCount * 1e4) / 1e4 : 0;
}
function runClustering(params) {
  const { rows, columns, selectedFeatures, algorithm, k, seed = 42 } = params;
  const numericCols = (selectedFeatures && selectedFeatures.length > 0 ? selectedFeatures : columns).filter(
    (c) => {
      const vals = rows.map((r) => r[c]).filter((v) => !isMissing(v));
      if (vals.length === 0) return false;
      return vals.filter((v) => parseNumeric(v) !== null).length / vals.length >= 0.85;
    }
  );
  if (numericCols.length < 2) {
    throw new Error("Clustering and PCA require at least 2 numeric columns.");
  }
  const n = rows.length;
  const rawMatrix = rows.map(() => new Array(numericCols.length).fill(0));
  const scaledMatrix = rows.map(() => new Array(numericCols.length).fill(0));
  const colStats = [];
  for (let cIdx = 0; cIdx < numericCols.length; cIdx++) {
    const col = numericCols[cIdx];
    const valid = rows.map((r) => parseNumeric(r[col])).filter((v) => v !== null);
    const med = valid.length > 0 ? quantile([...valid].sort((a, b) => a - b), 0.5) : 0;
    const filled = rows.map((r) => parseNumeric(r[col]) ?? med);
    const mean = filled.reduce((s, x) => s + x, 0) / Math.max(1, filled.length);
    const std = Math.sqrt(
      filled.reduce((s, x) => s + (x - mean) ** 2, 0) / Math.max(1, filled.length - 1)
    );
    const safeStd = std > 1e-8 ? std : 1;
    colStats.push({ mean, std: safeStd });
    for (let i = 0; i < n; i++) {
      rawMatrix[i][cIdx] = filled[i];
      scaledMatrix[i][cIdx] = (filled[i] - mean) / safeStd;
    }
  }
  const safeK = Math.max(2, Math.min(8, k, n - 1));
  const mainResult = algorithm === "kmeans" ? runKMeans(scaledMatrix, safeK, seed) : runHierarchical(scaledMatrix, safeK);
  const silhouetteScore = computeSilhouette(scaledMatrix, mainResult.assignments, safeK);
  const elbowCurve = [];
  const maxK = Math.min(7, n - 1);
  for (let ek = 2; ek <= maxK; ek++) {
    const res = ek === safeK ? mainResult : algorithm === "kmeans" ? runKMeans(scaledMatrix, ek, seed) : runHierarchical(scaledMatrix, ek);
    const sil = ek === safeK ? silhouetteScore : computeSilhouette(scaledMatrix, res.assignments, ek);
    elbowCurve.push({
      k: ek,
      inertia: Math.round(res.inertia * 100) / 100,
      silhouette: sil
    });
  }
  const { coords, varianceExplained } = project2D(scaledMatrix);
  const points = rows.map((row, idx) => ({
    rowIndex: idx,
    clusterId: mainResult.assignments[idx],
    pc1: Math.round((coords[idx]?.[0] ?? 0) * 1e3) / 1e3,
    pc2: Math.round((coords[idx]?.[1] ?? 0) * 1e3) / 1e3,
    row
  }));
  const profiles = [];
  for (let c = 0; c < safeK; c++) {
    const memberIdx = mainResult.assignments.map((a, idx) => a === c ? idx : -1).filter((idx) => idx !== -1);
    const centroid = {};
    const distinguishingFeatures = [];
    for (let j = 0; j < numericCols.length; j++) {
      const col = numericCols[j];
      const meanRaw = memberIdx.length > 0 ? memberIdx.reduce((s, idx) => s + rawMatrix[idx][j], 0) / memberIdx.length : colStats[j].mean;
      centroid[col] = Math.round(meanRaw * 100) / 100;
      const zScore = (meanRaw - colStats[j].mean) / colStats[j].std;
      distinguishingFeatures.push({
        feature: col,
        zScore: Math.round(zScore * 100) / 100,
        mean: Math.round(meanRaw * 100) / 100
      });
    }
    distinguishingFeatures.sort((a, b) => Math.abs(b.zScore) - Math.abs(a.zScore));
    const topTrait = distinguishingFeatures[0];
    const traitTag = topTrait && Math.abs(topTrait.zScore) >= 0.35 ? `${topTrait.zScore > 0 ? "High" : "Low"} ${topTrait.feature}` : "Balanced Profile";
    profiles.push({
      clusterId: c,
      label: `Cluster ${c + 1} (${traitTag})`,
      size: memberIdx.length,
      pct: Math.round(memberIdx.length / Math.max(1, n) * 1e3) / 10,
      centroid,
      distinguishingFeatures: distinguishingFeatures.slice(0, 5)
    });
  }
  return {
    algorithm,
    algorithmLabel: algorithm === "kmeans" ? "K-Means++ Clustering" : "Agglomerative Hierarchical Clustering (Ward)",
    k: safeK,
    featureColumns: numericCols,
    silhouetteScore,
    inertia: Math.round(mainResult.inertia * 100) / 100,
    elbowCurve,
    pcaVarianceExplained: varianceExplained,
    points,
    profiles,
    assignments: mainResult.assignments
  };
}

// server.ts
dotenv.config();
var PORT = Number(process.env.PORT) || 3e3;
var MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
var MAX_ROWS_ALLOWED = 8e3;
var MODELS_DIR = path.resolve(process.cwd(), "data", "models");
function ensureModelsDir() {
  if (!fs.existsSync(MODELS_DIR)) {
    fs.mkdirSync(MODELS_DIR, { recursive: true });
  }
}
function resolveSafeModelPath(id) {
  if (!/^[a-zA-Z0-9_-]{4,96}$/.test(id)) return null;
  const resolved = path.resolve(MODELS_DIR, `${id}.json`);
  if (!resolved.startsWith(MODELS_DIR + path.sep)) return null;
  return resolved;
}
var upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES }
});
async function startServer() {
  ensureModelsDir();
  const app = express();
  app.use(express.json({ limit: "25mb" }));
  app.get("/api/health", async (_req, res) => {
    const pythonUrl = process.env.PYTHON_ML_URL?.trim();
    let pythonHealthy = false;
    if (pythonUrl) {
      try {
        const parsed = new URL(pythonUrl);
        if (parsed.protocol === "http:" || parsed.protocol === "https:") {
          const resp = await fetch(`${parsed.origin}/health`, { signal: AbortSignal.timeout(1500) });
          pythonHealthy = resp.ok;
        }
      } catch {
        pythonHealthy = false;
      }
    }
    res.json({
      status: "ok",
      engine: "Node.js / TypeScript Statistical & ML Engine",
      pythonServiceConfigured: Boolean(pythonUrl),
      pythonServiceHealthy: pythonHealthy,
      maxUploadMb: 15,
      maxRows: MAX_ROWS_ALLOWED
    });
  });
  app.get("/api/datasets/samples", (_req, res) => {
    const samples = getSampleDatasets().map((s) => s.meta);
    res.json({ samples });
  });
  app.get("/api/datasets/samples/:id", (req, res) => {
    const bundle = getSampleDatasetById(req.params.id);
    if (!bundle) {
      res.status(404).json({ error: "Sample dataset not found." });
      return;
    }
    const { rows } = normalizeRowValues(bundle.rows, bundle.columns);
    const profile = profileDataset(rows, bundle.columns);
    const active = {
      meta: {
        ...bundle.meta,
        rowCount: rows.length,
        columnCount: bundle.columns.length
      },
      columns: bundle.columns,
      rows,
      profile,
      cleaningHistory: []
    };
    res.json(active);
  });
  app.post("/api/upload", upload.single("file"), (req, res) => {
    try {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: "No file uploaded. Please select a CSV or Excel (.xlsx/.xls) file." });
        return;
      }
      const ext = path.extname(file.originalname).toLowerCase();
      if (![".csv", ".xlsx", ".xls"].includes(ext)) {
        res.status(400).json({ error: "Unsupported file format. Only .csv, .xlsx, and .xls files are allowed." });
        return;
      }
      let rawRows = [];
      let columns = [];
      if (ext === ".csv") {
        const text = file.buffer.toString("utf-8");
        const parsed = Papa.parse(text, {
          header: true,
          skipEmptyLines: true,
          dynamicTyping: false
        });
        if (parsed.errors.length > 0 && parsed.data.length === 0) {
          res.status(400).json({ error: `CSV parsing failed: ${parsed.errors[0].message}` });
          return;
        }
        columns = (parsed.meta.fields ?? []).map((c) => c.trim()).filter(Boolean);
        rawRows = parsed.data.slice(0, MAX_ROWS_ALLOWED).map((r) => {
          const out = {};
          for (const col of columns) {
            const val = r[col];
            out[col] = val === void 0 ? null : val;
          }
          return out;
        });
      } else {
        const wb = XLSX.read(file.buffer, { type: "buffer" });
        const firstSheet = wb.SheetNames[0];
        if (!firstSheet) {
          res.status(400).json({ error: "Uploaded Excel workbook contains no sheets." });
          return;
        }
        const sheet = wb.Sheets[firstSheet];
        const jsonRows = XLSX.utils.sheet_to_json(sheet, { defval: null });
        if (jsonRows.length === 0) {
          res.status(400).json({ error: "Uploaded Excel sheet is empty." });
          return;
        }
        columns = Object.keys(jsonRows[0]).map((c) => c.trim()).filter(Boolean);
        rawRows = jsonRows.slice(0, MAX_ROWS_ALLOWED).map((r) => {
          const out = {};
          for (const col of columns) {
            const val = r[col];
            out[col] = val === void 0 ? null : val;
          }
          return out;
        });
      }
      if (columns.length < 2 || rawRows.length < 5) {
        res.status(400).json({
          error: "Dataset must contain at least 2 columns and 5 valid rows for analysis."
        });
        return;
      }
      const { rows } = normalizeRowValues(rawRows, columns);
      const profile = profileDataset(rows, columns);
      const baseName = path.basename(file.originalname, ext).replace(/[_-]+/g, " ").trim();
      const active = {
        meta: {
          id: `upload_${Date.now()}`,
          name: baseName || "Uploaded Dataset",
          domain: "User Uploaded Dataset",
          description: `Uploaded ${ext.toUpperCase().slice(1)} file (${file.originalname}) with ${rows.length} rows and ${columns.length} columns.`,
          sourceLabel: "User Upload",
          suitableAnalyses: ["EDA", "Data Cleaning", "Predictive ML", "Anomaly Detection", "Clustering"],
          rowCount: rows.length,
          columnCount: columns.length,
          createdAt: (/* @__PURE__ */ new Date()).toISOString()
        },
        columns,
        rows,
        profile,
        cleaningHistory: []
      };
      res.json(active);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to parse uploaded file.";
      res.status(500).json({ error: msg });
    }
  });
  app.post("/api/datasets/clean", (req, res) => {
    try {
      const { rows, columns, operation, targetColumn } = req.body;
      if (!Array.isArray(rows) || !Array.isArray(columns)) {
        res.status(400).json({ error: "Invalid dataset payload." });
        return;
      }
      const cleaned = applyCleaningOperation(rows, columns, operation, targetColumn);
      const profile = profileDataset(cleaned.rows, columns);
      res.json({ rows: cleaned.rows, profile, logMessage: cleaned.logMessage });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Cleaning failed." });
    }
  });
  app.post("/api/ml/eda", (req, res) => {
    try {
      const { rows, columns } = req.body;
      if (!Array.isArray(rows) || !Array.isArray(columns) || rows.length === 0) {
        res.status(400).json({ error: "Valid dataset rows and columns are required for EDA." });
        return;
      }
      const profile = profileDataset(rows, columns);
      const eda = computeEDA(rows, profile);
      res.json({ profile, eda });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "EDA calculation failed." });
    }
  });
  app.post("/api/ml/train", (req, res) => {
    try {
      const {
        datasetId,
        datasetName,
        rows,
        targetColumn,
        featureColumns,
        taskType,
        algorithms,
        testSplitRatio = 0.2,
        cvFolds = 3,
        seed = 42
      } = req.body;
      if (!Array.isArray(rows) || rows.length < 20) {
        res.status(400).json({ error: "At least 20 dataset rows are required for model training." });
        return;
      }
      if (!targetColumn || !Array.isArray(featureColumns) || featureColumns.length === 0) {
        res.status(400).json({ error: "Target column and at least one feature column are required." });
        return;
      }
      const safeSplit = Math.min(0.4, Math.max(0.1, Number(testSplitRatio) || 0.2));
      const safeFolds = Math.min(5, Math.max(2, Math.round(Number(cvFolds) || 3)));
      const result = trainPredictiveModels({
        datasetId: String(datasetId || "dataset"),
        datasetName: String(datasetName || "Dataset"),
        rows: rows.slice(0, MAX_ROWS_ALLOWED),
        targetColumn,
        featureColumns,
        taskType,
        algorithms,
        testSplitRatio: safeSplit,
        cvFolds: safeFolds,
        seed: Number(seed) || 42
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Model training failed." });
    }
  });
  app.post("/api/ml/predict", (req, res) => {
    try {
      const { model, inputRow } = req.body;
      if (!model || !model.serializedModel || !inputRow) {
        res.status(400).json({ error: "Valid trained model and input row are required." });
        return;
      }
      const prediction = predictWithModel(model, inputRow);
      res.json(prediction);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Prediction failed." });
    }
  });
  app.post("/api/ml/explain", (req, res) => {
    try {
      const { model, rows } = req.body;
      if (!model || !Array.isArray(rows) || rows.length === 0) {
        res.status(400).json({ error: "Trained model and dataset rows are required." });
        return;
      }
      const result = computeExplainability(model, rows);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Explainability computation failed." });
    }
  });
  app.post("/api/ml/anomaly", (req, res) => {
    try {
      const { rows, columns, algorithm = "isolation_forest", contamination = 0.05, seed = 42 } = req.body;
      if (!Array.isArray(rows) || rows.length < 10) {
        res.status(400).json({ error: "At least 10 rows are required for anomaly detection." });
        return;
      }
      const safeContam = Math.min(0.25, Math.max(0.01, Number(contamination) || 0.05));
      const result = detectAnomalies({
        rows: rows.slice(0, MAX_ROWS_ALLOWED),
        columns,
        algorithm,
        contamination: safeContam,
        seed: Number(seed) || 42
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Anomaly detection failed." });
    }
  });
  app.post("/api/ml/cluster", (req, res) => {
    try {
      const { rows, columns, selectedFeatures, algorithm = "kmeans", k = 3, seed = 42 } = req.body;
      if (!Array.isArray(rows) || rows.length < 10) {
        res.status(400).json({ error: "At least 10 rows are required for clustering." });
        return;
      }
      const result = runClustering({
        rows: rows.slice(0, MAX_ROWS_ALLOWED),
        columns,
        selectedFeatures,
        algorithm,
        k: Math.min(8, Math.max(2, Math.round(Number(k) || 3))),
        seed: Number(seed) || 42
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Clustering failed." });
    }
  });
  app.get("/api/workspace/models", (_req, res) => {
    try {
      ensureModelsDir();
      const files = fs.readdirSync(MODELS_DIR).filter((f) => f.endsWith(".json"));
      const models = [];
      for (const file of files) {
        const resolved = path.resolve(MODELS_DIR, file);
        if (!resolved.startsWith(MODELS_DIR + path.sep)) continue;
        const content = fs.readFileSync(resolved, "utf-8");
        models.push(JSON.parse(content));
      }
      models.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      res.json({ models });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Failed to list saved models." });
    }
  });
  app.post("/api/workspace/models", (req, res) => {
    try {
      ensureModelsDir();
      const model = req.body;
      if (!model || !model.id || !model.algorithm) {
        res.status(400).json({ error: "Invalid model artifact." });
        return;
      }
      const safePath = resolveSafeModelPath(model.id);
      if (!safePath) {
        res.status(400).json({ error: "Invalid model identifier format." });
        return;
      }
      fs.writeFileSync(safePath, JSON.stringify(model, null, 2), "utf-8");
      res.json({ saved: true, id: model.id });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Failed to save model." });
    }
  });
  app.delete("/api/workspace/models/:id", (req, res) => {
    try {
      const safePath = resolveSafeModelPath(req.params.id);
      if (!safePath) {
        res.status(400).json({ error: "Invalid model identifier." });
        return;
      }
      if (fs.existsSync(safePath)) {
        fs.unlinkSync(safePath);
      }
      res.json({ deleted: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Failed to delete model." });
    }
  });
  app.use((err, _req, res, next) => {
    if (err && typeof err === "object" && "code" in err && err.code === "LIMIT_FILE_SIZE") {
      res.status(413).json({ error: "Uploaded file exceeds the 15 MB limit." });
      return;
    }
    next(err);
  });
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.resolve(distPath, "index.html"));
    });
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`NEXUS AI server listening on http://0.0.0.0:${PORT}`);
  });
}
startServer();
