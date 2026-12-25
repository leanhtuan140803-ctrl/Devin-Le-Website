// Plain language readings of one engine run, for the presentation deck.
// Every figure is read from the engine's outputs (facts, results, checks). No waterfall math lives here.
import type { Model } from '@/lib/waterfall/model.ts';
import type { TermsModel } from '@/lib/waterfall-terms/model.ts';
import type { Facts, TierFact } from './facts';
import { termNamesOf } from './termWords';
import { yearOf } from './facts';
import type { PEInputs } from './events';
import type { Solve } from './idle';
import { fullMoney, headMoney, irrHead, irrTable, mult, rate, rate1, share, shortUTC } from './format';

export const pct1 = (x: number) => `${(x * 100).toFixed(1)}%`;

/** Periods as years: 5, 2.5. */
export function yearsText(periods: number, p: number): string {
  const y = periods / p;
  return Number.isInteger(y) ? String(y) : y.toFixed(1);
}

export const andList = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

const mx = (m: number) => `${m.toFixed(2)}x`;

/** What a step needs, in words: "6.5%", "6.5% and 1.30x", "1.30x". */
function goal(t: TierFact, hurdle: number | null, multiple: number | null): string {
  if (t.test === 'multiple' && multiple !== null) return mx(multiple);
  if (t.test === 'irrMultiple' && multiple !== null && hurdle !== null) return `${rate1(hurdle)} and ${mx(multiple)}`;
  return hurdle === null ? '' : rate1(hurdle);
}

export function tierName(t: TierFact): string {
  if (t.top) return t.floor === null ? 'Residual split' : `Residual above ${goal(t, t.floor, t.floorMultiple)}`;
  if (t.test === 'multiple') return `${mx(t.multiple!)} multiple hurdle`;
  if (t.test === 'irrMultiple') return `${rate1(t.hurdle!)} IRR and ${mx(t.multiple!)} hurdle`;
  return `${rate1(t.hurdle!)} IRR hurdle`;
}

/** The test a step falls short on, named: "the 8.0% hurdle", "the 1.50x multiple". */
export function shortOf(t: TierFact): string {
  return t.binding === 'multiple' && t.multiple !== null ? `the ${mx(t.multiple)} multiple` : `the ${rate1(t.hurdle!)} hurdle`;
}

/** A cascade row's lead ("Tier 2:") and name. Rows from deal terms have no tier number. */
export function rowTitle(t: TierFact): { lead: string; name: string } {
  switch (t.kind) {
    case 'fees': return { lead: '', name: 'Sponsor fees' };
    case 'lpFirst': return { lead: 'LP first:', name: `to ${rate1(t.hurdle ?? 0)}` };
    case 'gpCatchUp': return { lead: 'GP catch-up:', name: t.hurdle ? `capital plus ${rate1(t.hurdle)}` : 'capital' };
    case 'fundCatchUp': return { lead: 'GP catch-up:', name: `to ${share(t.promote)}% of profit` };
    case 'clawback': return { lead: 'Clawback', name: 'at exit' };
    default: return { lead: `Tier ${t.k + 1}:`, name: tierName(t) };
  }
}
export const rowLabel = (t: TierFact) => { const r = rowTitle(t); return r.lead ? `${r.lead} ${r.name}` : r.name; };

/** A row's result, in the words set under its bar. ok marks a step that was met. */
export function rowVerdict(t: TierFact, f?: Facts): { text: string; ok: boolean } {
  switch (t.kind) {
    case 'fees':
      return f && f.fees.amUnpaid >= 0.5 ? { text: `${headMoney(f.fees.amUnpaid)} of fees unpaid`, ok: false } : { text: 'Paid in full', ok: true };
    case 'lpFirst':
      if (t.cleared) return { text: `LP reaches ${rate1(t.hurdle ?? 0)} in year ${t.clearedYear}`, ok: true };
      return t.owed >= 0.5 ? { text: `${headMoney(t.owed)} short of ${rate1(t.hurdle ?? 0)}`, ok: false } : { text: 'Not reached', ok: false };
    case 'gpCatchUp':
    case 'fundCatchUp':
      if (t.cleared) return { text: t.clearedYear ? `Caught up in year ${t.clearedYear}` : 'Caught up', ok: true };
      if (!t.reached) return { text: 'Not reached', ok: false };
      return { text: `${headMoney(t.owed)} short of caught up`, ok: false };
    case 'clawback':
      if (!t.reached) return { text: 'Not needed', ok: false };
      return { text: `GP returns ${headMoney(t.lp)} of promote`, ok: true };
    default:
      if (t.top) return t.reached ? { text: 'Reached', ok: true } : { text: 'Not reached', ok: false };
      if (t.cleared) return { text: `Cleared in year ${t.clearedYear}`, ok: true };
      if (!t.reached) return { text: 'Not reached', ok: false };
      return { text: t.owed >= 0.5 ? `${headMoney(t.owed)} short of ${shortOf(t)}` : 'Not cleared', ok: false };
  }
}

