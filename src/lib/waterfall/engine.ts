// Equity distribution waterfall engine.
// Port of waterfall-model-spec.md Part F (which implements Part C section 8).
// The math below is unchanged from the spec. The only additions are extra
// arrays recorded for display and export (begin balance, pref, prior LP cash),
// which are read from the same variables the spec already computes.

export type Compounding = 'effective' | 'simple';
export type DateConvention = 'excelStub' | 'periodEnd';

export interface Inputs {
  cashFlows: number[];        // index = period, negative = contribution
  dates: Date[];              // same length as cashFlows
  holdPeriod: number;         // last period that runs (Excel: Dashboard!I16)
  gpCoInvest: number;         // 0.05
  hurdles: number[];          // annual, strictly increasing, e.g. [0.065, 0.08, 0.12]
  promotes: number[];         // length = hurdles.length + 1, e.g. [0, 0.2, 0.35, 0.5]
  periodsPerYear: number;     // 12, 4 or 1
  compounding: Compounding;   // "effective" matches Excel
  truncateRemaining: boolean; // true matches Excel
}

export interface Results {
  gpSplit: number[]; lpSplit: number[];
  periodRates: number[];
  lpDist: number[]; gpDist: number[];
  lpContrib: number[]; gpContrib: number[];
  lpNet: number[]; gpNet: number[];
  tierLP: number[][]; tierGP: number[][];       // [tier][period]
  balances: number[][];                         // [hurdle][period] ending balance
  beginBalances: number[][];                    // [hurdle][period] beginning balance (display)
  prefs: number[][];                            // [hurdle][period] pref accrued (display)
  priors: number[][];                           // [hurdle][period] LP cash paid in lower tiers (display)
  remaining: number[][];                        // [hurdle][period] cash passed down
  totals: Record<string, number>;
  lpIRR: number | null; gpIRR: number | null; propertyIRR: number | null;
  lpEMx: number; gpEMx: number; propertyEMx: number;
}

/** G_k = promote_k + gpCo × (1 − promote_k); L_k = 1 − G_k. */
export function splits(gpCoInvest: number, promotes: number[]): { G: number[]; L: number[] } {
  const G = promotes.map(p => p + gpCoInvest * (1 - p));
  return { G, L: G.map(g => 1 - g) };
}

/** Annual hurdle to period rate. Effective: (1 + r)^(1/p) − 1. Simple: r / p. */
export function periodRate(hurdle: number, periodsPerYear: number, compounding: Compounding): number {
  return compounding === 'effective' ? Math.pow(1 + hurdle, 1 / periodsPerYear) - 1 : hurdle / periodsPerYear;
}

export function runWaterfall(i: Inputs): Results {
  const T = i.cashFlows.length;
  const N = i.hurdles.length;
  const { G, L } = splits(i.gpCoInvest, i.promotes);
  const rate = i.hurdles.map(h => periodRate(h, i.periodsPerYear, i.compounding));
  const trunc = (x: number) => (i.truncateRemaining ? Math.trunc(x) : x);

  const z = () => new Array(T).fill(0);
  const tierLP = Array.from({ length: N + 1 }, z);
  const tierGP = Array.from({ length: N + 1 }, z);
  const balances = Array.from({ length: N }, z);
  const beginBalances = Array.from({ length: N }, z);
  const prefs = Array.from({ length: N }, z);
  const priors = Array.from({ length: N }, z);
  const remaining = Array.from({ length: N }, z);
  const lpContrib = z(), gpContrib = z(), lpDist = z(), gpDist = z();
  const bal = new Array(N).fill(0);

  for (let t = 0; t < T; t++) {
    const c = i.cashFlows[t];
    gpContrib[t] = Math.min(c, 0) * i.gpCoInvest;          // Excel row 26 (not gated)
    if (t > i.holdPeriod) continue;                         // Excel hold gate
    const contrib = -Math.min(c, 0) * (1 - i.gpCoInvest);   // Excel row 42
    lpContrib[t] = -contrib;                                // Excel row 19
    let avail = c;                                          // tier 1 uses raw CF
    let prior = 0;
    for (let k = 0; k < N; k++) {
      beginBalances[k][t] = bal[k]; priors[k][t] = prior;
      const pref = bal[k] * rate[k];
      prefs[k][t] = pref;
      const lp = Math.max(Math.min(bal[k] + pref - prior, avail * L[k]), 0);
      bal[k] = bal[k] + pref + contrib - prior - lp;
      const gp = (lp / L[k]) * G[k];
      tierLP[k][t] = lp; tierGP[k][t] = gp;
      avail = trunc(Math.max(avail - (lp + gp), 0));
      remaining[k][t] = avail; balances[k][t] = bal[k];
      prior += lp;
    }
    const lpTop = avail * L[N];
    tierLP[N][t] = lpTop; tierGP[N][t] = (lpTop / L[N]) * G[N];
  }
  for (let t = 0; t < T; t++) {
    for (let k = 0; k <= N; k++) { lpDist[t] += tierLP[k][t]; gpDist[t] += tierGP[k][t]; }
  }
  const lpNet = lpDist.map((d, t) => d + lpContrib[t]);
  const gpNet = gpDist.map((d, t) => d + gpContrib[t]);
  return {
    gpSplit: G, lpSplit: L, periodRates: rate, lpDist, gpDist, lpContrib, gpContrib, lpNet, gpNet,
    tierLP, tierGP, balances, beginBalances, prefs, priors, remaining,
    totals: {
      lpDist: sum(lpDist), gpDist: sum(gpDist), lpContrib: sum(lpContrib), gpContrib: sum(gpContrib),
      distributable: sum(i.cashFlows.filter(x => x > 0)),
    },
    lpIRR: xirr(lpNet, i.dates), gpIRR: xirr(gpNet, i.dates), propertyIRR: xirr(i.cashFlows, i.dates),
    lpEMx: emx(lpNet), gpEMx: emx(gpNet), propertyEMx: emx(i.cashFlows),
  };
}

