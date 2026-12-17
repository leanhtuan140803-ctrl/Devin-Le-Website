// Figures the exhibit computes inside its renderers: the sensitivity tables, the base rate cases, the comparison's
// lowest-cost marker and the summary spreads. Ported from renderSensitivity, renderSOFRTable, renderComparison,
// renderMatrix, renderPresentClose and renderMast in the original model (kept for tests in __tests__/reference-model.html).
import { calcScenario, parseList } from './engine.ts';
import type { Context, Range, ScenarioResult } from './engine.ts';
import type { CapState } from './model.ts';

/** The senior LTC table never builds more rows than this, so a mistyped maximum cannot build thousands. */
export const MAX_SENS_ROWS = 25;

/** Resolves a sensitivity's chosen scenario by id; a positional value from an old save still works. */
export function findScenario(rs: ScenarioResult[], v: unknown, fallback: number): number {
  const byId = rs.findIndex(r => String(r.sc.id) === String(v));
  if (byId >= 0) return byId;
  const n = +(v as number);
  return (isFinite(n) && n >= 0 && n < rs.length) ? n : Math.min(fallback, rs.length - 1);
}

/** The two scenarios the sensitivity tables test: A for senior LTC, B for junior pricing. A is also the reference. */
export function sensitivityScenarios(state: CapState, rs: ScenarioResult[]) {
  return { a: findScenario(rs, state.conv.sensScenA, 0), b: findScenario(rs, state.conv.sensScenB, rs.length > 1 ? 1 : 0) };
}

/** Senior LTC points: minimum to maximum by the increment, capped at 25 rows, always including the base LTC. */
export function ltcPoints(state: CapState, baseSeniorLTC: number): { pts: number[]; truncated: boolean } {
  const min = +state.conv.sensMin, max = +state.conv.sensMax, step = Math.max(0.0025, +state.conv.sensStep);
  const pts: number[] = [];
  if (isFinite(min) && isFinite(max) && max >= min) {
    for (let v = min; v <= max + 1e-9 && pts.length < MAX_SENS_ROWS; v += step) pts.push(Math.round(v * 10000) / 10000);
  }
  const truncated = isFinite(min) && isFinite(max) && max >= min &&
    pts.length === MAX_SENS_ROWS && pts[pts.length - 1] < max - 1e-9;
  const baseLTC = Math.round(baseSeniorLTC * 10000) / 10000;
  if (!pts.some(p => Math.abs(p - baseLTC) < 1e-6)) {
    if (pts.length >= MAX_SENS_ROWS) pts.pop();
    pts.push(baseLTC);
  }
  pts.sort((a, b) => a - b);
  return { pts, truncated };
}

export interface LtcRow {
  ltc: number;
  /** The scenario's own senior LTC. */
  base: boolean;
  /** Total leverage breaches the ceiling: not fundable under the stated constraint. */
  over: boolean;
  r: ScenarioResult;
}

/** LP equity required as senior LTC moves, for the scenario chosen as A. */
export function ltcSensitivity(state: CapState, ctx: Context, rs: ScenarioResult[]) {
  const { a } = sensitivityScenarios(state, rs);
  const A = rs[a];
  const { pts, truncated } = ltcPoints(state, A.seniorLTC);
  const rows: LtcRow[] = pts.map(p => {
    const r = calcScenario(A.sc, ctx, { seniorLTC: p });
    return { ltc: p, base: Math.abs(p - A.seniorLTC) < 1e-6, over: r.totalLeverage > ctx.maxCombinedLTC + 1e-9, r };
  });
  const lp = rows.map(x => x.r.lpRequired).filter(v => isFinite(v));
  return {
    scenario: a, rows, truncated,
    /** Colour scale bounds: LP required across the rows. */
    lo: Math.min(...lp), hi: Math.max(...lp),
    anyOver: rows.some(x => x.over),
    /** Sponsor equity is held constant down the table. */
    sponsorApplied: ctx.sponsorApplied,
  };
}

export interface JuniorDebtRow {
  rate: number; base: boolean;
  /** Blended cost of debt at this junior cost; null without debt. */
  blended: number | null;
  /** Annualized interest on the full debt balance. */
  interest: number | null;
  /** Change in that interest against the reference scenario (A). */
  vsRef: number | null;
}
export interface PrefRow {
  rate: number; base: boolean;
  /** Preferred return accrued over the construction period on the average outstanding balance (simple, not compounded). */
  accrual: number;
  balancePlusAccrual: number;
  /** Accrual as a share of the common equity behind it; null when common equity is not positive. */
  accrualToCommon: number | null;
  /** Cost of the senior debt and preferred equity standing ahead of common equity. */
  aheadCost: number | null;
}

export type JuniorSensitivity =
  | { kind: 'none'; scenario: number; ref: number }
  | {
    kind: 'debt'; scenario: number; ref: number; rows: JuniorDebtRow[]; lo: number; hi: number;
    /** Debt weights do not move with junior pricing. */
    weights: { senior: number; junior: number; soft: number };
    /** Common equity saved against the reference scenario, the same at every rate. */
    commonEquityChange: number;
  }
  | {
    kind: 'pref'; scenario: number; ref: number; rows: PrefRow[]; lo: number; hi: number;
    commonEquityChange: number;
  };

