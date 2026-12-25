// Glue between the UI's inputs and the deal terms engine. With no math term on, this is buildModel itself, unchanged.
import { buildModel, parseISODate, PERIODS_PER_YEAR, scheduleCsv } from '../waterfall/model.ts';
import type { AppInputs, Model } from '../waterfall/model.ts';
import { buildDates, generateCashFlows, sum, xirr } from '../waterfall/engine.ts';
import type { Inputs } from '../waterfall/engine.ts';
import { validateInputs } from '../waterfall/checks.ts';
import type { CheckReport, Threshold, Validation } from '../waterfall/checks.ts';
import { DEFAULT_MULTIPLES, mathTermsOn, runTerms } from './engine.ts';
import type { Terms, TermsResults } from './engine.ts';

export interface TermsModel extends Model {
  /** The terms in effect when a math term is on; null when the run is buildModel's. */
  terms: Terms | null;
  /** The terms engine's results (same object as results) when terms is not null. */
  tr: TermsResults | null;
  /** First period each hurdle step clears under the active hurdle test (same as zeroPeriods with the IRR test). */
  clearPeriods: (number | null)[];
}

const pct = (x: number) => `${+(x * 100).toFixed(4)}%`;

/** Term 4: promote_k = (GP split_k − co-invest) ÷ (1 − co-invest). */
export const promoteFromSplit = (g: number, co: number) => (co >= 1 ? 0 : (g - co) / (1 - co));
/** The inverse, used when the split mode is switched on: G_k = promote_k + co-invest × (1 − promote_k). */
export const splitFromPromote = (p: number, co: number) => p + co * (1 - p);

/** Terms padded to the number of hurdles: one multiple per hurdle, one GP split per tier. */
export function fitTerms(t: Terms, hurdles: number, promotes: number[], co: number): Terms {
  const multiples = Array.from({ length: hurdles }, (_, k) => t.multiples[k] ?? DEFAULT_MULTIPLES[k] ?? 2.5);
  const gpSplits = Array.from({ length: hurdles + 1 }, (_, k) => t.gpSplits[k] ?? splitFromPromote(promotes[k] ?? 0, co));
  return { ...t, multiples, gpSplits, fundAfter: Math.max(0, Math.min(hurdles - 1, t.fundAfter)) };
}

/** Errors that block a run, and warnings, for the terms themselves. */
export function validateTerms(t: Terms, co: number, promotes: number[]): Validation {
  const errors: string[] = [], warnings: string[] = [];
  if (t.splitMode) {
    t.gpSplits.forEach((g, k) => {
      if (!(g >= co)) errors.push(`Tier ${k + 1}: a GP split of ${pct(g)} is below the GP's ${pct(co)} co-invest share. The GP always receives at least its co-invest share of each tier, so the split must be ${pct(co)} or more.`);
      else if (!(promoteFromSplit(g, co) <= 0.99)) errors.push(`Tier ${k + 1}: a GP split of ${pct(g)} is too high. The split must leave the LP at least 1% of the tier.`);
    });
  }
  if (t.test !== 'irr') {
    t.multiples.forEach((m, k) => {
      if (!(m >= 1 && m <= 10)) errors.push(`Step ${k + 1} multiple must be between 1.00x and 10.00x.`);
      else if (k > 0 && m < t.multiples[k - 1]) warnings.push(`Step ${k + 1} multiple is lower than step ${k}, so it never binds.`);
    });
  }
  if (t.lpFirst && !(t.lpFirstRate >= 0 && t.lpFirstRate <= 0.5)) errors.push('The LP first return must be between 0% and 50%.');
  if (t.fundCatchUp) {
    const q = t.fundTarget ?? promotes[t.fundAfter + 1] ?? 0;
    const floor = co + q * (1 - co);
    if (!(t.fundShare > 0 && t.fundShare <= 1)) errors.push('The catch-up share must be above 0% and at most 100%.');
    else if (!(t.fundShare > floor + 1e-9)) errors.push(`The catch-up share (${pct(t.fundShare)}) must be above ${pct(floor)}, the GP's co-invest share plus its target promote. Otherwise the catch-up never ends.`);
    if (t.fundTarget !== null && !(t.fundTarget >= 0 && t.fundTarget <= 0.99)) errors.push('The catch-up target must be between 0% and 99% of profit.');
  }
  if (t.fees) {
    if (!(t.acqFee >= 0 && t.acqFee <= 0.1)) errors.push('The acquisition fee must be between 0% and 10% of equity.');
    if (!(t.amFee >= 0 && t.amFee <= 0.05)) errors.push('The asset management fee must be between 0% and 5% a year.');
    if (!(t.dispFee >= 0 && t.dispFee <= 0.1)) errors.push('The disposition fee must be between 0% and 10% of the sale price.');
  }
  if (t.clawback && !(t.clawbackTax >= 0 && t.clawbackTax <= 0.6)) errors.push('The GP tax rate for the clawback must be between 0% and 60%.');
  return { errors, warnings };
}

