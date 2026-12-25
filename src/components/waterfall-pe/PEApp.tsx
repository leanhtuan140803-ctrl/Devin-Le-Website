'use client';
// The Skyline: an equity distribution waterfall for a sample deal. The page leads with the answer, in the engine's own
// words, and the cascade under it; the sale price at the end of the cascade can be dragged. Everything below is the
// support: the figures, the checks, the partners side by side, the cash position, the sensitivity and the schedule.
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_INPUTS, PERIODS_PER_YEAR } from '@/lib/waterfall/model.ts';
import type { Model } from '@/lib/waterfall/model.ts';
import { NO_TERMS } from '@/lib/waterfall-terms/engine.ts';
import { fitTerms, termsScheduleCsv } from '@/lib/waterfall-terms/model.ts';
import { NO_EVENTS, eventsActive } from './events';
import { effective, modelOf, termNames, termsOn } from './terms';
import type { PEInputs, SetApp } from './events';
import { facts } from './facts';
import type { Facts } from './facts';
import { Cascade, introTimeline } from './Cascade';
import type { IntroPhase } from './Cascade';
import { Headline } from './Headline';
import { Compare } from './Compare';
import { Checks } from './Checks';
import { Fade } from './Fade';
import { CashChart } from './CashChart';
import { Sensitivity } from './Sensitivity';
import { Schedule } from './Schedule';
import { AssumptionsTab } from './AssumptionsTab';
import { Deck, enterFullscreen, leaveFullscreen } from './Deck';
import type { Theme } from './Deck';
import { flushSync } from 'react-dom';
import { useReducedMotion, useReveal } from './Motion';
import { andList, returnsTakeaway, returnsTitle, yearsText } from './story';
import { fullMoney, headMoney, longDate, rate } from './format';
import type { Units } from './format';
import css from './sky.module.css';

/** A sample deal, not a real one: the name is a label for the model's default terms. */
const DEAL = 'The Skyline';

// One scenario: the spec's default case (Excel parity). Deal events start off, so it runs the spec's generator unchanged.
type ScenarioKey = 'base';
const SCEN: { key: ScenarioKey; name: string }[] = [{ key: 'base', name: 'Base' }];

function initialScenarios(): Record<ScenarioKey, PEInputs> {
  const d = DEFAULT_INPUTS();
  // Deal terms start off, padded to the default hurdles so an untouched page reads as unchanged.
  return { base: { ...d, events: NO_EVENTS(), terms: fitTerms(NO_TERMS(), d.hurdles.length, d.promotes, d.gpCoInvest) } };
}

type Hist = { past: PEInputs[]; future: PEInputs[]; at: number };
const COALESCE_MS = 600;
const HISTORY_MAX = 200;

const CHANGE_KEYS: (keyof PEInputs)[] = ['totalEquity', 'gpCoInvest', 'hurdles', 'promotes', 'frequency', 'startDate', 'holdPeriods', 'compounding', 'dateConvention', 'truncateRemaining', 'annualCashYield', 'saleProceeds', 'capitalCalls', 'source', 'imported', 'events', 'terms'];

const MemoSensitivity = memo(Sensitivity);
const MemoSchedule = memo(Schedule);
const MemoChart = memo(CashChart);

export default function PEApp() {
  // The start date defaults to today, which differs between server and browser: render after mount.
  const [scen, setScen] = useState<Record<ScenarioKey, PEInputs> | null>(null);
  useEffect(() => { setScen(initialScenarios()); }, []);
  if (!scen) return <div className={css.root} />;
  return <Loaded scen={scen} setScen={setScen} />;
}

