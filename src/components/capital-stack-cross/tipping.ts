// Tipping points: where one structure's figure meets another's as a single input moves. Each is found by running the
// engine (calcScenario, the same function behind every table) across the input's range, then narrowing to the point
// where the two figures cross. No formula is added: the point is an input value, and the figures on either side of it
// are engine results. One per metric, never a single "winner": which side of a trade is better is a judgement.
import type { CapState } from '@/lib/capital-stack/model.ts';
import { calcScenario } from '@/lib/capital-stack/engine.ts';
import type { Context, ScenarioResult } from '@/lib/capital-stack/engine.ts';
import { juniorSensitivity, sensitivityScenarios } from '@/lib/capital-stack/analysis.ts';
import { money, pct, rate2, shortName } from './text';

export type TipId = 'interest' | 'blended' | 'lp';

export interface TipPoint {
  id: TipId;
  /** The structure whose input moves, and the one it is measured against (indexes into rs). */
  vary: number;
  ref: number;
  input: 'juniorRate' | 'seniorLTC';
  /** The input value where the two figures meet. */
  at: number;
  /** The reference structure's figure: the level the moving structure meets. */
  level: number;
  /** Past the tipping point, the moving structure's figure runs higher (1) or lower (−1) than the reference's. */
  above: 1 | -1;
  /** The tipping point as a sentence, and as a label for a line on a table or chart. */
  sentence: string;
  short: string;
  /** Engine figures at the tipping point, for the audit: the moving structure's and the reference's. */
  check: { varied: number; ref: number };
  /** The range the engine was run across, and its step, before narrowing. */
  scan: { lo: number; hi: number; step: number };
}

/** Input values in tipping points carry one more decimal than the tables, since they are exact solutions. */
export const tipRate = (v: number) => pct(v, 3);
export const tipLtc = (v: number) => pct(v, 2);

/** The ranges each input is run across before narrowing: junior cost 0% to 50% by 0.5%, senior LTC 0% to 100% by 1%. */
const JR_SCAN = { lo: 0, hi: 0.5, step: 0.005 };
const LTC_SCAN = { lo: 0, hi: 1, step: 0.01 };

/** Where f crosses zero between lo and hi: a scan at `step`, then 60 halvings. Null when it never crosses. */
function solve(f: (x: number) => number | null, lo: number, hi: number, step: number): number | null {
  let x0 = lo, f0 = f(lo);
  if (f0 === 0) return lo;
  for (let k = 1; lo + k * step <= hi + 1e-12; k++) {
    const x1 = lo + k * step, f1 = f(x1);
    if (f0 !== null && f1 !== null && (f1 === 0 || (f0 < 0) !== (f1 < 0))) {
      let a = x0, b = x1;
      const fa0 = f0;
      for (let i = 0; i < 60; i++) {
        const m = (a + b) / 2, fm = f(m);
        if (fm === null) return null;
        if (fm !== 0 && (fm < 0) === (fa0 < 0)) a = m; else b = m;
      }
      return (a + b) / 2;
    }
    x0 = x1; f0 = f1;
  }
  return null;
}

export function tippingPoints(state: CapState, ctx: Context, rs: ScenarioResult[]): TipPoint[] {
  if (rs.length < 2) return [];
  const { a, b } = sensitivityScenarios(state, rs);
  if (a === b) return [];
  const A = rs[a], B = rs[b], An = shortName(A.name), Bn = shortName(B.name);
  const out: TipPoint[] = [];

  // Junior pricing of the second sensitivity structure, against the first.
  const J = juniorSensitivity(state, ctx, rs);
  if (J.kind === 'debt') {
    const at = (x: number) => calcScenario(B.sc, ctx, { juniorRate: x });
    const interest = (x: number) => at(x).annualDebtInterest?.lo ?? null;
    const blended = (x: number) => at(x).blendedDebt?.lo ?? null;
    const metric = (id: 'interest' | 'blended', fn: (x: number) => number | null, level: number | null) => {
      if (level === null) return;
      const x = solve(v => { const m = fn(v); return m === null ? null : m - level; }, JR_SCAN.lo, JR_SCAN.hi, JR_SCAN.step);
      if (x === null) return;
      const past = fn(Math.min(0.5, x + 0.001)), varied = fn(x);
      if (past === null || varied === null) return;
      const above: 1 | -1 = past >= level ? 1 : -1;
      const ranged = id === 'interest'
        ? !!A.annualDebtInterest && A.annualDebtInterest.hi - A.annualDebtInterest.lo > 0.5
        : !!A.blendedDebt && A.blendedDebt.hi - A.blendedDebt.lo > 1e-9;
      const low = ranged ? ' at the low end of its range' : '';
      out.push(id === 'interest'
        ? {
          id, vary: b, ref: a, input: 'juniorRate', at: x, level, above, check: { varied, ref: level }, scan: JR_SCAN,
          sentence: `Above a junior cost of ${tipRate(x)}, ${Bn} pays ${above > 0 ? 'more' : 'less'} interest a year than ${An}${low}, ${money(level)}.`,
          short: `Interest a year matches ${An} at ${tipRate(x)}`,
        }
        : {
          id, vary: b, ref: a, input: 'juniorRate', at: x, level, above, check: { varied, ref: level }, scan: JR_SCAN,
          sentence: `Above a junior cost of ${tipRate(x)}, ${Bn}'s blended cost of debt runs ${above > 0 ? 'higher' : 'lower'} than ${An}'s ${rate2(level)}${low}.`,
          short: `Blended cost matches ${An} at ${tipRate(x)}`,
        });
    };
    metric('interest', interest, A.annualDebtInterest ? A.annualDebtInterest.lo : null);
    metric('blended', blended, A.blendedDebt ? A.blendedDebt.lo : null);
  }

  // Senior LTC of the first sensitivity structure, against the second structure's LP equity.
  if (!A.lpOverridden) {
    const lp = (x: number) => calcScenario(A.sc, ctx, { seniorLTC: x }).lpRequired;
    const level = B.lpRequired;
    const x = solve(v => lp(v) - level, LTC_SCAN.lo, LTC_SCAN.hi, LTC_SCAN.step);
    if (x !== null) {
      const past = lp(Math.min(1, x + 0.001));
      const above: 1 | -1 = past > level ? 1 : -1;
      out.push({
        id: 'lp', vary: a, ref: b, input: 'seniorLTC', at: x, level, above, check: { varied: lp(x), ref: level }, scan: LTC_SCAN,
        sentence: `Above a senior LTC of ${tipLtc(x)}, ${An} needs ${above < 0 ? 'less' : 'more'} LP equity than ${Bn}'s ${money(level)}.`,
        short: `LP equity matches ${Bn} at ${tipLtc(x)}`,
      });
    }
  }
  return out;
}
