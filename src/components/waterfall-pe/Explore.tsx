'use client';
// Ways to explore the assumptions: case library, structure presets, solve for, drivers, live notes.
// Every figure here is a full engine rerun. Nothing is estimated or interpolated.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Model } from '@/lib/waterfall/model.ts';
import { PERIODS_PER_YEAR } from '@/lib/waterfall/model.ts';
import type { Facts } from './facts';
import { NO_EVENTS, eventsActive } from './events';
import type { PEInputs, SetApp } from './events';
import { once, run, solve, useIdleTasks } from './idle';
import { effective, stepNoun, stepTest } from './terms';
import type { Solve, Task } from './idle';
import { fullMoney, headMoney, irrHead, irrTable, mult, rate, rate1, share } from './format';
import css from './sky.module.css';

/* ───────────── Outcome summaries ───────────── */

function landing(f: Facts | null): string {
  if (!f) return 'does not run';
  if (f.lpEMx < 1) return `LP ${mult(f.lpEMx)}, capital not returned`;
  const N = f.tiers.length - 1;
  if (f.tiers[N].reached) return `LP ${irrHead(f.lpIRR)}, clears every hurdle`;
  const k = f.tiers.findIndex(t => !t.top && !t.cleared);
  return `LP ${irrHead(f.lpIRR)}, stops in tier ${k + 1}`;
}

/* ───────────── Case library ───────────── */

interface CaseDef { id: string; name: string; intent: string; make: (a: PEInputs) => PEInputs | null; events?: boolean }

const specBase = (a: PEInputs): PEInputs => ({
  ...a, totalEquity: 10_000_000, gpCoInvest: 0.05, hurdles: [0.065, 0.08, 0.12], promotes: [0, 0.2, 0.35, 0.5],
  frequency: 'monthly', startDate: '2025-01-01', holdPeriods: 60, compounding: 'effective', dateConvention: 'excelStub',
  truncateRemaining: true, capitalCalls: [], source: 'generator', imported: null, events: NO_EVENTS(),
});

export const SPEC_CASES: CaseDef[] = [
  { id: 'c1', name: 'Part G Case 1', intent: 'Clears hurdle 1 only. 5% yield, $11.0MM sale.', make: a => ({ ...specBase(a), annualCashYield: 0.05, saleProceeds: 11_000_000 }) },
  { id: 'c2', name: 'Part G Case 2', intent: 'Partway into hurdle 3. 6% yield, $13.5MM sale.', make: a => ({ ...specBase(a), annualCashYield: 0.06, saleProceeds: 13_500_000 }) },
  { id: 'c3', name: 'Part G Case 3', intent: 'Clears every hurdle. Capital call in month 12.', make: a => ({ ...specBase(a), annualCashYield: 0.07, saleProceeds: 20_000_000, capitalCalls: [{ period: 12, amount: 1_000_000 }] }) },
];

const gen = (f: (a: PEInputs, p: number) => PEInputs) => (a: PEInputs) => (a.source === 'generator' ? f(a, PERIODS_PER_YEAR[a.frequency]) : null);

export const STRESS_CASES: CaseDef[] = [
  { id: 'sale-dn', name: 'Sale 20% lower', intent: 'Exit value falls by a fifth.', make: gen(a => ({ ...a, saleProceeds: a.saleProceeds * 0.8 })) },
  { id: 'sale-up', name: 'Strong exit', intent: 'Sale proceeds 30% higher.', make: gen(a => ({ ...a, saleProceeds: a.saleProceeds * 1.3 })) },
  { id: 'late', name: 'Exit two years later', intent: 'Same sale price, two more years of yield.', make: gen((a, p) => ({ ...a, holdPeriods: a.holdPeriods + 2 * p })) },
  { id: 'early', name: 'Exit one year early', intent: 'Same sale price, one year less.', make: gen((a, p) => (a.holdPeriods - p >= 1 ? { ...a, holdPeriods: a.holdPeriods - p } : a)) },
  { id: 'call', name: 'Capital call in year 2', intent: 'An extra 10% of equity, called at the end of year 2.', make: gen((a, p) => ({ ...a, capitalCalls: [...a.capitalCalls, { period: Math.min(2 * p, a.holdPeriods), amount: Math.round(a.totalEquity * 0.1) }] })) },
  { id: 'loss', name: 'Loss on sale', intent: 'Sale returns 70% of the equity.', make: gen(a => ({ ...a, saleProceeds: a.totalEquity * 0.7 })) },
  { id: 'refi', name: 'Refinance in year 3', intent: 'Cash out of 25% of equity. Uses deal events.', events: true,
    make: gen((a, p) => ({ ...a, events: { ...a.events, on: true, refis: [...a.events.refis, { period: Math.max(1, Math.min(3 * p, a.holdPeriods - 1)), amount: Math.round(a.totalEquity * 0.25) }] } })) },
  { id: 'leaseup', name: 'Slow lease up', intent: 'No cash yield in year 1. Uses deal events.', events: true,
    make: gen((a, p) => ({ ...a, events: { ...a.events, on: true, leaseUpPeriods: Math.min(p, a.holdPeriods), leaseUpPct: 0 } })) },
];

