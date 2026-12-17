'use client';
// Side by side. Two structures drawn to one scale, with a ledger between them: every layer by name, each structure's
// figure beside its own column, and the change from one to the other. Under the ground line the ledger carries on
// with the headline figures. Three or more structures, or a phone, get small sections over an aligned table instead.
// Every figure is an engine value or the difference of two. Layers move by transform only, as in the single drawing.
import { Fragment, useState } from 'react';
import type { Context, ScenarioResult, SegmentKey } from '@/lib/capital-stack/engine.ts';
import { EASE_OUT } from '../waterfall-pe/Motion';
import pe from '../waterfall-pe/pe.module.css';
import cap from './cross.module.css';
import { JuniorCost, MORPH_MS, POUR, idsOf, layerAudit, layerName, place, pourEnd, slotsOf, spread } from './CrossSection';
import type { Phase, Placed } from './CrossSection';
import { auditLayers } from './Readout';
import type { AuditKey } from './Readout';
import { DEBT_KEYS, Swatch, bandFill } from './layers';
import { Swap } from './Swap';
import { balanced, covenantMargin, dBps, dMoney, dPts, money, pct, rate2, rng, shortName } from './text';
import { refOf, useLive } from './live';
import { ClashBand, ClashMarks, EditFig, Ghost, Handles, RevTag, ghostJoints, handleDefs } from './marks';

/** The second structure pours this long after the first. */
export const TWIN_OFFSET = 180;
/** Each further structure in the small multiples pours this long after the one before. */
const MULTI_STEP = 90;
/** When the pour of the side by side view is over, for structures of at most n layers. */
export const pairEnd = (n: number, count: number) => pourEnd(n) + (count === 2 ? TWIN_OFFSET : (count - 1) * MULTI_STEP);
/** Narrower than this, the twin sections and their ledger do not fit: the small multiples take over. */
export const TWIN_MIN = 860;

export interface TwinGeo {
  u: number;
  /** Total width. */
  w: number;
  /** Outer margin on each side: dimension string, datum label, first loss bracket. */
  m: number;
  colW: number;
  /** Room between a column and the ledger, for the leaders. */
  lead: number;
  h: number;
  top: number;
}
export function twinGeo(w: number, u = 1, h = 400 * u): TwinGeo {
  const colW = (w >= 1000 * u ? 132 : 120) * u, lead = 40 * u;
  const m = Math.round(Math.min(252 * u, Math.max(96 * u, (w - 2 * (colW + lead) - 388 * u) / 2)));
  return { u, w, m, colW, lead, h, top: 34 * u };
}

/** What the pointer or focus is on: one layer, or the layers behind a headline figure. */
type Hot = { slot: string } | { keys: Set<SegmentKey> } | null;
const isHot = (hot: Hot, p: Placed) => !!hot && ('slot' in hot ? hot.slot === p.slot.id : hot.keys.has(p.slot.key));

/** Contiguous runs of layers that pass a test, as [bottom, top] in dollars. */
function runsOf(ps: Placed[], test: (p: Placed) => boolean): [number, number][] {
  const out: [number, number][] = [];
  ps.forEach(p => {
    if (p.amt <= 0 || !test(p)) return;
    const last = out[out.length - 1];
    if (last && Math.abs(last[1] - p.b) < 1) last[1] = p.b + p.amt; else out.push([p.b, p.b + p.amt]);
  });
  return out;
}

/** One structure's column: the same layers, seams and pour as the single drawing. */
function Column({ r, ps, x, colW, T, H, scale, phase, delay, morphMs, outline, onHot, children }: {
  r: ScenarioResult; ps: Placed[]; x: number; colW: number; T: number; H: number; scale: number; phase: Phase; delay: number;
  morphMs: number; outline: [number, number][]; onHot: (slot: string | null) => void;
  /** Drawn over the layers: the earlier stack, dashed. */
  children?: React.ReactNode;
}) {
  const px = (v: number) => (v / scale) * H;
  const yOf = (v: number) => T + H - px(v);
  const pre = phase === 'pre', run = phase === 'run';
  const present = ps.filter(p => p.amt > 0);
  const order = new Map(present.map((p, k) => [p.slot.id, k]));
  return (
    <div className={cap.col} data-col={r.id} data-h={H} style={{ left: x, width: colW, top: 0, height: T + H }} onMouseLeave={() => onHot(null)} aria-hidden>
      {ps.map(p => (
        <div key={p.slot.id} className={`${cap.layer} ${p.slot.key === 'gap' ? cap.gapFill : ''}`} data-key={p.slot.key} data-amt={p.amt}
          style={{
            ...bandFill(p.slot.key), height: H, top: T,
            transform: `translateY(${(-px(p.b)).toFixed(2)}px) scaleY(${pre ? 0 : (p.amt / scale).toFixed(5)})`,
            transition: run ? `transform ${POUR.layer}ms ${EASE_OUT} ${delay + POUR.first + (order.get(p.slot.id) ?? 0) * POUR.stagger}ms`
              : !pre && morphMs > 0 ? `transform ${morphMs}ms ${EASE_OUT}` : 'none',
          }} />
      ))}
      {ps.map(p => (
        <div key={`s${p.slot.id}`} className={cap.seam}
          style={{
            top: T + H - 1, transform: `translateY(${(-px(p.b + p.amt)).toFixed(2)}px)`, opacity: p.amt > 0 && !pre ? 1 : 0,
            transition: run ? `opacity 300ms ease-out ${delay + POUR.labels}ms` : `transform ${morphMs}ms ${EASE_OUT}, opacity 300ms ease-out`,
          }} />
      ))}
      {present.map(p => (
        <div key={`h${p.slot.id}`} className={cap.hit} style={{ top: yOf(p.b + p.amt), height: Math.max(2, px(p.amt)) }} onMouseEnter={() => onHot(p.slot.id)} />
      ))}
      {outline.map(([a, b], k) => <div key={`hl${k}`} className={cap.hl} style={{ top: yOf(b) - 3, height: px(b - a) + 6 }} />)}
      {children}
    </div>
  );
}

