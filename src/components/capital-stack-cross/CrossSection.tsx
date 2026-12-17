'use client';
// The capital stack drawn as an architect's section: one column to scale against total development cost, senior debt
// poured first at the ground line, LP equity at the top. A dimension string runs up the left, a gold datum marks the
// leverage ceiling, and a callout names every layer. Switching structure rebuilds the column in place: each layer keeps
// its element and moves by transform only (translate and scale), so the motion stays smooth on a 4K screen.
import { useState } from 'react';
import type { Context, ScenarioResult, Segment, SegmentKey } from '@/lib/capital-stack/engine.ts';
import { OTHER_CLASSES } from '@/lib/capital-stack/model.ts';
import { EASE_OUT } from '../waterfall-pe/Motion';
import pe from '../waterfall-pe/pe.module.css';
import cap from './cross.module.css';
import { BAND_NAME, bandLines, money, pct, rate2, rng, spreadText } from './text';
import { ORDER, bandFill } from './layers';
import { Swap } from './Swap';
import { refOf, useLive } from './live';
import { ClashBand, ClashMarks, EditFig, Ghost, Handles, RevTag, ghostJoints, handleDefs } from './marks';
import type { AuditKey } from './Readout';
import { DEBT_KEYS } from './layers';

export type Phase = 'pre' | 'run' | 'done';
/** Opening sequence (ms): the ground line, then each layer from the bottom up, then the datum and the callouts. */
export const POUR = { ground: 0, first: 260, stagger: 120, layer: 760, datum: 1250, labels: 1350 };
export const pourEnd = (n: number) => Math.max(POUR.first + Math.max(0, n - 1) * POUR.stagger + POUR.layer, POUR.labels + 500);
export const MORPH_MS = 900;

export interface Slot { id: string; key: SegmentKey; n: number }
export interface Placed { slot: Slot; seg: Segment | null; b: number; amt: number }

export const idsOf = (r: ScenarioResult) => {
  const count: Record<string, number> = {};
  return r.segments.map(s => { const n = (count[s.key] = (count[s.key] ?? 0) + 1) - 1; return { id: `${s.key}#${n}`, s, n }; });
};

/** Every layer any structure has, by kind and occurrence, in stack order. Stable across structures, so a layer keeps
 * its element when the drawing switches from one structure to another. */
export function slotsOf(rs: ScenarioResult[]): Slot[] {
  const seen = new Map<string, Slot>();
  rs.forEach(r => idsOf(r).forEach(({ id, s, n }) => { if (!seen.has(id)) seen.set(id, { id, key: s.key, n }); }));
  return Array.from(seen.values()).sort((a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key) || a.n - b.n);
}

/** Where each slot sits for one structure. A layer this structure lacks closes to nothing at its place in the order. */
export function place(r: ScenarioResult, slots: Slot[]): Placed[] {
  const by = new Map(idsOf(r).map(x => [x.id, x.s]));
  let run = 0;
  return slots.map(slot => {
    const seg = by.get(slot.id) ?? null;
    const b = run, amt = seg ? seg.amt : 0;
    run += amt;
    return { slot, seg, b, amt };
  });
}

/** The calculation behind a layer's figure. */
export const layerAudit = (k: SegmentKey): AuditKey =>
  k === 'lp' ? 'lp' : k === 'gp' ? 'gp' : DEBT_KEYS.has(k) || k === 'pref' ? 'debt' : 'su';

/** Each layer's amount by slot id, for comparing a structure with an earlier revision of itself. */
export const amtBySlot = (r: ScenarioResult) => new Map(idsOf(r).map(x => [x.id, x.s.amt]));

/** The name a layer goes by on the drawing. Other project sources keep their own label. */
export const layerName = (s: Segment) =>
  s.key === 'grant' || s.key === 'othersrc' || s.key === 'tce' || s.key === 'soft' ? s.label : BAND_NAME[s.key];

