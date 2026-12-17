// Assumption changes that carry rules of their own, ported from the exhibit's event handlers and applyPresetTo in
// the original model (kept for tests in __tests__/reference-model.html). Each returns a new state and leaves the one passed in untouched.
import { buildContext, calcScenario } from './engine.ts';
import { DEBT_BY_DEFAULT, JUNIOR_TYPES, PRESETS } from './model.ts';
import type { CapState, JuniorType, Preset, PresetKey, Scenario, Sizing } from './model.ts';

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const edit = (state: CapState, f: (s: CapState) => void): CapState => { const s = clone(state); f(s); return s; };

/** A preset over a scenario: senior and junior terms replaced, amounts resized from total development cost. */
export function applyPresetTo(sc: Scenario, p: Preset, tdc: number): Scenario {
  const s = clone(sc);
  Object.assign(s.senior, p.senior);
  if (s.senior.mode === 'ltc') s.senior.amount = tdc * s.senior.ltc;
  Object.assign(s.junior, { type: 'none', label: '' }, p.junior);
  if (s.junior.type !== 'none' && s.junior.mode === 'ltc') s.junior.amount = tdc * s.junior.ltc;
  s.tag = p.tag || s.tag;
  return s;
}

export interface PresetChange { path: string; from: unknown; to: unknown }

/** Every assumption a preset would change, read from the same function that applies it. */
export function presetChanges(sc: Scenario, next: Scenario): PresetChange[] {
  const out: PresetChange[] = [];
  (['senior', 'junior'] as const).forEach(grp => {
    const a = sc[grp] as unknown as Record<string, unknown>, b = next[grp] as unknown as Record<string, unknown>;
    Object.keys(b).forEach(k => { if (String(a[k]) !== String(b[k])) out.push({ path: `${grp}.${k}`, from: a[k], to: b[k] }); });
  });
  if (String(sc.tag) !== String(next.tag)) out.push({ path: 'tag', from: sc.tag, to: next.tag });
  return out;
}

export const applyPreset = (state: CapState, i: number, key: PresetKey): CapState =>
  edit(state, s => { s.scenarios[i] = applyPresetTo(s.scenarios[i], PRESETS[key], s.project.tdc); });

/** Switch a tranche between LTC and amount sizing, carrying the current figure across so the two never disagree. */
export function setSizing(state: CapState, i: number, tranche: 'senior' | 'junior', mode: Sizing): CapState {
  const r = calcScenario(state.scenarios[i], buildContext(state));
  return edit(state, s => {
    const sec = s.scenarios[i][tranche], isSr = tranche === 'senior';
    if (mode === 'amount') sec.amount = isSr ? r.seniorAmt : r.juniorAmt;
    else sec.ltc = isSr ? r.seniorLTC : r.juniorLTC;
    sec.mode = mode;
  });
}

/** Choose the junior instrument. Its debt classification resets to the instrument's default and an empty label takes its name. */
export const setJuniorType = (state: CapState, i: number, type: JuniorType): CapState =>
  edit(state, s => {
    const j = s.scenarios[i].junior;
    j.type = type;
    j.treatAsDebt = !!DEBT_BY_DEFAULT[type];
    if (type !== 'none' && !j.label) j.label = JUNIOR_TYPES[type];
  });

/** Add junior capital to a senior-only scenario: mezzanine debt, 10% of total development cost unless a size is set. */
export const addJunior = (state: CapState, i: number): CapState =>
  edit(state, s => {
    const j = s.scenarios[i].junior;
    j.type = 'mezz'; j.label = JUNIOR_TYPES.mezz; j.treatAsDebt = true;
    if (!(j.ltc > 0)) j.ltc = 0.10;
  });

/** Load a senior LTC from the sensitivity table. */
export const loadSeniorLtc = (state: CapState, i: number, ltc: number): CapState =>
  edit(state, s => { const sr = s.scenarios[i].senior; sr.mode = 'ltc'; sr.ltc = ltc; });

/** Load a junior cost from the sensitivity table: the tranche is then priced at that single rate. */
export const loadJuniorRate = (state: CapState, i: number, rate: number): CapState =>
  edit(state, s => { const j = s.scenarios[i].junior; j.rateMode = 'single'; j.rate = rate; });

/** Load a base rate case into the market assumptions. */
export const loadBaseRate = (state: CapState, rate: number): CapState => edit(state, s => { s.market.sofr = rate; });
