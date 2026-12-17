'use client';
// The comparison across structures, the full comparison behind a disclosure, and sources and uses by structure.
// Rows and rules follow renderComparison, renderMatrix and sourcesUses in the exhibit; the wording is dash free.
import { JUNIOR_TYPES, OTHER_CLASSES } from '@/lib/capital-stack/model.ts';
import type { Context, ScenarioResult, SegmentKey } from '@/lib/capital-stack/engine.ts';
import { lowestIndex, prefComponent, spreads } from '@/lib/capital-stack/analysis.ts';
import pe from '../waterfall-pe/pe.module.css';
import cap from './cross.module.css';
import { Swatch } from './layers';
import { balanced, bps, covenantMargin, money, pct, rate2, rng, tm } from './text';

/** Short definitions, as the exhibit's info tips give them. */
const TIP = {
  totalLev: 'Senior debt, junior debt and preferred equity divided by total development cost.',
  combined: 'Senior debt plus junior debt divided by total development cost. Preferred equity is excluded.',
  lp: 'The common equity requirement left after recognized sponsor equity.',
  blended: 'Weighted average interest cost of the debt capital.',
  gap: 'Total uses less total sources. Anything other than zero means the capitalization does not fund the project.',
  wacc: 'Weighted average cost of all capital. Needs GP and LP return assumptions.',
};

function Head({ rs }: { rs: ScenarioResult[] }) {
  return (
    <thead>
      <tr>
        <th>Metric</th>
        {rs.map((r, i) => <th key={r.id + i} className="whitespace-normal">{r.name}</th>)}
      </tr>
    </thead>
  );
}
const Label = ({ k, tip }: { k: string; tip?: string }) =>
  tip ? <span title={tip} className="cursor-help border-b border-dotted border-[var(--rule-2)]">{k}</span> : <>{k}</>;

interface CmpRow { k: string; f: (r: ScenarioResult) => React.ReactNode; tip?: string; val?: (r: ScenarioResult) => number | null }