/** Hurdles cleared in a row, starting from the first. */
export function clearedCount(f: Facts): number {
  const k = f.tiers.findIndex(t => !t.top && !t.cleared);
  return k === -1 ? f.tiers.length - 1 : k;
}

/** The promote slide has something to show: a profit, and some of it paid as promote. */
export const promoteShown = (f: Facts) => f.lpProfit + f.gpProfit > 0 && f.promote >= 0.5 && f.equity > 0;

/* ───────────── Title ───────────── */

export function titleFacts(m: Model, f: Facts, app: PEInputs): string[] {
  const n = app.hurdles.length;
  return [
    `${headMoney(f.equity)} equity`,
    `${yearsText(m.inputs.holdPeriod, m.inputs.periodsPerYear)} year hold`,
    `${n === 1 ? 'Hurdle' : `${n} hurdles`} ${app.hurdles.map(h => rate(h)).join(' / ')}`,
    `GP co-invest ${rate(app.gpCoInvest)}`,
  ];
}

/* ───────────── Returns ───────────── */

/** "a" or "an" before a figure: an 8.4%, an 11.0%, an 18%, a 1.55x. */
const an = (s: string) => (/^(8|1[18](?!\d))/.test(s) ? "an" : "a");

export function returnsTitle(f: Facts): string {
  if (f.lpEMx < 1) return `The LP gets back ${pct1(f.lpEMx)} of its capital`;
  if (f.lpIRR === null) return `The LP earns ${an(mult(f.lpEMx))} ${mult(f.lpEMx)} multiple`;
  return `The LP earns ${an(irrHead(f.lpIRR))} ${irrHead(f.lpIRR)} net IRR and ${an(mult(f.lpEMx))} ${mult(f.lpEMx)} multiple`;
}

/**
 * Why the two partners' returns differ. Every tier pays the GP its co-invest share plus that tier's promote,
 * so with no promote each partner's cash is a fixed share of the property's and earns the property's IRR.
 */
export function returnsTakeaway(m: Model, f: Facts, app: PEInputs): string {
  if (f.gpContributed <= 0) {
    const yrs = yearsText(m.inputs.holdPeriod, m.inputs.periodsPerYear);
    return `With no GP co-invest, all ${headMoney(f.gpDist)} the GP receives over ${yrs} years is promote.`;
  }
  const fees = f.fees.total >= 0.5;
  if (f.promote < 0.5 && !fees) return 'No promote is earned, so the GP and the LP share every dollar in proportion to their capital.';
  const t = f.terms;
  const first = f.tiers[0];
  const when = t?.lpFirst ? `, paid only after the LP earns ${rate1(t.lpFirstRate)} first`
    : app.promotes[0] === 0 && app.hurdles.length > 0 && first ? `, paid only after the LP earns ${goal(first, first.hurdle, first.multiple)}` : '';
  const what = fees && f.promote >= 0.5 ? `${headMoney(f.promote)} of promote${when}, plus ${headMoney(f.fees.total)} of fees`
    : fees ? `${headMoney(f.fees.total)} of fees` : `${headMoney(f.promote)} of promote${when}`;
  const without = f.propertyIRR !== null ? ` Without ${fees && f.promote >= 0.5 ? 'them' : 'it'}, both partners would earn the property's ${irrHead(f.propertyIRR)}.` : '';
  const lead = f.gpIRR !== null && f.lpIRR !== null && f.gpIRR > f.lpIRR ? 'Why the GP earns more:' : 'The GP also receives';
  const claw = f.clawback && f.clawback.amount >= 0.5 ? ` At exit the GP returns ${headMoney(f.clawback.amount)} of it to the LP.` : '';
  return `${lead} ${what}.${claw}${without}`;
}

/* ───────────── Tiers ───────────── */

