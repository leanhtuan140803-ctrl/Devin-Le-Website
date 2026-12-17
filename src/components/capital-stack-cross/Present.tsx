'use client';
// Presentation mode for a live pitch: one fixed 1920 × 1080 stage, scaled to the screen, with the waterfall deck's
// controls. Seven scenes: the deal, the section, the restructure, side by side, the trade, the reconciliation, the checks.
// A and B (or any scenario letter) rebuild the section live. Every figure comes from the engine.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CapState } from '@/lib/capital-stack/model.ts';
import type { Context, ScenarioResult } from '@/lib/capital-stack/engine.ts';
import { useReducedMotion } from '../waterfall-pe/Motion';
import css from '../waterfall-pe/pe.module.css';
import dk from '../waterfall-pe/deck.module.css';
import cap from './cross.module.css';
import { CrossSection, MORPH_MS, pourEnd } from './CrossSection';
import type { Geometry, Phase } from './CrossSection';
import { AUDIT_NAME, Audit, Readout, auditLayers } from './Readout';
import type { AuditKey } from './Readout';
import { ShiftTable, shiftSentence } from './Shift';
import { TRADE_LEAD, TRADE_TITLE, Trade } from './Trade';
import type { TipPoint } from './tipping';
import type { DeckCmd, DeckPos } from './screenLink';
import { Reconcile, reconTitle } from './Reconcile';
import { Multiples, Twin, twinGeo } from './Pair';
import { aAn, money, pct, rate2, rng, shortName } from './text';

const W = 1920, H = 1080;
const OUT_MS = 400;
const IDLE_MS = 2600;
const NEXT = new Set(['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter', 'n', 'N']);
const BACK = new Set(['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace', 'p', 'P']);
const STAGE_GEO: Geometry = { u: 1.5, left: 236, colW: 290, h: 540, top: 66, calloutW: 440 };
/** Side by side on the stage: the page's twin sections at one and a half times, 1680 wide. */
const STAGE_TWIN = twinGeo(1680, 1.5, 400);
const WAYS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

type LockNav = Navigator & { keyboard?: { lock?: (keys?: string[]) => Promise<void>; unlock?: () => void } };
/** Full screen, as the waterfall deck does it: where the browser allows, Escape stays with the deck. */
function enterFullscreen() {
  const el = document.documentElement;
  if (document.fullscreenElement || !el.requestFullscreen) return;
  el.requestFullscreen()
    .then(() => (navigator as LockNav).keyboard?.lock?.(['Escape']).catch(() => {}))
    .catch(() => { /* not allowed here: the deck still runs in the window */ });
}
function leaveFullscreen() {
  (navigator as LockNav).keyboard?.unlock?.();
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
}

interface DeckCtx {
  state: CapState; ctx: Context; rs: ScenarioResult[]; focus: number; setFocus: (i: number) => void;
  audit: AuditKey | null; openAudit: (k: AuditKey) => void; reduced: boolean; tips: TipPoint[];
}
interface SceneProps { c: DeckCtx; build: number; instant: boolean; n: number; active: boolean }
interface Scene { name: string; builds: (c: DeckCtx) => number; View: (p: SceneProps) => JSX.Element }

function Head({ n, kicker, title, sub }: { n: number; kicker: string; title: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className={dk.head}>
      <div className={`${dk.kicker} ${dk.rise}`}><span className={dk.kNum}>{String(n).padStart(2, '0')}</span>{kicker}</div>
      <h2 className={`${dk.title} ${dk.rise}`} style={{ ['--d' as string]: '80ms' }}>{title}</h2>
      {sub && <div className={`${dk.sub} ${dk.rise}`} style={{ ['--d' as string]: '160ms' }}>{sub}</div>}
    </div>
  );
}