/* ───────────── Headline figures, shared by both layouts ───────────── */

interface Fig {
  k: AuditKey; id: string; label: string; note?: string;
  text: (r: ScenarioResult) => string; raw: (r: ScenarioResult) => number | null; sub?: (r: ScenarioResult) => string;
}
const covSub = (r: ScenarioResult) => !r.covPass ? `✕ short by ${money(r.covShortfall)}`
  : money(covenantMargin(r).amt) === money(0) ? '✓ met, no margin' : `✓ ${money(covenantMargin(r).amt)} to spare`;
const suSub = (r: ScenarioResult) => (balanced(r) ? '✓ balanced' : `✕ ${money(Math.abs(r.gap))} ${r.gap > 0 ? 'short' : 'excess'}`);
function figsOf(rs: ScenarioResult[], ctx: Context): Fig[] {
  const req = rs.every(r => pct(r.covRequiredPct) === pct(rs[0].covRequiredPct)) ? `${pct(rs[0].covRequiredPct)} required` : undefined;
  return [
    { k: 'debt', id: 'debt', label: 'Total debt', text: r => money(r.totalDebt), raw: r => r.totalDebt, sub: r => `Combined LTC ${pct(r.combinedDebtLTC)}` },
    { k: 'debt', id: 'lev', label: 'Total leverage', note: ctx.tdc > 0 ? `Ceiling ${pct(ctx.maxCombinedLTC)}` : undefined, text: r => pct(r.totalLeverage), raw: r => r.totalLeverage },
    { k: 'blend', id: 'blend', label: 'Blended cost of debt', text: r => (r.blendedDebt ? rng(r.blendedDebt, rate2) : 'n/a'), raw: r => (r.blendedDebt ? r.blendedDebt.lo : null) },
    { k: 'cov', id: 'cov', label: 'Lender equity', note: req, text: r => pct(r.covEquityPct), raw: r => r.covEquityPct, sub: covSub },
    { k: 'su', id: 'su', label: 'Sources and uses', text: r => money(r.sources), raw: r => r.sources, sub: suSub },
  ];
}
/** The change between two structures in a headline figure, as text, and the raw difference behind it. */
function figChange(f: Fig, a: ScenarioResult, b: ScenarioResult): { text: string; raw: number | null; none: boolean } {
  const no = { text: 'No change', none: true };
  if (f.id === 'debt') {
    const d = b.totalDebt - a.totalDebt;
    return money(Math.abs(d)) === money(0) ? { ...no, raw: d } : { text: `${dMoney(d)} · ${dPts(b.combinedDebtLTC - a.combinedDebtLTC)}`, raw: d, none: false };
  }
  if (f.id === 'lev') { const d = b.totalLeverage - a.totalLeverage; return pct(Math.abs(d)) === pct(0) ? { ...no, raw: d } : { text: dPts(d), raw: d, none: false }; }
  if (f.id === 'blend') {
    if (!a.blendedDebt || !b.blendedDebt) return { text: 'n/a', raw: null, none: true };
    const d = b.blendedDebt.lo - a.blendedDebt.lo;
    const ranged = a.blendedDebt.hi - a.blendedDebt.lo > 1e-9 || b.blendedDebt.hi - b.blendedDebt.lo > 1e-9;
    return Math.round(Math.abs(d) * 10000) === 0 ? { ...no, raw: d } : { text: `${dBps(d)}${ranged ? ' at the low end' : ''}`, raw: d, none: false };
  }
  if (f.id === 'cov') { const d = b.covEquityPct - a.covEquityPct; return pct(Math.abs(d)) === pct(0) ? { ...no, raw: d } : { text: dPts(d), raw: d, none: false }; }
  const d = b.sources - a.sources;
  return money(Math.abs(d)) === money(0) ? { ...no, raw: d } : { text: dMoney(d), raw: d, none: false };
}

type OnAudit = (i: number, k: AuditKey) => void;
type Open = { id: string; k: AuditKey } | null;

/* ───────────── Two structures: twin sections and the ledger between them ───────────── */