export function tiersTitle(f: Facts): string {
  const N = f.tiers.length - 1;
  if (!(f.distributions > 0)) return 'No cash reaches the waterfall';
  const c = clearedCount(f);
  const top = f.tiers[N];
  if (c === N) {
    if (!top.reached) return 'Every hurdle clears exactly, with nothing left for the residual split';
    return N === 1
      ? `The hurdle clears and ${headMoney(top.total)} reaches the residual split`
      : `All ${N} hurdles clear and ${headMoney(top.total)} reaches the residual split`;
  }
  const next = f.tiers[c];
  if (c === 0) return `Cash stops in tier 1: the LP ends ${headMoney(next.owed)} short of ${shortOf(next).replace(/^the /, 'its ')}`;
  const run = c === 1 ? 'Hurdle 1 clears' : c === 2 ? 'Hurdles 1 and 2 clear' : `Hurdles 1 to ${c} clear`;
  return next.reached
    ? `${run}; tier ${c + 1} is reached in part, ${headMoney(next.owed)} short of ${shortOf(next)}`
    : `${run}; no cash reaches tier ${c + 1}`;
}

export function tiersIntro(f: Facts): string {
  if (f.rows.length !== f.tiers.length) {
    const names = termNamesOf(f.terms);
    return `${headMoney(f.distributable)} of positive cash flow runs down ${f.rows.length} steps in order, with ${andList(names)}. Each tier pays until the LP reaches its hurdle, with the GP paid alongside at the tier's split.`;
  }
  return `${headMoney(f.distributable)} of positive cash flow runs down ${f.tiers.length} tiers in order. Each tier pays until the LP reaches its hurdle, with the GP paid alongside at the tier's split.`;
}

export function tierStory(t: TierFact): string {
  const split = `LP ${headMoney(t.lp)}, GP ${headMoney(t.gp)}`;
  if (t.kind === 'fees') return `Fees of ${headMoney(t.gp)} go to the GP before the waterfall: acquisition at closing, asset management from operating cash, disposition from the sale.`;
  if (t.kind === 'lpFirst') return `The LP takes 100% until it earns ${rate1(t.hurdle ?? 0)}: ${headMoney(t.lp)}. ${rowVerdict(t).text}.`;
  if (t.kind === 'gpCatchUp') return `Then the GP takes 100% until it has its own capital back${t.hurdle ? ` plus ${rate1(t.hurdle)}` : ''}: ${headMoney(t.gp)}.`;
  if (t.kind === 'fundCatchUp') return `The GP catches up to ${share(t.promote)}% of the profit, taking ${share(t.gpSplit)}% of the cash: ${split}.`;
  if (t.kind === 'clawback') return t.reached ? `At exit the LP is short of its return, so the GP returns ${headMoney(t.lp)} of promote.` : 'At exit the LP has its return, so no promote is returned.';
  if (t.top) {
    const above = t.floor === null ? 'The residual' : `Above ${rate1(t.floor)}, the remaining`;
    return `${above} ${headMoney(t.total)} splits ${share(t.lpSplit)} / ${share(t.gpSplit)}: ${split}.`;
  }
  const head = `Tier ${t.k + 1} pays ${headMoney(t.total)} at ${share(t.lpSplit)} / ${share(t.gpSplit)}: ${split}.`;
  if (t.cleared) return `${head} The LP's ${goal(t, t.hurdle, t.multiple)} is met in year ${t.clearedYear}.`;
  if (t.binding === 'multiple') return `${head} Cash runs out here: the LP ends ${headMoney(t.owed)} short of ${shortOf(t)}.`;
  return `${head} Cash runs out here: the LP reaches ${irrHead(t.lpIRRThrough)} against the ${rate1(t.hurdle!)} hurdle.`;
}

export function tierStatus(t: TierFact): string {
  if (t.kind !== 'tier') return rowVerdict(t).text;
  if (t.binding === 'multiple' && !t.cleared && t.reached) return rowVerdict(t).text;
  if (t.top) return t.reached ? 'Reached' : 'Not reached';
  if (t.cleared) return `Cleared in year ${t.clearedYear}`;
  if (!t.reached) return 'Not reached';
  return `Not cleared, LP at ${irrHead(t.lpIRRThrough)} of ${rate1(t.hurdle!)}`;
}

