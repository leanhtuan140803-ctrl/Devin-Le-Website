'use client';
// One colour per layer of the stack, ordered by risk: navy for debt, plum for preferred, a hatched teal family for the
// other project sources, slate for the sponsor and steel for the LP. Values live in cross.module.css as --k-<layer>.
import type { SegmentKey } from '@/lib/capital-stack/engine.ts';
import cap from './cross.module.css';

/** Stack order, bottom (paid first) to top (paid last). */
export const ORDER: SegmentKey[] = ['senior', 'junior', 'soft', 'pref', 'grant', 'othersrc', 'tce', 'gp', 'lp', 'gap'];
/** Other project sources carry a hatch as a second cue beside their colour. */
export const HATCHED = new Set<SegmentKey>(['grant', 'othersrc', 'tce']);
export const DEBT_KEYS = new Set<SegmentKey>(['senior', 'junior', 'soft']);
export const EQUITY_KEYS = new Set<SegmentKey>(['tce', 'gp', 'lp']);

/** A layer's fill and its label ink. Hatching is vertical, so it survives the vertical scaling of the drawing. */
export const bandFill = (k: SegmentKey): React.CSSProperties =>
  k === 'gap' ? { color: 'var(--ink)' } : {
    backgroundColor: `var(--k-${k})`,
    backgroundImage: HATCHED.has(k) ? 'repeating-linear-gradient(90deg, rgba(255,255,255,0.26) 0 1px, transparent 1px 5px)' : undefined,
    color: `var(--k-${k}-t)`,
  };

export function Swatch({ k }: { k: SegmentKey }) {
  return <span className={`${cap.swatch} ${k === 'gap' ? cap.gapFill : ''}`} style={k === 'gap' ? undefined : bandFill(k)} aria-hidden />;
}
