'use client';
import { useEffect, useState } from 'react';
import { PERIODS_PER_YEAR } from '@/lib/waterfall/model.ts';
import { modelOf } from './terms';
import type { PEInputs } from './events';
import { fullMoney, headMoney, irrTable, mult } from './format';
import css from './sky.module.css';

export const FACTORS = [0.8, 0.9, 1, 1.1, 1.2];
type Metric = 'irr' | 'mult';
export interface Cell { lpIRR: number | null; gpIRR: number | null; lpEMx: number; gpEMx: number }
interface Grid { sales: number[]; holds: (number | null)[]; cells: (Cell | null)[][]; key: string }

/** Every cell is a full engine run with sale proceeds and hold changed. Nothing is interpolated. */
export function axes(app: PEInputs) {
  const p = PERIODS_PER_YEAR[app.frequency];
  const sales = FACTORS.map(x => app.saleProceeds * x);
  const holds = [-2, -1, 0, 1, 2].map(d => {
    const h = app.holdPeriods + d * p;
    return h >= 1 ? h : null;
  });
  return { sales, holds };
}

export function computeRow(app: PEInputs, sale: number, holds: (number | null)[]): (Cell | null)[] {
  return holds.map(h => {
    if (h === null) return null;
    const r = modelOf({ ...app, saleProceeds: sale, holdPeriods: h }).results;
    return r ? { lpIRR: r.lpIRR, gpIRR: r.gpIRR, lpEMx: r.lpEMx, gpEMx: r.gpEMx } : null;
  });
}

// One row per idle slot, so the 25 reruns never hold up an animation frame.
const idle = (fn: () => void): (() => void) => {
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
  if (w.requestIdleCallback) { const id = w.requestIdleCallback(fn, { timeout: 500 }); return () => w.cancelIdleCallback!(id); }
  const id = window.setTimeout(fn, 16); return () => clearTimeout(id);
};

export function Sensitivity({ app }: { app: PEInputs }) {
  const [metric, setMetric] = useState<Metric>('irr');
  const [grid, setGrid] = useState<Grid | null>(null);
  const disabled = app.source !== 'generator';
  const key = JSON.stringify(app);
  useEffect(() => {
    if (disabled) return;
    const { sales, holds } = axes(app);
    const rows: (Cell | null)[][] = [];
    let cancel = () => {};
    const step = () => {
      rows.push(computeRow(app, sales[rows.length], holds));
      if (rows.length < sales.length) cancel = idle(step);
      else setGrid({ sales, holds, cells: rows, key });
    };
    const id = setTimeout(() => { cancel = idle(step); }, 150);
    return () => { clearTimeout(id); cancel(); };
    // key stands in for app
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, disabled]);

  if (disabled) {
    return <p className="text-[13px] text-[var(--muted)]">Sensitivity varies sale proceeds and hold, which come from the generator. Switch the cash flow source to the generator to see it.</p>;
  }
  if (!grid) return <div className="h-[260px]" aria-busy="true" />;
  const p = PERIODS_PER_YEAR[app.frequency];
  const unit = p === 12 ? 'months' : p === 4 ? 'quarters' : 'years';
  const stale = grid.key !== key;

  return (
    <div style={{ opacity: stale ? 0.55 : 1, transition: 'opacity 200ms ease-out' }}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div role="radiogroup" aria-label="Sensitivity metric" className={css.seg}>
          <button role="radio" aria-checked={metric === 'irr'} onClick={() => setMetric('irr')}>Net IRR</button>
          <button role="radio" aria-checked={metric === 'mult'} onClick={() => setMetric('mult')}>Multiple</button>
        </div>
        <span className="text-[12px] text-[var(--muted)]">Rows: sale proceeds. Columns: hold in {unit}. Base case outlined.</span>
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Table who="LP" grid={grid} metric={metric} />
        <Table who="GP" grid={grid} metric={metric} />
      </div>
    </div>
  );
}

function Table({ who, grid, metric }: { who: 'LP' | 'GP'; grid: Grid; metric: Metric }) {
  const get = (c: Cell | null): number | null => {
    if (!c) return null;
    const v = who === 'LP' ? (metric === 'irr' ? c.lpIRR : c.lpEMx) : (metric === 'irr' ? c.gpIRR : c.gpEMx);
    return v !== null && Number.isFinite(v) ? v : null;
  };
  const vals = grid.cells.flat().map(get).filter((v): v is number => v !== null);
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const fmt = (v: number | null) => (v === null ? 'n/a' : metric === 'irr' ? irrTable(v) : mult(v));
  const rgb = who === 'LP' ? 'var(--lp-cell)' : 'var(--gp-cell)';
  return (
    <div className="overflow-x-auto">
      <div className={`${css.serif} mb-2 text-[16px]`} style={{ color: who === 'LP' ? 'var(--lp-ink)' : 'var(--gp-ink)' }}>
        {who} {metric === 'irr' ? 'net IRR' : 'multiple'}
      </div>
      <table className={css.grid5}>
        <thead>
          <tr>
            <th className="!text-left">Sale proceeds</th>
            {grid.holds.map((h, c) => <th key={c}>{h ?? 'n/a'}</th>)}
          </tr>
        </thead>
        <tbody>
          {grid.cells.map((row, r) => (
            <tr key={r}>
              <th className="!text-left" title={fullMoney(grid.sales[r])}>
                {headMoney(grid.sales[r])} <span className="text-[11px]">{FACTORS[r] === 1 ? 'base' : `${FACTORS[r] > 1 ? '+' : '−'}${Math.round(Math.abs(FACTORS[r] - 1) * 100)}%`}</span>
              </th>
              {row.map((cell, c) => {
                const v = get(cell);
                const a = v === null || hi === lo ? 0.06 : 0.06 + 0.32 * ((v - lo) / (hi - lo));
                const isBase = r === 2 && c === 2;
                return (
                  <td key={c} className={isBase ? css.baseCell : undefined}
                    style={{ background: `rgba(${rgb}, ${a.toFixed(3)})`, color: v === null ? 'var(--muted)' : undefined }}
                    title={cell ? `${who} IRR ${irrTable(who === 'LP' ? cell.lpIRR : cell.gpIRR)}, multiple ${mult(who === 'LP' ? cell.lpEMx : cell.gpEMx)}` : 'Hold below one period'}>
                    {fmt(v)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
