// Display facts read from one engine run. Sums and lookups only: no waterfall math lives here.
import type { Model } from '@/lib/waterfall/model.ts';
import { sum } from '@/lib/waterfall/engine.ts';
import type { TermsModel } from '@/lib/waterfall-terms/model.ts';
import type { Clawback, HurdleTest, Terms } from '@/lib/waterfall-terms/engine.ts';

/** A row of the cascade. Tiers are the spec's; the other kinds come from deal terms. */
export type RowKind = 'fees' | 'lpFirst' | 'gpCatchUp' | 'tier' | 'fundCatchUp' | 'clawback';

export interface TierFact {
  kind: RowKind;
  /** Tier index for a tier (0 is tier 1); for a fund catch-up, the hurdle it follows; otherwise −1. */
  k: number;
  /** Stable key across runs, for matching a pinned baseline. */
  key: string;
  top: boolean;
  hurdle: number | null;        // annual hurdle this tier pays up to (null for the top tier); a term's own rate
  floor: number | null;         // hurdle below this tier (the top tier's "above" rate)
  multiple: number | null;      // the step's minimum LP multiple, when the hurdle test uses one
  floorMultiple: number | null; // the multiple of the step below (the top tier's "above" multiple)
  test: HurdleTest;             // the hurdle test in effect
  lpSplit: number; gpSplit: number;
  promote: number;
  lp: number; gp: number; total: number;
  reached: boolean;             // any cash reached this row
  cleared: boolean;             // the step's test was met at least once with positive cash (spec section 7)
  clearedPeriod: number | null;
  clearedYear: number | null;
  lpIRRThrough: number | null;  // LP XIRR on flows through this tier (Excel D46, D61, D76)
  owed: number;                 // still owed at the end of the hold under the binding test (0 when cleared)
  owedIRR: number;              // to reach the IRR hurdle
  owedMultiple: number;         // to reach the multiple
  binding: 'irr' | 'multiple' | null;
  promoteDollars: number;       // GP cash above its pro rata share: total × (G_k − GP co-invest) for a tier
}

export interface FeeFacts { acq: number; am: number; disp: number; total: number; amUnpaid: number }

export interface Facts {
  p: number; hold: number; gpCo: number;
  equity: number; lpContributed: number; gpContributed: number;
  lpDist: number; gpDist: number; distributions: number; distributable: number;
  lpProfit: number; gpProfit: number;
  lpIRR: number | null; gpIRR: number | null; propertyIRR: number | null;
  lpEMx: number; gpEMx: number; propertyEMx: number;
  promote: number;
  tiers: TierFact[];
  /** Every row of the cascade in payment order: fees, LP first, GP catch-up, tiers, fund catch-up, clawback. */
  rows: TierFact[];
  lastTier: number;             // deepest tier that received cash (−1 if none)
  saleProceeds: number | null;  // generator only
  /** The deal terms in effect when one changes the math; null for the spec's model. */
  terms: Terms | null;
  fees: FeeFacts;
  clawback: Clawback | null;
}

const NO_FEES: FeeFacts = { acq: 0, am: 0, disp: 0, total: 0, amUnpaid: 0 };

