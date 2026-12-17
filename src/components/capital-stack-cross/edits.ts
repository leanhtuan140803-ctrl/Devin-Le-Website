// The inputs the drawing can change in place: by typing on a figure or by dragging a layer's top edge. Each one writes
// the same field the Assumptions tab writes, within the same limits. Nothing here computes a figure: the engine does.
import type { CapState, Scenario } from '@/lib/capital-stack/model.ts';
import type { Kind } from './num';
import { shortName } from './text';

export type EditKey =
  /** A tranche's size: its LTC, or its amount when it is sized by amount. */
  | { k: 'size'; id: string; t: 'senior' | 'junior' }
  /** Senior pricing: the spread, or the rate when it is fixed. */
  | { k: 'price'; id: string }
  /** Junior cost: the single rate, or one end of the range. */
  | { k: 'jrate'; id: string; end: 'one' | 'lo' | 'hi' }
  | { k: 'tdc' }
  | { k: 'ceiling' }
  /** The sponsor amount, when sponsor sources are one line. */
  | { k: 'sponsor' };

export interface EditSpec { label: string; kind: Kind; value: number; min: number; max: number; step: number }

/** Drag steps: half a point of cost for an LTC, $100,000 for an amount. */
export const DRAG_LTC = 0.005;
export const DRAG_AMT = 1e5;

const scOf = (s: CapState, id: string) => s.scenarios.find(x => x.id === id) ?? null;
const who = (sc: Scenario) => shortName(sc.name || 'Unnamed scenario');

export function specOf(s: CapState, e: EditKey): EditSpec | null {
  switch (e.k) {
    case 'size': {
      const sc = scOf(s, e.id);
      if (!sc || (e.t === 'junior' && sc.junior.type === 'none')) return null;
      const T = sc[e.t], name = `${who(sc)} ${e.t === 'senior' ? 'senior' : 'junior'}`;
      return T.mode === 'ltc'
        ? { label: `${name} LTC`, kind: 'pct', value: +T.ltc || 0, min: 0, max: 2, step: DRAG_LTC }
        : { label: `${name} amount`, kind: 'money', value: +T.amount || 0, min: 0, max: 1e12, step: DRAG_AMT };
    }
    case 'price': {
      const sc = scOf(s, e.id);
      if (!sc) return null;
      return sc.senior.rateType === 'fixed'
        ? { label: `${who(sc)} senior fixed rate`, kind: 'pct', value: +sc.senior.fixedRate || 0, min: 0, max: 1, step: 0.0005 }
        : { label: `${who(sc)} senior spread`, kind: 'bps', value: +sc.senior.spreadBps || 0, min: 0, max: 5000, step: 5 };
    }
    case 'jrate': {
      const sc = scOf(s, e.id);
      if (!sc || sc.junior.type === 'none') return null;
      const J = sc.junior, single = J.rateMode === 'single';
      if (single !== (e.end === 'one')) return null;
      const value = e.end === 'one' ? J.rate : e.end === 'lo' ? J.rateLo : J.rateHi;
      const what = J.treatAsDebt ? 'junior cost' : 'preferred return';
      return { label: `${who(sc)} ${what}${e.end === 'lo' ? ', low end' : e.end === 'hi' ? ', high end' : ''}`, kind: 'pct', value: +value || 0, min: 0, max: 2, step: 0.0025 };
    }
    case 'tdc': return { label: 'Total development cost', kind: 'money', value: +s.project.tdc || 0, min: 0, max: 1e12, step: DRAG_AMT };
    case 'ceiling': return { label: 'Leverage ceiling', kind: 'pct', value: +s.conv.maxCombinedLTC || 0, min: 0, max: 2, step: DRAG_LTC };
    case 'sponsor': return s.sponsor.length === 1
      ? { label: 'Sponsor sources', kind: 'money', value: +s.sponsor[0].amount || 0, min: 0, max: 1e12, step: DRAG_AMT }
      : null;
  }
}

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

/** The state with one input set. The value is written as given: the caller has checked it against the spec. */
export function applyEdit(state: CapState, e: EditKey, v: number): CapState {
  const s = clone(state);
  const sc = 'id' in e ? s.scenarios.find(x => x.id === e.id) : undefined;
  switch (e.k) {
    case 'size': if (sc) { const T = sc[e.t]; if (T.mode === 'ltc') T.ltc = v; else T.amount = v; } break;
    case 'price': if (sc) { if (sc.senior.rateType === 'fixed') sc.senior.fixedRate = v; else sc.senior.spreadBps = v; } break;
    case 'jrate': if (sc) { if (e.end === 'one') sc.junior.rate = v; else if (e.end === 'lo') sc.junior.rateLo = v; else sc.junior.rateHi = v; } break;
    case 'tdc': s.project.tdc = v; break;
    case 'ceiling': s.conv.maxCombinedLTC = v; break;
    case 'sponsor': if (s.sponsor.length === 1) s.sponsor[0].amount = v; break;
  }
  return s;
}

export const sameKey = (a: EditKey | null, b: EditKey | null) => JSON.stringify(a) === JSON.stringify(b);