/**
 * LP plus GP equals the total, in dollars and cents. Display rounding only: if rounding each part to the
 * cent would break the sum by a cent, the total is shown as the sum of the rounded parts.
 */
export function tieOut(f: Facts): { sum: string; note: string } {
  const L = Math.round(f.lpDist * 100), G = Math.round(f.gpDist * 100);
  const leak = f.distributions - f.distributable - f.fees.acq;
  const acq = f.fees.acq >= 0.005 ? ` plus the ${fullMoney(f.fees.acq, 2)} acquisition fee funded at closing` : '';
  return {
    sum: `LP ${fullMoney(L / 100, 2)} + GP ${fullMoney(G / 100, 2)} = ${fullMoney((L + G) / 100, 2)}`,
    note: Math.abs(leak) < 0.005
      ? `Equal to the positive property cash flow${acq}, to the cent.`
      : leak < 0
        ? `Positive property cash flow is ${fullMoney(f.distributable, 2)}${acq}; the ${fullMoney(-leak, 2)} difference is whole dollar truncation, as in Excel.`
        : `Difference from the positive property cash flow: ${fullMoney(leak, 2)}.`,
  };
}

/* ───────────── Year by year ───────────── */

export interface YearFrame {
  y: number;
  t: number;              // last period of the year (period 0 for year 0)
  date: Date;
  contrib: number;        // property cash called in the year (positive)
  dist: number;           // positive property cash flow in the year
  cum: number[];          // cumulative tier totals (LP + GP) through t
  owed: number[];         // hurdle account balances at t
  clearedNow: number[];   // hurdles first cleared within the year
  topNow: boolean;        // cash reached the residual split within the year
  cumRows: number[];      // cumulative cash by cascade row (Facts.rows order) through t
  owedRows: number[];     // still owed by row at t: hurdle, LP first and GP catch-up accounts
}

export function yearCount(m: Model): number {
  const i = m.inputs;
  return yearOf(Math.min(i.holdPeriod, i.cashFlows.length - 1), i.periodsPerYear);
}

export function yearFrames(m: Model): YearFrame[] {
  const r = m.results!, i = m.inputs, p = i.periodsPerYear;
  const end = Math.min(i.holdPeriod, i.cashFlows.length - 1);
  const Y = yearOf(end, p);
  const N = i.hurdles.length;
  const out: YearFrame[] = [];
  const cum = new Array(N + 1).fill(0);
  // Cash and balances by row, in the order facts() lays the rows out.
  const tm = m as Model & Partial<TermsModel>;
  const tr = tm.tr ?? null, terms = tm.terms ?? null;
  const series: { cash: number[]; owed: ((t: number) => number) }[] = [];
  if (tr && terms) {
    if (terms.fees) series.push({ cash: tr.fees.acq.map((v, t) => v + tr.fees.am[t] + tr.fees.disp[t]), owed: () => 0 });
    for (const st of tr.steps) {
      if (st.kind === 'tier') {
        const k = st.k;
        series.push({ cash: st.lp.map((v, t) => v + st.gp[t]), owed: t => (k === N ? 0 : terms.test === 'multiple' ? tr.multipleShort[k][t] : terms.test === 'irrMultiple' ? Math.max(r.balances[k][t], tr.multipleShort[k][t]) : r.balances[k][t]) });
      } else if (st.kind === 'clawback') series.push({ cash: st.lp.slice(), owed: () => 0 });
      else series.push({ cash: st.lp.map((v, t) => v + st.gp[t]), owed: t => (st.kind === 'lpFirst' ? Math.max(0, tr.lpFirstBal[t]) : st.kind === 'gpCatchUp' ? Math.max(0, tr.gpCatchBal[t]) : 0) });
    }
  } else {
    for (let k = 0; k <= N; k++) series.push({ cash: r.tierLP[k].map((v, t) => v + r.tierGP[k][t]), owed: t => (k === N ? 0 : r.balances[k][t]) });
  }
  const cumRows = new Array(series.length).fill(0);
  let prev = -1;
  for (let y = 0; y <= Y; y++) {
    const t1 = y === 0 ? 0 : Math.min(y * p, end);
    let contrib = 0, dist = 0, top = 0;
    for (let t = prev + 1; t <= t1; t++) {
      const cf = i.cashFlows[t];
      if (cf < 0) contrib -= cf; else dist += cf;
      for (let k = 0; k <= N; k++) cum[k] += r.tierLP[k][t] + r.tierGP[k][t];
      series.forEach((x, j) => { cumRows[j] += x.cash[t]; });
      top += r.tierLP[N][t] + r.tierGP[N][t];
    }
    const clearedNow = m.zeroPeriods.map((z, k) => (z !== null && z > prev && z <= t1 ? k : -1)).filter(k => k >= 0);
    out.push({ y, t: t1, date: i.dates[t1], contrib, dist, cum: [...cum], owed: r.balances.map(b => b[t1]), clearedNow, topNow: top > 0, cumRows: [...cumRows], owedRows: series.map(x => x.owed(t1)) });
    prev = t1;
  }
  return out;
}

