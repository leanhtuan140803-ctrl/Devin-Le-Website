// Display formatting only. Never feeds back into the engine.

const MINUS = '−';

export type Units = 'auto' | '$' | '$K' | '$MM' | '$B';
export type ResolvedUnits = Exclude<Units, 'auto'>;
const DIV: Record<ResolvedUnits, number> = { $: 1, $K: 1e3, $MM: 1e6, $B: 1e9 };

/** Headline money: $1.25B, $16.50MM, $950.0K, $950. The unit follows the rounded figure: $999,999.99 reads $1.00MM. */
export function headMoney(v: number): string {
  const a = Math.abs(v), sign = v < 0 ? MINUS : '';
  if (a >= 1e9 || +(a / 1e6).toFixed(2) >= 1000) return `${sign}$${(a / 1e9).toFixed(2)}B`;
  if (a >= 1e6 || +(a / 1e3).toFixed(1) >= 1000) return `${sign}$${(a / 1e6).toFixed(2)}MM`;
  if (a >= 1e3 || +a.toFixed(0) >= 1000) return `${sign}$${(a / 1e3).toFixed(1)}K`;
  return `${sign}$${a.toFixed(0)}`;
}

/** Full dollars for tooltips and the audit trail: $1,234,568 or ($1,234,568). */
/** Headline dollars with a negative in parentheses, for figures such as a promote that can fall below zero. */
export const parenMoney = (v: number): string => (v <= -0.5 ? `(${headMoney(-v)})` : headMoney(v));

export function fullMoney(v: number, decimals = 0): string {
  const s = Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return v < 0 && Math.abs(v) >= 0.5 * Math.pow(10, -decimals) ? `($${s})` : `$${s}`;
}

/** Auto units for a table: $MM from $100MM, $K from $100K, otherwise whole dollars. */
export function resolveUnits(u: Units, maxAbs: number): ResolvedUnits {
  if (u !== 'auto') return u;
  if (maxAbs >= 1e8) return '$MM';
  if (maxAbs >= 1e5) return '$K';
  return '$';
}

/** Table money in the chosen units: 1,250.0 or (10,000.0). Whole dollars have no decimals. */
export function tableMoney(v: number, u: ResolvedUnits): string {
  const d = u === '$' ? 0 : 1;
  const x = v / DIV[u];
  const s = Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  const neg = x < 0 && Math.abs(x) >= 0.5 * Math.pow(10, -d);
  return neg ? `(${s})` : s;
}

export const unitLabel = (u: ResolvedUnits) => (u === '$' ? 'US$' : `US${u}`);

/** Fixed decimals with a typographic minus, and no sign on a value that rounds to zero: −5.3, 0.0. */
const signedFixed = (x: number, d: number) => {
  const s = Math.abs(x).toFixed(d);
  return x < 0 && Number(s) !== 0 ? `${MINUS}${s}` : s;
};
/** IRR in a headline: 18.6%, −5.3%. */
export const irrHead = (v: number | null) => (v === null || !Number.isFinite(v) ? 'n/a' : `${signedFixed(v * 100, 1)}%`);
/** IRR in a table: 18.65%. */
export const irrTable = (v: number | null) => (v === null || !Number.isFinite(v) ? 'n/a' : `${signedFixed(v * 100, 2)}%`);
export const mult = (v: number | null) => (v === null || !Number.isFinite(v) ? 'n/a' : `${v.toFixed(2)}x`);

/** Rate input as typed: 6.5%, 61.75%. */
export function rate(v: number, max = 2): string {
  let s = (v * 100).toFixed(max);
  if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
  return `${s}%`;
}
/** Rate with one fixed decimal: 8.0%. */
export const rate1 = (v: number) => `${(v * 100).toFixed(1)}%`;
/** Split share without the % sign, as in "76 / 24" or "61.75 / 38.25". */
export const share = (v: number) => String(+(v * 100).toFixed(2));

/** Signed deltas for the baseline comparison. */
export const dMoney = (d: number) => `${d >= 0 ? '+' : MINUS}${headMoney(Math.abs(d))}`;
export const dIrr = (d: number) => `${d >= 0 ? '+' : MINUS}${(Math.abs(d) * 100).toFixed(1)}%`;
export const dMult = (d: number) => `${d >= 0 ? '+' : MINUS}${Math.abs(d).toFixed(2)}x`;

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const longDate = (d: Date) => `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
export const shortUTC = (d: Date) => `${MONTHS[d.getUTCMonth()].slice(0, 3)} ${d.getUTCFullYear()}`;
export const isoDate = (d: Date) => d.toISOString().slice(0, 10);
