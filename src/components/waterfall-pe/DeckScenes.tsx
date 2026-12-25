'use client';
// The slides of the presentation deck. Each reads one engine run (the plan, or a what-if rerun) and builds on each click.
// Motion is transform and opacity only, smooth ease out. Figures fade in at their engine value and crossfade when it
// changes; they never count, so no number the engine did not produce is ever on screen.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { Model } from '@/lib/waterfall/model.ts';
import type { Facts, TierFact } from './facts';
import type { PEInputs } from './events';
import type { Solve } from './idle';
import { FACTORS } from './Sensitivity';
import type { Cell } from './Sensitivity';
import { termsOf } from './Headline';
import type { AuditKey } from './Headline';
import { FlipBar } from './Motion';
import { Fade } from './Fade';
import { Schedule } from './Schedule';
import { Methodology } from './Methodology';
import * as S from './story';
import { dIrr, dMoney, fullMoney, headMoney, irrHead, parenMoney, mult, rate1, share, shortUTC } from './format';
import css from './sky.module.css';
import dk from './skydeck.module.css';

/** Dollars with a negative in parentheses: a clawback takes cash from the GP. */
const paren = (v: number) => (v < -0.5 ? `(${headMoney(-v)})` : headMoney(v));

export interface GridData { sales: number[]; holds: (number | null)[]; cells: (Cell | null)[][] }
export interface LadderItem { id: string; label: string; res: Solve }

export interface DeckCtx {
  app: PEInputs; model: Model; f: Facts;
  plan: { model: Model; f: Facts } | null;   // the plan, while a what-if case is on screen
  caseName: string | null;
  deal: string; meta: string; today: string;
  reduced: boolean; scale: number;
  grid: GridData | null; ladder: LadderItem[] | null;
  openAudit: (k: AuditKey) => void;
  /** A slide mid animation takes the next click to finish it. Returns the function that unregisters it. */
  register: (finish: () => boolean) => () => void;
}
export interface SceneProps { c: DeckCtx; build: number; instant: boolean; n: number; active: boolean }
export interface SceneDef { id: string; name: string; builds: (c: DeckCtx) => number; View: (p: SceneProps) => React.ReactElement }

const pct = (x: number) => `${x * 100}%`;
const LPC: React.CSSProperties = { color: 'var(--lp-ink)' };
const GPC: React.CSSProperties = { color: 'var(--gp-ink)' };

/* ───────────── Motion helpers ───────────── */

/** How many of the given times (ms after the slide's first frame) have passed. While run is false, all of them. */
function useStages(times: number[], run: boolean): number {
  const [s, setS] = useState(() => ({ run, n: run ? 0 : times.length }));
  let cur = s;
  // Reset in the same render that run changes, so no frame shows the stale stage.
  if (s.run !== run) { cur = { run, n: run ? 0 : times.length }; setS(cur); }
  const key = times.join(',');
  useEffect(() => {
    if (!run) return;
    const ids: number[] = [];
    let r1 = 0, r2 = 0;
    r1 = requestAnimationFrame(() => {
      r2 = requestAnimationFrame(() => {
        times.forEach((t, i) => ids.push(window.setTimeout(() => setS(p => (p.run ? { run: true, n: Math.max(p.n, i + 1) } : p)), t)));
      });
    });
    return () => { cancelAnimationFrame(r1); cancelAnimationFrame(r2); ids.forEach(clearTimeout); };
    // key stands in for times
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, key]);
  return cur.n;
}

/** True once `on` has held for `delay` ms. Turns off at once. */
function useDelayed(on: boolean, delay: number): boolean {
  const [v, setV] = useState(on);
  if (!on && v) setV(false);
  if (on && !v && delay <= 0) setV(true);
  useEffect(() => {
    if (!on || delay <= 0) return;
    const id = window.setTimeout(() => setV(true), delay);
    return () => clearTimeout(id);
  }, [on, delay]);
  return on && (v || delay <= 0);
}

type Kind = 'rise' | 'fade' | 'draw';
/** Entrance on mount. Off renders the final state with no animation. */
function In({ off, d = 0, kind = 'rise', className = '', style, children }: {
  off: boolean; d?: number; kind?: Kind; className?: string; style?: React.CSSProperties; children?: React.ReactNode;
}) {
  const k = off ? '' : kind === 'rise' ? dk.rise : kind === 'fade' ? dk.fade : dk.draw;
  return <div className={`${k} ${className}`} style={off ? style : { ...style, ['--d' as string]: `${d}ms` }}>{children}</div>;
}

/** Fades with state. */
function Show({ on, delay = 0, still, ms = 450, className, style, children }: {
  on: boolean; delay?: number; still: boolean; ms?: number; className?: string; style?: React.CSSProperties; children?: React.ReactNode;
}) {
  return (
    <div className={className} style={{ ...style, opacity: on ? 1 : 0, transition: still ? 'none' : `opacity ${ms}ms ease-out ${on ? delay : 0}ms` }}>
      {children}
    </div>
  );
}

/** A figure that fades in at its engine value and crossfades when the value changes. It never counts up. */
function Count({ on, value, fmt, dur, style }: { on: boolean; value: number; fmt: (x: number) => string; dur: number; style?: React.CSSProperties }) {
  return (
    <span className={dk.count} style={{ ...style, opacity: on ? 1 : 0 }}>
      <Fade text={fmt(value)} instant={dur <= 0} />
    </span>
  );
}

