'use client';
// The figures beside the drawing: LP equity required as the lead, five supporting figures under it, each one a door to
// its audit trail. Figures change by crossfade, never by counting.
import type { CapState } from '@/lib/capital-stack/model.ts';
import { OTHER_CLASSES, SPONSOR_CLASSES } from '@/lib/capital-stack/model.ts';
import type { Context, ScenarioResult, SegmentKey } from '@/lib/capital-stack/engine.ts';
import pe from '../waterfall-pe/pe.module.css';
import cap from './cross.module.css';
import { balanced, bps, covenantMargin, dBps, dMoney, dPts, fullMoney, money, pct, rate2, rng } from './text';
import { DEBT_KEYS } from './layers';
import { Swap } from './Swap';
import { refOf, useLive } from './live';
import { RevTag } from './marks';

export type AuditKey = 'lp' | 'gp' | 'debt' | 'blend' | 'cov' | 'su';
export const AUDIT_NAME: Record<AuditKey, string> = {
  lp: 'LP equity required', gp: 'Sponsor sources (GP)', debt: 'Total debt and combined LTC',
  blend: 'Blended cost of debt', cov: 'Lender equity covenant', su: 'Sources and uses',
};
/** The layers each figure is built from, outlined on the drawing while its audit is open. */
export function auditLayers(k: AuditKey, r: ScenarioResult): Set<SegmentKey> {
  if (k === 'lp') return new Set<SegmentKey>(['lp']);
  if (k === 'gp') return new Set<SegmentKey>(['gp']);
  if (k === 'debt' || k === 'blend') return new Set(DEBT_KEYS);
  if (k === 'cov') return new Set<SegmentKey>(['gp', 'lp', 'tce']);
  return new Set(r.segments.map(s => s.key));
}

function Delta({ d, fmt, same }: { d: number; fmt: (d: number) => string; same: boolean }) {
  if (same) return <span className="text-[var(--muted)]">No change vs baseline</span>;
  return <span style={{ color: d > 0 ? 'var(--pos)' : 'var(--neg)' }}>{fmt(d)} vs baseline</span>;
}
const ink = (s: string) => <span className="text-[var(--ink)]">{s}</span>;

