'use client';
// Exhibit A on the cover: the capital stack of the deal as underwritten, drawn by the exhibit's own component and
// computed by its engine. It pours on load the way the exhibit does, rebuilds in place when the structure changes, and
// each loan's top edge drags, with the exhibit's stop at the leverage ceiling and its marks past it. Figures change by
// crossfade, never by counting, so every figure on screen is one the engine produced.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { computeAll } from '@/lib/capital-stack/engine.ts';
import { defaultState } from '@/lib/capital-stack/model.ts';
import type { CapState } from '@/lib/capital-stack/model.ts';
import { validate } from '@/lib/capital-stack/checks.ts';
import { CrossSection, MORPH_MS, PAGE_GEO, pourEnd } from '../capital-stack-cross/CrossSection';
import type { Geometry, Phase } from '../capital-stack-cross/CrossSection';
import { LiveCtx, NO_LIVE } from '../capital-stack-cross/live';
import type { DragApi, Live } from '../capital-stack-cross/live';
import { applyEdit } from '../capital-stack-cross/edits';
import type { EditKey } from '../capital-stack-cross/edits';
import { clashesOf } from '../capital-stack-cross/clash';
import { Swap } from '../capital-stack-cross/Swap';
import { money, pct, rng } from '../capital-stack-cross/text';
import { reducedNow, useReducedMotion } from '../waterfall-pe/Motion';
import pe from '../waterfall-pe/pe.module.css';
import cap from '../capital-stack-cross/cross.module.css';
import s from './memo.module.css';
import { useWidth } from './useWidth';
import { plainName } from './names';

/** The drawing's geometry for the room it has, as on the exhibit page. */
function geoFor(w: number): Geometry {
  const full = PAGE_GEO.left + PAGE_GEO.colW + 36 + PAGE_GEO.calloutW;
  if (w >= full || w === 0) return PAGE_GEO;
  if (w >= 560) return { ...PAGE_GEO, calloutW: w - PAGE_GEO.left - PAGE_GEO.colW - 36 };
  const left = 52, colW = Math.max(64, Math.round(w * 0.2));
  return { u: 1, left, colW, h: 400, top: 44, calloutW: Math.max(120, w - left - colW - 36), narrow: true };
}

const UNDERWRITTEN = JSON.stringify(defaultState());

