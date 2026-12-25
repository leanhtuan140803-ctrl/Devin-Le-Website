// With every term off, the deal terms engine must match the spec engine to the cent, period by period.
// Run with: node --test src/lib/waterfall-terms/__tests__/*.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runWaterfall, buildDates, generateCashFlows } from '../../waterfall/engine.ts';
import type { Inputs, Results } from '../../waterfall/engine.ts';
import { buildModel, DEFAULT_INPUTS } from '../../waterfall/model.ts';
import { runTerms, NO_TERMS } from '../engine.ts';
import { buildTermsModel } from '../model.ts';

const CENT = 0.005;

function inputsFor(g: { equity: number; hold: number; annualYield: number; saleProceeds: number;
  capitalCalls?: { period: number; amount: number }[]; p?: number; total?: number }, o: Partial<Inputs> = {}): Inputs {
  const p = g.p ?? 12, total = g.total ?? (p === 12 ? 121 : g.hold + 1);
  const cashFlows = generateCashFlows(g.equity, g.hold, g.annualYield, g.saleProceeds, p, total, g.capitalCalls ?? []);
  return {
    cashFlows, dates: buildDates(new Date(Date.UTC(2025, 0, 1)), total, p),
    holdPeriod: g.hold, gpCoInvest: 0.05, hurdles: [0.065, 0.08, 0.12], promotes: [0, 0.2, 0.35, 0.5],
    periodsPerYear: p, compounding: 'effective', truncateRemaining: true, ...o,
  };
}

const arrays: (keyof Results)[] = ['lpDist', 'gpDist', 'lpContrib', 'gpContrib', 'lpNet', 'gpNet'];
const grids: (keyof Results)[] = ['tierLP', 'tierGP', 'balances', 'beginBalances', 'prefs', 'priors', 'remaining'];

function same(a: Results, b: Results, label: string) {
  for (const k of arrays) (a[k] as number[]).forEach((v, t) =>
    assert.ok(Math.abs(v - (b[k] as number[])[t]) < CENT, `${label} ${k}[${t}]: ${v} vs ${(b[k] as number[])[t]}`));
  for (const k of grids) (a[k] as number[][]).forEach((row, j) => row.forEach((v, t) =>
    assert.ok(Math.abs(v - (b[k] as number[][])[j][t]) < CENT, `${label} ${k}[${j}][${t}]: ${v} vs ${(b[k] as number[][])[j][t]}`)));
  for (const k of Object.keys(a.totals)) assert.ok(Math.abs(a.totals[k] - b.totals[k]) < CENT, `${label} totals.${k}`);
  for (const k of ['lpIRR', 'gpIRR', 'propertyIRR', 'lpEMx', 'gpEMx', 'propertyEMx'] as const) {
    const x = a[k], y = b[k];
    assert.ok(x === y || (x !== null && y !== null && Math.abs(x - y) < 1e-9), `${label} ${k}: ${x} vs ${y}`);
  }
}

const cases: [string, Inputs][] = [
  ['Case 1', inputsFor({ equity: 1e7, hold: 60, annualYield: 0.05, saleProceeds: 11e6 })],
  ['Case 2', inputsFor({ equity: 1e7, hold: 60, annualYield: 0.06, saleProceeds: 13.5e6 })],
  ['Case 3', inputsFor({ equity: 1e7, hold: 60, annualYield: 0.07, saleProceeds: 20e6, capitalCalls: [{ period: 12, amount: 1e6 }] })],
  ['Default generator case', inputsFor({ equity: 1e7, hold: 60, annualYield: 0.06, saleProceeds: 13.5e6 })],
  ['Quarterly', inputsFor({ equity: 1e7, hold: 20, annualYield: 0.06, saleProceeds: 13.5e6, p: 4 }, { periodsPerYear: 4 })],
  ['Annual', inputsFor({ equity: 1e7, hold: 5, annualYield: 0.06, saleProceeds: 13.5e6, p: 1 }, { periodsPerYear: 1 })],
  ['Simple compounding', inputsFor({ equity: 1e7, hold: 60, annualYield: 0.06, saleProceeds: 13.5e6 }, { compounding: 'simple' })],
  ['Capital call', inputsFor({ equity: 1e7, hold: 60, annualYield: 0.06, saleProceeds: 13.5e6, capitalCalls: [{ period: 30, amount: 2e6 }] })],
  ['Truncation off', inputsFor({ equity: 1e7, hold: 60, annualYield: 0.07, saleProceeds: 20e6 }, { truncateRemaining: false })],
  ['Five hurdles', inputsFor({ equity: 1e7, hold: 60, annualYield: 0.07, saleProceeds: 25e6 }, { hurdles: [0.06, 0.08, 0.1, 0.14, 0.18], promotes: [0, 0.1, 0.2, 0.3, 0.4, 0.5] })],
  ['Loss', inputsFor({ equity: 1e7, hold: 60, annualYield: 0.02, saleProceeds: 5e6 })],
];

for (const [name, i] of cases) {
  test(`Every term off matches runWaterfall to the cent: ${name}`, () => {
    same(runTerms({ ...i, terms: NO_TERMS(), saleProceeds: null }), runWaterfall(i), name);
  });
}

test('The model wrapper with every term off returns buildModel unchanged', () => {
  const app = { ...DEFAULT_INPUTS(), startDate: '2025-01-01' };
  const a = buildTermsModel(app, NO_TERMS(), app.saleProceeds), b = buildModel(app);
  assert.equal(a.terms, null);
  assert.deepEqual(a.results, b.results);
  assert.deepEqual(a.zeroPeriods, b.zeroPeriods);
  assert.equal(a.excelVerified, true);
  // The default case's headline figures.
  const r = a.results!;
  assert.equal(r.totals.lpDist.toFixed(2), '14725991.80');
  assert.equal(r.totals.gpDist.toFixed(2), '1774007.17');
});
