// Acceptance tests: waterfall-model-spec.md Part G, plus the extra unit tests and Part E traces.
// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runWaterfall, buildDates, generateCashFlows, splits, periodRate, xirr } from '../engine.ts';
import type { Inputs } from '../engine.ts';
import { hurdleIRRs, excelHurdleChecks, hurdleZeroPeriods, runChecks, validateInputs } from '../checks.ts';

const DOLLAR = 0.01, IRR = 0.000001, MULT = 0.0001;
const near = (actual: number | null, expected: number, tol: number, label: string) => {
  assert.ok(actual !== null, `${label}: got null`);
  assert.ok(Math.abs((actual as number) - expected) <= tol,
    `${label}: expected ${expected}, got ${actual} (diff ${(actual as number) - expected})`);
};
const sum = (a: number[]) => a.reduce((s, x) => s + x, 0);

function inputsFor(g: { equity: number; hold: number; annualYield: number; saleProceeds: number;
  capitalCalls: { period: number; amount: number }[] }, overrides: Partial<Inputs> = {}): Inputs {
  const cashFlows = generateCashFlows(g.equity, g.hold, g.annualYield, g.saleProceeds, 12, 121, g.capitalCalls);
  return {
    cashFlows, dates: buildDates(new Date(Date.UTC(2025, 0, 1)), 121, 12),
    holdPeriod: g.hold, gpCoInvest: 0.05, hurdles: [0.065, 0.08, 0.12], promotes: [0, 0.2, 0.35, 0.5],
    periodsPerYear: 12, compounding: 'effective', truncateRemaining: true, ...overrides,
  };
}

const cases = [
  {
    name: 'Case 1: clears hurdle 1 only',
    generator: { equity: 10000000, hold: 60, annualYield: 0.05, saleProceeds: 11000000, capitalCalls: [] },
    expected: {
      distributable: 13500000.00, lpDist: 12781337.72, gpDist: 718662.19,
      lpContrib: -9500000.00, gpContrib: -500000.00,
      lpIRR: 0.068207, gpIRR: 0.083607, propertyIRR: 0.069000,
      lpEMx: 1.3454, gpEMx: 1.4373, propertyEMx: 1.3500,
      tierLP: [12606688.96, 174648.76, 0, 0], tierGP: [663509.95, 55152.24, 0, 0],
      leakage: -0.10, hurdleZeroMonth: [60, null, null],
      hurdleChecks: ['OK', 'ERROR', 'ERROR'], hurdleXIRR: [0.065013, 0.068207, 0.068207],
    },
  },
  {
    name: 'Case 2: partway into hurdle 3',
    generator: { equity: 10000000, hold: 60, annualYield: 0.06, saleProceeds: 13500000, capitalCalls: [] },
    expected: {
      distributable: 16500000.00, lpDist: 14725991.80, gpDist: 1774007.17,
      lpContrib: -9500000.00, gpContrib: -500000.00,
      lpIRR: 0.103503, gpIRR: 0.311406, propertyIRR: 0.118481,
      lpEMx: 1.5501, gpEMx: 3.5480, propertyEMx: 1.6500,
      tierLP: [12524862.09, 818883.75, 1382245.96, 0], tierGP: [659203.27, 258594.87, 856209.04, 0],
      leakage: -1.03, hurdleZeroMonth: [60, 60, null],
      hurdleChecks: ['OK', 'OK', 'ERROR'], hurdleXIRR: [0.065016, 0.080019, 0.103503],
    },
  },
  {
    name: 'Case 3: all hurdles, capital call month 12',
    generator: { equity: 10000000, hold: 60, annualYield: 0.07, saleProceeds: 20000000,
      capitalCalls: [{ period: 12, amount: 1000000 }] },
    expected: {
      distributable: 23441666.67, lpDist: 18859866.66, gpDist: 4581798.31,
      lpContrib: -10394583.33, gpContrib: -547083.33,
      lpIRR: 0.144877, gpIRR: 0.569150, propertyIRR: 0.186491,
      lpEMx: 1.8144, gpEMx: 8.3750, propertyEMx: 2.1424,
      tierLP: [13609761.58, 868553.62, 2576112.09, 1805439.38], tierGP: [716303.24, 274280.09, 1595729.35, 1995485.63],
      leakage: -1.70, hurdleZeroMonth: [60, 60, 60],
      hurdleChecks: ['OK', 'OK', 'OK'], hurdleXIRR: [0.065014, 0.080016, 0.120023],
    },
  },
];

