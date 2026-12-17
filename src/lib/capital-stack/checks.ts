// Model checks and the assumptions still to confirm. Ports validate() and confirmations() from
// the original model (kept for tests in __tests__/reference-model.html): the same conditions, thresholds and order. They return codes and values
// rather than sentences, so the page can write its own wording; the exhibit's sentences use dash punctuation.
import { OTHER_CLASSES } from './model.ts';
import type { CapState, OtherClass } from './model.ts';
import type { Context, ScenarioResult } from './engine.ts';

/** e: error, w: review, i: note. */
export type Level = 'e' | 'w' | 'i';

export type FlagCode =
  | 'tdcZero'              // total development cost is zero
  | 'pctOver100'           // a percentage entered above 100%: field, value
  | 'sensRangeInverted'    // sensitivity minimum LTC not below the maximum
  | 'sponsorZero'          // sponsor sources total $0
  | 'sponsorUncredited'    // sponsor sources not recognized as equity: amount
  | 'otherUnclassified'    // other source with no class: label
  | 'otherNoRate'          // classified other source with no rate or return: label, cls
  | 'seniorOver100'        // senior LTC above 100%: value
  | 'leverageOverCeiling'  // total leverage above the ceiling: value, ceiling
  | 'seniorOverCeiling'    // senior LTC alone above the ceiling: value, ceiling
  | 'covenantShort'        // lender equity covenant not met: amount (equity), value (% of TDC), ceiling (required %), shortfall
  | 'overFunded'           // sponsor and tax-credit sources exceed common equity: amount
  | 'gap'                  // sources do not reconcile to uses: amount (positive is short)
  | 'stackNot100'          // stack does not sum to 100%: value
  | 'seniorRateHigh'       // senior rate above 30%: value
  | 'juniorRateHigh'       // junior cost above 60%: value
  | 'juniorRateMissing'    // junior cost not entered
  | 'seniorRateZero'       // senior rate is zero
  | 'juniorRangeInverted'  // junior range low above high
  | 'juniorExcluded'       // a debt instrument classified outside debt
  | 'prefAsDebt'           // preferred or structured equity classified as debt
  | 'juniorOverCapacity'   // junior debt above capacity under the ceiling: amount, capacity
  | 'feesHigh'             // fees above 15% of TDC: amount, value (share of TDC)
  | 'lpOverridden';        // LP equity entered by hand

export interface Flag {
  level: Level; code: FlagCode;
  /** Index of the scenario the flag belongs to; absent for model-wide flags. */
  scenario?: number;
  field?: 'maxCombinedLTC' | 'sensMin' | 'sensMax';
  value?: number; ceiling?: number; amount?: number; capacity?: number; shortfall?: number;
  label?: string; cls?: OtherClass;
}

export function validate(state: CapState, rs: ScenarioResult[], ctx: Context): Flag[] {
  const out: Flag[] = [];
  if (!(ctx.tdc > 0)) out.push({ level: 'e', code: 'tdcZero' });
  // A percentage entered above 100% is an entry error, not an assumption.
  ([['maxCombinedLTC', ctx.maxCombinedLTC], ['sensMin', +state.conv.sensMin], ['sensMax', +state.conv.sensMax]] as const)
    .forEach(([field, v]) => {
      if (isFinite(v) && v > 1.0001) out.push({ level: 'e', code: 'pctOver100', field, value: v });
    });
  const mn = +state.conv.sensMin, mx = +state.conv.sensMax;
  if (isFinite(mn) && isFinite(mx) && !(mn < mx)) out.push({ level: 'w', code: 'sensRangeInverted' });
  if (state.sponsor.length && ctx.sponsorTotal <= 0) out.push({ level: 'w', code: 'sponsorZero' });
  // Uncredited sponsor sources are a covenant question, not a funding shortfall.
  if (ctx.sponsorCredited < ctx.sponsorTotal && ctx.covBasis === 'credited')
    out.push({ level: 'i', code: 'sponsorUncredited', amount: ctx.sponsorTotal - ctx.sponsorCredited });
  ctx.otherLines.forEach(l => {
    if (!(l.amount > 0)) return;
    const cls = OTHER_CLASSES[l.cls];
    if (l.cls === 'other') out.push({ level: 'w', code: 'otherUnclassified', label: l.label });
    else if (cls.wacc === 'rate' && l.rate === null) out.push({ level: 'w', code: 'otherNoRate', label: l.label, cls: l.cls });
  });

  rs.forEach((r, i) => {
    const at = { scenario: i };
    if (r.seniorLTC > 1.0001) out.push({ level: 'e', code: 'seniorOver100', ...at, value: r.seniorLTC });
    // The combined test is the one that matters; a senior-only breach with room under the ceiling is the lesser one.
    if (r.totalLeverage > ctx.maxCombinedLTC + 1e-9)
      out.push({ level: 'e', code: 'leverageOverCeiling', ...at, value: r.totalLeverage, ceiling: ctx.maxCombinedLTC });
    if (r.seniorLTC > ctx.maxCombinedLTC + 1e-9)
      out.push({ level: 'w', code: 'seniorOverCeiling', ...at, value: r.seniorLTC, ceiling: ctx.maxCombinedLTC });
    if (!r.covPass && ctx.tdc > 0)
      out.push({ level: 'w', code: 'covenantShort', ...at, amount: r.covEquity, value: r.covEquityPct, ceiling: r.covRequiredPct, shortfall: r.covShortfall });
    if (r.lpResidual < -5000) out.push({ level: 'w', code: 'overFunded', ...at, amount: -r.lpResidual });
    if (Math.abs(r.gap) > 5000) out.push({ level: r.gap > 0 ? 'e' : 'w', code: 'gap', ...at, amount: r.gap });
    else if (Math.abs(r.stackPct - 1) > 0.0005 && ctx.tdc > 0) out.push({ level: 'e', code: 'stackNot100', ...at, value: r.stackPct });
    if (r.seniorRate > 0.30) out.push({ level: 'w', code: 'seniorRateHigh', ...at, value: r.seniorRate });
    if (r.juniorOn && r.juniorRate && r.juniorRate.hi > 0.60) out.push({ level: 'w', code: 'juniorRateHigh', ...at, value: r.juniorRate.hi });
    if (r.juniorOn && !((r.juniorRate as { lo: number }).lo > 0)) out.push({ level: 'w', code: 'juniorRateMissing', ...at });
    if (!(r.seniorRate > 0)) out.push({ level: 'w', code: 'seniorRateZero', ...at });
    if (r.juniorOn && r.juniorRate && r.juniorRate.lo > r.juniorRate.hi) out.push({ level: 'w', code: 'juniorRangeInverted', ...at });
    const t = r.sc.junior.type;
    if (r.juniorOn && !r.juniorIsDebt && t !== 'pref' && t !== 'structured') out.push({ level: 'w', code: 'juniorExcluded', ...at });
    if (r.juniorOn && r.juniorIsDebt && (t === 'pref' || t === 'structured')) out.push({ level: 'w', code: 'prefAsDebt', ...at });
    if (r.juniorOn && r.juniorAmt > r.juniorCapacity + 5000 && r.juniorIsDebt)
      out.push({ level: 'w', code: 'juniorOverCapacity', ...at, amount: r.juniorAmt, capacity: r.juniorCapacity });
    if (r.feesEntered && ctx.tdc > 0 && r.feesTotal > 0.15 * ctx.tdc)
      out.push({ level: 'w', code: 'feesHigh', ...at, amount: r.feesTotal, value: r.feesTotal / ctx.tdc });
    if (r.lpOverridden) out.push({ level: 'i', code: 'lpOverridden', ...at });
  });
  return out;
}