/** The pour on entering a scene: pre, run, done. Instant (going back) and reduced motion start done. */
function usePour(active: boolean, instant: boolean, reduced: boolean, n: number): Phase {
  const [phase, setPhase] = useState<Phase>(instant || reduced ? 'done' : 'pre');
  useEffect(() => {
    if (!active || instant || reduced) { setPhase('done'); return; }
    let raf1 = 0, raf2 = 0, t = 0;
    raf1 = requestAnimationFrame(() => { raf2 = requestAnimationFrame(() => { setPhase('run'); t = window.setTimeout(() => setPhase('done'), pourEnd(n) + 300); }); });
    return () => { cancelAnimationFrame(raf1); cancelAnimationFrame(raf2); clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
  return phase;
}

/* ───────────── Scenes ───────────── */

function TitleScene({ c }: SceneProps) {
  const P = c.state.project;
  return (
    <div className={dk.slide}>
      <div className={dk.titleBlock}>
        <div className={`${dk.kickerPlain} ${dk.rise}`}>Capital stack · cross section</div>
        <div className={`${dk.dealName} ${dk.rise}`} style={{ ['--d' as string]: '120ms' }}>{P.name}</div>
        <div className={`${dk.titleRule} ${dk.draw}`} style={{ ['--d' as string]: '260ms' }} />
        <div className={`${dk.titleMeta} ${dk.rise}`} style={{ ['--d' as string]: '360ms' }}>
          {[P.units > 0 ? `${P.units.toLocaleString('en-US')} units` : '', P.location, P.asOf ? `As of ${P.asOf}` : ''].filter(Boolean).join(' · ')}
        </div>
        <div className={`${dk.titleFacts} ${dk.rise}`} style={{ ['--d' as string]: '460ms' }}>
          {money(c.ctx.tdc)} total development cost · {c.rs.length} structure{c.rs.length === 1 ? '' : 's'}: {c.rs.map(r => r.name).join(' and ')}
        </div>
      </div>
    </div>
  );
}

function SectionScene({ c, build, instant, n, active }: SceneProps) {
  const r = c.rs[c.focus];
  const phase = usePour(active, instant, c.reduced, r.segments.length);
  return (
    <div className={dk.slide}>
      <Head n={n} kicker="The section" title={<>{r.name} asks the LP for <span style={{ color: 'var(--x-lp-ink)' }}>{money(r.lpRequired)}</span></>}
        sub={`Total leverage ${pct(r.totalLeverage)} against ${aAn(pct(c.ctx.maxCombinedLTC))} ${pct(c.ctx.maxCombinedLTC)} ceiling · blended cost of debt ${rng(r.blendedDebt, rate2)}`} />
      <div className={cap.deckDraw}>
        <CrossSection rs={c.rs} ctx={c.ctx} fi={c.focus} phase={phase} geo={STAGE_GEO} highlight={c.audit ? auditLayers(c.audit, r) : null}
          morphMs={c.reduced ? 0 : MORPH_MS} idPrefix="deck2" />
      </div>
      <div className={cap.deckRight} style={{ opacity: build >= 1 ? 1 : 0, transition: instant ? 'none' : 'opacity 500ms ease-out' }}>
        <Readout r={r} base={null} open={c.audit} onAudit={c.openAudit} />
      </div>
    </div>
  );
}

function RestructureScene({ c, build, instant, n, active }: SceneProps) {
  const two = c.rs.length > 1;
  const { setFocus } = c;
  useEffect(() => { if (active && two) setFocus(build >= 1 ? 1 : 0); }, [active, build, two, setFocus]);
  const from = c.rs[0], to = c.rs[c.focus];
  const moved = two && c.focus !== 0;
  return (
    <div className={dk.slide}>
      <Head n={n} kicker="The restructure"
        title={two ? <>Rebuild {shortName(from.name)} as {shortName(c.rs[Math.max(1, c.focus)].name)}</> : 'One structure is modeled'}
        sub={moved ? shiftSentence(from, to) : two ? `${from.name} as drawn. Next rebuilds it as ${c.rs[1].name}.` : 'Add a second scenario to show a restructure.'} />
      <div className={cap.deckDraw}>
        <CrossSection rs={c.rs} ctx={c.ctx} fi={c.focus} phase="done" geo={STAGE_GEO} morphMs={instant || c.reduced ? 0 : MORPH_MS} idPrefix="deck3"
          highlight={c.audit ? auditLayers(c.audit, to) : null} />
      </div>
      <div className={cap.deckRight}>
        {moved
          ? <div key={`t${c.focus}`} className={cap.deckShift} style={{ animationDelay: instant ? '0ms' : `${MORPH_MS * 0.6}ms` }}><ShiftTable from={from} to={to} compact /></div>
          : <Readout r={to} base={null} open={c.audit} onAudit={c.openAudit} />}
      </div>
    </div>
  );
}

function PairScene({ c, instant, n, active }: SceneProps) {
  const count = c.rs.length;
  const phase = usePour(active, instant, c.reduced, Math.max(...c.rs.map(r => r.segments.length)));
  const r = c.rs[c.focus];
  const open = c.audit ? { id: r.id, k: c.audit } : null;
  const { setFocus, openAudit } = c;
  const onAudit = (i: number, k: AuditKey) => { setFocus(i); openAudit(k); };
  if (count < 2) return (
    <div className={dk.slide}>
      <Head n={n} kicker="Side by side" title="One structure is modeled" sub="Add a second scenario to compare structures side by side." />
      <div className={cap.deckDraw}>
        <CrossSection rs={c.rs} ctx={c.ctx} fi={0} phase={phase} geo={STAGE_GEO} morphMs={c.reduced ? 0 : MORPH_MS} idPrefix="deck4" />
      </div>
    </div>
  );
  const lps = c.rs.map(x => x.lpRequired), levs = c.rs.map(x => x.totalLeverage);
  const span = (v: number[], f: (x: number) => string, joint: string) => (f(Math.min(...v)) === f(Math.max(...v)) ? f(v[0]) : `${f(Math.min(...v))} ${joint} ${f(Math.max(...v))}`);
  const [a, b] = c.rs;
  return (
    <div className={dk.slide}>
      <Head n={n} kicker="Side by side" title={<>The same {money(c.ctx.tdc)} project, financed {WAYS[count] ?? count} ways</>}
        sub={count === 2
          ? `LP equity ${money(a.lpRequired)} against ${money(b.lpRequired)} · total leverage ${pct(a.totalLeverage)} against ${pct(b.totalLeverage)}, with ${aAn(pct(c.ctx.maxCombinedLTC))} ${pct(c.ctx.maxCombinedLTC)} ceiling`
          : `LP equity from ${span(lps, money, 'to')} · total leverage from ${span(levs, pct, 'to')}, with ${aAn(pct(c.ctx.maxCombinedLTC))} ${pct(c.ctx.maxCombinedLTC)} ceiling`} />
      <div className={cap.deckPair}>
        {count === 2
          ? <Twin rs={c.rs} ctx={c.ctx} phase={phase} geo={STAGE_TWIN} morphMs={instant || c.reduced ? 0 : MORPH_MS} open={open} onAudit={onAudit} ledger={false} compact />
          : <Multiples rs={c.rs} ctx={c.ctx} phase={phase} w={1680} u={1.5} h={330} open={open} onAudit={onAudit} table={false} />}
      </div>
    </div>
  );
}

function TradeScene({ c, build, n }: SceneProps) {
  return (
    <div className={dk.slide}>
      <Head n={n} kicker="The trade" title={TRADE_TITLE} sub={TRADE_LEAD} />
      <div className={cap.deckQ}>
        <Trade rs={c.rs} ctx={c.ctx} tips={c.tips} onPick={c.setFocus} show={build >= 1 ? 2 : 1} />
      </div>
    </div>
  );
}

function ReconcileScene({ c, n }: SceneProps) {
  return (
    <div className={dk.slide}>
      <Head n={n} kicker="Funding check" title={reconTitle(c.rs, c.ctx)}
        sub={`Every dollar of the ${money(c.ctx.tdc)} cost needs a source, and the lender wants owners to put in at least ${pct(c.ctx.reqEquityPct)} of it themselves.`} />
      <div className={cap.deckQ}><Reconcile rs={c.rs} ctx={c.ctx} /></div>
    </div>
  );
}

/** The close: the title slide's layout again, so the deck ends where it began. */
function ThanksScene({ c }: SceneProps) {
  const P = c.state.project;
  return (
    <div className={dk.slide}>
      <div className={dk.titleBlock}>
        <div className={`${dk.kickerPlain} ${dk.rise}`}>Capital stack · cross section</div>
        <div className={`${dk.dealName} ${dk.rise}`} style={{ ['--d' as string]: '120ms' }}>Thank you for listening</div>
        <div className={`${dk.titleRule} ${dk.draw}`} style={{ ['--d' as string]: '260ms' }} />
        <div className={`${dk.titleMeta} ${dk.rise}`} style={{ ['--d' as string]: '360ms' }}>
          {[P.name, P.location].filter(Boolean).join(' · ')}
        </div>
        <div className={`${dk.titleFacts} ${dk.rise}`} style={{ ['--d' as string]: '460ms' }}>Questions are welcome.</div>
      </div>
    </div>
  );
}

const SCENES: Scene[] = [
  { name: 'The deal', builds: () => 0, View: TitleScene },
  { name: 'The section', builds: () => 1, View: SectionScene },
  { name: 'The restructure', builds: c => (c.rs.length > 1 ? 1 : 0), View: RestructureScene },
  { name: 'Side by side', builds: () => 0, View: PairScene },
  { name: 'The trade', builds: () => 1, View: TradeScene },
  { name: 'Funding check', builds: () => 0, View: ReconcileScene },
  { name: 'Thank you', builds: () => 0, View: ThanksScene },
];

interface Pos { s: number; b: number; instant: boolean; dir: 1 | -1; seq: number }

export function Present({ state, ctx, rs, theme, startFocus, onExit, tips = [], audience = false, remote = null, onPos }: {
  state: CapState; ctx: Context; rs: ScenarioResult[]; theme: 'light' | 'dark'; startFocus: number;
  onExit: () => void; tips?: TipPoint[];
  /** The audience screen: driven from the presenter's page, with no controls of its own beyond full screen. */
  audience?: boolean;
  /** A command from the presenter's page; each new seq runs once. */
  remote?: { seq: number; c: DeckCmd } | null;
  /** Reports where the deck is, for the presenter's page. */
  onPos?: (p: DeckPos) => void;
}) {
  const reduced = useReducedMotion();
  const rootRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const fit = () => setScale(Math.min(window.innerWidth / W, window.innerHeight / H));
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  useEffect(() => {
    const el = document.documentElement, prev = el.style.overflow;
    el.style.overflow = 'hidden';
    rootRef.current?.focus();
    return () => { el.style.overflow = prev; };
  }, []);

  const [focus, setFocusRaw] = useState(Math.min(startFocus, rs.length - 1));
  const setFocus = useCallback((i: number) => setFocusRaw(Math.max(0, Math.min(rs.length - 1, i))), [rs.length]);
  const [audit, setAudit] = useState<AuditKey | null>(null);
  const openAudit = useCallback((k: AuditKey) => setAudit(a => (a === k ? null : k)), []);
  const closeAudit = () => { setAudit(null); rootRef.current?.focus(); };
  const c: DeckCtx = { state, ctx, rs, focus: Math.min(focus, rs.length - 1), setFocus, audit, openAudit, reduced, tips };
  const cRef = useRef(c);
  cRef.current = c;

  const [pos, setPos] = useState<Pos>({ s: 0, b: 0, instant: false, dir: 1, seq: 0 });
  const [leaving, setLeaving] = useState<Pos | null>(null);
  const posRef = useRef(pos);
  posRef.current = pos;
  useEffect(() => {
    if (!leaving) return;
    const id = window.setTimeout(() => setLeaving(null), OUT_MS + 40);
    return () => clearTimeout(id);
  }, [leaving]);
  const buildsOf = (s: number) => SCENES[s].builds(cRef.current);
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
  const next = () => {
    const p = posRef.current, nb = buildsOf(p.s);
    if (p.b < nb) go(p.s, p.b + 1, false);
    else if (p.s < SCENES.length - 1) go(p.s + 1, 0, false);
  };
  const back = () => {
    const p = posRef.current, b = Math.min(p.b, buildsOf(p.s));
    if (b > 0) go(p.s, b - 1, true);
    else if (p.s > 0) go(p.s - 1, buildsOf(p.s - 1), true);
  };
  // Commands from the presenter's page, each run once.
  const doneSeq = useRef(remote?.seq ?? 0);
  useEffect(() => {
    if (!remote || remote.seq === doneSeq.current) return;
    doneSeq.current = remote.seq;
    const k = remote.c;
    if (k.cmd === 'next') next();
    else if (k.cmd === 'back') back();
    else if (k.cmd === 'black') setBlack(x => !x);
    else if (k.cmd === 'focus') setFocus(k.i);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remote]);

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

  const tap = (fn: () => void) => (e: React.MouseEvent) => { fn(); if (e.detail > 0) rootRef.current?.focus(); };
  const letters = rs.map((r, i) => (/^[A-Za-z]$/.test(r.id) ? r.id.toLowerCase() : String.fromCharCode(97 + i)));

  const onKey = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target as HTMLElement | null;
    if (t?.closest?.('input, textarea, select')) return;
    const k = e.key;
    if (k === 'F5') { e.preventDefault(); return; }
    if (k === 'Escape') {
      e.preventDefault();
      if (help) setHelp(false);
      else if (audit) closeAudit();
      else if (black) setBlack(false);
      else if (jump) setJump('');
      else onExit();
      return;
    }
    if (help) { if (k === '?' || k === 'h' || k === 'H' || NEXT.has(k) || BACK.has(k)) { e.preventDefault(); setHelp(false); } return; }
    if (black) { if (k === 'b' || k === 'B' || k === '.' || NEXT.has(k) || BACK.has(k)) { e.preventDefault(); setBlack(false); } return; }
    // A structure's letter rebuilds the section in place. B is a structure here, so the black screen is on "." alone.
    const li = letters.indexOf(k.toLowerCase());
    if (li >= 0 && k.length === 1) { e.preventDefault(); setFocus(li); return; }
    if (k === '.') { e.preventDefault(); setBlack(true); return; }
    if (audit) { if (NEXT.has(k) || BACK.has(k)) { e.preventDefault(); closeAudit(); } return; }
    if (k === 'f' || k === 'F') { e.preventDefault(); if (document.fullscreenElement) leaveFullscreen(); else enterFullscreen(); return; }
    if (k === '?' || k === 'h' || k === 'H') { e.preventDefault(); setHelp(true); return; }
    if (/^[0-9]$/.test(k)) { e.preventDefault(); setJump(j => (j + k).slice(-2)); return; }
    if (k === 'Enter' && jump) {
      e.preventDefault();
      const s = Number(jump) - 1;
      setJump('');
      if (s >= 0 && s < SCENES.length) go(s, 0, false);
      return;
    }
    if ((k === ' ' || k === 'Enter') && t?.closest?.('button')) return;
    if (NEXT.has(k)) { e.preventDefault(); setIdle(true); next(); return; }
    if (BACK.has(k)) { e.preventDefault(); setIdle(true); back(); return; }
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

  const onPosRef = useRef(onPos);
  onPosRef.current = onPos;
  const fNow = Math.min(focus, rs.length - 1);
  useEffect(() => {
    onPosRef.current?.({ s: pos.s, b: Math.min(pos.b, SCENES[pos.s].builds(cRef.current)), total: SCENES.length, name: SCENES[pos.s].name, black, focus: fNow });
  }, [pos.s, pos.b, black, fNow]);

  let total = 0, idx = 0;
  SCENES.forEach((sc, k) => { const nb = sc.builds(c) + 1; if (k < pos.s) idx += nb; total += nb; });
  idx += Math.min(pos.b, SCENES[pos.s].builds(c));
  const progress = total > 1 ? idx / (total - 1) : 1;
  const lastStep = pos.s === SCENES.length - 1 && pos.b >= SCENES[pos.s].builds(c);
  const r = c.rs[c.focus];

  return (
    <div ref={rootRef} className={`${css.root} ${cap.root} ${dk.deck}`} data-theme={theme} data-idle={idle && !help ? 'true' : 'false'}
      tabIndex={-1} role="dialog" aria-modal="true" aria-roledescription="presentation" aria-label={`${state.project.name} presentation`}>
      <div className={dk.stage} style={{ transform: `translate(-50%, -50%) scale(${scale})` }}>
        <div className={dk.progress} style={{ transform: `scaleX(${progress})` }} aria-hidden="true" />
        {leaving && <Layer key={`layer${leaving.seq}`} p={leaving} c={c} out />}
        <Layer key={`layer${pos.seq}`} p={pos} c={c} />

        <div className={dk.footer}>
          <span>{state.project.name} · Confidential · For discussion purposes only</span>
          <span>Computed live by the capital stack model<span className={dk.counter}>{pos.s + 1} / {SCENES.length}</span></span>
        </div>

        {audience ? (!fs && (
          <div className={dk.controls} role="toolbar" aria-label="Audience screen">
            <button className={dk.ctl} onClick={() => enterFullscreen()}>Full screen <span className={dk.key}>F</span></button>
          </div>
        )) : (
        <div className={dk.controls} role="toolbar" aria-label="Presentation controls">
          <button className={dk.ctl} onClick={tap(back)} disabled={pos.s === 0 && pos.b === 0}>‹ Back</button>
          <button className={dk.ctl} onClick={tap(next)} disabled={lastStep}>Next ›</button>
          <span className={dk.ctlSep} />
          {rs.map((x, i) => (
            <button key={x.id + i} className={dk.ctl} aria-pressed={i === c.focus} onClick={tap(() => setFocus(i))} style={i === c.focus ? { borderColor: 'var(--gold)' } : undefined}>
              {shortName(x.name)} <span className={dk.key}>{letters[i].toUpperCase()}</span>
            </button>
          ))}
          <span className={dk.ctlSep} />
          <button className={dk.ctl} onClick={tap(() => (fs ? leaveFullscreen() : enterFullscreen()))}>{fs ? 'Leave full screen' : 'Full screen'} <span className={dk.key}>F</span></button>
          <button className={dk.ctl} onClick={() => setHelp(true)}>Keys <span className={dk.key}>?</span></button>
          <span className={dk.ctlSep} />
          <button className={dk.ctl} onClick={onExit}>End <span className={dk.key}>Esc</span></button>
        </div>
        )}
        {jump && <div className={dk.jump}>Go to slide {jump} · Enter</div>}

        {audit && (
          <div className={dk.overlay} onMouseDown={closeAudit}>
            <div className={dk.dialog} style={{ width: 900 }} role="dialog" aria-modal="true" aria-label={`How ${AUDIT_NAME[audit].toLowerCase()} is calculated`}
              onMouseDown={e => e.stopPropagation()}>
              <div style={{ zoom: 1.45 }}>
                <div className={css.label}>How it is calculated · {r.name}</div>
                <div className={`${css.serif} mt-1 text-[22px]`}>{AUDIT_NAME[audit]}</div>
                <div className="mt-3 text-[13px] leading-[1.55]"><Audit k={audit} r={r} ctx={ctx} state={state} /></div>
              </div>
              <div className="mt-6 flex items-center justify-end"><button className={dk.ctl} onClick={closeAudit} autoFocus>Close</button></div>
            </div>
          </div>
        )}
        {help && <Help letters={letters.map(l => l.toUpperCase())} onClose={() => setHelp(false)} />}
      </div>
      <div className={dk.black} data-on={black ? 'true' : 'false'} onClick={() => setBlack(false)} aria-hidden="true" />
      <div className={dk.srOnly} aria-live="polite">{`Slide ${pos.s + 1} of ${SCENES.length}: ${SCENES[pos.s].name}. Showing ${r.name}.`}</div>
    </div>
  );
}

function Layer({ p, c, out }: { p: Pos; c: DeckCtx; out?: boolean }) {
  const def = SCENES[p.s];
  const View = def.View;
  return (
    <div className={`${dk.layer} ${out ? dk.layerOut : dk.layerIn}`} style={{ ['--dir' as string]: p.dir }}
      role="group" aria-roledescription="slide" aria-label={`${p.s + 1} of ${SCENES.length}: ${def.name}`} aria-hidden={out || undefined}>
      <View c={c} build={Math.min(p.b, def.builds(c))} instant={p.instant} n={p.s + 1} active={!out} />
    </div>
  );
}

function Help({ letters, onClose }: { letters: string[]; onClose: () => void }) {
  const K = ({ children }: { children: React.ReactNode }) => <span className={dk.key}>{children}</span>;
  const rows: [React.ReactNode, string][] = [
    [<><K>→</K><K>Space</K><K>Page Down</K></>, 'Next build or slide'],
    [<><K>←</K><K>Page Up</K></>, 'Back one step, shown fully built'],
    [<>{letters.map(l => <K key={l}>{l}</K>)}</>, 'Rebuild the section as that structure'],
    [<><K>Home</K><K>End</K></>, 'First or last slide'],
    [<><K>3</K><K>Enter</K></>, 'Go to slide 3'],
    [<span>Click a figure</span>, 'How it is calculated, with its layers outlined'],
    [<K>.</K>, 'Black screen'],
    [<K>F</K>, 'Full screen'],
    [<K>Esc</K>, 'Close what is open, then end the presentation'],
  ];
  return (
    <div className={dk.overlay} onMouseDown={onClose}>
      <div className={dk.dialog} style={{ width: 980 }} role="dialog" aria-modal="true" aria-label="Presentation keys" onMouseDown={e => e.stopPropagation()}>
        <div className={dk.label}>Presentation keys</div>
        <div className={dk.keys}>
          {rows.map(([k, v], i) => (
            <div key={i} className="contents"><div>{k}</div><div>{v}</div></div>
          ))}
        </div>
        <div className="mt-6 flex justify-end"><button className={dk.ctl} onClick={onClose} autoFocus>Close</button></div>
      </div>
    </div>
  );
}