export function closingStory(frames: YearFrame[], m: Model): string {
  const fr = frames[0];
  if (!(fr.contrib > 0)) return 'Closing.';
  const lp0 = -m.results!.lpContrib[0];
  return `Closing. The partners fund ${headMoney(fr.contrib)}, and each hurdle account starts at the LP's ${headMoney(lp0)}.`;
}

function openAccount(fr: YearFrame): number {
  return fr.owed.findIndex(b => b >= 1);
}

/** Years 1 to Y − 1 together: what the hold pays, and what happens to the lowest open hurdle account. */
export function holdStory(frames: YearFrame[], m: Model): string {
  const Y = frames.length - 1;
  if (Y < 2) return '';
  const i = m.inputs;
  const span = frames.slice(1, Y);
  const dist = span.reduce((a, fr) => a + fr.dist, 0);
  const contrib = span.reduce((a, fr) => a + fr.contrib, 0);
  const first = frames[0], end = frames[Y - 1];
  const paid = end.cum.map((v, k) => v - first.cum[k]).map((v, k) => (v > 0 ? k : -1)).filter(k => k >= 0);
  const parts = [Y - 1 === 1 ? 'Year 1.' : `Years 1 to ${Y - 1}.`];
  if (dist > 0) parts.push(`The property distributes ${headMoney(dist)}${paid.length === 1 && paid[0] === 0 ? ', all of it through tier 1' : ''}.`);
  else parts.push('No cash is distributed.');
  if (contrib > 0) parts.push(`Capital calls of ${headMoney(contrib)} add to every hurdle account.`);
  span.forEach(fr => fr.clearedNow.forEach(k => parts.push(`The ${rate1(i.hurdles[k])} hurdle clears in year ${fr.y}.`)));
  const k = openAccount(end);
  if (k >= 0) {
    const d = end.owed[k] - first.owed[k];
    if (d > 0.5) parts.push(`The ${rate1(i.hurdles[k])} account grows to ${headMoney(end.owed[k])}: the cash paid does not keep pace with the hurdle.`);
    else if (d < -0.5) parts.push(`The ${rate1(i.hurdles[k])} account falls to ${headMoney(end.owed[k])}.`);
  }
  return parts.join(' ');
}

/** The final year: exit cash, hurdles that clear, and what is left owed. */
export function exitStory(frames: YearFrame[], m: Model, app: PEInputs): string {
  const Y = frames.length - 1;
  const fr = frames[Y], i = m.inputs;
  const parts = [`Year ${Y}.`];
  if (fr.contrib > 0) parts.push(`A capital call of ${headMoney(fr.contrib)} adds to every hurdle account.`);
  if (fr.dist > 0) {
    const sale = app.source === 'generator' && app.saleProceeds > 0 ? `, including the ${headMoney(app.saleProceeds)} sale` : '';
    parts.push(`The property distributes ${headMoney(fr.dist)}${sale}.`);
  } else if (!(fr.contrib > 0)) parts.push('No cash is distributed.');
  if (fr.clearedNow.length) {
    const hs = fr.clearedNow.map(k => rate1(i.hurdles[k]));
    parts.push(hs.length === 1 ? `The ${hs[0]} hurdle clears.` : `The ${andList(hs)} hurdles clear.`);
  }
  if (fr.topNow) parts.push('Cash reaches the residual split.');
  else {
    const k = openAccount(fr);
    if (k >= 0) parts.push(`The ${rate1(i.hurdles[k])} hurdle ends ${headMoney(fr.owed[k])} short.`);
  }
  return parts.join(' ');
}

/* ───────────── Promote ───────────── */

