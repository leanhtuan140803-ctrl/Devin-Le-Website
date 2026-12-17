'use client';
// Marks the drawings share. A revision tag, the drawing's triangle with the revision number, beside each figure that
// changed. A figure that edits in place. The earlier stack as dashed lines, the way a drawing shows existing work.
// Grips on the top edge of a debt layer that size it by dragging. A band where a structure clashes with a limit.
import { useEffect, useRef, useState } from 'react';
import type { ScenarioResult } from '@/lib/capital-stack/engine.ts';
import { buildContext, calcScenario } from '@/lib/capital-stack/engine.ts';
import cap from './cross.module.css';
import { applyEdit, specOf } from './edits';
import type { EditKey, EditSpec } from './edits';
import { useLive } from './live';
import type { Clash } from './clash';
import { parse, said, show, tidy } from './num';
import { money, pct } from './text';

/* ───────────── Revision tag ───────────── */

export function RevTag({ n, onClick, what }: { n: number; onClick?: () => void; what?: string }) {
  const digits = String(n).length;
  const body = (
    <>
      <svg viewBox="0 0 20 17" aria-hidden preserveAspectRatio="none"><path d="M10 1.4 L18.6 15.9 L1.4 15.9 Z" /></svg>
      <span>{n}</span>
    </>
  );
  const style = { ['--rev-w' as string]: `${24 + (digits - 1) * 7}` } as React.CSSProperties;
  const title = `Changed in Rev ${n}${what ? `: ${what}` : ''}`;
  return onClick
    ? <button type="button" className={`${cap.rev} noPrint`} style={style} onClick={onClick} title={`${title}. Select for the calculation`}
        aria-label={`Changed in revision ${n}${what ? `: ${what}` : ''}. Show the calculation`}>{body}</button>
    : <span className={`${cap.rev} noPrint`} style={style} role="img" title={title} aria-label={`Changed in revision ${n}${what ? `: ${what}` : ''}`}>{body}</span>;
}

/* ───────────── A figure that edits in place ───────────── */

export function EditFig({ ek, text, className }: { ek: EditKey; text: string; className?: string }) {
  const live = useLive();
  const spec = live.edit && live.state ? specOf(live.state, ek) : null;
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState('');
  const [bad, setBad] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const back = useRef(false);
  useEffect(() => { if (!editing && back.current) { back.current = false; btn.current?.focus(); } }, [editing]);
  if (!spec || !live.edit) return <span className={className}>{text}</span>;
  const s = spec, edit = live.edit;
  const close = (refocus: boolean) => { back.current = refocus; setEditing(false); setBad(false); };
  const read = (): number | null => {
    const v = parse(val, s.kind);
    return v === null || Number.isNaN(v) || v < s.min || v > s.max ? null : v;
  };
  const range = `Enter ${show(s.min, s.kind)} to ${show(s.max, s.kind)}${s.kind === 'pct' ? '%' : s.kind === 'bps' ? ' bps' : ''} for ${s.label.toLowerCase()}.`;
  const commit = (refocus: boolean) => {
    const v = read();
    if (v === null) { setBad(true); live.warn?.(range); return false; }
    if (v !== s.value) edit(ek, v, 'type');
    close(refocus);
    return true;
  };
  if (!editing) {
    return (
      <button ref={btn} type="button" className={`${cap.dimBtn} ${className ?? ''}`} onClick={() => { setVal(show(s.value, s.kind)); setBad(false); setEditing(true); }}
        aria-label={`${s.label}, ${text}. Select to type a new value`} title={`${s.label}: type a new value`}>{text}</button>
    );
  }
  return (
    <span className={`${cap.dimEdit} ${className ?? ''}`}>
      {s.kind === 'money' && '$'}
      <input autoFocus inputMode="decimal" aria-label={s.label} aria-invalid={bad} className={bad ? cap.dimBad : undefined}
        value={val} size={Math.max(3, val.length + 1)} onFocus={e => e.currentTarget.select()}
        onChange={e => { setVal(e.target.value); setBad(false); }}
        onBlur={() => { if (read() === null) close(false); else commit(false); }}
        onKeyDown={e => {
          if (e.key === 'Enter') { e.preventDefault(); commit(true); }
          else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); }
          else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            const from = read() ?? s.value;
            const v = Math.max(s.min, Math.min(s.max, tidy(from + (e.key === 'ArrowUp' ? 1 : -1) * s.step * (e.shiftKey ? 10 : 1), s.kind)));
            setVal(show(v, s.kind)); setBad(false);
            if (v !== s.value) edit(ek, v, 'nudge');
          }
        }} />
      {s.kind === 'pct' ? '%' : s.kind === 'bps' ? ' bps' : ''}
    </span>
  );
}

/* ───────────── The earlier stack, dashed ───────────── */