function Section({ id, title, children, className, aside }: {
  id: string; title: string; children: React.ReactNode; className?: string; aside?: React.ReactNode;
}) {
  const [ref, hidden] = useReveal<HTMLElement>();
  return (
    <section id={id} ref={ref} aria-labelledby={`${id}-title`}
      className={`${css.reveal} ${hidden ? css.revealHidden : ''} ${className ?? ''} mt-16 scroll-mt-20`}>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <h2 id={`${id}-title`} className={`${css.serif} text-[26px] leading-tight`}>{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** "a" or "an" before a figure read aloud: an 8%, an 11%, an 18%, a 5%. */
const an = (s: string) => (/^(8|1[18](?![\d]))/.test(s) ? 'an' : 'a');

/** The deal in one line, from the inputs. */
function dealLine(a: PEInputs, f: Facts | null): string {
  const hs = a.hurdles.map(h => rate(h));
  const hurdles = hs.length === 1 ? `${an(hs[0])} ${hs[0]} hurdle` : `hurdles at ${hs.slice(0, -1).join(', ')} and ${hs[hs.length - 1]}`;
  const co = rate(a.gpCoInvest);
  const yrs = yearsText(a.holdPeriods, PERIODS_PER_YEAR[a.frequency]);
  return `Equity distribution waterfall for a sample deal: ${headMoney(f?.equity ?? a.totalEquity)} of equity, ${an(yrs)} ${yrs} year hold, ${hurdles}, and ${an(co)} ${co} GP co-invest.`;
}

type MenuEntry =
  | { kind: 'item'; label: string; onSelect: () => void; disabled?: boolean }
  | { kind: 'radio'; label: string; checked: boolean; onSelect: () => void }
  | { kind: 'sep' };

/** The page's lesser tools, out of the way: replay, baseline, theme and print. */
function MoreMenu({ items }: { items: MenuEntry[] }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const focusables = () => Array.from(wrap.current?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]:not(:disabled)') ?? []);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); btn.current?.focus(); } };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    const raf = requestAnimationFrame(() => focusables()[0]?.focus());
    return () => { window.removeEventListener('pointerdown', onDown); window.removeEventListener('keydown', onKey); cancelAnimationFrame(raf); };
  }, [open]);
  const onMenuKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Tab') { setOpen(false); return; }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const els = focusables();
    const i = els.indexOf(document.activeElement as HTMLButtonElement);
    const n = e.key === 'Home' ? 0 : e.key === 'End' ? els.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : -1) + els.length) % els.length;
    els[n]?.focus();
  };
  return (
    <div ref={wrap} className={css.menuWrap}>
      <button ref={btn} className={css.btnGhost} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(o => !o)}>More</button>
      {open && (
        <div role="menu" aria-label="More tools" className={css.menu} onKeyDown={onMenuKey}>
          {items.map((it, i) => it.kind === 'sep'
            ? <div key={i} role="separator" className={css.menuSep} />
            : (
              <button key={i} role={it.kind === 'radio' ? 'menuitemradio' : 'menuitem'} tabIndex={-1}
                aria-checked={it.kind === 'radio' ? it.checked : undefined}
                disabled={it.kind === 'item' ? it.disabled : undefined}
                className={css.menuItem}
                onClick={() => { setOpen(false); btn.current?.focus(); it.onSelect(); }}>
                {it.label}
              </button>
            ))}
        </div>
      )}
    </div>
  );
}