export function promoteTitle(f: Facts): string {
  const profit = f.lpProfit + f.gpProfit;
  if (!(profit > 0)) return 'There is no profit to share, so no promote is earned';
  if (f.promote < 0.5) return 'No promote is earned: every dollar is split pro rata';
  return `The GP funds ${pct1(f.gpContributed / f.equity)} of the equity and earns ${pct1(f.gpProfit / profit)} of the profit`;
}

export function promoteIntro(f: Facts): string {
  if (!promoteShown(f)) return 'GP distributions follow its co-invest share in every tier that pays.';
  return `The GP invests alongside the LP, ${pct1(f.gpContributed / f.equity)} of every dollar.`;
}

export function promoteCaption(f: Facts, app: PEInputs): string {
  const profit = f.lpProfit + f.gpProfit;
  const gap = f.gpProfit / profit - f.gpContributed / f.equity;
  const pref = app.promotes[0] === 0 && app.hurdles.length > 0 ? ` No promote is paid until the LP earns its ${rate1(app.hurdles[0])} hurdle.` : '';
  return `The extra ${(gap * 100).toFixed(1)} percentage points of profit are the promote: ${headMoney(f.promote)}.${pref}`;
}

/* ───────────── Cash position ───────────── */

export interface CashSeries {
  lp: number[]; gp: number[]; last: number;
  trough: number; troughAt: number;    // LP's deepest cumulative position and its period
  payback: number | null;               // first period after the trough with LP cumulative net back to zero
}

export function cashSeries(m: Model): CashSeries {
  const r = m.results!, i = m.inputs;
  let last = Math.min(i.holdPeriod, i.cashFlows.length - 1);
  for (let t = i.cashFlows.length - 1; t > last; t--) if (r.lpNet[t] !== 0 || r.gpNet[t] !== 0) { last = t; break; }
  const lp: number[] = [], gp: number[] = [];
  let a = 0, b = 0;
  for (let t = 0; t <= last; t++) { a += r.lpNet[t]; b += r.gpNet[t]; lp.push(a); gp.push(b); }
  let trough = 0, troughAt = 0;
  lp.forEach((v, t) => { if (v < trough) { trough = v; troughAt = t; } });
  let payback: number | null = null;
  if (trough < 0) for (let t = troughAt; t <= last; t++) if (lp[t] >= -0.5) { payback = t; break; }
  return { lp, gp, last, trough, troughAt, payback };
}

export function cashTitle(m: Model, s: CashSeries): string {
  const i = m.inputs;
  if (s.trough >= 0) return 'Cumulative net cash by partner';
  if (s.payback === null) return `The LP ends ${headMoney(-s.lp[s.last])} short of its capital`;
  const when = shortUTC(i.dates[s.payback]);
  if (s.payback >= i.holdPeriod) return `LP capital is fully returned at exit, in ${when}`;
  return `LP capital is fully returned in ${when}, year ${yearOf(s.payback, i.periodsPerYear)} of the hold`;
}

/* ───────────── Downside ───────────── */

export function downsideTitle(back: Solve | null, sale: number, noun: string): string {
  if (!back || !(sale > 0)) return 'LP net IRR across sale price and hold';
  if (back.kind === 'always') return 'LP capital comes back from the cash yield alone, at any sale price';
  if (back.kind === 'never') return `LP capital is not returned at any sale price up to ${headMoney(back.hi)}`;
  if (Math.abs(back.x / sale - 1) < 0.0005) return `At ${headMoney(sale)}, the LP gets back exactly its capital`;
  if (back.x <= sale) return `The sale price can fall ${pct1(1 - back.x / sale)} before the LP loses capital`;
  return `LP capital needs a sale of ${headMoney(back.x)}, ${pct1(back.x / sale - 1)} above ${noun}`;
}

/** Distance of a threshold from the sale price on screen: "48.1% below plan". */
export function fromPlan(x: number, sale: number, noun: string): string {
  if (!(sale > 0)) return '';
  const d = x / sale - 1;
  if (Math.abs(d) < 0.0005) return `equal to ${noun}`;
  return `${pct1(Math.abs(d))} ${d < 0 ? 'below' : 'above'} ${noun}`;
}

/* ───────────── Integrity ───────────── */

export interface CheckLine { state: 'ok' | 'fail' | 'info'; title: string; detail: string }