export function facts(model: Model): Facts | null {
  const m = model as Model & Partial<TermsModel>;
  const r = m.results;
  if (!r) return null;
  const i = m.inputs, N = i.hurdles.length, p = i.periodsPerYear;
  const end = Math.min(i.holdPeriod, i.cashFlows.length - 1);
  const terms = m.terms ?? null, tr = m.tr ?? null;
  const clear = m.clearPeriods ?? m.zeroPeriods;
  const useMult = !!terms && terms.test !== 'irr';
  const tiers: TierFact[] = r.tierLP.map((lpRow, k) => {
    const lp = sum(lpRow), gp = sum(r.tierGP[k]), total = lp + gp;
    const top = k === N;
    const zero = top ? null : clear[k];
    const cleared = !top && zero !== null;
    const owedIRR = top || cleared ? 0 : r.balances[k][end];
    const owedMultiple = top || cleared || !useMult || !tr ? 0 : tr.multipleShort[k][end];
    const binding = top || cleared ? null : !useMult ? 'irr' : terms!.test === 'multiple' ? 'multiple' : owedMultiple > owedIRR ? 'multiple' : 'irr';
    return {
      kind: 'tier', k, key: `tier${k}`, top,
      hurdle: top ? null : i.hurdles[k],
      floor: k > 0 ? i.hurdles[k - 1] : null,
      multiple: useMult && !top ? terms!.multiples[k] : null,
      floorMultiple: useMult && k > 0 ? terms!.multiples[k - 1] : null,
      test: terms?.test ?? 'irr',
      lpSplit: r.lpSplit[k], gpSplit: r.gpSplit[k], promote: i.promotes[k],
      lp, gp, total,
      reached: total > 0,
      cleared,
      clearedPeriod: zero,
      clearedYear: zero === null ? null : Math.ceil(zero / p),
      lpIRRThrough: top ? null : m.hurdleIRR[k] ?? null,
      owed: binding === 'multiple' ? owedMultiple : owedIRR,
      owedIRR, owedMultiple, binding,
      promoteDollars: total * (r.gpSplit[k] - i.gpCoInvest),
    };
  });

  // Rows from the deal terms, around the tiers, in payment order.
  const rows: TierFact[] = [];
  let fees = NO_FEES;
  const extra = (o: Partial<TierFact> & Pick<TierFact, 'kind' | 'k' | 'key' | 'lp' | 'gp'>): TierFact => {
    const total = o.lp + o.gp;
    return {
      top: false, hurdle: null, floor: null, multiple: null, floorMultiple: null, test: terms?.test ?? 'irr', lpSplit: total ? o.lp / total : 0, gpSplit: total ? o.gp / total : 0, promote: 0,
      total, reached: Math.abs(total) > 0.005 || o.lp > 0.005, cleared: false, clearedPeriod: null, clearedYear: null, lpIRRThrough: null,
      owed: 0, owedIRR: 0, owedMultiple: 0, binding: null, promoteDollars: o.gp - i.gpCoInvest * total, ...o,
    };
  };
  const firstBelow = (bal: number[]) => {
    for (let t = 1; t <= end; t++) if (i.cashFlows[t] > 0 && bal[t] < 1) return t;
    return null;
  };
  if (tr && terms) {
    if (terms.fees) {
      fees = { acq: sum(tr.fees.acq), am: sum(tr.fees.am), disp: sum(tr.fees.disp), total: 0, amUnpaid: tr.fees.amUnpaid };
      fees.total = fees.acq + fees.am + fees.disp;
      rows.push(extra({ kind: 'fees', k: -1, key: 'fees', lp: 0, gp: fees.total, lpSplit: 0, gpSplit: 1, promoteDollars: 0, reached: fees.total > 0.005, cleared: fees.total > 0.005 }));
    }
    for (const s of tr.steps) {
      if (s.kind === 'tier') {
        rows.push(tiers[s.k]);
      } else if (s.kind === 'lpFirst' || s.kind === 'gpCatchUp') {
        const lpf = s.kind === 'lpFirst';
        const bal = lpf ? tr.lpFirstBal : tr.gpCatchBal;
        const at = firstBelow(bal);
        rows.push(extra({
          kind: s.kind, k: -1, key: s.kind, lp: sum(s.lp), gp: sum(s.gp), lpSplit: lpf ? 1 : 0, gpSplit: lpf ? 0 : 1,
          hurdle: lpf || terms.gpCatchUp === 'capitalReturn' ? terms.lpFirstRate : 0,
          cleared: at !== null, clearedPeriod: at, clearedYear: at === null ? null : Math.ceil(at / p),
          owed: at === null ? Math.max(0, bal[end]) : 0,
        }));
      } else if (s.kind === 'fundCatchUp') {
        const lp = sum(s.lp), gp = sum(s.gp);
        // Complete once cash flows on past it, to the tiers above.
        let at: number | null = null;
        for (let t = 1; t <= end && at === null; t++) if (s.gp[t] > 0 && tr.fundShort === 0) at = t;
        const done = (lp + gp > 0.005) && tr.fundShort === 0;
        rows.push(extra({
          kind: 'fundCatchUp', k: s.k, key: 'fundCatchUp', lp, gp, lpSplit: 1 - terms.fundShare, gpSplit: terms.fundShare,
          promote: terms.fundTarget ?? i.promotes[s.k + 1] ?? 0,
          cleared: done, clearedPeriod: done ? at : null, clearedYear: done && at !== null ? Math.ceil(at / p) : null,
          owed: tr.fundShort,
        }));
      } else {
        const c = tr.clawback;
        rows.push(extra({
          kind: 'clawback', k: c.hurdle ?? -1, key: 'clawback', lp: sum(s.lp), gp: sum(s.gp), lpSplit: 1, gpSplit: 0,
          hurdle: c.hurdle === null ? null : i.hurdles[c.hurdle],
          multiple: c.hurdle !== null && useMult ? terms.multiples[c.hurdle] : null,
          reached: c.amount > 0.005, cleared: c.amount > 0.005 && c.amount >= c.shortfall - 0.005,
          clearedPeriod: c.amount > 0.005 ? c.period : null, clearedYear: c.amount > 0.005 ? Math.ceil(c.period / p) : null,
          owed: Math.max(0, c.shortfall - c.amount), promoteDollars: -c.amount,
        }));
      }
    }
  } else {
    rows.push(...tiers);
  }

  let lastTier = -1;
  tiers.forEach(t => { if (t.reached) lastTier = t.k; });
  const lpContributed = -r.totals.lpContrib, gpContributed = -r.totals.gpContrib;
  // Promote: the spec's sum over tiers, plus any GP cash above pro rata from the terms' own rows (a clawback is negative).
  const promote = sum(tiers.map(t => t.promoteDollars)) + sum(rows.filter(x => x.kind !== 'tier' && x.kind !== 'fees').map(x => x.promoteDollars));
  return {
    p, hold: i.holdPeriod, gpCo: i.gpCoInvest,
    equity: lpContributed + gpContributed, lpContributed, gpContributed,
    lpDist: r.totals.lpDist, gpDist: r.totals.gpDist, distributions: r.totals.lpDist + r.totals.gpDist,
    distributable: r.totals.distributable,
    lpProfit: r.totals.lpDist - lpContributed, gpProfit: r.totals.gpDist - gpContributed,
    lpIRR: r.lpIRR, gpIRR: r.gpIRR, propertyIRR: r.propertyIRR,
    lpEMx: r.lpEMx, gpEMx: r.gpEMx, propertyEMx: r.propertyEMx,
    promote,
    tiers, rows, lastTier,
    saleProceeds: m.app.source === 'generator' ? m.app.saleProceeds : null,
    terms, fees, clawback: tr && terms?.clawback ? tr.clawback : null,
  };
}

/** Period t → year label used across the app (period 0 is year 0). */
export const yearOf = (t: number, p: number) => (t <= 0 ? 0 : Math.ceil(t / p));
