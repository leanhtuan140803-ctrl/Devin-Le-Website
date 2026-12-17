'use client';
// Assumptions: every input of the model, in cards, with a live result beside them.
// Field patterns copy the waterfall page's Assumptions tab: arrow keys step a value, a gold dot and "was" mark a change
// from the illustrative defaults, and edits a moment apart fold into one undo step.
import { useEffect, useMemo, useState } from 'react';
import { JUNIOR_TYPES, OTHER_CLASSES, PRESETS, SPONSOR_CLASSES } from '@/lib/capital-stack/model.ts';
import type { CapState, JuniorType, OtherClass, PresetKey, Scenario, SponsorClass } from '@/lib/capital-stack/model.ts';
import { avgOutstanding, computeAll } from '@/lib/capital-stack/engine.ts';
import type { Context, ScenarioResult } from '@/lib/capital-stack/engine.ts';
import { sensitivityScenarios } from '@/lib/capital-stack/analysis.ts';
import { addJunior, applyPresetTo, presetChanges, setJuniorType, setSizing } from '@/lib/capital-stack/actions.ts';
import { addOther, addScenario, addSponsor, deleteScenario, duplicateScenario, resetScenario } from '@/lib/capital-stack/scenarios.ts';
import { FlipBar } from '../waterfall-pe/Motion';
import { Swap } from './Swap';
import { dMoney } from './text';
import { defaultStep, parse, said, show } from './num';
import type { Kind } from './num';
import pe from '../waterfall-pe/pe.module.css';
import cap from './cross.module.css';
import { bandFill } from './layers';
import { aAn, balanced, dBps, dPts, money, pct, rate2, rng } from './text';

export type SetApp = (fn: (s: CapState) => CapState, record?: boolean) => void;
export interface History { undo: () => void; redo: () => void; canUndo: boolean; canRedo: boolean }

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The commit, nudge and error logic every numeric input shares. */
function useNum(value: number | null, kind: Kind, min: number, max: number, onChange: (v: number | null) => void, nullable: boolean, step?: number) {
  const [text, setText] = useState(show(value, kind));
  const [bad, setBad] = useState(false);
  useEffect(() => { setText(show(value, kind)); setBad(false); }, [value, kind]);
  const commit = () => {
    const v = parse(text, kind);
    if (v === null) {
      if (nullable) { setBad(false); if (value !== null) onChange(null); } else setBad(true);
      return;
    }
    if (Number.isNaN(v) || v < min || v > max) { setBad(true); return; }
    setBad(false);
    if (v !== value) onChange(v);
  };
  const nudge = (dir: 1 | -1, big: boolean) => {
    const s = step ?? defaultStep(kind);
    const fromText = parse(text, kind);
    const baseV = fromText === null || Number.isNaN(fromText) ? (value ?? 0) : fromText;
    const raw = baseV + dir * s * (big ? 10 : 1);
    const v = Math.max(min, Math.min(max, kind === 'pct' ? Math.round(raw * 1e8) / 1e8 : Math.round(raw)));
    setBad(false);
    if (v !== value) onChange(v); else setText(show(value, kind));
  };
  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') commit();
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); nudge(e.key === 'ArrowUp' ? 1 : -1, e.shiftKey); }
  };
  return { text, setText, bad, commit, onKeyDown };
}

function NumField({ id, label, value, kind, min, max, onChange, slider, hint, was, nullable = false, step }: {
  id: string; label: string; value: number | null; kind: Kind; min: number; max: number; onChange: (v: number | null) => void;
  slider?: { min: number; max: number; step: number }; hint?: React.ReactNode; was?: number | null; nullable?: boolean; step?: number;
}) {
  const n = useNum(value, kind, min, max, onChange, nullable, step ?? slider?.step);
  const scale = kind === 'pct' ? 100 : 1;
  const changed = was !== undefined && !same(was, value);
  const v = value ?? 0;
  const fill = slider ? Math.max(0, Math.min(1, (v - slider.min) / (slider.max - slider.min || 1))) : 0;
  return (
    <div className="py-3">
      <div className="flex items-center justify-between gap-4">
        <label htmlFor={id} className="flex items-center gap-2 text-[13.5px]">
          {label}
          <span className={pe.changedDot} style={{ opacity: changed ? 1 : 0, transform: changed ? 'scale(1)' : 'scale(0.3)' }}
            title={changed ? `Changed from ${said(was ?? null, kind)}` : undefined} aria-hidden />
        </label>
        <span className="inline-flex items-center gap-1.5 text-[13px] text-[var(--muted)]">
          {kind === 'money' && '$'}
          <input id={id} inputMode="decimal" className={`${pe.field} ${n.bad ? pe.fieldBad : ''} ${kind === 'money' ? 'w-[150px]' : nullable ? 'w-[112px]' : 'w-[96px]'}`}
            value={n.text} placeholder={nullable ? 'Not assumed' : undefined} onChange={e => n.setText(e.target.value)} onBlur={n.commit}
            onKeyDown={n.onKeyDown} aria-invalid={n.bad} title="Arrow keys step the value. Shift steps ten times as far." />
          {kind === 'pct' && '%'}{kind === 'bps' && 'bps'}
        </span>
      </div>
      {n.bad && <div className="mt-1 text-right text-[12px] text-[var(--neg)]">Enter a value from {show(min, kind)} to {show(max, kind)}{nullable ? ', or leave it blank' : ''}.</div>}
      {slider && (
        <input type="range" className={pe.range} aria-label={`${label} slider`}
          style={{ ['--fill' as string]: `${(fill * 100).toFixed(2)}%` }}
          min={slider.min * scale} max={slider.max * scale} step={slider.step * scale}
          value={Math.min(slider.max, Math.max(slider.min, v)) * scale}
          onChange={e => onChange(kind === 'pct' ? Math.round((+e.target.value / scale) * 1e8) / 1e8 : Math.round(+e.target.value))} />
      )}
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        {hint ? <div className="mt-1 text-[12px] text-[var(--muted)]">{hint}</div> : <span />}
        {changed && <div className="mt-1 text-[11.5px] text-[var(--muted)]">was {said(was ?? null, kind)}</div>}
      </div>
    </div>
  );
}