/** The cash flow and dates exactly as buildModel builds them (same rules, same messages). */
function engineInputs(app: AppInputs): { inputs: Inputs; extraErrors: string[] } {
  const p = PERIODS_PER_YEAR[app.frequency];
  const start = parseISODate(app.startDate);
  let cashFlows: number[];
  let dates: Date[];
  const extraErrors: string[] = [];
  if (!start) extraErrors.push('Enter a start date.');
  const startDate = start ?? new Date(Date.UTC(2025, 0, 1));
  if (app.source === 'import' && app.imported) {
    cashFlows = app.imported.cashFlows;
    dates = app.imported.dates ?? buildDates(startDate, cashFlows.length, p, app.dateConvention);
  } else {
    if (app.source === 'import') extraErrors.push('Import a cash flow file, or switch back to the generator.');
    const total = Math.max(app.holdPeriods + 1, p === 12 ? 121 : 0);
    cashFlows = generateCashFlows(app.totalEquity, app.holdPeriods, app.annualCashYield, app.saleProceeds, p, total, app.capitalCalls);
    dates = buildDates(startDate, cashFlows.length, p, app.dateConvention);
    app.capitalCalls.forEach((c, k) => {
      if (!(c.period >= 1 && c.period <= app.holdPeriods)) extraErrors.push(`Capital call ${k + 1}: period must be between 1 and the hold.`);
      if (!(c.amount > 0)) extraErrors.push(`Capital call ${k + 1}: amount must be above zero.`);
    });
    if (!(app.totalEquity > 0)) extraErrors.push('Total equity must be above zero.');
  }
  return {
    inputs: {
      cashFlows, dates, holdPeriod: app.holdPeriods, gpCoInvest: app.gpCoInvest,
      hurdles: app.hurdles, promotes: app.promotes, periodsPerYear: p,
      compounding: app.compounding, truncateRemaining: app.truncateRemaining,
    },
    extraErrors,
  };
}

/** LP cash flow through step k: contributions plus LP cash from every step paid before tier k, tier k included. */
export function lpFlowThrough(r: TermsResults, k: number): number[] {
  const out = r.lpContrib.slice();
  for (const s of r.steps) {
    if (s.kind === 'clawback') continue;
    if (s.kind === 'tier' && s.k > k) break;
    if (s.kind === 'fundCatchUp' && s.k >= k) continue;
    s.lp.forEach((v, t) => { out[t] += v; });
  }
  return out;
}

/**
 * Run the deal. promotes in app must already reflect term 4 (see the UI's effective inputs).
 * saleProceeds is the sale in the hold period, for the disposition fee (null for an imported cash flow).
 */
