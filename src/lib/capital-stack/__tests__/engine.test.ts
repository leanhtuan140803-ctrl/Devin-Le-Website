// The engine against the original exhibit's own code: defaults, the shipped scenarios, edge cases and random cases.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { X, runExhibit } from './exhibit.ts';
import { bands, difference, engineConfirms, engineFlags, exhibitConfirms, exhibitFlags, randomState, variants } from './cases.ts';
import { buildContext, calcScenario, computeAll } from '../engine.ts';
import type { Overrides } from '../engine.ts';
import { confirmations, validate } from '../checks.ts';
import { DEBT_BY_DEFAULT, JUNIOR_TYPES, OTHER_CLASSES, PRESETS, SPONSOR_CLASSES, defaultState } from '../model.ts';
import type { CapState } from '../model.ts';

/** Display text the port rewrote without dashes. Everything else must equal the exhibit's. */
const TEXT = new Set(['name', 'label']);

/** Both engines on one state: every context figure, every result field, the stack bands, the checks and confirmations. */
function agree(name: string, s: CapState): void {
  const ex = runExhibit(s);
  const mine = computeAll(s);
  const dCtx = difference(mine.ctx, ex.ctx, 'ctx');
  assert.equal(dCtx, null, `${name}: ${dCtx}`);
  assert.equal(mine.rs.length, ex.rs.length);
  mine.rs.forEach((r, i) => {
    const d = difference(r, ex.rs[i], `scenario ${i}`, new Set(['sc', 'segments']));
    assert.equal(d, null, `${name}: ${d}`);
    assert.deepEqual(bands(r.segments), bands(ex.rs[i].segments), `${name}: stack bands of scenario ${i}`);
  });
  const names = s.scenarios.map(sc => sc.name);
  assert.deepEqual(engineFlags(validate(s, mine.rs, mine.ctx)), exhibitFlags(ex.flags, names), `${name}: checks`);
  assert.deepEqual(engineConfirms(confirmations(s, mine.rs, mine.ctx)), exhibitConfirms(ex.confirms, names), `${name}: confirmations`);
}

test('Defaults equal the exhibit in every number and rule', () => {
  const d = difference(defaultState(), X.defaultState(), 'defaults', TEXT);
  assert.equal(d, null, d ?? '');
  for (const k of Object.keys(X.PRESETS) as (keyof typeof PRESETS)[]) {
    const dp = difference(PRESETS[k], X.PRESETS[k], `preset ${k}`, TEXT);
    assert.equal(dp, null, dp ?? '');
    assert.equal(PRESETS[k].junior.label, X.PRESETS[k].junior.label, `preset ${k} junior label`);
  }
  assert.deepEqual(Object.keys(PRESETS), Object.keys(X.PRESETS));
  assert.deepEqual(Object.keys(JUNIOR_TYPES), Object.keys(X.JUNIOR_TYPES));
  assert.deepEqual({ ...DEBT_BY_DEFAULT }, { ...X.DEBT_BY_DEFAULT });
  assert.deepEqual(Object.keys(SPONSOR_CLASSES), Object.keys(X.SPONSOR_CLASSES));
  for (const k of Object.keys(X.OTHER_CLASSES) as (keyof typeof OTHER_CLASSES)[]) {
    const { debt, wacc, order } = X.OTHER_CLASSES[k];
    assert.deepEqual({ debt: OTHER_CLASSES[k].debt, wacc: OTHER_CLASSES[k].wacc, order: OTHER_CLASSES[k].order }, { debt, wacc, order }, `class ${k}`);
  }
});