/** Junior pricing cases for the scenario chosen as B: blended debt cost, or for preferred equity the cost ahead of common. */
export function juniorSensitivity(state: CapState, ctx: Context, rs: ScenarioResult[]): JuniorSensitivity {
  const { a, b } = sensitivityScenarios(state, rs);
  const A = rs[a], B = rs[b], ref = A;
  const cases = parseList(state.conv.jrSensList).map(x => x / 100);
  if (!B.juniorOn) return { kind: 'none', scenario: b, ref: a };
  const isBase = (p: number) => !!(B.juniorRate && Math.abs(p - B.juniorRate.lo) < 1e-6);
  if (B.juniorIsDebt) {
    const rows: JuniorDebtRow[] = cases.map(p => {
      const c = calcScenario(B.sc, ctx, { juniorRate: p });
      return {
        rate: p, base: isBase(p),
        blended: c.blendedDebt ? c.blendedDebt.lo : null,
        interest: c.annualDebtInterest ? c.annualDebtInterest.lo : null,
        vsRef: (c.annualDebtInterest && ref.annualDebtInterest) ? c.annualDebtInterest.lo - ref.annualDebtInterest.lo : null,
      };
    });
    const bl = rows.map(x => x.blended).filter((v): v is number => v !== null && isFinite(v));
    return {
      kind: 'debt', scenario: b, ref: a, rows, lo: Math.min(...bl), hi: Math.max(...bl),
      weights: { senior: B.seniorWt, junior: B.juniorWt, soft: B.softWt },
      commonEquityChange: ref.commonEquity - B.commonEquity,
    };
  }
  // Classified outside total debt: priced against the common equity behind it.
  const rows: PrefRow[] = cases.map(p => {
    const accrual = B.prefEquity * p * ctx.years * B.avgOut;
    const aheadCost = (B.seniorAmt + B.prefEquity) > 0
      ? (B.seniorAmt * B.seniorRate + B.prefEquity * p) / (B.seniorAmt + B.prefEquity) : null;
    return {
      rate: p, base: isBase(p), accrual, balancePlusAccrual: B.prefEquity + accrual,
      accrualToCommon: B.commonEquity > 0 ? accrual / B.commonEquity : null, aheadCost,
    };
  });
  const ah = rows.map(x => x.aheadCost).filter((v): v is number => v !== null && isFinite(v));
  return { kind: 'pref', scenario: b, ref: a, rows, lo: Math.min(...ah), hi: Math.max(...ah), commonEquityChange: ref.commonEquity - B.commonEquity };
}

export interface BaseRateRow {
  rate: number; base: boolean; seniorRate: number;
  blended: Range | null;
  /** Interest carry, where the scenario models it. */
  carry: Range | null;
  /** Carry plus fees where carry is modeled; fees alone where only fees are entered; otherwise null. */
  carryPlusFees: Range | null;
  feesOnly: boolean;
}

/** Each scenario repriced at each base rate case. */
export function baseRateSensitivity(state: CapState, ctx: Context, rs: ScenarioResult[]) {
  const pts = parseList(state.conv.sofrList).map(x => x / 100);
  return rs.map(r => {
    const rows: BaseRateRow[] = pts.map(p => {
      const c = calcScenario(r.sc, ctx, { sofr: p });
      const carry = r.carryOn ? c.carryTotal : null;
      return {
        rate: p, base: Math.abs(p - ctx.sofr) < 1e-6, seniorRate: c.seniorRate, blended: c.blendedDebt, carry,
        carryPlusFees: carry ? { lo: carry.lo + c.feesTotal, hi: carry.hi + c.feesTotal } : (c.feesEntered ? { lo: c.feesTotal, hi: c.feesTotal } : null),
        feesOnly: !carry && c.feesEntered,
      };
    });
    const bl = rows.map(x => (x.blended ? x.blended.lo : null)).filter((v): v is number => v !== null && isFinite(v));
    return { r, rows, lo: Math.min(...bl), hi: Math.max(...bl) };
  });
}

/** Which scenario the comparison marks as lowest: only when every scenario has a value and they differ. */
export function lowestIndex(vals: (number | null)[]): number {
  if (vals.length < 2) return -1;
  if (vals.every(v => v !== null && isFinite(v)) && Math.max(...(vals as number[])) - Math.min(...(vals as number[])) > 1e-9)
    return vals.indexOf(Math.min(...(vals as number[])));
  return -1;
}

/** Preferred equity's share of total leverage: total leverage less combined debt LTC. */
export const prefComponent = (r: ScenarioResult) => r.totalLeverage - r.combinedDebtLTC;

/** Total development cost per unit; 0 without units. */
export const costPerUnit = (state: CapState, ctx: Context) => (state.project.units > 0 ? ctx.tdc / state.project.units : 0);

/** The comparison's headline spreads: LP equity across the structures and blended debt cost across them. */
export function spreads(rs: ScenarioResult[], ctx: Context) {
  const lps = rs.map(r => r.lpRequired);
  const lo = Math.min(...lps), hi = Math.max(...lps);
  const withDebt = rs.filter(r => r.blendedDebt);
  const blended = withDebt.length > 1
    ? {
      lo: Math.min(...withDebt.map(r => (r.blendedDebt as Range).lo)),
      hi: Math.max(...withDebt.map(r => (r.blendedDebt as Range).hi)),
    }
    : null;
  return {
    lp: {
      lo, hi, loIdx: lps.indexOf(lo), hiIdx: lps.indexOf(hi), spread: hi - lo,
      spreadPctTDC: ctx.tdc > 0 ? (hi - lo) / ctx.tdc : 0,
      /** The structures differ in equity cheque by more than $5,000. */
      differs: hi - lo > 5000,
    },
    blended: blended && { ...blended, spread: blended.hi - blended.lo },
  };
}
