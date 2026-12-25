'use client';
import { useEffect, useRef, useState } from 'react';
import type { Model } from '@/lib/waterfall/model.ts';
import type { Facts } from './facts';
import { describeEvents, eventsActive } from './events';
import type { PEInputs } from './events';
import { Fade } from './Fade';
import { dIrr, dMoney, fullMoney, headMoney, irrHead, parenMoney, irrTable, mult, rate, share, shortUTC } from './format';
import { rowLabel } from './story';
import { mx } from './terms';
import css from './sky.module.css';

type Key = 'equity' | 'dist' | 'prop' | 'lp' | 'gp' | 'promote';
export type AuditKey = Key;

function Delta({ d, fmt, same }: { d: number; fmt: (d: number) => string; same: boolean }) {
  if (same) return <span className="text-[var(--muted)]">No change vs base</span>;
  return <span style={{ color: d > 0 ? 'var(--pos)' : 'var(--neg)' }}>{fmt(d)} vs base</span>;
}

export function Headline({ model, app, f, base, instant }: {
  model: Model; app: PEInputs; f: Facts; base: Facts | null;
  /** True while the sale price is dragged: figures change at once instead of crossfading. */
  instant: boolean;
}) {
  const [open, setOpen] = useState<Key | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null); };
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(null); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onDown);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('mousedown', onDown); };
  }, [open]);

  // Each figure is the engine's value from the first frame, with its unit set smaller so the digits lead. When the
  // value changes it crossfades to the new one; it never counts.
  const money = (x: number) => <Fade text={headMoney(x)} instant={instant} unitClass={css.figUnit} />;
  const irr = (x: number | null) => (x === null ? 'n/a' : <Fade text={irrHead(x)} instant={instant} unitClass={css.figUnit} />);
  // Detail lines: a muted word with its figure in ink. Partner lines are set in the partner's own ink.
  const kv = (k: string, val: string) => <>{k} <span className="text-[var(--ink)]">{val}</span></>;
  const party = (p: 'LP' | 'GP', x: number) => <span className={p === 'LP' ? 'text-[var(--lp-ink)]' : 'text-[var(--gp-ink)]'}>{p} {headMoney(x)}</span>;
  const profit = (x: number) => kv(x < 0 ? 'Loss' : 'Profit', headMoney(Math.abs(x)));
  const cells: {
    key: Key; caption: string; name: string; tone?: 'lp' | 'gp'; color?: string;
    main: React.ReactNode; lines: React.ReactNode[]; delta: React.ReactNode;
  }[] = [
    {
      key: 'equity', caption: 'Total equity', name: 'Total equity', main: money(f.equity),
      lines: [party('LP', f.lpContributed), party('GP', f.gpContributed)],
      delta: base && <Delta d={f.equity - base.equity} fmt={dMoney} same={headMoney(f.equity) === headMoney(base.equity)} />,
    },
    {
      key: 'dist', caption: 'Total distributions', name: 'Total distributions', main: money(f.distributions),
      lines: [party('LP', f.lpDist), party('GP', f.gpDist)],
      delta: base && <Delta d={f.distributions - base.distributions} fmt={dMoney} same={headMoney(f.distributions) === headMoney(base.distributions)} />,
    },
    {
      key: 'prop', caption: 'Property IRR', name: 'Property IRR and multiple', main: irr(f.propertyIRR),
      lines: [kv('Multiple', mult(f.propertyEMx)), profit(f.lpProfit + f.gpProfit)],
      delta: base && <IrrDelta a={f.propertyIRR} b={base.propertyIRR} />,
    },
    {
      key: 'lp', caption: 'LP net IRR', name: 'LP net IRR and multiple', tone: 'lp', color: 'var(--lp-ink)', main: irr(f.lpIRR),
      lines: [kv('Multiple', mult(f.lpEMx)), profit(f.lpProfit)],
      delta: base && <IrrDelta a={f.lpIRR} b={base.lpIRR} />,
    },
    {
      key: 'gp', caption: 'GP net IRR', name: 'GP net IRR and multiple', tone: 'gp', color: 'var(--gp-ink)', main: irr(f.gpIRR),
      lines: [kv('Multiple', mult(f.gpEMx)), profit(f.gpProfit), ...(f.fees.total >= 0.5 ? [kv('Fees', headMoney(f.fees.total))] : [])],
      delta: base && <IrrDelta a={f.gpIRR} b={base.gpIRR} />,
    },
    {
      key: 'promote', caption: 'GP total promote', name: 'GP total promote', tone: 'gp', color: 'var(--gp-ink)', main: <Fade text={parenMoney(f.promote)} instant={instant} unitClass={css.figUnit} />,
      lines: [f.gpProfit > 0 && f.promote > 0
        ? <><span className="text-[var(--ink)]">{(Math.min(1, f.promote / f.gpProfit) * 100).toFixed(1)}%</span> of GP profit</>
        : 'No promote earned',
        ...(f.clawback && f.clawback.amount >= 0.5 ? [kv('After a clawback of', headMoney(f.clawback.amount))] : [])],
      delta: base && <Delta d={f.promote - base.promote} fmt={dMoney} same={headMoney(f.promote) === headMoney(base.promote)} />,
    },
  ];

  return (
    <div className={css.headline}>
      <div ref={ref} className={css.figs} role="list">
        {cells.map(c => (
          <div key={c.key} className={css.fig} role="listitem">
            <span className={css.keyline} data-tone={c.tone} aria-hidden="true" />
            <div className={css.figLabel}>{c.caption}</div>
            <button className={`${css.linkNum} ${css.headNum}`} style={{ color: c.color }} aria-expanded={open === c.key}
              aria-label={`${c.name}: show how it is calculated`} onClick={() => setOpen(o => (o === c.key ? null : c.key))}>
              {c.main}
            </button>
            <div className={css.headDetail}>
              {c.lines.map((l, j) => <div key={j}>{l}</div>)}
            </div>
            {base && <div className={css.headDelta}>{c.delta}</div>}
            {open === c.key && (
              <div className={css.audit} role="dialog" aria-label={`How ${c.name} is calculated`}>
                <Audit k={c.key} model={model} app={app} f={f} />
              </div>
            )}
          </div>
        ))}
      </div>
      <DealTerms model={model} app={app} />
    </div>
  );
}

