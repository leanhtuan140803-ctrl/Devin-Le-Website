// Capital stack engine: one function of (scenario, context, overrides) per structure.
// A line-by-line port of buildContext, effectiveBase, seniorRateOf, juniorRatePair, avgOutstanding and calcScenario in
// the original model (kept for tests in __tests__/reference-model.html). Formulas, operation order and input coercion are kept as the exhibit
// has them, so results match it to the last bit. Do not "improve" them here: change the exhibit's math first, if ever.
import { JUNIOR_TYPES, OTHER_CLASSES } from './model.ts';
import type { CapState, OtherClass, Scenario, SponsorBasis } from './model.ts';

/** The exhibit's (+x || 0): a blank, missing or non-numeric entry counts as zero. */
const num = (x: unknown): number => +(x as number) || 0;

export interface Range { lo: number; hi: number }

export interface OtherLine { idx: number; label: string; cls: OtherClass; amount: number; rate: number | null }

/** Figures shared by every scenario: the project, the market, the sponsor and other sources. */
export interface Context {
  tdc: number; sofr: number; prime: number; maxCombinedLTC: number;
  sponsorTotal: number; sponsorCredited: number; otherTotal: number; otherLines: OtherLine[];
  otherSoft: number; otherGrant: number; otherTce: number; otherOther: number;
  /** Every sponsor dollar funds the project, credited or not. */
  sponsorApplied: number;
  /** Sponsor dollars counted toward the lender equity covenant. */
  sponsorCovenant: number;
  covBasis: SponsorBasis;
  /** Equity the leverage ceiling implies: 1 − maximum combined LTC. */
  reqEquityPct: number;
  /** Construction period in years. */
  years: number;
}

/** Sensitivity overrides: a field left out or null uses the scenario's own assumption. */
export interface Overrides { seniorLTC?: number | null; juniorLTC?: number | null; juniorRate?: number | null; sofr?: number | null }

export type SegmentKey = 'senior' | 'junior' | 'soft' | 'pref' | 'grant' | 'othersrc' | 'tce' | 'gp' | 'lp' | 'gap';
/** One band of the capital stack, bottom (senior) to top (LP). */
export interface Segment { key: SegmentKey; label: string; amt: number; pct: number; note?: string }

export interface ScenarioResult {
  sc: Scenario; id: string; name: string;
  // Senior debt
  seniorAmt: number; seniorLTC: number; baseRate: number | null; seniorRate: number; spread: number;
  // Junior capital
  juniorOn: boolean; juniorAmt: number; juniorLTC: number; juniorIsDebt: boolean; juniorRate: Range | null;
  juniorDebt: number; prefEquity: number;
  // Leverage
  softDebt: number; totalDebt: number; combinedDebtLTC: number; totalLeverage: number;
  juniorCapacityPct: number; juniorCapacity: number;
  // Equity
  sponsorTotal: number; sponsorCredited: number; sponsorApplied: number; otherTotal: number;
  otherGrant: number; otherTce: number; otherOther: number;
  commonEquity: number; commonEquityPct: number; lpResidual: number; lpOverridden: boolean;
  lpRequired: number; lpPctTDC: number; gpShare: number; lpShare: number; tceShare: number;
  // Lender equity covenant
  covBasis: SponsorBasis; covEquity: number; covEquityPct: number; covRequiredPct: number; covRequired: number;
  covPass: boolean; covShortfall: number;
  // Sources and uses
  sources: number; uses: number; gap: number;
  // Cost of debt
  softInterest: number; blendedDebt: Range | null; seniorWt: number; juniorWt: number; softWt: number;
  // Fees and carry
  avgOut: number; feeSenior: number; feeJunior: number; feeFlat: number; feesTotal: number; feesEntered: boolean;
  carryOn: boolean; carrySenior: number; carryJunior: Range | null; carryTotal: Range; currentPayPct: number;
  annualDebtInterest: Range | null; effFinCost: Range | null;
  // Weighted cost of capital: set only when every required return is assumed
  waccMissing: string[]; wacc: Range | null; waccBase?: number;
  // Structure
  providers: number; intercreditor: boolean;
  segments: Segment[]; stackPct: number; stackScale: number;
}

