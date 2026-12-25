'use client';
import { memo, useDeferredValue, useEffect, useMemo, useState } from 'react';
import type { Frequency, Model } from '@/lib/waterfall/model.ts';
import { PERIODS_PER_YEAR } from '@/lib/waterfall/model.ts';
import { splits, buildDates } from '@/lib/waterfall/engine.ts';
import { parseCashFlowText, toImportCsv } from '@/lib/waterfall/cashflow.ts';
import { yearOf } from './facts';
import type { Facts } from './facts';
import type { DealEvents, PEInputs, SetApp } from './events';
import { once, run, useIdleTasks } from './idle';
import { CaseLibrary, Drivers, SolveCard, StructurePresets, caseNotes, useSolves } from './Explore';
import type { SolveVar } from './Explore';
import { FlipBar, Roll } from './Motion';
import { useWidth } from '../memo/useWidth';
import { dIrr, dMoney, dMult, fullMoney, headMoney, irrHead, parenMoney, irrTable, mult, rate, rate1, share, shortUTC } from './format';
import type { CatchUpMode, HurdleTest, Terms } from '@/lib/waterfall-terms/engine.ts';
import { DEFAULT_MULTIPLES } from '@/lib/waterfall-terms/engine.ts';
import { promoteFromSplit, splitFromPromote } from '@/lib/waterfall-terms/model.ts';
import { effective } from './terms';
import { rowVerdict } from './story';
import css from './sky.module.css';

type Kind = 'pct' | 'money' | 'int' | 'mult';

// Sections that explore around the inputs render from a deferred copy, so a slider drag repaints
// the field, ladder, chart and live result first and these catch up in spare time.
const LazyCases = memo(CaseLibrary);
const LazyStructures = memo(StructurePresets);
const LazyDrivers = memo(Drivers);
interface Mark { x: number; label: string }

const show = (v: number, kind: Kind) =>
  kind === 'pct' ? String(+(v * 100).toFixed(4)) : kind === 'money' ? Math.round(v).toLocaleString('en-US') : kind === 'mult' ? v.toFixed(2) : String(v);
const said = (v: number, kind: Kind) => (kind === 'pct' ? rate(v, 4) : kind === 'money' ? fullMoney(v) : kind === 'mult' ? `${v.toFixed(2)}x` : String(v));

function parse(s: string, kind: Kind): number {
  const v = Number(s.replace(/[$,%x\s]/g, ''));
  if (!Number.isFinite(v) || s.trim() === '') return NaN;
  return kind === 'pct' ? v / 100 : kind === 'int' ? Math.round(v) : v;
}

/* ───────────── Impact of a small change, from full engine reruns ───────────── */

interface Impact { lpIRR: number | null; promote: number }
type ImpactKey = string;

function nudges(a: PEInputs): { key: ImpactKey; label: string; app: PEInputs }[] {
  const p = PERIODS_PER_YEAR[a.frequency];
  const out: { key: ImpactKey; label: string; app: PEInputs }[] = [];
  if (a.source === 'generator') {
    out.push({ key: 'totalEquity', label: '+10%', app: { ...a, totalEquity: a.totalEquity * 1.1 } });
    out.push({ key: 'annualCashYield', label: '+0.5%', app: { ...a, annualCashYield: a.annualCashYield + 0.005 } });
    out.push({ key: 'saleProceeds', label: '+10%', app: { ...a, saleProceeds: a.saleProceeds * 1.1 } });
    out.push({ key: 'holdPeriods', label: '+1 year', app: { ...a, holdPeriods: a.holdPeriods + p } });
  }
  if (a.gpCoInvest + 0.01 <= 0.99) out.push({ key: 'gpCoInvest', label: '+1%', app: { ...a, gpCoInvest: a.gpCoInvest + 0.01 } });
  a.hurdles.forEach((h, k) => {
    const next = a.hurdles[k + 1];
    if (h + 0.005 <= 0.5 && (next === undefined || h + 0.005 < next))
      out.push({ key: `h${k}`, label: '+0.5%', app: { ...a, hurdles: a.hurdles.map((x, j) => (j === k ? x + 0.005 : x)) } });
  });
  a.promotes.forEach((pr, k) => {
    if (pr + 0.05 <= 0.99) out.push({ key: `p${k}`, label: '+5%', app: { ...a, promotes: a.promotes.map((x, j) => (j === k ? x + 0.05 : x)) } });
  });
  return out;
}

type ImpactMap = Record<ImpactKey, { label: string; d: Impact; stale?: boolean }>;

/** One rerun per idle step, so a slider drag never waits on them. Each delta is against the base of the same run. */
function useImpacts(app: PEInputs, f: Facts | null): ImpactMap {
  const { results, stale } = useIdleTasks(JSON.stringify(app), () => {
    const base = f;
    return nudges(app).map(n => once(() => {
      const g = base ? run(n.app) : null;
      return g && base ? {
        key: n.key, label: n.label,
        d: { lpIRR: g.lpIRR !== null && base.lpIRR !== null ? g.lpIRR - base.lpIRR : null, promote: g.promote - base.promote },
      } : null;
    }));
  }, 120);
  return useMemo(() => {
    const out: ImpactMap = {};
    for (const r of results ?? []) if (r) out[r.key] = { label: r.label, d: r.d, stale };
    return out;
  }, [results, stale]);
}

function ImpactLine({ imp }: { imp?: { label: string; d: Impact; stale?: boolean } }) {
  if (!imp) return null;
  const { d } = imp;
  const tone = (x: number) => (Math.abs(x) < 1e-9 ? 'var(--muted)' : x > 0 ? 'var(--pos)' : 'var(--neg)');
  return (
    <div className="mt-1 text-[11.5px] text-[var(--muted)]" title="Full engine rerun with this one input nudged"
      style={{ opacity: imp.stale ? 0.5 : 1, transition: 'opacity 200ms ease-out' }}>
      {imp.label}:{' '}
      {d.lpIRR === null ? 'LP IRR n/a' : <span style={{ color: tone(d.lpIRR) }}>LP IRR {Math.abs(d.lpIRR) < 5e-5 ? 'no change' : dIrrFine(d.lpIRR)}</span>}
      {', '}
      <span style={{ color: tone(d.promote) }}>promote {Math.abs(d.promote) < 0.5 ? 'no change' : dMoney(d.promote)}</span>
    </div>
  );
}
const dIrrFine = (d: number) => `${d >= 0 ? '+' : '−'}${(Math.abs(d) * 100).toFixed(2)}%`;

/* ───────────── Fields ───────────── */

