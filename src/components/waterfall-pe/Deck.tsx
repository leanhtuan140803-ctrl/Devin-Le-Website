'use client';
// Presentation mode: a full screen deck for a live pitch. One fixed 1920 × 1080 stage, scaled to the screen.
// Every figure comes from the engine. The what-if bar reruns the engine on a stress case; the inputs never change.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Model } from '@/lib/waterfall/model.ts';
import { facts } from './facts';
import type { Facts } from './facts';
import { modelOf } from './terms';
import type { PEInputs } from './events';
import { STRESS_CASES, targets } from './Explore';
import type { Target } from './Explore';
import { once, run, solve, useIdleTasks } from './idle';
import type { Solve } from './idle';
import { axes, computeRow } from './Sensitivity';
import type { Cell } from './Sensitivity';
import { Audit } from './Headline';
import type { AuditKey } from './Headline';
import { useReducedMotion } from './Motion';
import { SCENES } from './DeckScenes';
import type { DeckCtx, GridData, LadderItem } from './DeckScenes';
import { dIrr, irrHead } from './format';
import css from './sky.module.css';
import dk from './skydeck.module.css';

const W = 1920, H = 1080;
const OUT_MS = 400;
const IDLE_MS = 2600;
/** Memo is the light palette, Boardroom the dark one. The deck uses whatever the page is set to. */
export type Theme = 'light' | 'dark';

type LockNav = Navigator & { keyboard?: { lock?: (keys?: string[]) => Promise<void>; unlock?: () => void } };

/** Full screen. Where the browser allows it, Escape stays with the deck (hold Escape to leave full screen). */
export function enterFullscreen() {
  const el = document.documentElement;
  if (document.fullscreenElement || !el.requestFullscreen) return;
  el.requestFullscreen()
    .then(() => (navigator as LockNav).keyboard?.lock?.(['Escape']).catch(() => {}))
    .catch(() => { /* not allowed here: the deck still runs in the window */ });
}
export function leaveFullscreen() {
  (navigator as LockNav).keyboard?.unlock?.();
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
}

interface Pos { s: number; b: number; instant: boolean; dir: 1 | -1; seq: number }

const NEXT = new Set(['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter', 'n', 'N']);
const BACK = new Set(['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace', 'p', 'P']);

function ladderLabel(t: Target): string {
  if (t.id === 'back') return 'LP capital back (1.00x)';
  return `${t.noun} ${t.verb}`;
}

