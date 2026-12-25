// Cash flow import (spec Part C 3A CSV/paste, 3B rows copied from the Excel Cashflow tab).
// The quick generator (3C) lives in engine.ts as generateCashFlows.

export interface ImportResult {
  cashFlows: number[];
  dates: Date[] | null;      // null when the file has no date column
  holdDefault: number;       // row count − 1
  errors: string[];          // any error blocks the import
  warnings: string[];
}

/** "$1,234.50" → 1234.5, "(123)" → −123. Returns NaN when not numeric. */
export function parseMoney(raw: string): number {
  let s = raw.trim().replace(/^"|"$/g, '').replace(/[$,\s]/g, '');
  if (s === '' || s === '-') return s === '-' ? 0 : NaN;  // Excel accounting format shows 0 as "-"
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  if (!/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s)) return NaN;
  const v = Number(s);
  return neg ? -v : v;
}

/** ISO YYYY-MM-DD, or M/D/YYYY as Excel copies it. Returns a UTC date or null. */
export function parseDate(raw: string): Date | null {
  const s = raw.trim().replace(/^"|"$/g, '');
  let y: number, m: number, d: number;
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (match) { y = +match[1]; m = +match[2]; d = +match[3]; }
  else if ((match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s))) { m = +match[1]; d = +match[2]; y = +match[3]; }
  else return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? dt : null;
}

/** Split one line by tab (Excel paste) or by comma, respecting double quotes. */
function splitLine(line: string, delim: string): string[] {
  if (delim === '\t') return line.split('\t');
  const out: string[] = [];
  let cur = '', q = false;
  for (const ch of line) {
    if (ch === '"') q = !q;
    else if (ch === ',' && !q) { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}

/**
 * Parse CSV or pasted text. Two layouts are accepted:
 *  - Columns (3A): header row with period, levered_btcf and optional date; one row per period.
 *  - Excel rows (3B): 2 or 3 horizontal rows copied from Cashflow!C3:DS3 (dates),
 *    C5:DS5 (month numbers) and C41:DS41 (levered cash flow), with no header.
 */
export function parseCashFlowText(text: string): ImportResult {
  const lines = text.replace(/\r/g, '').split('\n').filter(l => l.trim() !== '');
  if (lines.length === 0) return fail('The file is empty.');
  const delim = lines[0].includes('\t') ? '\t' : ',';
  const grid = lines.map(l => splitLine(l, delim).map(c => c.trim()));
  const header = grid[0].map(h => h.toLowerCase().replace(/^"|"$/g, ''));
  if (header.includes('levered_btcf') || header.includes('period')) return parseColumns(grid, header);
  if (grid.length <= 3 && grid[0].length > 3) return parseExcelRows(grid);
  return fail('Missing header. The first row must name the columns: period, date (optional), levered_btcf.');
}

function parseColumns(grid: string[][], header: string[]): ImportResult {
  const pi = header.indexOf('period'), di = header.indexOf('date'), ci = header.indexOf('levered_btcf');
  if (pi < 0) return fail('Missing required column "period".');
  if (ci < 0) return fail('Missing required column "levered_btcf".');
  const periods: number[] = [], cashFlows: number[] = [], dates: (Date | null)[] = [];
  const errors: string[] = [];
  for (let r = 1; r < grid.length; r++) {
    const row = grid[r], rowNo = r + 1;
    const p = Number(row[pi]);
    if (row[pi] === undefined || row[pi] === '' || !Number.isInteger(p)) errors.push(`Row ${rowNo}: period "${row[pi] ?? ''}" is not a whole number.`);
    const v = parseMoney(row[ci] ?? '');
    if (Number.isNaN(v)) errors.push(`Row ${rowNo}: levered_btcf "${row[ci] ?? ''}" is not a number.`);
    if (di >= 0) {
      const d = parseDate(row[di] ?? '');
      if (!d) errors.push(`Row ${rowNo}: date "${row[di] ?? ''}" is not a valid date (use YYYY-MM-DD).`);
      dates.push(d);
    }
    periods.push(p); cashFlows.push(v);
  }
  if (errors.length) return { ...empty(), errors };
  return finish(periods, cashFlows, di >= 0 ? (dates as Date[]) : null, 'Row', 2);
}

function parseExcelRows(grid: string[][]): ImportResult {
  let periods: number[] | null = null, dates: Date[] | null = null, cashFlows: number[] | null = null;
  const width = grid[0].length;
  for (const row of grid) {
    if (row.length !== width) return fail('Each pasted row must have the same number of cells.');
    const asDates = row.map(parseDate);
    const asNums = row.map(parseMoney);
    if (asDates.every(d => d !== null)) dates = asDates as Date[];
    else if (asNums.every((n, k) => n === k)) periods = asNums;
    else if (cashFlows === null) {
      const bad = asNums.findIndex(n => Number.isNaN(n));
      if (bad >= 0) return fail(`Cell ${bad + 1} of the cash flow row ("${row[bad]}") is not a number.`);
      cashFlows = asNums;
    } else return fail('Could not tell the pasted rows apart. Paste dates, month numbers and levered cash flow rows only.');
  }
  if (!cashFlows) return fail('No cash flow row found in the paste.');
  return finish(periods ?? cashFlows.map((_, k) => k), cashFlows, dates, 'Cell', 1);
}

function finish(periods: number[], cashFlows: number[], dates: Date[] | null, unit: string, base: number): ImportResult {
  const errors: string[] = [], warnings: string[] = [];
  if (cashFlows.length < 2) errors.push('At least two periods are needed.');
  periods.forEach((p, k) => {
    if (p !== k) errors.push(`${unit} ${k + base}: period ${p} breaks the sequence. Periods must start at 0 and go up by 1 with no gaps.`);
  });
  if (dates) dates.forEach((d, k) => {
    if (k > 0 && !(d.getTime() > dates[k - 1].getTime())) errors.push(`${unit} ${k + base}: date is not after the previous date.`);
  });
  if (!cashFlows.some(v => v > 0) || !cashFlows.some(v => v < 0))
    errors.push('The cash flow needs at least one negative and one positive value. Otherwise IRR is undefined.');
  if (cashFlows.length && !(cashFlows[0] < 0)) warnings.push('Period 0 is not negative. Cash before any contribution goes straight to the top split.');
  if (cashFlows.length > 121) warnings.push(`${cashFlows.length} periods: the Excel model stops at 121 (period 120). Results past that are beyond Excel parity.`);
  return { cashFlows, dates, holdDefault: cashFlows.length - 1, errors: errors.slice(0, 20), warnings };
}

const empty = (): ImportResult => ({ cashFlows: [], dates: null, holdDefault: 0, errors: [], warnings: [] });
const fail = (msg: string): ImportResult => ({ ...empty(), errors: [msg] });

/** Serialize a cash flow to the 3A import format (used for the template download). */
export function toImportCsv(cashFlows: number[], dates: Date[]): string {
  const rows = cashFlows.map((v, t) => `${t},${dates[t].toISOString().slice(0, 10)},${v}`);
  return ['period,date,levered_btcf', ...rows].join('\n');
}