function NumField({ id, label, value, kind, min, max, onChange, slider, hint, was, impact, marks }: {
  id: string; label: string; value: number; kind: Kind; min: number; max: number; onChange: (v: number) => void;
  slider?: { min: number; max: number; step: number }; hint?: React.ReactNode; was?: number; impact?: { label: string; d: Impact; stale?: boolean };
  marks?: Mark[];
}) {
  const [text, setText] = useState(show(value, kind));
  const [bad, setBad] = useState(false);
  useEffect(() => { setText(show(value, kind)); setBad(false); }, [value, kind]);
  const commit = () => {
    const v = parse(text, kind);
    if (Number.isNaN(v) || v < min || v > max) { setBad(true); return; }
    setBad(false);
    if (v !== value) onChange(v);
  };
  // Arrow keys step by the slider step, ten steps with Shift.
  const nudge = (dir: 1 | -1, big: boolean) => {
    const step = slider?.step ?? (kind === 'pct' ? 0.0025 : kind === 'int' ? 1 : kind === 'mult' ? 0.05 : 1e5);
    const fromText = parse(text, kind);
    const base = Number.isNaN(fromText) ? value : fromText;
    const raw = base + dir * step * (big ? 10 : 1);
    const v = Math.max(min, Math.min(max, kind === 'int' ? Math.round(raw) : kind === 'pct' ? Math.round(raw * 1e8) / 1e8 : kind === 'mult' ? Math.round(raw * 100) / 100 : Math.round(raw)));
    setBad(false);
    if (v !== value) onChange(v); else setText(show(value, kind));
  };
  const scale = kind === 'pct' ? 100 : 1;
  const changed = was !== undefined && Math.abs(was - value) > 1e-12;
  const fill = slider ? Math.max(0, Math.min(1, (value - slider.min) / (slider.max - slider.min || 1))) : 0;
  return (
    <div className="py-3">
      <div className="flex items-center justify-between gap-4">
        <label htmlFor={id} className="flex items-center gap-2 text-[13.5px]">
          {label}
          <span className={css.changedDot} style={{ opacity: changed ? 1 : 0, transform: changed ? 'scale(1)' : 'scale(0.3)' }}
            title={changed ? `Changed from ${said(was!, kind)}` : undefined} aria-hidden />
        </label>
        <span className="inline-flex items-center gap-1.5 text-[13px] text-[var(--muted)]">
          {kind === 'money' && '$'}
          <input id={id} inputMode="decimal" className={`${css.field} ${bad ? css.fieldBad : ''} ${kind === 'money' ? 'w-[160px]' : 'w-[100px]'}`}
            value={text} onChange={e => setText(e.target.value)} onBlur={commit}
            onKeyDown={e => {
              if (e.key === 'Enter') commit();
              else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); nudge(e.key === 'ArrowUp' ? 1 : -1, e.shiftKey); }
            }} aria-invalid={bad} title="Arrow keys step the value. Shift steps ten times as far." />
          {kind === 'pct' && '%'}
          {kind === 'mult' && 'x'}
        </span>
      </div>
      {bad && <div className="mt-1 text-right text-[12px] text-[var(--neg)]">Enter a value from {show(min, kind)} to {show(max, kind)}.</div>}
      {slider && (
        <input type="range" className={css.range} aria-label={`${label} slider`}
          style={{ ['--fill' as string]: `${(fill * 100).toFixed(2)}%` }}
          min={slider.min * scale} max={slider.max * scale} step={slider.step * scale}
          value={Math.min(slider.max, Math.max(slider.min, value)) * scale}
          onChange={e => onChange(kind === 'int' ? Math.round(+e.target.value) : +e.target.value / scale)} />
      )}
      {slider && marks && marks.length > 0 && <SliderMarks marks={marks} min={slider.min} max={slider.max} />}
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        {hint ? <div className="mt-1 text-[12px] text-[var(--muted)]">{hint}</div> : <span />}
        {changed && <div className="mt-1 text-[11.5px] text-[var(--muted)]">was {said(was!, kind)}</div>}
      </div>
      <ImpactLine imp={impact} />
    </div>
  );
}

/** Solved thresholds drawn under a slider. Labels that would collide are left off; the tick stays. */
function SliderMarks({ marks, min, max }: { marks: Mark[]; min: number; max: number }) {
  const pts = marks.map(m => ({ ...m, fx: (m.x - min) / (max - min || 1) })).filter(m => m.fx >= 0 && m.fx <= 1).sort((a, b) => a.fx - b.fx);
  let lastLabel = -1;
  return (
    // The 13px thumb travels from 6.5px to width minus 6.5px, so the ticks use the same span.
    <div className="relative mx-[6.5px] h-[16px]" aria-hidden>
      {pts.map(m => {
        const showLabel = m.fx - lastLabel > 0.07;
        if (showLabel) lastLabel = m.fx;
        return (
          <div key={m.label} className={css.marker} style={{ transform: `translateX(${(m.fx * 100).toFixed(3)}%)` }}>
            <span className="absolute left-0 top-0 h-[5px] w-px -translate-x-1/2 bg-[var(--gp)]" />
            {showLabel && <span className="absolute left-0 top-[5px] -translate-x-1/2 whitespace-nowrap text-[9.5px] leading-[11px] text-[var(--gp-ink)]">{m.label}</span>}
          </div>
        );
      })}
    </div>
  );
}

function Seg<T extends string>({ value, options, onChange, label }: {
  value: T; options: { v: T; label: string }[]; onChange: (v: T) => void; label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={css.seg}>
      {options.map(o => <button key={o.v} role="radio" aria-checked={value === o.v} onClick={() => onChange(o.v)}>{o.label}</button>)}
    </div>
  );
}

function Card({ n, title, sub, children }: { n: number; title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section className={`${css.panel} ${css.riseIn} px-6 pb-3 pt-5`} style={{ ['--i' as string]: n }}>
      <div className="flex items-baseline justify-between gap-4">
        <div>
          <div className={css.label}>{String(n).padStart(2, '0')}</div>
          <h3 className={`${css.serif} text-[22px] leading-tight`}>{title}</h3>
        </div>
        {sub && <span className="text-right text-[12px] text-[var(--muted)]">{sub}</span>}
      </div>
      <div className="mt-2">{children}</div>
    </section>
  );
}

const Unverified = () => <span className="ml-2 text-[11px] text-[var(--neg)]">Not Excel verified</span>;

/* ───────────── Visuals ───────────── */

/** LP and GP share of every capital call, drawn to scale. */
function EquitySplit({ equity, gpCo }: { equity: number; gpCo: number }) {
  return (
    <div className="pb-2 pt-1">
      <div className={`${css.splitTrack} h-3`}>
        <FlipBar className={css.segLP} left={0} width={1 - gpCo} />
        <FlipBar className={css.segGP} left={1 - gpCo} width={gpCo} />
      </div>
      <div className="mt-1.5 flex justify-between text-[12px]">
        <span className="text-[var(--lp-ink)]">LP {share(1 - gpCo)}%, {headMoney(equity * (1 - gpCo))}</span>
        <span className="text-[var(--gp-ink)]">GP {share(gpCo)}%, {headMoney(equity * gpCo)}</span>
      </div>
    </div>
  );
}

/** Annual property cash flow from the current inputs. Bars scale with transforms only. */
function CashPreview({ model }: { model: Model }) {
  const i = model.inputs, p = i.periodsPerYear;
  const [hover, setHover] = useState<number | null>(null);
  const { years, vals } = useMemo(() => {
    let last = Math.min(i.holdPeriod, i.cashFlows.length - 1);
    for (let t = i.cashFlows.length - 1; t > last; t--) if (i.cashFlows[t] !== 0) { last = t; break; }
    const Y = yearOf(last, p);
    const vals = new Array(Y + 1).fill(0);
    i.cashFlows.forEach((v, t) => { const y = yearOf(t, p); if (y <= Y) vals[y] += v; });
    return { years: Y + 1, vals };
  }, [i, p]);
  const pos = Math.max(1, ...vals.filter(v => v > 0));
  const neg = Math.max(0, ...vals.filter(v => v < 0).map(v => -v));
  const H = 150, zero = (pos / (pos + neg)) * H;
  const every = Math.max(1, Math.ceil(years / 12));
  return (
    <div className="relative mt-2 select-none" onMouseLeave={() => setHover(null)}>
      <div className="relative" style={{ height: H }}>
        <div className="absolute left-0 right-0 h-px bg-[var(--muted)] opacity-60" style={{ top: zero }} />
        <div className="absolute inset-0 flex gap-[3px]">
          {vals.map((v, y) => (
            <div key={y} className="relative flex-1" onMouseEnter={() => setHover(y)}>
              <div className={css.cfBar} style={{
                top: 0, height: zero, transformOrigin: 'bottom', background: 'var(--ink)', opacity: hover === y ? 0.9 : 0.72,
                transform: `scaleY(${v > 0 ? v / pos : 0})`,
              }} />
              <div className={css.cfBar} style={{
                top: zero, height: H - zero, transformOrigin: 'top', background: 'var(--neg)', opacity: hover === y ? 0.9 : 0.7,
                transform: `scaleY(${v < 0 && neg > 0 ? -v / neg : 0})`,
              }} />
            </div>
          ))}
        </div>
      </div>
      <div className="mt-1 flex gap-[3px] text-[10.5px] text-[var(--muted)]">
        {vals.map((_, y) => <div key={y} className="flex-1 text-center">{y % every === 0 ? y : ''}</div>)}
      </div>
      <div className="mt-0.5 text-[11px] text-[var(--muted)]">Property levered cash flow by year. Year 0 is closing.</div>
      {hover !== null && (
        <div className={css.tip} style={{ left: `${((hover + 0.5) / years) * 100}%`, top: -8, transform: 'translate(-50%, -100%)' }}>
          <div className="font-medium">Year {hover}</div>
          <div>{fullMoney(vals[hover])}</div>
        </div>
      )}
    </div>
  );
}