export function CaseLibrary({ app, setApp }: { app: PEInputs; setApp: SetApp }) {
  const key = JSON.stringify(app);
  const all = [...SPEC_CASES, ...STRESS_CASES];
  const { results, stale } = useIdleTasks<Facts | null>(key, () => all.map(c => once(() => { const n = c.make(app); return n ? run(n) : null; })), 150);
  const card = (c: CaseDef, k: number) => {
    const next = c.make(app);
    const current = !!next && SPEC_CASES.includes(c) && JSON.stringify(next) === key;
    const f = results?.[k];
    return (
      <button key={c.id} disabled={!next} onClick={() => next && setApp(() => next, true)}
        className={`${css.caseCard} ${current ? css.caseCurrent : ''} text-left`}
        title={next ? `Apply to this scenario. Undo with Ctrl+Z.` : 'Needs the generator cash flow'}>
        <div className="flex items-baseline justify-between gap-2">
          <span className={`${css.serif} text-[15px] leading-5`}>{c.name}</span>
          {current && <span className="text-[10.5px] text-[var(--gp-ink)]">current</span>}
        </div>
        <div className="mt-1 text-[11.5px] leading-4 text-[var(--muted)]">{next ? c.intent : 'Needs the generator cash flow.'}</div>
        <div className="mt-2 text-[12px]" style={{ opacity: stale ? 0.5 : 1, transition: 'opacity 200ms' }}>
          {next ? (results ? <span style={{ color: 'var(--lp-ink)' }}>{landing(f ?? null)}</span> : <span className="text-[var(--muted)]">computing</span>) : ''}
        </div>
      </button>
    );
  };
  // Fade whichever edge has more cards beyond it.
  const strip = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ start: true, end: false });
  const measure = useCallback(() => {
    const el = strip.current;
    if (el) setEdge({ start: el.scrollLeft < 4, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 });
  }, []);
  useEffect(() => { measure(); window.addEventListener('resize', measure); return () => window.removeEventListener('resize', measure); }, [measure]);
  const mask = `linear-gradient(to right, ${edge.start ? '#000' : 'transparent'} 0, #000 ${edge.start ? 0 : 40}px, #000 calc(100% - ${edge.end ? 0 : 56}px), ${edge.end ? '#000' : 'transparent'} 100%)`;
  const group = (title: string) => <div className="mb-1.5 text-[11px] text-[var(--muted)]">{title}</div>;
  return (
    <section className={`${css.riseIn} mt-8`} style={{ ['--i' as string]: 0 }} aria-label="Case library">
      <div className={css.label}>Start from a case</div>
      <p className="mt-1 text-[12.5px] text-[var(--muted)]">
        Each card shows its result before you apply it. Stress tests build on the inputs below{edge.end ? '; scroll the row for more' : ''}. Undo with Ctrl+Z.
      </p>
      <div ref={strip} onScroll={measure} className="mt-3 flex items-stretch gap-3 overflow-x-auto pb-2"
        style={{ maskImage: mask, WebkitMaskImage: mask }}>
        <div className="shrink-0">{group('Spec cases (Part G)')}<div className="flex gap-3">{SPEC_CASES.map((c, k) => card(c, k))}</div></div>
        <div className="w-px shrink-0 bg-[var(--rule-2)]" aria-hidden />
        <div className="shrink-0">{group('Stress tests on your inputs')}<div className="flex gap-3">{STRESS_CASES.map((c, k) => card(c, k + SPEC_CASES.length))}</div></div>
      </div>
    </section>
  );
}