export function integrity(m: Model, f: Facts): CheckLine[] {
  const ch = m.checks!, i = m.inputs, a = m.app;
  const out: CheckLine[] = [];
  const maxRes = Math.max(0, ...ch.residual.map(Math.abs));
  out.push({
    state: ch.excelErrorCheck === 'OK' ? 'ok' : 'fail',
    title: 'LP plus GP net cash equals the property cash flow',
    detail: `Checked in all ${i.cashFlows.length} periods; largest difference ${fullMoney(maxRes, 2)}. Excel check K7: ${ch.excelErrorCheck}.`,
  });
  out.push({
    state: ch.splitOK.every(Boolean) ? 'ok' : 'fail',
    title: 'Every tier pays at its stated split',
    detail: `LP / GP by tier: ${f.tiers.map(t => `${share(t.lpSplit)} / ${share(t.gpSplit)}`).join('; ')}`,
  });
  const leak = f.distributions - f.distributable - f.fees.acq;
  out.push({
    state: ch.distributionOK ? 'ok' : 'fail',
    title: f.fees.acq >= 0.005 ? 'Distributions equal the positive property cash flow plus the acquisition fee' : 'Distributions equal the positive property cash flow',
    detail: Math.abs(leak) < 0.005
      ? `${fullMoney(f.distributions, 2)} distributed, to the cent.`
      : leak < 0
        ? `${fullMoney(f.distributions, 2)} of ${fullMoney(f.distributable + f.fees.acq, 2)}; ${fullMoney(-leak, 2)} is held back by whole dollar truncation, as in Excel.`
        : `${fullMoney(f.distributions, 2)} distributed; difference ${fullMoney(leak, 2)}.`,
  });
  if (f.fees.total >= 0.005) {
    out.push({ state: 'info', title: 'Sponsor fees are GP cash', detail: `Acquisition ${fullMoney(f.fees.acq)}, asset management ${fullMoney(f.fees.am)}, disposition ${fullMoney(f.fees.disp)}. The property IRR is before fees.${f.fees.amUnpaid >= 0.5 ? ` ${fullMoney(f.fees.amUnpaid)} of asset management fees is unpaid at exit.` : ''}` });
  }
  if (f.clawback) {
    const c = f.clawback;
    out.push({ state: 'info', title: c.amount >= 0.5 ? 'The clawback returns promote to the LP' : 'No clawback is needed', detail: c.amount >= 0.5
      ? `The LP ends ${fullMoney(c.shortfall)} short; the GP holds ${fullMoney(c.promoteHeld)} of promote above that hurdle${c.cap < c.promoteHeld - 0.5 ? `, ${fullMoney(c.cap)} after tax` : ''}, and returns ${fullMoney(c.amount)}.`
      : 'The LP ends at or above every hurdle it was promoted past.' });
  }
  i.hurdles.forEach((h, k) => {
    const t = f.tiers[k];
    const irr = `LP IRR through tier ${k + 1}: ${irrTable(m.hurdleIRR[k] ?? null)}, against ${an(rate(h))} ${rate(h)} hurdle${t.multiple !== null ? ` and ${an(mx(t.multiple))} ${mx(t.multiple)} multiple` : ''}.`;
    if (t.cleared && m.excelChecks[k] === 'OK') out.push({ state: 'ok', title: `Hurdle ${k + 1} is met exactly`, detail: `${irr} Cleared in year ${t.clearedYear}.` });
    else if (t.cleared) out.push({ state: 'info', title: `Hurdle ${k + 1} clears in year ${t.clearedYear}`, detail: irr });
    else out.push({ state: 'info', title: `Hurdle ${k + 1} is not reached`, detail: irr });
  });
  if (m.excelVerified) {
    out.push({ state: 'ok', title: "Runs on the Excel model's conventions", detail: 'Monthly periods, effective compounding, Excel date stub and whole dollar truncation.' });
  } else {
    const diff: string[] = [];
    if (a.frequency !== 'monthly') diff.push(`${a.frequency} periods`);
    if (a.compounding !== 'effective') diff.push('simple interest');
    if (a.dateConvention !== 'excelStub') diff.push('period end dates');
    if (!a.truncateRemaining) diff.push('no truncation');
    if (a.holdPeriods > 120 || i.cashFlows.length > 121) diff.push('longer than 120 months');
    diff.push(...termNamesOf(f.terms));
    out.push({ state: 'info', title: 'Settings differ from the Excel model', detail: diff.length ? `This run uses ${andList(diff)}.` : 'See the methodology.' });
  }
  return out;
}