export const sum = (a: number[]) => a.reduce((s, x) => s + x, 0);

/** Equity multiple: SUMIF(v, ">0") / −SUMIF(v, "<0"). */
export const emx = (a: number[]) => sum(a.filter(x => x > 0)) / -sum(a.filter(x => x < 0));

// Excel XIRR: sum v_i / (1 + r)^((d_i - d_0) / 365) = 0
export function xirr(values: number[], dates: Date[]): number | null {
  if (!values.some(v => v > 0) || !values.some(v => v < 0)) return null;
  const d0 = dates[0].getTime();
  const yrs = dates.map(d => (d.getTime() - d0) / 86400000 / 365);
  const f = (r: number) => values.reduce((s, v, k) => s + v / Math.pow(1 + r, yrs[k]), 0);
  const df = (r: number) => values.reduce((s, v, k) => s - (yrs[k] * v) / Math.pow(1 + r, yrs[k] + 1), 0);
  let r = 0.1;
  for (let n = 0; n < 100; n++) {                     // Newton
    const fr = f(r), d = df(r);
    if (!isFinite(fr) || d === 0) break;
    const next = r - fr / d;
    if (Math.abs(next - r) < 1e-12) return next;
    if (next <= -0.9999) break;
    r = next;
  }
  let lo = -0.9999, hi = 10;                          // bisection fallback
  if (f(lo) * f(hi) > 0) return null;
  for (let n = 0; n < 300; n++) {
    const mid = (lo + hi) / 2;
    if (f(lo) * f(mid) <= 0) hi = mid; else lo = mid;
  }
  return (lo + hi) / 2;
}

// Excel dates: period 0 = start; period t = end of month (start month + t*12/p - 1).
// "periodEnd" (not Excel verified) drops the −1 stub: EOMONTH(start, t*12/p).
export function buildDates(start: Date, periods: number, periodsPerYear = 12,
  convention: DateConvention = 'excelStub'): Date[] {
  const out = [start];
  const step = 12 / periodsPerYear;
  const shift = convention === 'excelStub' ? -1 : 0;
  for (let t = 1; t < periods; t++) {
    const m = start.getUTCMonth() + t * step + shift;
    out.push(new Date(Date.UTC(start.getUTCFullYear(), m + 1, 0)));  // day 0 = last day of month m
  }
  return out;
}

// Quick generator (Part C 3C)
export function generateCashFlows(equity: number, hold: number, annualYield: number,
  saleProceeds: number, periodsPerYear = 12, totalPeriods = 121,
  capitalCalls: { period: number; amount: number }[] = []): number[] {
  const cf: number[] = [];
  for (let t = 0; t < totalPeriods; t++) {
    let v = t === 0 ? -equity : t <= hold ? equity * annualYield / periodsPerYear + (t === hold ? saleProceeds : 0) : 0;
    for (const c of capitalCalls) if (c.period > 0 && c.period === t) v -= c.amount;
    cf.push(v);
  }
  return cf;
}
