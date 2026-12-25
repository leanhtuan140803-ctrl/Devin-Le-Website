// Deal terms engine: the spec's waterfall (src/lib/waterfall/engine.ts, left untouched) with optional real world terms
// layered on. With every term off it performs the same arithmetic in the same order as runWaterfall, so the results
// match it to the cent (see __tests__/equivalence.test.ts). Each term is off by default:
//
//  1 and 8. Hurdle test: each step can also require (or only require) a minimum LP equity multiple.
//  2. LP first: the LP takes 100% until it reaches a required IRR; then the GP catches up its own capital (plus the
//     same return, by default); then the normal tiers continue from wherever the LP stands.
//  3. Clawback: at the final distribution, if the LP ends short of a hurdle while the GP holds promote from the steps
//     above it, the GP returns enough promote to cover the shortfall, capped at that promote (net of an optional tax).
//  5. Fund style catch-up: after the LP's pref, the GP takes a set share of cash until its promote equals the next
//     step's promote share of the profit distributed so far.
//  6. Sponsor fees: acquisition (funded on top of the equity), asset management (accrues, paid from cash before the
//     waterfall) and disposition (from the sale, before the waterfall). Fees are GP cash.
// Term 4 (type splits instead of promotes) is an input mode only and lives in the model wrapper.
import { splits, periodRate, xirr, emx, sum } from '../waterfall/engine.ts';
import type { Inputs, Results } from '../waterfall/engine.ts';

export type HurdleTest = 'irr' | 'irrMultiple' | 'multiple';
export type CatchUpMode = 'capitalReturn' | 'capital' | 'none';

export interface Terms {
  /** Terms 1 and 8. 'irr' is today's model. */
  test: HurdleTest;
  /** Minimum LP equity multiple per hurdle step (used when test is not 'irr'). */
  multiples: number[];
  /** Term 2. */
  lpFirst: boolean;
  lpFirstRate: number;
  gpCatchUp: CatchUpMode;
  /** Term 3. */
  clawback: boolean;
  clawbackTax: number;
  /** Term 4: tiers typed as GP splits. Input mode only; the model converts splits to promotes before the engine. */
  splitMode: boolean;
  gpSplits: number[];
  /** Term 5. fundAfter is the hurdle index whose step the catch-up follows (0 = after hurdle 1). */
  fundCatchUp: boolean;
  fundAfter: number;
  fundShare: number;
  /** GP promote target as a share of profit; null = the next step's promote. */
  fundTarget: number | null;
  /** Term 6. Annual rates; any can be 0. */
  fees: boolean;
  acqFee: number;
  amFee: number;
  dispFee: number;
}

export const DEFAULT_MULTIPLES = [1.3, 1.5, 1.75, 2, 2.25, 2.5];

export const NO_TERMS = (): Terms => ({
  test: 'irr', multiples: DEFAULT_MULTIPLES.slice(0, 3),
  lpFirst: false, lpFirstRate: 0.065, gpCatchUp: 'capitalReturn',
  clawback: false, clawbackTax: 0,
  splitMode: false, gpSplits: [],
  fundCatchUp: false, fundAfter: 0, fundShare: 1, fundTarget: null,
  fees: false, acqFee: 0.01, amFee: 0.015, dispFee: 0.01,
});

/** Terms that change the math (term 4 does not: it only changes how the promotes are typed). */
export const mathTermsOn = (t: Terms) => t.test !== 'irr' || t.lpFirst || t.clawback || t.fundCatchUp || t.fees;

export interface TermsInputs extends Inputs {
  terms: Terms;
  /** Sale proceeds in the hold period, for the disposition fee. null when unknown (an imported cash flow). */
  saleProceeds: number | null;
}

export type StepKind = 'lpFirst' | 'gpCatchUp' | 'tier' | 'fundCatchUp' | 'clawback';

/** One row of the cascade, in payment order. For a tier, lp and gp are the same arrays as tierLP[k] and tierGP[k]. */
export interface Step { kind: StepKind; k: number; lp: number[]; gp: number[] }

export interface Fees { acq: number[]; am: number[]; disp: number[]; amAccrued: number[]; amUnpaid: number; dispUnpaid: number }

export interface Clawback {
  amount: number;            // promote returned by the GP to the LP at the final distribution
  shortfall: number;         // LP dollars short of the binding hurdle before the clawback
  promoteHeld: number;       // promote from the steps above that hurdle, before tax
  cap: number;               // promoteHeld × (1 − tax)
  hurdle: number | null;     // binding hurdle index, null when nothing is owed
  period: number;
}