export function Deck({ app, model, f, deal, meta, today, theme, onExit }: {
  app: PEInputs; model: Model; f: Facts; deal: string; meta: string; today: string;
  theme: Theme; onExit: () => void;
}) {
  const reduced = useReducedMotion();
  const rootRef = useRef<HTMLDivElement>(null);

  // Fit the stage to the screen, letterboxed.
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const fit = () => setScale(Math.min(window.innerWidth / W, window.innerHeight / H));
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  // The page behind does not scroll, and keys go to the deck.
  useEffect(() => {
    const el = document.documentElement, prev = el.style.overflow;
    el.style.overflow = 'hidden';
    rootRef.current?.focus();
    return () => { el.style.overflow = prev; };
  }, []);

  /* ── What if: a stress case rerun through the engine ── */
  const [caseIdx, setCaseIdx] = useState<number | null>(null);
  const caseDef = caseIdx === null ? null : STRESS_CASES[caseIdx];
  const caseApp = useMemo(() => (caseDef ? caseDef.make(app) : null), [caseDef, app]);
  const caseModel = useMemo(() => (caseApp ? modelOf(caseApp) : null), [caseApp]);
  const caseF = useMemo(() => (caseModel ? facts(caseModel) : null), [caseModel]);
  const onCase = !!(caseDef && caseApp && caseModel && caseF);
  const curApp = onCase ? caseApp! : app, curModel = onCase ? caseModel! : model, curF = onCase ? caseF! : f;

  // Engine reruns in idle time: what-if previews for the plan, then the downside grid and the sale price ladder
  // for whatever is on screen. Stale results are never shown.
  const previews = useIdleTasks<Facts | null>(JSON.stringify(app),
    () => STRESS_CASES.map(cd => once(() => { const a = cd.make(app); return a ? run(a) : null; })), 300);
  const gen = curApp.source === 'generator';
  const gridRun = useIdleTasks<(Cell | null)[]>(JSON.stringify(curApp), () => {
    if (!gen) return [];
    const { sales, holds } = axes(curApp);
    return sales.map(sale => once(() => computeRow(curApp, sale, holds)));
  }, 350);
  const grid: GridData | null = gen && gridRun.results && !gridRun.stale ? { ...axes(curApp), cells: gridRun.results } : null;
  const ladderTargets = useMemo(() => targets(curApp, 0).filter(t => t.id !== 'irr'), [curApp]);
  // The thresholds do not depend on the sale price itself, so the key leaves it out.
  const ladderRun = useIdleTasks<Solve>(JSON.stringify({ ...curApp, saleProceeds: 0 }), () => {
    if (!gen) return [];
    const hi = 50 * curApp.totalEquity;
    const iters = Math.max(1, Math.ceil(Math.log2(hi)));   // to the dollar
    const build = (x: number) => run({ ...curApp, saleProceeds: x });
    return ladderTargets.map(t => solve(build, t.test, 0, hi, iters));
  }, 450);
  const ladder: LadderItem[] | null = gen && ladderRun.results && !ladderRun.stale && ladderRun.results.length === ladderTargets.length
    ? ladderTargets.map((t, k) => ({ id: t.id, label: ladderLabel(t), res: ladderRun.results![k] }))
    : null;

  /* ── Navigation ── */
  const [pos, setPos] = useState<Pos>({ s: 0, b: 0, instant: false, dir: 1, seq: 0 });
  const [leaving, setLeaving] = useState<Pos | null>(null);
  const posRef = useRef(pos);
  posRef.current = pos;
  useEffect(() => {
    if (!leaving) return;
    const id = window.setTimeout(() => setLeaving(null), OUT_MS + 40);
    return () => clearTimeout(id);
  }, [leaving]);

  const guard = useRef<(() => boolean) | null>(null);
  const register = useCallback((fn: () => boolean) => {
    guard.current = fn;
    return () => { if (guard.current === fn) guard.current = null; };
  }, []);
  const [audit, setAudit] = useState<AuditKey | null>(null);
  const openAudit = useCallback((k: AuditKey) => setAudit(k), []);
  const closeAudit = () => { setAudit(null); rootRef.current?.focus(); };

  const ctx: DeckCtx = {
    app: curApp, model: curModel, f: curF,
    plan: onCase ? { model, f } : null,
    caseName: onCase ? caseDef!.name : null,
    deal: deal.trim() || 'Equity waterfall', meta, today, reduced, scale,
    grid, ladder, openAudit, register,
  };
  const ctxRef = useRef(ctx);
  ctxRef.current = ctx;
  const buildsOf = (s: number) => SCENES[s].builds(ctxRef.current);

  const go = useCallback((s: number, b: number, instant: boolean) => {
    const p = posRef.current;
    if (s === p.s) { const nx = { ...p, b, instant }; posRef.current = nx; setPos(nx); return; }
    const dir: 1 | -1 = s > p.s ? 1 : -1;
    setLeaving({ ...p, dir });
    const nx: Pos = { s, b, instant, dir, seq: p.seq + 1 };
    posRef.current = nx;
    setPos(nx);
    setAudit(null);
  }, []);
  // Forward plays the next build. Back shows the previous state at once, fully built, never replayed.
  const next = () => {
    if (guard.current?.()) return;
    const p = posRef.current, nb = buildsOf(p.s);
    if (p.b < nb) go(p.s, p.b + 1, false);
    else if (p.s < SCENES.length - 1) go(p.s + 1, 0, false);
  };
  const back = () => {
    const p = posRef.current, b = Math.min(p.b, buildsOf(p.s));
    if (b > 0) go(p.s, b - 1, true);
    else if (p.s > 0) go(p.s - 1, buildsOf(p.s - 1), true);
  };

  /* ── Overlays and chrome ── */
  const [bar, setBar] = useState(false);
  const [help, setHelp] = useState(false);
  const [black, setBlack] = useState(false);
  const [jump, setJump] = useState('');
  const [idle, setIdle] = useState(false);
  const [fs, setFs] = useState(false);
  useEffect(() => {
    const on = () => setFs(!!document.fullscreenElement);
    on();
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);
  useEffect(() => {
    let id = window.setTimeout(() => setIdle(true), IDLE_MS);
    const wake = () => { setIdle(false); clearTimeout(id); id = window.setTimeout(() => setIdle(true), IDLE_MS); };
    window.addEventListener('mousemove', wake);
    window.addEventListener('pointerdown', wake);
    return () => { clearTimeout(id); window.removeEventListener('mousemove', wake); window.removeEventListener('pointerdown', wake); };
  }, []);
  useEffect(() => {
    if (!jump) return;
    const id = window.setTimeout(() => setJump(''), 3000);
    return () => clearTimeout(id);
  }, [jump]);

  const applyCase = (i: number | null) => {
    if (i !== null && !STRESS_CASES[i]?.make(app)) return;
    setCaseIdx(i);
    setBar(false);
  };

  // After a mouse click on a control, keys go back to the deck, so Space and Enter keep advancing the slides.
  const tap = (fn: () => void) => (e: React.MouseEvent) => { fn(); if (e.detail > 0) rootRef.current?.focus(); };

  const onKey = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target as HTMLElement | null;
    if (t?.closest?.('input, textarea, select')) return;
    const k = e.key;
    if (k === 'F5') { e.preventDefault(); return; }   // a clicker's start key must not reload the page
    if (k === 'Escape') {
      e.preventDefault();
      if (help) setHelp(false);
      else if (audit) closeAudit();
      else if (bar) setBar(false);
      else if (black) setBlack(false);
      else if (jump) setJump('');
      else onExit();
      return;
    }
    if (help) { if (k === '?' || k === 'h' || k === 'H' || NEXT.has(k) || BACK.has(k)) { e.preventDefault(); setHelp(false); } return; }
    if (black) { if (k === 'b' || k === 'B' || k === '.' || NEXT.has(k) || BACK.has(k)) { e.preventDefault(); setBlack(false); } return; }
    if (k === 'b' || k === 'B' || k === '.') { e.preventDefault(); setBlack(true); return; }
    if (audit) { if (NEXT.has(k) || BACK.has(k)) { e.preventDefault(); closeAudit(); } return; }
    if (k === 'f' || k === 'F') { e.preventDefault(); if (document.fullscreenElement) leaveFullscreen(); else enterFullscreen(); return; }    if (k === '?' || k === 'h' || k === 'H') { e.preventDefault(); setHelp(true); return; }
    if (k === 'w' || k === 'W') { e.preventDefault(); setBar(v => !v); setJump(''); return; }
    if (/^[0-9]$/.test(k)) {
      e.preventDefault();
      if (bar) applyCase(k === '0' ? null : Number(k) - 1);
      else setJump(j => (j + k).slice(-2));
      return;
    }
    if (k === 'Enter' && jump) {
      e.preventDefault();
      const s = Number(jump) - 1;
      setJump('');
      if (s >= 0 && s < SCENES.length) go(s, 0, false);
      return;
    }
    if ((k === ' ' || k === 'Enter') && t?.closest?.('button')) return;   // a focused button handles its own key
    if (NEXT.has(k)) { e.preventDefault(); setIdle(true); setBar(false); next(); return; }
    if (BACK.has(k)) { e.preventDefault(); setIdle(true); setBar(false); back(); return; }
    if (k === 'Home') { e.preventDefault(); go(0, 0, false); return; }
    if (k === 'End') { e.preventDefault(); go(SCENES.length - 1, 0, false); return; }
  };
  const keyRef = useRef(onKey);
  keyRef.current = onKey;
  useEffect(() => {
    const h = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  // Progress counts builds, so the hairline moves on every click.
  let total = 0, idx = 0;
  SCENES.forEach((sc, k) => { const nb = sc.builds(ctx) + 1; if (k < pos.s) idx += nb; total += nb; });
  idx += Math.min(pos.b, SCENES[pos.s].builds(ctx));
  const progress = total > 1 ? idx / (total - 1) : 1;
  const lastStep = pos.s === SCENES.length - 1 && pos.b >= SCENES[pos.s].builds(ctx);

  return (
    <div ref={rootRef} className={`${css.root} ${dk.deck}`} data-theme={theme} data-idle={idle && !bar && !help ? 'true' : 'false'}
      tabIndex={-1} role="dialog" aria-modal="true" aria-roledescription="presentation" aria-label={`${ctx.deal} presentation`}>
      <div className={dk.stage} style={{ transform: `translate(-50%, -50%) scale(${scale})` }}>
        <div className={dk.progress} style={{ transform: `scaleX(${progress})` }} aria-hidden="true" />
        {leaving && <Layer key={`layer${leaving.seq}`} p={leaving} ctx={ctx} out />}
        <Layer key={`layer${pos.seq}`} p={pos} ctx={ctx} />

        {onCase && (
          <div key={`case${caseIdx}`} className={dk.pill} role="status">
            <span className={dk.pillTag}>What if</span>
            <span>{caseDef!.name}</span>
            <span className={dk.muted}>(not the plan)</span>
          </div>
        )}

        <div className={dk.footer}>
          <span>{ctx.deal}, a sample deal</span>
          <span>Computed live by the waterfall model, {today}<span className={dk.counter}>{pos.s + 1} / {SCENES.length}</span></span>
        </div>

        {bar && <WhatIfBar app={app} f={f} previews={previews.results} caseIdx={onCase ? caseIdx : null} onPick={applyCase} />}
        {!bar && (
          <div className={dk.controls} role="toolbar" aria-label="Presentation controls">
            <button className={dk.ctl} onClick={tap(back)} disabled={pos.s === 0 && pos.b === 0}>‹ Back</button>
            <button className={dk.ctl} onClick={tap(next)} disabled={lastStep}>Next ›</button>
            <span className={dk.ctlSep} />
            <button className={dk.ctl} onClick={() => setBar(true)}>What if <span className={dk.key}>W</span></button>
            {onCase && <button className={dk.ctl} onClick={() => applyCase(null)}>Back to plan <span className={dk.key}>0</span></button>}
            <button className={dk.ctl} onClick={tap(() => (fs ? leaveFullscreen() : enterFullscreen()))}>{fs ? 'Leave full screen' : 'Full screen'} <span className={dk.key}>F</span></button>
            <button className={dk.ctl} onClick={() => setHelp(true)}>Keys <span className={dk.key}>?</span></button>
            <span className={dk.ctlSep} />
            <button className={dk.ctl} onClick={onExit}>End <span className={dk.key}>Esc</span></button>
          </div>
        )}
        {jump && <div className={dk.jump}>Go to slide {jump}: press Enter</div>}

        {audit && (
          <div className={dk.overlay} onMouseDown={closeAudit}>
            <div className={dk.dialog} style={{ width: 860 }} role="dialog" aria-modal="true" aria-label="How this figure is calculated"
              onMouseDown={e => e.stopPropagation()}>
              <div style={{ zoom: 1.5 }}><Audit k={audit} model={curModel} app={curApp} f={curF} /></div>
              <div className="mt-6 flex items-center justify-between gap-6">
                <span className={dk.muted} style={{ fontSize: 15 }}>{onCase ? `What if: ${caseDef!.name}` : 'The plan'}. Esc closes.</span>
                <button className={dk.ctl} onClick={closeAudit} autoFocus>Close</button>
              </div>
            </div>
          </div>
        )}
        {help && <Help onClose={() => setHelp(false)} />}
      </div>
      <div className={dk.black} data-on={black ? 'true' : 'false'} onClick={() => setBlack(false)} aria-hidden="true" />
      <div className={dk.srOnly} aria-live="polite">
        {`Slide ${pos.s + 1} of ${SCENES.length}: ${SCENES[pos.s].name}${onCase ? `. What if: ${caseDef!.name}` : ''}`}
      </div>
    </div>
  );
}

function Layer({ p, ctx, out }: { p: Pos; ctx: DeckCtx; out?: boolean }) {
  const def = SCENES[p.s];
  const View = def.View;
  return (
    <div className={`${dk.layer} ${out ? dk.layerOut : dk.layerIn}`} style={{ ['--dir' as string]: p.dir }}
      role="group" aria-roledescription="slide" aria-label={`${p.s + 1} of ${SCENES.length}: ${def.name}`} aria-hidden={out || undefined}>
      <View c={ctx} build={Math.min(p.b, def.builds(ctx))} instant={p.instant} n={p.s + 1} active={!out} />
    </div>
  );
}

function WhatIfBar({ app, f, previews, caseIdx, onPick }: {
  app: PEInputs; f: Facts; previews: (Facts | null)[] | null; caseIdx: number | null; onPick: (i: number | null) => void;
}) {
  return (
    <div className={dk.whatIf} role="dialog" aria-label="What if">
      <div className="flex items-baseline justify-between gap-6">
        <div className={dk.label}>What if: each case is a full rerun of the waterfall on the plan&apos;s inputs</div>
        <div className={dk.muted} style={{ fontSize: 15 }}>Press a number to pick a case, 0 to return to the plan, W to close</div>
      </div>
      <div className={dk.chips}>
        <button className={`${dk.chip} ${caseIdx === null ? dk.chipOn : ''}`} aria-pressed={caseIdx === null} onClick={() => onPick(null)}>
          <span className={dk.chipKey}>0</span>
          <div className={dk.chipName}>The plan</div>
          <div className={dk.chipVal} style={{ color: 'var(--lp-ink)' }}>LP {irrHead(f.lpIRR)}</div>
        </button>
        {STRESS_CASES.map((cd, i) => {
          const ok = !!cd.make(app);
          const pf = previews?.[i] ?? null;
          const d = pf && pf.lpIRR !== null && f.lpIRR !== null ? pf.lpIRR - f.lpIRR : null;
          return (
            <button key={cd.id} className={`${dk.chip} ${caseIdx === i ? dk.chipOn : ''}`} aria-pressed={caseIdx === i} disabled={!ok}
              onClick={() => onPick(i)} title={cd.intent}>
              <span className={dk.chipKey}>{i + 1}</span>
              <div className={dk.chipName}>{cd.name}</div>
              <div className={dk.chipVal}>
                {!ok ? <span className={dk.muted}>Needs the generator</span>
                  : !previews ? <span className={dk.muted}>computing</span>
                    : !pf ? <span className={dk.muted}>does not run</span>
                      : <>
                          <span style={{ color: 'var(--lp-ink)' }}>LP {irrHead(pf.lpIRR)}</span>
                          {d !== null && Math.abs(d) >= 0.0005 && <span style={{ color: d > 0 ? 'var(--pos)' : 'var(--neg)', marginLeft: 8 }}>{dIrr(d)}</span>}
                        </>}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Help({ onClose }: { onClose: () => void }) {
  const K = ({ children }: { children: React.ReactNode }) => <span className={dk.key}>{children}</span>;
  const rows: [React.ReactNode, string][] = [
    [<><K>→</K><K>Space</K><K>Page Down</K></>, 'Next build or slide'],
    [<><K>←</K><K>Page Up</K></>, 'Back one step, shown fully built'],
    [<><K>Home</K><K>End</K></>, 'First or last slide'],
    [<><K>3</K><K>Enter</K></>, 'Go to slide 3'],
    [<><K>W</K><K>1</K>to<K>8</K></>, 'What if: rerun the waterfall on a stress case. 0 returns to the plan'],
    [<span>Click a figure</span>, 'How it is calculated, with its Excel source'],
    [<><K>B</K><K>.</K></>, 'Black screen'],
    [<K>F</K>, 'Full screen'],
    [<K>Esc</K>, 'Close what is open, then end the presentation'],
  ];
  return (
    <div className={dk.overlay} onMouseDown={onClose}>
      <div className={dk.dialog} style={{ width: 980 }} role="dialog" aria-modal="true" aria-label="Presentation keys" onMouseDown={e => e.stopPropagation()}>
        <div className={dk.label}>Presentation keys</div>
        <div className={dk.keys}>
          {rows.map(([k, v], i) => (
            <div key={i} className="contents">
              <div>{k}</div>
              <div>{v}</div>
            </div>
          ))}
        </div>
        <div className="mt-6 flex justify-end"><button className={dk.ctl} onClick={onClose} autoFocus>Close</button></div>
      </div>
    </div>
  );
}