export function Readout({ r, base, open, onAudit, style }: {
  r: ScenarioResult; base: ScenarioResult | null; open: AuditKey | null; onAudit: (k: AuditKey) => void; style?: React.CSSProperties;
}) {
  const m = covenantMargin(r);
  const bal = balanced(r);
  const live = useLive();
  const was = refOf(live, r.id);
  const tag = (now: (x: ScenarioResult) => string) => (was && live.tag !== null && now(r) !== now(was) ? <RevTag n={live.tag} what={live.tagLabel ?? undefined} /> : null);
  const TXT: Record<AuditKey, (x: ScenarioResult) => string> = {
    lp: x => money(x.lpRequired), gp: x => money(x.sponsorTotal), debt: x => `${money(x.totalDebt)} ${pct(x.combinedDebtLTC)} ${pct(x.totalLeverage)}`,
    blend: x => (x.blendedDebt ? rng(x.blendedDebt, rate2) : 'n/a'), cov: x => `${pct(x.covEquityPct)} ${x.covPass}`, su: x => `${money(x.sources)} ${money(x.uses)}`,
  };
  const rows: { k: AuditKey; label: string; fig: string; raw: number | null; detail: React.ReactNode; delta: React.ReactNode }[] = [
    {
      k: 'gp', label: 'Sponsor sources (GP)', fig: money(r.sponsorTotal), raw: r.sponsorTotal,
      detail: <>{r.sponsorTotal <= 0.5 ? 'No sponsor lines' : r.sponsorCredited >= r.sponsorTotal - 0.5 ? 'Credited in full' : r.sponsorCredited <= 0.5 ? 'None credited' : <>{ink(money(r.sponsorCredited))} credited</>} · {ink(pct(r.gpShare))} of common equity</>,
      delta: base && <Delta d={r.sponsorTotal - base.sponsorTotal} fmt={dMoney} same={money(r.sponsorTotal) === money(base.sponsorTotal)} />,
    },
    {
      k: 'debt', label: 'Total debt', fig: money(r.totalDebt), raw: r.totalDebt,
      detail: <>Combined LTC {ink(pct(r.combinedDebtLTC))} · total leverage {ink(pct(r.totalLeverage))}</>,
      delta: base && <Delta d={r.totalDebt - base.totalDebt} fmt={dMoney} same={money(r.totalDebt) === money(base.totalDebt)} />,
    },
    {
      k: 'blend', label: 'Blended cost of debt', fig: r.blendedDebt ? rng(r.blendedDebt, rate2) : 'n/a', raw: r.blendedDebt ? r.blendedDebt.lo : null,
      detail: !r.blendedDebt ? 'No debt in this structure'
        : <>Senior {ink(rate2(r.seniorRate))}{r.juniorIsDebt ? <> · junior {ink(rng(r.juniorRate, rate2))}</> : r.prefEquity > 0 ? ' · preferred sits outside debt' : ' · one debt tranche'}</>,
      delta: base && (r.blendedDebt && base.blendedDebt
        ? <Delta d={r.blendedDebt.lo - base.blendedDebt.lo} fmt={dBps} same={rate2(r.blendedDebt.lo) === rate2(base.blendedDebt.lo)} />
        : <span className="text-[var(--muted)]">n/a vs baseline</span>),
    },
    {
      k: 'cov', label: 'Lender equity', fig: pct(r.covEquityPct), raw: r.covEquityPct,
      detail: <>Required {ink(pct(r.covRequiredPct))} · {!r.covPass ? <>✕ short by {ink(money(r.covShortfall))}</> : money(m.amt) === money(0) ? '✓ met, no margin' : <>✓ {ink(money(m.amt))} to spare</>}</>,
      delta: base && <Delta d={r.covEquityPct - base.covEquityPct} fmt={dPts} same={pct(r.covEquityPct) === pct(base.covEquityPct)} />,
    },
    {
      k: 'su', label: 'Sources and uses', fig: money(r.sources), raw: r.sources,
      detail: <>Uses {ink(money(r.uses))} · {bal ? '✓ balanced' : <>✕ {ink(money(Math.abs(r.gap)))} {r.gap > 0 ? 'short' : 'excess'}</>}</>,
      delta: base && <Delta d={r.sources - base.sources} fmt={dMoney} same={money(r.sources) === money(base.sources)} />,
    },
  ];
  return (
    <div className={cap.readout} style={style}>
      <button className={cap.rLead} aria-expanded={open === 'lp'} onClick={() => onAudit('lp')} aria-label={`LP equity required, ${money(r.lpRequired)}: show how it is calculated`}>
        <span className={cap.rLbl}>LP equity required{tag(TXT.lp)}</span>
        <span className={cap.rHero} data-fig="lpRequired" data-raw={r.lpRequired}><Swap text={money(r.lpRequired)} /></span>
        <span className={cap.rSub}><Swap text={`${pct(r.lpPctTDC)} of total cost · ${r.lpOverridden ? 'entered by hand' : `${pct(r.lpShare)} of common equity`}`} /></span>
        {base && <span className={cap.rDelta}><Delta d={r.lpRequired - base.lpRequired} fmt={dMoney} same={money(r.lpRequired) === money(base.lpRequired)} /></span>}
      </button>
      <div className={cap.rList}>
        {rows.map(x => (
          <button key={x.k} className={cap.rRow} aria-expanded={open === x.k} onClick={() => onAudit(x.k)}
            aria-label={`${x.label}, ${x.fig}: show how it is calculated`}>
            <span className={cap.rRowLbl}>{x.label}{tag(TXT[x.k])}</span>
            <span className={cap.rRowFig} data-fig={x.k} data-raw={x.raw ?? ''}><Swap text={x.fig} /></span>
            <span className={cap.rRowDet}>{x.detail}</span>
            {base && <span className={cap.rRowDelta}>{x.delta}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ───────────── Audit trail ───────────── */

function Row({ k, v }: { k: React.ReactNode; v: React.ReactNode }) {
  return <div className={cap.aRow}><span className="text-[var(--muted)]">{k}</span><span className="text-right">{v}</span></div>;
}
function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="mt-4"><div className={`${pe.label} mb-1`}>{title}</div>{children}</div>;
}

export function Audit({ k, r, ctx, state }: { k: AuditKey; r: ScenarioResult; ctx: Context; state: CapState }) {
  const tdc = <>Total development cost {fullMoney(ctx.tdc)}</>;
  const source = <Part title="Source">calcScenario in the capital stack model, ported line for line from the exhibit and tested against it. The outlined layers on the drawing are the ones this figure is built from.</Part>;
  if (k === 'lp') return (
    <>
      <div className={pe.formula}>Common equity = TDC − total debt − preferred − grants − unclassified</div>
      <div className={pe.formula}>LP = common equity − sponsor sources − tax credit equity</div>
      <Part title="Values">
        <Row k="Common equity" v={fullMoney(r.commonEquity)} />
        <Row k="Less sponsor sources" v={fullMoney(-r.sponsorApplied)} />
        <Row k="Less tax credit equity" v={fullMoney(-r.otherTce)} />
        <Row k="Residual" v={fullMoney(r.lpResidual)} />
        <Row k="LP equity required" v={<span className="text-[var(--x-lp-ink)]">{fullMoney(r.lpRequired)}</span>} />
      </Part>
      <div className="mt-2 text-[12.5px] text-[var(--muted)]">
        {r.lpOverridden ? 'Entered by hand, so the residual above is shown for reference only.' : 'Never below zero: a negative residual means sponsor sources exceed the requirement.'}
      </div>
      <Part title="Drivers">{tdc}; total debt {fullMoney(r.totalDebt)}; preferred {fullMoney(r.prefEquity)}; grants {fullMoney(r.otherGrant)}; unclassified {fullMoney(r.otherOther)}</Part>
      {source}
    </>
  );
  if (k === 'gp') return (
    <>
      <div className={pe.formula}>Sponsor sources = Σ sponsor lines</div>
      <div className={pe.formula}>GP share = (common equity − LP − tax credit equity) ÷ common equity</div>
      <Part title="Lines">
        {state.sponsor.length === 0 && <div className="text-[var(--muted)]">No sponsor lines entered.</div>}
        {state.sponsor.map(s => (
          <Row key={s.id} k={`${s.label || 'Unlabeled'} · ${SPONSOR_CLASSES[s.cls]}${s.credit ? '' : ', not credited'}`} v={fullMoney(+s.amount || 0)} />
        ))}
        <Row k="Total" v={<span className="text-[var(--x-gp-ink)]">{fullMoney(r.sponsorTotal)}</span>} />
        <Row k="Credited by the lender" v={fullMoney(r.sponsorCredited)} />
        <Row k="Share of common equity" v={pct(r.gpShare)} />
      </Part>
      {source}
    </>
  );
  if (k === 'debt') return (
    <>
      <div className={pe.formula}>Total debt = senior + junior debt + soft debt</div>
      <div className={pe.formula}>Combined LTC = total debt ÷ TDC</div>
      <Part title="Values">
        <Row k="Senior debt" v={fullMoney(r.seniorAmt)} />
        <Row k="Junior debt" v={fullMoney(r.juniorDebt)} />
        <Row k="Soft debt" v={fullMoney(r.softDebt)} />
        <Row k="Total debt" v={fullMoney(r.totalDebt)} />
        <Row k="Combined debt LTC" v={pct(r.combinedDebtLTC, 2)} />
        <Row k="Total leverage with preferred" v={pct(r.totalLeverage, 2)} />
      </Part>
      <Part title="Drivers">{tdc}; senior {r.sc.senior.mode === 'ltc' ? `LTC ${pct(r.sc.senior.ltc, 2)}` : `amount ${fullMoney(r.sc.senior.amount)}`}{r.juniorOn ? `; junior ${r.juniorIsDebt ? 'debt' : 'outside debt'} at ${pct(r.juniorLTC, 2)}` : ''}</Part>
      {source}
    </>
  );
  if (k === 'blend') return (
    <>
      <div className={pe.formula}>(senior × <i>r</i><sub>s</sub> + junior debt × <i>r</i><sub>j</sub> + soft interest) ÷ total debt</div>
      {r.blendedDebt ? (
        <Part title="Values">
          <Row k={`Senior, weight ${pct(r.seniorWt)}`} v={rate2(r.seniorRate)} />
          {r.juniorIsDebt && <Row k={`Junior, weight ${pct(r.juniorWt)}`} v={rng(r.juniorRate, rate2)} />}
          {r.softDebt > 0 && <Row k={`Soft debt, weight ${pct(r.softWt)}`} v={`${fullMoney(r.softInterest)} a year`} />}
          <Row k="Blended" v={rng(r.blendedDebt, rate2)} />
        </Part>
      ) : <div className="mt-2 text-[var(--muted)]">This structure has no debt, so there is no blended cost.</div>}
      <div className="mt-2 text-[12.5px] text-[var(--muted)]">
        {r.prefEquity > 0 ? 'Preferred equity sits outside total debt and does not enter the blend. ' : ''}Before fees and interest carry.
      </div>
      <Part title="Drivers">
        {r.sc.senior.rateType === 'fixed' ? `Senior fixed at ${rate2(r.seniorRate)}` : `Base ${rate2(r.baseRate)} plus ${bps(r.spread)}`}
        {r.juniorOn ? `; junior ${rng(r.juniorRate, rate2)}` : ''}
      </Part>
      {source}
    </>
  );
  if (k === 'cov') return (
    <>
      <div className={pe.formula}>Lender equity = sponsor sources counted + LP + tax credit equity</div>
      <div className={pe.formula}>Required = TDC × (1 − leverage ceiling)</div>
      <Part title="Values">
        <Row k={r.covBasis === 'credited' ? 'Sponsor sources, credited only' : 'Sponsor sources, all'} v={fullMoney(ctx.sponsorCovenant)} />
        <Row k="LP equity" v={fullMoney(r.lpRequired)} />
        <Row k="Tax credit equity" v={fullMoney(r.otherTce)} />
        <Row k="Lender equity" v={`${fullMoney(r.covEquity)} (${pct(r.covEquityPct, 2)})`} />
        <Row k="Required" v={`${fullMoney(r.covRequired)} (${pct(r.covRequiredPct, 2)})`} />
        <Row k={r.covPass ? '✓ Met, margin' : '✕ Short by'} v={r.covPass ? fullMoney(covenantMargin(r).amt) : fullMoney(r.covShortfall)} />
      </Part>
      <div className="mt-2 text-[12.5px] text-[var(--muted)]">A pass or fail test reported apart from sources and uses. It never moves a dollar of funding.</div>
      {source}
    </>
  );
  return (
    <>
      <div className={pe.formula}>Sources = senior + junior + sponsor + other sources + LP</div>
      <div className={pe.formula}>Gap = uses − sources</div>
      <Part title="Values">
        <Row k="Senior debt" v={fullMoney(r.seniorAmt)} />
        {r.juniorOn && <Row k={r.juniorIsDebt ? 'Junior debt' : 'Preferred equity'} v={fullMoney(r.juniorAmt)} />}
        <Row k="Sponsor sources" v={fullMoney(r.sponsorTotal)} />
        {ctx.otherLines.filter(l => l.amount > 0).map(l => (
          <Row key={l.idx} k={l.label ? `${l.label} · ${OTHER_CLASSES[l.cls].label}` : OTHER_CLASSES[l.cls].label} v={fullMoney(l.amount)} />
        ))}
        <Row k="LP equity" v={fullMoney(r.lpRequired)} />
        <Row k="Total sources" v={fullMoney(r.sources)} />
        <Row k="Uses (TDC)" v={fullMoney(r.uses)} />
        <Row k={balanced(r) ? '✓ Balanced' : r.gap > 0 ? '✕ Unfunded gap' : '✕ Excess sources'} v={fullMoney(Math.abs(r.gap))} />
      </Part>
      <div className="mt-2 text-[12.5px] text-[var(--muted)]">Balanced means within $5,000 of uses.</div>
      {source}
    </>
  );
}

/** The audit trail as a drawer at the side of the page, so the drawing stays in view. */
export function AuditDrawer({ k, r, ctx, state, onClose }: { k: AuditKey; r: ScenarioResult; ctx: Context; state: CapState; onClose: () => void }) {
  return (
    <aside className={`${cap.drawer} noPrint`} role="dialog" aria-label={`How ${AUDIT_NAME[k].toLowerCase()} is calculated`}>
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className={pe.label}>How it is calculated</div>
          <div className={`${pe.serif} mt-1 text-[22px] leading-tight`}>{AUDIT_NAME[k]}</div>
          <div className="mt-1 text-[12.5px] text-[var(--muted)]">{r.name}</div>
        </div>
        <button className={pe.btnGhost} onClick={onClose} autoFocus>Close</button>
      </div>
      <div className="mt-4 text-[13px] leading-[1.55]"><Audit k={k} r={r} ctx={ctx} state={state} /></div>
    </aside>
  );
}