const Check = ({ size = 18 }: { size?: number }) => (
  <svg className={dk.check} width={size} height={size} viewBox="0 0 12 12" aria-hidden="true">
    <path d="M2 6.3 4.8 9 10 3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

function Delta({ d, fmt, same }: { d: number; fmt: (d: number) => string; same: boolean }) {
  if (same) return <span className={dk.muted}>No change vs plan</span>;
  return <span style={{ color: d > 0 ? 'var(--pos)' : 'var(--neg)' }}>{fmt(d)} vs plan</span>;
}
function IrrDelta({ a, b }: { a: number | null; b: number | null }) {
  if (a === null || b === null) return <span className={dk.muted}>n/a vs plan</span>;
  return <Delta d={a - b} fmt={dIrr} same={irrHead(a) === irrHead(b)} />;
}

function Head({ n, kicker, title, sub, subKey, instant, reduced }: {
  n: number; kicker: string; title: string; sub?: React.ReactNode; subKey?: string | number; instant: boolean; reduced: boolean;
}) {
  // A title that changes on screen (a what-if) fades in again; the one the slide opened with follows the slide.
  const first = useRef(title), firstSub = useRef(subKey);
  return (
    <div className={dk.head}>
      <In off={instant || reduced} kind="fade" className={dk.kicker}><span className={dk.kNum}>{String(n).padStart(2, '0')}</span>{kicker}</In>
      <In key={`t:${title}`} off={reduced || (instant && title === first.current)} d={instant ? 0 : 90} className={dk.title}>{title}</In>
      {sub !== undefined && (
        <In key={`s:${subKey}`} off={reduced || (instant && subKey === firstSub.current)} kind="fade" d={instant ? 0 : 240} className={dk.sub}>{sub}</In>
      )}
    </div>
  );
}

/* ───────────── 1 · Title ───────────── */

function TitleScene({ c, instant }: SceneProps) {
  const off = instant || c.reduced;
  const items = S.titleFacts(c.model, c.f, c.app);
  return (
    <div className={dk.slide}>
      <div className={dk.titleBlock}>
        <In off={off} kind="fade" className={dk.kickerPlain}>Equity distribution waterfall</In>
        <In off={off} d={160} className={dk.dealName}>{c.deal}</In>
        <In off={off} d={760} kind="draw" className={dk.titleRule} />
        {c.meta && <In off={off} d={1150} className={dk.titleMeta}>{c.meta}</In>}
        <In off={off} d={1250} className={dk.titleFacts}>
          {items.map((x, i) => <span key={i}>{i > 0 && ', '}{x}</span>)}
        </In>
      </div>
    </div>
  );
}

/* ───────────── 2 · Returns ───────────── */

function ReturnsScene({ c, instant, n }: SceneProps) {
  const f = c.f, pf = c.plan?.f ?? null;
  const still = instant || c.reduced;
  // The LP figure first, then the supporting figures in reading order, then the takeaway.
  const st = useStages([0, 480, 620, 760, 900, 1040, 2000], !still);
  const HERO = 1300, ROW = 850;
  const LP = (x: string) => <span className={dk.nowrap} style={LPC}>{x}</span>;
  const GP = (x: string) => <span className={dk.nowrap} style={GPC}>{x}</span>;
  const pl = (x: number) => `${x < 0 ? 'Loss' : 'Profit'} ${headMoney(Math.abs(x))}`;
  const irrMult = (irr: number | null, m: number, on: boolean, tone?: React.CSSProperties) => (
    <span style={tone}>
      {irr === null ? <span className={dk.count} style={{ opacity: on ? 1 : 0 }}>n/a</span> : <Count on={on} value={irr} fmt={irrHead} dur={ROW} />}
      <span className={dk.multSmall}>, <Count on={on} value={m} fmt={x => mult(x)} dur={ROW} /></span>
    </span>
  );
  const money = (x: number, on: boolean, tone?: React.CSSProperties) => <Count on={on} value={x} fmt={headMoney} dur={ROW} style={tone} />;
  const same = (a: number, b: number) => headMoney(a) === headMoney(b);
  const rows: { k: AuditKey; label: string; main: (on: boolean) => React.ReactNode; detail: React.ReactNode; delta: React.ReactNode }[] = [
    { k: 'prop', label: 'Property IRR and multiple', main: on => irrMult(f.propertyIRR, f.propertyEMx, on), detail: pl(f.lpProfit + f.gpProfit), delta: pf && <IrrDelta a={f.propertyIRR} b={pf.propertyIRR} /> },
    { k: 'gp', label: 'GP net IRR and multiple', main: on => irrMult(f.gpIRR, f.gpEMx, on, GPC), detail: `${pl(f.gpProfit)} on ${headMoney(f.gpContributed)}`, delta: pf && <IrrDelta a={f.gpIRR} b={pf.gpIRR} /> },
    { k: 'equity', label: 'Total equity', main: on => money(f.equity, on), detail: <>{LP(`LP ${headMoney(f.lpContributed)}`)}, {GP(`GP ${headMoney(f.gpContributed)}`)}</>, delta: pf && <Delta d={f.equity - pf.equity} fmt={dMoney} same={same(f.equity, pf.equity)} /> },
    { k: 'dist', label: 'Total distributions', main: on => money(f.distributions, on), detail: <>{LP(`LP ${headMoney(f.lpDist)}`)}, {GP(`GP ${headMoney(f.gpDist)}`)}</>, delta: pf && <Delta d={f.distributions - pf.distributions} fmt={dMoney} same={same(f.distributions, pf.distributions)} /> },
    { k: 'promote', label: 'GP promote', main: on => <Count on={on} value={f.promote} fmt={parenMoney} dur={ROW} style={GPC} />, detail: f.gpProfit > 0 && f.promote > 0 ? `${(Math.min(1, f.promote / f.gpProfit) * 100).toFixed(1)}% of GP profit` : 'No promote earned', delta: pf && <Delta d={f.promote - pf.promote} fmt={dMoney} same={same(f.promote, pf.promote)} /> },
  ];
  return (
    <div className={dk.slide}>
      <Head n={n} kicker="Returns" title={S.returnsTitle(f)} instant={instant} reduced={c.reduced} />
      <div className={dk.hero}>
        <div className={dk.label}>LP net IRR</div>
        <button className={`${dk.numBtn} ${dk.heroNum}`} onClick={() => c.openAudit('lp')} aria-label="LP net IRR and multiple: show how they are calculated">
          {f.lpIRR === null ? 'n/a' : <Count on={st > 0} value={f.lpIRR} fmt={irrHead} dur={HERO} />}
        </button>
        <div className={dk.heroMult}><Count on={st > 0} value={f.lpEMx} fmt={x => `${mult(x)} multiple`} dur={HERO} /></div>
        <Show on={st > 0} delay={still ? 0 : HERO} still={still} className={dk.heroDetail}>
          <div>{pl(f.lpProfit)} on {headMoney(f.lpContributed)} contributed</div>
          <div>LP distributions {fullMoney(f.lpDist)}</div>
          {pf && <div><IrrDelta a={f.lpIRR} b={pf.lpIRR} /> <span className={dk.muted}>(plan {irrHead(pf.lpIRR)})</span></div>}
        </Show>
        <Show on={st > 6} still={still} ms={700} className={dk.takeaway}>{S.returnsTakeaway(c.model, f, c.app)}</Show>
      </div>
      <div className={dk.figList}>
        {rows.map((r, i) => (
          <div key={r.k} className={dk.figRow}>
            <div className={dk.label}>{r.label}</div>
            <div>
              <div className="flex items-baseline gap-5">
                <button className={`${dk.numBtn} ${dk.figNum}`} onClick={() => c.openAudit(r.k)} aria-label={`${r.label}: show how it is calculated`}>{r.main(st > i + 1)}</button>
                {r.delta && <span className={dk.figDelta}>{r.delta}</span>}
              </div>
              <Show on={st > i + 1} delay={still ? 0 : ROW} still={still} className={dk.figDetail}>{r.detail}</Show>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ───────────── 3 · The waterfall, one tier per click ───────────── */

function TiersScene({ c, build, instant, n }: SceneProps) {
  const f = c.f, pf = c.plan?.f ?? null;
  const still = instant || c.reduced;
  // Every row of the cascade, deal terms included; each row that receives cash is one build.
  const order = f.rows.map((t, i) => (t.reached ? i : -1)).filter(i => i >= 0);
  const R = order.length, last = R + 1;
  const b = Math.min(build, last);
  const poured = (k: number) => { const r = order.indexOf(k); return r >= 0 && r < Math.min(b, R); };
  const focus = b >= 1 && b <= R ? order[b - 1] : null;
  const done = b === last;
  const D = Math.max(f.distributions, pf?.distributions ?? 0);
  const cum: number[] = [];
  f.rows.reduce((a, t) => { cum.push(a); return a + t.total; }, 0);
  const pcum = new Map<string, number>();
  pf?.rows.reduce((a, t) => { pcum.set(t.key, a); return a + t.total; }, 0);
  const rowH = Math.min(112, Math.floor(452 / f.rows.length));
  // A pour lasts in proportion to its dollars, with a floor so a small tier still reads.
  const pourMs = (t: TierFact) => (f.distributions > 0 ? Math.round(Math.min(2600, 750 + 1850 * (t.total / f.distributions))) : 0);
  const sub = b === 0 ? S.tiersIntro(f) : focus !== null ? S.tierStory(f.rows[focus]) : 'Every dollar of positive cash flow is accounted for.';
  const tie = S.tieOut(f);

  return (
    <div className={dk.slide}>
      <Head n={n} kicker="The waterfall" title={S.tiersTitle(f)} sub={sub} subKey={b} instant={instant} reduced={c.reduced} />
      <div className={dk.tiers} style={{ ['--row' as string]: `${rowH}px` }}>
        {f.rows.map((t, k) => {
          const on = poured(k);
          const ms = pourMs(t);
          const claw = t.kind === 'clawback';
          const left = D > 0 ? (claw ? cum[k] - t.lp : cum[k]) / D : 0, lpW = D > 0 ? Math.max(0, t.lp) / D : 0, gpW = D > 0 && !claw ? t.gp / D : 0;
          const bt = pf?.rows.find(x => x.key === t.key);
          const next = f.rows[k + 1];
          const title = S.rowTitle(t);
          const nowPouring = focus === k && !still;
          return (
            <div key={t.key} className={dk.tRow} style={{ opacity: focus === null || focus === k ? 1 : 0.3, transition: still ? 'none' : undefined }}>
              <div>
                <div className={dk.tName}>{title.lead && <>{title.lead} </>}<span className={dk.tKind}>{title.name}</span></div>
                <div className={dk.tSplit}>
                  {t.kind === 'fees' ? 'To the GP, off the top' : claw ? <>From the <span style={GPC}>GP</span> to the <span style={LPC}>LP</span></>
                    : <>Split <span style={LPC}>LP {share(t.lpSplit)}</span> / <span style={GPC}>GP {share(t.gpSplit)}</span></>}
                </div>
                <Show on={on || done} delay={nowPouring ? ms : 0} still={still} className={dk.tStatus}>
                  {S.rowVerdict(t, f).ok || (t.top && t.reached)
                    ? <span><Check /> {S.tierStatus(t)}</span>
                    : <span className={dk.muted}>{S.tierStatus(t)}</span>}
                </Show>
              </div>

              <div className={dk.track}>
                <div className={dk.base} />
                <div className={dk.barBox}>
                  {bt && D > 0 && bt.total > 0 && <div className={dk.ghost} style={{ left: pct((pcum.get(bt.key) ?? 0) / D), width: pct(bt.total / D) }} />}
                  <div className={dk.pour} style={{
                    transform: on ? 'none' : 'scaleX(0)', transformOrigin: `${left * 100}% 50%`,
                    transition: still ? 'none' : `transform ${ms}ms var(--fill)`,
                  }}>
                    {lpW > 0 && <FlipBar className={css.segLP} left={left} width={lpW} />}
                    {gpW > 0 && <FlipBar className={css.segGP} left={left + lpW} width={gpW} />}
                  </div>
                </div>
                {next?.reached && D > 0 && (
                  <div className={dk.connector} style={{
                    left: `calc(${((cum[k] + t.total) / D) * 100}% - 0.5px)`,
                    transform: on ? 'none' : 'scaleY(0)',
                    transition: still ? 'none' : `transform 280ms linear ${nowPouring ? ms : 0}ms`,
                  }} />
                )}
              </div>

              <div className={dk.tAmt}>
                {t.reached ? (
                  <>
                    <div><span className={dk.amtLbl}>LP </span><Count on={on} value={t.lp} fmt={headMoney} dur={still ? 0 : ms} style={LPC} /></div>
                    <div><span className={dk.amtLbl}>GP </span><Count on={on} value={t.gp} fmt={paren} dur={still ? 0 : ms} style={GPC} /></div>
                  </>
                ) : (
                  <Show on={done} still={still} className={dk.muted} style={{ fontSize: 19 }}>No cash</Show>
                )}
              </div>
            </div>
          );
        })}

        <Show on={done} still={still} ms={600} className={dk.totalRow}>
          <div className={dk.tName}>Total distributions</div>
          <div>
            <div className={dk.tieSum}>{tie.sum}</div>
            <div className={dk.tieNote}>{tie.note}</div>
          </div>
          <div className={dk.totalNum}><Check size={24} /> {headMoney(f.distributions)}</div>
        </Show>
      </div>
    </div>
  );
}

/* ───────────── 4 · Year by year ───────────── */

function YearsScene({ c, build, instant, n, active }: SceneProps) {
  const m = c.model, f = c.f;
  const frames = useMemo(() => S.yearFrames(m), [m]);
  const Y = frames.length - 1;
  const hold = Y >= 2;   // a hold phase between closing and exit
  const target = build <= 0 ? 0 : build === 1 && hold ? Y - 1 : Y;
  const still = instant || c.reduced;
  const stepMs = Math.max(420, Math.min(950, Math.round(4200 / Math.max(1, Y - 1))));
  const [year, setYear] = useState(still ? target : 0);
  const [mode, setMode] = useState<'still' | 'play' | 'exit' | 'finish'>('still');
  const [playing, setPlaying] = useState(false);
  const timer = useRef(0);
  const yearRef = useRef(year);
  yearRef.current = year;

  useEffect(() => {
    clearTimeout(timer.current);
    if (still || target === 0) { setMode('still'); setYear(target); setPlaying(false); return; }
    if (target === Y && (yearRef.current >= Y - 1 || !hold)) { setMode('exit'); setYear(Y); setPlaying(false); return; }
    // The hold: one year at a time, at an even pace, so time on screen is proportional to time in the deal.
    setMode('play'); setPlaying(true);
    let y = yearRef.current;
    const step = () => {
      y += 1;
      setYear(y);
      timer.current = window.setTimeout(y < target ? step : () => setPlaying(false), stepMs);
    };
    timer.current = window.setTimeout(step, 300);
    return () => clearTimeout(timer.current);
    // Restarts only when the step it shows changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, still, Y]);

  const playingRef = useRef(false);
  playingRef.current = playing;
  const { register } = c;
  useEffect(() => {
    if (!active) return;
    return register(() => {
      if (!playingRef.current) return false;
      clearTimeout(timer.current);
      setMode('finish'); setYear(target); setPlaying(false);
      return true;
    });
  }, [active, register, target]);

  const yr = Math.min(year, Y);
  const fr = frames[yr];
  const D = f.distributions;
  const cum: number[] = [];
  f.rows.reduce((a, t) => { cum.push(a); return a + t.total; }, 0);
  const dur = mode === 'play' ? stepMs : mode === 'exit' ? 1700 : mode === 'finish' ? 600 : 0;
  const tr = !dur ? 'none' : mode === 'play' ? `transform ${dur}ms linear` : `transform ${dur}ms var(--ease)`;
  const story = target === 0 ? S.closingStory(frames, m) : build === 1 && hold ? S.holdStory(frames, m) : S.exitStory(frames, m, c.app);
  const storyKey = target === 0 ? 'close' : build === 1 && hold ? 'hold' : 'exit';

  // Annual property cash flow strip
  const net = frames.map(x => x.dist - x.contrib);
  const posMax = Math.max(0, ...net), negMax = Math.max(0, ...net.map(v => -v));
  const BH = 104, TOP = 22;
  const axisY = TOP + BH * (posMax / (posMax + negMax || 1));
  const colW = 1680 / frames.length;
  const showVals = frames.length <= 13;

  return (
    <div className={dk.slide}>
      <Head n={n} kicker="Year by year" title="What the LP is owed at each hurdle, and when it is paid" instant={instant} reduced={c.reduced} />
      <div className={dk.yearBox}>
        <div className={dk.label}>{yr === 0 ? 'Closing' : 'Year'}</div>
        <div className={dk.yearNum}>
          <span key={yr} className={dur ? dk.tickIn : undefined}>{yr}</span><span className={dk.yearOf}> of {Y}</span>
        </div>
        <div className={dk.yearDate}>{yr === 0 ? shortUTC(fr.date) : `Through ${shortUTC(fr.date)}`}</div>
      </div>
      <div key={storyKey} className={`${dk.yearCap} ${still ? '' : dk.fade}`} style={still ? undefined : { ['--d' as string]: '0ms' }}>{story}</div>

      <div className={dk.lRows}>
        <div className={dk.lHead}>
          <span className={dk.label}>Tier</span>
          <span className={dk.label}>Paid so far, inside a dashed outline of the final total</span>
          <span className={dk.label} style={{ textAlign: 'right' }}>{f.rows.length === f.tiers.length ? 'Still owed to the LP' : 'Still owed'}</span>
        </div>
        {f.rows.map((t, k) => {
          const paidRow = t.top || t.kind === 'fees' || t.kind === 'fundCatchUp' || t.kind === 'clawback';
          const size = t.kind === 'clawback' ? t.lp : t.total;
          const frac = size > 0 ? Math.min(1, fr.cumRows[k] / size) : 0;
          const left = D > 0 ? (t.kind === 'clawback' ? cum[k] - t.lp : cum[k]) / D : 0, w = D > 0 ? size / D : 0;
          const owed = paidRow ? 0 : fr.owedRows[k];
          const title = S.rowTitle(t);
          const clearedBy = !t.top && t.clearedPeriod !== null && t.clearedPeriod <= fr.t && owed < 1;
          const swap = still ? 'none' : `opacity 300ms ease-out ${dur}ms`;
          return (
            <div key={t.key} className={dk.lRow}>
              <div className={dk.lName}>{title.lead && <>{title.lead} </>}<span style={{ fontSize: 18 }}>{title.name}</span></div>
              <div className={dk.track}>
                <div className={dk.base} />
                <div className={dk.barBox}>
                  {w > 0 && <div className={dk.band} style={{ left: pct(left), width: pct(w) }} />}
                  {w > 0 && (
                    <div className={dk.grow} style={{ left: pct(left), width: pct(w), transform: `scaleX(${frac})`, transition: tr }}>
                      <div style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: pct(t.kind === 'clawback' ? 1 : t.lp / t.total), background: 'var(--lp)' }} />
                      {t.kind !== 'clawback' && <div style={{ position: 'absolute', top: 0, bottom: 0, right: 0, width: pct(t.gp / t.total), background: 'var(--gp)' }} />}
                    </div>
                  )}
                </div>
              </div>
              <div className={dk.owed} style={{ position: 'relative' }}>
                {paidRow ? (
                  t.reached && fr.cumRows[k] > 0
                    ? <span>Paid <Fade text={headMoney(fr.cumRows[k])} instant={dur <= 0} /></span>
                    : <span className={dk.muted}>{t.reached ? (t.top ? 'Residual split' : 'Not yet') : t.kind === 'clawback' ? 'Not needed' : 'Not reached'}</span>
                ) : (
                  <>
                    <span style={{ opacity: clearedBy ? 0 : 1, transition: clearedBy ? swap : 'none' }}><Fade text={headMoney(owed)} instant={dur <= 0} /></span>
                    <span style={{ position: 'absolute', right: 0, opacity: clearedBy ? 1 : 0, transition: clearedBy ? swap : 'none' }}><Check /> Cleared</span>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className={dk.strip} style={{ height: 150 }} aria-label="Property cash flow by year">
        <div className={dk.axis} style={{ top: axisY }} />
        {frames.map((x, y) => {
          const v = net[y];
          const h = (Math.abs(v) / (posMax + negMax || 1)) * BH;
          return (
            <div key={y} className={dk.col} style={{ left: y * colW, width: colW, opacity: y === yr ? 1 : y < yr ? 0.7 : 0.25, transition: still ? 'none' : undefined }}>
              <div className={dk.colBar} style={{ top: v >= 0 ? axisY - h : axisY, height: Math.max(1, h), background: v >= 0 ? 'var(--ink)' : 'var(--muted)', opacity: 0.8 }} />
              {(showVals || y === yr) && v !== 0 && (
                <div className={dk.colVal} style={{ top: v >= 0 ? axisY - h - 20 : axisY + h + 3 }}>{v < 0 ? `(${headMoney(-v)})` : headMoney(v)}</div>
              )}
              <div className={dk.colLbl} style={{ top: 160, bottom: 'auto' }}>Yr {y}</div>
            </div>
          );
        })}
        <div className={dk.playhead} style={{ top: 150, bottom: 'auto', left: 0, width: colW * 0.56, transform: `translateX(${yr * colW + colW * 0.22}px)`, transition: tr }} />
      </div>
    </div>
  );
}

/* ───────────── 5 · GP promote ───────────── */

function PromoteScene({ c, build, instant, n }: SceneProps) {
  const f = c.f;
  const ok = S.promoteShown(f);
  const still = instant || c.reduced;
  const b = ok ? Math.min(build, 2) : 0;
  const profit = f.lpProfit + f.gpProfit;
  const eqG = f.equity > 0 ? f.gpContributed / f.equity : 0, eqL = 1 - eqG;
  const prG = ok ? f.gpProfit / profit : eqG, prL = 1 - prG;
  const MORPH = 1150;
  // The profit bar opens at the equity split, then the GP share widens to its share of profit.
  const morph = useDelayed(b >= 1, still ? 0 : 420);
  const tr = still ? 'none' : `transform ${MORPH}ms var(--ease)`;
  const st = useStages([0, 500, 1000, 1700], b >= 2 && !still);
  const lowerOn = (i: number) => b >= 2 && st > i;
  // GP distributions = capital back + pro rata share of profit + promote. Shown to the cent; the pro rata part
  // is the remainder of the rounded figures so the three always add to the total on screen.
  const cents = (x: number) => Math.round(x * 100);
  const fees = f.fees.total >= 0.005;
  const T = cents(f.gpDist), C = cents(f.gpContributed), P = cents(f.promote), F = cents(f.fees.total), Rr = T - C - P - F;
  const segs = [
    { name: 'Capital returned', v: f.gpContributed, bg: 'rgba(var(--gp-cell), 0.3)' },
    { name: 'Pro rata profit', v: f.gpProfit - f.promote - f.fees.total, bg: 'rgba(var(--gp-cell), 0.6)' },
    { name: 'Promote', v: f.promote, bg: 'var(--gp)' },
    ...(fees ? [{ name: 'Fees', v: f.fees.total, bg: 'var(--gp-ink)' }] : []),
  ];
  let at = 0;
  // Promote by row: the tiers, and any step from the deal terms that pays the GP above or below its share.
  const pRows = f.rows.filter(t => t.kind !== 'fees' && (t.kind === 'tier' || Math.abs(t.promoteDollars) >= 0.5));
  const maxP = Math.max(1, ...pRows.map(t => t.promoteDollars));
  const sub = b >= 1 ? S.promoteCaption(f, c.app) : S.promoteIntro(f);

  return (
    <div className={dk.slide}>
      <Head n={n} kicker="GP promote" title={S.promoteTitle(f)} sub={sub} subKey={b >= 1 ? 1 : 0} instant={instant} reduced={c.reduced} />
      <div className={dk.shareBlock}>
        <div className={dk.shareRow}>
          <div className={dk.label}>Share of equity</div>
          <div className={dk.shareBar}>
            <div className={dk.sLP} style={{ width: pct(eqL) }} />
            <div className={dk.sGP} style={{ left: pct(eqL), width: pct(eqG) }} />
            <span className={dk.sIn}>LP {S.pct1(eqL)}</span>
          </div>
          <div className={dk.sOut}>GP {S.pct1(eqG)}</div>
        </div>
        {ok && (
          <div className={dk.shareRow} style={{ opacity: b >= 1 ? 1 : 0, transition: still ? 'none' : undefined }}>
            <div className={dk.label}>Share of profit</div>
            <div className={dk.shareBar}>
              <div className={dk.sLP} style={{ width: pct(prL), transform: morph ? 'none' : `scaleX(${eqL / prL})`, transition: tr }} />
              <div className={dk.sGP} style={{ left: pct(prL), width: pct(prG), transform: morph ? 'none' : `scaleX(${eqG / prG})`, transition: tr }} />
              <span className={dk.sIn}>LP <Fade text={S.pct1(morph ? prL : eqL)} instant={still} /></span>
              <Show on={morph} delay={still ? 0 : MORPH} still={still}>
                <div className={dk.divider} style={{ left: `calc(${pct(eqL)} - 1px)` }} />
                <div className={dk.bracket} style={{ left: pct(prL), width: pct(eqL - prL) }}>
                  <span className={dk.bracketLbl}>Promote {headMoney(f.promote)}</span>
                </div>
              </Show>
            </div>
            <div className={dk.sOut}>GP <Fade text={S.pct1(morph ? prG : eqG)} instant={still} /></div>
          </div>
        )}
        {!ok && f.distributions > 0 && (
          // With no promote, the engine's distributions follow the equity split; the second bar shows it.
          <In off={still} d={600} className={dk.shareRow}>
            <div className={dk.label}>Share of distributions</div>
            <div className={dk.shareBar}>
              <div className={dk.sLP} style={{ width: pct(1 - f.gpDist / f.distributions) }} />
              <div className={dk.sGP} style={{ left: pct(1 - f.gpDist / f.distributions), width: pct(f.gpDist / f.distributions) }} />
              <span className={dk.sIn}>LP {S.pct1(1 - f.gpDist / f.distributions)}</span>
            </div>
            <div className={dk.sOut}>GP {S.pct1(f.gpDist / f.distributions)}</div>
          </In>
        )}
      </div>

      {ok && (
        <div className={dk.lower} style={{ opacity: b >= 2 ? 1 : 0, transition: still ? 'none' : undefined }}>
          <div>
            <div className={dk.label}>Where the GP&apos;s {headMoney(f.gpDist)} comes from</div>
            <div className={dk.bridgeBar}>
              {segs.map((s, i) => {
                const left = f.gpDist > 0 ? at / f.gpDist : 0, w = f.gpDist > 0 ? s.v / f.gpDist : 0;
                at += s.v;
                return <div key={s.name} className={dk.bSeg} style={{ left: pct(left), width: pct(w), background: s.bg, transform: lowerOn(i) ? 'none' : 'scaleX(0)', transition: still ? 'none' : 'transform 700ms var(--fill)' }} />;
              })}
            </div>
            <div className={dk.legend}>
              {segs.map((s, i) => (
                <Show key={s.name} on={lowerOn(i)} delay={still ? 0 : 300} still={still}>
                  <span className={dk.swatch} style={{ background: s.bg }} />{s.name} <span style={GPC}>{headMoney(s.v)}</span>
                </Show>
              ))}
            </div>
            <Show on={lowerOn(3)} still={still} className={dk.muted} style={{ marginTop: 18, fontSize: 17 }}>
              {fullMoney(C / 100, 2)} + {fullMoney(Rr / 100, 2)} + {fullMoney(P / 100, 2)}{fees ? <> + {fullMoney(F / 100, 2)}</> : null} = {fullMoney(T / 100, 2)} distributed to the GP
            </Show>
          </div>
          <div>
            <div className={dk.label}>{pRows.length === f.tiers.length ? 'Promote by tier' : 'Promote by step'}</div>
            <div style={{ marginTop: 14 }}>
              {pRows.map((t, i) => (
                <div key={t.key} className={dk.btRow}>
                  {t.kind === 'tier'
                    ? <span>Tier {t.k + 1}<span className={dk.muted}>, {t.top ? `above ${rate1(t.floor ?? 0)}` : `to ${rate1(t.hurdle!)}`}</span></span>
                    : <span>{S.rowTitle(t).lead.replace(/:$/, '')}<span className={dk.muted}>, {S.rowTitle(t).name}</span></span>}
                  <div className={dk.btTrack}>
                    {t.promoteDollars > 0.5 && (
                      <div className={dk.btFill} style={{ width: pct(t.promoteDollars / maxP), transform: lowerOn(2) ? 'none' : 'scaleX(0)', transition: still ? 'none' : `transform 700ms var(--fill) ${i * 120}ms` }} />
                    )}
                  </div>
                  <span style={{ textAlign: 'right', color: t.promoteDollars > 0.5 ? 'var(--gp-ink)' : 'var(--muted)' }}>
                    {t.promoteDollars > 0.5 ? headMoney(t.promoteDollars) : t.promoteDollars < -0.5 ? `(${headMoney(-t.promoteDollars)})` : t.reached ? 'None' : 'Not reached'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ───────────── 6 · Cash position ───────────── */

function niceStep(raw: number): number {
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const x = raw / p;
  return (x <= 1 ? 1 : x <= 2 ? 2 : x <= 2.5 ? 2.5 : x <= 5 ? 5 : 10) * p;
}

function CashScene({ c, instant, n, active }: SceneProps) {
  const m = c.model, i = m.inputs;
  const s = useMemo(() => S.cashSeries(m), [m]);
  const pm = c.plan?.model ?? null;
  const ps = useMemo(() => (pm ? S.cashSeries(pm) : null), [pm]);
  const still = instant || c.reduced;
  const X0 = 270, X1 = 1630, Y0 = 330, Y1 = 820;
  const t0 = i.dates[0].getTime();
  const tEnd = Math.max(i.dates[s.last].getTime(), pm && ps ? pm.inputs.dates[ps.last].getTime() : 0);
  const vals = [0, ...s.lp, ...s.gp, ...(ps ? [...ps.lp, ...ps.gp] : [])];
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const step = niceStep((hi - lo) / 5 || 1);
  const v0 = Math.floor(lo / step) * step, v1 = Math.ceil(hi / step) * step;
  const X = (d: Date) => X0 + ((d.getTime() - t0) / (tEnd - t0 || 1)) * (X1 - X0);
  const Yv = (v: number) => Y0 + (1 - (v - v0) / (v1 - v0 || 1)) * (Y1 - Y0);
  const ticks: number[] = [];
  for (let v = v0; v <= v1 + step / 2; v += step) ticks.push(v);
  const path = (series: number[], dates: Date[]) => series.map((v, t) => `${t ? 'L' : 'M'}${X(dates[t]).toFixed(1)},${Yv(v).toFixed(1)}`).join('');
  const xs = s.lp.map((_, t) => X(i.dates[t]));
  const geo = useRef({ xs, lp: s.lp.map(Yv), gp: s.gp.map(Yv) });
  geo.current = { xs, lp: s.lp.map(Yv), gp: s.gp.map(Yv) };
  const p = i.periodsPerYear;
  const years: number[] = [];
  const yStep = Math.max(1, Math.ceil(Math.ceil(s.last / p) / 10));
  for (let y = 0; y * p <= s.last; y += yStep) years.push(y * p);

  // The draw: a linear wipe of the two lines (the grid stays in place), so time on screen is even,
  // with a playhead that rides both lines.
  const clipId = `cashwipe${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const wipe = useRef<SVGRectElement>(null), head = useRef<SVGGElement>(null);
  const wipeT = (x: number) => `translate(${X0} 0) scale(${Math.max(x, 1e-4).toFixed(4)} 1) translate(${-X0} 0)`;
  const dotL = useRef<SVGCircleElement>(null), dotG = useRef<SVGCircleElement>(null);
  const [prog, setProg] = useState(still ? 1 : 0);
  const progRef = useRef(prog);
  const raf = useRef(0), wait = useRef(0);
  const DRAW = 3000;
  const apply = (x: number) => {
    const g = geo.current;
    const px = X0 + x * (X1 - X0);
    wipe.current?.setAttribute('transform', wipeT(x));
    if (head.current) {
      head.current.setAttribute('transform', `translate(${px.toFixed(1)},0)`);
      head.current.style.opacity = x > 0 && x < 1 ? '1' : '0';
    }
    let j = 0;
    while (j < g.xs.length - 2 && g.xs[j + 1] < px) j++;
    const a = g.xs[j], b2 = g.xs[j + 1] ?? a;
    const u = b2 > a ? Math.max(0, Math.min(1, (px - a) / (b2 - a))) : 0;
    const at = (ys: number[]) => ys[j] + ((ys[j + 1] ?? ys[j]) - ys[j]) * u;
    dotL.current?.setAttribute('cy', at(g.lp).toFixed(1));
    dotG.current?.setAttribute('cy', at(g.gp).toFixed(1));
  };
  const finish = () => {
    clearTimeout(wait.current); cancelAnimationFrame(raf.current);
    apply(1); progRef.current = 1; setProg(1);
  };
  const seen = useRef<Model | null>(null);
  useEffect(() => {
    // Draws on arrival, and again when a what-if changes the lines while the slide is up.
    const changed = seen.current !== null && seen.current !== m;
    seen.current = m;
    if (changed ? c.reduced : still) { finish(); return; }
    apply(0); progRef.current = 0; setProg(0);
    let start = 0;
    const tick = (now: number) => {
      if (!start) start = now;
      const x = Math.min(1, (now - start) / DRAW);
      apply(x);
      if (x >= 1 || x - progRef.current >= 0.02) { progRef.current = x; setProg(x); }
      if (x < 1) raf.current = requestAnimationFrame(tick);
    };
    wait.current = window.setTimeout(() => { raf.current = requestAnimationFrame(tick); }, changed ? 150 : 650);
    return () => { clearTimeout(wait.current); cancelAnimationFrame(raf.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m]);
  const { register } = c;
  useEffect(() => {
    if (!active) return;
    return register(() => { if (progRef.current >= 1) return false; finish(); return true; });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, register]);

  const [hover, setHover] = useState<number | null>(null);
  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (progRef.current < 1) return;
    const box = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - box.left) / c.scale, y = (e.clientY - box.top) / c.scale;
    if (x < X0 - 12 || x > X1 + 12 || y < Y0 - 20 || y > Y1 + 20) { setHover(null); return; }
    let best = 0, bd = Infinity;
    xs.forEach((v, t) => { const d = Math.abs(v - x); if (d < bd) { bd = d; best = t; } });
    setHover(best);
  };

  const passed = (t: number) => prog >= (X(i.dates[t]) - X0) / (X1 - X0) - 1e-6;
  const showTrough = s.trough < 0 && passed(s.troughAt);
  const showPay = s.payback !== null && passed(s.payback);
  const ended = prog >= 1;
  const tx = X(i.dates[s.troughAt]), ty = Yv(s.trough), zy = Yv(0);
  const endX = X(i.dates[s.last]);
  const endLP = Yv(s.lp[s.last]), endGP = Yv(s.gp[s.last]);
  const sep = Math.abs(endLP - endGP) < 34 ? (endLP < endGP ? -17 : 17) : 0;
  // The payback note takes the first spot near its dot that is clear of both lines and the other labels.
  const pay = (() => {
    if (s.payback === null) return null;
    const px = X(i.dates[s.payback]), W = 280;
    const lines = [s.lp.map(Yv), s.gp.map(Yv)];
    const crosses = (x0: number, x1: number, top: number, bottom: number) => lines.some(ys => {
      for (let t = 0; t < ys.length - 1; t++) {
        const xa = xs[t], xb = xs[t + 1];
        if (xb < x0 || xa > x1) continue;
        const at = (x: number) => (xb === xa ? ys[t] : ys[t] + (ys[t + 1] - ys[t]) * ((x - xa) / (xb - xa)));
        const ya = at(Math.max(xa, x0)), yb = at(Math.min(xb, x1));
        if (Math.max(ya, yb) >= top && Math.min(ya, yb) <= bottom) return true;
      }
      return false;
    });
    const lpBase = endLP + 7 + sep, gpBase = endGP + 7 - sep, mid = (zy + ty) / 2;
    const boxes = [[endX - 80, endX + 240, lpBase - 18, lpBase + 6], [endX - 80, endX + 240, gpBase - 18, gpBase + 6]];
    if (s.trough < 0) boxes.push([tx + 40, tx + 300, mid - 26, mid + 28]);
    const right = px - 16 - W < X0 - 60;
    const spots: { x: number; y: number; anchor: 'start' | 'end' }[] = [];
    for (const dy of [-18, 44, -54, 80]) for (const dx of [16, 36]) spots.push({ x: right ? px + dx : px - dx, y: zy + dy, anchor: right ? 'start' : 'end' });
    const free = (sp: (typeof spots)[number]) => {
      const x0 = sp.anchor === 'end' ? sp.x - W : sp.x - 6, x1 = sp.anchor === 'end' ? sp.x + 6 : sp.x + W;
      const top = sp.y - 23, bottom = sp.y + 12;
      return !crosses(x0, x1, top, bottom) && boxes.every(([l, r, t, b]) => r < x0 || l > x1 || b < top || t > bottom);
    };
    return { px, ...(spots.find(free) ?? spots[0]) };
  })();
  const fade = (on: boolean): React.CSSProperties => ({ opacity: on ? 1 : 0, transition: still ? 'none' : 'opacity 450ms ease-out' });
  const signed = (v: number) => { const a = headMoney(Math.abs(v)); return a === '$0' ? a : `${v >= 0 ? '+' : '−'}${a}`; };

  return (
    <div className={dk.slide}>
      <Head n={n} kicker="Cash position" title={S.cashTitle(m, s)} sub="Running total of each partner's distributions less contributions." instant={instant} reduced={c.reduced} />
      <svg className={dk.chart} width={1920} height={1080} viewBox="0 0 1920 1080" role="img"
        aria-label="Cumulative net cash for the LP and GP over the hold" onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
        {ticks.map(v => (
          <g key={v}>
            <line x1={X0} x2={X1} y1={Yv(v)} y2={Yv(v)} stroke={Math.abs(v) < step / 1e6 ? 'var(--muted)' : 'var(--rule)'} strokeWidth={Math.abs(v) < step / 1e6 ? 1.5 : 1} />
            <text x={X0 - 16} y={Yv(v) + 6} textAnchor="end" fontSize={17} fill="var(--muted)">{headMoney(v)}</text>
          </g>
        ))}
        {years.map(t => <text key={t} x={X(i.dates[t])} y={Y1 + 36} textAnchor="middle" fontSize={17} fill="var(--muted)">Yr {Math.round(t / p)}</text>)}
        <defs>
          <clipPath id={clipId}>
            <rect ref={wipe} x={X0 - 6} y={Y0 - 40} width={X1 - X0 + 12} height={Y1 - Y0 + 80} transform={wipeT(prog)} />
          </clipPath>
        </defs>
        <g clipPath={`url(#${clipId})`}>
          <path d={path(s.lp, i.dates)} fill="none" stroke="var(--lp)" strokeWidth={3.5} strokeLinejoin="round" />
          <path d={path(s.gp, i.dates)} fill="none" stroke="var(--gp)" strokeWidth={3.5} strokeLinejoin="round" />
        </g>
        {pm && ps && (
          <g opacity={0.6}>
            <path d={path(ps.lp, pm.inputs.dates)} fill="none" stroke="var(--lp)" strokeWidth={2} strokeDasharray="7 7" />
            <path d={path(ps.gp, pm.inputs.dates)} fill="none" stroke="var(--gp)" strokeWidth={2} strokeDasharray="7 7" />
          </g>
        )}
        <g ref={head} style={{ opacity: 0 }} pointerEvents="none">
          <line x1={0} x2={0} y1={Y0} y2={Y1} stroke="var(--ink)" strokeWidth={1} opacity={0.45} />
          <circle ref={dotL} cx={0} cy={Yv(s.lp[0])} r={7} fill="var(--ground)" stroke="var(--lp)" strokeWidth={3} />
          <circle ref={dotG} cx={0} cy={Yv(s.gp[0])} r={7} fill="var(--ground)" stroke="var(--gp)" strokeWidth={3} />
        </g>

        {s.trough < 0 && (
          <g style={fade(showTrough)} pointerEvents="none">
            <line x1={tx + 26} x2={tx + 26} y1={zy} y2={ty} stroke="var(--lp)" strokeWidth={1} strokeDasharray="3 4" />
            <line x1={tx + 20} x2={tx + 32} y1={ty} y2={ty} stroke="var(--lp)" strokeWidth={1} />
            <text x={tx + 44} y={(zy + ty) / 2 - 6} fontSize={19} fill="var(--ink)">LP peak exposure</text>
            <text x={tx + 44} y={(zy + ty) / 2 + 20} fontSize={19} fill="var(--lp-ink)">{headMoney(s.trough)} in {shortUTC(i.dates[s.troughAt])}</text>
          </g>
        )}
        {s.payback !== null && pay && (
          <g style={fade(showPay)} pointerEvents="none">
            <circle cx={pay.px} cy={zy} r={6} fill="var(--lp)" />
            <text x={pay.x} y={pay.y} textAnchor={pay.anchor} fontSize={19} fill="var(--ink)">LP capital back in {shortUTC(i.dates[s.payback])}</text>
          </g>
        )}
        <g style={fade(ended)} pointerEvents="none">
          <text x={endX + 16} y={endLP + 7 + sep} fontSize={22} fill="var(--lp-ink)">LP {signed(s.lp[s.last])}</text>
          <text x={endX + 16} y={endGP + 7 - sep} fontSize={22} fill="var(--gp-ink)">GP {signed(s.gp[s.last])}</text>
        </g>

        {hover !== null && (
          <g pointerEvents="none">
            <line x1={xs[hover]} x2={xs[hover]} y1={Y0} y2={Y1} stroke="var(--ink)" strokeWidth={1} opacity={0.5} />
            <circle cx={xs[hover]} cy={Yv(s.lp[hover])} r={6} fill="var(--ground)" stroke="var(--lp)" strokeWidth={2.5} />
            <circle cx={xs[hover]} cy={Yv(s.gp[hover])} r={6} fill="var(--ground)" stroke="var(--gp)" strokeWidth={2.5} />
          </g>
        )}
      </svg>
      {hover !== null && (
        <div className={dk.readout} style={{ left: xs[hover] > 1250 ? xs[hover] - 340 : xs[hover] + 24, top: Y0 + 8 }}>
          <div style={{ fontWeight: 500 }}>Period {hover}, {shortUTC(i.dates[hover])}</div>
          <div className="flex justify-between gap-8"><span className={dk.muted}>LP cumulative net</span><span style={LPC}>{fullMoney(s.lp[hover])}</span></div>
          <div className="flex justify-between gap-8"><span className={dk.muted}>GP cumulative net</span><span style={GPC}>{fullMoney(s.gp[hover])}</span></div>
          <div className="flex justify-between gap-8"><span className={dk.muted}>Property cash this period</span><span>{fullMoney(i.cashFlows[hover])}</span></div>
        </div>
      )}
      <div className={dk.chartLegend}>
        <span><span className="mr-2 inline-block h-[3px] w-7 align-middle" style={{ background: 'var(--lp)' }} />LP</span>
        <span><span className="mr-2 inline-block h-[3px] w-7 align-middle" style={{ background: 'var(--gp)' }} />GP</span>
        {pm && <span>Dashed lines: the plan. Solid lines: {c.caseName}</span>}
      </div>
    </div>
  );
}

/* ───────────── 7 · Downside ───────────── */

function DownsideScene({ c, build, instant, n }: SceneProps) {
  const still = instant || c.reduced;
  const gen = c.app.source === 'generator';
  const sale = c.app.saleProceeds;
  const back = c.ladder?.find(x => x.id === 'back')?.res ?? null;
  const noun = c.plan ? 'this case' : 'plan';
  const title = gen ? S.downsideTitle(back, sale, noun === 'plan' ? 'the plan' : noun) : 'Sensitivity needs the generator cash flow';
  const p = c.model.inputs.periodsPerYear;
  const g = c.grid;
  const sub = !gen ? 'Sale price and hold come from the generator.'
    : build >= 1 ? 'The sale price at which each threshold is met, found by bisection on full engine reruns, to the dollar.'
      : 'LP net IRR as the sale price and the hold change. Every cell is a full rerun of the waterfall; nothing is interpolated.';
  return (
    <div className={dk.slide}>
      <Head n={n} kicker="Downside" title={title} sub={sub} subKey={build >= 1 ? 1 : 0} instant={instant} reduced={c.reduced} />
      {gen && (
        <div className={dk.gridWrap}>
          {g ? <Grid g={g} p={p} still={still} noun={noun} /> : <div className={dk.muted} style={{ fontSize: 20 }}>Running 25 full engine reruns</div>}
        </div>
      )}
      {gen && build >= 1 && <Ladder c={c} sale={sale} still={still} noun={noun} />}
    </div>
  );
}

function Grid({ g, p, still, noun }: { g: GridData; p: number; still: boolean; noun: string }) {
  const vals = g.cells.flat().map(x => x?.lpIRR ?? null).filter((v): v is number => v !== null && Number.isFinite(v));
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const baseV = g.cells[2]?.[2]?.lpIRR ?? null;
  return (
    <>
      <table className={dk.gTable}>
        <thead>
          <tr>
            <th className={dk.gRowLbl}>Sale price</th>
            {g.holds.map((h, j) => <th key={j} style={j === 2 ? { color: 'var(--ink)' } : undefined}>{h === null ? 'n/a' : `${S.yearsText(h, p)} year hold`}</th>)}
          </tr>
        </thead>
        <tbody>
          {g.cells.map((row, r) => (
            <tr key={r}>
              <th className={dk.gRowLbl} style={r === 2 ? { color: 'var(--ink)' } : undefined}>
                {headMoney(g.sales[r])} <span className={dk.muted} style={{ fontSize: 15 }}>{FACTORS[r] === 1 ? noun : `${FACTORS[r] > 1 ? '+' : '−'}${Math.round(Math.abs(FACTORS[r] - 1) * 100)}%`}</span>
              </th>
              {row.map((cell, j) => {
                const v = cell?.lpIRR ?? null;
                const a = v === null || hi === lo ? 0.06 : 0.08 + 0.34 * ((v - lo) / (hi - lo));
                const ring = Math.max(Math.abs(r - 2), Math.abs(j - 2));
                const isBase = r === 2 && j === 2;
                return (
                  <td key={j} className={`${dk.gCell} ${isBase ? dk.gBase : ''} ${still ? '' : dk.rise}`}
                    style={{ background: `rgba(var(--lp-cell), ${a.toFixed(3)})`, ['--d' as string]: `${120 + ring * 130}ms` }}>
                    <div className={dk.gVal}>{v === null ? 'n/a' : irrHead(v)}</div>
                    {isBase
                      ? <div className={dk.gDelta} style={GPC}>{noun}</div>
                      : v !== null && baseV !== null && <div className={dk.gDelta} style={{ color: v - baseV >= 0 ? 'var(--pos)' : 'var(--neg)' }}>{dIrr(v - baseV)}</div>}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className={dk.gNote}>Rows: sale price. Columns: hold. Differences are against the outlined cell.</div>
    </>
  );
}

function Ladder({ c, sale, still, noun }: { c: DeckCtx; sale: number; still: boolean; noun: string }) {
  const items = c.ladder;
  if (!items) return <div className={dk.ladder}><div className={dk.muted} style={{ fontSize: 18 }}>Solving</div></div>;
  const pts = items.filter(it => it.res.kind === 'value').map(it => ({ id: it.id, label: it.label, x: (it.res as { kind: 'value'; x: number }).x, plan: false }));
  const others = items.filter(it => it.res.kind !== 'value');
  const marks = [...pts, { id: 'plan', label: c.plan ? 'This case' : 'Plan', x: sale, plan: true }];
  const xsAll = marks.map(mk => mk.x);
  const lo = Math.min(...xsAll) * 0.9, hi = Math.max(...xsAll) * 1.04;
  const H = 520;
  const Yp = (x: number) => H - ((x - lo) / (hi - lo || 1)) * H;
  // Labels keep 50px apart; ticks stay at their true height.
  const placed = marks.map(mk => ({ ...mk, y: Yp(mk.x), ly: Yp(mk.x) })).sort((a, b) => b.y - a.y);
  let prev = Infinity;
  placed.forEach(mk => { mk.ly = Math.min(mk.y, prev - 50); prev = mk.ly; });
  if (placed.length && placed[placed.length - 1].ly < 12) {
    let floor = 12;
    for (let k = placed.length - 1; k >= 0; k--) { placed[k].ly = Math.max(placed[k].ly, floor); floor = placed[k].ly + 50; }
  }
  return (
    <div className={dk.ladder}>
      <div className={dk.label} style={{ position: 'absolute', top: -46, left: 0 }}>Sale price needed</div>
      <div className={dk.lAxis} />
      {placed.map((mk, i) => (
        <In key={mk.id} off={still} kind="fade" d={i * 170}>
          {mk.plan
            ? <div className={dk.lPlan} style={{ top: mk.y - 1 }} />
            : <div className={dk.lTick} style={{ top: mk.y }} />}
          {Math.abs(mk.ly - mk.y) > 3 && (
            <svg style={{ position: 'absolute', left: 147, top: Math.min(mk.y, mk.ly) - 1, overflow: 'visible' }} width={16} height={Math.abs(mk.ly - mk.y) + 2} aria-hidden="true">
              <line x1={0} y1={mk.y < mk.ly ? 1 : Math.abs(mk.ly - mk.y) + 1} x2={14} y2={mk.y < mk.ly ? Math.abs(mk.ly - mk.y) + 1 : 1} stroke="var(--rule-2)" />
            </svg>
          )}
          <div className={dk.lVal} style={{ top: mk.ly, color: mk.plan ? 'var(--gp-ink)' : undefined }}>{headMoney(mk.x)}</div>
          <div className={dk.lTxt} style={{ top: mk.ly }}>
            <div style={mk.plan ? GPC : undefined}>{mk.label}</div>
            {!mk.plan && <div className={dk.muted} style={{ fontSize: 15 }}>{S.fromPlan(mk.x, sale, noun)}</div>}
          </div>
        </In>
      ))}
      {others.length > 0 && (
        <div className={dk.muted} style={{ position: 'absolute', top: H + 26, left: 0, right: 0, fontSize: 15, lineHeight: 1.5 }}>
          {others.map(o => <div key={o.id}>{o.label}: {o.res.kind === 'always' ? 'met at any sale price' : `not met below ${headMoney((o.res as { kind: 'never'; hi: number }).hi)}`}</div>)}
        </div>
      )}
    </div>
  );
}

/* ───────────── 8 · Integrity and terms ───────────── */

function IntegrityScene({ c, instant, n }: SceneProps) {
  const still = instant || c.reduced;
  const lines = S.integrity(c.model, c.f);
  const terms = termsOf(c.model, c.app);
  const allOk = lines.every(l => l.state !== 'fail');
  return (
    <div className={dk.slide}>
      <Head n={n} kicker="Integrity and terms" title={allOk ? 'Every dollar is accounted for' : 'A reconciliation check did not pass'} instant={instant} reduced={c.reduced} />
      <div className={dk.checks}>
        {lines.map((l, i) => (
          <In key={i} off={still} d={350 + i * 240} className={dk.checkRow}>
            <span className={`${dk.mark} ${l.state === 'ok' ? dk.markOk : l.state === 'fail' ? dk.markFail : dk.markInfo}`} aria-label={l.state === 'ok' ? 'Passes' : l.state === 'fail' ? 'Fails' : 'Note'}>
              {l.state === 'ok' ? <Check size={16} /> : <span style={{ fontSize: 15 }}>{l.state === 'fail' ? '!' : 'i'}</span>}
            </span>
            <div>
              <div className={dk.checkTitle}>{l.title}</div>
              <div className={dk.checkDetail}>{l.detail}</div>
            </div>
          </In>
        ))}
      </div>
      <In off={still} kind="fade" d={500} className={dk.termsBox}>
        <div className={dk.label}>Key terms</div>
        <div className={dk.termGrid}>
          {terms.map(t => (
            <div key={t.k}>
              <div className={dk.label} style={{ fontSize: 12 }}>{t.k}</div>
              <div className={dk.termV}>{t.v}</div>
              <div className={dk.termD}>{t.d}</div>
            </div>
          ))}
        </div>
      </In>
      <In off={still} kind="fade" d={900} className={dk.disclaimer}>
        Illustrative only. Not an offer to sell or a solicitation of an offer to buy any security. Every figure in this presentation is computed live by the waterfall model from the terms shown.
      </In>
    </div>
  );
}

/* ───────────── Appendix ───────────── */

function ScheduleScene({ c, instant, n }: SceneProps) {
  return (
    <div className={dk.slide}>
      <Head n={n} kicker="Appendix" title="Annual distribution schedule" instant={instant} reduced={c.reduced} />
      <In off={instant || c.reduced} kind="fade" d={200} className={dk.appendix}>
        <div style={{ zoom: 1.32 }}><Schedule model={c.model} units="auto" /></div>
      </In>
    </div>
  );
}

function MethodScene({ c, instant, n }: SceneProps) {
  return (
    <div className={dk.slide}>
      <Head n={n} kicker="Appendix" title="How the waterfall works" instant={instant} reduced={c.reduced} />
      <In off={instant || c.reduced} kind="fade" d={200} className={dk.appendix}>
        <div style={{ zoom: 1.18 }}><Methodology model={c.model} /></div>
      </In>
    </div>
  );
}

export const SCENES: SceneDef[] = [
  { id: 'title', name: 'Title', builds: () => 0, View: TitleScene },
  { id: 'returns', name: 'Returns', builds: () => 0, View: ReturnsScene },
  { id: 'tiers', name: 'The waterfall', builds: c => c.f.tiers.filter(t => t.reached).length + 1, View: TiersScene },
  { id: 'years', name: 'Year by year', builds: c => (S.yearCount(c.model) >= 2 ? 2 : 1), View: YearsScene },
  { id: 'promote', name: 'GP promote', builds: c => (S.promoteShown(c.f) ? 2 : 0), View: PromoteScene },
  { id: 'cash', name: 'Cash position', builds: () => 0, View: CashScene },
  { id: 'downside', name: 'Downside', builds: c => (c.app.source === 'generator' ? 1 : 0), View: DownsideScene },
  { id: 'integrity', name: 'Integrity and terms', builds: () => 0, View: IntegrityScene },
  { id: 'schedule', name: 'Appendix: schedule', builds: () => 0, View: ScheduleScene },
  { id: 'method', name: 'Appendix: methodology', builds: () => 0, View: MethodScene },
];