/** The tops of a structure's layers, in dollars from the ground line. */
export function jointsOf(r: ScenarioResult): number[] {
  let run = 0;
  return r.segments.map(s => (run += s.amt));
}
/** The earlier structure's joints that the current one no longer has. */
export function ghostJoints(r: ScenarioResult, ref: ScenarioResult, tol: number): number[] {
  const cur = jointsOf(r);
  return jointsOf(ref).filter(j => !cur.some(c => Math.abs(c - j) < tol));
}

export function Ghost({ joints, yOf, left, width, k }: { joints: number[]; yOf: (v: number) => number; left: number; width: number; k: string }) {
  if (!joints.length) return null;
  return (
    <div className={`${cap.ghostWrap} noPrint`} data-ghost={k} aria-hidden>
      {joints.map((j, i) => <span key={i} className={cap.ghost} style={{ left, width, transform: `translateY(${yOf(j).toFixed(2)}px)` }} />)}
    </div>
  );
}

/* ───────────── Grips that size a tranche by dragging ───────────── */

export interface HandleDef {
  ek: EditKey;
  /** The tranche's top edge, in dollars from the ground line. */
  top: number;
  /** The input value at which total leverage meets the ceiling, if the drag can cross it. */
  stop: number | null;
  /** The input as a figure, for the label beside the grip. */
  text: string;
}

/** How far past the ceiling the pointer must travel before the layer follows it through. */
const DETENT_PX = 22;

/** The grips that size the tranches of one structure. r and its scale are the drawing's. */
export function Handles({ r, tdc, ceiling, defs, x, w, yOf, H, T, scale, coarse }: {
  r: ScenarioResult; tdc: number; ceiling: number; defs: HandleDef[]; x: number; w: number; yOf: (v: number) => number;
  H: number; T: number; scale: number; coarse?: boolean;
}) {
  const live = useLive();
  if (!live.drag || !live.edit || !live.state || !(tdc > 0)) return null;
  return <>{defs.map(d => <Handle key={JSON.stringify(d.ek)} d={d} r={r} tdc={tdc} ceiling={ceiling} x={x} w={w} yOf={yOf} H={H} T={T} scale={scale} coarse={coarse} />)}</>;
}

function Handle({ d, r, tdc, ceiling, x, w, yOf, H, T, scale, coarse }: {
  d: HandleDef; r: ScenarioResult; tdc: number; ceiling: number; x: number; w: number; yOf: (v: number) => number;
  H: number; T: number; scale: number; coarse?: boolean;
}) {
  const live = useLive();
  const spec = live.state ? specOf(live.state, d.ek) : null;
  const drag = useRef<{ y0: number; v0: number; last: number; scale: number } | null>(null);
  const [active, setActive] = useState(false);
  const [held, setHeld] = useState(false);
  if (!spec || !live.drag || !live.edit) return null;
  const s: EditSpec = spec, api = live.drag, edit = live.edit;
  const unit = (v: number) => (s.kind === 'pct' ? v * tdc : v);
  const minV = s.step;
  /** The highest value whose stack still fits the drawing at this scale. */
  const fits = (v: number) => {
    if (!live.state) return false;
    const next = applyEdit(live.state, d.ek, v);
    const sc = next.scenarios.find(x => x.id === r.id);
    return !!sc && calcScenario(sc, buildContext(next)).stackScale <= scale * (1 + (T - 6) / H);
  };
  const valueAt = (clientY: number): { v: number; held: boolean } => {
    const g = drag.current!;
    const perPx = g.scale / H;
    const raw = g.v0 + ((g.y0 - clientY) * perPx) / (s.kind === 'pct' ? tdc : 1);
    const snap = (v: number) => tidy(Math.round(v / s.step) * s.step, s.kind);
    if (d.stop !== null && g.v0 < d.stop - 1e-9 && raw > d.stop) {
      const detent = (DETENT_PX * perPx) / (s.kind === 'pct' ? tdc : 1);
      if (raw <= d.stop + detent) return { v: d.stop, held: true };
    }
    return { v: Math.max(minV, Math.min(s.max, snap(raw))), held: false };
  };
  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.focus({ preventScroll: true });
    drag.current = { y0: e.clientY, v0: s.value, last: s.value, scale };
    api.begin(scale);
    setActive(true);
  };
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = drag.current;
    if (!g) return;
    const { v, held: h } = valueAt(e.clientY);
    setHeld(h);
    if (v === g.last) return;
    if (v > g.last && !fits(v)) return;
    g.last = v;
    api.move(st => applyEdit(st, d.ek, v));
  };
  const onUp = () => {
    if (!drag.current) return;
    drag.current = null;
    setActive(false); setHeld(false);
    api.end();
  };
  const onKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const k = e.key;
    const dir = k === 'ArrowUp' || k === 'ArrowRight' || k === 'PageUp' ? 1 : k === 'ArrowDown' || k === 'ArrowLeft' || k === 'PageDown' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    let v = tidy(s.value + dir * s.step * (k.startsWith('Page') ? 10 : 1), s.kind);
    if (dir > 0 && d.stop !== null && s.value < d.stop - 1e-9 && v > d.stop + 1e-9) v = d.stop;
    v = Math.max(minV, Math.min(s.max, v));
    if (v > s.value && !fits(v)) return;
    if (v !== s.value) edit(d.ek, v, 'nudge');
  };
  const y = yOf(d.top);
  const hh = coarse ? 30 : 16;
  const atCeil = d.stop !== null && Math.abs(s.value - d.stop) < 1e-9;
  const pill = held ? `At the ${pct(ceiling)} ceiling · keep dragging to pass it` : `${s.label} ${d.text}`;
  return (
    <div className={`${cap.handle} noPrint`} data-active={active || undefined} data-held={held || undefined}
      style={{ left: x - 12, width: w + 24, top: y - hh / 2, height: hh }}
      role="slider" tabIndex={0} aria-orientation="vertical" aria-label={s.label}
      aria-valuemin={s.kind === 'pct' ? 0 : s.min} aria-valuemax={s.kind === 'pct' ? s.max * 100 : s.max}
      aria-valuenow={s.kind === 'pct' ? +(s.value * 100).toFixed(4) : s.value}
      aria-valuetext={`${d.text}${atCeil ? ', at the leverage ceiling' : ''}`}
      title={`Drag to change ${s.label.toLowerCase()}, or use the arrow keys`}
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onLostPointerCapture={onUp} onKeyDown={onKey}>
      <span className={cap.grip} style={{ left: 12, width: w }} aria-hidden />
      <span className={cap.knob} style={{ left: 12 - 4 }} aria-hidden />
      <span className={cap.knob} style={{ left: 12 + w - 4 }} aria-hidden />
      <span className={cap.hPill} aria-hidden>{pill}</span>
    </div>
  );
}

