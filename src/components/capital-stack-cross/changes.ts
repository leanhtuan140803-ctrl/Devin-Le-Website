// What differs from the illustrative defaults, for the "N changed" count and the live panel's list.
// Lists of sponsor lines, other sources and scenarios are matched by id, so reordering is not a change.
import type { CapState } from '@/lib/capital-stack/model.ts';
import { shortName } from './text';

type Obj = Record<string, unknown>;

const PROJECT: Record<string, string> = {
  name: 'project name', location: 'location', asOf: 'as of date', units: 'units', tdc: 'total development cost',
  landBasis: 'land basis', constructionMonths: 'construction period', financingMonths: 'financing term',
  stabilizationMonths: 'stabilization period', exitAssumption: 'exit assumption',
};
const MARKET: Record<string, string> = { sofr: 'base rate', prime: 'prime rate', sofrLabel: 'base rate note' };
const CONV: Record<string, string> = {
  maxCombinedLTC: 'leverage ceiling', ltcBasis: 'LTC basis', sponsorBasis: 'covenant equity basis', sensMin: 'sensitivity range',
  sensMax: 'sensitivity range', sensStep: 'sensitivity range', jrSensList: 'junior cost cases', sofrList: 'base rate cases',
  sensScenA: 'sensitivity scenarios', sensScenB: 'sensitivity scenarios',
};
const SCEN: Record<string, string> = {
  name: 'name', tag: 'tag', senior: 'senior debt', junior: 'junior capital', carry: 'interest carry', ret: 'required returns', lpOverride: 'LP override',
};

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const byId = (xs: unknown[]) => new Map((xs as Obj[]).map(x => [String(x.id), x]));

/** Plain names of everything changed, each once, in page order. */
export function changeNames(start: CapState, cur: CapState): string[] {
  if (same(start, cur)) return [];
  const out: string[] = [];
  const add = (n: string) => { if (!out.includes(n)) out.push(n); };
  const fields = (a: Obj, b: Obj, names: Record<string, string>) =>
    Object.keys(names).forEach(k => { if (!same(a[k], b[k])) add(names[k]); });
  fields(start.project as unknown as Obj, cur.project as unknown as Obj, PROJECT);
  fields(start.market as unknown as Obj, cur.market as unknown as Obj, MARKET);
  fields(start.conv as unknown as Obj, cur.conv as unknown as Obj, CONV);
  if (start.meta.showSOFR !== cur.meta.showSOFR) add('base rate table');
  const list = (a: unknown[], b: unknown[], name: string) => {
    const A = byId(a), B = byId(b);
    if (A.size !== B.size || Array.from(B.keys()).some(id => !A.has(id) || !same(A.get(id), B.get(id)))) add(name);
  };
  list(start.sponsor, cur.sponsor, 'sponsor sources');
  list(start.other, cur.other, 'other project sources');
  const A = byId(start.scenarios);
  cur.scenarios.forEach(sc => {
    const was = A.get(sc.id) as Obj | undefined;
    const who = sc.name || 'unnamed scenario';
    if (!was) { add(`added ${who}`); return; }
    Object.keys(SCEN).forEach(k => { if (!same(was[k], (sc as unknown as Obj)[k])) add(`${shortName((was.name as string) || who)} ${SCEN[k]}`); });
  });
  const B = new Set(cur.scenarios.map(s => s.id));
  start.scenarios.forEach(sc => { if (!B.has(sc.id)) add(`removed ${sc.name}`); });
  return out;
}
