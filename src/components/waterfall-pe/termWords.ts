// The deal terms that change the math, in plain words.
import type { Terms } from '@/lib/waterfall-terms/engine.ts';

export function termNamesOf(t: Terms | null): string[] {
  if (!t) return [];
  const out: string[] = [];
  if (t.test === 'irrMultiple') out.push('an IRR and multiple test');
  if (t.test === 'multiple') out.push('a multiple only test');
  if (t.lpFirst) out.push('LP first');
  if (t.fundCatchUp) out.push('a GP catch-up');
  if (t.clawback) out.push('a clawback');
  if (t.fees) out.push('sponsor fees');
  return out;
}
