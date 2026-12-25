// The homepage's Exhibit B figures against the waterfall page itself: the same base case, run the same way, must give
// the figures the page shows on load. The page's own formatting is used for the comparison.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { waterfallFigures } from '../waterfall.ts';

const usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const money = (v: number) => usd0.format(Math.round(v || 0));
const pct = (v: number) => `${(v * 100).toFixed(1)}%`;

test('Exhibit B on the homepage reads the base case from the waterfall page', () => {
  const f = waterfallFigures();
  // The base case as the page shows it on load.
  assert.equal(money(f.totalCash), '$34,000,000');
  assert.equal(f.years, 5);
  assert.equal(money(f.investor.equity), '$18,000,000');
  assert.equal(money(f.sponsor.equity), '$2,000,000');
  assert.deepEqual(f.thresholds.map(t => pct(t.rate)), ['8.0%', '14.0%']);
  assert.deepEqual(f.tiers.map(t => t.name), ['Tier 1', 'Tier 2', 'Tier 3']);
  assert.deepEqual(f.tiers.map(t => t.incentive), [0, 0.2, 0.3]);
});

test('Every tier divides its cash in full, and the tiers foot to the cash distributed', () => {
  const f = waterfallFigures();
  f.tiers.forEach(t => assert.ok(Math.abs(t.investor + t.sponsor - t.cash) < 1e-6, `${t.name} does not foot`));
  const total = f.tiers.reduce((a, t) => a + t.cash, 0);
  assert.ok(Math.abs(total - f.totalCash) < 1e-6);
  assert.ok(Math.abs(f.investor.receives + f.sponsor.receives - f.totalCash) < 1e-6);
  assert.ok(Math.abs(f.investor.receives - f.tiers.reduce((a, t) => a + t.investor, 0)) < 1e-6);
});

test('The results match what the waterfall page shows for its base case', () => {
  const f = waterfallFigures();
  assert.equal(money(f.investor.receives), '$29,642,295');
  assert.equal(money(f.sponsor.receives), '$4,357,705');
  assert.equal(f.investor.multiple?.toFixed(2), '1.65');
  assert.equal(f.sponsor.multiple?.toFixed(2), '2.18');
  assert.equal(pct(f.investor.irr ?? NaN), '11.2%');
  assert.equal(pct(f.sponsor.irr ?? NaN), '17.8%');
  assert.deepEqual(f.thresholds.map(t => t.reached), [5, null]);
});