export interface Term { k: string; v: string; d: string }

/** The deal's key terms, straight from the inputs and the engine's period dates. */
export function termsOf(model: Model, app: PEInputs): Term[] {
  const i = model.inputs, p = i.periodsPerYear;
  const gen = app.source === 'generator';
  const ev = eventsActive(app);
  const exit = i.dates[Math.min(i.holdPeriod, i.dates.length - 1)];
  const calls = gen ? app.capitalCalls : [];
  return [
    { k: 'Hold period', v: `${(i.holdPeriod / p).toFixed(1)} years`, d: `${shortUTC(i.dates[0])} to ${shortUTC(exit)}` },
    ...(gen ? [
      { k: 'Sale proceeds', v: headMoney(app.saleProceeds), d: app.totalEquity > 0 ? `${(app.saleProceeds / app.totalEquity).toFixed(2)}x initial equity` : '' },
      { k: 'Annual cash yield', v: rate(app.annualCashYield), d: ev && app.events.growth !== 0 ? `${app.events.growth > 0 ? 'grows' : 'falls'} ${rate(Math.abs(app.events.growth))} a year` : `${headMoney(app.totalEquity * app.annualCashYield)} a year` },
      { k: 'Capital calls', v: calls.length ? `${calls.length} after closing` : 'None', d: calls.length ? headMoney(calls.reduce((a, c) => a + c.amount, 0)) : 'Funded at closing' },
    ] : []),
    { k: 'GP co-invest', v: rate(app.gpCoInvest), d: `LP funds ${share(1 - app.gpCoInvest)}%` },
    { k: `Hurdles (${app.hurdles.length})`, v: app.hurdles.map(h => rate(h)).join(' / '), d: app.compounding === 'effective' ? `IRR based, compounded ${p === 12 ? 'monthly' : p === 4 ? 'quarterly' : 'annually'}` : 'IRR based, simple interest' },
    { k: 'GP promote by tier', v: app.promotes.map(x => share(x)).join(' / ') + '%', d: `${app.promotes.length} tiers` },
    { k: 'Cash flow', v: p === 12 ? 'Monthly' : p === 4 ? 'Quarterly' : 'Annual', d: gen ? (ev ? 'Generator with deal events' : 'Yield and sale generator') : (app.imported?.name ?? 'Imported file') },
    ...dealTermRows(app),
  ];
}

/** Deal terms that are on, as term sheet rows. */
function dealTermRows(app: PEInputs): Term[] {
  const t = app.terms, out: Term[] = [];
  if (t.test !== 'irr') out.push({ k: 'Hurdle test', v: t.test === 'multiple' ? 'Multiple only' : 'IRR and multiple', d: t.multiples.map(mx).join(' / ') });
  if (t.lpFirst) out.push({ k: 'LP first', v: `To ${rate(t.lpFirstRate)}`, d: t.gpCatchUp === 'capitalReturn' ? `Then GP capital plus ${rate(t.lpFirstRate)}` : t.gpCatchUp === 'capital' ? 'Then GP capital only' : 'No GP catch-up' });
  if (t.fundCatchUp) out.push({ k: 'GP catch-up', v: `${share(t.fundShare)}% to the GP`, d: `After hurdle ${t.fundAfter + 1}` });
  if (t.clawback) out.push({ k: 'Clawback', v: 'At exit', d: t.clawbackTax > 0 ? `Net of ${rate(t.clawbackTax)} GP tax` : 'Gross of tax' });
  if (t.fees) out.push({ k: 'Sponsor fees', v: `${rate(t.acqFee)} / ${rate(t.amFee)} / ${rate(t.dispFee)}`, d: 'Acquisition, asset management a year, disposition' });
  return out;
}

