// Clashes: the model checks that show on the drawing itself. Nothing is blocked. A structure past the leverage ceiling,
// short of the lender covenant or out of balance is drawn as it is, marked where it fails, and said in a sentence.
// Every amount is a figure from the engine's checks (src/lib/capital-stack/checks.ts) or the difference of two.
import type { CapState } from '@/lib/capital-stack/model.ts';
import { computeAll } from '@/lib/capital-stack/engine.ts';
import type { Context, ScenarioResult } from '@/lib/capital-stack/engine.ts';
import { validate } from '@/lib/capital-stack/checks.ts';
import type { Flag, FlagCode } from '@/lib/capital-stack/checks.ts';
import { money, pct } from './text';

const CODES = new Set<FlagCode>(['tdcZero', 'leverageOverCeiling', 'covenantShort', 'gap', 'overFunded', 'stackNot100', 'seniorOver100']);

export interface Clash {
  id: string;
  /** Total leverage past the ceiling, as a share of cost. */
  over: number | null;
  covShort: number | null;
  /** Sources past uses. */
  excess: number | null;
  /** Sources short of uses. */
  short: number | null;
  /** Full sentences, worst first. */
  lines: string[];
  /** Short labels for the drawing: at the ceiling, and at the top of the stack. */
  ceilMark: string | null;
  topMark: string | null;
}

/** "2.5 pts" */
export const pts = (d: number) => `${(Math.abs(d) * 100).toFixed(1)} pts`;

/** Each structure's clashes, by structure id. A structure that passes has no entry. */
export function clashesOf(rs: ScenarioResult[], ctx: Context, flags: Flag[]): Map<string, Clash> {
  const out = new Map<string, Clash>();
  const global = flags.some(f => f.code === 'tdcZero');
  rs.forEach((r, i) => {
    const fs = flags.filter(f => f.scenario === i && CODES.has(f.code));
    if (!fs.length && !global) return;
    const c: Clash = { id: r.id, over: null, covShort: null, excess: null, short: null, lines: [], ceilMark: null, topMark: null };
    const get = (code: FlagCode) => fs.find(f => f.code === code);
    if (global) c.lines.push('Total development cost is zero, so no share of cost can be read.');
    const lev = get('leverageOverCeiling');
    if (lev && lev.value !== undefined && lev.ceiling !== undefined) {
      c.over = lev.value - lev.ceiling;
      c.lines.push(`Total leverage of ${pct(lev.value)} runs ${pts(c.over)} past the ${pct(lev.ceiling)} ceiling.`);
      c.ceilMark = `✕ ${pts(c.over)} over`;
    }
    const cov = get('covenantShort');
    if (cov && cov.shortfall !== undefined) {
      c.covShort = cov.shortfall;
      c.lines.push(`Lender equity of ${pct(cov.value)} is ${money(cov.shortfall)} short of the ${pct(cov.ceiling)} requirement.`);
      if (!c.ceilMark) c.ceilMark = `✕ Equity ${money(cov.shortfall)} short`;
    }
    const gap = get('gap'), funded = get('overFunded');
    if (gap && gap.amount !== undefined) {
      if (gap.amount > 0) {
        c.short = gap.amount;
        c.lines.push(`Sources fall ${money(gap.amount)} short of uses.`);
        c.topMark = `✕ ${money(gap.amount)} short`;
      } else {
        c.excess = -gap.amount;
        c.lines.push(`Sources run ${money(-gap.amount)} past uses${funded ? ', so no LP equity is needed' : ''}.`);
        c.topMark = `✕ ${money(-gap.amount)} past uses`;
      }
    } else if (funded && funded.amount !== undefined) {
      c.lines.push(`No LP equity is needed: sponsor and tax credit sources exceed the requirement by ${money(funded.amount)}.`);
    }
    const s100 = get('seniorOver100');
    if (s100 && s100.value !== undefined) c.lines.push(`Senior LTC of ${pct(s100.value)} is above 100% of cost.`);
    const stack = get('stackNot100');
    if (stack && stack.value !== undefined) c.lines.push(`The stack sums to ${pct(stack.value, 2)}, not 100%.`);
    if (c.lines.length) out.set(r.id, c);
  });
  return out;
}

/** Whether a state draws without a clash in any structure. */
export function passes(state: CapState): boolean {
  const { ctx, rs } = computeAll(state);
  return clashesOf(rs, ctx, validate(state, rs, ctx)).size === 0;
}