/** The value of a tranche's input at which total leverage meets the ceiling, from the engine's own figures. */
export function stopFor(r: ScenarioResult, t: 'senior' | 'junior', ceiling: number, tdc: number, kind: 'pct' | 'money'): number {
  const mine = t === 'senior' ? r.seniorAmt : r.juniorAmt;
  const others = r.totalLeverage * tdc - mine;
  const amt = ceiling * tdc - others;
  return kind === 'pct' ? tidy(amt / tdc, 'pct') : Math.round(amt);
}

/** The grips for one structure: the senior top edge, and the junior tranche's when there is one. */
export function handleDefs(r: ScenarioResult, tdc: number, ceiling: number, topOf: (key: 'senior' | 'junior' | 'pref') => number | null): HandleDef[] {
  const out: HandleDef[] = [];
  const S = r.sc.senior, J = r.sc.junior;
  const st = topOf('senior');
  if (st !== null) {
    const kind = S.mode === 'ltc' ? 'pct' : 'money';
    out.push({ ek: { k: 'size', id: r.id, t: 'senior' }, top: st, stop: stopFor(r, 'senior', ceiling, tdc, kind), text: kind === 'pct' ? pct(r.seniorLTC) : money(r.seniorAmt) });
  }
  if (J.type !== 'none') {
    const jt = topOf(r.juniorIsDebt ? 'junior' : 'pref');
    if (jt !== null) {
      const kind = J.mode === 'ltc' ? 'pct' : 'money';
      out.push({ ek: { k: 'size', id: r.id, t: 'junior' }, top: jt, stop: stopFor(r, 'junior', ceiling, tdc, kind), text: kind === 'pct' ? pct(r.juniorLTC) : money(r.juniorAmt) });
    }
  }
  return out;
}

/* ───────────── Clash band ───────────── */

/** A hatched band between two heights where a structure runs past a limit. */
export function ClashBand({ lo, hi, yOf, left, width }: { lo: number; hi: number; yOf: (v: number) => number; left: number; width: number }) {
  const top = yOf(hi), h = yOf(lo) - top;
  if (!(h > 0.5)) return null;
  return <div className={cap.clashBand} style={{ left, width, top, height: h }} aria-hidden />;
}

/** A clash's short marks in a margin: one at the 100% line and one under the ceiling. When the first would run into
 * what sits above the ceiling (its label, or the second mark), both stack under the ceiling instead. */
export function ClashMarks({ c, yUses, yCeil, x, width, guard, u }: {
  c: Clash; yUses: number; yCeil: number | null; x: number; width: number; guard: number; u: number;
}) {
  const topY = yUses + 8 * u;
  const fits = !c.topMark || yCeil === null || topY + 34 * u <= guard;
  const under = [c.ceilMark, fits ? null : c.topMark].filter((t): t is string => !!t);
  return (
    <>
      {c.topMark && fits && <div className={cap.clashLbl} style={{ left: x, top: topY, width }}>{c.topMark}</div>}
      {under.length > 0 && yCeil !== null && (
        <div className={cap.clashLbl} style={{ left: x, top: yCeil + 6 * u, width }}>{under.map(t => <div key={t}>{t}</div>)}</div>
      )}
    </>
  );
}

/** The sentence form of a value, for a status line. */
export const saidOf = (spec: EditSpec, v: number) => said(v, spec.kind);
