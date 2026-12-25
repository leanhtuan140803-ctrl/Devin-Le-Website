import type { Model } from '@/lib/waterfall/model.ts';
import { rate, share } from './format';
import css from './sky.module.css';

function Eq({ children, n }: { children: React.ReactNode; n: number }) {
  return (
    <div className="my-3 flex items-baseline justify-between gap-6 border-l-2 border-[var(--rule-2)] pl-4">
      <div className={css.formula}>{children}</div>
      <span className="text-[12px] text-[var(--muted)]">({n})</span>
    </div>
  );
}

export function Methodology({ model }: { model: Model }) {
  const i = model.inputs;
  const N = i.hurdles.length;
  const r = model.results;
  const p = i.periodsPerYear;
  const per = p === 12 ? 'month' : p === 4 ? 'quarter' : 'year';
  return (
    <div className="grid grid-cols-1 gap-10 text-[14px] leading-[1.7] lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div>
        <p>
          Each {per}, the property&apos;s levered cash flow is split between the limited partner and the general partner.
          A negative cash flow is a capital call: the GP funds {rate(i.gpCoInvest)} and the LP funds the rest, and the LP
          share is added to every hurdle account. A positive cash flow pays out through {N + 1} tiers in order.
        </p>
        <p className="mt-3">
          Tier <i>k</i> pays the LP until its hurdle account is empty, which means the LP has earned exactly that hurdle
          rate on its capital. The GP is paid alongside at the tier&apos;s split. Whatever is left passes to the next tier.
          Above the last hurdle, everything is split at the residual split.
        </p>
        <p className="mt-3">
          Hurdle rates are annual and compound {model.app.compounding === 'effective' ? `each ${per}` : `simply (rate ÷ ${p})`}.
          Preferred return accrues on the beginning balance, so new capital starts accruing the next {per}.
          {i.truncateRemaining ? ' Cash passed between tiers is truncated to whole dollars, as in the Excel model.' : ''}
        </p>
        {r && (
          <div className={`${css.panel} mt-5 overflow-x-auto`}><table className={css.table}>
            <thead><tr><th>Tier</th><th>Hurdle</th><th>Promote</th><th>LP split</th><th>GP split</th></tr></thead>
            <tbody>
              {i.promotes.map((pr, k) => (
                <tr key={k}>
                  <td>Tier {k + 1}</td>
                  <td>{k < N ? rate(i.hurdles[k]) : 'Residual'}</td>
                  <td>{rate(pr)}</td>
                  <td className="text-[var(--lp-ink)]">{share(r.lpSplit[k])}%</td>
                  <td className="text-[var(--gp-ink)]">{share(r.gpSplit[k])}%</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </div>
      <div>
        <Eq n={1}>{model.app.compounding === 'effective' ? <><i>r</i><sub>p</sub> = (1 + <i>r</i>)<sup>1/{p}</sup> − 1</> : <><i>r</i><sub>p</sub> = <i>r</i> ÷ {p}</>}</Eq>
        <Eq n={2}><i>G</i><sub>k</sub> = <i>promote</i><sub>k</sub> + <i>c</i> (1 − <i>promote</i><sub>k</sub>), &nbsp; <i>L</i><sub>k</sub> = 1 − <i>G</i><sub>k</sub></Eq>
        <Eq n={3}><i>LP</i><sub>k</sub> = max(0, min(<i>B</i><sub>k</sub> (1 + <i>r</i><sub>p,k</sub>) − <i>paid</i><sub>&lt;k</sub>, &nbsp;<i>A</i><sub>k</sub> · <i>L</i><sub>k</sub>))</Eq>
        <Eq n={4}><i>GP</i><sub>k</sub> = <i>LP</i><sub>k</sub> ÷ <i>L</i><sub>k</sub> × <i>G</i><sub>k</sub>, &nbsp; <i>A</i><sub>k+1</sub> = {i.truncateRemaining ? 'trunc(' : ''}max(<i>A</i><sub>k</sub> − <i>LP</i><sub>k</sub> − <i>GP</i><sub>k</sub>, 0){i.truncateRemaining ? ')' : ''}</Eq>
        <Eq n={5}>Σ <i>CF</i><sub>t</sub> ÷ (1 + <i>IRR</i>)<sup>(d<sub>t</sub> − d<sub>0</sub>) / 365</sup> = 0</Eq>
        <p className="mt-4 text-[12.5px] text-[var(--muted)]">
          <i>B</i><sub>k</sub> is hurdle account <i>k</i> at the start of the {per}, <i>A</i><sub>k</sub> the cash available to tier <i>k</i>,
          <i> c</i> the GP co-invest share and <i>paid</i><sub>&lt;k</sub> the LP cash already paid in lower tiers that {per}.
          Equity multiple is total positive net cash over total negative net cash.
        </p>
      </div>
    </div>
  );
}