/** Close, slightly generous width of a 12px axis label, in pixels. */
const labelPx = (t: string) => 6.4 * t.length + 6;

/** Label centers moved just far enough apart to clear each other, in order, inside the track. */
function spread(at: number[], widths: number[], W: number): number[] {
  const c = [...at], n = c.length, need = (k: number) => (widths[k - 1] + widths[k]) / 2 + 4;
  for (let pass = 0; pass < 40; pass++) for (let k = 1; k < n; k++) {
    const over = need(k) - (c[k] - c[k - 1]);
    if (over > 0) { c[k - 1] -= over / 2; c[k] += over / 2; }
  }
  for (let k = 0; k < n; k++) c[k] = Math.max(c[k], k ? c[k - 1] + need(k) : widths[0] / 2);
  for (let k = n - 1; k >= 0; k--) c[k] = Math.min(c[k], k < n - 1 ? c[k + 1] - need(k + 1) : W - widths[k] / 2);
  return c;
}

/** The promote as steps: along the axis, the LP's IRR with a boundary at each hurdle; up, the GP's share of each dollar
 * in that tier. The blue rail under the steps runs to where the LP lands, and tiers no cash reached are drawn faint. */
function HurdleLadder({ app, f }: { app: PEInputs; f: Facts | null }) {
  const N = app.hurdles.length;
  const { G } = splits(app.gpCoInvest, app.promotes);
  const lp = f?.lpIRR ?? null, prop = f?.propertyIRR ?? null;
  const top = Math.max(app.hurdles[N - 1] * 1.35, (lp ?? 0) * 1.1, 0.05);
  // A loss pushes the axis below zero; tier 1 covers everything under the first hurdle.
  const bot = Math.min(0, (lp ?? 0) * 1.15);
  const x = (r: number) => Math.max(0, Math.min(1, (r - bot) / (top - bot)));
  const edges = [0, ...app.hurdles.map(x), 1];
  const landed = lp === null ? -1 : app.hurdles.filter(h => lp >= h).length;
  const [ref, measured] = useWidth<HTMLDivElement>();
  const W = measured || 600, small = W < 420;

  // A fixed scale, so dragging one split moves only its own step; it grows only for a split above 60%.
  const RISE = 72, scale = Math.max(0.6, ...G);
  const steps = G.map((g, k) => {
    // A step is labeled only when its share fits over it with room to spare; the tier's own card has the figures too.
    const px = (edges[k + 1] - edges[k]) * W - 6, pctText = `${share(g)}%`;
    const fits = px >= (small ? 7 * pctText.length + 6 : 8 * pctText.length + 7);
    return {
      g, left: edges[k], width: Math.max(0, edges[k + 1] - edges[k]), reached: f?.tiers[k]?.reached ?? k <= landed,
      name: fits && px >= 38 ? `Tier ${k + 1}` : '', pct: fits ? pctText : '',
    };
  });

  let axis = [{ id: 'zero', r: 0, t: '0%', lp: false }, ...app.hurdles.map((h, k) => ({ id: `h${k}`, r: h, t: rate1(h), lp: false }))];
  if (lp !== null) axis.push({ id: 'lp', r: lp, t: `LP ${irrHead(lp)}`, lp: true });
  axis.sort((a, b) => a.r - b.r || Number(a.lp) - Number(b.lp));
  // Too many hurdles for a narrow screen: drop zero, then the hurdles between the next one and the last, then the
  // cleared ones. Every hurdle keeps its tick.
  const next = Math.max(0, landed);
  const spare = ['zero', ...app.hurdles.map((_, k) => k).filter(k => k > next && k < N - 1).map(k => `h${k}`), ...app.hurdles.map((_, k) => k).filter(k => k < next && k < N - 1).map(k => `h${k}`)];
  for (const id of spare) {
    if (axis.reduce((n, t) => n + labelPx(t.t) + 4, 0) <= W * 0.85) break;
    axis = axis.filter(t => t.id !== id);
  }
  const at = spread(axis.map(t => x(t.r) * W), axis.map(t => labelPx(t.t)), W);
  const move = (fx: number, y = 0) => ({ transform: `translate(${(fx * 100).toFixed(3)}%, ${y.toFixed(1)}px)` });

  const says = lp === null ? 'The LP’s IRR is not defined for these inputs.'
    : `The LP’s IRR is ${irrHead(lp)}${prop === null ? '' : `, against ${irrHead(prop)} for the property`}. ${landed === N
      ? 'It clears every hurdle, so cash reaches the residual split.'
      : `It lands in tier ${landed + 1}, below the ${rate1(app.hurdles[landed])} hurdle.`}`;
  return (
    <div className="pb-4 pt-3">
      <p className="text-[13px] text-[var(--muted)]">GP share of each dollar, as the LP’s IRR climbs</p>
      <div ref={ref} role="img" className="relative mt-3"
        aria-label={`GP share of each dollar by tier: ${G.map((g, k) => `tier ${k + 1}, ${share(g)}%`).join('; ')}. ${says}`}>
        <div aria-hidden className="relative" style={{ height: RISE + 36 }}>
          <div className="absolute inset-x-0 bottom-0" style={{ height: RISE }}>
            {steps.map((t, k) => (
              <FlipBar key={k} left={t.left} width={t.width}>
                <div className={css.step} style={{ transform: `scaleY(${(t.g / scale).toFixed(4)})`, opacity: t.reached ? 1 : 0.3 }} />
              </FlipBar>
            ))}
          </div>
          {steps.map((t, k) => (
            <div key={k} className={css.marker} style={move(t.left, -(t.g / scale) * RISE - 5)}>
              <div className="absolute bottom-0 left-0 whitespace-nowrap">
                {t.name && <div className="text-[12px] leading-[16px] text-[var(--muted)]">{t.name}</div>}
                {t.pct && <div className={`${css.serif} ${small ? 'text-[14px]' : 'text-[16px]'} leading-[20px] ${t.reached ? 'text-[var(--gp-ink)]' : 'text-[var(--muted)]'}`}>{t.pct}</div>}
              </div>
            </div>
          ))}
        </div>
        <div aria-hidden className="relative mt-[7px] h-[3px] bg-[var(--rule)]">
          {lp !== null && <FlipBar className={css.segLP} left={Math.min(x(0), x(lp))} width={Math.abs(x(lp) - x(0))} />}
          {(bot < 0 ? [0, ...app.hurdles] : app.hurdles).map((h, k, all) => (
            <span key={k - all.length} className={css.marker} style={move(x(h))}>
              <span className="absolute left-0 top-[-3px] h-[9px] w-px -translate-x-1/2 bg-[var(--muted)]" />
            </span>
          ))}
          {lp !== null && (
            <span className={css.marker} style={move(x(lp))}>
              <span className="absolute left-0 top-[-5px] h-[13px] w-[13px] -translate-x-1/2 rounded-full border-2 border-[var(--lp)] bg-[var(--surface)]" />
            </span>
          )}
        </div>
        <div aria-hidden className="relative mt-[10px] h-[18px] text-[12px] leading-[18px]">
          {axis.map((t, k) => (
            <span key={t.id} className={css.marker} style={move(at[k] / W)}>
              <span className={`absolute left-0 top-0 -translate-x-1/2 whitespace-nowrap ${t.lp ? 'font-semibold text-[var(--lp-ink)]' : 'text-[var(--muted)]'}`}>{t.t}</span>
            </span>
          ))}
        </div>
      </div>
      <p className="mt-3 text-[13px] leading-[1.5]" style={{ textWrap: 'pretty' } as React.CSSProperties}>{says}</p>
    </div>
  );
}

/* ───────────── Live result panel ───────────── */

const NAMES: Record<string, string> = {
  totalEquity: 'total equity', gpCoInvest: 'GP co-invest', hurdles: 'hurdles', promotes: 'promotes', frequency: 'frequency',
  startDate: 'start date', holdPeriods: 'hold', compounding: 'compounding', dateConvention: 'period dates',
  truncateRemaining: 'whole dollar cash', annualCashYield: 'cash yield', saleProceeds: 'sale proceeds', capitalCalls: 'capital calls',
  source: 'cash flow source', imported: 'imported file', events: 'deal events', terms: 'deal terms',
};
const changedNames = (a: PEInputs, b: PEInputs) =>
  Object.keys(NAMES).filter(k => JSON.stringify((a as unknown as Record<string, unknown>)[k]) !== JSON.stringify((b as unknown as Record<string, unknown>)[k])).map(k => NAMES[k]);

