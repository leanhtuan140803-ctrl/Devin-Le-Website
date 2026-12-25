'use client';
// Capital stack, Cross Section. The stack drawn as an architect's section through the deal, the restructure from one
// structure to another as its signature moment, the trade between equity and cost of debt, and the reconciliation.
// The waterfall page's design system (pe.module.css, Motion) over the capital stack engine in src/lib/capital-stack,
// a tested port of the original exhibit. Every figure on screen comes from the engine.
import { memo, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { defaultState } from '@/lib/capital-stack/model.ts';
import type { CapState } from '@/lib/capital-stack/model.ts';
import { computeAll } from '@/lib/capital-stack/engine.ts';
import type { ScenarioResult } from '@/lib/capital-stack/engine.ts';
import { validate } from '@/lib/capital-stack/checks.ts';
import { costPerUnit } from '@/lib/capital-stack/analysis.ts';
import { decodeState, encodeState } from '@/lib/capital-stack/scenarios.ts';
import { EASE_OUT, useReducedMotion, useReveal } from '../waterfall-pe/Motion';
import pe from '../waterfall-pe/pe.module.css';
import cap from './cross.module.css';
import { CrossSection, MORPH_MS, PAGE_GEO, Thumbs, pourEnd } from './CrossSection';
import type { Geometry, Phase } from './CrossSection';
import { AuditDrawer, Readout, auditLayers } from './Readout';
import type { AuditKey } from './Readout';
import { ShiftTable, shiftSentence } from './Shift';
import { TRADE_LEAD, TRADE_TITLE, Trade, tipHow, tradeTips } from './Trade';
import { Reconcile, reconTitle } from './Reconcile';
import { Comparison, FullComparison, SourcesUses } from './Tables';
import { BaseRateTables, Sensitivity } from './Sensitivity';
import type { Load } from './Sensitivity';
import { AssumptionsTab } from './AssumptionsTab';
import type { SetApp } from './AssumptionsTab';
import { changeNames } from './changes';
import { Present } from './Present';
import { Multiples, TWIN_MIN, Twin, pairEnd, twinGeo } from './Pair';
import { LiveCtx, NO_LIVE } from './live';
import type { DragApi, Live, LiveRef } from './live';
import { applyEdit } from './edits';
import type { EditKey } from './edits';
import { clashesOf, passes } from './clash';
import { clock, describe, labelFor, same } from './revisions';
import type { Rev } from './revisions';
import { RevPanel, RevPrint } from './RevList';
import { tippingPoints } from './tipping';
import { AudienceScreen } from './AudienceScreen';
import { openChannel } from './screenLink';
import type { DeckCmd, DeckPos, ScreenMsg } from './screenLink';

// The sections below the drawing do not depend on the pour, so they skip re-rendering while it runs.
const MTrade = memo(Trade), MReconcile = memo(Reconcile), MSourcesUses = memo(SourcesUses), MComparison = memo(Comparison);
const MFullComparison = memo(FullComparison), MSensitivity = memo(Sensitivity), MBaseRateTables = memo(BaseRateTables);
import { fullMoney, money, pct, shortName } from './text';

type Theme = 'light' | 'dark';
const COALESCE_MS = 600;
/** Switching layouts: the column that stays slides for SLIDE_MS; the single drawing's labels follow at ARRIVE_LABELS. */
const SLIDE_MS = 700;
const ARRIVE_LABELS = 620;
// Print lays the hero out at this width whatever the window, so a print from a phone or a 4K screen matches one from a
// laptop. The print zoom in cross.module.css fits it to the Letter line: 1056 x 0.66 = 697px of about 720px.
const PRINT_W = 1056;
const HISTORY_MAX = 200;
/** A change becomes a revision once the model has been still this long (a typed figure, a drag, undo and redo at once). */
const REV_MS = 700;

interface Init { state: CapState; note: string | null }

export default function CrossApp() {
  // A share link lives in the address bar, which the server cannot see: render after mount.
  const [init, setInit] = useState<Init | null>(null);
  const [audience, setAudience] = useState(false);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('screen') === 'audience') { setAudience(true); return; }
    const code = new URLSearchParams(window.location.search).get('s');
    const shared = code ? decodeState(code) : null;
    setInit({
      state: shared ?? defaultState(),
      note: shared ? 'Opened from a share link.' : code ? 'The share link could not be read, so the illustrative defaults are shown.' : null,
    });
  }, []);
  if (audience) return <AudienceScreen />;
  if (!init) return <div className={`${pe.root} ${cap.root}`} />;
  return <Loaded init={init} />;
}

function Section({ id, label, title, children, className, aside }: {
  id: string; label: string; title: string; children: React.ReactNode; className?: string; aside?: React.ReactNode;
}) {
  const [ref, hidden] = useReveal<HTMLElement>();
  return (
    <section id={id} ref={ref} className={`${pe.reveal} ${hidden ? pe.revealHidden : ''} ${className ?? ''} mt-20 scroll-mt-20`}>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className={pe.label}>{label}</div>
          <h2 className={`${pe.serif} mt-1 text-[28px] leading-tight`}>{title}</h2>
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** The project name as a heading that edits in place and wraps on a phone. */
function TitleField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const fit = () => { const el = ref.current; if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; } };
  useLayoutEffect(fit, [value]);
  useEffect(() => { window.addEventListener('resize', fit); return () => window.removeEventListener('resize', fit); }, []);
  return (
    <>
      <textarea ref={ref} rows={1} aria-label="Project name" spellCheck={false} value={value}
        onChange={e => onChange(e.target.value.replace(/\n/g, ' '))}
        className={`${pe.titleField} noPrint mt-2 block resize-none overflow-hidden text-[30px] leading-[1.15] sm:text-[44px]`} />
      <div className={`${pe.serif} printOnly mt-1 text-[24px] leading-tight`}>{value}</div>
    </>
  );
}