export function Comparison({ rs, ctx, baseRateLabel }: { rs: ScenarioResult[]; ctx: Context; baseRateLabel: string }) {
  const rows: CmpRow[] = [
    { k: 'Senior LTC', f: r => pct(r.seniorLTC) },
    { k: 'Junior capital', f: r => (r.juniorOn ? `${pct(r.juniorLTC)} · ${JUNIOR_TYPES[r.sc.junior.type]}` : 'None') },
    { k: 'Total leverage, with preferred', f: r => pct(r.totalLeverage), tip: TIP.totalLev },
    { k: 'Common equity', f: r => `${tm(r.commonEquity)} (${pct(r.commonEquityPct)})` },
    { k: 'LP equity required', f: r => <span className="text-[var(--x-lp-ink)]">{tm(r.lpRequired)}{r.lpOverridden && <sup>†</sup>}</span>, tip: TIP.lp },
    { k: 'Senior rate', f: r => rate2(r.seniorRate) },
    { k: 'Blended cost of debt', f: r => (r.blendedDebt ? rng(r.blendedDebt, rate2) : 'n/a'), tip: TIP.blended, val: r => (r.blendedDebt ? r.blendedDebt.lo : null) },
    { k: 'Financing fees', f: r => (r.feesEntered ? tm(r.feesTotal) : 'Not entered'), val: r => (r.feesEntered ? r.feesTotal : null) },
    { k: 'Capital providers', f: r => String(r.providers) },
    {
      k: 'Sources and uses', tip: TIP.gap,
      f: r => (balanced(r) ? <><span className={cap.mark}>✓</span>Balanced</> : <><span className={cap.mark}>✕</span>{tm(Math.abs(r.gap))} {r.gap > 0 ? 'short' : 'excess'}</>),
    },
  ];
  const sp = spreads(rs, ctx);
  const byLp = (i: number) => rs[i].sc.name;
  return (
    <>
      <div className={`${cap.printProse} max-w-[78ch] space-y-2 text-[14px] leading-[1.6]`}>
        {rs.length > 1 ? (
          <>
            <p>
              {sp.lp.differs
                ? <>LP equity required runs from <b className="font-semibold text-[var(--x-lp-ink)]">{money(sp.lp.lo)}</b> ({byLp(sp.lp.loIdx)}) to <b className="font-semibold text-[var(--x-lp-ink)]">{money(sp.lp.hi)}</b> ({byLp(sp.lp.hiIdx)}): a spread of {money(sp.lp.spread)}, or {pct(sp.lp.spreadPctTDC)} of total development cost.</>
                : <>LP equity required is <b className="font-semibold text-[var(--x-lp-ink)]">{money(sp.lp.hi)}</b> in every structure compared. The structures differ in cost, not in the equity check.</>}
              {sp.blended && <> Blended cost of debt runs from {rate2(sp.blended.lo)} to {rate2(sp.blended.hi)}, a spread of {bps(sp.blended.spread)}, before fees and interest carry.</>}
            </p>
            <p className="text-[var(--muted)]">
              Lower leverage raises the equity requirement and lowers the blended cost of debt. Which side of that trade is better is a judgement, not a calculation, and this page does not rank the structures on it.
            </p>
          </>
        ) : (
          <p>One structure is modeled. LP equity required is <b className="font-semibold text-[var(--x-lp-ink)]">{money(rs[0].lpRequired)}</b> and blended cost of debt is {rs[0].blendedDebt ? rng(rs[0].blendedDebt, rate2) : 'n/a'}. Add a second scenario to compare.</p>
        )}
      </div>
      <div className={`${pe.panel} ${cap.printPanel} mt-5 overflow-x-auto px-3 py-2`}>
        <table className={`${pe.table} ${cap.cmp}`}>
          <Head rs={rs} />
          <tbody>
            {rows.map(row => {
              const low = row.val ? lowestIndex(rs.map(row.val)) : -1;
              return (
                <tr key={row.k}>
                  <td><Label k={row.k} tip={row.tip} /></td>
                  {rs.map((r, i) => (
                    <td key={r.id + i}>{row.f(r)}{i === low && <span className={cap.lowest}>✓ lowest</span>}</td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className={`${cap.printSmall} mt-2 text-[12px] text-[var(--muted)]`}>
        Reference rate {baseRateLabel || 'SOFR'} at {rate2(ctx.sofr)}. Combined leverage ceiling {pct(ctx.maxCombinedLTC)}. Lowest is marked only where every structure has a figure and they differ.
        {rs.some(r => r.lpOverridden) && ' † LP equity entered by hand, not calculated as the residual.'}
      </p>
    </>
  );
}

type MRow = [string, (r: ScenarioResult) => React.ReactNode, string?] | ['grp', string];

export function FullComparison({ rs }: { rs: ScenarioResult[] }) {
  const rows: MRow[] = [
    ['grp', 'Leverage'],
    ['Senior LTC', r => pct(r.seniorLTC)],
    ['Combined debt LTC, without preferred', r => pct(r.combinedDebtLTC), TIP.combined],
    ['Total leverage, with preferred', r => pct(r.totalLeverage), TIP.totalLev],
    ['Preferred equity component', r => pct(prefComponent(r))],
    ['Junior capacity at the ceiling', r => `${tm(r.juniorCapacity)} (${pct(r.juniorCapacityPct)})`],
    ['grp', 'Capitalization'],
    ['Senior debt', r => tm(r.seniorAmt)],
    ['Junior debt', r => tm(r.juniorDebt)],
    ['Soft or subordinate debt', r => tm(r.softDebt)],
    ['Preferred equity', r => tm(r.prefEquity)],
    ['Subsidy or grant', r => tm(r.otherGrant)],
    ['Tax credit equity', r => `${tm(r.otherTce)}${r.otherTce > 0 ? ` (${pct(r.tceShare)} of common)` : ''}`],
    ['Other or unclassified sources', r => tm(r.otherOther)],
    ['Common equity', r => `${tm(r.commonEquity)} (${pct(r.commonEquityPct)})`],
    ['Sponsor sources', r => `${tm(r.sponsorApplied)} (${pct(r.gpShare)} of common)`],
    ['LP equity required', r => <>{tm(r.lpRequired)}{r.lpOverridden && <sup>†</sup>} ({pct(r.lpShare)} of common)</>],
    ['grp', 'Cost of capital'],
    ['Senior rate', r => rate2(r.seniorRate)],
    ['Junior capital cost', r => (r.juniorOn ? rng(r.juniorRate, rate2) : 'n/a')],
    ['Blended cost of debt', r => (r.blendedDebt ? rng(r.blendedDebt, rate2) : 'n/a'), TIP.blended],
    ['Weighted cost of capital', r => (r.wacc ? rng(r.wacc, rate2) : 'Not assumed: needs equity returns'), TIP.wacc],
    ['Financing fees', r => (r.feesEntered ? tm(r.feesTotal) : 'Not entered')],
    ['Interest carry', r => (r.carryOn ? rng(r.carryTotal, money) : 'Not modeled')],
    ['grp', 'Lender equity covenant'],
    ['Lender recognized equity', r => `${tm(r.covEquity)} (${pct(r.covEquityPct)} of TDC)`],
    ['Required at the leverage ceiling', r => `${tm(r.covRequired)} (${pct(r.covRequiredPct)} of TDC)`],
    ['Covenant test', r => (r.covPass ? <><span className={cap.mark}>✓</span>Met</> : <><span className={cap.mark}>✕</span>Short by {tm(r.covShortfall)}</>)],
  ];
  return (
    <div className={`${pe.panel} mt-3 overflow-x-auto px-3 py-2`}>
      <table className={`${pe.table} ${cap.cmp}`}>
        <Head rs={rs} />
        <tbody>
          {rows.map(row => row[0] === 'grp'
            ? <tr key={`g-${row[1] as string}`} className={cap.grp}><td colSpan={rs.length + 1}>{row[1] as string}</td></tr>
            : (
              <tr key={row[0]}>
                <td><Label k={row[0]} tip={row[2] as string | undefined} /></td>
                {rs.map((r, i) => <td key={r.id + i}>{(row[1] as (r: ScenarioResult) => React.ReactNode)(r)}</td>)}
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  );
}

const OTHER_KEY: Record<string, SegmentKey> = { soft: 'soft', grant: 'grant', tce: 'tce', other: 'othersrc' };

/** Sources and uses for one structure, then the lender equity covenant as its own test. */
export function SourcesUses({ r, ctx }: { r: ScenarioResult; ctx: Context }) {
  const pc = (v: number) => (ctx.tdc > 0 ? pct(v / ctx.tdc, 2) : 'n/a');
  const rows: { k: SegmentKey; label: string; v: number }[] = [];
  rows.push({ k: 'senior', label: r.sc.senior.type || 'Senior debt', v: r.seniorAmt });
  if (r.juniorDebt > 0) rows.push({ k: 'junior', label: r.sc.junior.label || JUNIOR_TYPES[r.sc.junior.type], v: r.juniorDebt });
  if (r.prefEquity > 0) rows.push({ k: 'pref', label: r.sc.junior.label || JUNIOR_TYPES[r.sc.junior.type], v: r.prefEquity });
  ctx.otherLines.slice()
    .sort((a, b) => OTHER_CLASSES[a.cls].order - OTHER_CLASSES[b.cls].order || a.idx - b.idx)
    .forEach(l => { if (l.amount > 0) rows.push({ k: OTHER_KEY[l.cls], label: `${l.label || OTHER_CLASSES[l.cls].label} · ${OTHER_CLASSES[l.cls].label}`, v: l.amount }); });
  rows.push({ k: 'gp', label: 'Sponsor sources (GP)', v: ctx.sponsorTotal });
  rows.push({ k: 'lp', label: 'LP equity, to be raised', v: r.lpRequired });
  const bal = balanced(r);
  const cm = covenantMargin(r);
  return (
    <div className={`${pe.panel} overflow-x-auto px-3 py-3`}>
      <div className={`${pe.serif} px-[10px] text-[17px]`}>{r.name}</div>
      <table className={`${pe.table} mt-2`}>
        <thead><tr><th>Source</th><th>% of TDC</th><th>Amount</th></tr></thead>
        <tbody>
          {rows.map((x, i) => (
            <tr key={i}>
              <td className="!whitespace-normal"><span className="inline-flex items-center gap-2"><Swatch k={x.k} />{x.label}</span></td>
              <td>{pc(x.v)}</td><td>{tm(x.v)}</td>
            </tr>
          ))}
          <tr className={pe.sub}><td>Total sources</td><td>{pc(r.sources)}</td><td>{tm(r.sources)}</td></tr>
          <tr><td>Total uses (TDC)</td><td>{pc(r.uses)}</td><td>{tm(r.uses)}</td></tr>
          <tr className={pe.grand}>
            <td><span className={cap.mark}>{bal ? '✓' : '✕'}</span>{bal ? 'Balanced' : r.gap > 0 ? 'Unfunded gap' : 'Excess sources'}</td>
            <td>{pc(Math.abs(r.gap))}</td><td>{tm(Math.abs(r.gap))}</td>
          </tr>
        </tbody>
      </table>
      <table className={`${pe.table} mt-4`}>
        <thead><tr><th>Lender equity covenant</th><th>% of TDC</th><th>Amount</th></tr></thead>
        <tbody>
          <tr>
            <td className="!whitespace-normal">Lender recognized equity, {r.covBasis === 'credited' ? 'credited sources only' : 'all sponsor sources'}</td>
            <td>{pct(r.covEquityPct, 2)}</td><td>{tm(r.covEquity)}</td>
          </tr>
          <tr><td className="!whitespace-normal">Required at the leverage ceiling</td><td>{pct(r.covRequiredPct, 2)}</td><td>{tm(r.covRequired)}</td></tr>
          <tr className={pe.sub}>
            <td><span className={cap.mark}>{r.covPass ? '✓' : '✕'}</span>{r.covPass ? 'Met, with a margin of' : 'Short by'}</td>
            <td>{pct(cm.pct, 2)}</td><td>{tm(cm.amt)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
