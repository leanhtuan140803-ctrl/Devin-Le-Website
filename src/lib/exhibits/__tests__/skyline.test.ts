// The homepage's Exhibit B against The Skyline's own model: same inputs, same engine, same figures.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { skylineFigures } from '../skyline.ts';
import { DEFAULT_INPUTS, buildModel } from '../../waterfall/model.ts';

const mm = (v: number) => `$${(v / 1e6).toFixed(2)}MM`;
const pct = (v: number | null) => (v === null ? 'n/a' : `${(v * 100).toFixed(1)}%`);

test('Exhibit B shows the case The Skyline opens with', () => {
  const f = skylineFigures('2026-12-18');
  assert.equal(mm(f.totalEquity), '$10.00MM');
  assert.equal(mm(f.totalCash), '$16.50MM');
  assert.deepEqual([mm(f.investor.equity), mm(f.sponsor.equity)], ['$9.50MM', '$0.50MM']);
  assert.deepEqual([mm(f.investor.receives), mm(f.sponsor.receives)], ['$14.73MM', '$1.77MM']);
  assert.deepEqual([f.investor.multiple.toFixed(2), f.sponsor.multiple.toFixed(2)], ['1.55', '3.55']);
  assert.deepEqual([pct(f.investor.irr), pct(f.sponsor.irr)], ['10.5%', '31.5%']);
  assert.deepEqual(f.hurdles, [{ rate: 0.065, year: 5 }, { rate: 0.08, year: 5 }, { rate: 0.12, year: null }]);
  assert.deepEqual(f.tiers.map(t => t.role), ['to 6.5% IRR', 'to 8.0% IRR', 'to 12.0% IRR', 'above 12.0% IRR']);
});

test('Every tier divides its cash in full, and the tiers foot to the cash distributed', () => {
  const f = skylineFigures('2026-12-18');
  f.tiers.forEach(t => assert.ok(Math.abs(t.investor + t.sponsor - t.cash) < 1e-6, `${t.name} does not foot`));
  assert.ok(Math.abs(f.tiers.reduce((a, t) => a + t.cash, 0) - f.totalCash) < 0.01);
  assert.ok(Math.abs(f.tiers.reduce((a, t) => a + t.investor, 0) - f.investor.receives) < 0.01);
});

test('On any start date the figures are the model\'s own', () => {
  for (const startDate of ['2026-12-01', '2027-02-28', '2028-02-29', '2028-12-31']) {
    const f = skylineFigures(startDate), r = buildModel({ ...DEFAULT_INPUTS(), startDate }).results!;
    assert.equal(f.investor.irr, r.lpIRR);
    assert.equal(f.sponsor.irr, r.gpIRR);
    assert.equal(f.investor.receives, r.totals.lpDist);
  }
});