export default function LiveStack() {
  const reduced = useReducedMotion();
  const [state, setState] = useState<CapState>(defaultState);
  const [fi, setFi] = useState(0);
  const { ctx, rs } = useMemo(() => computeAll(state), [state]);
  const flags = useMemo(() => validate(state, rs, ctx), [state, rs, ctx]);
  const clash = useMemo(() => clashesOf(rs, ctx, flags), [rs, ctx, flags]);
  const r = rs[fi] ?? rs[0];

  // A line under the drawing: why a typed figure was not taken, or what a button did.
  const [note, setNote] = useState<string | null>(null);
  const noteTimer = useRef(0);
  const say = useCallback((m: string) => {
    setNote(m);
    clearTimeout(noteTimer.current);
    noteTimer.current = window.setTimeout(() => setNote(null), 6000);
  }, []);
  useEffect(() => () => clearTimeout(noteTimer.current), []);

  // The drawing's live context: figures type in place and loans drag, as on the exhibit page. No revision marks here.
  const edit = useCallback((key: EditKey, v: number) => setState(st => applyEdit(st, key, v)), []);
  const [dragging, setDragging] = useState(false);
  const [scaleLock, setScaleLock] = useState<number | null>(null);
  const drag = useMemo<DragApi>(() => ({
    begin: scale => { setScaleLock(scale); setDragging(true); },
    move: fn => setState(st => fn(st)),
    end: () => { setDragging(false); setScaleLock(null); },
  }), []);
  const live = useMemo<Live>(() => ({
    ...NO_LIVE, state, instant: dragging, scaleLock, edit, drag, clash, warn: say,
  }), [state, dragging, scaleLock, edit, drag, clash, say]);

  // The drawing is built in the browser, where its width is known. Until then its room is held empty, which is also
  // how the pour begins, so nothing jumps.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const [wrapRef, w] = useWidth<HTMLDivElement>();
  const geo = geoFor(w);

  // Opening sequence, as on the exhibit page: the section is poured once, after the type has loaded so the font swap
  // never lands mid pour. A slow or missing font holds it back by 600ms at most. Reduced motion draws it at once.
  const [phase, setPhase] = useState<Phase>(() => (reducedNow() ? 'done' : 'pre'));
  const endRef = useRef(0);
  endRef.current = pourEnd(r.segments.length);
  useEffect(() => {
    if (!mounted) return;
    if (reducedNow()) { setPhase('done'); return; }
    let raf1 = 0, raf2 = 0, timer = 0, wait = 0, gone = false;
    const go = () => {
      if (gone) return;
      gone = true;
      clearTimeout(wait);
      raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          setPhase('run');
          timer = window.setTimeout(() => setPhase('done'), endRef.current);
        });
      });
    };
    wait = window.setTimeout(go, 600);
    if (document.fonts?.status === 'loaded') go();
    else document.fonts?.ready.then(go, go);
    return () => { gone = true; clearTimeout(wait); cancelAnimationFrame(raf1); cancelAnimationFrame(raf2); clearTimeout(timer); };
  }, [mounted]);
  useEffect(() => { if (reduced) setPhase('done'); }, [reduced]);

  const interest = r.annualDebtInterest ? rng(r.annualDebtInterest, money) : 'None';
  const changed = JSON.stringify(state) !== UNDERWRITTEN;
  const reset = () => { setState(defaultState()); say('Back to the deal as underwritten.'); };

  // What a screen reader hears after a change settles: the structure and its two answers.
  const summary = `${plainName(r.name)}. Senior loan ${pct(r.seniorLTC)} of cost. Cash from investors ${money(r.lpRequired)}. Interest each year ${interest}.`;
  const [spoken, setSpoken] = useState('');
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const t = window.setTimeout(() => setSpoken(summary), 700);
    return () => clearTimeout(t);
  }, [summary]);

  const c = phase === 'done' ? clash.get(r.id) ?? null : null;
  const loans = r.juniorOn ? 'the top edge of a loan' : 'the top edge of the senior loan';

  return (
    <LiveCtx.Provider value={live}>
      <div className={s.liveHead}>
        <div>
          <p className={s.kicker}>Exhibit A, live</p>
          <h2 className={s.liveTitle}>{state.project.name}, {state.project.location}</h2>
        </div>
        <div className={s.seg} role="group" aria-label="Structure drawn">
          {rs.map((x, i) => (
            <button key={x.id} type="button" aria-pressed={i === fi} onClick={() => setFi(i)}>{plainName(x.name)}</button>
          ))}
        </div>
      </div>

      <dl className={s.figs}>
        <div>
          <dt>Cash from investors</dt>
          <dd className={s.figLp} data-fig="lp"><Swap text={money(r.lpRequired)} /></dd>
        </div>
        <div>
          <dt>Interest each year</dt>
          <dd data-fig="interest"><Swap text={interest} /></dd>
        </div>
      </dl>

      <div className={`${pe.root} ${cap.root} ${s.exhibit}`}>
        <div ref={wrapRef} className={s.draw}>
          {mounted && w > 0 && (
            <CrossSection rs={rs} ctx={ctx} fi={fi} phase={phase} geo={geo} morphMs={reduced ? 0 : MORPH_MS} idPrefix="cover" />
          )}
        </div>
        {c && (
          <div className={cap.clashStrip}>
            <ul>
              {c.lines.map(l => <li key={l}><span className={cap.clashX} aria-hidden>✕</span>{l}</li>)}
            </ul>
          </div>
        )}
      </div>

      <p className={s.caption}>
        Drag {loans} to resize it, or type over a figure with a dotted underline. The gold line is the {pct(ctx.maxCombinedLTC)} leverage ceiling.
        {changed && <> <button type="button" className={s.textBtn} onClick={reset}>Back to the deal as underwritten</button></>}
      </p>
      <p className={s.status} role="status">{note}</p>
      <p className={s.srOnly} aria-live="polite">{spoken}</p>
    </LiveCtx.Provider>
  );
}