export function Twin({ rs, ctx, phase, keepId = null, geo, morphMs = MORPH_MS, firstLoss = false, open = null, onAudit, ledger = true, compact = false }: {
  rs: ScenarioResult[]; ctx: Context; phase: Phase;
  /** A column that arrives already built (it slides in from the single drawing); the other pours. */
  keepId?: string | null;
  geo: TwinGeo; morphMs?: number; firstLoss?: boolean; open?: Open; onAudit?: OnAudit;
  /** The headline figures under the ground line. */
  ledger?: boolean;
  /** Heads without the share of cost under each lead figure (the stage, where height is short). */
  compact?: boolean;
}) {
  const [a, b] = rs;
  const { u, w: W, m, colW, lead, h: H, top: T } = geo;
  const [hot, setHot] = useState<Hot>(null);
  const live = useLive();
  // The revision the marks compare against: each column's earlier stack dashed, a numbered tag on each figure that moved.
  const refs = [refOf(live, a.id), refOf(live, b.id)];
  const tagN = live.tag, refCtx = live.ref?.ctx ?? null;
  const slots = slotsOf([a, b]);
  const ps = [place(a, slots), place(b, slots)];
  const scale = live.scaleLock ?? Math.max(ctx.tdc, a.stackScale, b.stackScale, refs[0]?.stackScale ?? 0, refs[1]?.stackScale ?? 0, 1);
  const px = (v: number) => (v / scale) * H;
  const yOf = (v: number) => T + H - px(v);
  const xA0 = m, xA1 = m + colW, xB0 = W - m - colW, xB1 = W - m;
  const gx0 = xA1 + lead, gx1 = xB0 - lead, G = gx1 - gx0;

  const pre = phase === 'pre', run = phase === 'run';
  const kept = [a, b].findIndex(r => r.id === keepId);
  const both = kept < 0;
  const lab = POUR.labels + (both ? TWIN_OFFSET : 0), dat = POUR.datum + (both ? TWIN_OFFSET : 0);
  const fadeT = (at: number) => (run ? `opacity 500ms ease-out ${at}ms` : 'opacity 300ms ease-out');
  const later = (at: number): React.CSSProperties => ({ opacity: pre ? 0 : 1, transition: fadeT(at) });
  const moveT = run || pre ? '' : `transform ${morphMs}ms ${EASE_OUT}`;
  /** Moves with a morph and fades in with the labels. */
  const both2 = (at: number): React.CSSProperties => ({ opacity: pre ? 0 : 1, transition: [moveT, fadeT(at)].filter(Boolean).join(', ') });
  const groundPre = both && pre, groundRun = both && run;

  // Ledger rows for the layers, top of the stack first, each set level with its layers and spread so none overlap.
  const rows = slots.map((slot, k) => ({ slot, p: [ps[0][k], ps[1][k]] }));
  const onRows = rows.filter(x => x.p[0].amt > 0 || x.p[1].amt > 0).reverse();
  const rowH = 42 * u;
  const midOf = (p: Placed) => yOf(p.b + p.amt / 2);
  /** Where a leader leaves its layer: level with its row when the row sits within the layer, else the nearest point
   * inside it. Fewer elbows, and two leaders never meet at one point. */
  const anchorOf = (p: Placed, y: number) => {
    const top = yOf(p.b + p.amt), bot = yOf(p.b), inset = Math.min(4 * u, (bot - top) / 2);
    return Math.min(bot - inset, Math.max(top + inset, y));
  };
  const want = onRows.map(x => { const ys = x.p.filter(p => p.amt > 0).map(midOf); return ys.reduce((s, v) => s + v, 0) / ys.length; });
  const ys = spread(want, rowH + 4 * u, T + rowH / 2 - 10 * u, T + H - rowH / 2);
  const yAt = new Map(onRows.map((x, k) => [x.slot.id, ys[k]]));

  const ceiling = ctx.tdc > 0 ? ctx.maxCombinedLTC * ctx.tdc : null;
  const over = scale > ctx.tdc * 1.0001 && ctx.tdc > 0;
  const room = m - (firstLoss ? 68 : 46) * u;
  const ceilLbl = room >= 112 * u ? 'full' : room >= 62 * u ? 'short' : null;
  const outline = (i: number) => {
    const r = [a, b][i];
    const runs = phase === 'done' ? runsOf(ps[i], p => isHot(hot, p)) : [];
    if (open && open.id === r.id) runs.push(...runsOf(ps[i], p => auditLayers(open.k, r).has(p.slot.key)));
    return runs;
  };
  const onHotSlot = (slot: string | null) => setHot(slot ? { slot } : null);
  const isOpen = (r: ScenarioResult, k: AuditKey) => !!open && open.id === r.id && open.k === k;

  // Change marks. A figure carries the tag when its text differs from the same figure at the reference revision.
  const tagOn = (i: number, text: (r: ScenarioResult) => string) => { const rf = refs[i]; return tagN !== null && !!rf && text([a, b][i]) !== text(rf); };
  const tag = (on: boolean) => (on && tagN !== null ? <RevTag n={tagN} what={live.tagLabel ?? undefined} /> : null);
  const refSegs = refs.map(rf => (rf ? new Map(idsOf(rf).map(x => [x.id, x.s])) : null));
  const layerMoved = (i: number, sid: string, p: Placed) => {
    const mp = refSegs[i];
    if (!mp || tagN === null || !p.seg) return false;
    const w = mp.get(sid);
    return !w || money(w.amt) !== money(p.amt) || pct(w.pct) !== pct(p.seg.pct);
  };
  const ctxTag = (now: string, then: string | null) => tag(then !== null && now !== then);
  const ghostOf = (i: number) => {
    const rf = refs[i];
    return rf && phase === 'done' ? <Ghost key={`g${live.ref?.name}`} k={`g${live.ref?.name}`} joints={ghostJoints([a, b][i], rf, (0.75 * scale) / H)} yOf={yOf} left={-8 * u} width={colW + 16 * u} /> : null;
  };
  /** A layer's share of cost, typed over in place where it is the input: a tranche sized by LTC. */
  const layerSub = (i: number, p: Placed): React.ReactNode => {
    const r = [a, b][i];
    const t = p.slot.key === 'senior' ? 'senior' : p.slot.key === 'junior' || p.slot.key === 'pref' ? 'junior' : null;
    const txt = `${pct(p.seg!.pct)} of cost`;
    if (!t || !live.edit || r.sc[t].mode !== 'ltc') return txt;
    return <><EditFig ek={{ k: 'size', id: r.id, t }} text={pct(p.seg!.pct)} /> of cost</>;
  };
  const seniorSub = (r: ScenarioResult): React.ReactNode => {
    const S = r.sc.senior;
    if (S.rateType === 'fixed') return live.edit ? <><EditFig ek={{ k: 'price', id: r.id }} text={rate2(r.seniorRate)} /> fixed</> : 'Fixed rate';
    const base = S.rateType === 'prime' ? 'Prime' : 'SOFR', sp = `${Math.round(r.spread * 10000).toLocaleString('en-US')} bps`;
    return live.edit ? <>{base} + <EditFig ek={{ k: 'price', id: r.id }} text={sp} /></> : `${base} + ${sp}`;
  };
  const priceKey = (r: ScenarioResult) => `${rate2(r.seniorRate)} ${r.sc.senior.rateType} ${Math.round(r.spread * 10000)}`;
  const hasJunior = (r: ScenarioResult) => r.sc.junior.type !== 'none' && !!r.juniorRate;

  const leaders = (i: number, p: Placed, y: number) => {
    if (p.amt <= 0) return null;
    const mid = anchorOf(p, y);
    const x1 = i === 0 ? xA1 + 2 * u : xB0 - 16 * u, xv = i === 0 ? xA1 + 16 * u : xB0 - 16 * u, x2 = i === 0 ? xA1 + 16 * u : gx1 + 6 * u;
    const tr = moveT || 'none';
    return (
      <>
        <span className={cap.lead} style={{ left: x1, width: 14 * u, top: 0, transform: `translateY(${mid.toFixed(2)}px)`, transition: tr }} />
        <span className={cap.leadV} style={{ left: xv, top: 0, transform: `translateY(${Math.min(mid, y).toFixed(2)}px) scaleY(${Math.max(0.001, Math.abs(y - mid)).toFixed(2)})`, transition: tr }} />
        <span className={cap.lead} style={{ left: x2, width: lead - 22 * u, top: 0, transform: `translateY(${y.toFixed(2)}px)`, transition: tr }} />
      </>
    );
  };

  /** One structure's figure in a ledger row: a button to its calculation, or a plain figure where there is none. */
  const side = (i: number, k: AuditKey | null, fig: string, figKey: string, raw: number | null, sub: React.ReactNode, label: string, onFocus?: () => void, tagged = false) => {
    const r = [a, b][i];
    const tg = tag(tagged);
    const figEl = (
      <span className={cap.tFigLine}>
        {i === 1 && tg}
        <span className={cap.tFig} data-fig={`${figKey}:${r.id}`} data-raw={raw ?? ''}><Swap text={fig} /></span>
        {i === 0 && tg}
      </span>
    );
    const subText = typeof sub === 'string' ? sub : null;
    const subEl = sub === null || sub === undefined ? null : <span className={cap.tSub}>{subText !== null ? <Swap text={subText} /> : sub}</span>;
    const cls = `${cap.tSide} ${i ? cap.tSideR : ''}`;
    if (!(k && onAudit)) return <div className={cls}>{figEl}{subEl}</div>;
    const btn = {
      'aria-expanded': isOpen(r, k), 'aria-label': `${label}, ${r.name}: ${fig}${subText ? `, ${subText}` : ''}. Show how it is calculated`,
      onClick: () => onAudit(i, k), onFocus, onBlur: () => setHot(null),
    };
    // An input in the sub line sits outside the button, so it types in place; the figure still opens its calculation.
    if (subEl && subText === null) return <div className={`${cls} ${cap.tSplit}`}><button className={cap.tFigBtn} {...btn}>{figEl}</button>{subEl}</div>;
    return <button className={cls} {...btn}>{figEl}{subEl}</button>;
  };
  const none = (i: number) => <div className={`${cap.tSide} ${i ? cap.tSideR : ''}`}><span className={cap.tNone}>None</span></div>;

  const dLP = b.lpRequired - a.lpRequired;
  const sideW = m + colW + lead;
  const figs = figsOf([a, b], ctx);

  return (
    <div className={cap.twin} style={{ width: W, ['--u' as string]: u }}>
      {/* Each structure's lead figure over its own column, the change between them over the ledger */}
      <div className={cap.tHeads} style={{ gridTemplateColumns: `${sideW}px minmax(0, 1fr) ${sideW}px`, ...later(lab) }}>
        {[a, b].map((r, i) => {
          const head = (
            <button key={r.id} className={`${cap.tHead} ${i ? cap.tHeadR : ''}`} style={{ gridColumn: i ? 3 : 1, gridRow: 1 }}
              aria-expanded={isOpen(r, 'lp')} onClick={() => onAudit?.(i, 'lp')} disabled={!onAudit}
              aria-label={`${r.name}. LP equity required ${money(r.lpRequired)}: show how it is calculated`}
              onMouseEnter={() => setHot({ keys: new Set<SegmentKey>(['lp']) })} onMouseLeave={() => setHot(null)}>
              <span className={cap.tName}>{r.name}</span>
              <span className={cap.tLbl}>LP equity required</span>
              <span className={cap.tHeroLine}>
                {i === 1 && tag(tagOn(1, x => money(x.lpRequired)))}
                <span className={cap.tHero} data-fig={`lpRequired:${r.id}`} data-raw={r.lpRequired}><Swap text={money(r.lpRequired)} /></span>
                {i === 0 && tag(tagOn(0, x => money(x.lpRequired)))}
              </span>
              {!compact && <span className={cap.tSub}><Swap text={`${pct(r.lpPctTDC)} of total cost`} /></span>}
            </button>
          );
          return head;
        })}
        <div className={cap.tMidHead} style={{ gridColumn: 2, gridRow: 1 }}>
          <span className={cap.tLbl}>Change</span>
          <span className={cap.tChange} data-fig="d:lpRequired" data-raw={dLP}><Swap text={money(Math.abs(dLP)) === money(0) ? 'No change' : dMoney(dLP)} /></span>
          <span className={cap.tSub}>{shortName(a.name)} to {shortName(b.name)}</span>
        </div>
      </div>

      <div className={cap.tDraw} style={{ height: T + H + 46 * u }} role="list" aria-label={`Layers of ${a.name} and ${b.name}, top of the stack first`}>
        {/* One ground line under both: the same total development cost */}
        <div className={cap.ground} aria-hidden style={{ left: xA0 - 44 * u, width: xB1 - xA0 + 88 * u, top: T + H, transform: groundPre ? 'scaleX(0)' : 'none', transition: groundRun ? `transform 900ms ${EASE_OUT} ${POUR.ground}ms` : 'none' }} />
        <div className={cap.groundLbl} style={{ left: gx0 - 40 * u, width: G + 80 * u, top: T + H + 16 * u, ...later(lab) }}>
          Uses · total development cost <span className={cap.groundFig} data-fig="tdc" data-raw={ctx.tdc}><EditFig ek={{ k: 'tdc' }} text={money(ctx.tdc)} /></span>
          {ctxTag(money(ctx.tdc), refCtx ? money(refCtx.tdc) : null)}
        </div>

        <Column r={a} ps={ps[0]} x={xA0} colW={colW} T={T} H={H} scale={scale} phase={kept === 0 ? 'done' : phase} delay={0} morphMs={morphMs} outline={outline(0)} onHot={onHotSlot}>{ghostOf(0)}</Column>
        <Column r={b} ps={ps[1]} x={xB0} colW={colW} T={T} H={H} scale={scale} phase={kept === 1 ? 'done' : phase} delay={both ? TWIN_OFFSET : 0} morphMs={morphMs} outline={outline(1)} onHot={onHotSlot}>{ghostOf(1)}</Column>

        {/* Dimension strings on the outer sides, each layer's share of total cost */}
        {[0, 1].map(i => {
          const present = ps[i].filter(p => p.amt > 0);
          const top = present.length ? present[present.length - 1].b + present[present.length - 1].amt : 0;
          const xd = i === 0 ? xA0 - 26 * u : xB1 + 26 * u;
          return (
            <div key={`dim${i}`} aria-hidden>
              <div className={cap.dimLine} style={{ left: xd, top: yOf(top), height: px(top), ...later(lab) }} />
              {present.map(p => (
                <div key={p.slot.id}>
                  <span className={cap.dimTick} style={{ left: xd, top: 0, transform: `translateY(${yOf(p.b + p.amt).toFixed(2)}px) rotate(-45deg)`, ...both2(lab) }} />
                  <span className={cap.dimTxt} style={{
                    left: xd, top: 0, ...both2(lab), opacity: pre || px(p.amt) < 46 * u ? 0 : 1,
                    transform: `translateY(${yOf(p.b + p.amt / 2).toFixed(2)}px) translate(-50%, -50%) rotate(-90deg) translateY(${(i === 0 ? -11 : 11) * u}px)`,
                  }}>{pct(p.seg!.pct)}</span>
                </div>
              ))}
              <span className={cap.dimTick} style={{ left: xd, top: 0, transform: `translateY(${(T + H).toFixed(2)}px) rotate(-45deg)`, ...later(lab) }} />
            </div>
          );
        })}

        {/* First loss: common equity, bracketed on the outer side of each column, off unless switched on */}
        {firstLoss && [0, 1].map(i => {
          const fl = ps[i].filter(p => p.amt > 0 && (p.slot.key === 'tce' || p.slot.key === 'gp' || p.slot.key === 'lp'));
          if (!fl.length) return null;
          const lo = fl[0].b, hi = fl[fl.length - 1].b + fl[fl.length - 1].amt;
          return (
            <div key={`fl${i}`} aria-hidden>
              <div className={`${cap.firstLoss} ${i ? cap.firstLossR : ''}`} style={{ left: i === 0 ? xA0 - 62 * u : xB1 + 53 * u, top: yOf(hi), height: px(hi - lo), ...later(lab) }} />
              <div className={`${cap.flTop} ${i ? cap.flTopR : ''}`} style={i === 0 ? { right: W - (xA0 - 54 * u), top: yOf(hi) - 36 * u, ...later(lab) } : { left: xB1 + 54 * u, top: yOf(hi) - 36 * u, ...later(lab) }}>
                First loss<br /><span className={cap.datumFig}>{money(hi - lo)}</span>
              </div>
            </div>
          );
        })}

        {/* The leverage ceiling across both columns */}
        {ceiling !== null && (
          <div style={later(dat)}>
            <div className={cap.datum} aria-hidden style={{ left: 0, width: Math.max(0, xA0 - 48 * u), top: yOf(ceiling) }} />
            <div className={cap.datum} aria-hidden style={{ left: xA0 - 28 * u, width: colW + 46 * u, top: yOf(ceiling) }} />
            <div className={cap.datum} aria-hidden style={{ left: xB0 - 18 * u, width: colW + 46 * u, top: yOf(ceiling) }} />
            <div className={cap.datum} aria-hidden style={{ left: xB1 + 48 * u, width: Math.max(0, W - xB1 - 48 * u), top: yOf(ceiling) }} />
            {ceilLbl && (
              <div className={cap.datumLbl} style={{ left: 0, top: yOf(ceiling) - 40 * u }}>
                <span className={cap.datumMark} aria-hidden />{ceilLbl === 'full' ? 'Leverage ceiling' : 'Ceiling'}<br />
                <span className={cap.datumFig}><EditFig ek={{ k: 'ceiling' }} text={pct(ctx.maxCombinedLTC)} />{ceilLbl === 'full' ? ' of cost' : ''}</span>
                {ctxTag(pct(ctx.maxCombinedLTC), refCtx ? pct(refCtx.maxCombinedLTC) : null)}
              </div>
            )}
          </div>
        )}
        {over && (
          <div aria-hidden style={later(dat)}>
            <div className={cap.over} style={{ left: xA0 - 8 * u, width: colW + 16 * u, top: yOf(ctx.tdc) }} />
            <div className={cap.over} style={{ left: xB0 - 8 * u, width: colW + 16 * u, top: yOf(ctx.tdc) }} />
            {xA0 >= 140 * u && <div className={cap.overLbl} style={{ left: 0, top: yOf(ctx.tdc) - 8 * u, width: xA0 - 70 * u }}>Uses 100%</div>}
          </div>
        )}

        {/* Clashes: hatched where a structure runs past a limit, the mark in its own margin */}
        {phase === 'done' && [a, b].map((r, i) => {
          const c = live.clash.get(r.id);
          if (!c) return null;
          const x = i === 0 ? xA0 : xB0;
          const pres = ps[i].filter(p => p.amt > 0);
          const topOf = pres.length ? pres[pres.length - 1].b + pres[pres.length - 1].amt : 0;
          const yC = ceiling !== null ? yOf(ceiling) : null;
          // Left of A, the ceiling's label sits above the line; right of B, nothing does.
          const guard = yC === null ? Infinity : i === 0 ? (ceilLbl ? yC - 40 * u : yC) : c.ceilMark ? yC + 6 * u : Infinity;
          return (
            <div key={`cl${r.id}`} className={cap.clashWrap}>
              {c.over !== null && ceiling !== null && <ClashBand lo={ceiling} hi={r.totalDebt + r.prefEquity} yOf={yOf} left={x - 6 * u} width={colW + 12 * u} />}
              {c.excess !== null && <ClashBand lo={ctx.tdc} hi={topOf} yOf={yOf} left={x - 6 * u} width={colW + 12 * u} />}
              {m >= 120 * u && (
                <ClashMarks c={c} yUses={yOf(ctx.tdc)} yCeil={yC} x={i === 0 ? 0 : xB1 + 46 * u} width={m - (firstLoss ? 72 : 50) * u} guard={guard} u={u} />
              )}
            </div>
          );
        })}

        {/* Grips on the top edge of each debt tranche: drag to size it */}
        {phase === 'done' && [a, b].map((r, i) => {
          const topOfKey = (k: SegmentKey) => { const p = ps[i].find(q => q.slot.key === k && q.amt > 0); return p ? p.b + p.amt : null; };
          return <Handles key={`hd${r.id}`} r={r} tdc={ctx.tdc} ceiling={ctx.maxCombinedLTC} defs={handleDefs(r, ctx.tdc, ctx.maxCombinedLTC, topOfKey)}
            x={i === 0 ? xA0 : xB0} w={colW} yOf={yOf} H={H} T={T} scale={scale} />;
        })}

        {/* The ledger rows, with a leader from each column's layer */}
        {rows.map(x => {
          const y = yAt.get(x.slot.id);
          const on = y !== undefined;
          const yy = on ? y! : midOf(x.p[0]);
          const seg = x.p[0].seg ?? x.p[1].seg;
          const d = x.p[1].amt - x.p[0].amt;
          const dp = (x.p[1].seg?.pct ?? 0) - (x.p[0].seg?.pct ?? 0);
          const same = Math.abs(d) < 5000;
          const name = seg ? layerName(seg) : '';
          const k = layerAudit(x.slot.key);
          const focusRow = () => setHot({ slot: x.slot.id });
          return (
            <div key={x.slot.id} role={on ? 'listitem' : undefined} aria-hidden={!on || undefined}
              style={{ opacity: pre || !on ? 0 : 1, transition: run ? `opacity 500ms ease-out ${lab}ms` : `opacity 350ms ease-out${on ? ` ${Math.round(morphMs * 0.5)}ms` : ''}` }}>
              {on && leaders(0, x.p[0], yy)}
              {on && leaders(1, x.p[1], yy)}
              <div className={cap.tRow} data-hot={(!!hot && 'slot' in hot && hot.slot === x.slot.id) || undefined}
                style={{ left: gx0, width: G, top: 0, height: rowH, transform: `translateY(${(yy - rowH / 2).toFixed(2)}px)`, transition: moveT || 'none' }}
                onMouseEnter={focusRow} onMouseLeave={() => setHot(null)}>
                {seg && (
                  <>
                    {x.p[0].amt > 0 ? side(0, k, money(x.p[0].amt), `layer:${x.slot.id}`, x.p[0].amt, layerSub(0, x.p[0]), name, focusRow, layerMoved(0, x.slot.id, x.p[0])) : none(0)}
                    <div className={cap.tMid}>
                      <span className={cap.tLayer}><Swatch k={x.slot.key} /><span className={cap.tLayerName}>{name}</span></span>
                      <span className={`${cap.tDelta} ${same ? cap.tSame : ''}`} data-fig={`d:layer:${x.slot.id}`} data-raw={d}>
                        <Swap text={same ? 'No change' : `${dMoney(d)} · ${dPts(dp)}`} />
                      </span>
                    </div>
                    {x.p[1].amt > 0 ? side(1, k, money(x.p[1].amt), `layer:${x.slot.id}`, x.p[1].amt, layerSub(1, x.p[1]), name, focusRow, layerMoved(1, x.slot.id, x.p[1])) : none(1)}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Under the ground line, the ledger carries on with the headline figures */}
      {ledger && (
        <div className={cap.tLedger} role="list" aria-label="Headline figures" style={{ marginLeft: gx0, width: G, ...later(lab) }}>
          {figs.map(f => {
            const ch = figChange(f, a, b);
            const keys = auditLayers(f.k, a);
            const focusRow = () => setHot({ keys });
            const shown = (r: ScenarioResult) => `${f.text(r)} ${f.sub ? f.sub(r) : ''}`;
            const debtRow = () => setHot({ keys: new Set(DEBT_KEYS) });
            const dSr = b.seniorRate - a.seniorRate, srSame = Math.round(Math.abs(dSr) * 10000) === 0;
            const jBoth = hasJunior(a) && hasJunior(b) && a.juniorIsDebt === b.juniorIsDebt;
            const dJr = jBoth ? b.juniorRate!.lo - a.juniorRate!.lo : 0, jrSame = Math.round(Math.abs(dJr) * 10000) === 0;
            const jRanged = jBoth && (a.juniorRate!.hi - a.juniorRate!.lo > 1e-9 || b.juniorRate!.hi - b.juniorRate!.lo > 1e-9);
            const jSide = (i: number) => {
              const r = [a, b][i];
              if (!hasJunior(r)) return none(i);
              const tg = tag(tagOn(i, x => (hasJunior(x) ? rng(x.juniorRate, rate2) : 'none')));
              return (
                <div className={`${cap.tSide} ${i ? cap.tSideR : ''}`}>
                  <span className={cap.tFigLine}>
                    {i === 1 && tg}
                    <span className={`${cap.tFig} ${cap.tFigSm}`}>{live.edit ? <JuniorCost r={r} /> : <Swap text={rng(r.juniorRate, rate2)} />}</span>
                    {i === 0 && tg}
                  </span>
                  <span className={cap.tSub}>{r.juniorIsDebt ? 'Inside debt' : 'Outside debt'}</span>
                </div>
              );
            };
            return (
              <Fragment key={f.id}>
                {f.id === 'blend' && (
                  <>
                    <div role="listitem" className={`${cap.tRowFlow} ${cap.tRowPrice}`} onMouseEnter={debtRow} onMouseLeave={() => setHot(null)}>
                      {side(0, 'blend', rate2(a.seniorRate), 'srate', a.seniorRate, seniorSub(a), 'Senior rate', debtRow, tagOn(0, priceKey))}
                      <div className={cap.tMid}>
                        <span className={cap.tLayerName}>Senior rate</span>
                        <span className={`${cap.tDelta} ${srSame ? cap.tSame : ''}`}><Swap text={srSame ? 'No change' : dBps(dSr)} /></span>
                      </div>
                      {side(1, 'blend', rate2(b.seniorRate), 'srate', b.seniorRate, seniorSub(b), 'Senior rate', debtRow, tagOn(1, priceKey))}
                    </div>
                    {(hasJunior(a) || hasJunior(b)) && (
                      <div role="listitem" className={`${cap.tRowFlow} ${cap.tRowPrice}`} onMouseEnter={debtRow} onMouseLeave={() => setHot(null)}>
                        {jSide(0)}
                        <div className={cap.tMid}>
                          <span className={cap.tLayerName}>Junior cost</span>
                          <span className={`${cap.tDelta} ${!jBoth || jrSame ? cap.tSame : ''}`}><Swap text={!jBoth ? 'n/a' : jrSame ? 'No change' : `${dBps(dJr)}${jRanged ? ' at the low end' : ''}`} /></span>
                        </div>
                        {jSide(1)}
                      </div>
                    )}
                  </>
                )}
                <div role="listitem" className={cap.tRowFlow} onMouseEnter={focusRow} onMouseLeave={() => setHot(null)}>
                  {side(0, f.k, f.text(a), f.id, f.raw(a), f.sub ? f.sub(a) : null, f.label, focusRow, tagOn(0, shown))}
                  <div className={cap.tMid}>
                    <span className={cap.tLayerName}>{f.label}</span>
                    {f.note && <span className={cap.tNote}>{f.note}</span>}
                    <span className={`${cap.tDelta} ${ch.none ? cap.tSame : ''}`} data-fig={`d:${f.id}`} data-raw={ch.raw ?? ''}><Swap text={ch.text} /></span>
                  </div>
                  {side(1, f.k, f.text(b), f.id, f.raw(b), f.sub ? f.sub(b) : null, f.label, focusRow, tagOn(1, shown))}
                </div>
              </Fragment>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ───────────── Three or more structures, or a phone: small sections over an aligned table ───────────── */

export function Multiples({ rs, ctx, phase, keepId = null, w, u = 1, h = 200 * u, open = null, onAudit, table = true }: {
  rs: ScenarioResult[]; ctx: Context; phase: Phase; keepId?: string | null; w: number; u?: number; h?: number;
  open?: Open; onAudit?: OnAudit; table?: boolean;
}) {
  const n = rs.length;
  const [hot, setHot] = useState<Hot>(null);
  const labelW = Math.round(Math.min(200 * u, Math.max(96 * u, w * 0.3)));
  const cellW = Math.max(88 * u, Math.floor((w - labelW) / n));
  const total = labelW + n * cellW;
  const slots = slotsOf(rs);
  const ps = rs.map(r => place(r, slots));
  const live = useLive();
  const mRefs = rs.map(r => refOf(live, r.id));
  const scale = Math.max(ctx.tdc, ...rs.map(r => r.stackScale), ...mRefs.map(x => x?.stackScale ?? 0), 1);
  const T = 14 * u, H = h;
  const colW = Math.round(Math.min(56 * u, cellW * 0.42));
  const padR = 10 * u;
  const yOf = (v: number) => T + H - (v / scale) * H;
  const pre = phase === 'pre', run = phase === 'run';
  const kept = rs.findIndex(r => r.id === keepId);
  const lab = POUR.labels + (kept < 0 ? (n - 1) * MULTI_STEP : 0);
  const later = (at: number): React.CSSProperties => ({ opacity: pre ? 0 : 1, transition: run ? `opacity 500ms ease-out ${at}ms` : 'opacity 300ms ease-out' });
  const ceiling = ctx.tdc > 0 ? ctx.maxCombinedLTC * ctx.tdc : null;
  const grid = { display: 'grid', gridTemplateColumns: `${labelW}px repeat(${n}, ${cellW}px)` } as React.CSSProperties;
  const onRows = slots.map((slot, k) => ({ slot, p: ps.map(x => x[k]) })).filter(x => x.p.some(p => p.amt > 0)).reverse();
  const figs = figsOf(rs, ctx);
  const isOpen = (r: ScenarioResult, k: AuditKey) => !!open && open.id === r.id && open.k === k;
  const cell = (i: number, k: AuditKey, fig: string, figKey: string, raw: number | null, sub: string | null, label: string, onFocus: () => void, edit?: React.ReactNode) => {
    const r = rs[i];
    const figEl = <span className={cap.mFig} data-fig={`${figKey}:${r.id}`} data-raw={raw ?? ''}><Swap text={fig} /></span>;
    const subEl = sub !== null && <span className={cap.mSub}><Swap text={sub} /></span>;
    const btn = (inner: React.ReactNode) => (onAudit
      ? <button className={cap.mCell} aria-expanded={isOpen(r, k)} aria-label={`${label}, ${r.name}: ${fig}${sub ? `, ${sub}` : ''}. Show how it is calculated`}
          onClick={() => onAudit(i, k)} onFocus={onFocus} onBlur={() => setHot(null)}>{inner}</button>
      : <span className={cap.mCell}>{inner}</span>);
    // An input in the second line sits outside the button, so it types in place.
    if (edit) return <span className={cap.mSplit}>{btn(figEl)}<span className={cap.mSub}>{edit}</span></span>;
    return btn(<>{figEl}{subEl}</>);
  };
  const editSub = (r: ScenarioResult, p: Placed): React.ReactNode => {
    const t = p.slot.key === 'senior' ? 'senior' : p.slot.key === 'junior' || p.slot.key === 'pref' ? 'junior' : null;
    return t && live.edit && r.sc[t].mode === 'ltc' ? <EditFig ek={{ k: 'size', id: r.id, t }} text={pct(p.seg!.pct)} /> : undefined;
  };

  return (
    <div className={total > w ? cap.mScroll : undefined}>
    <div className={cap.multi} style={{ width: total, ['--u' as string]: u }}>
      <div style={{ ...grid, ...later(lab) }}>
        <div className={cap.mCorner}><span className={cap.tLbl}>LP equity required</span></div>
        {rs.map((r, i) => (
          <button key={r.id + i} className={cap.mHead} style={{ paddingRight: padR }} aria-expanded={isOpen(r, 'lp')} onClick={() => onAudit?.(i, 'lp')} disabled={!onAudit}
            aria-label={`${r.name}. LP equity required ${money(r.lpRequired)}: show how it is calculated`}>
            <span className={cap.mName}>{r.name}</span>
            <span className={cap.mHero} data-fig={`lpRequired:${r.id}`} data-raw={r.lpRequired}><Swap text={money(r.lpRequired)} /></span>
          </button>
        ))}
      </div>
      <div style={grid} aria-hidden>
        <div className={cap.mDraw} style={{ height: T + H + 14 * u }}>
          {ceiling !== null && (
            <div style={later(POUR.datum)}>
              <div className={cap.datum} style={{ left: 0, right: 0, top: yOf(ceiling) }} />
              <div className={cap.datumLbl} style={{ left: 0, top: yOf(ceiling) - 22 * u }}>
                <span className={cap.datumMark} />Ceiling <span className={cap.datumFig}>{pct(ctx.maxCombinedLTC)}</span>
              </div>
            </div>
          )}
        </div>
        {rs.map((r, i) => {
          const outline = phase === 'done' ? runsOf(ps[i], p => isHot(hot, p)) : [];
          if (open && open.id === r.id) outline.push(...runsOf(ps[i], p => auditLayers(open.k, r).has(p.slot.key)));
          return (
            <div key={r.id + i} className={cap.mDraw} style={{ height: T + H + 14 * u }}>
              <div className={cap.ground} style={{ left: 0, right: 0, top: T + H, transform: pre && kept < 0 ? 'scaleX(0)' : 'none', transition: run && kept < 0 ? `transform 700ms ${EASE_OUT} ${i * MULTI_STEP}ms` : 'none' }} />
              {ceiling !== null && <div className={cap.datum} style={{ left: 0, right: 0, top: yOf(ceiling), ...later(POUR.datum) }} />}
              <Column r={r} ps={ps[i]} x={cellW - padR - colW} colW={colW} T={T} H={H} scale={scale} phase={kept === i ? 'done' : phase}
                delay={kept < 0 ? i * MULTI_STEP : 0} morphMs={MORPH_MS} outline={outline} onHot={s => setHot(s ? { slot: s } : null)}>
                {mRefs[i] && phase === 'done' && <Ghost key={`g${live.ref?.name}`} k={`g${live.ref?.name}`} joints={ghostJoints(r, mRefs[i]!, (0.75 * scale) / H)} yOf={yOf} left={-6 * u} width={colW + 12 * u} />}
              </Column>
            </div>
          );
        })}
      </div>
      {table && (
        <table className={`${pe.table} ${cap.mTable}`} style={{ width: total, tableLayout: 'fixed', ...later(lab) }}>
          <colgroup><col style={{ width: labelW }} />{rs.map((r, i) => <col key={r.id + i} style={{ width: cellW }} />)}</colgroup>
          <thead><tr><th>Layer</th>{rs.map((r, i) => <th key={r.id + i} style={{ paddingRight: padR }}>{shortName(r.name)}</th>)}</tr></thead>
          <tbody>
            {onRows.map(x => {
              const seg = x.p.find(p => p.seg)!.seg!;
              const name = layerName(seg);
              const k = layerAudit(x.slot.key);
              const focusRow = () => setHot({ slot: x.slot.id });
              return (
                <tr key={x.slot.id} data-hot={(!!hot && 'slot' in hot && hot.slot === x.slot.id) || undefined} onMouseEnter={focusRow} onMouseLeave={() => setHot(null)}>
                  <td className={cap.mLbl}><span className={cap.mLayer}><Swatch k={x.slot.key} /><span>{name}</span></span></td>
                  {x.p.map((p, i) => (
                    <td key={i} style={{ paddingRight: padR }}>
                      {p.amt > 0 ? cell(i, k, money(p.amt), `layer:${x.slot.id}`, p.amt, pct(p.seg!.pct), name, focusRow, editSub(rs[i], p)) : <span className="text-[var(--muted)]">None</span>}
                    </td>
                  ))}
                </tr>
              );
            })}
            <tr className={cap.grp}><td colSpan={n + 1}>Headline figures</td></tr>
            {figs.map(f => {
              const keys = auditLayers(f.k, rs[0]);
              const focusRow = () => setHot({ keys });
              return (
                <tr key={f.id} onMouseEnter={focusRow} onMouseLeave={() => setHot(null)}>
                  <td className={cap.mLbl}>{f.label}{f.note && <span className={cap.mNote}>{f.note}</span>}</td>
                  {rs.map((r, i) => <td key={i} style={{ paddingRight: padR }}>{cell(i, f.k, f.text(r), f.id, f.raw(r), f.sub ? f.sub(r) : null, f.label, focusRow)}</td>)}
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
    </div>
  );
}