test('Shipped scenarios reproduce the exhibit', () => {
  // Figures printed by the exhibit's own code for its shipped assumptions (scratch dump, not typed by hand).
  const golden = {
    A: {
      seniorAmt: 59040000, seniorLTC: 0.8, seniorRate: 0.088, juniorAmt: 0, juniorLTC: 0, juniorRate: null, totalDebt: 59040000,
      combinedDebtLTC: 0.8, totalLeverage: 0.8, juniorCapacity: 3689999.999999995, commonEquity: 14760000, commonEquityPct: 0.2,
      lpRequired: 5000000, lpPctTDC: 0.06775067750677506, gpShare: 0.6612466124661247, lpShare: 0.33875338753387535,
      covEquity: 14760000, covEquityPct: 0.2, covRequired: 11070000.000000002, covPass: true, sources: 73800000, gap: 0,
      blendedDebt: { lo: 0.088, hi: 0.088 }, feesTotal: 0, carryTotal: { lo: 6234624, hi: 6234624 },
      annualDebtInterest: { lo: 5195520, hi: 5195520 }, effFinCost: { lo: 0.0528, hi: 0.0528 }, wacc: null, providers: 2, stackPct: 1,
    },
    B: {
      seniorAmt: 47970000, seniorLTC: 0.65, seniorRate: 0.063, juniorAmt: 14760000, juniorLTC: 0.2, juniorRate: { lo: 0.14, hi: 0.17 },
      totalDebt: 62730000, combinedDebtLTC: 0.85, totalLeverage: 0.85, juniorCapacity: 14759999.999999996, commonEquity: 11070000,
      commonEquityPct: 0.15, lpRequired: 1310000, lpPctTDC: 0.01775067750677507, gpShare: 0.8816621499548328,
      lpShare: 0.11833785004516711, covEquity: 11070000, covEquityPct: 0.15, covRequired: 11070000.000000002, covPass: true,
      sources: 73800000, gap: 0, blendedDebt: { lo: 0.08111764705882353, hi: 0.0881764705882353 }, feesTotal: 0,
      carryTotal: { lo: 6106212, hi: 6637572 }, annualDebtInterest: { lo: 5088510, hi: 5531310 },
      effFinCost: { lo: 0.04867058823529412, hi: 0.05290588235294118 }, wacc: null, providers: 3, stackPct: 1.0000000000000002,
    },
  } as const;
  const ex = runExhibit(X.defaultState());
  const mine = computeAll(defaultState());
  (['A', 'B'] as const).forEach((id, i) => {
    for (const [k, v] of Object.entries(golden[id])) {
      assert.deepEqual(JSON.parse(JSON.stringify(ex.rs[i][k])), v, `exhibit ${id}.${k}`);
      assert.deepEqual((mine.rs[i] as unknown as Record<string, unknown>)[k], v, `engine ${id}.${k}`);
    }
  });
  assert.equal(ex.flags.length, 0);
  assert.equal(validate(defaultState(), mine.rs, mine.ctx).length, 0);
  assert.equal(ex.confirms.length, 16);
  assert.equal(confirmations(defaultState(), mine.rs, mine.ctx).length, 16);
  agree('shipped assumptions', defaultState());
});

test('Every preset on every shipped scenario', () => {
  for (const k of Object.keys(PRESETS) as (keyof typeof PRESETS)[]) {
    for (const i of [0, 1]) {
      const s = defaultState();
      useExhibitPreset(s, i, k);
      agree(`preset ${k} on scenario ${i}`, s);
    }
  }
});

/** Applies a preset with the exhibit's own applyPresetTo, so this test does not depend on the port's. */
function useExhibitPreset(s: CapState, i: number, k: keyof typeof PRESETS): void {
  X.setState(JSON.parse(JSON.stringify(s)));
  s.scenarios[i] = JSON.parse(JSON.stringify(X.applyPresetTo(X.getState().scenarios[i], X.PRESETS[k])));
}

test('Edge cases: rates, junior structures, sources, overrides and entry errors', () => {
  for (const [name, s] of variants()) agree(name, s);
});

test('500 random assumption sets', () => {
  for (let seed = 1; seed <= 500; seed++) agree(`random case ${seed}`, randomState(seed));
});

test('Sensitivity overrides match the exhibit', () => {
  const overrides: Overrides[] = [
    { seniorLTC: 0.6 }, { seniorLTC: 0.85 }, { juniorLTC: 0.12 }, { juniorRate: 0.155 }, { sofr: 0.045 }, { sofr: 0 }, { seniorLTC: null, sofr: undefined },
  ];
  const cases: [string, CapState][] = [...variants(), ...Array.from({ length: 60 }, (_, k): [string, CapState] => [`random case ${1000 + k}`, randomState(1000 + k)])];
  for (const [name, s] of cases) {
    const ex = runExhibit(s);
    const ctx = buildContext(s);
    s.scenarios.forEach((sc, i) => overrides.forEach(o => {
      const d = difference(calcScenario(sc, ctx, o), X.calcScenario(ex.rs[i].sc, ex.ctx, o), `${name}, scenario ${i}, ${JSON.stringify(o)}`, new Set(['sc', 'segments']));
      assert.equal(d, null, d ?? '');
    }));
  }
});
