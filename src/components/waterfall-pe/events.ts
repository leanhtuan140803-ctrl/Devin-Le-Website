// Optional deal events layered on the spec's quick generator (Part C 3C). Off by default.
// The waterfall is untouched: the adjusted cash flow runs through the same path as an imported file.
import { generateCashFlows } from '@/lib/waterfall/engine.ts';
import { PERIODS_PER_YEAR } from '@/lib/waterfall/model.ts';
import type { AppInputs } from '@/lib/waterfall/model.ts';
import type { Terms } from '@/lib/waterfall-terms/engine.ts';

export interface Refi { period: number; amount: number }
export interface DealEvents {
  on: boolean;
  growth: number;          // annual growth of the periodic cash yield, stepping up once a year
  leaseUpPeriods: number;  // first N periods pay leaseUpPct of the yield
  leaseUpPct: number;
  refis: Refi[];           // positive one time distributions (cash out refinance, partial sale)
}
/** The page's inputs: the spec's, plus deal events and deal terms (both off by default). */
export type PEInputs = AppInputs & { events: DealEvents; terms: Terms };

/** Edits to the active scenario. record = true makes the edit its own undo step (presets, cases, reset). */
export type SetApp = (fn: (a: PEInputs) => PEInputs, record?: boolean) => void;

export const NO_EVENTS = (): DealEvents => ({ on: false, growth: 0, leaseUpPeriods: 0, leaseUpPct: 0.5, refis: [] });

/** Events change the cash flow only when switched on, on the generator, and set to something. */
export const eventsActive = (a: PEInputs) =>
  a.events.on && a.source === 'generator' &&
  (a.events.growth !== 0 || a.events.leaseUpPeriods > 0 || a.events.refis.some(r => r.amount > 0 && r.period >= 1 && r.period <= a.holdPeriods));

/** The inputs the engine sees. With no active events this is the generator itself, bit for bit. */
export function withEvents(a: PEInputs): AppInputs {
  if (!eventsActive(a)) return a;
  // Let the generator path report bad inputs with its own messages.
  const callsOk = a.capitalCalls.every(c => c.period >= 1 && c.period <= a.holdPeriods && c.amount > 0);
  if (!callsOk || !(a.totalEquity > 0) || !(a.holdPeriods >= 1)) return a;
  const p = PERIODS_PER_YEAR[a.frequency];
  const total = Math.max(a.holdPeriods + 1, p === 12 ? 121 : 0);   // same length rule as the generator path
  const cf = generateCashFlows(a.totalEquity, a.holdPeriods, a.annualCashYield, a.saleProceeds, p, total, a.capitalCalls);
  const base = (a.totalEquity * a.annualCashYield) / p;
  const e = a.events;
  for (let t = 1; t <= a.holdPeriods; t++) {
    const grow = Math.pow(1 + e.growth, Math.floor((t - 1) / p));
    const lease = t <= e.leaseUpPeriods ? e.leaseUpPct : 1;
    cf[t] += base * grow * lease - base;
    for (const r of e.refis) if (r.period === t && r.amount > 0) cf[t] += r.amount;
  }
  return { ...a, source: 'import', imported: { cashFlows: cf, dates: null, name: 'Generator with deal events' } };
}

export function describeEvents(a: PEInputs, p: number): string[] {
  if (!eventsActive(a)) return [];
  const e = a.events, out: string[] = [];
  if (e.growth !== 0) out.push(`cash yield ${e.growth > 0 ? 'grows' : 'falls'} ${(Math.abs(e.growth) * 100).toFixed(2).replace(/\.?0+$/, '')}% a year`);
  if (e.leaseUpPeriods > 0) out.push(`lease up: first ${e.leaseUpPeriods} periods at ${Math.round(e.leaseUpPct * 100)}% of yield`);
  e.refis.filter(r => r.amount > 0 && r.period >= 1 && r.period <= a.holdPeriods)
    .forEach(r => out.push(`distribution of $${Math.round(r.amount).toLocaleString('en-US')} in period ${r.period} (year ${Math.ceil(r.period / p)})`));
  return out;
}
