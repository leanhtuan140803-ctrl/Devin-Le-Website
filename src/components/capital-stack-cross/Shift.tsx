'use client';
// The restructure, in words and figures: what moves, layer by layer, when one structure is rebuilt as another.
// Every figure is a difference of two engine results.
import type { ScenarioResult, SegmentKey } from '@/lib/capital-stack/engine.ts';
import pe from '../waterfall-pe/pe.module.css';
import cap from './cross.module.css';
import { BAND_NAME, dBps, money, pct, rate2, rng, shortName, tm } from './text';
import { ORDER, Swatch } from './layers';

const byKey = (r: ScenarioResult) => {
  const m = new Map<SegmentKey, number>();
  r.segments.forEach(s => m.set(s.key, (m.get(s.key) ?? 0) + s.amt));
  return m;
};

/** One sentence on the trade between two structures. */
export function shiftSentence(from: ScenarioResult, to: ScenarioResult): string {
  const d = to.lpRequired - from.lpRequired;
  const lp = money(Math.abs(d)) === money(0)
    ? `LP equity required is unchanged at ${money(to.lpRequired)}`
    : `LP equity required ${d < 0 ? 'falls' : 'rises'} by ${money(Math.abs(d))} to ${money(to.lpRequired)}`;
  const bl = from.blendedDebt && to.blendedDebt
    ? `, and blended cost of debt moves from ${rng(from.blendedDebt, rate2)} to ${rng(to.blendedDebt, rate2)}`
    : '';
  return `${lp}${bl}.`;
}

export function ShiftTable({ from, to, compact }: { from: ScenarioResult; to: ScenarioResult; compact?: boolean }) {
  const a = byKey(from), b = byKey(to);
  const keys = ORDER.filter(k => (a.get(k) ?? 0) > 0.5 || (b.get(k) ?? 0) > 0.5);
  const blendD = from.blendedDebt && to.blendedDebt ? to.blendedDebt.lo - from.blendedDebt.lo : null;
  const lowEnd = compact && blendD !== null && Math.round(Math.abs(blendD) * 10000) !== 0
    && (from.blendedDebt!.hi - from.blendedDebt!.lo > 1e-9 || to.blendedDebt!.hi - to.blendedDebt!.lo > 1e-9);
  return (
    <table className={`${pe.table} ${cap.shift} ${compact ? cap.shiftCompact : ''}`}>
      {lowEnd && <caption className={cap.shiftCap}>Change in blended cost measured at the low end of each range.</caption>}
      <thead>
        <tr><th>Layer</th><th>{compact ? shortName(from.name) : from.name}</th><th>{compact ? shortName(to.name) : to.name}</th><th>Change</th></tr>
      </thead>
      <tbody>
        {keys.map(k => {
          const x = a.get(k) ?? 0, y = b.get(k) ?? 0, dd = y - x;
          return (
            <tr key={k}>
              <td><span className="inline-flex items-center gap-2"><Swatch k={k} />{BAND_NAME[k]}</span></td>
              <td>{tm(x)}</td><td>{tm(y)}</td>
              <td style={{ color: Math.abs(dd) < 5000 ? 'var(--muted)' : undefined }}>{Math.abs(dd) < 5000 ? 'No change' : dd < 0 ? tm(dd) : `+${tm(dd)}`}</td>
            </tr>
          );
        })}
        <tr className={pe.sub}>
          <td>Total leverage</td><td>{pct(from.totalLeverage)}</td><td>{pct(to.totalLeverage)}</td>
          <td>{((to.totalLeverage - from.totalLeverage) * 100).toFixed(1) === '0.0' ? 'No change' : `${to.totalLeverage < from.totalLeverage ? '(' : '+'}${(Math.abs(to.totalLeverage - from.totalLeverage) * 100).toFixed(1)} pts${to.totalLeverage < from.totalLeverage ? ')' : ''}`}</td>
        </tr>
        <tr>
          <td>Blended cost of debt</td>
          <td>{from.blendedDebt ? rng(from.blendedDebt, rate2) : 'n/a'}</td>
          <td>{to.blendedDebt ? rng(to.blendedDebt, rate2) : 'n/a'}</td>
          <td>{blendD === null ? 'n/a' : Math.round(Math.abs(blendD) * 10000) === 0 ? 'No change' : compact ? dBps(blendD) : `${dBps(blendD)} at the low end`}</td>
        </tr>
      </tbody>
    </table>
  );
}
