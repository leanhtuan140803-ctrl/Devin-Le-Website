'use client';
import type { Facts } from './facts';
import { Fade } from './Fade';
import { headMoney, irrTable, mult } from './format';
import css from './sky.module.css';

const pctOne = (x: number) => `${(x * 100).toFixed(1)}%`;

// Figures crossfade when the engine's value changes; they never count.
export function Compare({ f, instant }: { f: Facts; instant: boolean }) {
  const fig = (s: string) => <Fade text={s} instant={instant} />;
  const profit = f.lpProfit + f.gpProfit;
  const eq = (x: number) => (f.equity > 0 ? x / f.equity : NaN);
  const pr = (x: number) => (profit > 0 ? x / profit : NaN);

  const side = (who: 'LP' | 'GP') => {
    const lp = who === 'LP';
    const ink = lp ? 'var(--lp-ink)' : 'var(--gp-ink)';
    const contributed = lp ? f.lpContributed : f.gpContributed;
    const dist = lp ? f.lpDist : f.gpDist;
    const prof = lp ? f.lpProfit : f.gpProfit;
    const m = lp ? f.lpEMx : f.gpEMx;
    const irr = lp ? f.lpIRR : f.gpIRR;
    const rows: [string, React.ReactNode][] = [
      ['Capital contributed', fig(headMoney(contributed))],
      ['Distributions', fig(headMoney(dist))],
      ['Profit', fig(headMoney(prof))],
      ['Multiple', fig(mult(m))],
      ['Net IRR', irr === null ? 'n/a' : fig(irrTable(irr))],
      ['Share of equity', Number.isFinite(eq(contributed)) ? fig(pctOne(eq(contributed))) : 'n/a'],
      ['Share of profit', Number.isFinite(pr(prof)) ? fig(pctOne(pr(prof))) : 'n/a'],
    ];
    // The GP's total take, when fees are part of it: fees, promote, and its co-invest share of the cash.
    if (!lp && f.fees.total >= 0.5) {
      rows.push(
        ['Of which fees', fig(headMoney(f.fees.total))],
        ['Of which promote', fig(f.promote < -0.5 ? `(${headMoney(-f.promote)})` : headMoney(f.promote))],
        ['Of which co-invest share', fig(headMoney(f.gpDist - f.fees.total - f.promote))],
      );
    }
    return (
      <div className={`${css.panel} px-5 py-4`}>
        <div className="flex items-baseline justify-between">
          <div className={`${css.serif} ${css.panelTitle} text-[20px]`} style={{ color: ink }}>{lp ? 'Limited partner' : 'General partner'}</div>
          <span className="text-[13px] text-[var(--muted)]">{who}</span>
        </div>
        <div className={`${css.kvList} mt-2 text-[13.5px]`}>
          {rows.map(([k, val]) => (
            <div key={k} className={css.kv}><span className="text-[var(--muted)]">{k}</span><span style={{ color: k === 'Net IRR' || k === 'Multiple' ? ink : undefined }}>{val}</span></div>
          ))}
        </div>
      </div>
    );
  };

  const gpEq = eq(f.gpContributed), gpPr = pr(f.gpProfit);
  return (
    <div>
      <div className={`${css.cmpGrid} grid grid-cols-1 gap-4 md:grid-cols-2`}>
        {side('LP')}
        {side('GP')}
      </div>
      <div className={`${css.panel} ${css.printTight} mt-4 px-5 py-4`}>
        <div className={`${css.label} ${css.shareHead} mb-3`}>GP share of equity and of profit</div>
        <ShareBar label="Share of equity" frac={gpEq} />
        <div className={`${css.shareGap} h-2`} />
        <ShareBar label="Share of profit" frac={gpPr} />
        <p className={`${css.printNote} mt-3 text-[12px] text-[var(--muted)]`}>
          {Number.isFinite(gpEq) && Number.isFinite(gpPr)
            ? `The GP funds ${pctOne(gpEq)} of the equity and receives ${pctOne(gpPr)} of the profit. The difference is the promote${f.fees.total >= 0.5 ? ' and the fees' : ''}.`
            : 'Profit share is not defined when total profit is zero or negative.'}
        </p>
      </div>
    </div>
  );
}

function ShareBar({ label, frac }: { label: string; frac: number }) {
  const ok = Number.isFinite(frac);
  const x = ok ? Math.max(0, Math.min(1, frac)) : 0;
  return (
    <div className={`${css.shareRow} grid grid-cols-[120px_minmax(0,1fr)_64px] items-center gap-3 text-[12.5px]`}>
      <span className="text-[var(--muted)]">{label}</span>
      <div className={css.shareTrack}>
        <div className={css.shareFill} style={{ background: 'var(--gp)', transform: `scaleX(${x})` }} />
      </div>
      <span className="text-right text-[var(--gp-ink)]">{ok ? pctOne(frac) : 'n/a'}</span>
    </div>
  );
}