/** The second line of a callout: price or role, from the engine's figures. */
export function layerTerms(r: ScenarioResult, s: Segment, ctx: Context): string {
  const S = r.sc.senior;
  switch (s.key) {
    case 'senior': return S.rateType === 'fixed' ? `${rate2(r.seniorRate)} fixed` : `${rate2(r.seniorRate)} · ${spreadText(S.rateType === 'prime' ? 'Prime' : 'SOFR', r.spread)}`;
    case 'junior': return `${rng(r.juniorRate, rate2)} · inside debt`;
    case 'pref': return `${rng(r.juniorRate, rate2)} · outside debt`;
    case 'gp': return `${pct(r.gpShare)} of common equity`;
    case 'lp': return r.lpOverridden ? 'Entered by hand' : `${pct(r.lpShare)} of common equity`;
    case 'gap': return 'Sources short of uses';
    default: {
      const ck = s.key === 'othersrc' ? 'other' : s.key;
      const ln = ctx.otherLines.find(l => l.cls === ck && (l.label || OTHER_CLASSES[ck].label) === s.label);
      if (ck === 'grant') return 'Not repayable · 0% cost';
      if (ck === 'other') return 'Treatment not determined';
      return ln && ln.rate !== null ? `${rate2(ln.rate)} · ${ck === 'soft' ? 'inside debt' : 'inside common equity'}` : 'Rate not entered';
    }
  }
}

/** Junior cost as on the drawing, each end that is an input editable in place. The midpoint case is computed, so it reads only. */
export function JuniorCost({ r }: { r: ScenarioResult }) {
  const J = r.sc.junior, R = r.juniorRate;
  if (!R) return <>n/a</>;
  if (J.rateMode === 'single') return <EditFig ek={{ k: 'jrate', id: r.id, end: 'one' }} text={rate2(R.lo)} />;
  if (J.rangeCase === 'low') return <EditFig ek={{ k: 'jrate', id: r.id, end: 'lo' }} text={rate2(R.lo)} />;
  if (J.rangeCase === 'high') return <EditFig ek={{ k: 'jrate', id: r.id, end: 'hi' }} text={rate2(R.hi)} />;
  if (J.rangeCase === 'mid' || rate2(R.lo) === rate2(R.hi)) return <>{rate2(R.lo)}</>;
  return <><EditFig ek={{ k: 'jrate', id: r.id, end: 'lo' }} text={rate2(R.lo)} /> to <EditFig ek={{ k: 'jrate', id: r.id, end: 'hi' }} text={rate2(R.hi)} /></>;
}

/** A callout's second line with its inputs editable in place: the same words as layerTerms. */
function TermsLine({ r, s, ctx }: { r: ScenarioResult; s: Segment; ctx: Context }) {
  const size = (t: 'senior' | 'junior') => (r.sc[t].mode === 'ltc'
    ? <EditFig ek={{ k: 'size', id: r.id, t }} text={pct(s.pct)} /> : <>{pct(s.pct)}</>);
  const S = r.sc.senior;
  if (s.key === 'senior') return (
    <>{size('senior')} of cost · {S.rateType === 'fixed'
      ? <><EditFig ek={{ k: 'price', id: r.id }} text={rate2(r.seniorRate)} /> fixed</>
      : <>{rate2(r.seniorRate)} · {S.rateType === 'prime' ? 'Prime' : 'SOFR'} + <EditFig ek={{ k: 'price', id: r.id }} text={`${Math.round(r.spread * 10000).toLocaleString('en-US')} bps`} /></>}</>
  );
  if (s.key === 'junior' || s.key === 'pref') return <>{size('junior')} of cost · <JuniorCost r={r} /> · {s.key === 'junior' ? 'inside debt' : 'outside debt'}</>;
  return <>{pct(s.pct)} of cost · {layerTerms(r, s, ctx)}</>;
}

/** Spreads callout centres so none sits closer than gap to the next, inside [lo, hi]. Input is top to bottom. */
export function spread(want: number[], gap: number, lo: number, hi: number): number[] {
  const y = want.slice();
  for (let i = 0; i < y.length; i++) y[i] = Math.max(y[i], i ? y[i - 1] + gap : lo);
  for (let i = y.length - 1; i >= 0; i--) y[i] = Math.min(y[i], i < y.length - 1 ? y[i + 1] - gap : hi);
  for (let i = 0; i < y.length; i++) y[i] = Math.max(y[i], i ? y[i - 1] + gap : lo);
  return y;
}