/** The deal terms as a ruled term sheet: two columns read top to bottom, values lined up with the figures above. */
function DealTerms({ model, app }: { model: Model; app: PEInputs }) {
  const terms = termsOf(model, app);
  const rows = Math.ceil(terms.length / 2);
  return (
    <dl className={`${css.terms} noPrint`} style={{ ['--rows' as string]: rows }} aria-label="Deal terms">
      {terms.map((t, i) => (
        <div key={t.k} className={`${css.term} ${i % rows === 0 ? css.termTop : ''}`}>
          <dt className={css.termK}>{t.k}</dt>
          <dd className={css.termV}>{t.v}</dd>
          {t.d && <dd className={css.termD}>{t.d}</dd>}
        </div>
      ))}
    </dl>
  );
}

function IrrDelta({ a, b }: { a: number | null; b: number | null }) {
  if (a === null || b === null) return <span className="text-[var(--muted)]">n/a vs base</span>;
  return <Delta d={a - b} fmt={dIrr} same={irrHead(a) === irrHead(b)} />;
}

function Row({ k, v }: { k: React.ReactNode; v: React.ReactNode }) {
  return <div className="flex justify-between gap-4 border-b border-[var(--rule)] py-1 last:border-b-0"><span className="text-[var(--muted)]">{k}</span><span>{v}</span></div>;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="mt-3"><div className={`${css.label} mb-1`}>{title}</div>{children}</div>;
}

