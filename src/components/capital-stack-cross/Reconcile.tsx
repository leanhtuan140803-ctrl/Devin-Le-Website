'use client';
// The funding check in plain words. Two questions: does the money raised cover what the project costs, and do the owners
// put in as much of their own money as the lender asks. Each is drawn for every structure on one scale and answered in
// a sentence. The lender's minimum is a test of the structure; it never moves a dollar of funding.
import type { Context, ScenarioResult } from '@/lib/capital-stack/engine.ts';
import cap from './cross.module.css';
import { ORDER, bandFill } from './layers';
import { PLAIN, QBar, QCard, QDim, QLegend, QRow, same, short } from './Plain';
import { aAn, balanced, covenantMargin, money, pct } from './text';

/** The section's title: whether the money adds up, and whether the owners meet the lender's minimum. */
export function reconTitle(rs: ScenarioResult[], ctx: Context): string {
  const off = rs.filter(r => !balanced(r)), low = rs.filter(r => !r.covPass);
  if (off.length === 1) {
    const r = off[0];
    return r.gap < 0 ? `${short(r)} raises ${money(-r.gap)} more than the project costs` : `${short(r)} leaves ${money(r.gap)} of the cost unfunded`;
  }
  if (off.length > 1) return rs.length === 2 ? 'Neither structure adds up' : `${off.length} structures do not add up`;
  if (low.length) return `The money adds up, but ${low.length === 1 ? `${short(low[0])} falls` : `${low.length} structures fall`} short of the lender's ${pct(ctx.reqEquityPct)} minimum`;
  return rs.length === 1 ? 'The money adds up' : `The money adds up in ${rs.length === 2 ? 'both structures' : 'every structure'}`;
}

export function moneyAnswer(rs: ScenarioResult[], ctx: Context): { ok: boolean; text: string } {
  const off = rs.filter(r => !balanced(r));
  if (!off.length) {
    const who = rs.length === 1 ? `${short(rs[0])} raises` : rs.length === 2 ? 'Both structures raise' : 'Every structure raises';
    return { ok: true, text: `${who} the full ${money(ctx.tdc)} the project costs.` };
  }
  return {
    ok: false,
    text: off.map(r => (r.gap < 0 ? `${short(r)} raises ${money(-r.gap)} more than the project costs.` : `${short(r)} leaves ${money(r.gap)} of the cost unfunded.`)).join(' '),
  };
}

export function ownersAnswer(rs: ScenarioResult[], ctx: Context): { ok: boolean; text: string } {
  const req = pct(ctx.reqEquityPct), low = rs.filter(r => !r.covPass);
  if (!low.length) {
    return {
      ok: true,
      text: rs.length === 1
        ? `Owners put in ${pct(rs[0].covEquityPct)} of the cost, at least the lender's ${req} minimum.`
        : `Owners put in at least the lender's ${req} minimum in ${rs.length === 2 ? 'both structures' : 'every structure'}.`,
    };
  }
  return { ok: false, text: low.map(r => `In ${short(r)}, owners put in ${pct(r.covEquityPct)}, ${money(r.covShortfall)} short of the lender's ${req} minimum.`).join(' ') };
}

export function Reconcile({ rs, ctx }: { rs: ScenarioResult[]; ctx: Context }) {
  const scale = Math.max(ctx.tdc, ...rs.map(r => r.stackScale), 1);
  const keys = ORDER.filter(k => rs.some(r => r.segments.some(s => s.key === k)));
  const owners = ([
    { key: 'tce' as const, v: ctx.otherTce },
    { key: 'gp' as const, v: ctx.sponsorCovenant },
    { key: 'lp' as const, v: Math.max(0, ...rs.map(r => r.lpRequired)) },
  ]).filter(x => x.v > 0.5).map(x => x.key);
  const m = moneyAnswer(rs, ctx), o = ownersAnswer(rs, ctx);
  return (
    <div className={cap.qPanel}>
      <QCard q="Does the money raised cover the cost?" term="Sources and uses: every dollar of the project cost needs a source"
        answer={m.text} ok={m.ok}
        legend={<QLegend items={keys.map(k => ({ key: k, label: PLAIN[k], style: k === 'gap' ? undefined : bandFill(k), className: k === 'gap' ? cap.gapFill : undefined }))} />}>
        {rs.map((r, i) => (
          <QRow key={r.id + i} name={r.name} value={money(r.sources)} fig={`raised:${r.id}`} raw={r.sources} bad
            note={balanced(r) ? undefined : r.gap < 0 ? `${money(-r.gap)} more than the cost` : `${money(r.gap)} of the cost not yet funded`}>
            <QBar max={scale} label={`${r.name}: ${money(r.sources)} raised for ${aAn(money(r.uses))} ${money(r.uses)} cost`}
              parts={r.segments.map((s, k) => ({
                key: `${s.key}${k}`, v: s.amt, style: s.key === 'gap' ? undefined : bandFill(s.key),
                className: s.key === 'gap' ? cap.gapFill : undefined, title: `${PLAIN[s.key]}: ${money(s.amt)}`,
              }))}
              over={!balanced(r) && r.gap < 0 ? { from: r.uses, to: r.sources } : null} />
          </QRow>
        ))}
        <QDim at={ctx.tdc} max={scale} label={`Project cost ${money(ctx.tdc)}`} />
      </QCard>
      <QCard q="Do the owners put in enough?" term={`The lender's rule: owners put in at least ${pct(ctx.reqEquityPct)} of the cost themselves`}
        answer={o.text} ok={o.ok}
        legend={<QLegend items={[
          ...owners.map(k => ({ key: k, label: PLAIN[k], style: bandFill(k) })),
          { key: 'min', label: `Lender's minimum, ${pct(ctx.reqEquityPct)}`, className: cap.qSwatchGold },
        ]} />}>
        {rs.map((r, i) => {
          const cm = covenantMargin(r);
          return (
            <QRow key={r.id + i} name={r.name} value={pct(r.covEquityPct)} fig={`owners:${r.id}`} raw={r.covEquityPct} bad={!r.covPass}
              note={!r.covPass ? `${money(r.covShortfall)} short of the minimum` : same(cm.amt, 0) ? 'Exactly the minimum' : `${money(cm.amt)} above the minimum`}>
              <QBar meter max={ctx.tdc} label={`${r.name}: owners put in ${pct(r.covEquityPct)} of the cost against ${aAn(pct(r.covRequiredPct))} ${pct(r.covRequiredPct)} minimum`}
                parts={[
                  { key: 'tce', v: ctx.otherTce, style: bandFill('tce'), title: `${PLAIN.tce}: ${money(ctx.otherTce)}` },
                  { key: 'gp', v: ctx.sponsorCovenant, style: bandFill('gp'), title: `${PLAIN.gp}: ${money(ctx.sponsorCovenant)}` },
                  { key: 'lp', v: r.lpRequired, style: bandFill('lp'), title: `${PLAIN.lp}: ${money(r.lpRequired)}` },
                ]}
                ticks={[{ at: r.covRequired, title: `Lender's minimum: ${money(r.covRequired)}` }]} />
            </QRow>
          );
        })}
      </QCard>
    </div>
  );
}