/** Width of an element, kept current. A callback ref, so an element that mounts again (back from the assumptions tab)
 * is measured again. The observer is let go when React detaches the element (the ref is called with null), not in an
 * effect cleanup, which development's double mount would run while the element stays. */
function useWidth<T extends HTMLElement>(): [(el: T | null) => void, number] {
  const [w, setW] = useState(0);
  const ro = useRef<ResizeObserver | null>(null);
  const ref = useCallback((el: T | null) => {
    ro.current?.disconnect();
    ro.current = null;
    if (!el) return;
    setW(el.offsetWidth);
    ro.current = new ResizeObserver(es => { const x = Math.round(es[0].contentRect.width); if (x > 0) setW(x); });
    ro.current.observe(el);
  }, []);
  return [ref, w];
}

/** The drawing's geometry for the room it has. */
function geoFor(w: number): Geometry {
  const full = PAGE_GEO.left + PAGE_GEO.colW + 36 + PAGE_GEO.calloutW;
  if (w >= full || w === 0) return PAGE_GEO;
  if (w >= 560) return { ...PAGE_GEO, calloutW: w - PAGE_GEO.left - PAGE_GEO.colW - 36 };
  const left = 52, colW = Math.max(64, Math.round(w * 0.2));
  return { u: 1, left, colW, h: 400, top: 44, calloutW: Math.max(120, w - left - colW - 36), narrow: true };
}