function LiveFigure({ label, value, fmt, was, delta, color }: {
  label: string; value: number | null; fmt: (v: number) => string; was: number | null | undefined; delta: (d: number) => string; color?: string;
}) {
  const d = value !== null && was !== null && was !== undefined ? value - was : null;
  const same = d === null || (value !== null && was !== null && was !== undefined && fmt(value) === fmt(was));
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-[var(--rule)] py-2.5 last:border-b-0">
      <span className="text-[12.5px] text-[var(--muted)]">{label}</span>
      <span className="text-right">
        <span className={`${css.serif} text-[20px]`} style={{ color }}>{value === null ? 'n/a' : <Roll value={value} fmt={fmt} />}</span>
        <span className="block text-[11.5px]" style={{ color: same ? 'var(--muted)' : d! > 0 ? 'var(--pos)' : 'var(--neg)', opacity: same ? 0.7 : 1 }}>
          {same ? 'unchanged' : `${delta(d!)}`}
        </span>
      </span>
    </div>
  );
}

interface History { undo: () => void; redo: () => void; canUndo: boolean; canRedo: boolean }

function LivePanel({ model, f, start, scenName, changed, notes, onReset, onSummary, history }: {
  model: Model; f: Facts | null; start: Facts | null; scenName: string; changed: string[]; notes: string[];
  onReset: () => void; onSummary: () => void; history: History;
}) {
  const D = f ? Math.max(f.distributions, 1) : 1;
  const cum: number[] = [];
  f?.rows.reduce((a, t) => { cum.push(a); return a + t.total; }, 0);
  return (
    <aside className={`${css.panel} ${css.live} ${css.riseIn} px-5 py-4`} style={{ ['--i' as string]: 0 }} aria-live="polite">
      <div className="flex items-baseline justify-between">
        <div className={css.label}>Live result</div>
        <span className="flex items-center gap-1.5 text-[11.5px] text-[var(--muted)]"><span className={css.pulse} />{scenName} case</span>
      </div>
      {!f ? (
        <div className="mt-3 text-[13px]">
          <div className={`${css.serif} text-[18px]`}>The model cannot run yet</div>
          <ul className="mt-2 list-disc space-y-1 pl-5" style={{ color: 'var(--neg)' }}>
            {model.validation.errors.map(e => <li key={e}>{e}</li>)}
          </ul>
        </div>
      ) : (
        <>
          <div className="mt-1">
            <LiveFigure label="Total distributions" value={f.distributions} fmt={headMoney} was={start?.distributions} delta={dMoney} />
            <LiveFigure label="LP net IRR" value={f.lpIRR} fmt={irrTable} was={start?.lpIRR} delta={dIrrFine} color="var(--lp-ink)" />
            <LiveFigure label="LP multiple" value={f.lpEMx} fmt={x => mult(x)} was={start?.lpEMx} delta={dMult} color="var(--lp-ink)" />
            <LiveFigure label="GP net IRR" value={f.gpIRR} fmt={irrTable} was={start?.gpIRR} delta={dIrrFine} color="var(--gp-ink)" />
            <LiveFigure label="GP total promote" value={f.promote} fmt={parenMoney} was={start?.promote} delta={dMoney} color="var(--gp-ink)" />
            <LiveFigure label="Property IRR" value={f.propertyIRR} fmt={x => irrHead(x)} was={start?.propertyIRR} delta={dIrr} />
          </div>

          <div className={`${css.label} mt-4`}>Where the cash goes</div>
          <div className="mt-2 space-y-1.5">
            {f.rows.map((t, k) => {
              const claw = t.kind === 'clawback';
              const name = t.kind === 'tier' ? `T${t.k + 1}` : t.kind === 'fees' ? 'Fees' : t.kind === 'lpFirst' ? 'LP 1st' : claw ? 'Claw' : 'GP up';
              const ok = t.kind === 'tier' ? (t.top ? t.reached : t.cleared) : rowVerdict(t, f).ok;
              const word = t.kind === 'tier'
                ? (t.top ? (t.reached ? 'reached' : 'not reached') : t.cleared ? `cleared Y${t.clearedYear}` : 'not cleared')
                : t.kind === 'fees' ? 'paid' : claw ? (t.reached ? 'paid' : 'not needed') : t.cleared ? (t.clearedYear ? `met Y${t.clearedYear}` : 'met') : 'not met';
              return (
                <div key={t.key} className="grid grid-cols-[40px_minmax(0,1fr)_84px] items-center gap-2 text-[11.5px]">
                  <span className="text-[var(--muted)]">{name}</span>
                  <div className="relative h-[10px]">
                    <div className="absolute inset-x-0 top-1/2 h-px bg-[var(--rule)]" />
                    {t.lp > 0 && <FlipBar className={css.segLP} left={(claw ? cum[k] - t.lp : cum[k]) / D} width={t.lp / D} />}
                    {t.gp > 0 && <FlipBar className={css.segGP} left={(cum[k] + t.lp) / D} width={t.gp / D} />}
                  </div>
                  <span className="text-right" style={{ color: ok ? 'var(--ink)' : 'var(--muted)' }}>{word}</span>
                </div>
              );
            })}
          </div>
          {notes.length > 0 && (
            <>
              <div className={`${css.label} mt-4`}>What this case does</div>
              <ul className="mt-1.5 space-y-1.5 text-[12px] leading-[17px]">
                {notes.map(n => <li key={n} className={`${css.riseIn} border-l-2 border-[var(--gp)] pl-2.5`}>{n}</li>)}
              </ul>
            </>
          )}
          {model.validation.warnings.length > 0 && (
            <div className="mt-3 space-y-0.5 text-[11.5px]" style={{ color: 'var(--neg)' }}>
              {model.validation.warnings.map(w => <div key={w}>{w}</div>)}
            </div>
          )}
        </>
      )}

      <div className="mt-4 border-t border-[var(--rule)] pt-3 text-[12px] text-[var(--muted)]">
        {changed.length === 0 ? 'No inputs changed from the starting values.' : `Changed: ${changed.join(', ')}.`}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button className={css.btnGhost} onClick={history.undo} disabled={!history.canUndo} title="Undo (Ctrl+Z)">Undo</button>
        <button className={css.btnGhost} onClick={history.redo} disabled={!history.canRedo} title="Redo (Ctrl+Shift+Z)">Redo</button>
        <button className={css.btnGhost} onClick={onReset} disabled={changed.length === 0}>Reset</button>
        <button className={`${css.btnGold} ml-auto`} onClick={onSummary}>View summary</button>
      </div>
    </aside>
  );
}

/* ───────────── The tab ───────────── */

