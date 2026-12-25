// Glue between the UI's assumptions and the engine. No math lives here.
import { runWaterfall, buildDates, generateCashFlows } from './engine.ts';
import type { Inputs, Results, Compounding, DateConvention } from './engine.ts';
import { runChecks, validateInputs, thresholdChips, hurdleIRRs, excelHurdleChecks, hurdleZeroPeriods } from './checks.ts';
import type { CheckReport, Threshold, Validation } from './checks.ts';

export type Frequency = 'monthly' | 'quarterly' | 'annual';
export const PERIODS_PER_YEAR: Record<Frequency, number> = { monthly: 12, quarterly: 4, annual: 1 };

export interface CapitalCall { period: number; amount: number }

export interface ImportedCashFlow { cashFlows: number[]; dates: Date[] | null; name: string }

export interface AppInputs {
  totalEquity: number;
  gpCoInvest: number;
  hurdles: number[];
  promotes: number[];
  frequency: Frequency;
  startDate: string;          // YYYY-MM-DD
  holdPeriods: number;
  compounding: Compounding;
  dateConvention: DateConvention;
  truncateRemaining: boolean;
  annualCashYield: number;
  saleProceeds: number;
  capitalCalls: CapitalCall[];
  source: 'generator' | 'import';
  imported: ImportedCashFlow | null;
}

export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const DEFAULT_INPUTS = (): AppInputs => ({
  totalEquity: 10_000_000,
  gpCoInvest: 0.05,
  hurdles: [0.065, 0.08, 0.12],
  promotes: [0, 0.2, 0.35, 0.5],
  frequency: 'monthly',
  startDate: todayISO(),
  holdPeriods: 60,
  compounding: 'effective',
  dateConvention: 'excelStub',
  truncateRemaining: true,
  annualCashYield: 0.06,
  saleProceeds: 13_500_000,
  capitalCalls: [],
  source: 'generator',
  imported: null,
});

export function parseISODate(s: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

export interface Model {
  app: AppInputs;
  inputs: Inputs;
  validation: Validation;
  results: Results | null;         // null when validation has errors
  checks: CheckReport | null;
  chips: Threshold[];
  hurdleIRR: (number | null)[];
  excelChecks: ('OK' | 'ERROR')[];
  zeroPeriods: (number | null)[];
  excelVerified: boolean;
}

export function buildModel(app: AppInputs): Model {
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
    // Excel runs 121 monthly columns; past that (or for other frequencies) run hold + 1 periods.
    const total = Math.max(app.holdPeriods + 1, p === 12 ? 121 : 0);
    cashFlows = generateCashFlows(app.totalEquity, app.holdPeriods, app.annualCashYield, app.saleProceeds, p, total,
      app.capitalCalls);
    dates = buildDates(startDate, cashFlows.length, p, app.dateConvention);
    app.capitalCalls.forEach((c, k) => {
      if (!(c.period >= 1 && c.period <= app.holdPeriods)) extraErrors.push(`Capital call ${k + 1}: period must be between 1 and the hold.`);
      if (!(c.amount > 0)) extraErrors.push(`Capital call ${k + 1}: amount must be above zero.`);
    });
    if (!(app.totalEquity > 0)) extraErrors.push('Total equity must be above zero.');
  }

  const inputs: Inputs = {
    cashFlows, dates, holdPeriod: app.holdPeriods, gpCoInvest: app.gpCoInvest,
    hurdles: app.hurdles, promotes: app.promotes, periodsPerYear: p,
    compounding: app.compounding, truncateRemaining: app.truncateRemaining,
  };
  const v = validateInputs(inputs);
  const validation = { errors: [...extraErrors, ...v.errors], warnings: v.warnings };
  const excelVerified = p === 12 && app.compounding === 'effective' && app.dateConvention === 'excelStub'
    && app.truncateRemaining && app.holdPeriods <= 120 && cashFlows.length <= 121;

  if (validation.errors.length) {
    return { app, inputs, validation, results: null, checks: null, chips: [], hurdleIRR: [], excelChecks: [], zeroPeriods: [], excelVerified };
  }
  const results = runWaterfall(inputs);
  return {
    app, inputs, validation, results,
    checks: runChecks(results, inputs),
    chips: thresholdChips(results, inputs),
    hurdleIRR: hurdleIRRs(results, dates),
    excelChecks: excelHurdleChecks(results, inputs),
    zeroPeriods: hurdleZeroPeriods(results, cashFlows),
    excelVerified,
  };
}

/** Schedule export (11.5). */
export function scheduleCsv(m: Model): string {
  const r = m.results;
  if (!r) return '';
  const N = m.inputs.hurdles.length, p = m.inputs.periodsPerYear;
  const head = ['period', 'date', 'year', 'levered_btcf', 'lp_contribution', 'gp_contribution'];
  for (let k = 1; k <= N; k++) head.push(...['begin_balance', 'pref', 'lp_contribution', 'prior_lp_dist', 'lp_dist', 'gp_dist', 'end_balance', 'cash_remaining'].map(c => `h${k}_${c}`));
  head.push('top_tier_lp_dist', 'top_tier_gp_dist', 'lp_total_dist', 'gp_total_dist', 'lp_net_cf', 'gp_net_cf', 'residual');
  const rows = m.inputs.cashFlows.map((c, t) => {
    const gated = t > m.inputs.holdPeriod;
    const row: (string | number)[] = [t, m.inputs.dates[t].toISOString().slice(0, 10), Math.ceil(t / p), c, r.lpContrib[t], r.gpContrib[t]];
    for (let k = 0; k < N; k++) {
      row.push(...(gated ? ['', '', 0, 0, 0, 0, '', 0] :
        [r.beginBalances[k][t], r.prefs[k][t], -r.lpContrib[t], r.priors[k][t], r.tierLP[k][t], r.tierGP[k][t], r.balances[k][t], r.remaining[k][t]]));
    }
    row.push(r.tierLP[N][t], r.tierGP[N][t], r.lpDist[t], r.gpDist[t], r.lpNet[t], r.gpNet[t], m.checks!.residual[t]);
    return row.join(',');
  });
  return [head.join(','), ...rows].join('\n');
}

/** Baseline snapshot (11.6). */
export interface Baseline {
  lpIRR: number | null; lpEMx: number; lpTotal: number;
  gpIRR: number | null; gpEMx: number; gpTotal: number;
  propertyIRR: number | null; propertyEMx: number;
  tierLP: number[]; tierGP: number[];
  zeroPeriods: (number | null)[];
  app: AppInputs;
}

export function snapshot(m: Model): Baseline | null {
  const r = m.results;
  if (!r) return null;
  const s = (a: number[]) => a.reduce((x, y) => x + y, 0);
  return {
    lpIRR: r.lpIRR, lpEMx: r.lpEMx, lpTotal: r.totals.lpDist,
    gpIRR: r.gpIRR, gpEMx: r.gpEMx, gpTotal: r.totals.gpDist,
    propertyIRR: r.propertyIRR, propertyEMx: r.propertyEMx,
    tierLP: r.tierLP.map(s), tierGP: r.tierGP.map(s),
    zeroPeriods: m.zeroPeriods, app: structuredClone(m.app),
  };
}