/* ───────────── Structure presets ───────────── */

const STRUCTURES: { id: string; name: string; hurdles: number[]; promotes: number[] }[] = [
  { id: 'model', name: 'Model default', hurdles: [0.065, 0.08, 0.12], promotes: [0, 0.2, 0.35, 0.5] },
  { id: 'single', name: '8% pref, then 20% promote', hurdles: [0.08], promotes: [0, 0.2] },
  { id: 'two', name: '8% pref, 20% to 12%, 30% above', hurdles: [0.08, 0.12], promotes: [0, 0.2, 0.3] },
  { id: 'four', name: 'Four hurdles: 8 / 12 / 15 / 20%', hurdles: [0.08, 0.12, 0.15, 0.2], promotes: [0, 0.2, 0.3, 0.4, 0.5] },
  { id: 'flat', name: 'No promote (pro rata)', hurdles: [0.08], promotes: [0, 0] },
];

export function StructurePresets({ app, setApp }: { app: PEInputs; setApp: SetApp }) {
  const key = JSON.stringify(app);
  const { results, stale } = useIdleTasks<Facts | null>(key,
    () => STRUCTURES.map(s => once(() => run({ ...app, hurdles: s.hurdles, promotes: s.promotes }))), 150);
  return (
    <div className="pb-3 pt-1">
      <div className="text-[12.5px] text-[var(--muted)]">Start from a common structure (illustrative). Your other inputs stay as they are.</div>
      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {STRUCTURES.map((s, k) => {
          const current = JSON.stringify(s.hurdles) === JSON.stringify(app.hurdles) && JSON.stringify(s.promotes) === JSON.stringify(app.promotes);
          const f = results?.[k];
          return (
            <button key={s.id} className={`${css.caseCard} ${current ? css.caseCurrent : ''} !w-auto text-left`}
              onClick={() => setApp(a => ({ ...a, hurdles: s.hurdles, promotes: s.promotes }), true)}>
              <div className="text-[13px] leading-5">{s.name}</div>
              <div className="text-[11px] text-[var(--muted)]">{s.hurdles.map(h => rate(h)).join(' / ')}, promotes {s.promotes.map(x => rate(x)).join(' / ')}</div>
              <div className="mt-1 text-[11.5px]" style={{ opacity: stale ? 0.5 : 1, transition: 'opacity 200ms' }}>
                {f ? <><span className="text-[var(--lp-ink)]">LP {irrHead(f.lpIRR)}</span>, <span className="text-[var(--gp-ink)]">promote {headMoney(f.promote)}</span></> : results ? 'does not run' : ' '}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ───────────── Solve for ───────────── */

export type SolveVar = 'sale' | 'yield';
export interface Target {
  id: string; label: string; short: string; test: (f: Facts) => boolean;
  /** For the sale price handle: what it stops at ("8.0% hurdle") and what happens there ("clears"). */
  noun: string; verb: string;
}

export function targets(app: PEInputs, lpTarget: number): Target[] {
  // Steps from the deal terms clear under the terms in effect: the facts' rows carry each step's test.
  const t = effective(app).terms;
  const row = (kind: string) => (f: Facts) => !!f.rows.find(r => r.kind === kind)?.cleared;
  const out: Target[] = [
    { id: 'back', label: 'LP gets its capital back (1.00x)', short: '1.0x', test: f => f.lpEMx >= 1, noun: 'LP capital back', verb: 'at' },
  ];
  if (t.lpFirst) {
    out.push({ id: 'lpf', label: `LP first: LP reaches ${rate1(t.lpFirstRate)}`, short: 'LP 1st', test: row('lpFirst'), noun: `LP first ${rate1(t.lpFirstRate)}`, verb: 'is met' });
    if (t.gpCatchUp !== 'none') out.push({ id: 'gpc', label: 'GP catches up its capital', short: 'GP up', test: row('gpCatchUp'), noun: 'GP catch-up', verb: 'completes' });
  }
  app.hurdles.forEach((h, k) => {
    out.push({ id: `h${k}`, label: `Clear hurdle ${k + 1} (${stepTest(t, h, k)})`, short: `H${k + 1}`, test: f => !!f.tiers[k]?.cleared, noun: stepNoun(t, h, k), verb: 'clears' });
    if (t.fundCatchUp && k === t.fundAfter) out.push({ id: 'fcu', label: 'GP catch-up to its promote share', short: 'Catch-up', test: row('fundCatchUp'), noun: 'GP catch-up', verb: 'completes' });
  });
  out.push({ id: 'irr', label: `LP net IRR of ${rate(lpTarget)}`, short: `${rate(lpTarget)}`, test: f => f.lpIRR !== null && f.lpIRR >= lpTarget, noun: `LP ${rate(lpTarget)}`, verb: 'at' });
  return out;
}

const SOLVE_TOL: Record<SolveVar, number> = { sale: 1, yield: 1e-6 };
const bps = (x: number) => `${(x * 1e4).toFixed(x * 1e4 < 10 ? 1 : 0)} bps`;

export function useSolves(app: PEInputs, v: SolveVar, lpTarget: number) {
  // The answer does not depend on the current value of the variable being solved, so dragging
  // that slider never restarts the search and its threshold marks stay put.
  const fixed = v === 'sale' ? { ...app, saleProceeds: 0 } : { ...app, annualCashYield: 0 };
  const key = `${JSON.stringify(fixed)}|${v}|${lpTarget}`;
  const ts = targets(app, lpTarget);
  const hi = v === 'sale' ? 50 * app.totalEquity : 1;
  // Enough halvings to pin sale price to a dollar, or yield to a hundredth of a basis point.
  const iters = Math.max(1, Math.ceil(Math.log2(hi / SOLVE_TOL[v])));
  const build = (x: number) => run(v === 'sale' ? { ...app, saleProceeds: x } : { ...app, annualCashYield: x });
  const res = useIdleTasks<Solve>(key, () => (app.source === 'generator' ? ts.map(t => solve(build, t.test, 0, hi, iters)) : []), 250);
  return { targets: ts, ...res };
}

export function SolveCard({ app, setApp, v, setV, lpTarget, setLpTarget, solves }: {
  app: PEInputs; setApp: SetApp; v: SolveVar; setV: (v: SolveVar) => void; lpTarget: number; setLpTarget: (x: number) => void;
  solves: ReturnType<typeof useSolves>;
}) {
  const [text, setText] = useState(String(+(lpTarget * 100).toFixed(2)));
  if (app.source !== 'generator') {
    return <p className="py-3 text-[13px] text-[var(--muted)]">Solving varies the sale price or cash yield, which come from the generator. Switch the cash flow source to the generator to use it.</p>;
  }
  const cur = v === 'sale' ? app.saleProceeds : app.annualCashYield;
  const fmt = (x: number) => (v === 'sale' ? headMoney(x) : rate(x, 2));
  const apply = (x: number) => setApp(a => (v === 'sale' ? { ...a, saleProceeds: Math.ceil(x) } : { ...a, annualCashYield: Math.ceil(x * 1e6) / 1e6 }), true);
  return (
    <div className="pb-3">
      <div className="flex flex-wrap items-center justify-between gap-3 py-2">
        <span className="text-[13.5px]">Solve by changing</span>
        <div role="radiogroup" aria-label="Solve by changing" className={css.seg}>
          <button role="radio" aria-checked={v === 'sale'} onClick={() => setV('sale')}>Sale proceeds</button>
          <button role="radio" aria-checked={v === 'yield'} onClick={() => setV('yield')}>Annual cash yield</button>
        </div>
      </div>
      <div style={{ opacity: solves.stale && solves.results ? 0.55 : 1, transition: 'opacity 200ms' }}>
        {solves.targets.map((t, k) => {
          const r = solves.results?.[k];
          let need: React.ReactNode = <span className="text-[var(--muted)]">solving</span>;
          let status: React.ReactNode = null;
          let x: number | null = null;
          if (r?.kind === 'always') { need = <span className="text-[var(--muted)]">met at any {v === 'sale' ? 'sale price' : 'yield'}</span>; }
          else if (r?.kind === 'never') { need = <span className="text-[var(--muted)]">not reached below {fmt(r.hi)}</span>; }
          else if (r?.kind === 'value') {
            x = r.x;
            need = <span className={`${css.serif} text-[16px]`} title={v === 'sale' ? fullMoney(r.x) : rate(r.x, 4)}>{fmt(r.x)}</span>;
            const gap = cur - r.x;
            const gapTxt = (g: number) => (v === 'sale' ? headMoney(g) : bps(g));
            status = gap < 0
              ? <span style={{ color: 'var(--neg)' }}>short {gapTxt(-gap)}</span>
              : gap < SOLVE_TOL[v]
                ? <span style={{ color: 'var(--pos)' }}>met at the threshold</span>
                : <span style={{ color: 'var(--pos)' }}>met, {gapTxt(gap)} to spare</span>;
          }
          return (
            <div key={t.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-0.5 border-t border-[var(--rule)] py-2.5 sm:grid-cols-[minmax(0,1fr)_120px_170px_64px]">
              <span className="text-[13px]">
                {t.id === 'irr' ? (
                  <span className="inline-flex items-center gap-1.5">LP net IRR of
                    <input aria-label="Target LP IRR" className={`${css.field} !h-7 w-[64px]`} value={text}
                      onChange={e => setText(e.target.value)}
                      onBlur={() => { const n = Number(text); if (Number.isFinite(n) && n > -100 && n < 200) setLpTarget(n / 100); else setText(String(+(lpTarget * 100).toFixed(2))); }}
                      onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />%
                  </span>
                ) : t.label}
              </span>
              <span className="text-right">{need}</span>
              <span className="text-right text-[12px] sm:text-left">{status}</span>
              <span className="text-right">{x !== null && <button className={css.btnGhost} onClick={() => apply(x!)}>Apply</button>}</span>
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-[12px] text-[var(--muted)]">
        Each answer is the lowest {v === 'sale' ? 'sale price' : 'yield'} that reaches the target, found by bisection on full engine reruns to within {v === 'sale' ? 'a dollar' : 'a hundredth of a basis point'}.
        Everything else stays as entered. Current {v === 'sale' ? 'sale proceeds' : 'yield'}: {fmt(cur)}. Thresholds are marked on the {v === 'sale' ? 'sale proceeds' : 'cash yield'} slider.
      </p>
    </div>
  );
}

/* ───────────── What moves the result ───────────── */

type Metric = 'lpIRR' | 'promote' | 'gpIRR';
interface Driver { name: string; loTag: string; hiTag: string; lo: PEInputs | null; hi: PEInputs | null }

function drivers(a: PEInputs): Driver[] {
  const p = PERIODS_PER_YEAR[a.frequency];
  const out: Driver[] = [];
  const g = a.source === 'generator';
  const maxHold = g ? 600 : (a.imported?.cashFlows.length ?? 1) - 1;
  if (g) {
    out.push({ name: 'Sale proceeds', loTag: '−10%', hiTag: '+10%', lo: { ...a, saleProceeds: a.saleProceeds * 0.9 }, hi: { ...a, saleProceeds: a.saleProceeds * 1.1 } });
    out.push({ name: 'Annual cash yield', loTag: '−1%', hiTag: '+1%', lo: a.annualCashYield >= 0.01 ? { ...a, annualCashYield: a.annualCashYield - 0.01 } : null, hi: { ...a, annualCashYield: a.annualCashYield + 0.01 } });
    out.push({ name: 'Total equity', loTag: '−10%', hiTag: '+10%', lo: { ...a, totalEquity: a.totalEquity * 0.9 }, hi: { ...a, totalEquity: a.totalEquity * 1.1 } });
    if (eventsActive(a) && a.events.growth !== 0)
      out.push({ name: 'Cash yield growth', loTag: '−1%', hiTag: '+1%', lo: { ...a, events: { ...a.events, growth: a.events.growth - 0.01 } }, hi: { ...a, events: { ...a.events, growth: a.events.growth + 0.01 } } });
  }
  out.push({ name: 'Hold', loTag: '−1 yr', hiTag: '+1 yr', lo: a.holdPeriods - p >= 1 ? { ...a, holdPeriods: a.holdPeriods - p } : null, hi: a.holdPeriods + p <= maxHold ? { ...a, holdPeriods: a.holdPeriods + p } : null });
  out.push({ name: 'GP co-invest', loTag: '−2%', hiTag: '+2%', lo: a.gpCoInvest >= 0.02 ? { ...a, gpCoInvest: a.gpCoInvest - 0.02 } : null, hi: a.gpCoInvest + 0.02 <= 0.99 ? { ...a, gpCoInvest: a.gpCoInvest + 0.02 } : null });
  a.hurdles.forEach((h, k) => {
    const prev = k > 0 ? a.hurdles[k - 1] : -Infinity, next = a.hurdles[k + 1] ?? Infinity;
    const set = (x: number) => ({ ...a, hurdles: a.hurdles.map((y, j) => (j === k ? x : y)) });
    out.push({ name: `Hurdle ${k + 1}`, loTag: '−1%', hiTag: '+1%', lo: h - 0.01 >= 0 && h - 0.01 > prev ? set(h - 0.01) : null, hi: h + 0.01 <= 0.5 && h + 0.01 < next ? set(h + 0.01) : null });
  });
  a.promotes.forEach((pr, k) => {
    const set = (x: number) => ({ ...a, promotes: a.promotes.map((y, j) => (j === k ? x : y)) });
    out.push({ name: `Promote tier ${k + 1}`, loTag: '−10%', hiTag: '+10%', lo: pr >= 0.1 ? set(pr - 0.1) : null, hi: pr + 0.1 <= 0.99 ? set(pr + 0.1) : null });
  });
  return out;
}

function* pair(d: Driver): Task<{ name: string; lo: Facts | null; hi: Facts | null }> {
  const lo = d.lo ? run(d.lo) : null; yield;
  const hi = d.hi ? run(d.hi) : null; yield;
  return { name: d.name, lo, hi };
}

export function Drivers({ app, f }: { app: PEInputs; f: Facts | null }) {
  const [metric, setMetric] = useState<Metric>('lpIRR');
  const key = JSON.stringify(app);
  const ds = useMemo(() => drivers(app), [app]);
  const { results, stale } = useIdleTasks(key, () => ds.map(pair), 300);
  const val = (x: Facts | null) => (x ? (metric === 'promote' ? x.promote : metric === 'lpIRR' ? x.lpIRR : x.gpIRR) : null);
  const fmt = (x: number | null) => (x === null ? 'n/a' : metric === 'promote' ? headMoney(x) : irrTable(x));
  const base = val(f);
  if (!f || base === null) return <p className="py-3 text-[13px] text-[var(--muted)]">Drivers need a result for this metric. Fix the inputs, or pick another metric.</p>;
  // Matched by name: while a rerun is pending, the previous results may belong to a different driver list.
  const byName = new Map((results ?? []).map(r => [r.name, r]));
  const rows = ds.filter(d => byName.has(d.name)).map(d => {
    const r = byName.get(d.name)!;
    const lo = val(r.lo), hi = val(r.hi);
    const dl = lo === null ? null : lo - base, dh = hi === null ? null : hi - base;
    return { d, lo, hi, dl, dh, range: Math.max(Math.abs(dl ?? 0), Math.abs(dh ?? 0)) };
  }).filter(r => r.range > 1e-9).sort((a, b) => b.range - a.range).slice(0, 8);
  const max = Math.max(1e-12, ...rows.map(r => r.range));
  const bar = (d: number | null, tag: string, v: number | null) => {
    if (d === null) return <div className="h-[9px]" />;
    const s = Math.abs(d) / max;
    return (
      <div className="relative h-[9px]" title={`${tag}: ${fmt(v)}`}>
        <div className={css.tornadoBar} style={{
          left: d >= 0 ? '50%' : undefined, right: d < 0 ? '50%' : undefined, transformOrigin: d >= 0 ? 'left center' : 'right center',
          transform: `scaleX(${s.toFixed(4)})`, background: d >= 0 ? 'var(--pos)' : 'var(--neg)',
        }} />
      </div>
    );
  };
  return (
    <div className="pb-3">
      <div className="flex flex-wrap items-center justify-between gap-3 py-2">
        <span className="text-[12.5px] text-[var(--muted)]">Each input moved down and up on its own. Sorted by effect.</span>
        <div role="radiogroup" aria-label="Driver metric" className={css.seg}>
          <button role="radio" aria-checked={metric === 'lpIRR'} onClick={() => setMetric('lpIRR')}>LP IRR</button>
          <button role="radio" aria-checked={metric === 'promote'} onClick={() => setMetric('promote')}>GP promote</button>
          <button role="radio" aria-checked={metric === 'gpIRR'} onClick={() => setMetric('gpIRR')}>GP IRR</button>
        </div>
      </div>
      <div className="mb-1 grid grid-cols-[190px_minmax(0,1fr)] gap-3 text-[11px] text-[var(--muted)]">
        <span>Base {fmt(base)}</span>
        <div className="flex justify-between"><span>lower</span><span>higher</span></div>
      </div>
      <div style={{ opacity: stale && rows.length ? 0.55 : 1, transition: 'opacity 200ms' }}>
        {!rows.length && <div className="py-3 text-[12.5px] text-[var(--muted)]">{results ? 'No input moves this metric.' : 'Computing'}</div>}
        {rows.map(r => (
          <div key={r.d.name} className="grid grid-cols-[190px_minmax(0,1fr)] items-center gap-3 border-t border-[var(--rule)] py-1.5">
            <div className="text-[12.5px] leading-4">
              {r.d.name}
              <div className="text-[10.5px] text-[var(--muted)]">
                {[r.d.lo ? `${r.d.loTag}: ${fmt(r.lo)}` : null, r.d.hi ? `${r.d.hiTag}: ${fmt(r.hi)}` : null].filter(Boolean).join(', ')}
              </div>
            </div>
            <div className="relative space-y-[3px]">
              <div className="absolute inset-y-0 left-1/2 w-px bg-[var(--muted)] opacity-50" />
              {bar(r.dh, r.d.hiTag, r.hi)}
              {bar(r.dl, r.d.loTag, r.lo)}
            </div>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[12px] text-[var(--muted)]">Top bar: input moved up. Bottom bar: input moved down. Green raises the metric, red lowers it.</p>
    </div>
  );
}

/* ───────────── Live notes about the case in play ───────────── */

export function caseNotes(model: Model, f: Facts | null, app: PEInputs): string[] {
  if (!f || !model.results) return [];
  const out: string[] = [];
  const N = f.tiers.length - 1;
  const p = model.inputs.periodsPerYear;
  if (f.lpEMx < 1) {
    out.push(`The LP gets back ${(f.lpEMx * 100).toFixed(1)}% of its capital, so every dollar stays in tier 1.${f.promote < 0.5 ? ' The GP earns no promote.' : ''}`);
  } else {
    const k = f.tiers.findIndex(t => !t.top && !t.cleared);
    if (k >= 0 && f.tiers[k].reached) {
      const t = f.tiers[k];
      out.push(`Cash runs out inside tier ${k + 1}: the LP reaches ${irrHead(t.lpIRRThrough)} against the ${rate1(t.hurdle!)} hurdle, with ${headMoney(t.owed)} still owed at exit.`);
    } else if (k > 0) {
      out.push(`Tier ${k} ends exactly where hurdle ${k} clears, so no cash reaches tier ${k + 1}.`);
    }
  }
  if (f.tiers[N].reached) out.push(`Cash reaches the residual split: the GP takes ${share(f.tiers[N].gpSplit)}% of the last ${headMoney(f.tiers[N].total)}.`);
  const cf = model.inputs.cashFlows;
  const firstClear = f.tiers.filter(t => t.cleared && t.clearedPeriod !== null).map(t => t.clearedPeriod!).sort((x, y) => x - y)[0];
  if (firstClear !== undefined) {
    const late = cf.findIndex((v, t) => t > firstClear && t <= model.inputs.holdPeriod && v < 0);
    if (late > 0) out.push(`The capital call in period ${late} comes after a hurdle cleared. Hurdle accounts restart from the new money only, as in Excel.`);
    const clearedAtExit = f.tiers.filter(t => t.cleared).every(t => t.clearedPeriod === model.inputs.holdPeriod);
    if (clearedAtExit && f.tiers.some(t => t.cleared)) out.push(`Hurdles clear only at the sale in year ${Math.ceil(model.inputs.holdPeriod / p)}. Until then the cash yield alone does not catch up with the preferred return.`);
  }
  if (f.gpIRR === null && f.gpContributed === 0) out.push('With no GP co-invest, every GP dollar is promote and the GP IRR is not defined.');
  if (eventsActive(app)) out.push('Deal events are on: the cash flow goes beyond the spec generator. The waterfall runs on it exactly as on an imported file.');
  if (!app.truncateRemaining) out.push('Whole dollar truncation is off, so results differ from Excel by cents.');
  return out;
}