for (const c of cases) {
  test(c.name, () => {
    const i = inputsFor(c.generator);
    const r = runWaterfall(i);
    const e = c.expected;
    near(r.totals.distributable, e.distributable, DOLLAR, 'distributable');
    near(r.totals.lpDist, e.lpDist, DOLLAR, 'lpDist');
    near(r.totals.gpDist, e.gpDist, DOLLAR, 'gpDist');
    near(r.totals.lpContrib, e.lpContrib, DOLLAR, 'lpContrib');
    near(r.totals.gpContrib, e.gpContrib, DOLLAR, 'gpContrib');
    near(r.lpIRR, e.lpIRR, IRR, 'lpIRR');
    near(r.gpIRR, e.gpIRR, IRR, 'gpIRR');
    near(r.propertyIRR, e.propertyIRR, IRR, 'propertyIRR');
    near(r.lpEMx, e.lpEMx, MULT, 'lpEMx');
    near(r.gpEMx, e.gpEMx, MULT, 'gpEMx');
    near(r.propertyEMx, e.propertyEMx, MULT, 'propertyEMx');
    e.tierLP.forEach((v, k) => near(sum(r.tierLP[k]), v, DOLLAR, `tierLP[${k}]`));
    e.tierGP.forEach((v, k) => near(sum(r.tierGP[k]), v, DOLLAR, `tierGP[${k}]`));
    const chk = runChecks(r, i);
    near(chk.leakage, e.leakage, DOLLAR, 'leakage');
    assert.deepEqual(hurdleZeroPeriods(r, i.cashFlows), e.hurdleZeroMonth, 'hurdleZeroMonth');
    // Section 10 extras: Excel hurdle checks, hurdle XIRRs, K7
    assert.deepEqual(excelHurdleChecks(r, i), e.hurdleChecks, 'hurdle checks');
    hurdleIRRs(r, i.dates).forEach((v, k) => near(v, e.hurdleXIRR[k], IRR, `hurdle XIRR ${k + 1}`));
    assert.equal(chk.excelErrorCheck, 'OK', 'K7');
    // Definition of done 2 and 3
    assert.ok(chk.distributionOK, 'distribution reconciliation');
    assert.ok(chk.splitOK.every(Boolean), 'split reconciliation');
  });
}

test('Unit 1: splits', () => {
  const { G, L } = splits(0.05, [0, 0.2, 0.35, 0.5]);
  [0.05, 0.24, 0.3825, 0.525].forEach((v, k) => near(G[k], v, 1e-12, `G[${k}]`));
  [0.95, 0.76, 0.6175, 0.475].forEach((v, k) => near(L[k], v, 1e-12, `L[${k}]`));
});

test('Unit 2: monthly rate for 6.5%', () => {
  near(periodRate(0.065, 12, 'effective'), 0.00526169427684775, 1e-17, 'rate');
});

test('Unit 3: dates', () => {
  const d = buildDates(new Date(Date.UTC(2025, 0, 1)), 61, 12);
  const iso = d.map(x => x.toISOString().slice(0, 10));
  assert.deepEqual(iso.slice(0, 3), ['2025-01-01', '2025-01-31', '2025-02-28']);
  assert.equal(iso[60], '2029-12-31');
});

test('Generator: Case 2 cash flows', () => {
  const cf = generateCashFlows(10000000, 60, 0.06, 13500000);
  assert.equal(cf[0], -10000000);
  for (let t = 1; t < 60; t++) near(cf[t], 50000, 1e-9, `cf[${t}]`);
  near(cf[60], 13550000, 1e-9, 'cf[60]');
  assert.equal(cf[61], 0);
  assert.equal(cf.length, 121);
});

