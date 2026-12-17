// Scenario management, loading and the share link. migrate() is checked against the exhibit's own migrate(); the
// scenario actions against the rules of the exhibit's handlers, with the one approved difference (reset keeps the id).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { X } from './exhibit.ts';
import { randomState, variants } from './cases.ts';
import { defaultState, scenarioA, scenarioB } from '../model.ts';
import type { CapState } from '../model.ts';
import {
  addOther, addScenario, addSponsor, decodeState, deleteScenario, duplicateScenario, encodeState, migrate, renameScenario, resetScenario,
} from '../scenarios.ts';

const plain = (x: unknown) => JSON.parse(JSON.stringify(x));

// The defaults' display text was reworded without dash punctuation. A key the input leaves out takes the default
// text, so the exhibit's default wording is read as ours before comparing. Pairs come from walking both default sets.
const wording = new Map<string, string>();
const walk = (a: unknown, b: unknown) => {
  if (typeof a === 'string' && typeof b === 'string') { if (a !== b) wording.set(a, b); return; }
  if (a && b && typeof a === 'object' && typeof b === 'object')
    for (const k of Object.keys(a as object)) walk((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]);
};
walk(plain(X.defaultState()), plain(defaultState()));
walk(plain(X.scenarioA()), plain(scenarioA()));
walk(plain(X.scenarioB()), plain(scenarioB()));
const ours = (x: unknown): unknown =>
  typeof x === 'string' ? (wording.get(x) ?? x)
    : Array.isArray(x) ? x.map(ours)
      : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, ours(v)])) : x;
const theirs = (s: unknown) => ours(plain(X.migrate(plain(s))));
const terms = (sc: unknown) => { const c = plain(sc); delete c.id; delete c.name; delete c.tag; return c; };

test('Loading a state matches the exhibit, whole or in part', () => {
  const inputs: [string, unknown][] = [
    ...variants().map(([n, s]): [string, unknown] => [n, s]),
    ...Array.from({ length: 30 }, (_, k): [string, unknown] => [`random case ${k}`, randomState(7000 + k)]),
    ['empty object', {}],
    ['project only', { project: { tdc: 50000000, units: 200 } }],
    ['unknown keys are dropped', { extra: 1, project: { tdc: 1, nonsense: 'x' }, meta: { foo: true } }],
    ['old other rows without class or rate', { other: [{ id: 'o1', label: 'City loan', amount: 2500000 }] }],
    ['partial scenarios', { scenarios: [{ id: 'Q', name: 'Only one', senior: { ltc: 0.6 } }, { junior: { type: 'mezz' } }] }],
    ['a section given as a number', { project: 5, market: { sofr: 0.04 } }],
  ];
  for (const [name, s] of inputs) assert.deepEqual(plain(migrate(plain(s))), theirs(s), name);
});

test('A broken list falls back to the defaults, where the exhibit would fail', () => {
  const d = defaultState();
  assert.deepEqual(migrate({ sponsor: 'x' }).sponsor, d.sponsor);
  assert.deepEqual(migrate({ other: 7 }).other, d.other);
  assert.deepEqual(migrate({ scenarios: [] }).scenarios, d.scenarios);
  assert.deepEqual(migrate(null), d);
});

test('Adding a scenario uses B\'s terms under the next letter', () => {
  const s = defaultState();
  const next = addScenario(s);
  assert.equal(next.scenarios.length, 3);
  const c = next.scenarios[2];
  assert.equal(c.name, 'Scenario C');
  assert.equal(c.tag, '');
  assert.match(c.id, /^x[0-9a-z]{1,6}$/);
  assert.deepEqual(terms(c), terms(scenarioB()));
  assert.equal(s.scenarios.length, 2, 'the state passed in is left alone');
  assert.equal(addScenario(next).scenarios[3].name, 'Scenario D');
});

test('Duplicating places a copy straight after the original', () => {
  const s = defaultState();
  const next = duplicateScenario(s, 0);
  assert.deepEqual(next.scenarios.map(x => x.name), ['Scenario A: Debt fund', 'Scenario A: Debt fund (copy)', 'Scenario B: Bank + junior capital']);
  assert.notEqual(next.scenarios[1].id, next.scenarios[0].id);
  assert.deepEqual(terms(next.scenarios[1]), terms(s.scenarios[0]));
  assert.equal(next.scenarios[1].tag, s.scenarios[0].tag);
});

test('Renaming ignores a blank name', () => {
  const s = defaultState();
  assert.equal(renameScenario(s, 1, '  Bank and mezz  ').scenarios[1].name, 'Bank and mezz');
  assert.equal(renameScenario(s, 1, '   ').scenarios[1].name, s.scenarios[1].name);
});

test('Resetting restores the defaults and keeps the scenario\'s own id', () => {
  let s: CapState = addScenario(defaultState());
  s.scenarios.forEach(sc => { sc.senior.ltc = 0.5; sc.name = 'Changed'; sc.tag = 'Changed'; });
  const ids = s.scenarios.map(x => x.id);
  s.scenarios.forEach((_, i) => { s = resetScenario(s, i); });
  assert.deepEqual(s.scenarios.map(x => x.id), ids);
  assert.deepEqual(terms(s.scenarios[0]), terms(scenarioA()));
  assert.deepEqual(terms(s.scenarios[1]), terms(scenarioB()));
  assert.deepEqual(terms(s.scenarios[2]), terms(scenarioB()));
  // Name and tag reset as in the exhibit.
  assert.deepEqual(s.scenarios.map(x => [x.name, x.tag]), [[scenarioA().name, scenarioA().tag], [scenarioB().name, scenarioB().tag], [scenarioB().name, scenarioB().tag]]);
});

test('Deleting keeps at least one scenario', () => {
  const s = defaultState();
  const one = deleteScenario(s, 0);
  assert.deepEqual(one.scenarios.map(x => x.id), ['B']);
  assert.equal(deleteScenario(one, 0), one);
});

test('New sponsor and other source lines use the exhibit defaults', () => {
  const s = defaultState();
  const sp = addSponsor(s).sponsor[1], ot = addOther(s).other[0];
  assert.deepEqual([sp.label, sp.cls, sp.amount, sp.credit], ['New sponsor source', 'cash', 0, true]);
  assert.deepEqual([ot.label, ot.cls, ot.amount, ot.rate], ['New project source', 'other', 0, null]);
});

test('The share link carries the whole state and nothing else', () => {
  for (const [name, s] of [...variants(), ['random', randomState(9001)] as [string, CapState]]) {
    const code = encodeState(s);
    assert.match(code, /^[A-Za-z0-9_-]+$/, `${name}: URL safe`);
    assert.deepEqual(decodeState(code), migrate(plain(s)), name);
  }
  const accented = defaultState();
  accented.project.name = 'Résidences du Parc · Phase II';
  assert.equal(decodeState(encodeState(accented))?.project.name, accented.project.name);
  assert.equal(decodeState('not a link'), null);
  assert.equal(decodeState(encodeState([] as unknown as CapState)), null);
  assert.equal(decodeState(''), null);
});