export function buildContext(state: CapState): Context {
  const sp = state.sponsor;
  const sponsorTotal = sp.reduce((a, r) => a + num(r.amount), 0);
  const sponsorCredited = sp.reduce((a, r) => a + (r.credit ? num(r.amount) : 0), 0);
  const otherTotal = state.other.reduce((a, r) => a + num(r.amount), 0);
  // Normalised once here, so calcScenario stays a function of (sc, ctx, o).
  const otherLines: OtherLine[] = state.other.map((o, idx) => {
    const cls = ((OTHER_CLASSES as Record<string, unknown>)[o.cls] ? o.cls : 'other') as OtherClass;
    const raw = o.rate as unknown;
    const rt = (raw === null || raw === undefined || raw === '' || !isFinite(+(raw as number))) ? null : +(raw as number);
    return { idx, label: o.label || '', cls, amount: num(o.amount), rate: rt };
  });
  const byClass = (k: OtherClass) => otherLines.reduce((a, l) => a + (l.cls === k ? l.amount : 0), 0);
  const maxLTC = num(state.conv.maxCombinedLTC);
  return {
    tdc: num(state.project.tdc),
    sofr: num(state.market.sofr),
    prime: num(state.market.prime),
    maxCombinedLTC: maxLTC,
    sponsorTotal, sponsorCredited, otherTotal, otherLines,
    otherSoft: byClass('soft'), otherGrant: byClass('grant'),
    otherTce: byClass('tce'), otherOther: byClass('other'),
    sponsorApplied: sponsorTotal,
    sponsorCovenant: state.conv.sponsorBasis === 'credited' ? sponsorCredited : sponsorTotal,
    covBasis: state.conv.sponsorBasis,
    reqEquityPct: Math.max(0, 1 - maxLTC),
    years: num(state.project.constructionMonths) / 12,
  };
}

/** The floating base after any floor and cap; null for a fixed-rate loan. */
export function effectiveBase(sc: Scenario, ctx: Context, sofrOverride?: number | null): number | null {
  const s = sc.senior;
  if (s.rateType === 'fixed') return null;
  let base = s.rateType === 'prime' ? ctx.prime
    : (sofrOverride !== undefined && sofrOverride !== null ? sofrOverride : ctx.sofr);
  if (s.useFloor) base = Math.max(base, num(s.floor));
  if (s.useCap) base = Math.min(base, +s.cap || Infinity);
  return base;
}

/** All-in senior rate: the fixed rate, or base plus spread. */
export function seniorRateOf(sc: Scenario, ctx: Context, sofrOverride?: number | null): number {
  const s = sc.senior;
  if (s.rateType === 'fixed') return num(s.fixedRate);
  return (effectiveBase(sc, ctx, sofrOverride) as number) + num(s.spreadBps) / 10000;
}

/** Junior cost as a low and high: a single rate, the chosen case of a range, or a sensitivity override. */
export function juniorRatePair(sc: Scenario, override?: number | null): Range {
  const j = sc.junior;
  if (override !== undefined && override !== null) return { lo: override, hi: override };
  if (j.rateMode === 'single') return { lo: num(j.rate), hi: num(j.rate) };
  const lo = num(j.rateLo), hi = num(j.rateHi);
  if (j.rangeCase === 'low') return { lo: lo, hi: lo };
  if (j.rangeCase === 'high') return { lo: hi, hi: hi };
  if (j.rangeCase === 'mid') return { lo: (lo + hi) / 2, hi: (lo + hi) / 2 };
  return { lo: lo, hi: hi };
}

/** Numbers in a typed list: "10, 25; 40" reads 10, 25, 40. Anything that is not a number is skipped. */
export function parseList(str: unknown): number[] {
  return String(str || '').split(/[,\s;]+/).map(x => parseFloat(x)).filter(x => isFinite(x));
}

/** Average outstanding balance: the custom draw schedule's mean when one is used and parses, else the flat input. */
export function avgOutstanding(sc: Scenario): number {
  const c = sc.carry;
  if (c.useSchedule) {
    const l = parseList(c.schedule);
    if (l.length) return l.reduce((a, b) => a + b, 0) / l.length / 100;
  }
  return num(c.avgOut);
}

