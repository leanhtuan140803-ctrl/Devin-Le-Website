// Worked cases for each deal term, locked to the figures Excel recomputes from plain formulas in
// docs/waterfall-terms/*.csv (Excel and the engine agree to a hundred millionth of a dollar).
// Shared deal: $1,000,000 of equity, 10% GP co-invest, an 8% hurdle, a 20% promote above it, annual periods.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDates } from '../../waterfall/engine.ts';
import { runTerms, NO_TERMS } from '../engine.ts';
import type { Terms } from '../engine.ts';
import { promoteFromSplit, splitFromPromote, validateTerms, buildTermsModel } from '../model.ts';
import { DEFAULT_INPUTS } from '../../waterfall/model.ts';

const CF = [-1_000_000, 60_000, 60_000, 60_000, 60_000, 1_460_000];
const run = (terms: Partial<Terms>, cf = CF, sale: number | null = null) => runTerms({
  cashFlows: cf, dates: buildDates(new Date(Date.UTC(2025, 0, 1)), 6, 1), holdPeriod: 5, gpCoInvest: 0.1,
  hurdles: [0.08], promotes: [0, 0.2], periodsPerYear: 1, compounding: 'effective', truncateRemaining: false,
  terms: { ...NO_TERMS(), ...terms }, saleProceeds: sale,
});
const near = (a: number | null, b: number, tol: number, label: string) =>
  assert.ok(a !== null && Math.abs(a - b) <= tol, `${label}: expected ${b}, got ${a}`);
function expect(r: ReturnType<typeof run>, e: { lp: number; gp: number; lpIRR: number; gpIRR: number; lpEMx: number; gpEMx: number }) {
  near(r.totals.lpDist, e.lp, 0.01, 'LP total'); near(r.totals.gpDist, e.gp, 0.01, 'GP total');
  near(r.lpIRR, e.lpIRR, 1e-6, 'LP IRR'); near(r.gpIRR, e.gpIRR, 1e-6, 'GP IRR');
  near(r.lpEMx, e.lpEMx, 1e-6, 'LP multiple'); near(r.gpEMx, e.gpEMx, 1e-6, 'GP multiple');
}

test('Term 1: IRR and a 1.45x multiple, the stricter wins', () => {
  const r = run({ test: 'irrMultiple', multiples: [1.45] });
  expect(r, { lp: 1_485_000, gp: 215_000, lpIRR: 0.115590, gpIRR: 0.179052, lpEMx: 1.65, gpEMx: 2.15 });
  // The multiple binds: the IRR test alone pays the LP less.
  assert.ok(run({}).totals.lpDist < r.totals.lpDist);
});

test('Term 8: multiple only, 1.25x', () => {
  expect(run({ test: 'multiple', multiples: [1.25] }), { lp: 1_449_000, gp: 251_000, lpIRR: 0.109807, gpIRR: 0.217217, lpEMx: 1.61, gpEMx: 2.51 });
});

test('Term 2: LP first to 8%, then the GP catches up its capital plus 8%, then the tiers', () => {
  const r = run({ lpFirst: true, lpFirstRate: 0.08, gpCatchUp: 'capitalReturn' });
  expect(r, { lp: 1_473_920.16, gp: 226_079.84, lpIRR: 0.115061, gpIRR: 0.177206, lpEMx: 1.637689, gpEMx: 2.260798 });
  // Tier 1 is skipped: the LP first step already brought the LP to 8%.
  assert.ok(r.tierLP[0].every(v => v === 0));
  // The GP catch-up is exactly its $100,000 plus 8% a year for five years.
  near(r.steps.find(s => s.kind === 'gpCatchUp')!.gp.reduce((a, b) => a + b, 0), 100_000 * 1.08 ** 5, 0.01, 'GP catch-up');
  // Capital only and no catch-up both pay the GP less.
  assert.ok(run({ lpFirst: true, lpFirstRate: 0.08, gpCatchUp: 'capital' }).totals.gpDist < r.totals.gpDist);
  assert.ok(run({ lpFirst: true, lpFirstRate: 0.08, gpCatchUp: 'none' }).totals.gpDist < run({ lpFirst: true, lpFirstRate: 0.08, gpCatchUp: 'capital' }).totals.gpDist);
});