export function AssumptionsTab({ app, setApp, model, f, startApp, scenName, onReset, onSummary, history }: {
  app: PEInputs; setApp: SetApp; model: Model; f: Facts | null; startApp: PEInputs; scenName: string;
  onReset: () => void; onSummary: () => void; history: History;
}) {
  const [paste, setPaste] = useState('');
  const [msg, setMsg] = useState<{ errors: string[]; warnings: string[]; ok?: string } | null>(null);
  const startF = useMemo(() => run(startApp), [startApp]);
  const lazyApp = useDeferredValue(app);
  const lazyF = useDeferredValue(f);
  const [solveVar, setSolveVar] = useState<SolveVar>('sale');
  const [lpTarget, setLpTarget] = useState(0.15);
  const solves = useSolves(lazyApp, solveVar, lpTarget);
  const solvedMarks = (v: SolveVar): Mark[] | undefined => {
    if (v !== solveVar || !solves.results || solves.stale) return undefined;
    return solves.targets.flatMap((t, k) => { const r = solves.results![k]; return r?.kind === 'value' ? [{ x: r.x, label: t.short }] : []; });
  };
  const notes = useMemo(() => caseNotes(model, f, app), [model, f, app]);
  const impacts = useImpacts(app, f);
  const changed = changedNames(startApp, app);

  const N = app.hurdles.length;
  const { G, L } = splits(app.gpCoInvest, app.promotes);
  const p = PERIODS_PER_YEAR[app.frequency];
  const unit = p === 12 ? 'months' : p === 4 ? 'quarters' : 'years';
  const gen = app.source === 'generator';
  const importedRows = app.source === 'import' && app.imported ? app.imported.cashFlows.length - 1 : null;
  const set = <K extends keyof PEInputs>(k: K, v: PEInputs[K]) => setApp(a => ({ ...a, [k]: v }));
  const setCount = (n: number) => setApp(a => {
    const hurdles = a.hurdles.slice(0, n), promotes = a.promotes.slice(0, n + 1);
    while (hurdles.length < n) hurdles.push(Math.min(0.3, +(hurdles[hurdles.length - 1] + 0.02).toFixed(4)));
    while (promotes.length < n + 1) promotes.push(Math.min(0.99, +(promotes[promotes.length - 1] + 0.1).toFixed(4)));
    return { ...a, hurdles, promotes };
  }, true);
  const loadText = (text: string, name: string) => {
    const r = parseCashFlowText(text);
    if (r.errors.length) { setMsg({ errors: r.errors, warnings: r.warnings }); return; }
    setMsg({ errors: [], warnings: r.warnings, ok: `Loaded ${name}: ${r.cashFlows.length} periods.` });
    setApp(a => ({ ...a, source: 'import', imported: { cashFlows: r.cashFlows, dates: r.dates, name }, holdPeriods: r.holdDefault }), true);
  };
  const template = () => {
    const cf = model.inputs.cashFlows;
    const blob = new Blob([toImportCsv(cf, buildDates(model.inputs.dates[0], cf.length, p, app.dateConvention))], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'cash-flow-template.csv'; a.click();
    URL.revokeObjectURL(a.href);
  };
  const exit = model.inputs.dates[Math.min(app.holdPeriods, model.inputs.dates.length - 1)];
  const st = startApp;
  const sameShape = st.hurdles.length === N;

  return (
    <>
    <LazyCases app={lazyApp} setApp={setApp} />
    <div className="mt-6 grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_370px]">
      <div className="order-2 space-y-6 lg:order-1">
        <Card n={1} title="Deal terms" sub={termsSub(app.terms)}>
          <DealTermsPanel app={app} setApp={setApp} f={f} />
        </Card>

        <Card n={2} title="Capital" sub={gen ? `${headMoney(app.totalEquity)} at closing` : 'From the imported cash flow'}>
          {gen && (
            <NumField id="as-eq" label="Total equity" kind="money" value={app.totalEquity} min={1} max={1e12} was={st.totalEquity}
              slider={{ min: 1e6, max: Math.max(5e7, app.totalEquity * 2), step: 1e5 }} onChange={v => set('totalEquity', v)} impact={impacts.totalEquity} />
          )}
          <NumField id="as-co" label="GP co-invest" kind="pct" value={app.gpCoInvest} min={0} max={0.99} was={st.gpCoInvest}
            slider={{ min: 0, max: 0.25, step: 0.0025 }} onChange={v => set('gpCoInvest', v)} impact={impacts.gpCoInvest} />
          {f && <EquitySplit equity={f.equity} gpCo={app.gpCoInvest} />}
          {gen && (
            <div className="border-t border-[var(--rule)] py-3">
              <div className="flex items-center justify-between text-[13.5px]">
                <span>Capital calls after closing</span>
                <button className={css.btnGhost}
                  onClick={() => setApp(a => ({ ...a, capitalCalls: [...a.capitalCalls, { period: Math.min(p, a.holdPeriods), amount: Math.round(a.totalEquity * 0.1) }] }), true)}>
                  Add capital call
                </button>
              </div>
              {app.capitalCalls.length === 0 && <div className="text-[12px] text-[var(--muted)]">None. Equity is funded at closing.</div>}
              {app.capitalCalls.map((c, k) => (
                <div key={`${k}-${c.period}-${c.amount}`} className={`${css.riseIn} mt-2 flex flex-wrap items-center gap-2 text-[12.5px]`}>
                  <span className="text-[var(--muted)]">Call {k + 1} in period</span>
                  <input aria-label={`Capital call ${k + 1} period`} className={`${css.field} w-[70px]`} defaultValue={c.period}
                    onBlur={e => { const v = Math.round(+e.target.value); if (v >= 1 && v <= app.holdPeriods) setApp(a => ({ ...a, capitalCalls: a.capitalCalls.map((x, j) => (j === k ? { ...x, period: v } : x)) })); else e.target.value = String(c.period); }} />
                  <span className="text-[var(--muted)]">$</span>
                  <input aria-label={`Capital call ${k + 1} amount`} className={`${css.field} w-[130px]`} defaultValue={Math.round(c.amount).toLocaleString('en-US')}
                    onBlur={e => { const v = Number(e.target.value.replace(/[$,\s]/g, '')); if (v > 0) setApp(a => ({ ...a, capitalCalls: a.capitalCalls.map((x, j) => (j === k ? { ...x, amount: v } : x)) })); else e.target.value = Math.round(c.amount).toLocaleString('en-US'); }} />
                  <span className="text-[var(--muted)]">{shortUTC(model.inputs.dates[Math.min(c.period, model.inputs.dates.length - 1)])}</span>
                  <button className={css.btnGhost} onClick={() => setApp(a => ({ ...a, capitalCalls: a.capitalCalls.filter((_, j) => j !== k) }), true)}>Remove</button>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card n={3} title="Cash flow" sub={gen ? 'Generated from yield and sale' : app.imported?.name ?? 'Import a file'}>
          <div className="py-2">
            <Seg label="Cash flow source" value={app.source} onChange={v => set('source', v)}
              options={[{ v: 'generator', label: 'Generator' }, { v: 'import', label: 'Import' }]} />
          </div>
          {gen ? (
            <>
              <NumField id="as-yield" label="Annual cash yield" kind="pct" value={app.annualCashYield} min={0} max={1} was={st.annualCashYield}
                slider={{ min: 0, max: 0.15, step: 0.0025 }} onChange={v => set('annualCashYield', v)} impact={impacts.annualCashYield} marks={solvedMarks('yield')}
                hint={`${fullMoney(app.totalEquity * app.annualCashYield / p)} per ${unit.slice(0, -1)} on initial equity`} />
              <NumField id="as-sale" label="Sale proceeds, net to equity" kind="money" value={app.saleProceeds} min={0} max={1e13} was={st.saleProceeds}
                slider={{ min: 0, max: Math.max(3 * app.totalEquity, app.saleProceeds), step: 1e5 }} onChange={v => set('saleProceeds', v)} impact={impacts.saleProceeds}
                marks={solvedMarks('sale')}
                hint={app.totalEquity > 0 ? `${(app.saleProceeds / app.totalEquity).toFixed(2)}x initial equity` : undefined} />
              <EventsBlock app={app} setApp={setApp} st={st} p={p} unit={unit} dates={model.inputs.dates} />
            </>
          ) : (
            <div className="space-y-2 py-2 text-[12.5px]">
              <p className="text-[var(--muted)]">Columns: period, date (optional, YYYY-MM-DD), levered_btcf. Negative values are capital in. Rows pasted from the Excel Cashflow tab also work.</p>
              <div className="flex flex-wrap gap-2">
                <label className={`${css.btn} cursor-pointer`}>
                  Choose file
                  <input type="file" accept=".csv,.txt,text/csv" className="sr-only"
                    onChange={async e => { const file = e.target.files?.[0]; if (file) loadText(await file.text(), file.name); e.target.value = ''; }} />
                </label>
                <button className={css.btnGhost} onClick={template}>Download template</button>
              </div>
              <textarea aria-label="Paste cash flow" value={paste} onChange={e => setPaste(e.target.value)} rows={4}
                placeholder={'period,date,levered_btcf'} className={`${css.field} !h-auto w-full py-2 !text-left`} />
              <button className={css.btn} onClick={() => loadText(paste, 'pasted cash flow')}>Load paste</button>
              {app.imported && <div>Using {app.imported.name}: {app.imported.cashFlows.length} periods{app.imported.dates ? ', dates from file' : ''}.</div>}
              {msg?.ok && <div style={{ color: 'var(--pos)' }}>{msg.ok}</div>}
              {msg?.errors.map(e => <div key={e} style={{ color: 'var(--neg)' }}>{e}</div>)}
              {msg?.warnings.map(w => <div key={w} className="text-[var(--muted)]">{w}</div>)}
            </div>
          )}
          {model.results || model.inputs.cashFlows.every(Number.isFinite) ? <CashPreview model={model} /> : null}
        </Card>

        <Card n={4} title="Timing" sub={exit ? `Exit ${shortUTC(exit)}` : undefined}>
          <NumField id="as-hold" label={`Hold (${unit})`} kind="int" value={app.holdPeriods} min={1} max={importedRows ?? 600} was={st.holdPeriods}
            slider={{ min: 1, max: importedRows ?? (p === 12 ? 120 : p === 4 ? 40 : 10), step: 1 }} onChange={v => set('holdPeriods', v)} impact={impacts.holdPeriods}
            hint={`${(app.holdPeriods / p).toFixed(p === 1 ? 0 : 2)} years${app.holdPeriods > 120 && p === 12 ? ', beyond Excel parity (120 months)' : ''}`} />
          <div className="flex flex-wrap items-center justify-between gap-2 py-3 text-[13.5px]">
            <label htmlFor="as-start">Start date (period 0)</label>
            <input id="as-start" type="date" className={css.field} value={app.startDate}
              disabled={!!(app.source === 'import' && app.imported?.dates)} onChange={e => set('startDate', e.target.value)} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 py-3 text-[13.5px]">
            <span>Frequency{app.frequency !== 'monthly' && <Unverified />}</span>
            <Seg label="Frequency" value={app.frequency} onChange={(v: Frequency) => set('frequency', v)}
              options={[{ v: 'monthly', label: 'Monthly' }, { v: 'quarterly', label: 'Quarterly' }, { v: 'annual', label: 'Annual' }]} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 py-3 text-[13.5px]">
            <span>Compounding{app.compounding !== 'effective' && <Unverified />}</span>
            <Seg label="Compounding" value={app.compounding} onChange={v => set('compounding', v)}
              options={[{ v: 'effective', label: 'Effective (Excel)' }, { v: 'simple', label: 'Simple' }]} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 py-3 text-[13.5px]">
            <span>Period dates{app.dateConvention !== 'excelStub' && <Unverified />}</span>
            <Seg label="Date convention" value={app.dateConvention} onChange={v => set('dateConvention', v)}
              options={[{ v: 'excelStub', label: 'Excel stub' }, { v: 'periodEnd', label: 'Period end' }]} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 py-3 text-[13.5px]">
            <span>Whole dollar cash between tiers{!app.truncateRemaining && <Unverified />}</span>
            <Seg label="Whole dollar cash between tiers" value={app.truncateRemaining ? 'on' : 'off'} onChange={v => set('truncateRemaining', v === 'on')}
              options={[{ v: 'on', label: 'On (Excel)' }, { v: 'off', label: 'Off' }]} />
          </div>
        </Card>

        <Card n={5} title="Hurdles and promote" sub={`${N} hurdle${N > 1 ? 's' : ''}, ${N + 1} tiers`}>
          <HurdleLadder app={app} f={f} />
          <details className={`${css.disclose} border-t border-[var(--rule)]`}>
            <summary className="cursor-pointer py-3 text-[13.5px]">Common structures</summary>
            <LazyStructures app={lazyApp} setApp={setApp} />
          </details>
          <div className="flex items-center justify-between border-t border-[var(--rule)] py-3 text-[13.5px]">
            <span>Number of hurdles</span>
            <span className="inline-flex items-center gap-2">
              <button className={css.btn} aria-label="Fewer hurdles" disabled={N <= 1} onClick={() => setCount(N - 1)}>−</button>
              <span className="w-4 text-center" aria-live="polite">{N}</span>
              <button className={css.btn} aria-label="More hurdles" disabled={N >= 6} onClick={() => setCount(N + 1)}>+</button>
            </span>
          </div>
          {app.promotes.map((pr, k) => {
            const t = f?.tiers[k];
            return (
              <div key={k} className={`${css.riseIn} border-t border-[var(--rule)] pt-3`}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className={`${css.serif} text-[17px]`}>Tier {k + 1}{k === N ? ', residual' : ''}</span>
                  <span className="text-[12px] text-[var(--muted)]">
                    {t ? (t.top ? (t.reached ? `reached, ${headMoney(t.total)}` : 'not reached') : t.cleared ? `cleared in year ${t.clearedYear}, ${headMoney(t.total)}` : t.reached ? `partly paid, ${headMoney(t.total)}` : 'no cash') : ''}
                  </span>
                </div>
                <div className={`${css.splitTrack} mt-2 h-2`}>
                  <FlipBar className={css.segLP} left={0} width={L[k]} />
                  <FlipBar className={css.segGP} left={L[k]} width={G[k]} />
                </div>
                <div className="mt-1 flex justify-between text-[11.5px]">
                  <span className="text-[var(--lp-ink)]">LP {share(L[k])}%</span>
                  <span className="text-[var(--gp-ink)]">GP {share(G[k])}%</span>
                </div>
                <div className="grid grid-cols-1 gap-x-8 md:grid-cols-2">
                  {k < N ? (
                    <NumField id={`as-h${k}`} label="IRR hurdle" kind="pct" value={app.hurdles[k]} min={0} max={0.5}
                      was={sameShape ? st.hurdles[k] : undefined} slider={{ min: 0, max: 0.3, step: 0.0025 }} impact={impacts[`h${k}`]}
                      onChange={v => setApp(a => ({ ...a, hurdles: a.hurdles.map((h, j) => (j === k ? v : h)) }))} />
                  ) : (
                    <div className="py-3 text-[12.5px] text-[var(--muted)]">No ceiling: everything above {rate1(app.hurdles[N - 1])} is split here.</div>
                  )}
                  {app.terms.splitMode ? (
                    <NumField id={`as-g${k}`} label="GP split" kind="pct" value={app.terms.gpSplits[k]} min={0} max={0.99}
                      slider={{ min: 0, max: 0.8, step: 0.0025 }}
                      hint={app.terms.gpSplits[k] < app.gpCoInvest
                        ? <span style={{ color: 'var(--neg)' }}>Below the GP&apos;s {rate(app.gpCoInvest)} co-invest share. The GP always gets at least its co-invest share, so the split must be {rate(app.gpCoInvest)} or more.</span>
                        : `LP ${share(1 - app.terms.gpSplits[k])} / GP ${share(app.terms.gpSplits[k])}, a ${rate(promoteFromSplit(app.terms.gpSplits[k], app.gpCoInvest), 2)} promote`}
                      onChange={v => setApp(a => { const e = effective(a); return { ...a, terms: { ...e.terms, gpSplits: e.terms.gpSplits.map((x, j) => (j === k ? v : x)) } }; })} />
                  ) : (
                    <NumField id={`as-p${k}`} label="GP promote" kind="pct" value={pr} min={0} max={0.99}
                      was={sameShape ? st.promotes[k] : undefined} slider={{ min: 0, max: 0.8, step: 0.0025 }} impact={impacts[`p${k}`]}
                      onChange={v => setApp(a => ({ ...a, promotes: a.promotes.map((x, j) => (j === k ? v : x)) }))} />
                  )}
                </div>
              </div>
            );
          })}
        </Card>

        <Card n={6} title="Solve for" sub="What it takes to reach each target">
          <SolveCard app={lazyApp} setApp={setApp} v={solveVar} setV={setSolveVar} lpTarget={lpTarget} setLpTarget={setLpTarget} solves={solves} />
        </Card>

        <Card n={7} title="What moves the result" sub="One input at a time">
          <LazyDrivers app={lazyApp} f={lazyF} />
        </Card>
        <p className="text-[12px] text-[var(--muted)]">
          Impact lines, cases, solves and drivers all rerun the full waterfall. Nothing is estimated. Options marked Not Excel verified are off by default.
          Arrow keys step a field; Ctrl+Z undoes a change.
        </p>
      </div>

      <div className="order-1 lg:order-2 lg:sticky lg:top-[64px]">
        <LivePanel model={model} f={f} start={startF} scenName={scenName} changed={changed} notes={notes}
          onReset={onReset} onSummary={onSummary} history={history} />
      </div>
    </div>
    </>
  );
}

/* ───────────── Deal events (optional, off by default) ───────────── */

function EventsBlock({ app, setApp, st, p, unit, dates }: {
  app: PEInputs; setApp: SetApp; st: PEInputs; p: number; unit: string; dates: Date[];
}) {
  const e = app.events;
  const setE = (patch: Partial<DealEvents>, record = false) => setApp(a => ({ ...a, events: { ...a.events, ...patch } }), record);
  const setRefi = (k: number, patch: { period?: number; amount?: number }) =>
    setApp(a => ({ ...a, events: { ...a.events, refis: a.events.refis.map((r, j) => (j === k ? { ...r, ...patch } : r)) } }), true);
  return (
    <div className="border-t border-[var(--rule)] py-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[13.5px]">
        <span>Deal events<span className="ml-2 text-[11px] text-[var(--muted)]">beyond the spec generator</span></span>
        <Seg label="Deal events" value={e.on ? 'on' : 'off'} onChange={v => setE({ on: v === 'on' }, true)}
          options={[{ v: 'off', label: 'Off' }, { v: 'on', label: 'On' }]} />
      </div>
      {!e.on ? (
        <p className="mt-1 text-[12px] text-[var(--muted)]">
          Off by default. Turn on to add cash yield growth, a lease up period, or one time distributions such as a refinance. The waterfall itself does not change.
        </p>
      ) : (
        <div className={css.riseIn}>
          <NumField id="as-growth" label="Cash yield growth per year" kind="pct" value={e.growth} min={-0.5} max={0.5} was={st.events.growth}
            slider={{ min: -0.05, max: 0.1, step: 0.0025 }} onChange={v => setE({ growth: v })}
            hint="Steps up once a year, starting in year 2." />
          <NumField id="as-lease" label={`Lease up (${unit})`} kind="int" value={e.leaseUpPeriods} min={0} max={Math.max(0, app.holdPeriods)} was={st.events.leaseUpPeriods}
            slider={{ min: 0, max: Math.max(1, Math.min(app.holdPeriods, 3 * p)), step: 1 }} onChange={v => setE({ leaseUpPeriods: v })}
            hint={e.leaseUpPeriods > 0 ? `The first ${e.leaseUpPeriods} ${unit} pay part of the yield.` : 'None. The full yield is paid from period 1.'} />
          {e.leaseUpPeriods > 0 && (
            <NumField id="as-leasepct" label="Share of yield paid during lease up" kind="pct" value={e.leaseUpPct} min={0} max={1} was={st.events.leaseUpPct}
              slider={{ min: 0, max: 1, step: 0.05 }} onChange={v => setE({ leaseUpPct: v })} />
          )}
          <div className="py-3">
            <div className="flex items-center justify-between text-[13.5px]">
              <span>One time distributions</span>
              <button className={css.btnGhost}
                onClick={() => setE({ refis: [...e.refis, { period: Math.max(1, Math.min(3 * p, app.holdPeriods - 1)), amount: Math.round(app.totalEquity * 0.25) }] }, true)}>
                Add distribution
              </button>
            </div>
            {e.refis.length === 0 && <div className="text-[12px] text-[var(--muted)]">None. Use this for a cash out refinance or a partial sale.</div>}
            {e.refis.map((r, k) => (
              <div key={`${k}-${r.period}-${r.amount}`} className={`${css.riseIn} mt-2 flex flex-wrap items-center gap-2 text-[12.5px]`}>
                <span className="text-[var(--muted)]">Distribution {k + 1} in period</span>
                <input aria-label={`Distribution ${k + 1} period`} className={`${css.field} w-[70px]`} defaultValue={r.period}
                  onBlur={ev => { const v = Math.round(+ev.target.value); if (v >= 1 && v <= app.holdPeriods) setRefi(k, { period: v }); else ev.target.value = String(r.period); }} />
                <span className="text-[var(--muted)]">$</span>
                <input aria-label={`Distribution ${k + 1} amount`} className={`${css.field} w-[130px]`} defaultValue={Math.round(r.amount).toLocaleString('en-US')}
                  onBlur={ev => { const v = Number(ev.target.value.replace(/[$,\s]/g, '')); if (v > 0) setRefi(k, { amount: v }); else ev.target.value = Math.round(r.amount).toLocaleString('en-US'); }} />
                <span className="text-[var(--muted)]">
                  {r.period <= app.holdPeriods ? shortUTC(dates[Math.min(r.period, dates.length - 1)]) : 'after the exit, so not paid'}
                </span>
                <button className={css.btnGhost} onClick={() => setApp(a => ({ ...a, events: { ...a.events, refis: a.events.refis.filter((_, j) => j !== k) } }), true)}>Remove</button>
              </div>
            ))}
          </div>
          <p className="text-[12px] text-[var(--muted)]">
            With events on, the cash flow below is the generator&apos;s plus these events. It runs through the waterfall exactly as an imported file would.
          </p>
        </div>
      )}
    </div>
  );
}

/* ───────────── Deal terms (each off by default) ───────────── */

function termsSub(t: Terms): string {
  const n = [t.test !== 'irr', t.lpFirst, t.clawback, t.splitMode, t.fundCatchUp, t.fees].filter(Boolean).length;
  return n === 0 ? 'All off, as in the Excel model' : `${n} on`;
}

type TermId = 'multiple' | 'lpFirst' | 'clawback' | 'splits' | 'fund' | 'fees';

/** The same deal with one term switched off. */
function withoutTerm(a: PEInputs, id: TermId): PEInputs {
  const t = a.terms;
  const off: Partial<Terms> = id === 'multiple' ? { test: 'irr' } : id === 'lpFirst' ? { lpFirst: false } : id === 'clawback' ? { clawback: false }
    : id === 'fund' ? { fundCatchUp: false } : id === 'fees' ? { fees: false } : {};
  return { ...a, terms: { ...t, ...off } };
}

/** A real switch: a button with role="switch", Space or Enter toggles it. */
function Switch({ id, on, onChange, label }: { id: string; on: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <button id={id} type="button" role="switch" aria-checked={on} aria-label={label} className={css.switch} onClick={() => onChange(!on)}>
      <span className={css.switchKnob} aria-hidden />
    </button>
  );
}

const signed = (d: number) => (Math.abs(d) < 0.5 ? 'no change' : d > 0 ? `+${headMoney(d)}` : `(${headMoney(-d)})`);

function DealTermsPanel({ app, setApp, f }: { app: PEInputs; setApp: SetApp; f: Facts | null }) {
  const t = app.terms, N = app.hurdles.length;
  const setT = (patch: Partial<Terms>, record = false) => setApp(a => ({ ...a, terms: { ...effective(a).terms, ...patch } }), record);
  // Each switch that is on: the deal rerun with it off, for its effect in dollars.
  const on: TermId[] = [];
  if (t.test !== 'irr') on.push('multiple');
  if (t.lpFirst) on.push('lpFirst');
  if (t.clawback) on.push('clawback');
  if (t.fundCatchUp) on.push('fund');
  if (t.fees) on.push('fees');
  const { results, stale } = useIdleTasks(JSON.stringify(app), () => on.map(id => once(() => ({ id, g: run(withoutTerm(app, id)) }))), 200);
  const effect = (id: TermId) => {
    const r = results?.find(x => x.id === id);
    if (!f) return null;
    if (!r) return <div className="mt-1 text-[11.5px] text-[var(--muted)]">Computing the effect</div>;
    if (!r.g) return null;
    const dl = f.lpDist - r.g.lpDist, dg = f.gpDist - r.g.gpDist;
    const tone = (d: number) => (Math.abs(d) < 0.5 ? 'var(--muted)' : d > 0 ? 'var(--pos)' : 'var(--neg)');
    return (
      <div className="mt-1 text-[11.5px] text-[var(--muted)]" style={{ opacity: stale ? 0.5 : 1, transition: 'opacity 200ms ease-out' }}
        title="Full engine rerun of this deal with this term off">
        Effect against this term off: <span style={{ color: tone(dl) }}>LP {signed(dl)}</span>, <span style={{ color: tone(dg) }}>GP {signed(dg)}</span>
      </div>
    );
  };
  const row = (id: TermId, title: string, desc: string, isOn: boolean, toggle: (v: boolean) => void, body: React.ReactNode) => (
    <div className="border-t border-[var(--rule)] py-3 first:border-t-0">
      <div className="flex items-start justify-between gap-4">
        <div>
          <label htmlFor={`term-${id}`} className="text-[13.5px]">{title}</label>
          <div className="mt-0.5 text-[12px] leading-[17px] text-[var(--muted)]">{desc}</div>
        </div>
        <Switch id={`term-${id}`} on={isOn} onChange={toggle} label={title} />
      </div>
      {isOn && (
        <div className={css.riseIn}>
          {body}
          {id !== 'splits' && effect(id)}
        </div>
      )}
    </div>
  );
  const next = app.promotes[t.fundAfter + 1] ?? 0;
  return (
    <div>
      <p className="pb-2 text-[12px] text-[var(--muted)]">
        Real world terms beyond the Excel model. Each is off by default. With any term that changes the math on, the header notes that the settings differ from the Excel model. Undo with Ctrl+Z.
      </p>
      {row('multiple', 'Multiple lookback', 'Each step can also require a minimum LP equity multiple: LP distributions to date over LP contributions to date.',
        t.test !== 'irr', v => setT({ test: v ? 'irrMultiple' : 'irr', multiples: t.multiples.length ? t.multiples : DEFAULT_MULTIPLES.slice(0, N) }, true),
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 py-3 text-[13.5px]">
            <span>Hurdle test</span>
            <Seg label="Hurdle test" value={t.test} onChange={(v: HurdleTest) => setT({ test: v }, true)}
              options={[{ v: 'irrMultiple', label: 'IRR and multiple' }, { v: 'multiple', label: 'Multiple only' }]} />
          </div>
          <div className="text-[12px] text-[var(--muted)]">
            {t.test === 'multiple' ? 'Each step clears at its multiple alone; the IRR hurdles are shown but not tested.' : 'Each step clears only when both the IRR hurdle and the multiple are met: the stricter test wins.'}
          </div>
          <div className="grid grid-cols-1 gap-x-8 md:grid-cols-2">
            {app.hurdles.map((h, k) => (
              <NumField key={k} id={`as-m${k}`} label={`Step ${k + 1} multiple${t.test === 'multiple' ? '' : ` (with ${rate1(h)})`}`} kind="mult"
                value={t.multiples[k]} min={1} max={10} slider={{ min: 1, max: 3, step: 0.05 }}
                onChange={v => setT({ multiples: t.multiples.map((x, j) => (j === k ? v : x)) })} />
            ))}
          </div>
        </>)}
      {row('lpFirst', 'LP first, then GP catch-up', 'The LP takes 100% of the cash, the GP\'s co-invest share included, until it earns a required IRR. Then the GP catches up; then the tiers continue from wherever the LP stands.',
        t.lpFirst, v => setT({ lpFirst: v }, true),
        <>
          <NumField id="as-lpf" label="LP required IRR" kind="pct" value={t.lpFirstRate} min={0} max={0.5} slider={{ min: 0, max: 0.2, step: 0.0025 }}
            hint={t.lpFirstRate === app.hurdles[0] ? 'Equal to the first hurdle, so tier 1 has nothing left to pay.' : `The first hurdle is ${rate1(app.hurdles[0])}.`}
            onChange={v => setT({ lpFirstRate: v })} />
          <div className="flex flex-wrap items-center justify-between gap-2 py-3 text-[13.5px]">
            <span>Then the GP catches up</span>
            <Seg label="GP catch-up" value={t.gpCatchUp} onChange={(v: CatchUpMode) => setT({ gpCatchUp: v }, true)}
              options={[{ v: 'capitalReturn', label: 'Capital plus return' }, { v: 'capital', label: 'Capital only' }, { v: 'none', label: 'Nothing' }]} />
          </div>
          <div className="text-[12px] text-[var(--muted)]">Promote the GP would have earned in steps the LP skips is not caught up, unless the fund style catch-up is also on.</div>
        </>)}
      {row('fund', 'Fund style GP catch-up', 'After the LP\'s pref, the GP takes a set share of the cash until its promote equals the next step\'s promote share of the profit so far. Then the normal splits.',
        t.fundCatchUp, v => setT({ fundCatchUp: v }, true),
        <>
          {N > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-2 py-3 text-[13.5px]">
              <span>Starts after</span>
              <Seg label="Catch-up starts after" value={String(t.fundAfter)} onChange={v => setT({ fundAfter: Number(v) }, true)}
                options={app.hurdles.slice(0, N).map((h, k) => ({ v: String(k), label: `Hurdle ${k + 1}, ${rate1(h)}` }))} />
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 py-3 text-[13.5px]">
            <span>GP share during the catch-up</span>
            <Seg label="GP share during the catch-up" value={t.fundShare === 1 ? 'full' : t.fundShare === 0.5 ? 'half' : 'other'}
              onChange={v => setT({ fundShare: v === 'half' ? 0.5 : 1 }, true)}
              options={[{ v: 'full', label: '100%, full' }, { v: 'half', label: '50%, partial' }]} />
          </div>
          <NumField id="as-fq" label="Target: GP promote as a share of profit" kind="pct" value={t.fundTarget ?? next} min={0} max={0.99}
            slider={{ min: 0, max: 0.5, step: 0.0025 }} hint={t.fundTarget === null ? `The next step's promote, ${rate(next)}.` : undefined}
            onChange={v => setT({ fundTarget: Math.abs(v - next) < 1e-12 ? null : v })} />
        </>)}
      {row('clawback', 'IRR lookback with clawback', 'At the final distribution, if the LP ends short of a hurdle while the GP holds promote from the steps above it, the GP returns enough promote to cover the shortfall, capped at that promote.',
        t.clawback, v => setT({ clawback: v }, true),
        <>
          <NumField id="as-tax" label="Net of an assumed GP tax rate" kind="pct" value={t.clawbackTax} min={0} max={0.6} slider={{ min: 0, max: 0.5, step: 0.0025 }}
            onChange={v => setT({ clawbackTax: v })} />
          <div className="text-[12px] text-[var(--muted)]">
            This only changes the result when promote is paid before the sale and the partners put in more capital afterward, for example a refinance followed by a capital call. Promote paid at the sale already waits for the hurdles.
          </div>
        </>)}
      {row('fees', 'Sponsor fees', 'Fees are GP cash. The LP\'s returns are net of them; the property IRR is before them.',
        t.fees, v => setT({ fees: v }, true),
        <div className="grid grid-cols-1 gap-x-8 md:grid-cols-3">
          <NumField id="as-acq" label="Acquisition" kind="pct" value={t.acqFee} min={0} max={0.1}
            hint="Of total equity, at closing. The partners fund it pro rata on top of the equity." onChange={v => setT({ acqFee: v })} />
          <NumField id="as-am" label="Asset management a year" kind="pct" value={t.amFee} min={0} max={0.05}
            hint="Of contributed equity, from operating cash before the waterfall. Any unpaid amount carries forward." onChange={v => setT({ amFee: v })} />
          <NumField id="as-disp" label="Disposition" kind="pct" value={t.dispFee} min={0} max={0.1}
            hint={app.source === 'generator' ? 'Of the sale price, at the sale.' : 'Of the sale price. An imported cash flow has no sale price, so this is not charged.'} onChange={v => setT({ dispFee: v })} />
        </div>)}
      {row('splits', 'Type GP splits instead of promotes', 'Enter each tier as the term sheet states it, for example 80 / 20 above 8%. Each split converts exactly to a promote: (GP split − co-invest) ÷ (1 − co-invest). No new math.',
        t.splitMode,
        v => setApp(a => {
          const e = effective(a);
          return v
            ? { ...a, terms: { ...e.terms, splitMode: true, gpSplits: a.promotes.map(p => splitFromPromote(p, a.gpCoInvest)) } }
            : { ...a, promotes: e.promotes, terms: { ...e.terms, splitMode: false } };
        }, true),
        <div className="pt-2 text-[12px] text-[var(--muted)]">The GP split fields are in Hurdles and promote, below.</div>)}
    </div>
  );
}
