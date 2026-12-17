// Assumption changes with rules of their own: presets, sizing switches, the junior instrument, and loading a figure
// from a sensitivity table. Checked against the exhibit's code wherever the exhibit has it as a function.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { X, runExhibit } from './exhibit.ts';
import { difference, randomState, variants } from './cases.ts';
import { buildContext, calcScenario, computeAll } from '../engine.ts';
import { baseRateSensitivity, juniorSensitivity, ltcSensitivity } from '../analysis.ts';
import { addJunior, applyPresetTo, loadBaseRate, loadJuniorRate, loadSeniorLtc, presetChanges, setJuniorType, setSizing } from '../actions.ts';
import { JUNIOR_TYPES, PRESETS } from '../model.ts';
import type { CapState, JuniorType, PresetKey } from '../model.ts';

const cases = (n: number, from: number): [string, CapState][] => [
  ...variants(),
  ...Array.from({ length: n }, (_, k): [string, CapState] => [`random case ${from + k}`, randomState(from + k)]),
];
const skip = new Set(['sc', 'segments']);

test('Presets apply exactly as the exhibit applies them, and the change list matches', () => {
  for (const [name, s] of cases(40, 3000)) {
    s.scenarios.forEach((sc, i) => (Object.keys(PRESETS) as PresetKey[]).forEach(k => {
      const mine = applyPresetTo(sc, PRESETS[k], s.project.tdc);
      X.setState(JSON.parse(JSON.stringify(s)));
      const theirs = X.applyPresetTo(X.getState().scenarios[i], X.PRESETS[k]);
      const d = difference(mine, theirs, `${name}, scenario ${i}, preset ${k}`);
      assert.equal(d, null, d ?? '');
      // The confirmation list: every senior and junior field whose value changes, plus the tag.
      const expected: string[] = [];
      (['senior', 'junior'] as const).forEach(g => Object.keys(theirs[g]).forEach(f => {
        if (String((sc[g] as unknown as Record<string, unknown>)[f]) !== String(theirs[g][f])) expected.push(`${g}.${f}`);
      }));
      if (String(sc.tag) !== String(theirs.tag)) expected.push('tag');
      assert.deepEqual(presetChanges(sc, mine).map(c => c.path), expected, `${name}, scenario ${i}, preset ${k}: change list`);
    }));
  }
});

test('Switching between LTC and amount sizing carries the figure across', () => {
  for (const [name, s] of cases(40, 4000)) {
    const ex = runExhibit(s);
    const before = computeAll(s);
    const snapshot = JSON.stringify(s);
    s.scenarios.forEach((_, i) => (['senior', 'junior'] as const).forEach(t => (['ltc', 'amount'] as const).forEach(mode => {
      const next = setSizing(s, i, t, mode);
      const sec = next.scenarios[i][t];
      const theirs = ex.rs[i];
      assert.equal(sec.mode, mode);
      if (mode === 'amount') assert.equal(sec.amount, t === 'senior' ? theirs.seniorAmt : theirs.juniorAmt, `${name}: carried amount`);
      else assert.equal(sec.ltc, t === 'senior' ? theirs.seniorLTC : theirs.juniorLTC, `${name}: carried LTC`);
      assert.equal(JSON.stringify(s), snapshot, `${name}: the state passed in is left alone`);
      // With a cost to size against, the tranche's figures do not move.
      if (s.project.tdc > 0 && (t === 'senior' || before.rs[i].juniorOn)) {
        const r0 = before.rs[i], r1 = computeAll(next).rs[i];
        const near = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));
        assert.ok(near(r1.seniorAmt, r0.seniorAmt) && near(r1.juniorAmt, r0.juniorAmt), `${name}: ${t} ${mode} moved the figures`);
      }
    })));
  }
});

test('Choosing a junior instrument resets its debt classification to the exhibit default', () => {
  for (const type of Object.keys(JUNIOR_TYPES) as JuniorType[]) {
    for (const label of ['', 'Custom label']) {
      const s: CapState = JSON.parse(JSON.stringify(variants()[0][1]));
      s.scenarios[1].junior.label = label;
      const j = setJuniorType(s, 1, type).scenarios[1].junior;
      assert.equal(j.type, type);
      assert.equal(j.treatAsDebt, X.DEBT_BY_DEFAULT[type], `${type}: classification`);
      assert.equal(j.label, label || (type !== 'none' ? JUNIOR_TYPES[type] : ''), `${type}: label`);
    }
  }
});

test('Adding junior capital starts as mezzanine debt', () => {
  const s = variants()[0][1];
  const a = addJunior(s, 0).scenarios[0].junior;
  assert.deepEqual([a.type, a.label, a.treatAsDebt, a.ltc], ['mezz', JUNIOR_TYPES.mezz, true, 0.2]);
  s.scenarios[0].junior.ltc = 0;
  assert.equal(addJunior(s, 0).scenarios[0].junior.ltc, 0.10);
});

test('Loading a table cell reproduces that row exactly', () => {
  for (const [name, s] of cases(60, 5000)) {
    const { ctx, rs } = computeAll(s);
    const ltc = ltcSensitivity(s, ctx, rs);
    ltc.rows.forEach(row => {
      const d = difference(computeAll(loadSeniorLtc(s, ltc.scenario, row.ltc)).rs[ltc.scenario], row.r, `${name}: LTC ${row.ltc}`, skip);
      assert.equal(d, null, d ?? '');
    });
    const jr = juniorSensitivity(s, ctx, rs);
    if (jr.kind === 'debt') jr.rows.forEach(row => {
      const loaded = computeAll(loadJuniorRate(s, jr.scenario, row.rate)).rs[jr.scenario];
      const d = difference(loaded, calcScenario(s.scenarios[jr.scenario], ctx, { juniorRate: row.rate }), `${name}: junior ${row.rate}`, skip);
      assert.equal(d, null, d ?? '');
      assert.equal(loaded.blendedDebt?.lo ?? null, row.blended);
    });
    baseRateSensitivity(s, ctx, rs).forEach((t, i) => t.rows.forEach(row => {
      const next = loadBaseRate(s, row.rate);
      const d = difference(calcScenario(next.scenarios[i], buildContext(next)), calcScenario(s.scenarios[i], ctx, { sofr: row.rate }), `${name}: base rate ${row.rate}`, skip);
      assert.equal(d, null, d ?? '');
    }));
  }
});
