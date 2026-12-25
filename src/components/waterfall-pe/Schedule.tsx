'use client';
import { useMemo, useState } from 'react';
import type { Model } from '@/lib/waterfall/model.ts';
import { sum } from '@/lib/waterfall/engine.ts';
import type { TermsModel } from '@/lib/waterfall-terms/model.ts';
import { yearOf } from './facts';
import { fullMoney, rate1, resolveUnits, tableMoney, unitLabel } from './format';
import type { Units } from './format';
import css from './sky.module.css';

type Line = { label: string; byYear: number[]; kind?: 'sub' | 'grand' | 'detail'; tone?: 'lp' | 'gp' };

/** Annual schedule in financial statement form. Periods roll up into years; period 0 is year 0. */
export function Schedule({ model, units }: { model: Model; units: Units }) {
  const [open, setOpen] = useState(false);
  const r = model.results!;
  const i = model.inputs;
  const N = i.hurdles.length;

  const { years, lines } = useMemo(() => {
    const p = i.periodsPerYear;
    let last = Math.min(i.holdPeriod, i.cashFlows.length - 1);
    for (let t = i.cashFlows.length - 1; t > last; t--) if (i.cashFlows[t] !== 0) { last = t; break; }
    const Y = yearOf(last, p);
    const years = Array.from({ length: Y + 1 }, (_, y) => y);
    const roll = (a: number[]) => {
      const out = new Array(Y + 1).fill(0);
      a.forEach((v, t) => { const y = yearOf(t, p); if (y <= Y) out[y] += v; });
      return out;
    };
    const tierName = (k: number) => (k === N ? `Tier ${k + 1} residual` : `Tier ${k + 1} to ${rate1(i.hurdles[k])}`);
    const detail: Line[] = [];
    const tr = (model as TermsModel).tr;
    if (tr) {
      // With deal terms on: fees off the top, then every step in payment order.
      if (tr.fees.acq.some(v => v) || tr.fees.am.some(v => v) || tr.fees.disp.some(v => v)) {
        detail.push({ label: 'Acquisition fee, GP', byYear: roll(tr.fees.acq), kind: 'detail', tone: 'gp' });
        detail.push({ label: 'Asset management fee, GP', byYear: roll(tr.fees.am), kind: 'detail', tone: 'gp' });
        detail.push({ label: 'Disposition fee, GP', byYear: roll(tr.fees.disp), kind: 'detail', tone: 'gp' });
      }
      const stepName = (kind: string, k: number) => kind === 'tier' ? tierName(k) : kind === 'lpFirst' ? 'LP first'
        : kind === 'gpCatchUp' ? 'GP catch-up of capital' : kind === 'fundCatchUp' ? 'GP catch-up to promote' : 'Clawback at exit';
      for (const st of tr.steps) {
        if (st.kind !== 'gpCatchUp') detail.push({ label: `${stepName(st.kind, st.k)}, LP`, byYear: roll(st.lp), kind: 'detail', tone: 'lp' });
        if (st.kind !== 'lpFirst') detail.push({ label: `${stepName(st.kind, st.k)}, GP`, byYear: roll(st.gp), kind: 'detail', tone: 'gp' });
      }
    } else {
      for (let k = 0; k <= N; k++) {
        detail.push({ label: `${tierName(k)}, LP`, byYear: roll(r.tierLP[k]), kind: 'detail', tone: 'lp' });
        detail.push({ label: `${tierName(k)}, GP`, byYear: roll(r.tierGP[k]), kind: 'detail', tone: 'gp' });
      }
    }
    const totalDist = roll(r.lpDist.map((v, t) => v + r.gpDist[t]));
    const lines: (Line | 'tiers')[] = [
      { label: 'Property levered cash flow', byYear: roll(i.cashFlows), kind: 'sub' },
      { label: 'LP contributions', byYear: roll(r.lpContrib), tone: 'lp' },
      { label: 'GP contributions', byYear: roll(r.gpContrib), tone: 'gp' },
      'tiers',
      ...detail,
      { label: 'LP distributions', byYear: roll(r.lpDist), tone: 'lp' },
      { label: 'GP distributions', byYear: roll(r.gpDist), tone: 'gp' },
      { label: 'Total distributions', byYear: totalDist, kind: 'sub' },
      { label: 'LP net cash flow', byYear: roll(r.lpNet), tone: 'lp' },
      { label: 'GP net cash flow', byYear: roll(r.gpNet), tone: 'gp' },
      { label: 'Net to partners', byYear: roll(r.lpNet.map((v, t) => v + r.gpNet[t])), kind: 'grand' },
    ];
    return { years, lines };
  }, [r, i, N, model]);

  const maxAbs = Math.max(...lines.flatMap(l => (l === 'tiers' ? [] : [Math.abs(sum(l.byYear)), ...l.byYear.map(Math.abs)])));
  const u = resolveUnits(units, maxAbs);

  return (
    <div>
      <div className="mb-2 text-[12px] text-[var(--muted)]">{unitLabel(u)}. Years end on the period dates. Negatives are in parentheses.</div>
      <div className={`${css.panel} overflow-x-auto`}>
        <table className={css.table}>
          <thead>
            <tr>
              <th>&nbsp;</th>
              {years.map(y => <th key={y}>Year {y}</th>)}
              <th className={css.totCol}>Total</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l, n) => {
              if (l === 'tiers') {
                return (
                  <tr key="tiers">
                    <td>
                      <button className={`${css.btnGhost} !h-6 !px-1 !text-[12.5px] !text-[var(--ink)]`} aria-expanded={open} onClick={() => setOpen(o => !o)}>
                        <span aria-hidden style={{ display: 'inline-block', transform: open ? 'rotate(90deg)' : 'none', transition: 'transform 200ms ease-out' }}>›</span>
                        {(model as TermsModel).tr ? 'Distributions by step' : 'Distributions by tier'}
                      </button>
                    </td>
                    {years.map(y => <td key={y} />)}<td className={css.totCol} />
                  </tr>
                );
              }
              if (l.kind === 'detail' && !open) return null;
              const cls = l.kind === 'sub' ? css.sub : l.kind === 'grand' ? css.grand : l.kind === 'detail' ? `${css.detail} ${css.detailIn}` : undefined;
              const total = sum(l.byYear);
              return (
                <tr key={n} className={cls}>
                  <td>{l.label}</td>
                  {l.byYear.map((v, y) => <td key={y} title={fullMoney(v, 2)}>{tableMoney(v, u)}</td>)}
                  <td className={css.totCol} title={fullMoney(total, 2)}>{tableMoney(total, u)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
