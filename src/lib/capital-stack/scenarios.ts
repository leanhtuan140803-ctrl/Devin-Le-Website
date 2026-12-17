// Scenario management, loading a saved or shared state, and the share link. Ported from the exhibit's handlers
// (addscen, dupscen, renamescen, resetscen, delscen, addsponsor, addother) and migrate() in
// the original model (kept for tests in __tests__/reference-model.html). Each returns a new state and leaves the one passed in untouched.
//
// One deliberate difference, approved in review: a reset keeps the scenario's own id. The exhibit gives the reset
// scenario A's or B's id, which can leave two scenarios sharing an id and repoint the sensitivity tables.
import { defaultState, scenarioA, scenarioB } from './model.ts';
import type { CapState, OtherSource, Scenario, SponsorLine } from './model.ts';

type Obj = Record<string, unknown>;
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const edit = (state: CapState, f: (s: CapState) => void): CapState => { const s = clone(state); f(s); return s; };

/** A short random id, as the exhibit's uid(): "x" and six base 36 characters. */
export const uid = (): string => 'x' + Math.random().toString(36).slice(2, 8);

/**
 * Deep merge onto the defaults, as a whitelist: a key the defaults do not have is dropped. Sponsor and other source
 * rows are taken as given (other rows default to the unclassified class with no rate); each scenario is merged onto
 * scenario A's defaults. Ported from migrate(). Where the exhibit would keep a list that is not a list and then fail,
 * this falls back to the default list instead.
 */
export function migrate(s: unknown): CapState {
  const src = (s && typeof s === 'object' ? s : {}) as Obj;
  const deep = (dst: Obj, from: unknown): Obj => {
    const f = from as Obj | null | undefined;
    for (const k in dst) {
      if (f && f[k] !== undefined) {
        const d = dst[k];
        if (d && typeof d === 'object' && !Array.isArray(d)) deep(d as Obj, f[k]); else dst[k] = f[k];
      }
    }
    return dst;
  };
  const d = defaultState();
  const out = deep(clone(d) as unknown as Obj, src) as unknown as CapState;
  out.sponsor = Array.isArray(src.sponsor) ? (src.sponsor as SponsorLine[]) : d.sponsor;
  out.other = (Array.isArray(src.other) ? (src.other as OtherSource[]) : d.other)
    .map(o => Object.assign({ cls: 'other', rate: null }, o) as OtherSource);
  out.scenarios = Array.isArray(src.scenarios) && src.scenarios.length
    ? (src.scenarios as unknown[]).map(x => deep(scenarioA() as unknown as Obj, x) as unknown as Scenario)
    : d.scenarios;
  return out;
}

/** A new scenario: scenario B's terms under the next letter, with no tag. */
export const addScenario = (state: CapState): CapState =>
  edit(state, s => {
    const sc = scenarioB();
    sc.id = uid();
    sc.name = 'Scenario ' + String.fromCharCode(65 + s.scenarios.length);
    sc.tag = '';
    s.scenarios.push(sc);
  });

/** A copy placed straight after the original, under a new id. */
export const duplicateScenario = (state: CapState, i: number): CapState =>
  edit(state, s => {
    const c = clone(s.scenarios[i]);
    c.id = uid();
    c.name = s.scenarios[i].name + ' (copy)';
    s.scenarios.splice(i + 1, 0, c);
  });

/** A blank or all-space name keeps the old one. */
export const renameScenario = (state: CapState, i: number, name: string): CapState =>
  edit(state, s => { s.scenarios[i].name = name.trim() || s.scenarios[i].name; });

/** Back to the illustrative defaults: scenario A's for the first scenario, B's for any other. The id stays. */
export const resetScenario = (state: CapState, i: number): CapState =>
  edit(state, s => {
    const fresh = i === 0 ? scenarioA() : scenarioB();
    fresh.id = s.scenarios[i].id;
    s.scenarios[i] = fresh;
  });

/** The last scenario cannot be deleted. */
export const deleteScenario = (state: CapState, i: number): CapState =>
  state.scenarios.length > 1 ? edit(state, s => { s.scenarios.splice(i, 1); }) : state;

export const addSponsor = (state: CapState): CapState =>
  edit(state, s => { s.sponsor.push({ id: uid(), label: 'New sponsor source', cls: 'cash', amount: 0, credit: true }); });

export const addOther = (state: CapState): CapState =>
  edit(state, s => { s.other.push({ id: uid(), label: 'New project source', cls: 'other', amount: 0, rate: null }); });

/** The whole assumption set as URL-safe base64 of its JSON. */
export function encodeState(state: CapState): string {
  const bytes = new TextEncoder().encode(JSON.stringify(state));
  let bin = '';
  bytes.forEach(b => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** A share link's state, loaded through migrate; null when the text is not one. */
export function decodeState(code: string): CapState | null {
  try {
    const b64 = code.trim().replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64 + '==='.slice((b64.length + 3) % 4));
    const parsed: unknown = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0))));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? migrate(parsed) : null;
  } catch {
    return null;
  }
}