export function calcScenario(sc: Scenario, ctx: Context, o: Overrides = {}): ScenarioResult {
  o = o || {};
  const tdc = ctx.tdc;
  const r = { sc: sc, id: sc.id, name: sc.name } as ScenarioResult;

  // Senior debt
  let seniorAmt: number, seniorLTC: number;
  if (o.seniorLTC !== undefined && o.seniorLTC !== null) { seniorLTC = o.seniorLTC; seniorAmt = tdc * seniorLTC; }
  else if (sc.senior.mode === 'ltc') { seniorLTC = num(sc.senior.ltc); seniorAmt = tdc * seniorLTC; }
  else { seniorAmt = num(sc.senior.amount); seniorLTC = tdc > 0 ? seniorAmt / tdc : 0; }
  r.seniorAmt = seniorAmt; r.seniorLTC = seniorLTC;
  r.baseRate = effectiveBase(sc, ctx, o.sofr);
  r.seniorRate = seniorRateOf(sc, ctx, o.sofr);
  r.spread = num(sc.senior.spreadBps) / 10000;

  // Junior capital
  const jOn = sc.junior.type !== 'none';
  let jAmt = 0, jLTC = 0;
  if (jOn) {
    if (o.juniorLTC !== undefined && o.juniorLTC !== null) { jLTC = o.juniorLTC; jAmt = tdc * jLTC; }
    else if (sc.junior.mode === 'ltc') { jLTC = num(sc.junior.ltc); jAmt = tdc * jLTC; }
    else { jAmt = num(sc.junior.amount); jLTC = tdc > 0 ? jAmt / tdc : 0; }
  }
  r.juniorOn = jOn; r.juniorAmt = jAmt; r.juniorLTC = jLTC;
  r.juniorIsDebt = jOn && !!sc.junior.treatAsDebt;
  r.juniorRate = jOn ? juniorRatePair(sc, o.juniorRate) : null;
  r.juniorDebt = r.juniorIsDebt ? jAmt : 0;
  r.prefEquity = (jOn && !r.juniorIsDebt) ? jAmt : 0;

  // Leverage. Soft and subordinate debt is debt.
  r.softDebt = ctx.otherSoft;
  r.totalDebt = seniorAmt + r.juniorDebt + r.softDebt;
  r.combinedDebtLTC = tdc > 0 ? r.totalDebt / tdc : 0;
  r.totalLeverage = tdc > 0 ? (r.totalDebt + r.prefEquity) / tdc : 0;
  r.juniorCapacityPct = Math.max(0, ctx.maxCombinedLTC - seniorLTC);
  r.juniorCapacity = tdc * r.juniorCapacityPct;

  // Equity. Soft debt is already inside total debt and tax-credit equity sits inside common equity, so only grants
  // and unclassified sources are carved out of the requirement.
  r.sponsorTotal = ctx.sponsorTotal;
  r.sponsorCredited = ctx.sponsorCredited;
  r.sponsorApplied = ctx.sponsorApplied;
  r.otherTotal = ctx.otherTotal;
  r.otherGrant = ctx.otherGrant; r.otherTce = ctx.otherTce; r.otherOther = ctx.otherOther;
  r.commonEquity = tdc - r.totalDebt - r.prefEquity - ctx.otherGrant - ctx.otherOther;
  r.commonEquityPct = tdc > 0 ? r.commonEquity / tdc : 0;
  // The residual is measured against every sponsor dollar that funds the project, so sources and uses reconcile.
  r.lpResidual = r.commonEquity - ctx.sponsorApplied - ctx.otherTce;
  r.lpOverridden = !!(sc.lpOverride && sc.lpOverride.on);
  // LP equity is never negative: a negative residual means sponsor sources exceed the requirement (excess sources).
  r.lpRequired = r.lpOverridden ? num(sc.lpOverride.amount) : Math.max(0, r.lpResidual);
  r.lpPctTDC = tdc > 0 ? r.lpRequired / tdc : 0;
  r.gpShare = r.commonEquity !== 0 ? (r.commonEquity - r.lpRequired - ctx.otherTce) / r.commonEquity : 0;
  r.lpShare = r.commonEquity !== 0 ? r.lpRequired / r.commonEquity : 0;
  r.tceShare = r.commonEquity !== 0 ? ctx.otherTce / r.commonEquity : 0;

  // Lender equity covenant: a pass or fail test, reported apart from sources and uses. The required share is the
  // complement of the leverage ceiling.
  r.covBasis = ctx.covBasis;
  r.covEquity = ctx.sponsorCovenant + r.lpRequired + ctx.otherTce;
  r.covEquityPct = tdc > 0 ? r.covEquity / tdc : 0;
  r.covRequiredPct = ctx.reqEquityPct;
  r.covRequired = tdc * ctx.reqEquityPct;
  r.covPass = r.covEquityPct >= r.covRequiredPct - 1e-9;
  r.covShortfall = Math.max(0, r.covRequired - r.covEquity);

  // Sources and uses
  r.sources = seniorAmt + jAmt + ctx.sponsorTotal + ctx.otherTotal + r.lpRequired;
  r.uses = tdc;
  r.gap = r.uses - r.sources;

  // Blended cost of debt: debt instruments only, soft debt at its own rate.
  r.softInterest = ctx.otherLines.reduce((a, l) => a + (l.cls === 'soft' ? l.amount * (l.rate || 0) : 0), 0);
  if (r.totalDebt > 0) {
    const f = (jr: number) => (seniorAmt * r.seniorRate + r.juniorDebt * jr + r.softInterest) / r.totalDebt;
    r.blendedDebt = r.juniorIsDebt && r.juniorRate
      ? { lo: f(r.juniorRate.lo), hi: f(r.juniorRate.hi) }
      : { lo: f(0), hi: f(0) };
    r.seniorWt = seniorAmt / r.totalDebt;
    r.juniorWt = r.juniorDebt / r.totalDebt;
    r.softWt = r.softDebt / r.totalDebt;
  } else { r.blendedDebt = null; r.seniorWt = 0; r.juniorWt = 0; r.softWt = 0; }

  // Fees
  const S = sc.senior, J = sc.junior, bp = (x: unknown) => num(x) / 10000;
  const avgOut = avgOutstanding(sc);
  r.avgOut = avgOut;
  r.feeSenior = seniorAmt * (bp(S.origBps) + bp(S.exitBps) + bp(S.extBps))
    + seniorAmt * (1 - avgOut) * bp(S.unusedBps) * ctx.years;
  r.feeJunior = jAmt * (bp(J.origBps) + bp(J.exitBps));
  r.feeFlat = num(S.legal) + num(S.thirdParty) + num(S.appraisal) + num(S.engineering) + num(S.closing);
  r.feesTotal = r.feeSenior + r.feeJunior + r.feeFlat;
  r.feesEntered = r.feesTotal > 0;

  // Interest carry (optional): balance × rate × years × average outstanding.
  r.carryOn = !!sc.carry.on;
  const yrs = ctx.years;
  r.carrySenior = seniorAmt * r.seniorRate * yrs * avgOut;
  const cp = (+J.currentPay);
  r.carryJunior = jOn && r.juniorRate
    ? { lo: jAmt * r.juniorRate.lo * yrs * avgOut, hi: jAmt * r.juniorRate.hi * yrs * avgOut } : null;
  r.carryTotal = r.carryJunior
    ? { lo: r.carrySenior + r.carryJunior.lo, hi: r.carrySenior + r.carryJunior.hi }
    : { lo: r.carrySenior, hi: r.carrySenior };
  r.currentPayPct = cp;

  // Annual interest on debt only, used by the sensitivity tables.
  r.annualDebtInterest = r.blendedDebt
    ? { lo: r.totalDebt * r.blendedDebt.lo, hi: r.totalDebt * r.blendedDebt.hi } : null;

  // Carry and fees are charged on senior plus the whole junior tranche, debt or preferred, so the denominator
  // covers the same scope.
  const finBase = r.totalDebt + r.prefEquity;
  r.effFinCost = (finBase > 0 && yrs > 0)
    ? { lo: (r.carryTotal.lo + r.feesTotal) / finBase / yrs, hi: (r.carryTotal.hi + r.feesTotal) / finBase / yrs }
    : null;

  // Weighted cost of capital, only when every required return exists. Soft debt at its rate, grants at 0%,
  // tax-credit equity at its required return; unclassified sources are left out of both sides of the ratio.
  const legs: [number, Range][] = []; const missing: string[] = [];
  if (seniorAmt > 0) legs.push([seniorAmt, { lo: r.seniorRate, hi: r.seniorRate }]);
  if (r.juniorDebt > 0) legs.push([r.juniorDebt, r.juniorRate as Range]);
  if (r.prefEquity > 0) legs.push([r.prefEquity, r.juniorRate as Range]);
  ctx.otherLines.forEach(l => {
    if (!(l.amount > 0)) return;
    const cls = OTHER_CLASSES[l.cls];
    if (cls.wacc === 'none') return;
    if (cls.wacc === 'zero') { legs.push([l.amount, { lo: 0, hi: 0 }]); return; }
    if (l.rate === null) { missing.push('required return on ' + (l.label || cls.label.toLowerCase())); return; }
    legs.push([l.amount, { lo: l.rate, hi: l.rate }]);
  });
  // Blank is "not assumed", never zero. '' and null are both blank.
  const retOf = (x: unknown): number | null => (x === null || x === undefined || x === '') ? null : (isFinite(+(x as number)) ? +(x as number) : null);
  if (ctx.sponsorApplied > 0) {
    const gp = retOf(sc.ret.gp);
    if (gp === null) missing.push('GP required return'); else legs.push([ctx.sponsorApplied, { lo: gp, hi: gp }]);
  }
  if (r.lpRequired > 0) {
    const lp = retOf(sc.ret.lp);
    if (lp === null) missing.push('LP required return'); else legs.push([r.lpRequired, { lo: lp, hi: lp }]);
  }
  r.waccMissing = missing;
  if (missing.length === 0 && legs.length) {
    const den = legs.reduce((a, l) => a + l[0], 0);
    r.wacc = { lo: legs.reduce((a, l) => a + l[0] * l[1].lo, 0) / den, hi: legs.reduce((a, l) => a + l[0] * l[1].hi, 0) / den };
    r.waccBase = den;
  } else r.wacc = null;

  // Providers and structure
  r.providers = 1 + (jOn ? 1 : 0) + (r.lpRequired > 5000 ? 1 : 0);
  r.intercreditor = jOn;

  // Stack bands, bottom (senior) to top (LP). Each other source is its own band, placed by its class's priority.
  const segs: Segment[] = [];
  const push = (key: SegmentKey, label: string, amt: number, note?: string) => {
    if (amt > 0.005) segs.push({ key, label, amt, pct: tdc > 0 ? amt / tdc : 0, note });
  };
  const SEG_KEY: Record<OtherClass, SegmentKey> = { soft: 'soft', grant: 'grant', tce: 'tce', other: 'othersrc' };
  const otherAt = (lo: number, hi: number) => ctx.otherLines
    .filter(l => l.amount > 0.005 && OTHER_CLASSES[l.cls].order >= lo && OTHER_CLASSES[l.cls].order <= hi)
    .sort((a, b) => OTHER_CLASSES[a.cls].order - OTHER_CLASSES[b.cls].order || a.idx - b.idx)
    .forEach(l => push(SEG_KEY[l.cls], l.label || OTHER_CLASSES[l.cls].label, l.amount, OTHER_CLASSES[l.cls].note));
  push('senior', sc.senior.type || 'Senior debt', seniorAmt, sc.senior.lender || 'Senior lender');
  if (r.juniorDebt > 0) push('junior', JUNIOR_TYPES[sc.junior.type] || 'Junior debt', r.juniorDebt, sc.junior.label || '');
  otherAt(1, 4);                                    // soft and subordinate debt
  if (r.prefEquity > 0) push('pref', JUNIOR_TYPES[sc.junior.type] || 'Preferred equity', r.prefEquity, sc.junior.label || '');
  otherAt(5, 6);                                    // grants, unclassified
  otherAt(7, 9);                                    // tax-credit equity
  push('gp', 'Sponsor sources (GP)', ctx.sponsorTotal);
  push('lp', 'LP equity', Math.max(0, r.lpRequired), 'Residual requirement');
  const covered = segs.reduce((a, s) => a + s.amt, 0);
  if (tdc - covered > 5000) segs.push({ key: 'gap', label: 'Unfunded gap', amt: tdc - covered, pct: (tdc - covered) / tdc, note: 'Sources short of uses' });
  r.segments = segs;
  r.stackPct = segs.reduce((a, s) => a + s.pct, 0);
  // When sources exceed uses the bar runs past 100% of total development cost: scale to total sources.
  r.stackScale = Math.max(tdc, covered);
  return r;
}

export interface Computed { ctx: Context; rs: ScenarioResult[] }

/** Every scenario against one shared context. */
export function computeAll(state: CapState): Computed {
  const ctx = buildContext(state);
  return { ctx, rs: state.scenarios.map(sc => calcScenario(sc, ctx)) };
}
