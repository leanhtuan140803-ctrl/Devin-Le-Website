'use client';
// The cascade. Each tier's bar starts where the one above it ends, and its result is set under the bar where its cash
// stops. Below the tiers, the total: its end is the sale price. Drag the gold handle, or use the arrow keys, to change
// the sale price. The engine reruns on every move, and the handle stops briefly at each price where the LP gets its
// capital back or a hurdle clears, the prices the model solves for, the way the capital stack's handles stop at a
// leverage ceiling. Motion is transform and opacity only, ease out; figures crossfade, and while the handle is dragged
// everything follows the pointer at once.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Facts, TierFact } from './facts';
import type { PEInputs, SetApp } from './events';
import { EASE_OUT, FlipBar } from './Motion';
import { Fade } from './Fade';
import { targets } from './Explore';
import { run as runModel, solve, useIdleTasks } from './idle';
import type { Solve } from './idle';
import { returnsTitle, rowLabel, rowTitle, rowVerdict, tiersTitle } from './story';
import { fullMoney, headMoney, share } from './format';
import css from './sky.module.css';

export type IntroPhase = 'pre' | 'run' | 'done';

// Opening sequence (ms), on the capital stack's clock: the first tier pours at 260 ms, as the stack's first layer does,
// and each tier follows the one before 120 ms after it lands. Tier time is proportional to dollars with a floor, so a
// small tier still reads. Then the total draws and the handle appears at its end.
const FIRST_TIER_AT = 260;
const BAR_BUDGET = 1200;
const MIN_TIER = 300;
const CONNECT_MS = 120;
const TOTAL_MS = 520;
const HANDLE_MS = 320;
const MOVE = `transform 400ms ${EASE_OUT}`;

/** Room to the right of the total, so the handle can be dragged up. Held while the handle moves, refitted after. */
const HEADROOM = 1.2;
/** How far past a solved price the pointer travels before the handle lets go of it: the capital stack's detent. */
const DETENT_PX = 22;

export interface Timeline { start: number[]; dur: number[]; total: number; handle: number; end: number }

export function introTimeline(f: Facts | null): Timeline {
  const start: number[] = [], dur: number[] = [];
  if (!f) return { start, dur, total: 0, handle: 0, end: 400 };
  // Every row of the cascade pours in order; a clawback moves cash between the partners and adds nothing.
  const pours = (t: TierFact) => t.reached && t.kind !== 'clawback';
  const n = f.rows.filter(pours).length;
  const min = n ? Math.min(MIN_TIER, (BAR_BUDGET / n) * 0.6) : MIN_TIER;
  const extra = Math.max(0, BAR_BUDGET - n * min);
  let at = FIRST_TIER_AT;
  f.rows.forEach(t => {
    if (!pours(t) || f.distributions <= 0) { start.push(at); dur.push(0); return; }
    const d = min + extra * (t.total / f.distributions);
    start.push(at); dur.push(d);
    at += d + CONNECT_MS;
  });
  const total = n ? at - CONNECT_MS : FIRST_TIER_AT;
  const handle = total + TOTAL_MS - 160;
  return { start, dur, total, handle, end: handle + HANDLE_MS };
}