export function Audit({ k, model, app, f }: { k: Key; model: Model; app: PEInputs; f: Facts }) {
  // The user's inputs, not the engine's copy: with deal events on, the engine sees the adjusted cash flow as an import.
  const a = app, gen = a.source === 'generator';
  const ev = describeEvents(app, model.inputs.periodsPerYear);
  const cfDrivers = gen
    ? <>Total equity {fullMoney(a.totalEquity)}, annual cash yield {rate(a.annualCashYield)}, sale proceeds {fullMoney(a.saleProceeds)}, hold {a.holdPeriods} periods{a.capitalCalls.length ? `, ${a.capitalCalls.length} capital call${a.capitalCalls.length > 1 ? 's' : ''}` : ''}{ev.length ? `; deal events: ${ev.join(', ')}` : ''}</>
    : <>Imported cash flow ({a.imported?.name ?? 'file'}), hold {a.holdPeriods} periods</>;
  const split = <>GP co-invest {rate(a.gpCoInvest)}, hurdles {a.hurdles.map(h => rate(h)).join(', ')}, promotes {a.promotes.map(p => rate(p)).join(', ')}</>;

  if (k === 'equity') return (
    <>
      <div className="font-medium">Total equity</div>
      <div className={css.formula}>Equity = Σ LP contributions + Σ GP contributions</div>
      <Section title="Values">
        <Row k="LP contributions" v={<span className="text-[var(--lp-ink)]">{fullMoney(f.lpContributed)}</span>} />
        <Row k="GP contributions" v={<span className="text-[var(--gp-ink)]">{fullMoney(f.gpContributed)}</span>} />
        <Row k="Total" v={fullMoney(f.equity)} />
      </Section>
      <Section title="Excel source">Waterfall!C19 (LP, negative) and Waterfall!C26 (GP, negative)</Section>
      <Section title="Drivers">{cfDrivers}; GP co-invest {rate(a.gpCoInvest)}</Section>
    </>
  );
  if (k === 'dist') return (
    <>
      <div className="font-medium">Total distributions</div>
      <div className={css.formula}>Σ<sub>t</sub> Σ<sub>k</sub> (<i>LP</i><sub>k,t</sub> + <i>GP</i><sub>k,t</sub>)</div>
      <Section title="Values">
        <Row k="To LP" v={<span className="text-[var(--lp-ink)]">{fullMoney(f.lpDist)}</span>} />
        <Row k="To GP" v={<span className="text-[var(--gp-ink)]">{fullMoney(f.gpDist)}</span>} />
        <Row k="Positive property cash flow" v={fullMoney(f.distributable)} />
        <Row k="Difference (Excel TRUNC)" v={fullMoney(f.distributions - f.distributable, 2)} />
      </Section>
      <Section title="Excel source">Waterfall!C18 (LP) plus Waterfall!C25 (GP)</Section>
      <Section title="Drivers">{cfDrivers}</Section>
    </>
  );
  if (k === 'prop') return (
    <>
      <div className="font-medium">Property levered IRR and multiple</div>
      <div className={css.formula}>Σ <i>CF</i><sub>t</sub> / (1 + <i>IRR</i>)<sup>(d<sub>t</sub> − d<sub>0</sub>)/365</sup> = 0</div>
      <div className={css.formula}>Multiple = Σ positive <i>CF</i> / Σ |negative <i>CF</i>|</div>
      <Section title="Values">
        <Row k="IRR" v={irrTable(f.propertyIRR)} />
        <Row k="Multiple" v={mult(f.propertyEMx)} />
      </Section>
      <Section title="Excel source">Waterfall!C35 (XIRR) and C36 (multiple) on row 34 with dates in row 14</Section>
      <Section title="Drivers">{cfDrivers}; start date {a.startDate}</Section>
    </>
  );
  if (k === 'lp') return (
    <>
      <div className="font-medium">LP net IRR and multiple</div>
      <div className={css.formula}>LP net <i>CF</i><sub>t</sub> = LP distributions<sub>t</sub> − LP contributions<sub>t</sub></div>
      <div className={css.formula}>IRR by XIRR on actual dates (actual/365)</div>
      <Section title="Values">
        <Row k="LP net IRR" v={irrTable(f.lpIRR)} />
        <Row k="LP multiple" v={mult(f.lpEMx)} />
        <Row k="LP contributed" v={fullMoney(f.lpContributed)} />
        <Row k="LP distributions" v={fullMoney(f.lpDist)} />
      </Section>
      <Section title="Excel source">Waterfall!C21 (XIRR on row 20) and C22 (multiple)</Section>
      <Section title="Drivers">{cfDrivers}; {split}</Section>
    </>
  );
  if (k === 'gp') return (
    <>
      <div className="font-medium">GP net IRR and multiple</div>
      <div className={css.formula}>GP net <i>CF</i><sub>t</sub> = GP distributions<sub>t</sub> − GP contributions<sub>t</sub></div>
      <div className={css.formula}>IRR by XIRR on actual dates (actual/365)</div>
      <Section title="Values">
        <Row k="GP net IRR" v={irrTable(f.gpIRR)} />
        <Row k="GP multiple" v={mult(f.gpEMx)} />
        <Row k="GP contributed" v={fullMoney(f.gpContributed)} />
        <Row k="GP distributions" v={fullMoney(f.gpDist)} />
        <Row k="Of which promote" v={fullMoney(f.promote)} />
      </Section>
      {f.gpIRR === null && <div className="mt-2 text-[12px] text-[var(--muted)]">Not defined: the GP has no contributions, so its cash flow never turns negative.</div>}
      <Section title="Excel source">Waterfall!C28 (XIRR on row 27) and C29 (multiple)</Section>
      <Section title="Drivers">{cfDrivers}; {split}</Section>
    </>
  );
  return (
    <>
      <div className="font-medium">GP total promote</div>
      <div className={css.formula}>Promote = Σ<sub>k</sub> (<i>LP</i><sub>k</sub> + <i>GP</i><sub>k</sub>) × (<i>G</i><sub>k</sub> − <i>c</i>)</div>
      <div className="text-[12px] text-[var(--muted)]">GP cash above its pro rata share as a {rate(f.gpCo)} co-investor. <i>G</i><sub>k</sub> is the GP split in tier k, <i>c</i> the co-invest share.</div>
      <Section title="By tier">
        {f.rows.filter(t => t.kind !== 'fees').map(t => (
          t.kind === 'tier'
            ? <Row key={t.key} k={`Tier ${t.k + 1}: ${fullMoney(t.total)} × (${share(t.gpSplit)}% − ${share(f.gpCo)}%)`} v={fullMoney(t.promoteDollars)} />
            : <Row key={t.key} k={`${rowLabel(t)}: GP ${fullMoney(t.gp)} − ${share(f.gpCo)}% × ${fullMoney(t.total)}`} v={fullMoney(t.promoteDollars)} />
        ))}
        <Row k="Total" v={<span className="text-[var(--gp-ink)]">{fullMoney(f.promote)}</span>} />
      </Section>
      <Section title="Source">
        Derived from tier totals{model.inputs.hurdles.length === 3 ? ', Waterfall rows 47 and 48, 62 and 63, 77 and 78, 84 and 85' : ''}. Not a single Excel cell.
      </Section>
      <Section title="Drivers">{split}</Section>
    </>
  );
}