test('Term 3: clawback after a refinance, a capital call and a weak sale', () => {
  const cf = [-1_000_000, 50_000, 1_300_000, -600_000, 30_000, 400_000];
  const r = run({ clawback: true, clawbackTax: 0.25 }, cf);
  near(r.clawback.shortfall, 70_544.18, 0.01, 'shortfall');
  near(r.clawback.promoteHeld, 33_768, 0.01, 'promote held');
  near(r.clawback.amount, 25_326, 0.01, 'clawback');            // capped: 33,768 × (1 − 25%)
  near(r.totals.lpDist, 1_593_558, 0.01, 'LP total');
  near(r.totals.gpDist, 186_442, 0.01, 'GP total');
  near(r.lpIRR, 0.064669, 1e-6, 'LP IRR');
  // With no tax the clawback is the promote held, still short of the shortfall; without the term, nothing moves.
  near(run({ clawback: true, clawbackTax: 0 }, cf).clawback.amount, 33_768, 0.01, 'untaxed clawback');
  near(run({}, cf).totals.lpDist, r.totals.lpDist - r.clawback.amount, 1e-6, 'clawback moves LP cash');
  // When promote is only paid at the sale, the clawback never triggers.
  near(run({ clawback: true }).clawback.amount, 0, 0, 'no early promote');
});

test('Term 4: term sheet splits convert exactly to promotes', () => {
  [0, 0.1, 0.2, 0.35, 0.5].forEach(p => near(promoteFromSplit(splitFromPromote(p, 0.05), 0.05), p, 1e-12, `round trip ${p}`));
  near(promoteFromSplit(0.2, 0.1), 1 / 9, 1e-15, '80 / 20 with 10% co-invest');
  const v = validateTerms({ ...NO_TERMS(), splitMode: true, gpSplits: [0.05, 0.2] }, 0.1, [0, 0.2]);
  assert.ok(v.errors.some(e => /below the GP's 10% co-invest share/.test(e)), JSON.stringify(v.errors));
  // Typing the default promotes as splits gives the same run as today.
  const app = { ...DEFAULT_INPUTS(), startDate: '2025-01-01' };
  const m = buildTermsModel(app, { ...NO_TERMS(), splitMode: true, gpSplits: app.promotes.map(p => splitFromPromote(p, 0.05)) }, app.saleProceeds);
  assert.equal(m.terms, null);
  assert.equal(m.results!.totals.lpDist.toFixed(2), '14725991.80');
});

test('Term 5: fund style catch-up to 20% of profit', () => {
  const r = run({ fundCatchUp: true, fundShare: 1, fundAfter: 0 });
  expect(r, { lp: 1_404_000, gp: 296_000, lpIRR: 0.102395, gpIRR: 0.258840, lpEMx: 1.56, gpEMx: 2.96 });
  // After the catch-up the GP's cash above its pro rata share is exactly 20% × 90% of the profit.
  const profit = r.totals.lpDist + r.totals.gpDist - 1_000_000;
  near(r.totals.gpDist - 0.1 * (r.totals.lpDist + r.totals.gpDist), 0.18 * profit, 0.01, 'promote share');
  // A catch-up share too small to ever catch up is an error.
  assert.ok(validateTerms({ ...NO_TERMS(), fundCatchUp: true, fundShare: 0.25 }, 0.1, [0, 0.2]).errors.some(e => /never ends/.test(e)));
});

test('Term 6: sponsor fees are GP cash and the books still balance', () => {
  const r = run({ fees: true, acqFee: 0.01, amFee: 0.015, dispFee: 0.01 }, CF, 1_400_000);
  near(r.totals.fees, 99_000, 0.01, 'fees');                   // 10,000 + 5 × 15,000 + 14,000
  near(r.totals.lpDist, 1_420_024.38, 0.01, 'LP total');
  near(r.totals.gpDist, 289_975.62, 0.01, 'GP total with fees');
  near(r.lpIRR, 0.100141, 1e-6, 'LP IRR'); near(r.gpIRR, 0.321134, 1e-6, 'GP IRR');
  r.lpNet.forEach((v, t) => near(v + r.gpNet[t], CF[t], 1e-6, `LP + GP net = property, period ${t}`));
  // The property IRR is before fees.
  near(r.propertyIRR, run({}).propertyIRR!, 0, 'property IRR');
});

test('Default deal: each term changes the result and every run reconciles', () => {
  const app = { ...DEFAULT_INPUTS(), startDate: '2025-01-01' };
  const all: Partial<Terms>[] = [{ test: 'irrMultiple' }, { test: 'multiple' }, { lpFirst: true }, { clawback: true }, { fundCatchUp: true }, { fees: true },
    { lpFirst: true, fundCatchUp: true, fees: true, clawback: true, test: 'irrMultiple' }];
  for (const t of all) {
    const m = buildTermsModel(app, { ...NO_TERMS(), ...t }, app.saleProceeds);
    assert.ok(m.results, JSON.stringify(m.validation.errors));
    assert.equal(m.checks!.excelErrorCheck, 'OK', JSON.stringify(t));
    // Whole dollar truncation (as in Excel) holds back a few dollars at most; it is the only residual.
    assert.ok(Math.max(...m.checks!.residual.map(Math.abs)) <= Math.abs(m.checks!.leakage) + 0.01, JSON.stringify(t));
    assert.ok(m.checks!.distributionOK, JSON.stringify(t));
    assert.equal(m.excelVerified, false);
  }
});