/** A bare numeric input for the rows of a list. */
function MiniNum({ label, value, kind, min, max, onChange, nullable = false, width = 130 }: {
  label: string; value: number | null; kind: Kind; min: number; max: number; onChange: (v: number | null) => void; nullable?: boolean; width?: number;
}) {
  const n = useNum(value, kind, min, max, onChange, nullable);
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5 text-[13px] text-[var(--muted)]">
      {kind === 'money' && '$'}
      <input aria-label={label} inputMode="decimal" className={`${pe.field} ${n.bad ? pe.fieldBad : ''} min-w-0`} style={{ width }}
        value={n.text} placeholder={nullable ? 'Blank' : undefined} onChange={e => n.setText(e.target.value)} onBlur={n.commit}
        onKeyDown={n.onKeyDown} aria-invalid={n.bad} title={n.bad ? `Enter a value from ${show(min, kind)} to ${show(max, kind)}` : undefined} />
      {kind === 'pct' && '%'}
    </span>
  );
}

function TextField({ id, label, value, onChange, was, hint, placeholder }: {
  id: string; label: string; value: string; onChange: (v: string) => void; was?: string; hint?: string; placeholder?: string;
}) {
  const changed = was !== undefined && was !== value;
  return (
    <div className="py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <label htmlFor={id} className="flex items-center gap-2 text-[13.5px]">
          {label}
          <span className={pe.changedDot} style={{ opacity: changed ? 1 : 0, transform: changed ? 'scale(1)' : 'scale(0.3)' }} aria-hidden />
        </label>
        <input id={id} className={`${cap.textField} sm:!w-[290px]`} value={value} placeholder={placeholder} onChange={e => onChange(e.target.value)} spellCheck={false} />
      </div>
      {hint && <div className="mt-1 text-[12px] text-[var(--muted)]">{hint}</div>}
    </div>
  );
}

function Seg<T extends string>({ value, options, onChange, label }: {
  value: T; options: { v: T; label: string }[]; onChange: (v: T) => void; label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={pe.seg}>
      {options.map(o => <button key={o.v} role="radio" aria-checked={value === o.v} onClick={() => onChange(o.v)}>{o.label}</button>)}
    </div>
  );
}

function Row({ label, children, hint }: { label: React.ReactNode; children: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <div className="py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-[13.5px]">
        <span>{label}</span>{children}
      </div>
      {hint && <div className="mt-1 text-[12px] text-[var(--muted)]">{hint}</div>}
    </div>
  );
}

function Card({ n, title, sub, children }: { n: number; title: string; sub?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className={`${pe.panel} ${pe.riseIn} px-6 pb-3 pt-5`} style={{ ['--i' as string]: n }}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <div>
          <div className={pe.label}>{String(n).padStart(2, '0')}</div>
          <h3 className={`${pe.serif} text-[22px] leading-tight`}>{title}</h3>
        </div>
        {sub && <span className="text-right text-[12px] text-[var(--muted)]">{sub}</span>}
      </div>
      <div className="mt-2">{children}</div>
    </section>
  );
}

const Sub = ({ children }: { children: React.ReactNode }) => (
  <div className={`${pe.serif} mt-4 border-t border-[var(--rule)] pt-4 text-[17px]`}>{children}</div>
);

/* ───────────── Live result ───────────── */

function LiveFigure({ label, value, fmt, was, delta, color }: {
  label: string; value: number | null; fmt: (v: number) => string; was: number | null | undefined; delta: (d: number) => string; color?: string;
}) {
  const d = value !== null && was !== null && was !== undefined ? value - was : null;
  const unchanged = d === null || (value !== null && was !== null && was !== undefined && fmt(value) === fmt(was));
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-[var(--rule)] py-2.5 last:border-b-0">
      <span className="text-[12.5px] text-[var(--muted)]">{label}</span>
      <span className="text-right">
        <span className={`${pe.serif} text-[20px]`} style={{ color }}>{value === null ? 'n/a' : <Swap text={fmt(value)} />}</span>
        <span className="block text-[11.5px]" style={{ color: unchanged ? 'var(--muted)' : d! > 0 ? 'var(--pos)' : 'var(--neg)', opacity: unchanged ? 0.7 : 1 }}>
          {was === undefined ? 'new scenario' : unchanged ? 'unchanged' : delta(d!)}
        </span>
      </span>
    </div>
  );
}