function Loaded({ scen, setScen }: {
  scen: Record<ScenarioKey, PEInputs>; setScen: React.Dispatch<React.SetStateAction<Record<ScenarioKey, PEInputs> | null>>;
}) {
  const active: ScenarioKey = 'base';
  const app = scen[active];

  // Every edit goes through setApp, which keeps a per scenario undo history. Edits less than
  // COALESCE_MS apart (a slider drag, a run of arrow keys) fold into one step.
  const latest = useRef(scen);
  const hist = useRef<Record<ScenarioKey, Hist>>({
    base: { past: [], future: [], at: 0 },
  });
  const put = useCallback((key: ScenarioKey, next: PEInputs) => {
    latest.current = { ...latest.current, [key]: next };
    setScen(latest.current);
  }, [setScen]);
  const setApp = useCallback<SetApp>((fn, record = false) => {
    const cur = latest.current[active];
    const next = fn(cur);
    if (next === cur || JSON.stringify(next) === JSON.stringify(cur)) return;
    const h = hist.current[active];
    const now = Date.now();
    if (record || now - h.at > COALESCE_MS) { h.past.push(cur); if (h.past.length > HISTORY_MAX) h.past.shift(); }
    h.at = record ? 0 : now;
    h.future = [];
    put(active, next);
  }, [active, put]);
  const undo = useCallback(() => {
    const h = hist.current[active], prev = h.past.pop();
    if (!prev) return;
    h.future.push(latest.current[active]); h.at = 0;
    put(active, prev);
  }, [active, put]);
  const redo = useCallback(() => {
    const h = hist.current[active], next = h.future.pop();
    if (!next) return;
    h.past.push(latest.current[active]); h.at = 0;
    put(active, next);
  }, [active, put]);
  const canUndo = hist.current[active].past.length > 0, canRedo = hist.current[active].future.length > 0;

  // The engine sees the generator's cash flow, or with deal events on, the adjusted one; with a deal term on, the
  // terms engine runs it. Every view reads the effective inputs (term sheet splits converted to promotes).
  const model = useMemo(() => modelOf(app), [app]);
  const eff = useMemo(() => effective(app), [app]);
  const f = useMemo(() => facts(model), [model]);
  // Sections below the fold render from a deferred copy, so an input change paints the cascade first.
  const lazyModel = useDeferredValue(model);
  const lazyApp = useDeferredValue(app);
  const reduced = useReducedMotion();
  const scenName = SCEN.find(s => s.key === active)!.name;

  // One setting for the page and the presentation deck: Memo (light) or Boardroom (dark). The deck uses the page's choice.
  const [theme, setTheme] = useState<Theme>('light');
  const [present, setPresent] = useState(false);
  const presentBtn = useRef<HTMLButtonElement>(null);
  // Starting values for each scenario, kept for Reset and for the changed-input markers.
  const [startScen] = useState(scen);
  const [view, setViewState] = useState<'summary' | 'assumptions'>(() =>
    typeof window !== 'undefined' && window.location.hash === '#assumptions' ? 'assumptions' : 'summary');
  const setView = useCallback((v: 'summary' | 'assumptions') => {
    setViewState(v);
    history.replaceState(null, '', v === 'assumptions' ? '#assumptions' : window.location.pathname + window.location.search);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);
  const resetScenario = () => setApp(() => startScen[active], true);
  const [baseline, setBaseline] = useState<{ f: Facts; label: string } | null>(null);
  const [units, setUnits] = useState<Units>('auto');
  const today = useMemo(() => longDate(new Date()), []);
  // True while the sale price handle is dragged: every figure on the page then changes at once, with the pointer.
  const [dragging, setDragging] = useState(false);

  // Opening sequence: runs once on load and on Replay, never on input changes.
  const [phase, setPhase] = useState<IntroPhase>(() => (reduced ? 'done' : 'pre'));
  const [introToken, setIntroToken] = useState(1);
  const fRef = useRef(f);
  fRef.current = f;
  useEffect(() => {
    if (reduced) { setPhase('done'); return; }
    setPhase('pre');
    let raf1 = 0, raf2 = 0, timer = 0;
    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        setPhase('run');
        timer = window.setTimeout(() => setPhase('done'), introTimeline(fRef.current).end);
      });
    });
    return () => { cancelAnimationFrame(raf1); cancelAnimationFrame(raf2); clearTimeout(timer); };
    // reduced is read at start only; a later change is handled by Skip semantics below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [introToken]);
  useEffect(() => { if (reduced) setPhase('done'); }, [reduced]);
  // Any click, tap or key during the opening finishes it at once.
  useEffect(() => {
    if (phase === 'done') return;
    const finish = (e: Event) => {
      if (e instanceof KeyboardEvent && ['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
      setPhase('done');
    };
    window.addEventListener('pointerdown', finish, true);
    window.addEventListener('keydown', finish, true);
    return () => { window.removeEventListener('pointerdown', finish, true); window.removeEventListener('keydown', finish, true); };
  }, [phase]);
  const replay = () => setIntroToken(t => t + 1);

  // Undo and redo on the Assumptions tab. Text fields keep their own native undo.
  useEffect(() => {
    if (present || view !== 'assumptions') return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const t = e.target as HTMLElement;
      if (t.closest('textarea') || (t instanceof HTMLInputElement && !['range', 'checkbox', 'radio', 'button', 'file'].includes(t.type))) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
      else if ((k === 'z' && e.shiftKey) || k === 'y') { e.preventDefault(); redo(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [present, view, undo, redo]);

  // Print always shows final values.
  useEffect(() => {
    const before = () => flushSync(() => { setPhase('done'); setViewState('summary'); });
    window.addEventListener('beforeprint', before);
    return () => window.removeEventListener('beforeprint', before);
  }, []);

  // Presentation: a full screen deck over the page. The page stays mounted behind it, so print still works.
  // Leaving full screen keeps the deck open (press F to return); Escape or End closes it.
  const startPresent = () => {
    setPresent(true);
    enterFullscreen();
  };
  const endPresent = useCallback(() => {
    setPresent(false);
    leaveFullscreen();
    requestAnimationFrame(() => presentBtn.current?.focus());
  }, []);

  const exportCsv = () => {
    const blob = new Blob([termsScheduleCsv(model)], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${DEAL.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${active}-schedule.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const changedCount = JSON.stringify(app) === JSON.stringify(startScen[active]) ? 0 : CHANGE_KEYS.filter(k => JSON.stringify(app[k]) !== JSON.stringify(startScen[active][k])).length;
  const p = PERIODS_PER_YEAR[app.frequency];
  const unit = p === 12 ? 'months' : p === 4 ? 'quarters' : 'years';

  const menu: MenuEntry[] = [
    ...(view === 'summary' && !reduced ? [{ kind: 'item', label: 'Replay the opening', onSelect: replay } as MenuEntry] : []),
    { kind: 'item', label: 'Pin the current case as baseline', onSelect: () => { if (f) setBaseline({ f, label: scenName }); }, disabled: !f },
    ...(baseline ? [{ kind: 'item', label: 'Clear the baseline', onSelect: () => setBaseline(null) } as MenuEntry] : []),
    { kind: 'sep' },
    { kind: 'radio', label: 'Memo theme (light)', checked: theme === 'light', onSelect: () => setTheme('light') },
    { kind: 'radio', label: 'Boardroom theme (dark)', checked: theme === 'dark', onSelect: () => setTheme('dark') },
    { kind: 'sep' },
    { kind: 'item', label: 'Print', onSelect: () => window.setTimeout(() => window.print(), 0) },
  ];

  return (
    <div className={css.root} data-theme={theme}>
      <style>{'@media print { body { background: #fff !important; } }'}</style>
      {/* Toolbar: the name links home; the deal's tools sit on the right. */}
      <div className={`${css.toolbar} noPrint ${present ? css.behind : ''}`} aria-hidden={present || undefined}>
        <div className="mx-auto flex items-center gap-4 px-5 py-2 sm:px-8" style={{ maxWidth: 'var(--page-w)' }}>
          <a href="/" className={css.home} title="Back to the homepage">Devin Le</a>
          <div className="ml-auto flex items-center gap-1.5">
            <MoreMenu items={menu} />
            <button className={css.btnGhost} onClick={exportCsv} disabled={!model.results}>Export CSV</button>
            <button ref={presentBtn} className={css.btn} onClick={startPresent} disabled={!f || !model.results}
              title="Full screen presentation for a live pitch. Arrow keys or a clicker to advance.">Present</button>
          </div>
        </div>
      </div>

      <main className={`${css.printMain} ${present ? css.behind : ''} mx-auto px-5 pb-16 pt-10 sm:px-8`} style={{ maxWidth: 'var(--page-w)' }} aria-hidden={present || undefined}>
        {/* 1. Deal header */}
        <header>
          {/* Wide screens: the date sits level with the title. Phones: title, deal, then the date. */}
          <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end sm:gap-x-8">
            <h1 className={css.title}>{DEAL}</h1>
            <div className="order-3 mt-2 text-[12px] leading-5 text-[var(--muted)] sm:order-none sm:mt-0 sm:pb-[7px] sm:text-right">As of {today}</div>
            <p className={`${css.dealLine} order-2 mt-2 sm:order-none sm:col-span-2`}>
              {dealLine(eff, f)}
              {eventsActive(app) && ' Deal events are on.'}
              {termsOn(eff) && ` Deal terms: ${andList(termNames(eff))}.`}
              {!model.excelVerified && <span style={{ color: 'var(--neg)' }}> Settings differ from the Excel model.</span>}
            </p>
          </div>
          <hr className={css.goldRule} style={{ marginTop: 24 }} />
          <div role="tablist" aria-label="View" className={`${css.tabs} noPrint mt-5`}>
            <button role="tab" id="tab-summary" aria-selected={view === 'summary'} aria-controls="panel-view" className={`${css.tab} !text-[15px]`} onClick={() => setView('summary')}>Summary</button>
            <button role="tab" id="tab-assumptions" aria-selected={view === 'assumptions'} aria-controls="panel-view" className={`${css.tab} !text-[15px]`} onClick={() => setView('assumptions')}>
              Assumptions{changedCount > 0 && <span className="ml-1.5 text-[11px] text-[var(--gp-ink)]">{changedCount} changed</span>}
            </button>
          </div>
        </header>

        {view === 'assumptions' ? (
          <div id="panel-view" role="tabpanel" aria-labelledby="tab-assumptions" key={`a-${active}`} className={css.viewIn}>
            <AssumptionsTab app={eff} setApp={setApp} model={model} f={f} startApp={startScen[active]} scenName={scenName}
              onReset={resetScenario} onSummary={() => setView('summary')} history={{ undo, redo, canUndo, canRedo }} />
          </div>
        ) : !f || !model.results ? (
          <div className={`${css.panel} mt-10 px-6 py-5 text-[14px]`}>
            <div className={`${css.serif} text-[20px]`}>The model did not run</div>
            <ul className="mt-2 list-disc pl-5" style={{ color: 'var(--neg)' }}>
              {model.validation.errors.map(e => <li key={e}>{e}</li>)}
            </ul>
            <button className={`${css.btnGold} mt-4`} onClick={() => setView('assumptions')}>Open assumptions</button>
          </div>
        ) : (
          <>
            {/* 2. The answer, in the engine's own words, and the cascade it comes from */}
            <section className={`${css.printTight} mt-10`} aria-labelledby="answer">
              <h2 id="answer" className={css.answer}><Fade text={`${returnsTitle(f)}.`} instant={dragging} /></h2>
              <p className={css.answerSub}><Fade text={returnsTakeaway(model, f, eff)} instant={dragging} /></p>
              <div className={`${phase === 'done' && reduced ? css.introFade : ''} mt-8`}>
                <Cascade f={f} base={baseline?.f ?? null} phase={phase} app={eff} setApp={setApp}
                  startSale={startScen[active].saleProceeds} dragging={dragging} setDragging={setDragging} />
              </div>
              {model.validation.warnings.length > 0 && (
                <div className="noPrint mt-3 space-y-0.5 text-[12px]" style={{ color: 'var(--neg)' }}>
                  {model.validation.warnings.map(w => <div key={w}>{w}</div>)}
                </div>
              )}
            </section>

            {/* 3. The six figures and the terms */}
            <div className={`${css.printTight} mt-14`}>
              <Headline model={model} app={eff} f={f} base={baseline?.f ?? null} instant={dragging} />
            </div>

            {/* 4. Every dollar is accounted for */}
            <Checks model={model} f={f} />

            {/* 5. LP and GP side by side */}
            <Section id="compare" title="Limited partner and general partner" className={css.printTight}>
              <Compare f={f} instant={dragging} />
            </Section>

            {/* Key assumptions, print only */}
            <div className="printOnly mt-4">
              <div className={css.label}>Key assumptions</div>
              <div className="mt-1 grid grid-cols-3 gap-x-6 text-[10px] leading-4">
                {keyAssumptions(eff).map(([k, v]) => (
                  <div key={k} className={`${css.keyRow} flex justify-between border-b border-[var(--rule)] py-0.5`}><span className="text-[var(--muted)]">{k}</span><span>{v}</span></div>
                ))}
              </div>
            </div>

            <div className="noPrint">
              <ChartSection model={lazyModel.results ? lazyModel : model} phase={phase} />

              <Section id="sensitivity" title="Returns across sale proceeds and hold">
                <MemoSensitivity app={lazyApp} />
                <p className="mt-3 text-[12px] text-[var(--muted)]">Each cell is a full rerun of the waterfall with that sale price and hold ({unit}). Nothing is interpolated.</p>
              </Section>

              <Section id="schedule" title="Cash flows by year"
                aside={
                  <div role="radiogroup" aria-label="Table units" className={css.seg}>
                    {(['auto', '$', '$K', '$MM', '$B'] as Units[]).map(u => (
                      <button key={u} role="radio" aria-checked={units === u} onClick={() => setUnits(u)}>{u === 'auto' ? 'Auto' : u}</button>
                    ))}
                  </div>
                }>
                <MemoSchedule model={lazyModel.results ? lazyModel : model} units={units} />
              </Section>
            </div>
          </>
        )}
      </main>

      {present && f && model.results && (
        <Deck app={eff} model={model} f={f} deal={DEAL} meta="Sample deal" today={today} theme={theme} onExit={endPresent} />
      )}
    </div>
  );
}

function ChartSection({ model, phase }: { model: Model; phase: IntroPhase }) {
  const [ref, hidden] = useReveal<HTMLDivElement>();
  return (
    <Section id="chart" title="Cumulative net cash by partner">
      <div ref={ref} className={`${css.panel} px-4 pb-3 pt-4`}>
        <MemoChart model={model} drawn={!hidden && phase === 'done'} />
      </div>
      <p className="mt-3 text-[12px] text-[var(--muted)]">Running total of each partner&apos;s distributions less contributions. Hover for full dollar values.</p>
    </Section>
  );
}

// From the user's inputs: with deal events on, the engine's copy is the adjusted cash flow.
function keyAssumptions(a: PEInputs): [string, string][] {
  const rows: [string, string][] = [
    ['GP co-invest', rate(a.gpCoInvest)],
    ['Hurdles', a.hurdles.map(h => rate(h)).join(' / ')],
    ['Promotes', a.promotes.map(x => rate(x)).join(' / ')],
    ['Frequency', a.frequency[0].toUpperCase() + a.frequency.slice(1)],
    ['Start date', a.startDate],
    ['Hold', `${a.holdPeriods} periods`],
  ];
  if (a.source === 'generator') {
    rows.unshift(['Total equity', fullMoney(a.totalEquity)]);
    rows.push(['Annual cash yield', rate(a.annualCashYield)], ['Sale proceeds', fullMoney(a.saleProceeds)]);
    if (eventsActive(a)) {
      const e = a.events;
      if (e.growth !== 0) rows.push(['Yield growth', `${rate(e.growth)} a year`]);
      if (e.leaseUpPeriods > 0) rows.push(['Lease up', `${e.leaseUpPeriods} periods at ${rate(e.leaseUpPct)}`]);
      e.refis.filter(r => r.amount > 0 && r.period >= 1 && r.period <= a.holdPeriods)
        .forEach(r => rows.push([`Distribution, period ${r.period}`, fullMoney(r.amount)]));
    }
  } else {
    rows.push(['Cash flow', a.imported?.name ?? 'Imported']);
  }
  const t = a.terms;
  if (t.test !== 'irr') rows.push(['Hurdle test', `${t.test === 'multiple' ? 'Multiple only' : 'IRR and multiple'}, ${t.multiples.map(m => `${m.toFixed(2)}x`).join(' / ')}`]);
  if (t.lpFirst) rows.push(['LP first', `To ${rate(t.lpFirstRate)}, then GP catch-up: ${t.gpCatchUp === 'capitalReturn' ? 'capital plus return' : t.gpCatchUp === 'capital' ? 'capital only' : 'none'}`]);
  if (t.fundCatchUp) rows.push(['GP catch-up', `${rate(t.fundShare)} to the GP after hurdle ${t.fundAfter + 1}`]);
  if (t.clawback) rows.push(['Clawback', t.clawbackTax > 0 ? `Net of ${rate(t.clawbackTax)} GP tax` : 'Gross']);
  if (t.fees) rows.push(['Sponsor fees', `${rate(t.acqFee)} / ${rate(t.amFee)} a year / ${rate(t.dispFee)}`]);
  if (t.splitMode) rows.push(['GP splits typed', t.gpSplits.map(g => rate(g)).join(' / ')]);
  return rows;
}