export interface Geometry {
  /** Unit for type and strokes: 1 on the page, larger on the presentation stage. */
  u: number;
  /** Left margin before the column (datum label, first loss bracket, dimension string). */
  left: number;
  colW: number;
  /** Column height at the drawing's scale. */
  h: number;
  top: number;
  calloutW: number;
  /** Phone width: callout terms wrap to two lines and callouts sit further apart. */
  narrow?: boolean;
}
export const PAGE_GEO: Geometry = { u: 1, left: 164, colW: 176, h: 440, top: 44, calloutW: 296 };

export function CrossSection({ rs, ctx, fi, phase, highlight, firstLoss, geo = PAGE_GEO, morphMs = MORPH_MS, idPrefix = 'xs', keepLayers = false, labelsAt }: {
  rs: ScenarioResult[]; ctx: Context; fi: number; phase: Phase;
  highlight?: Set<SegmentKey> | null; firstLoss?: boolean; geo?: Geometry; morphMs?: number; idPrefix?: string;
  /** The column arrives already built (it slides in from the side by side view): only the labels follow the phase. */
  keepLayers?: boolean;
  /** When the labels arrive, if not on the opening schedule (ms into the run). */
  labelsAt?: number;
}) {
  const { u, left: L, colW, h: H, top: T, calloutW } = geo;
  const r = rs[fi];
  const live = useLive();
  // The revision the change marks compare against: its stack is drawn dashed, and figures that moved carry a tag.
  const ref = refOf(live, r.id);
  const slots = slotsOf(rs);
  const placed = place(r, slots);
  // To scale with everything drawn, the earlier stack included. A drag holds the scale it started with.
  const scale = live.scaleLock ?? Math.max(ctx.tdc, ...rs.map(x => x.stackScale), ref?.stackScale ?? 0, 1);
  const px = (v: number) => (v / scale) * H;
  const yOf = (v: number) => T + H - px(v);           // top based pixel of a dollar height
  const xc = L + colW;                                  // column's right edge
  const W = xc + 36 * u + calloutW;
  const bottomPad = 58 * u;
  // A label centred on the column, kept inside the drawing when the drawing is narrow.
  const centred = (want: number) => { const w = Math.min(W, want); return { left: Math.max(0, Math.min(W - w, L + colW / 2 - w / 2)), width: w }; };
  const [tip, setTip] = useState<{ id: string; y: number } | null>(null);

  const pre = phase === 'pre', run = phase === 'run';
  const lab = labelsAt ?? POUR.labels, dat = labelsAt !== undefined ? Math.max(0, labelsAt - 100) : POUR.datum;
  const lPhase: Phase = keepLayers ? 'done' : phase;
  const lPre = lPhase === 'pre', lRun = lPhase === 'run';
  const present = placed.filter(p => p.amt > 0);
  const order = new Map(present.map((p, k) => [p.slot.id, k]));
  const layerTx = (p: Placed): React.CSSProperties => {
    const k = order.get(p.slot.id) ?? 0;
    return {
      ...bandFill(p.slot.key),
      height: H, top: T,
      transform: `translateY(${(-px(p.b)).toFixed(2)}px) scaleY(${lPre ? 0 : (p.amt / scale).toFixed(5)})`,
      transition: lRun ? `transform ${POUR.layer}ms ${EASE_OUT} ${POUR.first + k * POUR.stagger}ms`
        : lPhase === 'done' && morphMs > 0 ? `transform ${morphMs}ms ${EASE_OUT}` : 'none',
    };
  };
  const later = (at: number): React.CSSProperties => ({
    opacity: pre ? 0 : 1, transition: run ? `opacity 500ms ease-out ${at}ms` : 'opacity 300ms ease-out',
  });
  const move = (extra = ''): string => (run || pre ? 'none' : `transform ${morphMs}ms ${EASE_OUT}${extra}`);
  /** Fades in with the labels on the pour, moves with a morph after it. */
  const laterMove = (at: number): React.CSSProperties => ({
    opacity: pre ? 0 : 1, transition: run ? `opacity 500ms ease-out ${at}ms` : pre ? 'none' : `transform ${morphMs}ms ${EASE_OUT}, opacity 300ms ease-out`,
  });

  // Callouts, top of the stack first.
  const shown = present.slice().reverse();
  const lineH = (geo.narrow ? 62 : 44) * u;
  const ys = spread(shown.map(p => yOf(p.b + p.amt / 2)), lineH, T + lineH / 2 - 8 * u, T + H + 4 * u);
  const yAt = new Map(shown.map((p, k) => [p.slot.id, ys[k]]));

  const ceiling = ctx.tdc > 0 ? ctx.maxCombinedLTC * ctx.tdc : null;
  const over = scale > ctx.tdc * 1.0001 && ctx.tdc > 0;
  const top = present.length ? present[present.length - 1].b + present[present.length - 1].amt : 0;
  // First loss: common equity, from the first equity layer to the top of LP equity.
  const fl = present.filter(p => p.slot.key === 'tce' || p.slot.key === 'gp' || p.slot.key === 'lp');
  const flLo = fl.length ? fl[0].b : 0, flHi = fl.length ? fl[fl.length - 1].b + fl[fl.length - 1].amt : 0;
  // Highlighted layers, as contiguous spans.
  const spans: [number, number][] = [];
  if (highlight) present.forEach(p => {
    if (!highlight.has(p.slot.key)) return;
    const last = spans[spans.length - 1];
    if (last && Math.abs(last[1] - p.b) < 1) last[1] = p.b + p.amt; else spans.push([p.b, p.b + p.amt]);
  });
  const tipSeg = tip ? placed.find(p => p.slot.id === tip.id)?.seg ?? null : null;

  // Change marks against the reference revision.
  const tagN = live.tag, refCtx = live.ref?.ctx ?? null;
  const refSegs = ref ? new Map(idsOf(ref).map(x => [x.id, x.s])) : null;
  const termsOf = (x: ScenarioResult, sg: Segment, c: Context) => `${money(sg.amt)} ${pct(sg.pct)} ${layerTerms(x, sg, c)}`;
  const moved = (p: Placed) => {
    if (!ref || !refSegs || !refCtx || !p.seg || tagN === null) return false;
    const was = refSegs.get(p.slot.id);
    return !was || termsOf(ref, was, refCtx) !== termsOf(r, p.seg, ctx);
  };
  const tagFor = (p: Placed) => moved(p)
    ? <RevTag n={tagN!} what={live.tagLabel ?? undefined} onClick={live.onTag ? () => live.onTag!(r.id, layerAudit(p.slot.key)) : undefined} />
    : null;
  const ctxTag = (now: string, then: string | null) => (tagN !== null && then !== null && now !== then ? <RevTag n={tagN} /> : null);
  const clash = phase === 'done' ? live.clash.get(r.id) ?? null : null;
  const topOfKey = (k: SegmentKey) => { const p = present.find(q => q.slot.key === k); return p ? p.b + p.amt : null; };
  /** The amount on a callout, editable where it is the input itself: a tranche sized by amount, or one sponsor line. */
  const amtFig = (p: Placed) => {
    const t = money(p.amt), k = p.slot.key;
    if (k === 'senior' && r.sc.senior.mode === 'amount') return <EditFig ek={{ k: 'size', id: r.id, t: 'senior' }} text={t} />;
    if ((k === 'junior' || k === 'pref') && r.sc.junior.mode === 'amount') return <EditFig ek={{ k: 'size', id: r.id, t: 'junior' }} text={t} />;
    if (k === 'gp') return <EditFig ek={{ k: 'sponsor' }} text={t} />;
    return t;
  };

  return (
    <div className={`${cap.section} ${geo.narrow ? cap.narrow : ''}`} style={{ width: W, height: T + H + bottomPad, ['--u' as string]: u }} data-structure={r.id}>
      {/* Structure name over the column */}
      <div className={cap.colName} style={{ ...centred(colW + 260 * u), top: 0, ...later(lab) }}>
        <Swap text={r.name} />
      </div>

      {/* Ground line and earth hatch: total development cost, the uses every source must meet. */}
      <div className={cap.ground} style={{ left: L - 44 * u, width: colW + 70 * u, top: T + H, transform: lPre ? 'scaleX(0)' : 'none', transition: lRun ? `transform 700ms ${EASE_OUT} ${POUR.ground}ms` : 'none' }} aria-hidden />
      <div className={cap.groundLbl} style={{ ...centred(colW + 200 * u), top: T + H + 16 * u, ...later(lab) }}>
        Uses · total development cost <span className={cap.groundFig}><EditFig ek={{ k: 'tdc' }} text={money(ctx.tdc)} /></span>
        {ctxTag(money(ctx.tdc), refCtx ? money(refCtx.tdc) : null)}
      </div>

      {/* The column */}
      <div className={cap.col} data-col={r.id} data-h={H} style={{ left: L, width: colW, top: 0, height: T + H }} onMouseLeave={() => setTip(null)}
        role="list" aria-label={`${r.name} capital stack, bottom to top`}>
        {placed.map(p => (
          <div key={p.slot.id} className={`${cap.layer} ${p.slot.key === 'gap' ? cap.gapFill : ''}`} style={layerTx(p)}
            data-key={p.slot.key} data-amt={p.amt} aria-hidden={p.amt <= 0 || undefined} />
        ))}
        {/* 2px seams between layers, drawn over the fills so they never scale */}
        {placed.map(p => (
          <div key={`s${p.slot.id}`} className={cap.seam} aria-hidden
            style={{ top: T + H - 1, transform: `translateY(${(-px(p.b + p.amt)).toFixed(2)}px)`, opacity: p.amt > 0 && !lPre ? 1 : 0, transition: lRun ? `opacity 300ms ease-out ${lab}ms` : `transform ${morphMs}ms ${EASE_OUT}, opacity 300ms ease-out` }} />
        ))}
        {/* Hit targets for hover and keyboard, one per present layer */}
        {present.map(p => {
          const y0 = yOf(p.b + p.amt), hh = Math.max(2, px(p.amt));
          return (
            <div key={`h${p.slot.id}`} role="listitem" tabIndex={0} className={cap.hit} style={{ top: y0, height: hh }}
              aria-label={`${p.seg!.label}: ${money(p.amt)}, ${pct(p.seg!.pct)} of total development cost`}
              onMouseEnter={() => setTip({ id: p.slot.id, y: y0 + hh / 2 })} onFocus={() => setTip({ id: p.slot.id, y: y0 + hh / 2 })} onBlur={() => setTip(null)} />
          );
        })}
        {spans.map(([a, b], k) => (
          <div key={`hl${k}`} className={cap.hl} style={{ top: yOf(b) - 3, height: px(b - a) + 6 }} aria-hidden />
        ))}
        {ref && phase === 'done' && (
          <Ghost key={`g${live.ref?.name}`} k={`g${live.ref?.name}`} joints={ghostJoints(r, ref, (0.75 * scale) / H)} yOf={yOf} left={-8 * u} width={colW + 16 * u} />
        )}
      </div>

      {/* Dimension string: each layer's share of total cost, set along the line as on a drawing */}
      <div className={cap.dimLine} style={{ left: L - 26 * u, top: yOf(top), height: px(top), ...later(lab) }} aria-hidden />
      {present.map(p => {
        const hh = px(p.amt);
        return (
          <div key={`d${p.slot.id}`} aria-hidden>
            <span className={cap.dimTick} style={{ left: L - 26 * u, top: 0, transform: `translateY(${yOf(p.b + p.amt).toFixed(2)}px) rotate(-45deg)`, ...laterMove(lab) }} />
            <span className={cap.dimTxt} style={{
              left: L - 26 * u, top: 0,
              transform: `translateY(${yOf(p.b + p.amt / 2).toFixed(2)}px) translate(-50%, -50%) rotate(-90deg) translateY(${-11 * u}px)`,
              ...laterMove(lab), opacity: pre ? 0 : hh >= 46 * u ? 1 : 0,
            }}>{pct(p.seg!.pct)}</span>
          </div>
        );
      })}
      <span className={cap.dimTick} style={{ left: L - 26 * u, top: 0, transform: `translateY(${(T + H).toFixed(2)}px) rotate(-45deg)`, ...later(lab) }} aria-hidden />

      {/* First loss bracket, off unless switched on */}
      {firstLoss && fl.length > 0 && (
        <div className={cap.firstLoss} style={{ left: L - 62 * u, top: yOf(flHi), height: px(flHi - flLo), transition: move(), ...later(lab) }}>
          <span className={cap.firstLossTxt}>First loss {money(flHi - flLo)}</span>
        </div>
      )}

      {/* Leverage ceiling datum */}
      {ceiling !== null && (
        <div style={later(dat)}>
          {/* broken where it crosses the dimension figures, so they stay legible */}
          <div className={cap.datum} style={{ left: 0, width: Math.max(0, L - 48 * u), top: yOf(ceiling) }} aria-hidden />
          <div className={cap.datum} style={{ left: L - 28 * u, width: xc + 18 * u - (L - 28 * u), top: yOf(ceiling) }} aria-hidden />
          {L >= 120 * u && (
            <div className={cap.datumLbl} style={{ left: 0, top: yOf(ceiling) - 40 * u }}>
              <span className={cap.datumMark} aria-hidden />Leverage ceiling<br />
              <span className={cap.datumFig}><EditFig ek={{ k: 'ceiling' }} text={pct(ctx.maxCombinedLTC)} /> of cost</span>
              {ctxTag(pct(ctx.maxCombinedLTC), refCtx ? pct(refCtx.maxCombinedLTC) : null)}
            </div>
          )}
        </div>
      )}
      {over && (
        <div aria-hidden style={later(dat)}>
          <div className={cap.over} style={{ left: L - 8 * u, width: colW + 16 * u, top: yOf(ctx.tdc) }} />
          {L >= 120 * u && <div className={cap.overLbl} style={{ left: 0, top: yOf(ctx.tdc) - 8 * u, width: L - 70 * u }}>Uses 100%</div>}
        </div>
      )}

      {/* Clashes: drawn as they are, marked where they fail */}
      {clash && (
        <div className={cap.clashWrap}>
          {clash.over !== null && ceiling !== null && <ClashBand lo={ceiling} hi={r.totalDebt + r.prefEquity} yOf={yOf} left={L - 6 * u} width={colW + 12 * u} />}
          {clash.excess !== null && <ClashBand lo={ctx.tdc} hi={top} yOf={yOf} left={L - 6 * u} width={colW + 12 * u} />}
          {L >= 120 * u && (
            <ClashMarks c={clash} yUses={yOf(ctx.tdc)} yCeil={ceiling !== null ? yOf(ceiling) : null} x={0} width={L - (firstLoss ? 72 : 50) * u}
              guard={ceiling !== null ? yOf(ceiling) - 40 * u : Infinity} u={u} />
          )}
        </div>
      )}

      {/* Grips on the top edge of each debt tranche: drag to size it */}
      {phase === 'done' && (
        <Handles r={r} tdc={ctx.tdc} ceiling={ctx.maxCombinedLTC} defs={handleDefs(r, ctx.tdc, ctx.maxCombinedLTC, topOfKey)}
          x={L} w={colW} yOf={yOf} H={H} T={T} scale={scale} />
      )}

      {/* Callouts */}
      {placed.map(p => {
        const y = yAt.get(p.slot.id);
        const on = p.amt > 0 && y !== undefined;
        const mid = on ? yOf(p.b + p.amt / 2) : yOf(p.b);
        const ly = on ? y! : mid;
        const dy = ly - mid;
        const fade: React.CSSProperties = { opacity: pre || !on ? 0 : 1, transition: run ? `opacity 500ms ease-out ${lab}ms` : `opacity 350ms ease-out${on ? ` ${Math.round(morphMs * 0.5)}ms` : ''}` };
        return (
          <div key={`c${p.slot.id}`} style={fade} aria-hidden={!on || undefined}>
            <span className={cap.lead} style={{ left: xc + 2 * u, width: 14 * u, top: 0, transform: `translateY(${mid.toFixed(2)}px)`, transition: move() }} />
            <span className={cap.leadV} style={{ left: xc + 16 * u, top: 0, transform: `translateY(${Math.min(mid, ly).toFixed(2)}px) scaleY(${Math.max(0.001, Math.abs(dy)).toFixed(2)})`, transition: move() }} />
            <span className={cap.lead} style={{ left: xc + 16 * u, width: 14 * u, top: 0, transform: `translateY(${ly.toFixed(2)}px)`, transition: move() }} />
            <div className={cap.callout} style={{ left: xc + 36 * u, width: calloutW, top: 0, transform: `translateY(${(ly - 19 * u).toFixed(2)}px)`, transition: move() }}>
              {p.seg && (
                <>
                  <div className={cap.cLine}>
                    <span className={cap.cHead}><span className={cap.cName}>{layerName(p.seg)}</span>{tagFor(p)}</span>
                    <span className={cap.cAmt} data-fig={`layer:${p.slot.id}`} data-raw={p.amt}>{amtFig(p)}</span>
                  </div>
                  <div className={cap.cTerms}><TermsLine r={r} s={p.seg} ctx={ctx} /></div>
                </>
              )}
            </div>
          </div>
        );
      })}

      {tip && tipSeg && (
        <div className={pe.tip} role="tooltip" id={`${idPrefix}-tip`} style={{ left: xc + 12 * u, top: tip.y, transform: 'translateY(-50%)', zIndex: 30, whiteSpace: 'normal', width: 'max-content', maxWidth: 320 }}>
          <div className="font-medium">{tipSeg.label}</div>
          {tipSeg.note && tipSeg.note !== tipSeg.label && <div className="text-[var(--muted)]">{tipSeg.note}</div>}
          {bandLines(r, tipSeg, ctx).map(l => <div key={l}>{l}</div>)}
        </div>
      )}
    </div>
  );
}

