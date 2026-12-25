// Writes the worked cases for the deal terms as CSV files that open in Excel with live formulas.
// Each file recomputes one term from its inputs with plain Excel formulas, puts the engine's figures beside them, and
// shows the difference. Run from the project folder:
//   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON docs/waterfall-terms/make-cases.mts
import { writeFileSync } from 'node:fs';
import { buildDates } from '../../src/lib/waterfall/engine.ts';
import { runTerms, NO_TERMS } from '../../src/lib/waterfall-terms/engine.ts';
import type { Terms, TermsResults } from '../../src/lib/waterfall-terms/engine.ts';
import { promoteFromSplit, splitFromPromote } from '../../src/lib/waterfall-terms/model.ts';

const OUT = new URL('.', import.meta.url);
const T = 6;                       // periods 0 to 5, annual
const HEAD = 13;                   // header row; period t sits on row HEAD + 1 + t
const rowOf = (t: number) => HEAD + 1 + t;
const first = rowOf(0), last = rowOf(T - 1);

interface Col { key: string; label: string; f: (t: number) => string | number }
interface Param { key: string; label: string; v: number }
interface Case {
  file: string; title: string; note: string;
  cf: number[]; params: Param[]; terms: Partial<Terms>; sale: number | null;
  cols: Col[];
  /** Keys of the Excel columns that hold LP and GP total cash per period. */
  lp: string; gp: string;
  /** Extra checks: label, Excel formula, engine value. */
  checks?: (r: TermsResults) => [string, string, number][];
}