function LivePanel({ r, r0, ctx, changes, history, onResetModel, onSummary }: {
  r: ScenarioResult; r0: ScenarioResult | undefined; ctx: Context; changes: string[]; history: History; onResetModel: () => void; onSummary: () => void;
}) {
  const scale = r.stackScale > 0 ? r.stackScale : 1;
  let cum = 0;
  return (
    <aside className={`${pe.panel} ${pe.live} ${pe.riseIn} px-5 py-4`} style={{ ['--i' as string]: 0 }} aria-live="polite">
      <div className="flex items-baseline justify-between gap-3">
        <div className={pe.label}>Live result</div>
        <span className="flex min-w-0 items-center gap-1.5 truncate text-[11.5px] text-[var(--muted)]"><span className={pe.pulse} />{r.name}</span>
      </div>
      <div className="mt-1">
        <LiveFigure label="LP equity required" value={r.lpRequired} fmt={money} was={r0?.lpRequired} delta={dMoney} color="var(--x-lp-ink)" />
        <LiveFigure label="Sponsor sources (GP)" value={r.sponsorTotal} fmt={money} was={r0?.sponsorTotal} delta={dMoney} color="var(--x-gp-ink)" />
        <LiveFigure label="Total debt" value={r.totalDebt} fmt={money} was={r0?.totalDebt} delta={dMoney} />
        <LiveFigure label="Blended cost of debt" value={r.blendedDebt ? r.blendedDebt.lo : null} fmt={rate2} was={r0 ? (r0.blendedDebt ? r0.blendedDebt.lo : null) : undefined} delta={dBps} />
        <LiveFigure label="Lender equity" value={r.covEquityPct} fmt={v => pct(v)} was={r0?.covEquityPct} delta={dPts} />
      </div>
      <div className={`${pe.label} mt-4`}>Capital stack</div>
      <div className="relative mt-2 h-[12px]" aria-hidden>
        {r.segments.map((s, k) => {
          const left = cum / scale; cum += s.amt;
          return <FlipBar key={`${s.key}-${k}`} left={left} width={s.amt / scale} className={`${cap.seg} ${s.key === 'gap' ? cap.gapFill : ''}`} style={bandFill(s.key)} />;
        })}
      </div>
      <div className="mt-2 space-y-1 text-[12px]">
        <div><span className={cap.mark}>{balanced(r) ? '✓' : '✕'}</span>{balanced(r) ? 'Sources balance uses' : `${money(Math.abs(r.gap))} ${r.gap > 0 ? 'short of uses' : 'over uses'}`}</div>
        <div><span className={cap.mark}>{r.covPass ? '✓' : '✕'}</span>{r.covPass ? 'Lender equity covenant met' : `Covenant short by ${money(r.covShortfall)}`}</div>
        <div><span className={cap.mark}>{r.totalLeverage <= ctx.maxCombinedLTC + 1e-9 ? '✓' : '✕'}</span>Total leverage {pct(r.totalLeverage)} against {aAn(pct(ctx.maxCombinedLTC))} {pct(ctx.maxCombinedLTC)} ceiling</div>
      </div>
      <div className="mt-4 border-t border-[var(--rule)] pt-3 text-[12px] text-[var(--muted)]">
        {changes.length === 0 ? 'No inputs changed from the illustrative defaults.' : `Changed: ${changes.slice(0, 8).join(', ')}${changes.length > 8 ? `, and ${changes.length - 8} more` : ''}.`}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button className={pe.btnGhost} onClick={history.undo} disabled={!history.canUndo} title="Undo (Ctrl+Z)">Undo</button>
        <button className={pe.btnGhost} onClick={history.redo} disabled={!history.canRedo} title="Redo (Ctrl+Shift+Z)">Redo</button>
        <button className={pe.btnGhost} onClick={onResetModel} disabled={changes.length === 0} title="Every input back to the illustrative defaults. Undo brings your changes back.">Reset model</button>
        <button className={`${pe.btnGold} ml-auto`} onClick={onSummary}>View summary</button>
      </div>
    </aside>
  );
}

/* ───────────── Preset preview ───────────── */

const PRESET_FIELD: Record<string, string> = {
  'senior.lender': 'Senior lender', 'senior.type': 'Loan type', 'senior.mode': 'Senior sizing', 'senior.ltc': 'Senior LTC', 'senior.amount': 'Senior amount',
  'senior.rateType': 'Rate type', 'senior.spreadBps': 'Spread', 'senior.origBps': 'Origination fee', 'senior.exitBps': 'Exit fee',
  'junior.type': 'Junior instrument', 'junior.label': 'Junior label', 'junior.mode': 'Junior sizing', 'junior.ltc': 'Junior LTC', 'junior.amount': 'Junior amount',
  'junior.rateMode': 'Junior pricing', 'junior.rate': 'Junior rate', 'junior.treatAsDebt': 'Junior classification', 'junior.origBps': 'Junior origination fee',
  'junior.currentPay': 'Current pay', tag: 'Tag',
};
function presetValue(path: string, v: unknown): string {
  if (v === '' || v === null || v === undefined) return 'blank';
  if (/\.(ltc|rate|currentPay)$/.test(path)) return pct(+(v as number), 2);
  if (/\.amount$/.test(path)) return money(+(v as number));
  if (/Bps$/.test(path)) return `${v} bps`;
  if (path === 'junior.treatAsDebt') return v ? 'debt' : 'outside debt';
  if (path === 'junior.type') return JUNIOR_TYPES[v as JuniorType];
  if (/\.mode$/.test(path)) return v === 'ltc' ? 'LTC' : 'amount';
  if (path === 'senior.rateType') return v === 'sofr' ? 'SOFR' : v === 'prime' ? 'Prime' : 'Fixed';
  if (path === 'junior.rateMode') return v === 'single' ? 'single rate' : 'range';
  return String(v);
}

/* ───────────── The tab ───────────── */