const Check = () => (
  <svg className={css.check} viewBox="0 0 12 12" aria-hidden="true">
    <path d="M2 6.3 4.8 9 10 3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);


/** A price the handle stops at: where the LP gets its capital back, where a hurdle clears, or the base case price. */
interface Stop { id: string; sale: number; pill: string; chip: string }

/** 1, 2 or 5 times a power of ten. */
function niceStep(x: number): number {
  const p = Math.pow(10, Math.floor(Math.log10(Math.max(1, x))));
  const m = x / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
}
const roundTo = (v: number, q: number) => Math.round(v / q) * q;

interface Grab { id: number; x0: number; v0: number; S: number; W: number; detent: number; max: number; step: number }

export function Cascade({ f, base, phase, app, setApp, startSale, dragging, setDragging }: {
  f: Facts; base: Facts | null; phase: IntroPhase;
  app: PEInputs; setApp: SetApp;
  /** The base case sale price, for its stop and the reset link. */
  startSale: number;
  /** True while the handle is dragged: figures everywhere change at once instead of crossfading. */
  dragging: boolean; setDragging: (on: boolean) => void;
}) {
  const tl = introTimeline(f);
  const run = phase === 'run', pre = phase === 'pre', done = phase === 'done';
  const flip = done && !dragging;
  const gen = app.source === 'generator';
  const sale = app.saleProceeds;
  // Total distributions move one for one with the sale price (to the dollar), so the rest is the operating cash.
  const nonSale = f.distributions - (gen ? sale : 0);

  // The scale: total distributions plus headroom. Held while the handle moves, so the bars stay put under the pointer,
  // and refitted with an animation when it is let go.
  const [lock, setLock] = useState<number | null>(null);
  const fit = Math.max(f.distributions, base?.distributions ?? 0) * (gen ? HEADROOM : 1);
  const S = Math.max(lock ?? fit, gen ? app.totalEquity : 0, 1);
  const xOf = (d: number) => Math.max(0, Math.min(1, d / S));
  const xEnd = xOf(f.distributions);
  const cum: number[] = [];
  f.rows.reduce((a, t) => { cum.push(a); return a + t.total; }, 0);
  // The pinned baseline, matched row by row by key (its rows differ when deal terms changed since it was pinned).
  const bcum = new Map<string, number>();
  base?.rows.reduce((a, t) => { bcum.set(t.key, a); return a + t.total; }, 0);

  const trackRef = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(0);
  useLayoutEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const measure = () => setW(el.getBoundingClientRect().width);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // The prices the handle stops at, solved by bisection on full engine reruns in idle time. None of them depends on
  // the sale price itself, so the key leaves it out and dragging never restarts the search.
  const solveKey = gen ? JSON.stringify({ ...app, saleProceeds: 0 }) : '';
  const solved = useIdleTasks<Solve>(solveKey, () => {
    if (!gen) return [];
    const hi = 50 * app.totalEquity;
    const iters = Math.max(1, Math.ceil(Math.log2(Math.max(2, hi))));   // to the dollar
    const build = (x: number) => runModel({ ...app, saleProceeds: x });
    return targets(app, 0).filter(t => t.id !== 'irr').map(t => solve(build, t.test, 0, hi, iters));
  }, 450);
  const stops: Stop[] = [];
  // Steps clear under the deal terms in effect: the targets test the terms engine's own results.
  const tgs = gen ? targets(app, 0).filter(t => t.id !== 'irr') : [];
  if (gen && solved.results && !solved.stale && solved.results.length === tgs.length) {
    solved.results.forEach((r, k) => {
      if (r.kind !== 'value') return;
      const t = tgs[k];
      if (t.id === 'back') stops.push({ id: t.id, sale: r.x, pill: `LP gets its capital back at ${headMoney(r.x)}`, chip: 'LP capital back' });
      else stops.push({ id: t.id, sale: r.x, pill: `${t.noun[0].toUpperCase()}${t.noun.slice(1)} ${t.verb} at ${headMoney(r.x)}`, chip: t.noun });
    });
  }
  if (gen && !stops.some(s => Math.abs(s.sale - startSale) < 1)) {
    stops.push({ id: 'base', sale: startSale, pill: `Base case price, ${headMoney(startSale)}`, chip: '' });
  }
  const at = stops.find(s => Math.abs(s.sale - sale) < 0.5) ?? null;

  // Pointer: the handle follows the pointer from where it was grabbed, so it never jumps under the finger.
  const g = useRef<Grab | null>(null);
  const touched = useRef(false);
  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !trackRef.current) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.focus({ preventScroll: true });
    const w = trackRef.current.getBoundingClientRect().width || 1;
    g.current = { id: e.pointerId, x0: e.clientX, v0: sale, S, W: w, detent: (DETENT_PX / w) * S, max: Math.max(0, S - nonSale), step: niceStep(S / 2000) };
    touched.current = true;
    setLock(S);
    setDragging(true);
  };
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = g.current;
    if (!d || d.id !== e.pointerId) return;
    const raw = Math.max(0, Math.min(d.max, d.v0 + ((e.clientX - d.x0) / d.W) * d.S));
    // Catch at a stop crossed on the way from where the drag began, until the pointer is DETENT_PX past it.
    let best: Stop | null = null;
    for (const s of stops) {
      const crossed = (d.v0 < s.sale - 0.5 && raw >= s.sale) || (d.v0 > s.sale + 0.5 && raw <= s.sale);
      if (crossed && Math.abs(raw - s.sale) <= d.detent && (!best || Math.abs(raw - s.sale) < Math.abs(raw - best.sale))) best = s;
    }
    const v = best ? best.sale : Math.max(0, Math.min(d.max, roundTo(raw, d.step)));
    setApp(a => (a.saleProceeds === v ? a : { ...a, saleProceeds: v }));
  };
  const onEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = g.current;
    if (!d || d.id !== e.pointerId) return;
    g.current = null;
    setLock(null);
    setDragging(false);
  };

  // Keyboard: arrows step, Shift or Page keys step ten times as far, and a step never jumps a stop. The scale holds
  // through a run of key presses and refits once the keys rest, or at once if the price leaves the track.
  const keyTimer = useRef(0);
  useEffect(() => () => clearTimeout(keyTimer.current), []);
  const onKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const up = e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'PageUp';
    const down = e.key === 'ArrowLeft' || e.key === 'ArrowDown' || e.key === 'PageDown';
    if (!up && !down && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    const q = niceStep(S / 200);
    let v: number;
    if (e.key === 'Home') v = 0;
    else if (e.key === 'End') v = Math.max(0, S - nonSale);
    else {
      const dir = up ? 1 : -1;
      v = roundTo(sale + dir * q * (e.shiftKey || e.key.startsWith('Page') ? 10 : 1), q);
      if (dir > 0 && v <= sale) v += q;
      if (dir < 0 && v >= sale) v -= q;
      const passed = stops.filter(s => (dir > 0 ? s.sale > sale + 0.5 && s.sale <= v + 0.5 : s.sale < sale - 0.5 && s.sale >= v - 0.5)).map(s => s.sale);
      if (passed.length) v = dir > 0 ? Math.min(...passed) : Math.max(...passed);
    }
    v = Math.max(0, v);
    touched.current = true;
    setLock(nonSale + v > S ? (nonSale + v) * HEADROOM : S);
    clearTimeout(keyTimer.current);
    keyTimer.current = window.setTimeout(() => setLock(null), 1100);
    setApp(a => (a.saleProceeds === v ? a : { ...a, saleProceeds: v }));
  };
  const goTo = (v: number) => { touched.current = true; setApp(a => (a.saleProceeds === v ? a : { ...a, saleProceeds: v }), true); };

  // For screen readers: the new answer, once the price rests.
  const [said, setSaid] = useState('');
  useEffect(() => {
    if (!touched.current) return;
    const t = window.setTimeout(() => setSaid(`Sale price ${headMoney(sale)}. ${returnsTitle(f)}. ${tiersTitle(f)}.`), 700);
    return () => clearTimeout(t);
    // f follows the sale price; it is read from the same render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sale]);

  const [tip, setTip] = useState<{ k: number; x: number; y: number } | null>(null);
  const fadeStyle = (delay: number, ms = 300): React.CSSProperties => ({
    opacity: pre ? 0 : 1,
    transition: run ? `opacity ${ms}ms ease-out ${delay}ms` : 'none',
  });
  const moveTr = flip ? MOVE : 'none';
  const pillText = at ? at.pill : `Sale price ${headMoney(sale)}`;
  // Keep the pill on the page when the handle is near either end of the track.
  const pillW = pillText.length * 6.6 + 22;
  const hx = xEnd * W;
  const pillShift = W > 0 ? Math.max(pillW / 2 - hx - 4, Math.min(0, W + 6 - hx - pillW / 2)) : 0;
  const chips = stops.filter(s => s.chip);

  return (
    <div className={css.cascade} onMouseLeave={() => setTip(null)}>
      {f.rows.map((t, k) => {
        const claw = t.kind === 'clawback';
        // A clawback moves promote from the GP to the LP at exit: drawn as an LP band over the end of the cash.
        const left = claw ? Math.max(0, cum[k] - t.lp) / S : cum[k] / S;
        const lpW = Math.max(0, t.lp) / S, gpW = claw ? 0 : t.gp / S;
        const bt = base?.rows.find(x => x.key === t.key);
        const bLeft = bt ? bcum.get(bt.key) ?? 0 : 0;
        const next = f.rows[k + 1];
        const doneAt = tl.start[k] + tl.dur[k];
        const statusAt = t.reached ? doneAt : tl.total;
        const v = rowVerdict(t, f);
        const title = rowTitle(t);
        const endX = xOf(cum[k] + t.total);
        // Under the bar's end when the words fit to its left; otherwise from the start of the track.
        const fits = W > 0 ? endX * W >= v.text.length * 6.4 + (v.ok ? 16 : 0) + 10 : endX >= 0.4;
        return (
          <div key={k} className={css.cRow}
            onMouseMove={e => {
              if (dragging) return;
              const box = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect();
              setTip({ k, x: e.clientX - box.left, y: e.clientY - box.top });
            }}>
            <div className="py-2">
              <div className={`${css.serif} text-[16px] leading-6`}>
                {title.lead && <>{title.lead} </>}<span className="text-[14px]">{title.name}</span>
              </div>
              <div className="text-[12px] leading-5 text-[var(--muted)]">
                {t.kind === 'fees' ? 'To the GP, off the top'
                  : claw ? <>From the <span className="text-[var(--gp-ink)]">GP</span> to the <span className="text-[var(--lp-ink)]">LP</span></>
                  : <>Split <span className="text-[var(--lp-ink)]">LP {share(t.lpSplit)}</span> / <span className="text-[var(--gp-ink)]">GP {share(t.gpSplit)}</span></>}
              </div>
            </div>

            <div className={css.track}>
              <div className={css.baseline} />
              <div className={css.barBox}>
                {bt && bt.total > 0 && (
                  <FlipBar className={css.ghost} left={bLeft / S} width={bt.total / S} enabled={flip} style={{ top: -3, bottom: -3 }} />
                )}
                <div className={css.grow} style={{
                  transform: pre ? 'scaleX(0)' : 'none',
                  transformOrigin: `${left * 100}% 50%`,
                  transition: run && t.reached ? `transform ${tl.dur[k]}ms ${EASE_OUT} ${tl.start[k]}ms` : 'none',
                }}>
                  {lpW > 0 && <FlipBar className={css.segLP} left={left} width={lpW} enabled={flip} />}
                  {gpW > 0 && <FlipBar className={css.segGP} left={left + lpW} width={gpW} enabled={flip} />}
                </div>
              </div>
              {next && next.reached && (
                <div className={css.vLayer} style={{ transform: `translateX(${xOf(cum[k] + t.total) * 100}%)`, transition: moveTr }}>
                  <div className={css.connector} style={{
                    left: -0.5,
                    transform: pre ? 'scaleY(0)' : 'none',
                    transition: run ? `transform ${CONNECT_MS}ms linear ${doneAt}ms` : 'none',
                  }} />
                </div>
              )}
              <div className={css.vLayer} style={{ transform: `translateX(${(fits ? endX : 0) * 100}%)`, transition: moveTr }}>
                <div className={css.verdict} data-side={fits ? 'end' : 'start'} data-ok={v.ok || undefined} style={fadeStyle(statusAt, 400)}>
                  {v.ok && <><Check />{' '}</>}<Fade text={v.text} instant={dragging} />
                </div>
              </div>
            </div>

            <div className={`${css.fade} text-right text-[13px] leading-6`} style={fadeStyle(t.reached ? tl.start[k] : statusAt)}>
              <div><span className="text-[11px] text-[var(--muted)]">LP </span><Fade className="text-[var(--lp-ink)]" text={headMoney(t.lp)} instant={dragging} /></div>
              <div><span className="text-[11px] text-[var(--muted)]">GP </span><Fade className="text-[var(--gp-ink)]" text={t.gp < -0.5 ? `(${headMoney(-t.gp)})` : headMoney(t.gp)} instant={dragging} /></div>
            </div>
          </div>
        );
      })}

      <div className={`${css.cRow} ${css.totalRow}`}>
        <div className="py-2">
          <div className={`${css.serif} text-[16px] leading-6`}>Total distributions</div>
          {gen && (
            <div className="text-[12px] leading-5 text-[var(--muted)]">
              Sale price <Fade className="text-[var(--ink)]" text={headMoney(sale)} instant={dragging} />
            </div>
          )}
        </div>

        <div ref={trackRef} className={css.saleTrack}>
          <div className={css.totalBar} style={{
            transform: `scaleX(${pre ? 0 : xEnd})`,
            transition: run ? `transform ${TOTAL_MS}ms ${EASE_OUT} ${tl.total}ms` : moveTr,
          }} />
          {gen && (
            <div className={css.saleLayer} style={{ opacity: pre ? 0 : 1, transition: run ? `opacity ${HANDLE_MS}ms ease-out ${tl.handle}ms` : 'none' }}>
              {stops.filter(s => s.id !== 'base' || !at || at.id !== 'base').map(s => {
                const x = (nonSale + s.sale) / S;
                if (!(x > 0 && x <= 1)) return null;
                return (
                  <div key={s.id} className={css.vLayer} style={{ transform: `translateX(${x * 100}%)`, transition: moveTr }}>
                    <span className={css.stopTick} data-kind={s.id === 'base' ? 'base' : undefined} />
                  </div>
                );
              })}
              <div className={css.vLayer} style={{ transform: `translateX(${xEnd * 100}%)`, transition: moveTr }}>
                <div className={css.saleHandle} role="slider" tabIndex={0}
                  aria-label="Sale price" aria-valuemin={0} aria-valuemax={Math.round(Math.max(sale, S - nonSale))}
                  aria-valuenow={Math.round(sale)} aria-valuetext={at ? at.pill : headMoney(sale)}
                  data-active={dragging || undefined} data-held={at && at.id !== 'base' ? '' : undefined}
                  onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onEnd} onPointerCancel={onEnd} onLostPointerCapture={onEnd}
                  onKeyDown={onKey}>
                  <span className={css.saleGrip} />
                  <span className={css.saleKnob} />
                  <span className={css.salePill} style={{ transform: `translateX(calc(-50% + ${pillShift}px))` }}>{pillText}</span>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="text-right">
          <Fade className={`${css.serif} text-[18px]`} text={headMoney(f.distributions)} instant={dragging} />
        </div>
      </div>

      {gen && (
        <div className={`${css.caption} noPrint`} style={fadeStyle(tl.handle, 400)}>
          <p>Drag the gold handle to change the sale price. It stops at each price where the LP gets its capital back or {f.rows.length !== f.tiers.length || f.terms ? 'a step clears' : 'a hurdle clears'}.</p>
          {(chips.length > 0 || Math.abs(sale - startSale) >= 0.5) && (
            <div className={css.chips}>
              {chips.map(s => (
                <button key={s.id} className={css.chip} data-on={at?.id === s.id || undefined} onClick={() => goTo(s.sale)}
                  aria-label={`Set the sale price to ${headMoney(s.sale)}: ${s.pill}`}>
                  {s.chip} <span className={css.chipNum}>{headMoney(s.sale)}</span>
                </button>
              ))}
              {Math.abs(sale - startSale) >= 0.5 && (
                <button className={css.linkBtn} onClick={() => goTo(startSale)}>Reset the sale price to {headMoney(startSale)}</button>
              )}
            </div>
          )}
        </div>
      )}
      {base && <div className="noPrint mt-2 text-[12px] text-[var(--muted)]">Dashed outlines show the pinned baseline.</div>}
      <div className={css.srOnly} aria-live="polite">{said}</div>

      {tip && !dragging && f.rows[tip.k] && (
        <div className={css.tip} style={{
          left: tip.x + 14, top: tip.y + 14,
          transform: tip.x > 520 ? 'translateX(calc(-100% - 28px))' : undefined,
        }}>
          <TipBody t={f.rows[tip.k]} total={f.distributions} />
        </div>
      )}
    </div>
  );
}

function TipBody({ t, total }: { t: TierFact; total: number }) {
  return (
    <>
      <div className="mb-1 font-medium">{rowLabel(t)}</div>
      <div className="flex justify-between gap-6"><span className="text-[var(--muted)]">To LP</span><span className="text-[var(--lp-ink)]">{fullMoney(t.lp)}</span></div>
      <div className="flex justify-between gap-6"><span className="text-[var(--muted)]">{t.gp < 0 ? 'From GP' : 'To GP'}</span><span className="text-[var(--gp-ink)]">{fullMoney(t.gp)}</span></div>
      <div className="flex justify-between gap-6 border-t border-[var(--rule)] mt-1 pt-1"><span className="text-[var(--muted)]">Tier total</span><span>{fullMoney(t.total)}</span></div>
      <div className="flex justify-between gap-6"><span className="text-[var(--muted)]">Share of distributions</span><span>{total > 0 ? `${((t.total / total) * 100).toFixed(1)}%` : 'n/a'}</span></div>
      {!t.top && !t.cleared && t.owed > 0.5 && (
        <div className="flex justify-between gap-6"><span className="text-[var(--muted)]">{t.kind === 'gpCatchUp' || t.kind === 'fundCatchUp' ? 'Still owed to GP' : 'Still owed to LP'}</span><span>{fullMoney(t.owed)}</span></div>
      )}
    </>
  );
}
