// Assumption sets the tests run through both engines, and the comparisons between them.
import { defaultState, scenarioA, scenarioB } from '../model.ts';
import type { CapState, JuniorType, Scenario } from '../model.ts';
import type { ConfirmCode, Confirm, Flag, FlagCode } from '../checks.ts';

/** Small seeded generator (mulberry32), so every random case is the same on every run. */
export function seeded(seed: number): () => number {
  return () => {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const blank = '' as unknown as number;   // a cleared return field, which the exhibit stores as ''

/** Named edge cases, each a change to the shipped assumptions. */
export function variants(): [string, CapState][] {
  const v = (name: string, f: (s: CapState) => void): [string, CapState] => { const s = defaultState(); f(s); return [name, s]; };
  const A = (s: CapState) => s.scenarios[0], B = (s: CapState) => s.scenarios[1];
  return [
    v('shipped assumptions', () => {}),
    v('fixed rate senior', s => { A(s).senior.rateType = 'fixed'; A(s).senior.fixedRate = 0.0725; }),
    v('prime with a floor above it', s => { A(s).senior.rateType = 'prime'; A(s).senior.useFloor = true; A(s).senior.floor = 0.09; }),
    v('SOFR capped', s => { B(s).senior.useCap = true; B(s).senior.cap = 0.02; }),
    v('cap of zero reads as no cap', s => { B(s).senior.useCap = true; B(s).senior.cap = 0; }),
    v('preferred equity outside debt', s => { B(s).junior.type = 'pref'; B(s).junior.treatAsDebt = false; B(s).junior.rateMode = 'single'; B(s).junior.rate = 0.13; }),
    v('preferred equity treated as debt', s => { B(s).junior.type = 'pref'; B(s).junior.treatAsDebt = true; }),
    v('mezzanine debt sized by amount', s => { B(s).junior.type = 'mezz'; B(s).junior.mode = 'amount'; B(s).junior.amount = 9000000; }),
    v('senior sized by amount', s => { A(s).senior.mode = 'amount'; A(s).senior.amount = 55000000; }),
    v('junior range, low case', s => { B(s).junior.rangeCase = 'low'; }),
    v('junior range, mid case', s => { B(s).junior.rangeCase = 'mid'; }),
    v('junior range, high case', s => { B(s).junior.rangeCase = 'high'; }),
    v('junior range inverted', s => { B(s).junior.rateLo = 0.18; B(s).junior.rateHi = 0.12; }),
    v('junior cost missing', s => { B(s).junior.rateMode = 'single'; B(s).junior.rate = 0; }),
    v('carry with a draw schedule', s => { s.scenarios.forEach(sc => { sc.carry.on = true; sc.carry.useSchedule = true; }); }),
    v('draw schedule that does not parse', s => { A(s).carry.on = true; A(s).carry.useSchedule = true; A(s).carry.schedule = 'abc'; }),
    v('fees and closing costs', s => {
      s.scenarios.forEach(sc => Object.assign(sc.senior, { origBps: 100, exitBps: 50, extBps: 25, unusedBps: 35, legal: 150000, thirdParty: 60000, appraisal: 15000, engineering: 40000, closing: 250000 }));
      B(s).junior.origBps = 200; B(s).junior.exitBps = 100;
    }),
    v('fees above 15% of cost', s => { A(s).senior.closing = 20000000; }),
    v('weighted cost of capital with returns', s => { s.scenarios.forEach(sc => { sc.ret = { gp: 0.18, lp: 0.12 }; }); }),
    v('a cleared return field', s => { A(s).ret = { gp: blank, lp: 0.12 }; }),
    v('every other source class', s => {
      s.other = [
        { id: 'o1', label: 'PACE financing', cls: 'soft', amount: 2000000, rate: 0.065 },
        { id: 'o2', label: 'City grant', cls: 'grant', amount: 1500000, rate: null },
        { id: 'o3', label: 'Seller note', cls: 'other', amount: 1000000, rate: null },
        { id: 'o4', label: 'LIHTC equity', cls: 'tce', amount: 4000000, rate: 0.09 },
      ];
      s.scenarios.forEach(sc => { sc.ret = { gp: 0.18, lp: 0.12 }; });
    }),
    v('other sources without rates', s => {
      s.other = [
        { id: 'o1', label: '', cls: 'soft', amount: 2000000, rate: null },
        { id: 'o2', label: 'Tax credits', cls: 'tce', amount: 3000000, rate: null },
      ];
    }),
    v('an unknown source class reads as other', s => { s.other = [{ id: 'o1', label: 'Mystery', cls: 'bogus' as never, amount: 500000, rate: 0.05 }]; }),
    v('uncredited sponsor line, credited basis', s => {
      s.sponsor.push({ id: 'sp2', label: 'Deferred developer fee', cls: 'deferred', amount: 2000000, credit: false });
    }),
    v('uncredited sponsor line, total basis', s => {
      s.sponsor.push({ id: 'sp2', label: 'Deferred developer fee', cls: 'deferred', amount: 2000000, credit: false });
      s.conv.sponsorBasis = 'total';
    }),
    v('covenant short', s => { s.sponsor[0].credit = false; }),
    v('sponsor sources exceed common equity', s => { s.sponsor[0].amount = 16000000; }),
    v('sponsor sources total zero', s => { s.sponsor[0].amount = 0; }),
    v('LP equity overridden low', s => { A(s).lpOverride = { on: true, amount: 1000000 }; }),
    v('LP equity overridden high', s => { B(s).lpOverride = { on: true, amount: 6000000 }; }),
    v('total development cost zero', s => { s.project.tdc = 0; }),
    v('no construction period', s => { s.project.constructionMonths = 0; }),
    v('ceiling entered above 100%', s => { s.conv.maxCombinedLTC = 85; }),
    v('sensitivity range inverted', s => { s.conv.sensMin = 0.85; s.conv.sensMax = 0.7; }),
    v('sensitivity range truncated at 25 rows', s => { s.conv.sensMin = 0.5; s.conv.sensMax = 0.9; s.conv.sensStep = 0.0025; }),
    v('base LTC off the sensitivity grid', s => { A(s).senior.ltc = 0.775; }),
    v('senior above the ceiling and above 100%', s => { A(s).senior.ltc = 1.05; }),
    v('junior above capacity', s => { B(s).junior.ltc = 0.3; }),
    v('senior rate looks like an entry error', s => { A(s).senior.rateType = 'fixed'; A(s).senior.fixedRate = 6.3; }),
    v('junior cost looks like an entry error', s => { B(s).junior.rateHi = 0.7; }),
    v('senior rate zero', s => { s.market.sofr = 0; A(s).senior.spreadBps = 0; }),
    v('debt instrument classified outside debt', s => { B(s).junior.type = 'mezz'; B(s).junior.treatAsDebt = false; }),
    v('no lender, no base rate note', s => { A(s).senior.lender = ''; s.market.sofrLabel = ''; }),
    v('land basis entered', s => { s.project.landBasis = 4500000; }),
    // The exhibit's thresholds, from both sides: $5,000 tolerances, 15% fees, junior capacity.
    v('LP equity under the $5,000 provider threshold', s => { s.sponsor[0].amount = 14755500; }),
    v('LP equity just over the provider threshold', s => { s.sponsor[0].amount = 14754999; }),
    v('gap of exactly $5,000', s => { A(s).lpOverride = { on: true, amount: 4995000 }; }),
    v('gap just over $5,000', s => { A(s).lpOverride = { on: true, amount: 4994999 }; }),
    v('excess sources of exactly $5,000', s => { A(s).lpOverride = { on: true, amount: 5005000 }; }),
    v('over funded by exactly $5,000', s => { s.sponsor[0].amount = 14765000; }),
    v('over funded by $5,001', s => { s.sponsor[0].amount = 14765001; }),
    v('junior at capacity plus $5,000', s => { B(s).junior.mode = 'amount'; B(s).junior.amount = 14765000; }),
    v('junior just inside capacity plus $5,000', s => { B(s).junior.mode = 'amount'; B(s).junior.amount = 14764999; }),
    v('fees at exactly 15% of cost', s => { A(s).senior.closing = 11070000; }),
    v('fees just over 15% of cost', s => { A(s).senior.closing = 11070001; }),
    v('negative sponsor amount: the stack no longer sums to 100%', s => { s.sponsor[0].amount = -1000000; }),
    v('unused fee with a draw schedule', s => { A(s).senior.unusedBps = 50; A(s).carry.useSchedule = true; }),
    v('single scenario', s => { s.scenarios = [scenarioB()]; }),
    v('three scenarios', s => { const c = scenarioA(); c.id = 'C'; c.name = 'Scenario C: Bank only'; c.senior.ltc = 0.6; c.senior.spreadBps = 250; s.scenarios.push(c); s.conv.sensScenA = 'C'; }),
    v('sensitivity pointed at a missing id', s => { s.conv.sensScenA = 'zz'; s.conv.sensScenB = 'yy'; }),
    v('sensitivity pointed by position', s => { s.conv.sensScenA = '1'; s.conv.sensScenB = '0'; }),
    v('base rate table on', s => { s.meta.showSOFR = true; B(s).carry.on = true; A(s).senior.origBps = 100; }),
  ];
}

/** A random but plausible assumption set, with the odd blank, zero and entry error mixed in. */
export function randomState(seed: number): CapState {
  const rand = seeded(seed);
  const pick = <T>(a: readonly T[]): T => a[Math.floor(rand() * a.length)];
  const chance = (p: number) => rand() < p;
  const r4 = (x: number) => Math.round(x * 10000) / 10000;

  const scenario = (k: number): Scenario => {
    const sc = chance(0.5) ? scenarioA() : scenarioB();
    sc.id = ['A', 'B', 'C'][k]; sc.name = `Scenario ${sc.id}: case ${seed}`;
    const S = sc.senior;
    S.lender = pick(['Debt fund', 'Commercial bank', '']);
    S.mode = pick(['ltc', 'ltc', 'amount'] as const);
    S.ltc = pick([0.8, 0.65, 0.6, 0.775, 0, 1.05, r4(rand())]);
    S.amount = pick([59040000, 47970000, 0, 30000000]);
    S.rateType = pick(['sofr', 'sofr', 'prime', 'fixed'] as const);
    S.spreadBps = pick([525, 275, 250, 0, 37.5]);
    S.fixedRate = pick([0.063, 0.075, 0, 0.35]);
    S.useFloor = chance(0.3); S.floor = pick([0.03, 0.045, 0]);
    S.useCap = chance(0.2); S.cap = pick([0.05, 0.02, 0]);
    S.origBps = pick([0, 0, 75, 100]); S.exitBps = pick([0, 0, 50]); S.extBps = pick([0, 25]); S.unusedBps = pick([0, 0, 35]);
    S.legal = pick([0, 0, 150000]); S.thirdParty = pick([0, 60000]); S.appraisal = pick([0, 15000]);
    S.engineering = pick([0, 40000]); S.closing = pick([0, 250000, 20000000]);
    const J = sc.junior;
    J.type = pick(['none', 'none', 'second', 'mezz', 'pref', 'structured', 'other'] as JuniorType[]);
    J.mode = pick(['ltc', 'ltc', 'amount'] as const);
    J.ltc = pick([0.2, 0.1, 0.15, 0, 0.3]); J.amount = pick([14760000, 5000000, 0]);
    J.treatAsDebt = chance(0.6);
    J.rateMode = pick(['single', 'range'] as const);
    J.rate = pick([0.14, 0.13, 0, 0.65]); J.rateLo = pick([0.14, 0.12, 0.18]); J.rateHi = pick([0.17, 0.12, 0.7]);
    J.rangeCase = pick(['range', 'low', 'mid', 'high'] as const);
    J.currentPay = pick([1, 0.5, 0]); J.origBps = pick([0, 200]); J.exitBps = pick([0, 100]);
    sc.carry = { on: chance(0.4), avgOut: pick([0.6, 0.5, 0, 1]), useSchedule: chance(0.3), schedule: pick(['10,25,40,55,70,85,95,100', '', 'abc', '50 60;70']) };
    sc.ret = { gp: pick([null, null, 0.18, 0, blank]), lp: pick([null, null, 0.12, blank]) };
    sc.lpOverride = { on: chance(0.15), amount: pick([0, 1000000, 6000000]) };
    return sc;
  };

  const s = defaultState();
  s.project.tdc = pick([73800000, 73800000, 25000000, 150000000, 1000000, 0, 999999.99, 12345678.9]);
  s.project.units = pick([316, 120, 0, 1]);
  s.project.constructionMonths = pick([24, 24, 18, 36, 12, 0, 7]);
  s.project.landBasis = pick([0, 0, 4500000]);
  s.market.sofr = pick([0.0355, 0.0355, 0.025, 0.05, 0, r4(rand() * 0.08)]);
  s.market.prime = pick([0.0725, 0.085, r4(rand() * 0.1)]);
  s.market.sofrLabel = pick(['SOFR held flat', '', 'Forward curve']);
  s.meta.showSOFR = true;
  s.conv.maxCombinedLTC = pick([0.85, 0.85, 0.75, 0.9, 0.6, 1, 1.2, 0]);
  s.conv.sponsorBasis = pick(['credited', 'total'] as const);
  [s.conv.sensMin, s.conv.sensMax, s.conv.sensStep] = pick([
    [0.7, 0.85, 0.05], [0.5, 0.9, 0.0025], [0.6, 0.8, 0.1], [0.85, 0.7, 0.05], [0.7, 0.7, 0.05], [0.55, 0.95, 0.01], [0.7, 0.85, 0], [0.65, 1.5, 0.05],
  ]);
  s.conv.jrSensList = pick(['12, 14, 15.5, 17, 18', '', '9 11 13', '14', '10;12;x;16', '0, 25, 70']);
  s.conv.sofrList = pick(['2.50, 3.00, 3.55, 4.00, 4.50, 5.00', '', '3.55', '1 2 3 4 5 6 7']);
  s.sponsor = Array.from({ length: pick([1, 1, 1, 0, 2, 3]) }, (_, k) => ({
    id: 'sp' + k, label: pick(['Sponsor cash', 'Land contribution', 'Deferred fee', '']),
    cls: pick(['cash', 'noncash', 'deferred', 'thirdparty', 'other'] as const),
    amount: pick([9760000, 2500000, 0, 15000000, 500000]), credit: chance(0.7),
  }));
  s.other = Array.from({ length: pick([0, 0, 0, 1, 2, 4]) }, (_, k) => ({
    id: 'o' + k, label: pick(['PACE', 'City grant', 'LIHTC equity', 'Seller note', '']),
    cls: pick(['soft', 'grant', 'other', 'tce', 'bogus'] as never[]),
    amount: pick([0, 1000000, 3500000, 8000000]), rate: pick([null, 0.03, 0.08, 0]),
  }));
  s.scenarios = Array.from({ length: pick([2, 2, 2, 1, 3]) }, (_, k) => scenario(k));
  s.conv.sensScenA = pick(['A', 'B', 'C', 'zz', '0', '1', '2', '']);
  s.conv.sensScenB = pick(['B', 'A', 'C', 'yy', '1', '5']);
  return s;
}

/**
 * First difference between the engine's value and the exhibit's, or null when they agree. Numbers must be identical
 * (both engines run the same operations in the same order); objects are compared on the exhibit's keys.
 */
export function difference(mine: unknown, theirs: unknown, path: string, skip: ReadonlySet<string> = new Set()): string | null {
  if (typeof theirs === 'number') {
    return typeof mine === 'number' && (mine === theirs || (Number.isNaN(mine) && Number.isNaN(theirs))) ? null : `${path}: engine ${String(mine)}, exhibit ${theirs}`;
  }
  if (theirs === null || typeof theirs !== 'object') return mine === theirs ? null : `${path}: engine ${JSON.stringify(mine)}, exhibit ${JSON.stringify(theirs)}`;
  if (Array.isArray(theirs)) {
    if (!Array.isArray(mine) || mine.length !== theirs.length) return `${path}: engine length ${Array.isArray(mine) ? mine.length : 'none'}, exhibit ${theirs.length}`;
    for (let i = 0; i < theirs.length; i++) { const d = difference(mine[i], theirs[i], `${path}[${i}]`, skip); if (d) return d; }
    return null;
  }
  if (mine === null || typeof mine !== 'object') return `${path}: missing from the engine`;
  const m = mine as Record<string, unknown>, t = theirs as Record<string, unknown>;
  const mk = Object.keys(m).filter(k => !skip.has(k)).sort().join(','), tk = Object.keys(t).filter(k => !skip.has(k)).sort().join(',');
  if (mk !== tk) return `${path}: engine fields ${mk} | exhibit fields ${tk}`;
  for (const k of Object.keys(t)) { if (skip.has(k)) continue; const d = difference(m[k], t[k], `${path}.${k}`, skip); if (d) return d; }
  return null;
}

/** Stack bands as (key, amount, share) only: labels are display text. Built as local arrays, whatever realm they came from. */
export const bands = (segs: { key: string; amt: number; pct: number }[]) => Array.from(segs, s => [s.key, s.amt, s.pct]);

// The exhibit's check sentences, read back into the engine's codes.
const FLAGS: [FlagCode, RegExp][] = [
  ['tdcZero', /^Total development cost is zero/],
  ['pctOver100', /a figure above 100% looks like an entry error/],
  ['sensRangeInverted', /^Sensitivity range: minimum LTC/],
  ['sponsorZero', /^Sponsor sources total \$0\.$/],
  ['sponsorUncredited', /are not recognized by the lender as equity/],
  ['otherUnclassified', /is unclassified\. It is held outside total debt/],
  ['otherNoRate', /carries no rate or required return/],
  ['seniorOver100', /: senior LTC of .* exceeds 100% of TDC\.$/],
  ['leverageOverCeiling', /: total leverage of .* exceeds the assumed maximum of/],
  ['seniorOverCeiling', /: senior LTC of .* on its own exceeds the combined leverage constraint/],
  ['covenantShort', /: lender-recognized equity of .* is below the/],
  ['overFunded', /: sponsor and tax-credit sources exceed the common equity requirement/],
  ['gap', /: (unfunded gap of|excess sources of) .* sources do not reconcile to uses\.$/],
  ['stackNot100', /: capital stack sums to/],
  ['seniorRateHigh', /: senior all-in rate of .* looks like a percentage-entry error/],
  ['juniorRateHigh', /: junior cost of .* looks like a percentage-entry error/],
  ['juniorRateMissing', /: junior capital cost not entered\.$/],
  ['seniorRateZero', /: senior interest rate is zero\.$/],
  ['juniorRangeInverted', /: junior cost range is inverted/],
  ['juniorExcluded', /is excluded from debt metrics by the current classification toggle/],
  ['prefAsDebt', /is being included in total debt and blended debt cost/],
  ['juniorOverCapacity', /: junior debt of .* exceeds junior capacity of/],
  ['feesHigh', /: financing fees of .* of total development cost/],
  ['lpOverridden', /: LP equity is manually overridden/],
];
const CONFIRMS: [ConfirmCode, RegExp][] = [
  ['ceilingAssumed', /^Combined leverage ceiling of .* is a user-selected constraint/],
  ['baseRateHeld', /^Base rate: .* no forward curve modeled\.$/],
  ['noFloor', /: senior base-rate floor not applied/],
  ['noLender', /: senior lender not identified\.$/],
  ['juniorUndetermined', /: junior capital structure is undetermined/],
  ['juniorRange', /: junior capital priced as a range/],
  ['feesNotEntered', /: lender fees, legal and third-party report costs not entered/],
  ['carryNotModeled', /: interest reserve \/ carry not modeled/],
  ['currentPayDisclosure', /: current-pay portion of .* is disclosure only/],
  ['juniorDrawCurve', /: the junior tranche is carried on the same average-outstanding draw curve/],
  ['waccWithheld', /: weighted cost of capital not calculated/],
  ['sponsorUncreditedLines', /^Sponsor sources not credited as lender equity: /],
  ['sponsorAggregate', /^Sponsor sources are shown in aggregate/],
  ['landBasisMissing', /^Land basis not entered separately/],
];
const FIELD: Record<string, Flag['field']> = {
  'Assumed maximum combined LTC': 'maxCombinedLTC', 'Sensitivity minimum LTC': 'sensMin', 'Sensitivity maximum LTC': 'sensMax',
};

function scenarioOf(msg: string, names: string[]): number | undefined {
  let best = -1;
  names.forEach((n, i) => { if (msg.startsWith(n + ': ') && (best < 0 || n.length > names[best].length)) best = i; });
  return best < 0 ? undefined : best;
}

/** The exhibit's flags as (level, code, scenario, field), comparable with the engine's. */
export function exhibitFlags(flags: { lvl: string; msg: string }[], names: string[]): string[] {
  return Array.from(flags, f => {
    const hit = FLAGS.find(([, re]) => re.test(f.msg));
    if (!hit) throw new Error(`Exhibit flag with no engine code: ${f.msg}`);
    const field = hit[0] === 'pctOver100' ? FIELD[f.msg.slice(0, f.msg.indexOf(' is '))] : undefined;
    return [f.lvl, hit[0], scenarioOf(f.msg, names) ?? '-', field ?? '-'].join(' ');
  });
}
export const engineFlags = (flags: Flag[]) => flags.map(f => [f.level, f.code, f.scenario ?? '-', f.field ?? '-'].join(' '));

export function exhibitConfirms(confirms: string[], names: string[]): string[] {
  return Array.from(confirms, m => {
    const hit = CONFIRMS.find(([, re]) => re.test(m));
    if (!hit) throw new Error(`Exhibit confirmation with no engine code: ${m}`);
    return [hit[0], scenarioOf(m, names) ?? '-'].join(' ');
  });
}
export const engineConfirms = (c: Confirm[]) => c.map(x => [x.code, x.scenario ?? '-'].join(' '));