/** The structures as small sections to scale: the picker that rebuilds the main drawing. */
export function Thumbs({ rs, ctx, fi, onPick, label = 'Structure shown in the drawing' }: {
  rs: ScenarioResult[]; ctx: Context; fi: number; onPick: (i: number) => void; label?: string;
}) {
  const scale = Math.max(ctx.tdc, ...rs.map(x => x.stackScale), 1);
  const ceil = ctx.tdc > 0 ? ctx.maxCombinedLTC * ctx.tdc / scale : null;
  return (
    <div role="radiogroup" aria-label={label} className={cap.thumbs}>
      {rs.map((r, i) => {
        let run = 0;
        return (
          <button key={r.id + i} role="radio" aria-checked={i === fi} className={cap.thumb} onClick={() => onPick(i)} title={r.name}>
            <span className={cap.thumbCol} aria-hidden>
              {r.segments.map((s, k) => {
                const b = run / scale; run += s.amt;
                return <span key={k} className={s.key === 'gap' ? cap.gapFill : undefined} style={{ ...bandFill(s.key), position: 'absolute', left: 0, right: 0, bottom: `${(b * 100).toFixed(3)}%`, height: `${((s.amt / scale) * 100).toFixed(3)}%`, boxShadow: 'inset 0 1px 0 var(--surface)' }} />;
              })}
              {ceil !== null && <span className={cap.thumbCeil} style={{ bottom: `${(ceil * 100).toFixed(3)}%` }} />}
            </span>
            <span className={cap.thumbTxt}>
              <span className={cap.thumbName}>{r.name}</span>
              <span className={cap.thumbFig}>LP <span style={{ color: 'var(--x-lp-ink)' }}>{money(r.lpRequired)}</span></span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
