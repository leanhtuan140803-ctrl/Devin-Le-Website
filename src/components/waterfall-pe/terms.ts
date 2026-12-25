// Deal terms on the page: the inputs the engine sees, and one way to build the model for every view.
import { buildTermsModel, fitTerms, promoteFromSplit } from '@/lib/waterfall-terms/model.ts';
import type { TermsModel } from '@/lib/waterfall-terms/model.ts';
import { mathTermsOn } from '@/lib/waterfall-terms/engine.ts';
import type { Terms } from '@/lib/waterfall-terms/engine.ts';
import { withEvents } from './events';
import type { PEInputs } from './events';
import { rate, rate1 } from './format';

export type PEModel = TermsModel;

/**
 * The inputs as every view reads them: terms padded to the number of hurdles, and with term sheet splits on, the
 * promotes converted from the typed splits. Edits still go to the stored inputs.
 */
export function effective(a: PEInputs): PEInputs {
  const t = fitTerms(a.terms, a.hurdles.length, a.promotes, a.gpCoInvest);
  const promotes = t.splitMode ? t.gpSplits.map(g => promoteFromSplit(g, a.gpCoInvest)) : a.promotes;
  return { ...a, promotes, terms: t };
}

/** One full engine run of these inputs, deal events and deal terms included. */
export function modelOf(a: PEInputs): PEModel {
  const e = effective(a);
  return buildTermsModel(withEvents(e), e.terms, e.source === 'generator' ? e.saleProceeds : null);
}

/** Any deal term switched on, term sheet splits included. */
export const termsOn = (a: PEInputs) => mathTermsOn(a.terms) || a.terms.splitMode;

/** Multiple in a label: 1.30x. */
export const mx = (m: number) => `${m.toFixed(2)}x`;

/** The hurdle step's test in words: "6.5%", "6.5% and 1.30x", "1.30x". */
export function stepTest(t: Terms | null, hurdle: number, k: number): string {
  if (!t || t.test === 'irr') return rate1(hurdle);
  const m = mx(t.multiples[k] ?? 1);
  return t.test === 'multiple' ? m : `${rate1(hurdle)} and ${m}`;
}

/** A step's name for stops and chips: "6.5% hurdle", "6.5% and 1.30x step", "1.30x step". */
export function stepNoun(t: Terms | null, hurdle: number, k: number): string {
  if (!t || t.test === 'irr') return `${rate1(hurdle)} hurdle`;
  return `${stepTest(t, hurdle, k)} step`;
}

/** The terms that are on, in plain words, for the deal line and the key assumptions. */
export function termNames(a: PEInputs): string[] {
  const t = a.terms, out: string[] = [];
  if (t.test === 'irrMultiple') out.push('an IRR and multiple test');
  if (t.test === 'multiple') out.push('a multiple only test');
  if (t.lpFirst) out.push(`LP first to ${rate(t.lpFirstRate)}`);
  if (t.fundCatchUp) out.push('a GP catch-up');
  if (t.clawback) out.push('a clawback');
  if (t.fees) out.push('sponsor fees');
  if (t.splitMode) out.push('term sheet splits');
  return out;
}