export function buildTermsModel(app: AppInputs, terms: Terms, saleProceeds: number | null): TermsModel {
  const fitted = fitTerms(terms, app.hurdles.length, app.promotes, app.gpCoInvest);
  const tv = validateTerms(fitted, app.gpCoInvest, app.promotes);
  if (!mathTermsOn(fitted) && tv.errors.length === 0) {
    const m = buildModel(app);
    return { ...m, terms: null, tr: null, clearPeriods: m.zeroPeriods };
  }
  const { inputs, extraErrors } = engineInputs(app);
  const v = validateInputs(inputs);
  const validation = { errors: [...extraErrors, ...v.errors, ...tv.errors], warnings: [...v.warnings, ...tv.warnings] };
  const on = mathTermsOn(fitted);
  if (validation.errors.length) {
    if (!on) {
      // Term 4 alone with a bad split: report it the way buildModel reports its own errors.
      const m = buildModel(app);
      const own = m.validation.errors.filter(e => !/^Promote for tier/.test(e));   // the split message says it better
      return { ...m, validation: { errors: [...own, ...tv.errors], warnings: [...m.validation.warnings, ...tv.warnings] }, results: null, checks: null, chips: [], hurdleIRR: [], excelChecks: [], zeroPeriods: [], terms: null, tr: null, clearPeriods: [] };
    }
    return { app, inputs, validation, results: null, checks: null, chips: [], hurdleIRR: [], excelChecks: [], zeroPeriods: [], excelVerified: false, terms: fitted, tr: null, clearPeriods: [] };
  }
  const r = runTerms({ ...inputs, terms: fitted, saleProceeds });
  const N = inputs.hurdles.length;
  const T = inputs.cashFlows.length;

  // Diagnostics, as checks.ts computes them, on the LP's cash through each step.
  const hurdleIRR = r.balances.map((_, k) => xirr(lpFlowThrough(r, k), inputs.dates));
  const round4 = (x: number) => Math.round(x * 1e4) / 1e4;
  const excelChecks = hurdleIRR.map((irr, k): 'OK' | 'ERROR' => (irr !== null && round4(irr) === round4(inputs.hurdles[k]) ? 'OK' : 'ERROR'));
  const zeroIRR = r.balances.map(bal => {
    for (let t = 1; t < bal.length; t++) if (inputs.cashFlows[t] > 0 && bal[t] < 1) return t;
    return null;
  });
  const zeroMult = r.multipleShort.map(ms => {
    for (let t = 1; t < ms.length; t++) if (inputs.cashFlows[t] > 0 && t <= inputs.holdPeriod && ms[t] < 1) return t;
    return null;
  });
  const clearPeriods = inputs.hurdles.map((_, k) => {
    if (fitted.test === 'irr') return zeroIRR[k];
    if (fitted.test === 'multiple') return zeroMult[k];
    for (let t = 1; t < T; t++) if (inputs.cashFlows[t] > 0 && t <= inputs.holdPeriod && r.balances[k][t] < 1 && r.multipleShort[k][t] < 1) return t;
    return null;
  });
  const chips: Threshold[] = inputs.hurdles.map((h, k) => {
    const t = clearPeriods[k];
    const label = `${(h * 100).toFixed(2).replace(/\.?0+$/, '')}%`;
    return t === null
      ? { label: `${label} threshold not reached`, reached: false, period: null, year: null }
      : { label: `${label} threshold reached in year ${Math.ceil(t / inputs.periodsPerYear)}`, reached: true, period: t, year: Math.ceil(t / inputs.periodsPerYear) };
  });
  const top = r.tierLP[N].some(x => x > 0);
  chips.push({ label: top ? 'Top split reached' : 'Top split not reached', reached: top, period: null, year: null });

  // Checks: fees are GP cash, so distributions equal the positive property cash plus the acquisition fee the partners
  // funded at closing, less whole dollar truncation.
  const acq = sum(r.fees.acq);
  const leakage = r.totals.lpDist + r.totals.gpDist - r.totals.distributable - acq;
  const splitOK = r.tierLP.map((lpRow, k) => {
    const lp = sum(lpRow), gp = sum(r.tierGP[k]);
    if (lp + gp === 0) return true;
    return Math.abs(gp / (lp + gp) - r.gpSplit[k]) < 1e-9;
  });
  const roundMM = (x: number) => Math.round((x / 1e6) * 1e5) / 1e5;
  const checks: CheckReport = {
    leakage,
    distributionOK: Math.abs(leakage) < 1 * r.steps.length * T,
    splitOK,
    excelErrorCheck: roundMM(sum(r.lpNet) + sum(r.gpNet)) === roundMM(sum(inputs.cashFlows)) ? 'OK' : 'ERROR',
    residual: inputs.cashFlows.map((c, t) => c - (r.gpNet[t] + r.lpNet[t])),
  };
  return {
    app, inputs, validation, results: r, checks, chips, hurdleIRR, excelChecks, zeroPeriods: zeroIRR,
    excelVerified: false, terms: fitted, tr: r, clearPeriods,
  };
}