test('Unit 4: Case 2 traces match Part E (months 0, 1, 2, 60)', () => {
  const r = runWaterfall(inputsFor(cases[1].generator));
  // E.1 month 0
  assert.equal(r.gpContrib[0], -500000);
  assert.equal(r.lpContrib[0], -9500000);
  [0, 1, 2].forEach(k => near(r.balances[k][0], 9500000, DOLLAR, `end bal H${k + 1} m0`));
  // E.2 month 1
  near(r.prefs[0][1], 49986.10, DOLLAR, 'H1 pref m1');
  near(r.prefs[1][1], 61123.29, DOLLAR, 'H2 pref m1');
  near(r.prefs[2][1], 90143.53, DOLLAR, 'H3 pref m1');
  near(r.tierLP[0][1], 47500, DOLLAR, 'H1 lp m1');
  near(r.tierGP[0][1], 2500, DOLLAR, 'H1 gp m1');
  near(r.balances[0][1], 9502486.10, DOLLAR, 'H1 end m1');
  near(r.balances[1][1], 9513623.29, DOLLAR, 'H2 end m1');
  near(r.balances[2][1], 9542643.53, DOLLAR, 'H3 end m1');
  assert.equal(r.remaining[0][1], 0);
  // E.3 month 2
  near(r.prefs[0][2], 49999.18, DOLLAR, 'H1 pref m2');
  near(r.balances[0][2], 9504985.27, DOLLAR, 'H1 end m2');
  near(r.prefs[1][2], 61210.94, DOLLAR, 'H2 pref m2');
  near(r.balances[1][2], 9527334.22, DOLLAR, 'H2 end m2');
  near(r.prefs[2][2], 90548.17, DOLLAR, 'H3 pref m2');
  near(r.balances[2][2], 9585691.70, DOLLAR, 'H3 end m2');
  // E.4 month 60
  const t = 60;
  near(r.beginBalances[0][t], 9671473.75, DOLLAR, 'H1 begin');
  near(r.prefs[0][t], 50888.34, DOLLAR, 'H1 pref');
  near(r.tierLP[0][t], 9722362.09, DOLLAR, 'H1 lp');
  near(r.tierGP[0][t], 511703.27, DOLLAR, 'H1 gp');
  near(r.balances[0][t], 0, DOLLAR, 'H1 end');
  assert.equal(r.remaining[0][t], 3315934);
  near(r.beginBalances[1][t], 10473856.73, DOLLAR, 'H2 begin');
  near(r.prefs[1][t], 67389.11, DOLLAR, 'H2 pref');
  near(r.priors[1][t], 9722362.09, DOLLAR, 'H2 prior');
  near(r.tierLP[1][t], 818883.75, DOLLAR, 'H2 lp');
  near(r.tierGP[1][t], 258594.87, DOLLAR, 'H2 gp');
  near(r.balances[1][t], 0, DOLLAR, 'H2 end');
  assert.equal(r.remaining[1][t], 2238455);
  near(r.beginBalances[2][t], 12851589.55, DOLLAR, 'H3 begin');
  near(r.prefs[2][t], 121946.07, DOLLAR, 'H3 pref');
  near(r.priors[2][t], 10541245.84, DOLLAR, 'H3 prior');
  near(r.tierLP[2][t], 1382245.96, DOLLAR, 'H3 lp');
  near(r.tierGP[2][t], 856209.04, DOLLAR, 'H3 gp');
  near(r.balances[2][t], 1050043.83, DOLLAR, 'H3 end');
  assert.equal(r.remaining[2][t], 0);
  assert.equal(r.tierLP[3][t], 0);
});

test('Unit 5: a 100% promote is rejected by validation', () => {
  const i = inputsFor(cases[1].generator, { promotes: [0, 0.2, 0.35, 1] });
  const v = validateInputs(i);
  assert.ok(v.errors.some(e => /promote/i.test(e)), JSON.stringify(v.errors));
  // Defaults pass validation
  assert.deepEqual(validateInputs(inputsFor(cases[1].generator)).errors, []);
});

test('Unit 6: no positive values gives IRR null', () => {
  const cf = [-100, -50, 0, 0];
  const dates = buildDates(new Date(Date.UTC(2025, 0, 1)), cf.length);
  assert.equal(xirr(cf, dates), null);
  const i = { ...inputsFor(cases[1].generator), cashFlows: cf, dates, holdPeriod: 3 };
  const r = runWaterfall(i);
  assert.equal(r.lpIRR, null);
  assert.equal(r.gpIRR, null);
  assert.equal(r.propertyIRR, null);
  assert.ok(validateInputs(i).errors.length > 0);
});

test('Validation: hurdles must be strictly increasing', () => {
  const v = validateInputs(inputsFor(cases[1].generator, { hurdles: [0.065, 0.065, 0.12] }));
  assert.ok(v.errors.some(e => /higher than hurdle/.test(e)));
});

test('Definition of done 4: 1 to 6 hurdles run and reconcile', () => {
  const allHurdles = [0.06, 0.08, 0.1, 0.12, 0.15, 0.18];
  const allPromotes = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6];
  for (const g of cases.map(c => c.generator)) {
    for (let n = 1; n <= 6; n++) {
      const i = inputsFor(g, { hurdles: allHurdles.slice(0, n), promotes: allPromotes.slice(0, n + 1) });
      assert.deepEqual(validateInputs(i).errors, []);
      const r = runWaterfall(i);
      const chk = runChecks(r, i);
      assert.ok(chk.distributionOK, `n=${n} distribution`);
      assert.ok(chk.splitOK.every(Boolean), `n=${n} split`);
      assert.ok(chk.leakage <= 0 && chk.leakage > -n * 61, `n=${n} leakage ${chk.leakage}`);
    }
  }
});

test('Truncate off: no leakage', () => {
  const i = inputsFor(cases[2].generator, { truncateRemaining: false });
  const chk = runChecks(runWaterfall(i), i);
  near(chk.leakage, 0, 1e-6, 'leakage');
});

test('Quarterly and annual frequency run and reconcile', () => {
  for (const p of [4, 1]) {
    const hold = p === 4 ? 20 : 5;
    const cf = generateCashFlows(10000000, hold, 0.06, 13500000, p, hold + 1);
    const i: Inputs = { ...inputsFor(cases[1].generator), cashFlows: cf, holdPeriod: hold, periodsPerYear: p,
      dates: buildDates(new Date(Date.UTC(2025, 0, 1)), cf.length, p) };
    const r = runWaterfall(i);
    const chk = runChecks(r, i);
    assert.ok(chk.distributionOK && chk.splitOK.every(Boolean));
    assert.ok(r.lpIRR !== null);
  }
});