export type ConfirmCode =
  | 'ceilingAssumed'        // the leverage ceiling is a chosen constraint, not an industry rule
  | 'baseRateHeld'          // the base rate note and rate; no forward curve
  | 'noFloor'               // senior base-rate floor not applied
  | 'noLender'              // senior lender not identified
  | 'juniorUndetermined'    // junior structure undetermined
  | 'juniorRange'           // junior priced as a range, not a quote
  | 'feesNotEntered'        // no lender or third-party fees entered
  | 'carryNotModeled'       // interest reserve or carry not modeled
  | 'currentPayDisclosure'  // current pay is disclosure only; accrued balances compound
  | 'juniorDrawCurve'       // junior carried on the senior's average-outstanding curve
  | 'waccWithheld'          // weighted cost of capital withheld: missing returns
  | 'sponsorUncreditedLines'// sponsor lines without equity credit: labels
  | 'sponsorAggregate'      // sponsor sources shown as one line
  | 'landBasisMissing';     // land basis not entered

export interface Confirm { code: ConfirmCode; scenario?: number; labels?: string[]; value?: number }

export function confirmations(state: CapState, rs: ScenarioResult[], ctx: Context): Confirm[] {
  const out: Confirm[] = [];
  out.push({ code: 'ceilingAssumed', value: ctx.maxCombinedLTC });
  if (state.market.sofrLabel) out.push({ code: 'baseRateHeld', value: state.market.sofr });
  rs.forEach((r, i) => {
    const sc = r.sc;
    if (!sc.senior.useFloor) out.push({ code: 'noFloor', scenario: i });
    if (!sc.senior.lender) out.push({ code: 'noLender', scenario: i });
    if (r.juniorOn && sc.junior.type === 'other') out.push({ code: 'juniorUndetermined', scenario: i });
    if (r.juniorOn && sc.junior.rateMode === 'range') out.push({ code: 'juniorRange', scenario: i });
    if (!r.feesEntered) out.push({ code: 'feesNotEntered', scenario: i });
    if (!r.carryOn) out.push({ code: 'carryNotModeled', scenario: i });
    if (r.juniorOn) {
      out.push({ code: 'currentPayDisclosure', scenario: i, value: r.currentPayPct });
      out.push({ code: 'juniorDrawCurve', scenario: i, value: r.avgOut });
    }
    if (r.waccMissing.length) out.push({ code: 'waccWithheld', scenario: i, labels: r.waccMissing });
  });
  const uncredited = state.sponsor.filter(s => !s.credit);
  if (uncredited.length) out.push({ code: 'sponsorUncreditedLines', labels: uncredited.map(s => s.label) });
  if (state.sponsor.length === 1) out.push({ code: 'sponsorAggregate' });
  if (!(state.project.landBasis > 0)) out.push({ code: 'landBasisMissing' });
  return out;
}

/** The model's overall status, as the exhibit's status pill reads it. */
export function status(rs: ScenarioResult[], flags: Flag[]) {
  const balanced = rs.every(r => Math.abs(r.gap) <= 5000);
  const full = rs.every(r => Math.abs(r.stackPct - 1) <= 0.0005);
  const errors = flags.filter(f => f.level === 'e').length;
  const warnings = flags.filter(f => f.level === 'w').length;
  return { balanced, full, errors, warnings, pass: balanced && full && !errors };
}