/** Schedule export: today's columns, plus the terms' own columns when a term is on. */
export function termsScheduleCsv(m: TermsModel): string {
  if (!m.tr || !m.terms) return scheduleCsv(m);
  const r = m.tr, i = m.inputs, N = i.hurdles.length, p = i.periodsPerYear;
  const head = ['period', 'date', 'year', 'levered_btcf', 'lp_contribution', 'gp_contribution'];
  const extra: { name: string; v: (t: number) => number | string }[] = [];
  if (m.terms.fees) {
    extra.push({ name: 'acquisition_fee', v: t => r.fees.acq[t] }, { name: 'asset_mgmt_fee_accrued', v: t => r.fees.amAccrued[t] },
      { name: 'asset_mgmt_fee_paid', v: t => r.fees.am[t] }, { name: 'disposition_fee', v: t => r.fees.disp[t] });
  }
  extra.push({ name: 'waterfall_cash', v: t => r.waterfallCash[t] });
  r.steps.forEach(s => {
    if (s.kind === 'tier') return;
    const n = s.kind === 'lpFirst' ? 'lp_first' : s.kind === 'gpCatchUp' ? 'gp_catch_up' : s.kind === 'fundCatchUp' ? 'fund_catch_up' : 'clawback';
    extra.push({ name: `${n}_lp`, v: t => s.lp[t] }, { name: `${n}_gp`, v: t => s.gp[t] });
  });
  if (m.terms.lpFirst) extra.push({ name: 'lp_first_balance', v: t => r.lpFirstBal[t] }, { name: 'gp_catch_up_balance', v: t => r.gpCatchBal[t] });
  head.push(...extra.map(e => e.name));
  for (let k = 1; k <= N; k++) {
    head.push(...['begin_balance', 'pref', 'lp_contribution', 'prior_lp_dist', 'lp_dist', 'gp_dist', 'end_balance', 'cash_remaining'].map(c => `h${k}_${c}`));
    if (m.terms.test !== 'irr') head.push(`h${k}_multiple_short`);
  }
  head.push('top_tier_lp_dist', 'top_tier_gp_dist', 'lp_total_dist', 'gp_total_dist', 'lp_net_cf', 'gp_net_cf', 'residual');
  const rows = i.cashFlows.map((c, t) => {
    const gated = t > i.holdPeriod;
    const row: (string | number)[] = [t, i.dates[t].toISOString().slice(0, 10), Math.ceil(t / p), c, r.lpContrib[t], r.gpContrib[t]];
    extra.forEach(e => row.push(e.v(t)));
    for (let k = 0; k < N; k++) {
      row.push(...(gated ? ['', '', 0, 0, 0, 0, '', 0] :
        [r.beginBalances[k][t], r.prefs[k][t], -r.lpContrib[t], r.priors[k][t], r.tierLP[k][t], r.tierGP[k][t], r.balances[k][t], r.remaining[k][t]]));
      if (m.terms!.test !== 'irr') row.push(gated ? '' : r.multipleShort[k][t]);
    }
    row.push(r.tierLP[N][t], r.tierGP[N][t], r.lpDist[t], r.gpDist[t], r.lpNet[t], r.gpNet[t], m.checks!.residual[t]);
    return row.join(',');
  });
  return [head.join(','), ...rows].join('\n');
}