function Loaded({ init }: { init: Init }) {
  const [state, setState] = useState<CapState>(init.state);

  // Every edit goes through setApp, which keeps the undo history. Edits less than COALESCE_MS apart fold into one step.
  const latest = useRef(state);
  const hist = useRef<{ past: CapState[]; future: CapState[]; at: number }>({ past: [], future: [], at: 0 });
  const [, bump] = useState(0);
  const put = useCallback((next: CapState) => { latest.current = next; setState(next); }, []);

  // Revisions: each settled change to the model is numbered, as revisions are on a drawing; Rev 0 is the page as
  // opened. Revisions are never removed. Going back to one moves the pointer, and editing from there starts a new one
  // that names the revision it came from.
  const [journal, setJournal] = useState<{ revs: Rev[]; pos: number }>(() => ({
    revs: [{ n: 0, state: init.state, from: null, label: init.note === 'Opened from a share link.' ? 'Opened from a share link' : 'As opened', at: Date.now() }],
    pos: 0,
  }));
  const jRef = useRef(journal);
  jRef.current = journal;
  const revTimer = useRef(0);
  const gesture = useRef<{ start: CapState } | null>(null);
  /** Records the model as it is now. nav: undo, redo and going back land on an earlier revision the model matches. */
  const settle = useCallback((nav = false) => {
    clearTimeout(revTimer.current);
    const st = latest.current;
    setJournal(j => {
      if (same(j.revs[j.pos].state, st)) return j;
      if (nav) for (let k = j.revs.length - 1; k >= 0; k--) if (same(j.revs[k].state, st)) return { ...j, pos: k };
      const n = j.revs.length;
      return { revs: [...j.revs, { n, state: st, from: j.pos, label: labelFor(j.revs, j.pos, st), at: Date.now() }], pos: n };
    });
  }, []);

  const setApp = useCallback<SetApp>((fn, record = false) => {
    const cur = latest.current;
    const next = fn(cur);
    if (next === cur || JSON.stringify(next) === JSON.stringify(cur)) return;
    const h = hist.current, now = Date.now();
    if (record || now - h.at > COALESCE_MS) { h.past.push(cur); if (h.past.length > HISTORY_MAX) h.past.shift(); }
    h.at = record ? 0 : now;
    h.future = [];
    put(next);
    if (record) settle();
  }, [put, settle]);
  const undo = useCallback(() => {
    const h = hist.current, prev = h.past.pop();
    if (!prev) return;
    settle();
    h.future.push(latest.current); h.at = 0;
    put(prev); bump(x => x + 1);
    settle(true);
  }, [put, settle]);
  const redo = useCallback(() => {
    const h = hist.current, next = h.future.pop();
    if (!next) return;
    settle();
    h.past.push(latest.current); h.at = 0;
    put(next); bump(x => x + 1);
    settle(true);
  }, [put, settle]);
  /** Shows a revision again: the drawing rebuilds to it. One undo step; no new revision. */
  const goRev = useCallback((n: number) => {
    const t = jRef.current.revs[n];
    if (!t) return;
    settle();
    setJournal(j => (j.revs[n] ? { ...j, pos: n } : j));
    if (same(t.state, latest.current)) return;
    const h = hist.current;
    h.past.push(latest.current); if (h.past.length > HISTORY_MAX) h.past.shift();
    h.future = []; h.at = 0;
    put(t.state); bump(x => x + 1);
  }, [put, settle]);
  const canUndo = hist.current.past.length > 0, canRedo = hist.current.future.length > 0;

  const { ctx, rs } = useMemo(() => computeAll(state), [state]);
  const flags = useMemo(() => validate(state, rs, ctx), [state, rs, ctx]);
  const start = useMemo(() => defaultState(), []);
  const changes = useMemo(() => changeNames(start, state), [start, state]);
  useEffect(() => {
    if (gesture.current) return;
    revTimer.current = window.setTimeout(() => settle(), REV_MS);
    return () => clearTimeout(revTimer.current);
  }, [state, settle]);
  // The sections below the drawing follow a deferred copy of the model, so a drag never waits on them.
  const lowState = useDeferredValue(state);
  const low = useMemo(() => computeAll(lowState), [lowState]);
  const tips = useMemo(() => tippingPoints(lowState, low.ctx, low.rs), [lowState, low]);

  // Side by side (two or more structures) or one at a time. Side by side is the default whenever there are two.
  const [pairPref, setPairPref] = useState(true);
  const pair = pairPref && rs.length >= 2;
  // After a layout switch, the column that carries over arrives built, and the single drawing's labels come in sooner.
  const [keep, setKeep] = useState<string | null>(null);
  const [labelsAt, setLabelsAt] = useState<number | undefined>(undefined);

  // The structure in the drawing, kept by id, and the one it was rebuilt from.
  const [focusId, setFocusId] = useState(state.scenarios[0].id);
  const fi = Math.max(0, rs.findIndex(r => r.id === focusId));
  const r = rs[fi];
  const [fromId, setFromId] = useState<string | null>(null);
  const from = fromId !== null && fromId !== r.id ? (rs.find(x => x.id === fromId) ?? null) : null;
  const [shiftSeq, setShiftSeq] = useState(0);
  // Side by side shows every structure, so a pick only moves the focus; one at a time, it rebuilds the drawing.
  const pickNow = useRef<(i: number) => void>(() => {});
  pickNow.current = (i: number) => {
    const id = rs[i]?.id;
    if (!id || id === r.id) return;
    if (pair) { setFocusId(id); return; }
    setFromId(r.id); setFocusId(id); setShiftSeq(n => n + 1);
  };
  const pick = useCallback((i: number) => pickNow.current(i), []);

  const reduced = useReducedMotion();
  const [theme, setTheme] = useState<Theme>('light');
  const [view, setViewState] = useState<'summary' | 'assumptions'>(() =>
    typeof window !== 'undefined' && window.location.hash === '#assumptions' ? 'assumptions' : 'summary');
  const setView = useCallback((v: 'summary' | 'assumptions') => {
    setViewState(v);
    window.history.replaceState(null, '', v === 'assumptions' ? '#assumptions' : window.location.pathname + window.location.search);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);
  const [baseline, setBaseline] = useState<{ rs: ScenarioResult[]; state: CapState } | null>(null);
  const base = baseline ? (baseline.rs.find(x => x.id === r.id) ?? null) : null;
  const [audit, setAudit] = useState<AuditKey | null>(null);
  const [firstLoss, setFirstLoss] = useState(false);
  const [presenting, setPresenting] = useState(false);

  // Status line for actions that change things out of view.
  const [msg, setMsg] = useState<string | null>(init.note);
  const msgTimer = useRef(0);
  const say = useCallback((m: string) => {
    setMsg(m);
    clearTimeout(msgTimer.current);
    msgTimer.current = window.setTimeout(() => setMsg(null), 6000);
  }, []);
  useEffect(() => {
    if (!init.note) return;
    msgTimer.current = window.setTimeout(() => setMsg(null), 8000);
    return () => clearTimeout(msgTimer.current);
  }, [init.note]);

  // The live drawing. Figures type in place and tranches drag; each change is marked against the revision it came
  // from (or the pinned baseline): its stack drawn dashed, and a numbered tag on every figure that moved.
  const edit = useCallback((key: EditKey, v: number, how: 'type' | 'nudge') => {
    const before = latest.current;
    setApp(st => applyEdit(st, key, v), how === 'type');
    if (latest.current !== before) say(`${describe(before, latest.current)}. Undo takes it back.`);
  }, [setApp, say]);
  const [dragging, setDragging] = useState(false);
  const [scaleLock, setScaleLock] = useState<number | null>(null);
  const drag = useMemo<DragApi>(() => ({
    begin: scale => {
      settle();
      const h = hist.current;
      h.past.push(latest.current); if (h.past.length > HISTORY_MAX) h.past.shift();
      h.future = []; h.at = 0;
      gesture.current = { start: latest.current };
      setScaleLock(scale); setDragging(true);
    },
    move: fn => { const cur = latest.current, next = fn(cur); if (!same(next, cur)) put(next); },
    end: () => {
      const g = gesture.current;
      gesture.current = null;
      setDragging(false); setScaleLock(null);
      if (!g) return;
      bump(x => x + 1);
      if (same(g.start, latest.current)) { hist.current.past.pop(); return; }
      settle();
      say(`${describe(g.start, latest.current)}. Undo takes it back.`);
    },
  }), [put, settle, say]);
  const [marks, setMarks] = useState(true);
  const cur = journal.revs[journal.pos];
  const pending = useMemo(() => !same(cur.state, state), [cur, state]);
  const refRev = pending ? cur : cur.from !== null ? journal.revs[cur.from] : null;
  const refSrc = !marks ? null : baseline ? { n: null, name: 'the pinned baseline', state: baseline.state }
    : refRev ? { n: refRev.n, name: `Rev ${refRev.n}`, state: refRev.state } : null;
  const refState = refSrc?.state ?? null, refName = refSrc?.name ?? null, refN = refSrc?.n ?? null;
  const liveRef = useMemo<LiveRef | null>(() => {
    if (!refState || refName === null) return null;
    const { ctx: c, rs: list } = computeAll(refState);
    return { n: refN, name: refName, ctx: c, state: refState, rs: new Map(list.map(x => [x.id, x])) };
  }, [refState, refName, refN]);
  const tagN = liveRef ? (pending ? journal.revs.length : journal.pos) : null;
  const tagLabel = useMemo(() => (liveRef ? (pending ? describe(cur.state, state) : cur.label) : null), [liveRef, pending, cur, state]);
  const clash = useMemo(() => clashesOf(rs, ctx, flags), [rs, ctx, flags]);
  const onTag = useCallback((id: string, k: AuditKey) => { setFocusId(id); setAudit(k); }, []);
  const live = useMemo<Live>(() => ({
    state, ref: liveRef, tag: tagN, tagLabel, instant: dragging, scaleLock, edit, drag, clash, warn: say, onTag,
  }), [state, liveRef, tagN, tagLabel, dragging, scaleLock, edit, drag, clash, say, onTag]);
  const deckLive = useMemo<Live>(() => ({ ...NO_LIVE, ref: liveRef, tag: tagN, tagLabel, clash }), [liveRef, tagN, tagLabel, clash]);
  // A clash offers the way back: the latest revision that draws without one.
  const passCache = useRef(new Map<number, boolean>());
  const backTo = useMemo(() => {
    if (!clash.size) return null;
    for (let k = journal.revs.length - 1; k >= 0; k--) {
      if (k === journal.pos && !pending) continue;
      let ok = passCache.current.get(k);
      if (ok === undefined) { ok = passes(journal.revs[k].state); passCache.current.set(k, ok); }
      if (ok) return k;
    }
    return null;
  }, [clash, journal, pending]);
  const [revOpen, setRevOpen] = useState(false);
  const [printRevs, setPrintRevs] = useState(false);

  // The audience screen: the deck in a second window for the room's display, sent the model on every change and
  // driven from here (see screenLink.ts).
  const chan = useRef<BroadcastChannel | null>(null);
  const audWin = useRef<Window | null>(null);
  const audOn = useRef(false);
  const cmdSeq = useRef(0);
  const [aud, setAud] = useState<DeckPos | null>(null);
  const sendSnap = useRef<() => void>(() => {});
  sendSnap.current = () => chan.current?.postMessage({
    t: 'snap',
    snap: { state, theme, focus: fi, ref: refState && refName !== null ? { state: refState, name: refName, n: refN } : null, tag: tagN, tagLabel },
  } satisfies ScreenMsg);
  useEffect(() => {
    const ch = openChannel();
    chan.current = ch;
    if (!ch) return;
    ch.onmessage = (e: MessageEvent<ScreenMsg>) => {
      const m = e.data;
      if (m.t === 'hello') { audOn.current = true; sendSnap.current(); }
      else if (m.t === 'deck') { if (!audOn.current) { audOn.current = true; sendSnap.current(); } setAud(m.pos); }
      else if (m.t === 'bye') { audOn.current = false; setAud(null); }
    };
    // An audience screen left open from before a reload answers this, and picks up from here.
    ch.postMessage({ t: 'ping' } satisfies ScreenMsg);
    return () => { ch.close(); chan.current = null; };
  }, []);
  useEffect(() => { if (audOn.current) sendSnap.current(); }, [state, theme, fi, refState, refName, refN, tagN, tagLabel]);
  useEffect(() => {
    if (!aud) return;
    const id = window.setInterval(() => {
      if (audWin.current?.closed) { audWin.current = null; audOn.current = false; setAud(null); }
    }, 1000);
    return () => clearInterval(id);
  }, [aud]);
  const sendCmd = useCallback((c: DeckCmd) => { chan.current?.postMessage({ t: 'cmd', seq: ++cmdSeq.current, c } satisfies ScreenMsg); }, []);
  const openAudience = () => {
    if (audWin.current && !audWin.current.closed) { audWin.current.focus(); return; }
    if (!chan.current) { say('This browser cannot link a second window. Use Present on this screen instead.'); return; }
    const w = window.open(`${window.location.pathname}?screen=audience`, 'capital-stack-audience', 'popup,width=1280,height=720');
    if (!w) { say('The browser blocked the audience screen. Allow pop ups for this page, then try again.'); return; }
    audWin.current = w;
    say('Audience screen opened. Move it to the room display and press F there for full screen.');
  };
  const closeAudience = () => {
    chan.current?.postMessage({ t: 'close' } satisfies ScreenMsg);
    audWin.current = null; audOn.current = false; setAud(null);
  };
  // A presentation clicker sends Page Down and Page Up: they drive the audience screen while it is open.
  useEffect(() => {
    if (!aud || presenting) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [role="slider"]')) return;
      if (e.key === 'PageDown') { e.preventDefault(); sendCmd({ cmd: 'next' }); }
      else if (e.key === 'PageUp') { e.preventDefault(); sendCmd({ cmd: 'back' }); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [aud, presenting, sendCmd]);

  // Opening sequence: the section is poured once on load and on Replay, never on input changes.
  const [phase, setPhase] = useState<Phase>(() => (reduced ? 'done' : 'pre'));
  const [introToken, setIntroToken] = useState(1);
  const maxN = Math.max(...rs.map(x => x.segments.length));
  const endRef = useRef(0);
  endRef.current = pair ? pairEnd(maxN, rs.length) : keep && labelsAt !== undefined ? labelsAt + 650 : pourEnd(r.segments.length);
  useEffect(() => {
    if (reduced) { setPhase('done'); return; }
    setPhase('pre');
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
    // Pour once the type has loaded, so the font swap's relayout never lands mid pour and the callouts do not reflow.
    // A slow or missing font holds it back by 600ms at most.
    wait = window.setTimeout(go, 600);
    if (document.fonts?.status === 'loaded') go();
    else document.fonts?.ready.then(go, go);
    return () => { gone = true; clearTimeout(wait); cancelAnimationFrame(raf1); cancelAnimationFrame(raf2); clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [introToken]);
  useEffect(() => { if (reduced) setPhase('done'); }, [reduced]);
  const running = phase !== 'done';

  // Keys: undo and redo (text fields keep their own), Escape closes the audit drawer.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (presenting) return;
      if (e.key === 'Escape' && audit) { setAudit(null); return; }
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const t = e.target as HTMLElement;
      if (t.closest('textarea') || (t instanceof HTMLInputElement && !['range', 'checkbox', 'radio', 'button', 'file'].includes(t.type))) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
      else if ((k === 'z' && e.shiftKey) || k === 'y') { e.preventDefault(); redo(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo, audit, presenting]);

  // Print always shows the summary, fully drawn, without the drawer, at the print width.
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    const before = () => flushSync(() => { setPhase('done'); setViewState('summary'); setAudit(null); setPrinting(true); });
    const after = () => { setPrinting(false); setPrintRevs(false); };
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => { window.removeEventListener('beforeprint', before); window.removeEventListener('afterprint', after); };
  }, []);

  const printRevisions = () => { flushSync(() => setPrintRevs(true)); window.print(); };

  const share = async () => {
    const url = `${window.location.origin}${window.location.pathname}?s=${encodeState(state)}`;
    try {
      await navigator.clipboard.writeText(url);
      say('Share link copied. It carries every assumption on this page.');
    } catch {
      window.history.replaceState(null, '', url + window.location.hash);
      say('The share link is in the address bar. Copy it from there.');
    }
  };
  const load = useCallback<Load>((fn, said) => { setApp(fn, true); say(`${said} Undo takes it back.`); }, [setApp, say]);
  const resetModel = () => { setApp(() => defaultState(), true); say('Every input is back to the illustrative defaults. Undo brings your changes back.'); };
  const setProjectName = (v: string) => setApp(s => ({ ...s, project: { ...s.project, name: v } }));

  const P = state.project;
  const cpu = costPerUnit(state, ctx);
  const meta = [
    P.units > 0 ? `${P.units.toLocaleString('en-US')} units` : '',
    P.location,
    `${money(ctx.tdc)} total development cost`,
    cpu ? `${money(cpu)} per unit` : '',
    `${rs.length} structure${rs.length === 1 ? '' : 's'} compared`,
  ].filter(Boolean);

  const [heroRef, heroW] = useWidth<HTMLElement>();
  const heroEl = useRef<HTMLElement | null>(null);
  const heroCb = useCallback((el: HTMLElement | null) => { heroEl.current = el; heroRef(el); }, [heroRef]);
  const layoutW = printing ? PRINT_W : heroW;
  const side = layoutW >= 1000;
  const drawW = side ? PAGE_GEO.left + PAGE_GEO.colW + 36 + PAGE_GEO.calloutW : layoutW;
  const geo = geoFor(drawW);
  const highlight = audit ? auditLayers(audit, r) : null;
  const shownStyle: React.CSSProperties = { opacity: phase === 'pre' ? 0 : 1, transition: phase === 'run' ? `opacity 600ms ease-out ${labelsAt ?? 1350}ms` : 'opacity 300ms ease-out' };

  // Switching layouts: the structure in focus keeps its column, which slides from where it was to where it goes
  // (first, last, invert, play: transform only); the other structures pour in beside it.
  const flip = useRef<{ id: string; box: DOMRect; h: number } | null>(null);
  const colEl = (id: string) => Array.from(heroEl.current?.querySelectorAll<HTMLElement>('[data-col]') ?? []).find(e => e.dataset.col === id) ?? null;
  const switchView = (toPair: boolean) => {
    if (toPair === pair) return;
    const el = colEl(r.id);
    flip.current = !reduced && el ? { id: r.id, box: el.getBoundingClientRect(), h: Number(el.dataset.h) || 0 } : null;
    setFromId(null);
    setPairPref(toPair);
    if (reduced) { setKeep(null); setLabelsAt(undefined); return; }
    setKeep(r.id);
    setLabelsAt(toPair ? undefined : ARRIVE_LABELS);
    setPhase('pre');
    setIntroToken(t => t + 1);
  };
  useLayoutEffect(() => {
    const f = flip.current;
    flip.current = null;
    const el = f ? colEl(f.id) : null;
    if (!f || !el || !f.h) return;
    const b = el.getBoundingClientRect(), h = Number(el.dataset.h) || f.h;
    el.style.transformOrigin = '0 100%';
    el.style.transition = 'none';
    el.style.transform = `translate(${(f.box.left - b.left).toFixed(1)}px, ${(f.box.bottom - b.bottom).toFixed(1)}px) scale(${(f.box.width / b.width).toFixed(4)}, ${(f.h / h).toFixed(4)})`;
    void el.offsetWidth;
    el.style.transition = `transform ${SLIDE_MS}ms ${EASE_OUT}`;
    el.style.transform = '';
    const t = window.setTimeout(() => { el.style.transition = ''; el.style.transformOrigin = ''; }, SLIDE_MS + 60);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pairPref]);
  // A figure in the side by side view opens its calculation for its own structure.
  const auditPair = (i: number, k: AuditKey) => {
    const id = rs[i]?.id;
    if (!id) return;
    if (audit === k && r.id === id) { setAudit(null); return; }
    setFocusId(id); setAudit(k);
  };
  const open = audit ? { id: r.id, k: audit } : null;

  return (
    <>
    <LiveCtx.Provider value={live}>
    <div className={`${pe.root} ${cap.root} ${presenting ? pe.behind : ''}`} data-theme={theme} data-print={printRevs ? 'revs' : undefined}>
      <style>{'@media print { body { background: #fff !important; } }'}</style>
      <div className={`${pe.toolbar} noPrint`}>
        <div className="mx-auto flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-2 sm:px-8" style={{ maxWidth: 'var(--page-w)' }}>
          <a href="/" className="shrink-0 text-[15px] font-semibold text-[var(--ink)] no-underline hover:underline" style={{ fontFamily: 'var(--serif)' }} title="Back to the homepage">Devin Le</a>
          <span role="status" aria-live="polite" className="min-w-0 flex-1 truncate text-[12px] text-[var(--muted)]">{msg}</span>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {view === 'summary' && (running
              ? <button className={pe.btnGhost} onClick={() => setPhase('done')}>Skip</button>
              : <button className={pe.btnGhost} onClick={() => { setFromId(null); setKeep(null); setLabelsAt(undefined); setIntroToken(t => t + 1); }}>Replay</button>)}
            <button className={pe.btnGhost} onClick={() => { setBaseline({ rs, state }); say('Baseline pinned. The figures now show each change against it.'); }}>{baseline ? 'Re-pin baseline' : 'Pin baseline'}</button>
            {baseline && <button className={pe.btnGhost} onClick={() => setBaseline(null)}>Clear baseline</button>}
            <div role="radiogroup" aria-label="Theme" className={pe.seg}>
              <button role="radio" aria-checked={theme === 'light'} onClick={() => setTheme('light')}>Memo</button>
              <button role="radio" aria-checked={theme === 'dark'} onClick={() => setTheme('dark')}>Boardroom</button>
            </div>
            <button className={pe.btnGhost} onClick={share} title="Copy a link that opens this page with every assumption as it is now">Share link</button>
            <button className={pe.btnGhost} onClick={() => window.print()}>Print</button>
            <button className={pe.btnGhost} onClick={() => setView(view === 'assumptions' ? 'summary' : 'assumptions')}>{view === 'assumptions' ? 'Summary' : 'Assumptions'}</button>
            <button className={pe.btnGhost} onClick={openAudience} title="Show the deck in a second window for the room display, driven from this page">Audience screen</button>
            <button className={pe.btnGold} onClick={() => { setAudit(null); setPresenting(true); }}>Present</button>
          </div>
        </div>
      </div>

      <main className={`${pe.printMain} mx-auto px-5 pb-16 pt-10 sm:px-8`} style={{ maxWidth: 'var(--page-w)' }}>
        <header>
          <div className="flex flex-col-reverse gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 flex-1">
              <div className={pe.label}>Capital stack · cross section</div>
              <TitleField value={P.name} onChange={setProjectName} />
              <div className={`${cap.printMeta} mt-2 overflow-hidden text-[13px] text-[var(--muted)]`}>
                <ul className={cap.meta}>{meta.map((m, k) => <li key={k}>{m}</li>)}</ul>
              </div>
            </div>
            <div className="text-[12px] leading-5 text-[var(--muted)] sm:text-right">
              <div>Confidential · For discussion purposes only</div>
              {P.asOf && <div>As of {P.asOf}</div>}
            </div>
          </div>
          <hr className={`${pe.goldRule} mt-6`} />
          <div role="tablist" aria-label="View" className={`${pe.tabs} noPrint mt-5`}>
            <button role="tab" id="tab-summary" aria-selected={view === 'summary'} aria-controls="panel-view" className={`${pe.tab} !text-[15px]`} onClick={() => setView('summary')}>Summary</button>
            <button role="tab" id="tab-assumptions" aria-selected={view === 'assumptions'} aria-controls="panel-view" className={`${pe.tab} !text-[15px]`} onClick={() => setView('assumptions')}>
              Assumptions{changes.length > 0 && <span className="ml-1.5 text-[11px] text-[var(--gold-ink)]">{changes.length} changed</span>}
            </button>
          </div>
        </header>

        {view === 'assumptions' ? (
          <div id="panel-view" role="tabpanel" aria-labelledby="tab-assumptions" className={pe.viewIn}>
            <AssumptionsTab state={state} setApp={setApp} ctx={ctx} rs={rs} focus={fi} setFocus={setFocusId} start={start} changes={changes}
              history={{ undo, redo, canUndo, canRedo }} onResetModel={resetModel} onSummary={() => setView('summary')} say={say} />
          </div>
        ) : (
          <div id="panel-view" role="tabpanel" aria-labelledby="tab-summary">
            {/* The section */}
            <section id="section" ref={heroCb} className={`${cap.hero} mt-8`} aria-label="Cross section of the capital stack">
              <div className="noPrint flex flex-wrap items-end gap-x-6 gap-y-4">
                {rs.length >= 2 && (
                  <div role="radiogroup" aria-label="Layout of the drawing" className={`${pe.seg} ${cap.layoutSeg}`}>
                    <button role="radio" aria-checked={pair} onClick={() => switchView(true)}>Side by side</button>
                    <button role="radio" aria-checked={!pair} onClick={() => switchView(false)}>One at a time</button>
                  </div>
                )}
                {!pair && <Thumbs rs={rs} ctx={ctx} fi={fi} onPick={pick} />}
                <div className="ml-auto flex flex-wrap items-center gap-x-5 gap-y-2">
                  <label className={cap.toggle}>
                    <input type="checkbox" checked={marks} onChange={e => setMarks(e.target.checked)} />
                    <span>Mark changes</span>
                  </label>
                  {(!pair || (rs.length === 2 && layoutW >= TWIN_MIN)) && (
                    <label className={cap.toggle}>
                      <input type="checkbox" checked={firstLoss} onChange={e => setFirstLoss(e.target.checked)} />
                      <span>Mark first loss</span>
                    </label>
                  )}
                </div>
              </div>
              {pair ? (
                <div className={`${cap.pairWrap} mt-6`}>
                  {layoutW > 0 && (rs.length === 2 && layoutW >= TWIN_MIN
                    ? <Twin rs={rs} ctx={ctx} phase={phase} keepId={keep} geo={twinGeo(layoutW)} morphMs={reduced ? 0 : MORPH_MS} firstLoss={firstLoss} open={open} onAudit={auditPair} />
                    : <Multiples rs={rs} ctx={ctx} phase={phase} keepId={keep} w={layoutW} h={layoutW < 640 ? 180 : 220} open={open} onAudit={auditPair} />)}
                </div>
              ) : (
              <div className={`${cap.heroGrid} ${side ? cap.heroSide : ''} mt-6`}>
                <div className={cap.drawWrap} style={{ width: side ? drawW : '100%' }}>
                  <CrossSection rs={rs} ctx={ctx} fi={fi} phase={phase} highlight={highlight} firstLoss={firstLoss} geo={geo} morphMs={reduced ? 0 : MORPH_MS}
                    keepLayers={keep === r.id} labelsAt={keep === r.id ? labelsAt : undefined} />
                </div>
                <Readout r={r} base={base} open={audit} onAudit={k => setAudit(a => (a === k ? null : k))} style={shownStyle} />
              </div>
              )}
              {phase === 'done' && clash.size > 0 && (
                <div className={`${cap.clashStrip} noPrint`}>
                  <ul>
                    {rs.filter(x => clash.has(x.id)).flatMap(x => clash.get(x.id)!.lines.map((l, k) => (
                      <li key={`${x.id}${k}`}>
                        <span className={cap.clashX} aria-hidden>✕</span>
                        {rs.length > 1 ? `${shortName(x.name)}: ${l.charAt(0).toLowerCase()}${l.slice(1)}` : l}
                      </li>
                    )))}
                  </ul>
                  {backTo !== null && <button className={pe.btn} onClick={() => goRev(backTo)}>{backTo <= journal.pos ? 'Back' : 'Go'} to Rev {backTo}</button>}
                </div>
              )}
              {journal.revs.length > 1 && (
                <div className={`${cap.revStrip} noPrint`}>
                  <span className="text-[var(--muted)]">Revisions</span>
                  <input type="range" className={pe.range} min={0} max={journal.revs.length - 1} step={1} value={journal.pos}
                    onChange={e => goRev(Number(e.target.value))} aria-label="Revision on the drawing"
                    aria-valuetext={`Rev ${journal.pos}: ${cur.label}`} />
                  <span className={cap.revNow}><b>Rev {journal.pos}</b> · {clock(cur.at)} · {cur.label}</span>
                  <button className={pe.btnGhost} aria-expanded={revOpen} onClick={() => setRevOpen(o => !o)}>{revOpen ? 'Hide the list' : 'List and compare'}</button>
                </div>
              )}
              {revOpen && journal.revs.length > 1 && (
                <RevPanel revs={journal.revs} pos={journal.pos} focusId={r.id} width={layoutW} onGo={goRev} onPrint={printRevisions} />
              )}
              {!pair && from && (
                <div key={shiftSeq} className={`${cap.shiftWrap} noPrint`}>
                  <div className={pe.label}>The restructure</div>
                  <p className={`${pe.serif} mt-2 max-w-[60ch] text-[20px] leading-[1.45]`}>
                    {r.name} against {from.name}: {shiftSentence(from, r)}
                  </p>
                  <div className="mt-4 overflow-x-auto"><ShiftTable from={from} to={r} /></div>
                </div>
              )}
              <ol className={`${cap.notes} ${cap.printSmall} mt-6`}>
                <li>{pair ? 'Every structure is drawn to the same scale' : 'Drawn to scale'} against total development cost of {fullMoney(ctx.tdc)}. Senior debt sits at the ground line and is paid first; LP equity sits at the top and is paid last.</li>
                <li>The gold datum is the assumed leverage ceiling of {pct(ctx.maxCombinedLTC)}: a chosen constraint, not an industry rule. Hatched layers are other project sources.</li>
                {pair
                  ? <li className="noPrint">{rs.length === 2 && layoutW >= TWIN_MIN ? <>Each change reads from {shortName(rs[0].name)} to {shortName(rs[1].name)}. Point at a row to outline its layers in both sections.</> : 'Point at a row to outline its layers in every section.'} Select any figure for its calculation. Choose One at a time to rebuild a single structure in place.</li>
                  : <li className="noPrint">Pick a structure above, or a bar in the trade below, to rebuild the section. Select any figure for its calculation.</li>}
                <li className="noPrint">Drag the top edge of a debt layer to size it, or select a figure with a dotted underline and type a new one. Each change is numbered as a revision.{liveRef ? ` Dashed lines show the stack at ${liveRef.name}; a numbered triangle marks each figure that changed since.` : ''}</li>
              </ol>
            </section>

            <div className="noPrint">
              <Section id="trade" label="The trade" title={TRADE_TITLE}>
                <p className={cap.qLead}>{TRADE_LEAD}</p>
                <div className={pe.panel}><MTrade rs={low.rs} ctx={low.ctx} onPick={pick} tips={tips} /></div>
                <p className={cap.qFoot}>
                  Interest each year is the total debt times its blended rate, before fees and carry.{tradeTips(tips).length > 0 ? ' A gold tick marks a tipping point: the level the other structure sets, on the bar that would have to move to meet it.' : ''} Which side of the trade is better is a judgement this page does not make.
                </p>
                {tradeTips(tips).length > 0 && (
                  <details className={`${pe.disclose} mt-3`}>
                    <summary className="cursor-pointer text-[13px]">How the tipping points are found</summary>
                    <div className="mt-2 max-w-[78ch] space-y-2 text-[12.5px] leading-5 text-[var(--muted)]">
                      {tradeTips(tips).map(t => <p key={t.id}>{tipHow(t, low.rs)}</p>)}
                    </div>
                  </details>
                )}
              </Section>

              <Section id="reconcile" label="Funding check" title={reconTitle(low.rs, low.ctx)}>
                <div className={pe.panel}><MReconcile rs={low.rs} ctx={low.ctx} /></div>
                <p className={cap.qFoot}>
                  Senior loans are repaid first and junior loans next. The developer is the sponsor (GP); investors are the limited partners, whose share is LP equity. The lender's minimum is a test of the structure and moves no money.
                </p>
                <details className={`${pe.disclose} mt-3`}>
                  <summary className="cursor-pointer text-[13px]">The full sources and uses tables</summary>
                  <div className={`mt-4 grid grid-cols-1 gap-6 ${rs.length > 1 ? 'lg:grid-cols-2' : ''}`}>
                    {low.rs.map((x, k) => <MSourcesUses key={x.id + k} r={x} ctx={low.ctx} />)}
                  </div>
                </details>
              </Section>
            </div>

            <Section id="compare" label="Structure comparison" title="Every structure, side by side" className={`${pe.printTight} ${cap.printSection}`}>
              <MComparison rs={low.rs} ctx={low.ctx} baseRateLabel={lowState.market.sofrLabel} />
              <details className={`${pe.disclose} noPrint mt-5`}>
                <summary className="cursor-pointer text-[13.5px]">Full comparison: leverage, capitalization, cost of capital and the covenant</summary>
                <MFullComparison rs={low.rs} />
              </details>
            </Section>

            <div className="noPrint">
              <Section id="sensitivity" label="Sensitivity" title="LP equity and debt cost as terms move">
                <MSensitivity state={lowState} ctx={low.ctx} rs={low.rs} onLoad={load} tips={tips} />
              </Section>

              {state.meta.showSOFR && (
                <Section id="base-rate" label="Base rate" title="Debt cost across base rate cases">
                  <MBaseRateTables state={lowState} ctx={low.ctx} rs={low.rs} onLoad={load} />
                </Section>
              )}

            </div>
          </div>
        )}
        <RevPrint revs={journal.revs} name={P.name} />
      </main>

      {audit && view === 'summary' && !presenting && <AuditDrawer k={audit} r={r} ctx={ctx} state={state} onClose={() => setAudit(null)} />}
      {aud && !presenting && (
        <div className={`${cap.console} noPrint`} role="region" aria-label="Audience screen controls">
          <span className={cap.consoleNow} aria-live="polite">
            <span className="text-[var(--muted)]">Audience screen · </span>Slide {aud.s + 1} of {aud.total}: {aud.name}{aud.black ? ' · screen black' : ''}
          </span>
          <button className={pe.btnGhost} onClick={() => sendCmd({ cmd: 'back' })} title="Page Up">Back</button>
          <button className={pe.btn} onClick={() => sendCmd({ cmd: 'next' })} title="Page Down">Next</button>
          <button className={pe.btnGhost} aria-pressed={aud.black} onClick={() => sendCmd({ cmd: 'black' })}>{aud.black ? 'Show the screen' : 'Black screen'}</button>
          <button className={pe.btnGhost} onClick={closeAudience}>Close</button>
        </div>
      )}
    </div>
    </LiveCtx.Provider>
    {/* Outside the page, which is kept mounted for print but hidden on screen while the deck is open. */}
    {presenting && (
      <LiveCtx.Provider value={deckLive}>
        <Present state={state} ctx={ctx} rs={rs} theme={theme} startFocus={fi} tips={tips}
          onExit={() => setPresenting(false)} />
      </LiveCtx.Provider>
    )}
    </>
  );
}