function build(c: Case): { csv: string; r: TermsResults } {
  const p = Object.fromEntries(c.params.map((x, k) => [x.key, `$B$${k + 2}`]));
  const letters = (n: number) => { let s = ''; n++; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  const r = runTerms({
    cashFlows: c.cf, dates: buildDates(new Date(Date.UTC(2025, 0, 1)), T, 1), holdPeriod: T - 1,
    gpCoInvest: c.params.find(x => x.key === 'co')!.v, hurdles: [c.params.find(x => x.key === 'h')!.v],
    promotes: [0, c.params.find(x => x.key === 'p2')!.v], periodsPerYear: 1, compounding: 'effective', truncateRemaining: false,
    terms: { ...NO_TERMS(), ...c.terms }, saleProceeds: c.sale,
  });
  const cols: Col[] = [
    { key: 'period', label: 'Period', f: t => t },
    { key: 'date', label: 'Date', f: t => (t === 0 ? '=DATE(2025,1,1)' : `=DATE(${2025 + t - 1},12,31)`) },
    { key: 'cf', label: 'Property cash flow', f: t => c.cf[t] },
    ...c.cols,
    { key: 'lpNet', label: 'LP net cash (Excel)', f: () => `=[${c.lp}]-[lpc]` },
    { key: 'gpNet', label: 'GP net cash (Excel)', f: () => `=[${c.gp}]-[gpc]` },
    { key: 'eLP', label: 'LP cash (engine)', f: t => r.lpDist[t] },
    { key: 'eGP', label: 'GP cash (engine)', f: t => r.gpDist[t] },
    { key: 'dLP', label: 'LP difference', f: () => `=[${c.lp}]-[eLP]` },
    { key: 'dGP', label: 'GP difference', f: () => `=[${c.gp}]-[eGP]` },
  ];
  const col = Object.fromEntries(cols.map((x, k) => [x.key, letters(k)]));
  const expand = (s: string, t: number) => s
    .replace(/\[(\w+)@-1\]/g, (_, k) => (t === 0 ? '0' : `${col[k]}${rowOf(t - 1)}`))
    .replace(/\[(\w+):all\]/g, (_, k) => `${col[k]}${first}:${col[k]}${last}`)
    .replace(/\[(\w+)\]/g, (_, k) => { if (!(k in col)) throw new Error(`no column ${k}`); return `${col[k]}${rowOf(t)}`; })
    .replace(/\{(\w+)\}/g, (_, k) => { if (!(k in p)) throw new Error(`no param ${k}`); return p[k]; });
  const q = (v: string | number) => (typeof v === 'number' ? String(v) : `"${v.replace(/"/g, '""')}"`);
  const lines: string[] = [];
  lines.push(q(c.title));
  c.params.forEach(x => lines.push(`${q(x.label)},${x.v}`));
  while (lines.length < HEAD - 3) lines.push('');
  lines.push(q(c.note));
  lines.push('');
  lines.push(cols.map(x => q(x.label)).join(','));
  for (let t = 0; t < T; t++) lines.push(cols.map(x => { const v = x.f(t); return q(typeof v === 'string' ? expand(v, t) : v); }).join(','));
  // Totals and checks.
  const tot = (k: string) => `=SUM(${col[k]}${first}:${col[k]}${last})`;
  const lr = rowOf(T);
  lines.push(cols.map((x, k) => (k === 0 ? q('Total') : ['cf', c.lp, c.gp, 'eLP', 'eGP', 'dLP', 'dGP', 'lpNet', 'gpNet'].includes(x.key) ? q(tot(x.key)) : '')).join(','));
  const rng = (k: string) => `${col[k]}${first}:${col[k]}${last}`;
  const checks: [string, string, number][] = [
    ['LP IRR', `=XIRR(${rng('lpNet')},${rng('date')})`, r.lpIRR ?? NaN],
    ['GP IRR', `=XIRR(${rng('gpNet')},${rng('date')})`, r.gpIRR ?? NaN],
    ['LP multiple', `=SUMIF(${rng('lpNet')},">0")/-SUMIF(${rng('lpNet')},"<0")`, r.lpEMx],
    ['GP multiple', `=SUMIF(${rng('gpNet')},">0")/-SUMIF(${rng('gpNet')},"<0")`, r.gpEMx],
    ['LP plus GP net equals property cash flow', `=SUM(${rng('lpNet')})+SUM(${rng('gpNet')})-SUM(${rng('cf')})`, 0],
    ...(c.checks ? c.checks(r).map(([a, f, v]): [string, string, number] => [a, expand(f, T - 1), v]) : []),
  ];
  lines.push('');
  lines.push([q('Check'), q('Excel'), q('Engine'), q('Difference')].join(','));
  checks.forEach(([label, f, v], k) => {
    const row = lr + 3 + k;
    lines.push([q(label), q(f), String(v), q(`=B${row}-C${row}`)].join(','));
  });
  void lr;
  return { csv: lines.join('\r\n') + '\r\n', r };
}

// Shared deal: $1,000,000 of equity at closing, 10% GP co-invest, an 8% IRR hurdle, then a 20% promote. Annual periods,
// effective compounding, no whole dollar truncation. Tier 1 splits 90 / 10; tier 2 (above 8%) splits 72 / 28.
const base: Param[] = [
  { key: 'co', label: 'GP co-invest', v: 0.1 },
  { key: 'h', label: 'Hurdle (annual IRR)', v: 0.08 },
  { key: 'p2', label: 'Promote above the hurdle', v: 0.2 },
];
const G = (k: 1 | 2) => (k === 1 ? '{co}' : '({p2}+{co}*(1-{p2}))');
const CF = [-1_000_000, 60_000, 60_000, 60_000, 60_000, 1_460_000];

/** The spec's tier math on a cash column, with prior LP cash and an optional extra need column (multiple test). */
function tiers(avail: string, prior: string, need: string): Col[] {
  return [
    { key: 'bal0', label: 'Hurdle account, start', f: () => '=[bal@-1]' },
    { key: 'pref', label: 'Pref accrued', f: () => '=[bal0]*{h}' },
    { key: 'lp1', label: 'Tier 1 LP', f: () => `=MAX(MIN(${need},[${avail}]*(1-${G(1)})),0)` },
    { key: 'gp1', label: 'Tier 1 GP', f: () => `=[lp1]/(1-${G(1)})*${G(1)}` },
    { key: 'bal', label: 'Hurdle account, end', f: () => `=[bal0]+[pref]+[lpc]-${prior}-[lp1]` },
    { key: 'rem', label: 'Cash after tier 1', f: () => `=MAX([${avail}]-([lp1]+[gp1]),0)` },
  ];
}
const contribs: Col[] = [
  { key: 'lpc', label: 'LP contribution', f: () => '=-MIN([cf],0)*(1-{co})' },
  { key: 'gpc', label: 'GP contribution', f: () => '=-MIN([cf],0)*{co}' },
];
const top = (from: string): Col[] => [
  { key: 'lp2', label: 'Tier 2 LP (above 8%)', f: () => `=[${from}]*(1-${G(2)})` },
  { key: 'gp2', label: 'Tier 2 GP (above 8%)', f: () => `=[lp2]/(1-${G(2)})*${G(2)}` },
];
const cums: Col[] = [
  { key: 'lpIn', label: 'LP contributed to date', f: () => '=[lpIn@-1]+[lpc]' },
  { key: 'lpOut', label: 'LP paid before this period', f: () => '=[lpOut@-1]+[lpDist@-1]' },
];

const cases: Case[] = [
  {
    file: 'term-1-irr-and-multiple.csv', title: 'Term 1: IRR and multiple lookback. Tier 1 needs an 8% IRR and a 1.45x LP multiple; the stricter test wins.',
    note: 'Tier 1 LP need = MAX(hurdle account + pref, multiple x LP contributed to date - LP paid before this period). The multiple binds at the sale.',
    cf: CF, params: [...base, { key: 'm', label: 'Tier 1 minimum LP multiple', v: 1.45 }], terms: { test: 'irrMultiple', multiples: [1.45] }, sale: null,
    cols: [...contribs, ...cums, ...tiers('cf', '0', 'MAX([bal0]+[pref],{m}*[lpIn]-[lpOut])'), ...top('rem'),
      { key: 'lpDist', label: 'LP cash (Excel)', f: () => '=[lp1]+[lp2]' }, { key: 'gpDist', label: 'GP cash (Excel)', f: () => '=[gp1]+[gp2]' }],
    lp: 'lpDist', gp: 'gpDist',
  },
  {
    file: 'term-8-multiple-only.csv', title: 'Term 8: multiple only. Tier 1 clears when the LP has 1.25x, whatever its IRR.',
    note: 'Tier 1 LP need = multiple x LP contributed to date - LP paid before this period. The IRR account is kept for display only.',
    cf: CF, params: [...base, { key: 'm', label: 'Tier 1 minimum LP multiple', v: 1.25 }], terms: { test: 'multiple', multiples: [1.25] }, sale: null,
    cols: [...contribs, ...cums, ...tiers('cf', '0', '{m}*[lpIn]-[lpOut]'), ...top('rem'),
      { key: 'lpDist', label: 'LP cash (Excel)', f: () => '=[lp1]+[lp2]' }, { key: 'gpDist', label: 'GP cash (Excel)', f: () => '=[gp1]+[gp2]' }],
    lp: 'lpDist', gp: 'gpDist',
  },
  {
    file: 'term-2-lp-first.csv', title: 'Term 2: LP first. The LP takes 100% until it earns 8%; then the GP catches up its capital plus 8%; then the tiers.',
    note: 'LP first and GP catch-up are accounts like the hurdle account, at the required return. Tier 1 then has nothing left to pay: it is skipped.',
    cf: CF, params: [...base, { key: 'rA', label: 'LP required IRR', v: 0.08 }], terms: { lpFirst: true, lpFirstRate: 0.08, gpCatchUp: 'capitalReturn' }, sale: null,
    cols: [...contribs,
      { key: 'A0', label: 'LP first account, start', f: () => '=[A@-1]' },
      { key: 'lpA', label: 'LP first: LP 100%', f: () => '=MAX(MIN([A0]*(1+{rA}),[cf]),0)' },
      { key: 'A', label: 'LP first account, end', f: () => '=[A0]*(1+{rA})+[lpc]-[lpA]' },
      { key: 'av1', label: 'Cash after LP first', f: () => '=MAX([cf]-[lpA],0)' },
      { key: 'B0', label: 'GP catch-up account, start', f: () => '=[B@-1]' },
      { key: 'gpB', label: 'GP catch-up: GP 100%', f: () => '=MAX(MIN([B0]*(1+{rA}),[av1]),0)' },
      { key: 'B', label: 'GP catch-up account, end', f: () => '=[B0]*(1+{rA})+[gpc]-[gpB]' },
      { key: 'av2', label: 'Cash after GP catch-up', f: () => '=MAX([av1]-[gpB],0)' },
      ...tiers('av2', '[lpA]', 'MAX([bal0]+[pref]-[lpA],0)*(ABS([bal0]+[pref]-[lpA])>0.000001)'), ...top('rem'),
      { key: 'lpDist', label: 'LP cash (Excel)', f: () => '=[lpA]+[lp1]+[lp2]' }, { key: 'gpDist', label: 'GP cash (Excel)', f: () => '=[gpB]+[gp1]+[gp2]' }],
    lp: 'lpDist', gp: 'gpDist',
  },
  {
    file: 'term-3-clawback.csv', title: 'Term 3: IRR lookback with clawback. A refinance pays promote in year 2; a capital call and a weak sale follow.',
    note: 'At the final distribution the LP is short of 8% on all of its cash. The GP returns promote to cover it, capped at the promote it received above 8%, after a 25% assumed tax.',
    cf: [-1_000_000, 50_000, 1_300_000, -600_000, 30_000, 400_000],
    params: [...base, { key: 'tax', label: 'Assumed GP tax rate', v: 0.25 }], terms: { clawback: true, clawbackTax: 0.25 }, sale: null,
    cols: [...contribs, ...tiers('cf', '0', '[bal0]+[pref]'), ...top('rem'),
      { key: 'promo', label: 'Promote paid above 8%', f: () => `=([lp2]+[gp2])*(${G(2)}-{co})` },
      { key: 'lpPre', label: 'LP cash before clawback', f: () => '=[lp1]+[lp2]' },
      { key: 'lpNet0', label: 'LP net before clawback', f: () => '=[lpPre]-[lpc]' },
      { key: 'fv', label: 'LP net, value at exit at 8%', f: t => `=[lpNet0]*(1+{h})^(${T - 1}-[period])` },
      { key: 'claw', label: 'Clawback to LP', f: t => (t === T - 1 ? '=MIN(MAX(-SUM([fv:all]),0),SUM([promo:all])*(1-{tax}))' : 0) },
      { key: 'lpDist', label: 'LP cash (Excel)', f: () => '=[lpPre]+[claw]' }, { key: 'gpDist', label: 'GP cash (Excel)', f: () => '=[gp1]+[gp2]-[claw]' }],
    lp: 'lpDist', gp: 'gpDist',
    checks: r => [
      ['LP shortfall at exit', '=MAX(-SUM([fv:all]),0)', r.clawback.shortfall],
      ['Promote held above 8%', '=SUM([promo:all])', r.clawback.promoteHeld],
      ['Clawback paid', '=[claw]', r.clawback.amount],
    ],
  },
  {
    file: 'term-5-fund-catch-up.csv', title: 'Term 5: fund style catch-up. After the 8% pref, the GP takes 100% until its promote is 20% of the profit.',
    note: 'Promote is GP cash above its 10% pro rata share. Target = 20% x (1 - 10%) of profit, the share the 72 / 28 split pays above 8%. Catch-up X = (target x profit - promote so far) / (100% - 10% - target).',
    cf: CF, params: [...base, { key: 's', label: 'GP share during the catch-up', v: 1 }], terms: { fundCatchUp: true, fundShare: 1, fundAfter: 0 }, sale: null,
    cols: [...contribs, ...tiers('cf', '0', '[bal0]+[pref]'),
      { key: 'inAll', label: 'Partners contributed to date', f: () => '=[inAll@-1]+[lpc]+[gpc]' },
      { key: 'lpOutP', label: 'LP paid before this period', f: () => '=[lpOutP@-1]+[lpDist@-1]' },
      { key: 'gpOutP', label: 'GP paid before this period', f: () => '=[gpOutP@-1]+[gpDist@-1]' },
      { key: 'profit', label: 'Profit distributed so far', f: () => '=[lpOutP]+[lp1]+[gpOutP]+[gp1]-[inAll]' },
      { key: 'excess', label: 'Promote so far', f: () => '=[gpOutP]+[gp1]-{co}*([lpOutP]+[lp1]+[gpOutP]+[gp1])' },
      { key: 'X', label: 'Catch-up needed', f: () => '=({p2}*(1-{co})*[profit]-[excess])/({s}-{co}-{p2}*(1-{co}))' },
      { key: 'x', label: 'Catch-up paid', f: () => '=IF([X]>0.000001,MIN([X],[rem]),0)' },
      { key: 'gpF', label: 'Catch-up GP', f: () => '=[x]*{s}' },
      { key: 'lpF', label: 'Catch-up LP', f: () => '=[x]-[gpF]' },
      { key: 'rem2', label: 'Cash after catch-up', f: () => '=MAX([rem]-[x],0)' },
      ...top('rem2'),
      { key: 'lpDist', label: 'LP cash (Excel)', f: () => '=[lp1]+[lpF]+[lp2]' }, { key: 'gpDist', label: 'GP cash (Excel)', f: () => '=[gp1]+[gpF]+[gp2]' }],
    lp: 'lpDist', gp: 'gpDist',
  },
  {
    file: 'term-6-fees.csv', title: 'Term 6: sponsor fees. 1% acquisition fee, 1.5% a year asset management, 1% disposition. Fees are GP cash.',
    note: 'The partners fund the acquisition fee pro rata on top of the equity. Asset management accrues on contributed equity and is paid first from cash; disposition comes off the sale. The waterfall gets what is left.',
    cf: CF, params: [...base, { key: 'acq', label: 'Acquisition fee', v: 0.01 }, { key: 'am', label: 'Asset management fee a year', v: 0.015 }, { key: 'disp', label: 'Disposition fee', v: 0.01 }, { key: 'sale', label: 'Sale price', v: 1_400_000 }],
    terms: { fees: true, acqFee: 0.01, amFee: 0.015, dispFee: 0.01 }, sale: 1_400_000,
    cols: [
      { key: 'acqF', label: 'Acquisition fee', f: t => (t === 0 ? '=-[cf]*{acq}' : 0) },
      { key: 'lpc', label: 'LP contribution', f: () => '=(-MIN([cf],0)+[acqF])*(1-{co})' },
      { key: 'gpc', label: 'GP contribution', f: () => '=(-MIN([cf],0)+[acqF])*{co}' },
      { key: 'eqIn', label: 'Equity contributed before this period', f: () => '=[eqIn@-1]-MIN([cf@-1],0)' },
      { key: 'owed0', label: 'Asset management owed', f: t => (t === 0 ? 0 : '=[owed@-1]+[eqIn]*{am}') },
      { key: 'amF', label: 'Asset management paid', f: () => '=IF([cf]>0,MIN([owed0],[cf]),0)' },
      { key: 'owed', label: 'Asset management unpaid', f: () => '=[owed0]-[amF]' },
      { key: 'dispF', label: 'Disposition fee', f: t => (t === T - 1 ? '=MIN({sale}*{disp},[cf]-[amF])' : 0) },
      { key: 'wf', label: 'Cash to the waterfall', f: () => '=IF([cf]>0,[cf]-[amF]-[dispF],[cf])' },
      ...tiers('wf', '0', '[bal0]+[pref]'), ...top('rem'),
      { key: 'lpDist', label: 'LP cash (Excel)', f: () => '=[lp1]+[lp2]' }, { key: 'gpDist', label: 'GP cash with fees (Excel)', f: () => '=[gp1]+[gp2]+[acqF]+[amF]+[dispF]' }],
    lp: 'lpDist', gp: 'gpDist',
    checks: r => [['Total fees', '=SUM([acqF:all])+SUM([amF:all])+SUM([dispF:all])', r.totals.fees]],
  },
];

const summary: Record<string, unknown> = {};
for (const c of cases) {
  const { csv, r } = build(c);
  writeFileSync(new URL(c.file, OUT), csv);
  summary[c.file] = {
    lpTotal: +r.totals.lpDist.toFixed(2), gpTotal: +r.totals.gpDist.toFixed(2),
    lpIRR: r.lpIRR, gpIRR: r.gpIRR, lpEMx: r.lpEMx, gpEMx: r.gpEMx, clawback: r.clawback.amount, fees: r.totals.fees ?? 0,
  };
}

// Term 4 converts typed splits to promotes; no new math. Each row checks the conversion both ways.
const co = 0.1;
const splitRows: [string, number][] = [['Tier 1 (to 8%)', 0.1], ['Tier 2 (8% to 12%)', 0.2], ['Tier 3 (above 12%)', 0.3], ['Invalid: below the co-invest', 0.05]];
const s4 = ['"Term 4: term sheet splits. Type the GP split per tier; the model converts it to a promote."', `"GP co-invest",${co}`, '',
  '"Promote = (GP split - co-invest) / (1 - co-invest). A split below the co-invest share is rejected: the GP always gets at least its co-invest share."', '',
  '"Tier","GP split typed","Promote (Excel)","Promote (engine)","Difference","Split back from the promote (Excel)","Valid"'];
splitRows.forEach(([name, g], k) => {
  const r = 7 + k;
  s4.push([`"${name}"`, g, `"=(B${r}-$B$2)/(1-$B$2)"`, promoteFromSplit(g, co), `"=C${r}-D${r}"`, `"=C${r}+$B$2*(1-C${r})"`, `"=IF(B${r}>=$B$2,""yes"",""no: below the co-invest"")"`].join(','));
});
writeFileSync(new URL('term-4-term-sheet-splits.csv', OUT), s4.join('\r\n') + '\r\n');
summary['term-4-term-sheet-splits.csv'] = { promotes: splitRows.map(([, g]) => promoteFromSplit(g, co)), back: splitRows.map(([, g]) => splitFromPromote(promoteFromSplit(g, co), co)) };
writeFileSync(new URL('engine-figures.json', OUT), JSON.stringify(summary, null, 2) + '\n');
console.log(JSON.stringify(summary, null, 2));
