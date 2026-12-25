// Cash flow import (Part C 3A / 3B) and model wiring tests.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCashFlowText, parseMoney, toImportCsv } from '../cashflow.ts';
import { generateCashFlows, buildDates } from '../engine.ts';
import { buildModel, DEFAULT_INPUTS, scheduleCsv } from '../model.ts';

test('parseMoney strips $ and commas and reads (123) as negative', () => {
  assert.equal(parseMoney('$1,234.50'), 1234.5);
  assert.equal(parseMoney('(123)'), -123);
  assert.equal(parseMoney('($10,000,000)'), -10000000);
  assert.equal(parseMoney('-42'), -42);
  assert.ok(Number.isNaN(parseMoney('abc')));
});

test('CSV with header, quoted money and dates', () => {
  const r = parseCashFlowText('period,date,levered_btcf\n0,2025-01-01,"($1,000)"\n1,2025-01-31,"$600"\n2,2025-02-28,600\n');
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.cashFlows, [-1000, 600, 600]);
  assert.equal(r.holdDefault, 2);
  assert.equal(r.dates![2].toISOString().slice(0, 10), '2025-02-28');
});

test('CSV without a date column', () => {
  const r = parseCashFlowText('period,levered_btcf\n0,-100\n1,120\n');
  assert.deepEqual(r.errors, []);
  assert.equal(r.dates, null);
});

test('Non numeric value is rejected with its row number', () => {
  const r = parseCashFlowText('period,levered_btcf\n0,-100\n1,abc\n2,50\n');
  assert.ok(r.errors.some(e => e.startsWith('Row 3:')), JSON.stringify(r.errors));
});

test('Period gaps and unordered dates are rejected', () => {
  assert.ok(parseCashFlowText('period,levered_btcf\n0,-100\n2,120\n').errors.some(e => /sequence/.test(e)));
  assert.ok(parseCashFlowText('period,date,levered_btcf\n0,2025-02-01,-100\n1,2025-01-31,120\n').errors.some(e => /not after/.test(e)));
});

test('Missing header or required column is rejected', () => {
  assert.ok(parseCashFlowText('0,-100\n1,120\n').errors.length > 0);
  assert.ok(parseCashFlowText('period,date\n0,2025-01-01\n').errors.some(e => /levered_btcf/.test(e)));
});

test('No positive values is rejected; positive period 0 warns', () => {
  assert.ok(parseCashFlowText('period,levered_btcf\n0,-100\n1,-5\n').errors.some(e => /IRR is undefined/.test(e)));
  assert.ok(parseCashFlowText('period,levered_btcf\n0,100\n1,-5\n').warnings.some(w => /Period 0/.test(w)));
});

test('Tab separated paste from Excel (3B rows)', () => {
  const text = ['1/1/2025\t1/31/2025\t2/28/2025\t3/31/2025', '0\t1\t2\t3', '(1,000)\t50\t50\t1,100'].join('\n');
  const r = parseCashFlowText(text);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.cashFlows, [-1000, 50, 50, 1100]);
  assert.equal(r.dates![3].toISOString().slice(0, 10), '2025-03-31');
});

test('Import round trip reproduces Case 2', () => {
  const cf = generateCashFlows(10000000, 60, 0.06, 13500000);
  const dates = buildDates(new Date(Date.UTC(2025, 0, 1)), cf.length);
  const imp = parseCashFlowText(toImportCsv(cf, dates));
  assert.deepEqual(imp.errors, []);
  const m = buildModel({ ...DEFAULT_INPUTS(), startDate: '2025-01-01', source: 'import',
    imported: { cashFlows: imp.cashFlows, dates: imp.dates, name: 'case2.csv' }, holdPeriods: 60 });
  assert.ok(m.results);
  assert.ok(Math.abs(m.results!.totals.lpDist - 14725991.80) <= 0.01);
  assert.ok(Math.abs(m.results!.lpIRR! - 0.103503) <= 1e-6);
});

test('Default model (generator) equals Case 2 with a 2025-01-01 start', () => {
  const m = buildModel({ ...DEFAULT_INPUTS(), startDate: '2025-01-01' });
  assert.deepEqual(m.validation.errors, []);
  assert.ok(m.excelVerified);
  assert.ok(Math.abs(m.results!.totals.gpDist - 1774007.17) <= 0.01);
  assert.ok(Math.abs(m.results!.gpIRR! - 0.311406) <= 1e-6);
  const csv = scheduleCsv(m).split('\n');
  assert.equal(csv.length, 122);
  assert.ok(csv[0].startsWith('period,date,year,levered_btcf,lp_contribution,gp_contribution,h1_begin_balance'));
  assert.ok(csv[0].endsWith('lp_net_cf,gp_net_cf,residual'));
});

test('Invalid inputs block the run', () => {
  const m = buildModel({ ...DEFAULT_INPUTS(), hurdles: [0.08, 0.065, 0.12] });
  assert.equal(m.results, null);
  assert.ok(m.validation.errors.length > 0);
});
