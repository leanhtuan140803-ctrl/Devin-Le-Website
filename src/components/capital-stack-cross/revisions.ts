// The revision journal: every settled change to the model becomes Rev 1, 2, 3, as revisions are numbered on a drawing.
// Revisions are never deleted. Going back to one moves the pointer; editing from there starts a new revision that
// names the one it came from. Labels say what changed, new value first: "Scenario B senior LTC 60.0%, was 65.0%".
import type { CapState, Junior, Scenario } from '@/lib/capital-stack/model.ts';
import { JUNIOR_TYPES } from '@/lib/capital-stack/model.ts';
import { changeNames } from './changes';
import { money, pct, rate2, shortName } from './text';

export interface Rev {
  n: number;
  state: CapState;
  /** The revision this one was edited from. Rev 0 has none. */
  from: number | null;
  label: string;
  at: number;
}

export const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const who = (sc: Scenario) => shortName(sc.name || 'Unnamed scenario');
const jCost = (j: Junior) => (j.rateMode === 'single' ? rate2(j.rate) : rate2(j.rateLo) === rate2(j.rateHi) ? rate2(j.rateLo) : `${rate2(j.rateLo)} to ${rate2(j.rateHi)}`);
const size = (t: { mode: string; ltc: number; amount: number }) => (t.mode === 'ltc' ? pct(t.ltc) : money(t.amount));
const sponsorSum = (s: CapState) => s.sponsor.reduce((a, x) => a + (+x.amount || 0), 0);

/** What changed from one state to the next, in a line. */
export function describe(a: CapState, b: CapState): string {
  const out: string[] = [];
  const was = (what: string, now: string, then: string) => { if (now !== then) out.push(`${what} ${now}, was ${then}`); };
  was('Total development cost', money(b.project.tdc), money(a.project.tdc));
  was('Base rate', rate2(b.market.sofr), rate2(a.market.sofr));
  was('Prime rate', rate2(b.market.prime), rate2(a.market.prime));
  was('Leverage ceiling', pct(b.conv.maxCombinedLTC), pct(a.conv.maxCombinedLTC));
  if (!same(a.sponsor, b.sponsor)) {
    if (a.sponsor.length === b.sponsor.length && money(sponsorSum(a)) !== money(sponsorSum(b))) was('Sponsor sources', money(sponsorSum(b)), money(sponsorSum(a)));
    else out.push('Sponsor lines changed');
  }
  const A = new Map(a.scenarios.map(s => [s.id, s]));
  b.scenarios.forEach(sc => {
    const p = A.get(sc.id);
    if (!p) { out.push(`Added ${who(sc)}`); return; }
    if (p.name !== sc.name) out.push(`${who(p)} renamed ${who(sc)}`);
    const n = who(sc), S = sc.senior, PS = p.senior, J = sc.junior, PJ = p.junior;
    if (S.mode !== PS.mode) out.push(`${n} senior sized by ${S.mode === 'ltc' ? 'LTC' : 'amount'}`);
    else was(`${n} senior ${S.mode === 'ltc' ? 'LTC' : 'loan'}`, size(S), size(PS));
    if (S.rateType !== PS.rateType) out.push(`${n} senior rate ${S.rateType === 'fixed' ? 'fixed' : `floats on ${S.rateType === 'prime' ? 'Prime' : 'SOFR'}`}`);
    else if (S.rateType === 'fixed') was(`${n} senior fixed rate`, rate2(S.fixedRate), rate2(PS.fixedRate));
    else was(`${n} senior spread`, `${S.spreadBps} bps`, `${PS.spreadBps} bps`);
    if (J.type !== PJ.type) out.push(J.type === 'none' ? `${n} junior capital removed` : `${n} junior capital ${JUNIOR_TYPES[J.type]}`);
    if (J.type !== 'none' && PJ.type !== 'none') {
      if (J.mode !== PJ.mode) out.push(`${n} junior sized by ${J.mode === 'ltc' ? 'share of cost' : 'amount'}`);
      else was(`${n} junior ${J.mode === 'ltc' ? 'share of cost' : 'amount'}`, size(J), size(PJ));
      was(`${n} ${J.treatAsDebt ? 'junior cost' : 'preferred return'}`, jCost(J), jCost(PJ));
      if (J.treatAsDebt !== PJ.treatAsDebt) out.push(`${n} junior capital ${J.treatAsDebt ? 'counted as debt' : 'classed outside debt'}`);
    }
  });
  const B = new Set(b.scenarios.map(s => s.id));
  a.scenarios.forEach(sc => { if (!B.has(sc.id)) out.push(`Removed ${who(sc)}`); });
  // Anything else, by the plain name the Assumptions tab uses.
  if (!out.length) {
    const names = changeNames(a, b);
    if (names.length) out.push(...names.map(x => `${x[0].toUpperCase()}${x.slice(1)} changed`));
  }
  if (!out.length) return 'No change';
  return out.length > 2 ? `${out.slice(0, 2).join('; ')}; and ${out.length - 2} more` : out.join('; ');
}

/** The label for a new revision: the change, and the earlier revision it matches, if any. */
export function labelFor(revs: Rev[], from: number, state: CapState): string {
  const base = describe(revs[from].state, state);
  const twin = revs.find(r => same(r.state, state));
  return twin ? `${base} · same as Rev ${twin.n}` : base;
}

export const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