export function AssumptionsTab({ state, setApp, ctx, rs, focus, setFocus, start, changes, history, onResetModel, onSummary, say }: {
  state: CapState; setApp: SetApp; ctx: Context; rs: ScenarioResult[]; focus: number; setFocus: (id: string) => void;
  start: CapState; changes: string[]; history: History; onResetModel: () => void; onSummary: () => void; say: (msg: string) => void;
}) {
  const fi = Math.min(focus, state.scenarios.length - 1);
  const sc = state.scenarios[fi], r = rs[fi];
  const startRs = useMemo(() => computeAll(start).rs, [start]);
  const sc0 = start.scenarios.find(x => x.id === sc.id);
  const r0 = startRs.find(x => x.id === sc.id);
  const [preview, setPreview] = useState<PresetKey | null>(null);
  useEffect(() => { setPreview(null); }, [sc.id]);

  const upd = (f: (s: CapState) => void, record = false) => setApp(s => { const n = clone(s); f(n); return n; }, record);
  const updSc = (f: (x: Scenario) => void, record = false) => upd(s => { f(s.scenarios[fi]); }, record);
  const S = sc.senior, J = sc.junior, P = state.project, st = start;
  const id = (k: string) => `as-${sc.id}-${k}`;

  const sens = sensitivityScenarios(state, rs);
  const scenOpts = state.scenarios.map(x => ({ v: x.id, label: x.name }));

  const add = () => { const next = addScenario(state); setApp(() => next, true); setFocus(next.scenarios[next.scenarios.length - 1].id); say(`Added ${next.scenarios[next.scenarios.length - 1].name}.`); };
  const dup = () => { const next = duplicateScenario(state, fi); setApp(() => next, true); setFocus(next.scenarios[fi + 1].id); say(`Duplicated ${sc.name}.`); };
  const reset = () => { setApp(s => resetScenario(s, fi), true); say(`Reset ${sc.name} to the illustrative defaults. Undo brings your changes back.`); };
  const del = () => {
    if (state.scenarios.length <= 1) return;
    const nextFocus = state.scenarios[fi > 0 ? fi - 1 : 1].id;
    setApp(s => deleteScenario(s, fi), true);
    setFocus(nextFocus);
    say(`Deleted ${sc.name}. Undo brings it back.`);
  };

  const pv = preview ? applyPresetTo(sc, PRESETS[preview], P.tdc) : null;
  const pvChanges = pv ? presetChanges(sc, pv) : [];

  return (
    <div className="mt-6 grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="order-2 space-y-6 lg:order-1">
        <Card n={1} title="Project" sub={`${money(ctx.tdc)} total development cost`}>
          <TextField id="as-name" label="Project name" value={P.name} was={st.project.name} onChange={v => upd(s => { s.project.name = v; })} />
          <TextField id="as-loc" label="Location" value={P.location} was={st.project.location} onChange={v => upd(s => { s.project.location = v; })} />
          <TextField id="as-asof" label="As of" value={P.asOf} was={st.project.asOf} onChange={v => upd(s => { s.project.asOf = v; })} />
          <NumField id="as-units" label="Units" kind="int" value={P.units} min={0} max={100000} was={st.project.units}
            onChange={v => upd(s => { s.project.units = v as number; })} hint={P.units > 0 && ctx.tdc > 0 ? `${money(ctx.tdc / P.units)} per unit` : undefined} />
          <NumField id="as-tdc" label="Total development cost" kind="money" value={P.tdc} min={0} max={1e12} was={st.project.tdc}
            slider={{ min: 1e7, max: Math.max(2.5e8, P.tdc), step: 1e5 }} onChange={v => upd(s => { s.project.tdc = v as number; })}
            hint="Total uses. Every source is sized against it." />
          <NumField id="as-land" label="Land basis" kind="money" value={P.landBasis} min={0} max={1e12} was={st.project.landBasis}
            onChange={v => upd(s => { s.project.landBasis = v as number; })} hint="For reference only. It does not enter the stack." />
          <NumField id="as-cons" label="Construction period (months)" kind="int" value={P.constructionMonths} min={0} max={240} was={st.project.constructionMonths}
            slider={{ min: 6, max: 60, step: 1 }} onChange={v => upd(s => { s.project.constructionMonths = v as number; })}
            hint="Drives interest carry, preferred accrual and the unused fee." />
          <details className={`${pe.disclose} border-t border-[var(--rule)]`}>
            <summary className="cursor-pointer py-3 text-[13.5px]">More project details</summary>
            <NumField id="as-fin" label="Financing term (months)" kind="int" value={P.financingMonths} min={0} max={600} was={st.project.financingMonths}
              onChange={v => upd(s => { s.project.financingMonths = v as number; })} hint="For reference only." />
            <NumField id="as-stab" label="Stabilization period (months)" kind="int" value={P.stabilizationMonths} min={0} max={240} was={st.project.stabilizationMonths}
              onChange={v => upd(s => { s.project.stabilizationMonths = v as number; })} hint="For reference only." />
            <TextField id="as-exit" label="Exit assumption" value={P.exitAssumption} was={st.project.exitAssumption} onChange={v => upd(s => { s.project.exitAssumption = v; })} />
          </details>
        </Card>

        <Card n={2} title="Market and leverage" sub={`Ceiling ${pct(ctx.maxCombinedLTC)} · equity required ${pct(ctx.reqEquityPct)}`}>
          <NumField id="as-sofr" label="Base rate (SOFR)" kind="pct" value={state.market.sofr} min={0} max={0.5} was={st.market.sofr}
            slider={{ min: 0, max: 0.08, step: 0.0005 }} onChange={v => upd(s => { s.market.sofr = v as number; })} />
          <TextField id="as-sofrlabel" label="Base rate note" value={state.market.sofrLabel} was={st.market.sofrLabel}
            onChange={v => upd(s => { s.market.sofrLabel = v; })} hint="Shown with the rate in the comparison and the open items. Clear it to drop that item." />
          <NumField id="as-prime" label="Prime rate" kind="pct" value={state.market.prime} min={0} max={0.5} was={st.market.prime}
            slider={{ min: 0, max: 0.12, step: 0.0005 }} onChange={v => upd(s => { s.market.prime = v as number; })} />
          <NumField id="as-ceiling" label="Assumed maximum combined LTC" kind="pct" value={state.conv.maxCombinedLTC} min={0} max={2} was={st.conv.maxCombinedLTC}
            slider={{ min: 0.5, max: 0.95, step: 0.005 }} onChange={v => upd(s => { s.conv.maxCombinedLTC = v as number; })}
            hint="A chosen underwriting constraint, not an industry rule. Its complement is the equity the lender requires." />
          <Row label="Sponsor equity the lender counts" hint="Which sponsor dollars count toward the lender equity covenant. Every sponsor dollar still funds the project.">
            <Seg label="Sponsor equity the lender counts" value={state.conv.sponsorBasis} onChange={v => upd(s => { s.conv.sponsorBasis = v; }, true)}
              options={[{ v: 'credited', label: 'Credited only' }, { v: 'total', label: 'All sponsor sources' }]} />
          </Row>
        </Card>

        <Card n={3} title="Sponsor sources (GP)" sub={`${money(ctx.sponsorTotal)} total · ${money(ctx.sponsorCredited)} credited`}>
          {state.sponsor.length === 0 && <p className="py-2 text-[12.5px] text-[var(--muted)]">No sponsor sources. Add a line for cash, deferred fee or other sponsor capital.</p>}
          <div>
            {state.sponsor.map((x, k) => (
              <div key={x.id} className={`${cap.lineRow} ${pe.riseIn}`}>
                <input aria-label={`Sponsor line ${k + 1} label`} className={cap.textField} value={x.label} onChange={e => upd(s => { s.sponsor[k].label = e.target.value; })} />
                <select aria-label={`Sponsor line ${k + 1} class`} className={cap.select} value={x.cls} onChange={e => upd(s => { s.sponsor[k].cls = e.target.value as SponsorClass; }, true)}>
                  {(Object.keys(SPONSOR_CLASSES) as SponsorClass[]).map(c => <option key={c} value={c}>{SPONSOR_CLASSES[c]}</option>)}
                </select>
                <MiniNum label={`Sponsor line ${k + 1} amount`} kind="money" value={+x.amount || 0} min={0} max={1e12} onChange={v => upd(s => { s.sponsor[k].amount = v as number; })} />
                <span className="flex items-center gap-3 text-[12.5px]">
                  <label className="flex items-center gap-1.5 whitespace-nowrap">
                    <input type="checkbox" checked={!!x.credit} onChange={e => upd(s => { s.sponsor[k].credit = e.target.checked; }, true)} /> Lender credit
                  </label>
                  <button className={pe.btnGhost} onClick={() => upd(s => { s.sponsor.splice(k, 1); }, true)} aria-label={`Remove sponsor line ${k + 1}`}>Remove</button>
                </span>
              </div>
            ))}
          </div>
          <div className="border-t border-[var(--rule)] py-3">
            <button className={pe.btnGhost} onClick={() => setApp(addSponsor, true)}>Add sponsor source</button>
          </div>
        </Card>

        <Card n={4} title="Other project sources" sub={ctx.otherTotal > 0 ? `${money(ctx.otherTotal)} total` : 'None entered'}>
          {state.other.length === 0 && <p className="py-2 text-[12.5px] text-[var(--muted)]">None. Add a soft loan, a grant or tax credit equity. Each is placed in the stack by its class.</p>}
          <div>
            {state.other.map((x, k) => {
              const cls = (OTHER_CLASSES as Record<string, unknown>)[x.cls] ? x.cls : 'other';
              return (
                <div key={x.id} className={`${pe.riseIn} border-t border-[var(--rule)] py-2 first:border-t-0`}>
                  <div className={cap.lineRow} style={{ borderTop: 0 }}>
                    <input aria-label={`Other source ${k + 1} label`} className={cap.textField} value={x.label} onChange={e => upd(s => { s.other[k].label = e.target.value; })} />
                    <select aria-label={`Other source ${k + 1} class`} className={cap.select} value={cls} onChange={e => upd(s => { s.other[k].cls = e.target.value as OtherClass; }, true)}>
                      {(Object.keys(OTHER_CLASSES) as OtherClass[]).map(c => <option key={c} value={c}>{OTHER_CLASSES[c].label}</option>)}
                    </select>
                    <MiniNum label={`Other source ${k + 1} amount`} kind="money" value={+x.amount || 0} min={0} max={1e12} onChange={v => upd(s => { s.other[k].amount = v as number; })} />
                    <button className={pe.btnGhost} onClick={() => upd(s => { s.other.splice(k, 1); }, true)} aria-label={`Remove other source ${k + 1}`}>Remove</button>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--muted)]">
                    <span>{OTHER_CLASSES[cls].note}.</span>
                    {OTHER_CLASSES[cls].wacc === 'rate' && (
                      <span className="inline-flex items-center gap-2">
                        {cls === 'soft' ? 'Rate' : 'Required return'}
                        <MiniNum label={`Other source ${k + 1} ${cls === 'soft' ? 'rate' : 'required return'}`} kind="pct" value={x.rate} min={0} max={1} nullable width={84}
                          onChange={v => upd(s => { s.other[k].rate = v; })} />
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="border-t border-[var(--rule)] py-3">
            <button className={pe.btnGhost} onClick={() => setApp(addOther, true)}>Add project source</button>
          </div>
        </Card>

        <Card n={5} title="Scenarios" sub={`${state.scenarios.length} structure${state.scenarios.length === 1 ? '' : 's'}`}>
          <div className="py-2">
            <div role="radiogroup" aria-label="Scenario to edit" className={cap.pick}>
              {state.scenarios.map((x, k) => (
                <button key={x.id + k} role="radio" aria-checked={k === fi} onClick={() => setFocus(x.id)}>{x.name}</button>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button className={pe.btnGhost} onClick={add}>Add scenario</button>
              <button className={pe.btnGhost} onClick={dup}>Duplicate</button>
              <button className={pe.btnGhost} onClick={reset} disabled={same(sc, resetScenario(state, fi).scenarios[fi])}>Reset to defaults</button>
              <button className={pe.btnGhost} onClick={del} disabled={state.scenarios.length <= 1}>Delete</button>
            </div>
          </div>

          <TextField id={id('name')} label="Scenario name" value={sc.name} was={sc0?.name} onChange={v => updSc(x => { x.name = v; })}
            hint={sc.name.trim() ? undefined : 'A blank name shows as blank everywhere. Give the structure a name.'} />
          <TextField id={id('tag')} label="Tag" value={sc.tag} was={sc0?.tag} onChange={v => updSc(x => { x.tag = v; })} placeholder="Single-lender, two-tranche" />

          <Row label="Start from a preset" hint="Replaces the senior and junior terms. Sponsor, other sources and the project stay as they are.">
            <span className="flex flex-wrap justify-end gap-2">
              {(Object.keys(PRESETS) as PresetKey[]).map(k => (
                <button key={k} className={preview === k ? pe.btnGold : pe.btn} aria-pressed={preview === k} onClick={() => setPreview(p => (p === k ? null : k))}>{PRESETS[k].label}</button>
              ))}
            </span>
          </Row>
          {preview && pv && (
            <div className={`${cap.preview} ${pe.riseIn}`} role="region" aria-label="Preset changes">
              {pvChanges.length === 0 ? <div>{PRESETS[preview].label} matches this scenario already. Nothing would change.</div> : (
                <>
                  <div className="font-medium">{PRESETS[preview].label} changes {pvChanges.length} term{pvChanges.length === 1 ? '' : 's'}:</div>
                  <ul className="mt-1">
                    {pvChanges.map(c => <li key={c.path}>{PRESET_FIELD[c.path] ?? c.path}: {presetValue(c.path, c.from)} to {presetValue(c.path, c.to)}</li>)}
                  </ul>
                </>
              )}
              <div className="mt-2 flex gap-2">
                <button className={pe.btnGold} disabled={pvChanges.length === 0}
                  onClick={() => { const k = preview; setApp(s => { const n = clone(s); n.scenarios[fi] = applyPresetTo(n.scenarios[fi], PRESETS[k], n.project.tdc); return n; }, true); setPreview(null); say(`Applied ${PRESETS[k].label} to ${sc.name}.`); }}>
                  Apply preset
                </button>
                <button className={pe.btnGhost} onClick={() => setPreview(null)}>Cancel</button>
              </div>
            </div>
          )}

          <Sub>Senior debt</Sub>
          <TextField id={id('lender')} label="Lender" value={S.lender} was={sc0?.senior.lender} onChange={v => updSc(x => { x.senior.lender = v; })} placeholder="Not identified" />
          <TextField id={id('stype')} label="Loan type" value={S.type} was={sc0?.senior.type} onChange={v => updSc(x => { x.senior.type = v; })} />
          <Row label="Sized by" hint="LTC sizes the loan from total cost; an amount gives the implied LTC. Switching carries the figure across, so the two never disagree.">
            <Seg label="Senior sizing" value={S.mode} onChange={v => setApp(s => setSizing(s, fi, 'senior', v), true)}
              options={[{ v: 'ltc', label: 'LTC' }, { v: 'amount', label: 'Amount' }]} />
          </Row>
          {S.mode === 'ltc'
            ? <NumField id={id('sltc')} label="Senior LTC" kind="pct" value={S.ltc} min={0} max={2} was={sc0?.senior.ltc}
              slider={{ min: 0.4, max: 0.9, step: 0.0025 }} onChange={v => updSc(x => { x.senior.ltc = v as number; })} hint={`${money(r.seniorAmt)} senior loan`} />
            : <NumField id={id('samt')} label="Senior amount" kind="money" value={S.amount} min={0} max={1e12} was={sc0?.senior.amount}
              slider={{ min: 0, max: Math.max(ctx.tdc, S.amount), step: 1e5 }} onChange={v => updSc(x => { x.senior.amount = v as number; })} hint={`${pct(r.seniorLTC)} LTC`} />}
          <Row label="Rate">
            <Seg label="Senior rate type" value={S.rateType} onChange={v => updSc(x => { x.senior.rateType = v; }, true)}
              options={[{ v: 'sofr', label: 'SOFR' }, { v: 'prime', label: 'Prime' }, { v: 'fixed', label: 'Fixed' }]} />
          </Row>
          {S.rateType === 'fixed'
            ? <NumField id={id('fixed')} label="Fixed rate" kind="pct" value={S.fixedRate} min={0} max={1} was={sc0?.senior.fixedRate}
              slider={{ min: 0.03, max: 0.12, step: 0.0005 }} onChange={v => updSc(x => { x.senior.fixedRate = v as number; })} />
            : <>
              <NumField id={id('spread')} label="Spread" kind="bps" value={S.spreadBps} min={0} max={5000} was={sc0?.senior.spreadBps}
                slider={{ min: 0, max: 800, step: 5 }} onChange={v => updSc(x => { x.senior.spreadBps = v as number; })}
                hint={`${S.rateType === 'prime' ? 'Prime' : 'SOFR'} ${rate2(r.baseRate)} plus ${S.spreadBps} bps = ${rate2(r.seniorRate)} all in`} />
              <Row label="Base rate floor">
                <Seg label="Base rate floor" value={S.useFloor ? 'on' : 'off'} onChange={v => updSc(x => { x.senior.useFloor = v === 'on'; }, true)}
                  options={[{ v: 'off', label: 'Off' }, { v: 'on', label: 'On' }]} />
              </Row>
              {S.useFloor && <NumField id={id('floor')} label="Floor" kind="pct" value={S.floor} min={0} max={1} was={sc0?.senior.floor}
                slider={{ min: 0, max: 0.06, step: 0.0005 }} onChange={v => updSc(x => { x.senior.floor = v as number; })} />}
              <Row label="Base rate cap">
                <Seg label="Base rate cap" value={S.useCap ? 'on' : 'off'} onChange={v => updSc(x => { x.senior.useCap = v === 'on'; }, true)}
                  options={[{ v: 'off', label: 'Off' }, { v: 'on', label: 'On' }]} />
              </Row>
              {S.useCap && <NumField id={id('cap')} label="Cap" kind="pct" value={S.cap} min={0} max={1} was={sc0?.senior.cap}
                slider={{ min: 0, max: 0.08, step: 0.0005 }} onChange={v => updSc(x => { x.senior.cap = v as number; })} hint="A cap of zero reads as no cap." />}
            </>}
          <details className={`${pe.disclose} border-t border-[var(--rule)]`}>
            <summary className="cursor-pointer py-3 text-[13.5px]">Fees and closing costs <span className="ml-1 text-[12px] text-[var(--muted)]">{r.feesEntered ? money(r.feesTotal) : 'none entered'}</span></summary>
            <div className="grid grid-cols-1 gap-x-8 md:grid-cols-2">
              {([['origBps', 'Origination fee'], ['exitBps', 'Exit fee'], ['extBps', 'Extension fee'], ['unusedBps', 'Unused fee']] as const).map(([k, l]) => (
                <NumField key={k} id={id(k)} label={l} kind="bps" value={S[k]} min={0} max={10000} was={sc0?.senior[k]} onChange={v => updSc(x => { x.senior[k] = v as number; })} />
              ))}
              {([['legal', 'Legal'], ['thirdParty', 'Third-party reports'], ['appraisal', 'Appraisal'], ['engineering', 'Engineering'], ['closing', 'Closing costs']] as const).map(([k, l]) => (
                <NumField key={k} id={id(k)} label={l} kind="money" value={S[k]} min={0} max={1e11} was={sc0?.senior[k]} onChange={v => updSc(x => { x.senior[k] = v as number; })} />
              ))}
            </div>
            <TextField id={id('ir')} label="Interest reserve" value={S.interestReserve} was={sc0?.senior.interestReserve} onChange={v => updSc(x => { x.senior.interestReserve = v; })} />
          </details>

          <Sub>Junior capital</Sub>
          <Row label="Instrument">
            <select aria-label="Junior instrument" className={`${cap.select} sm:!w-[290px]`} value={J.type} onChange={e => setApp(s => setJuniorType(s, fi, e.target.value as JuniorType), true)}>
              {(Object.keys(JUNIOR_TYPES) as JuniorType[]).map(t => <option key={t} value={t}>{JUNIOR_TYPES[t]}</option>)}
            </select>
          </Row>
          {J.type === 'none' ? (
            <div className="flex flex-wrap items-center justify-between gap-2 py-3 text-[12.5px] text-[var(--muted)]">
              <span>Senior debt and equity only.</span>
              <button className={pe.btn} onClick={() => setApp(s => addJunior(s, fi), true)}>Add junior capital</button>
            </div>
          ) : (
            <>
              <TextField id={id('jlabel')} label="Label" value={J.label} was={sc0?.junior.label} onChange={v => updSc(x => { x.junior.label = v; })} />
              <Row label="Sized by">
                <Seg label="Junior sizing" value={J.mode} onChange={v => setApp(s => setSizing(s, fi, 'junior', v), true)}
                  options={[{ v: 'ltc', label: 'Share of cost' }, { v: 'amount', label: 'Amount' }]} />
              </Row>
              {J.mode === 'ltc'
                ? <NumField id={id('jltc')} label="Share of total cost" kind="pct" value={J.ltc} min={0} max={2} was={sc0?.junior.ltc}
                  slider={{ min: 0, max: 0.4, step: 0.0025 }} onChange={v => updSc(x => { x.junior.ltc = v as number; })}
                  hint={`${money(r.juniorAmt)}. Room under the ceiling: ${money(r.juniorCapacity)}`} />
                : <NumField id={id('jamt')} label="Junior amount" kind="money" value={J.amount} min={0} max={1e12} was={sc0?.junior.amount}
                  slider={{ min: 0, max: Math.max(ctx.tdc * 0.4, J.amount), step: 1e5 }} onChange={v => updSc(x => { x.junior.amount = v as number; })}
                  hint={`${pct(r.juniorLTC)} of total cost`} />}
              <Row label="Classification" hint={J.treatAsDebt ? 'Inside total debt, combined debt LTC and the blended cost of debt.' : 'Shown as preferred equity: outside total debt, combined debt LTC and the blended cost of debt, on its own line.'}>
                <Seg label="Junior classification" value={J.treatAsDebt ? 'debt' : 'equity'} onChange={v => updSc(x => { x.junior.treatAsDebt = v === 'debt'; }, true)}
                  options={[{ v: 'debt', label: 'Debt' }, { v: 'equity', label: 'Outside debt' }]} />
              </Row>
              <Row label="Pricing">
                <Seg label="Junior pricing" value={J.rateMode} onChange={v => updSc(x => { x.junior.rateMode = v; }, true)}
                  options={[{ v: 'single', label: 'Single rate' }, { v: 'range', label: 'Range' }]} />
              </Row>
              {J.rateMode === 'single'
                ? <NumField id={id('jrate')} label={J.treatAsDebt ? 'Rate' : 'Preferred return'} kind="pct" value={J.rate} min={0} max={2} was={sc0?.junior.rate}
                  slider={{ min: 0.05, max: 0.25, step: 0.0025 }} onChange={v => updSc(x => { x.junior.rate = v as number; })} />
                : <>
                  <div className="grid grid-cols-1 gap-x-8 md:grid-cols-2">
                    <NumField id={id('jlo')} label="Low" kind="pct" value={J.rateLo} min={0} max={2} was={sc0?.junior.rateLo} onChange={v => updSc(x => { x.junior.rateLo = v as number; })} />
                    <NumField id={id('jhi')} label="High" kind="pct" value={J.rateHi} min={0} max={2} was={sc0?.junior.rateHi} onChange={v => updSc(x => { x.junior.rateHi = v as number; })} />
                  </div>
                  <Row label="Case" hint="Range carries both ends through the figures. Low, mid or high prices at one point.">
                    <Seg label="Junior range case" value={J.rangeCase} onChange={v => updSc(x => { x.junior.rangeCase = v; }, true)}
                      options={[{ v: 'range', label: 'Range' }, { v: 'low', label: 'Low' }, { v: 'mid', label: 'Mid' }, { v: 'high', label: 'High' }]} />
                  </Row>
                </>}
              <NumField id={id('jcp')} label="Current pay" kind="pct" value={J.currentPay} min={0} max={1} was={sc0?.junior.currentPay}
                slider={{ min: 0, max: 1, step: 0.05 }} onChange={v => updSc(x => { x.junior.currentPay = v as number; })} hint="Disclosure only. Carry is charged on the full balance." />
              <details className={`${pe.disclose} border-t border-[var(--rule)]`}>
                <summary className="cursor-pointer py-3 text-[13.5px]">Fees and term</summary>
                <div className="grid grid-cols-1 gap-x-8 md:grid-cols-2">
                  <NumField id={id('jorig')} label="Origination fee" kind="bps" value={J.origBps} min={0} max={10000} was={sc0?.junior.origBps} onChange={v => updSc(x => { x.junior.origBps = v as number; })} />
                  <NumField id={id('jexit')} label="Exit fee" kind="bps" value={J.exitBps} min={0} max={10000} was={sc0?.junior.exitBps} onChange={v => updSc(x => { x.junior.exitBps = v as number; })} />
                  <NumField id={id('jterm')} label="Term (months)" kind="int" value={J.termMonths} min={0} max={600} was={sc0?.junior.termMonths} onChange={v => updSc(x => { x.junior.termMonths = v as number; })} />
                </div>
              </details>
            </>
          )}

          <Sub>Interest carry</Sub>
          <Row label="Model interest carry" hint="Optional. Balance × rate × construction period × average outstanding balance.">
            <Seg label="Model interest carry" value={sc.carry.on ? 'on' : 'off'} onChange={v => updSc(x => { x.carry.on = v === 'on'; }, true)}
              options={[{ v: 'off', label: 'Off' }, { v: 'on', label: 'On' }]} />
          </Row>
          {sc.carry.on && (
            <div className={pe.riseIn}>
              <Row label="Average outstanding from">
                <Seg label="Average outstanding source" value={sc.carry.useSchedule ? 'schedule' : 'flat'} onChange={v => updSc(x => { x.carry.useSchedule = v === 'schedule'; }, true)}
                  options={[{ v: 'flat', label: 'One figure' }, { v: 'schedule', label: 'Draw schedule' }]} />
              </Row>
              {sc.carry.useSchedule
                ? <TextField id={id('sched')} label="Draw schedule (% outstanding by period)" value={sc.carry.schedule} was={sc0?.carry.schedule}
                  onChange={v => updSc(x => { x.carry.schedule = v; })} hint={`Average ${pct(avgOutstanding(sc), 1)}. Numbers separated by commas; anything else is skipped.`} />
                : <NumField id={id('avgout')} label="Average outstanding balance" kind="pct" value={sc.carry.avgOut} min={0} max={1} was={sc0?.carry.avgOut}
                  slider={{ min: 0.3, max: 1, step: 0.01 }} onChange={v => updSc(x => { x.carry.avgOut = v as number; })} />}
              <div className="pb-2 text-[12px] text-[var(--muted)]">Interest carry {rng(r.carryTotal, money)} over {pct(r.avgOut, 0)} average outstanding.</div>
            </div>
          )}

          <Sub>Required returns</Sub>
          <div className="grid grid-cols-1 gap-x-8 md:grid-cols-2">
            <NumField id={id('rgp')} label="GP required return" kind="pct" value={sc.ret.gp} min={0} max={2} nullable was={sc0?.ret.gp}
              onChange={v => updSc(x => { x.ret.gp = v; })} />
            <NumField id={id('rlp')} label="LP required return" kind="pct" value={sc.ret.lp} min={0} max={2} nullable was={sc0?.ret.lp}
              onChange={v => updSc(x => { x.ret.lp = v; })} />
          </div>
          <p className="pb-2 text-[12px] text-[var(--muted)]">
            Blank means not assumed, never zero. {r.wacc ? `Weighted cost of capital ${rng(r.wacc, rate2)}.` : `The weighted cost of capital stays withheld until the ${r.waccMissing.join(' and the ')} ${r.waccMissing.length === 1 ? 'is' : 'are'} set.`}
          </p>

          <Sub>LP equity</Sub>
          <Row label="Enter LP equity by hand" hint={sc.lpOverride.on ? 'LP equity is this figure, not the residual. The gap shows any difference.' : `Calculated as the residual: ${money(Math.max(0, r.lpResidual))}.`}>
            <Seg label="Enter LP equity by hand" value={sc.lpOverride.on ? 'on' : 'off'} onChange={v => updSc(x => { x.lpOverride.on = v === 'on'; }, true)}
              options={[{ v: 'off', label: 'Off' }, { v: 'on', label: 'On' }]} />
          </Row>
          {sc.lpOverride.on && <NumField id={id('lpo')} label="LP equity" kind="money" value={sc.lpOverride.amount} min={0} max={1e12} was={sc0?.lpOverride.amount}
            onChange={v => updSc(x => { x.lpOverride.amount = v as number; })} />}
        </Card>

        <Card n={6} title="Sensitivity" sub="The tables on the summary">
          <div>
            <NumField id="as-smin" label="Minimum senior LTC" kind="pct" value={+state.conv.sensMin} min={0} max={2} was={st.conv.sensMin} onChange={v => upd(s => { s.conv.sensMin = v as number; })} />
            <NumField id="as-smax" label="Maximum senior LTC" kind="pct" value={+state.conv.sensMax} min={0} max={2} was={st.conv.sensMax} onChange={v => upd(s => { s.conv.sensMax = v as number; })} />
            <NumField id="as-sstep" label="Step" kind="pct" value={+state.conv.sensStep} min={0} max={1} was={st.conv.sensStep} onChange={v => upd(s => { s.conv.sensStep = v as number; })} hint="At least 0.25%." />
          </div>
          <Row label="Senior LTC table">
            <select aria-label="Scenario for the senior LTC table" className={`${cap.select} sm:!w-[290px]`} value={rs[sens.a].id}
              onChange={e => upd(s => { s.conv.sensScenA = e.target.value; }, true)}>
              {scenOpts.map(o => <option key={o.v} value={o.v}>{o.label}</option>)}
            </select>
          </Row>
          <TextField id="as-jrlist" label="Junior cost cases (%)" value={state.conv.jrSensList} was={st.conv.jrSensList} onChange={v => upd(s => { s.conv.jrSensList = v; })} hint="Numbers separated by commas." />
          <Row label="Junior pricing table">
            <select aria-label="Scenario for the junior pricing table" className={`${cap.select} sm:!w-[290px]`} value={rs[sens.b].id}
              onChange={e => upd(s => { s.conv.sensScenB = e.target.value; }, true)}>
              {scenOpts.map(o => <option key={o.v} value={o.v}>{o.label}</option>)}
            </select>
          </Row>
          <Row label="Base rate table" hint="Each structure repriced at each base rate case. Off by default, as in the exhibit.">
            <Seg label="Base rate table" value={state.meta.showSOFR ? 'on' : 'off'} onChange={v => upd(s => { s.meta.showSOFR = v === 'on'; }, true)}
              options={[{ v: 'off', label: 'Off' }, { v: 'on', label: 'On' }]} />
          </Row>
          {state.meta.showSOFR && <TextField id="as-sofrlist" label="Base rate cases (%)" value={state.conv.sofrList} was={st.conv.sofrList} onChange={v => upd(s => { s.conv.sofrList = v; })} hint="Numbers separated by commas." />}
        </Card>
        <p className="text-[12px] text-[var(--muted)]">
          Every figure reruns the full model as you type. Arrow keys step a field and Shift steps ten times as far. Ctrl+Z undoes a change.
        </p>
      </div>

      <div className="order-1 lg:sticky lg:top-[64px] lg:order-2">
        <LivePanel r={r} r0={r0} ctx={ctx} changes={changes} history={history} onResetModel={onResetModel} onSummary={onSummary} />
      </div>
    </div>
  );
}
