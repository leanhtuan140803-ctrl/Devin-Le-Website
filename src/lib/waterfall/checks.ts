// Checks, hurdle diagnostics and input validation (spec Part C sections 7, 9, 11.3).
import { sum, xirr } from './engine.ts';
import type { Inputs, Results } from './engine.ts';

/** Hurdle k LP check flow (Excel rows 45, 60, 75): −contrib + LP cash from tiers 1..k. */
export function hurdleCheckFlow(r: Results, k: number): number[] {
  return r.lpContrib.map((c, t) => {
    let v = c;
    for (let j = 0; j <= k; j++) v += r.tierLP[j][t];
    return v;
  });
}

/** Hurdle XIRRs (Excel D46, D61, D76, ...). */
export function hurdleIRRs(r: Results, dates: Date[]): (number | null)[] {
  return r.balances.map((_, k) => xirr(hurdleCheckFlow(r, k), dates));
}

const round4 = (x: number) => Math.round(x * 1e4) / 1e4;

/** Excel D45/D60/D75: "OK" if ROUND(xirr,4) = ROUND(hurdle,4), else "ERROR". */
export function excelHurdleChecks(r: Results, i: Inputs): ('OK' | 'ERROR')[] {
  return hurdleIRRs(r, i.dates).map((irr, k) =>
    irr !== null && round4(irr) === round4(i.hurdles[k]) ? 'OK' : 'ERROR');
}

/** First period t ≥ 1 with positive cash flow where hurdle k's ending balance is below $1, else null. */
export function hurdleZeroPeriods(r: Results, cashFlows: number[]): (number | null)[] {
  return r.balances.map(bal => {
    for (let t = 1; t < bal.length; t++) if (cashFlows[t] > 0 && bal[t] < 1) return t;
    return null;
  });
}

export interface Threshold { label: string; reached: boolean; period: number | null; year: number | null }

/** Threshold chips (11.3). */
export function thresholdChips(r: Results, i: Inputs): Threshold[] {
  const zero = hurdleZeroPeriods(r, i.cashFlows);
  const chips: Threshold[] = i.hurdles.map((h, k) => {
    const t = zero[k];
    const pct = `${(h * 100).toFixed(2).replace(/\.?0+$/, '')}%`;
    return t === null
      ? { label: `${pct} threshold not reached`, reached: false, period: null, year: null }
      : { label: `${pct} threshold reached in year ${Math.ceil(t / i.periodsPerYear)}`, reached: true, period: t, year: Math.ceil(t / i.periodsPerYear) };
  });
  const top = r.tierLP[r.tierLP.length - 1].some(x => x > 0);
  chips.push({ label: top ? 'Top split reached' : 'Top split not reached', reached: top, period: null, year: null });
  return chips;
}

export interface CheckReport {
  leakage: number;                 // lpDist + gpDist − distributable (TRUNC leakage)
  distributionOK: boolean;         // |leakage| < $1 × tiers × periods
  splitOK: boolean[];              // per tier GP_k / total_k = G_k
  excelErrorCheck: 'OK' | 'ERROR'; // K7
  residual: number[];              // E37:DU37 per period residual
}

export function runChecks(r: Results, i: Inputs): CheckReport {
  const tiers = r.tierLP.length;
  const leakage = r.totals.lpDist + r.totals.gpDist - r.totals.distributable;
  const splitOK = r.tierLP.map((lpRow, k) => {
    const lp = sum(lpRow), gp = sum(r.tierGP[k]);
    if (lp + gp === 0) return true;
    return Math.abs(gp / (lp + gp) - r.gpSplit[k]) < 1e-9;
  });
  const roundMM = (x: number) => Math.round((x / 1e6) * 1e5) / 1e5;
  const k8 = roundMM(sum(r.lpNet) + sum(r.gpNet));
  const k9 = roundMM(sum(i.cashFlows));
  return {
    leakage,
    distributionOK: Math.abs(leakage) < 1 * tiers * i.cashFlows.length,
    splitOK,
    excelErrorCheck: k8 === k9 ? 'OK' : 'ERROR',
    residual: i.cashFlows.map((c, t) => c - (r.gpNet[t] + r.lpNet[t])),
  };
}

export interface Validation { errors: string[]; warnings: string[] }

/** Input validation (2.2, section 9). Errors block the run. */
export function validateInputs(i: Inputs): Validation {
  const errors: string[] = [], warnings: string[] = [];
  const pct = (x: number) => `${+(x * 100).toFixed(4)}%`;
  if (i.hurdles.length < 1 || i.hurdles.length > 6) errors.push('Use between 1 and 6 hurdles.');
  if (i.promotes.length !== i.hurdles.length + 1) errors.push('Each tier needs a promote (hurdles + 1 values).');
  if (!(i.gpCoInvest >= 0 && i.gpCoInvest <= 0.99)) errors.push('GP co-invest must be between 0% and 99%.');
  i.hurdles.forEach((h, k) => {
    if (!(h >= 0 && h <= 0.5)) errors.push(`Hurdle ${k + 1} must be between 0% and 50%.`);
    if (k > 0 && !(h > i.hurdles[k - 1])) errors.push(`Hurdle ${k + 1} (${pct(h)}) must be higher than hurdle ${k} (${pct(i.hurdles[k - 1])}).`);
  });
  i.promotes.forEach((p, k) => {
    if (!(p >= 0 && p <= 0.99)) errors.push(`Promote for tier ${k + 1} must be between 0% and 99%. A 100% promote divides by zero.`);
    if (k > 0 && p < i.promotes[k - 1]) warnings.push(`Promote for tier ${k + 1} is lower than tier ${k}.`);
  });
  if (!(i.holdPeriod >= 1)) errors.push('Hold must be at least 1 period.');
  if (i.holdPeriod > i.cashFlows.length - 1) errors.push(`Hold (${i.holdPeriod}) is longer than the cash flow (${i.cashFlows.length - 1} periods).`);
  if (i.dates.length !== i.cashFlows.length) errors.push('Dates and cash flows must have the same length.');
  if (i.cashFlows.some(x => !Number.isFinite(x))) errors.push('Every cash flow value must be a number.');
  if (!i.cashFlows.some(x => x > 0) || !i.cashFlows.some(x => x < 0))
    errors.push('The cash flow needs at least one negative and one positive value, otherwise IRR is undefined.');
  if (i.cashFlows.length > 0 && !(i.cashFlows[0] < 0))
    warnings.push('Period 0 is not negative. Cash before any contribution goes straight to the top split (Excel behavior).');
  if (i.holdPeriod > 120 && i.periodsPerYear === 12) warnings.push('Hold beyond 120 months is beyond Excel parity.');
  if (i.periodsPerYear !== 12) warnings.push('Non monthly frequency is not Excel verified.');
  return { errors, warnings };
}