export interface TermsResults extends Results {
  steps: Step[];
  fees: Fees;
  clawback: Clawback;
  /** [hurdle][period] LP dollars still short of the step's multiple at period end (0 when the test has no multiple). */
  multipleShort: number[][];
  /** Ending balances of the LP first and GP catch-up accounts. */
  lpFirstBal: number[]; gpCatchBal: number[];
  /** Cash entering the waterfall after fees, by period. */
  waterfallCash: number[];
  /** Promote by step: GP cash above its pro rata share, before the clawback. */
  stepPromote: number[];
  /** Term 5: catch-up cash still needed at the end of the hold (0 when the catch-up completed). */
  fundShort: number;
}

/** Tiny float remainders from two accounts tracking the same flows (LP first at the first hurdle's rate). */
const EPS = 1e-6;

export function runTerms(i: TermsInputs): TermsResults {
  const T = i.cashFlows.length;
  const N = i.hurdles.length;
  const t9 = i.terms;
  const co = i.gpCoInvest;
  const { G, L } = splits(co, i.promotes);
  const rate = i.hurdles.map(h => periodRate(h, i.periodsPerYear, i.compounding));
  const trunc = (x: number) => (i.truncateRemaining ? Math.trunc(x) : x);
  const anyOn = mathTermsOn(t9);
  const clean = (x: number) => (anyOn && Math.abs(x) < EPS ? 0 : x);
  const useIRR = t9.test !== 'multiple';
  const useMult = t9.test !== 'irr';
  const mults = i.hurdles.map((_, k) => t9.multiples[k] ?? DEFAULT_MULTIPLES[k] ?? 1);

  const z = () => new Array(T).fill(0);
  const tierLP = Array.from({ length: N + 1 }, z);
  const tierGP = Array.from({ length: N + 1 }, z);
  const balances = Array.from({ length: N }, z);
  const beginBalances = Array.from({ length: N }, z);
  const prefs = Array.from({ length: N }, z);
  const priors = Array.from({ length: N }, z);
  const remaining = Array.from({ length: N }, z);
  const multipleShort = Array.from({ length: N }, z);
  const lpContrib = z(), gpContrib = z(), lpDist = z(), gpDist = z();
  const bal = new Array(N).fill(0);

  // Term 2 accounts: LP to the required IRR, then the GP's own catch-up.
  const aLP = z(), aGP = z(), lpFirstBal = z(), gpCatchBal = z();
  const rA = periodRate(t9.lpFirstRate, i.periodsPerYear, i.compounding);
  const rB = t9.gpCatchUp === 'capitalReturn' ? rA : 0;
  let A = 0, B = 0;
  // Term 5.
  const fLP = z(), fGP = z();
  const h5 = Math.max(0, Math.min(N - 1, t9.fundAfter));
  const q5 = (t9.fundTarget ?? i.promotes[h5 + 1] ?? 0) * (1 - co);   // target, as GP cash above pro rata per profit dollar
  const s5 = t9.fundShare;
  // Term 6.
  const fee = { acq: z(), am: z(), disp: z(), amAccrued: z(), amUnpaid: 0, dispUnpaid: 0 };
  let amOwed = 0, equityIn = 0;
  const waterfallCash = z();
  // Running totals for the multiple test and the catch-up target.
  let lpInCum = 0, lpOutCum = 0, gpInCum = 0, gpOutCum = 0;

  for (let t = 0; t < T; t++) {
    const c = i.cashFlows[t];
    const acq = t9.fees && t === 0 && c < 0 ? -c * t9.acqFee : 0;
    gpContrib[t] = Math.min(c, 0) * co;                     // Excel row 26 (not gated)
    if (acq) gpContrib[t] -= acq * co;
    if (t > i.holdPeriod) continue;                         // Excel hold gate
    let contrib = -Math.min(c, 0) * (1 - co);               // Excel row 42
    if (acq) contrib += acq * (1 - co);
    lpContrib[t] = -contrib;                                // Excel row 19
    let avail = c;                                          // tier 1 uses raw CF
    let prior = 0;
    let gpNow = 0;                                          // GP waterfall cash so far this period

    // Term 6: fees come off the top. The acquisition fee is paid at closing from the partners' extra funding.
    if (t9.fees) {
      fee.acq[t] = acq;
      if (t >= 1) {
        const accrue = (equityIn * t9.amFee) / i.periodsPerYear;
        fee.amAccrued[t] = accrue;
        amOwed += accrue;
      }
      if (avail > 0) {
        const am = Math.min(amOwed, avail);
        fee.am[t] = am; amOwed -= am; avail -= am;
        if (t === i.holdPeriod && i.saleProceeds !== null && i.saleProceeds > 0) {
          const due = i.saleProceeds * t9.dispFee;
          const d = Math.min(due, avail);
          fee.disp[t] = d; fee.dispUnpaid = due - d; avail -= d;
        }
      }
    }
    equityIn += -Math.min(c, 0);
    waterfallCash[t] = Math.max(avail, 0);

    // Term 2: LP first to the required IRR, then the GP's catch-up.
    if (t9.lpFirst) {
      const prefA = A * rA;
      const lp = Math.max(Math.min(clean(A + prefA), avail), 0);
      A = clean(A + prefA + contrib - lp);
      aLP[t] = lp;
      avail = trunc(Math.max(avail - lp, 0));
      prior += lp;
      if (t9.gpCatchUp !== 'none') {
        const prefB = B * rB;
        const gp = Math.max(Math.min(clean(B + prefB), avail), 0);
        B = clean(B + prefB - gpContrib[t] - gp);
        aGP[t] = gp; gpNow += gp;
        avail = trunc(Math.max(avail - gp, 0));
      }
      lpFirstBal[t] = A; gpCatchBal[t] = B;
    }

    for (let k = 0; k < N; k++) {
      beginBalances[k][t] = bal[k]; priors[k][t] = prior;
      const pref = bal[k] * rate[k];
      prefs[k][t] = pref;
      let need = bal[k] + pref - prior;
      if (useMult) {
        const m = mults[k] * (lpInCum + contrib) - (lpOutCum + prior);
        need = useIRR ? Math.max(clean(need), clean(m)) : clean(m);
      } else if (anyOn) need = clean(need);
      const lp = Math.max(Math.min(need, avail * L[k]), 0);
      bal[k] = bal[k] + pref + contrib - prior - lp;
      const gp = (lp / L[k]) * G[k];
      tierLP[k][t] = lp; tierGP[k][t] = gp;
      avail = trunc(Math.max(avail - (lp + gp), 0));
      remaining[k][t] = avail; balances[k][t] = bal[k];
      prior += lp; gpNow += gp;
      if (useMult) multipleShort[k][t] = Math.max(0, mults[k] * (lpInCum + contrib) - (lpOutCum + prior));

      // Term 5: the catch-up follows the step it is set after.
      if (t9.fundCatchUp && k === h5 && avail > 0) {
        const lpCum = lpOutCum + prior, gpCum = gpOutCum + gpNow;
        const profit = lpCum + gpCum - (lpInCum + contrib + gpInCum - gpContrib[t]);
        const excess = gpCum - co * (lpCum + gpCum);
        const room = s5 - co - q5;
        const X = room > 0 ? (q5 * profit - excess) / room : 0;
        if (X > EPS) {
          const x = Math.min(X, avail);
          fGP[t] = s5 * x; fLP[t] = x - fGP[t];
          avail = trunc(Math.max(avail - x, 0));
          prior += fLP[t]; gpNow += fGP[t];
        }
      }
    }
    const lpTop = avail * L[N];
    tierLP[N][t] = lpTop; tierGP[N][t] = (lpTop / L[N]) * G[N];
    lpInCum += contrib; gpInCum += -gpContrib[t];
    lpOutCum += prior + lpTop; gpOutCum += gpNow + tierGP[N][t];
  }
  fee.amUnpaid = amOwed;
  let fundShort = 0;
  if (t9.fundCatchUp && s5 - co - q5 > 0) {
    const profit = lpOutCum + gpOutCum - lpInCum - gpInCum;
    const excess = gpOutCum - co * (lpOutCum + gpOutCum);
    fundShort = Math.max(0, (q5 * profit - excess) / (s5 - co - q5));
    if (fundShort < 0.5) fundShort = 0;
  }

  for (let t = 0; t < T; t++) {
    for (let k = 0; k <= N; k++) { lpDist[t] += tierLP[k][t]; gpDist[t] += tierGP[k][t]; }
  }
  if (t9.lpFirst) for (let t = 0; t < T; t++) { lpDist[t] += aLP[t]; gpDist[t] += aGP[t]; }
  if (t9.fundCatchUp) for (let t = 0; t < T; t++) { lpDist[t] += fLP[t]; gpDist[t] += fGP[t]; }

  // Steps in payment order (before the clawback).
  const steps: Step[] = [];
  if (t9.lpFirst) {
    steps.push({ kind: 'lpFirst', k: -1, lp: aLP, gp: z() });
    if (t9.gpCatchUp !== 'none') steps.push({ kind: 'gpCatchUp', k: -1, lp: z(), gp: aGP });
  }
  for (let k = 0; k <= N; k++) {
    steps.push({ kind: 'tier', k, lp: tierLP[k], gp: tierGP[k] });
    if (t9.fundCatchUp && k === h5) steps.push({ kind: 'fundCatchUp', k: h5, lp: fLP, gp: fGP });
  }
  const stepPromote = steps.map(s => sum(s.gp) - co * (sum(s.lp) + sum(s.gp)));

  // Term 3: the lookback at the final distribution.
  const Tend = Math.min(i.holdPeriod, T - 1);
  const claw: Clawback = { amount: 0, shortfall: 0, promoteHeld: 0, cap: 0, hurdle: null, period: Tend };
  if (t9.clawback && N > 0) {
    const lpNet0 = lpDist.map((d, t) => d + lpContrib[t]);
    const lpIn = -sum(lpContrib), lpOut = sum(lpDist);
    let best = 0, bestK: number | null = null, bestS = 0, bestHeld = 0;
    for (let k = 0; k < N; k++) {
      // Shortfall: what the LP needs at the final date to reach the hurdle on all of its cash (the future value of its
      // net cash at the hurdle's period rate), and for a multiple test, to reach the multiple.
      let fv = 0;
      for (let t = 0; t <= Tend; t++) fv = fv * (1 + rate[k]) + lpNet0[t];
      const sIRR = Math.max(0, -fv);
      const sM = Math.max(0, mults[k] * lpIn - lpOut);
      const s = t9.test === 'irr' ? sIRR : t9.test === 'multiple' ? sM : Math.max(sIRR, sM);
      if (s < 0.005) continue;
      // Promote from the steps that sit above this hurdle: tiers k+1 and up, and a fund catch-up set at or above it.
      let held = 0;
      steps.forEach((st, j) => {
        if ((st.kind === 'tier' && st.k > k) || (st.kind === 'fundCatchUp' && st.k >= k)) held += Math.max(0, stepPromote[j]);
      });
      const cap = held * (1 - t9.clawbackTax);
      const amt = Math.min(s, cap);
      // The clawback is the largest amount any one hurdle calls for; the first hurdle short is reported if none does.
      if (bestK === null || amt > best) { best = amt; bestK = k; bestS = s; bestHeld = held; }
    }
    if (bestK !== null) {
      claw.amount = best; claw.hurdle = bestK; claw.shortfall = bestS; claw.promoteHeld = bestHeld;
      claw.cap = bestHeld * (1 - t9.clawbackTax);
    }
    if (claw.amount > 0) { lpDist[Tend] += claw.amount; gpDist[Tend] -= claw.amount; }
    const cl = z(), cg = z();
    cl[Tend] = claw.amount; cg[Tend] = -claw.amount;
    steps.push({ kind: 'clawback', k: claw.hurdle ?? -1, lp: cl, gp: cg });
  }

  // Fees are GP cash.
  if (t9.fees) for (let t = 0; t < T; t++) gpDist[t] += fee.acq[t] + fee.am[t] + fee.disp[t];

  const lpNet = lpDist.map((d, t) => d + lpContrib[t]);
  const gpNet = gpDist.map((d, t) => d + gpContrib[t]);
  const feeTotal = sum(fee.acq) + sum(fee.am) + sum(fee.disp);
  return {
    gpSplit: G, lpSplit: L, periodRates: rate, lpDist, gpDist, lpContrib, gpContrib, lpNet, gpNet,
    tierLP, tierGP, balances, beginBalances, prefs, priors, remaining,
    totals: {
      lpDist: sum(lpDist), gpDist: sum(gpDist), lpContrib: sum(lpContrib), gpContrib: sum(gpContrib),
      distributable: sum(i.cashFlows.filter(x => x > 0)),
      ...(anyOn ? { fees: feeTotal, acqFee: sum(fee.acq), amFee: sum(fee.am), dispFee: sum(fee.disp), clawback: claw.amount } : {}),
    },
    lpIRR: xirr(lpNet, i.dates), gpIRR: xirr(gpNet, i.dates), propertyIRR: xirr(i.cashFlows, i.dates),
    lpEMx: emx(lpNet), gpEMx: emx(gpNet), propertyEMx: emx(i.cashFlows),
    steps, fees: fee, clawback: claw, multipleShort, lpFirstBal, gpCatchBal, waterfallCash, stepPromote, fundShort,
  };
}
