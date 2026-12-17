// Typed figures: how an input shows in a field, how a typed entry reads back, and how it is said in a message.
// Shared by the Assumptions tab and the figures that edit in place on the drawing.
import { fullMoney } from './text';

export type Kind = 'pct' | 'money' | 'int' | 'bps';

export const show = (v: number | null, kind: Kind) =>
  v === null || v === undefined ? '' : kind === 'pct' ? String(+(v * 100).toFixed(4)) : kind === 'money' ? Math.round(v).toLocaleString('en-US') : String(v);
export const said = (v: number | null, kind: Kind) =>
  v === null ? 'blank' : kind === 'pct' ? `${+(v * 100).toFixed(4)}%` : kind === 'money' ? fullMoney(v) : kind === 'bps' ? `${v} bps` : String(v);

/** A typed figure: "12.5" for 12.5%, "47,970,000" or "47.97m" for money. Blank is null; anything else unreadable is NaN. */
export function parse(s: string, kind: Kind): number | null {
  const t = s.trim().replace(/[$,%\s]/g, '').replace(/bps$/i, '');
  if (t === '') return null;
  if (kind === 'money') {
    const m = /^(-?[0-9]*\.?[0-9]+)(k|m|mm|b)?$/i.exec(t);
    if (!m) return NaN;
    const mult = { k: 1e3, m: 1e6, mm: 1e6, b: 1e9 }[(m[2] || '').toLowerCase() as 'k'] ?? 1;
    return Math.round(+m[1] * mult);
  }
  const v = Number(t);
  if (!Number.isFinite(v)) return NaN;
  return kind === 'pct' ? v / 100 : Math.round(v);
}
export const defaultStep = (kind: Kind) => (kind === 'pct' ? 0.0025 : kind === 'money' ? 1e5 : kind === 'bps' ? 5 : 1);
/** A stepped value, rounded so float noise never reaches the model. */
export const tidy = (v: number, kind: Kind) => (kind === 'pct' ? Math.round(v * 1e8) / 1e8 : Math.round(v));
