// Figures the exhibit computes while drawing its tables, against the exhibit's own renderers: each table is rendered
// by the exhibit, read back cell by cell, and compared with the port's figures in the exhibit's own formatting.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { X, notes, render, tables, cellClasses } from './exhibit.ts';
import { randomState, variants } from './cases.ts';
import { computeAll } from '../engine.ts';
import type { Range } from '../engine.ts';
import { baseRateSensitivity, costPerUnit, juniorSensitivity, lowestIndex, ltcSensitivity, prefComponent, spreads } from '../analysis.ts';
import type { CapState } from '../model.ts';

const money = (v: number) => X.fmtMoney(v) as string;
const pct = (v: number) => X.fmtPct(v) as string;
const rate = (v: number) => X.fmtRate(v) as string;
const range = (o: Range, f: (v: number) => string) => X.rng(o, f) as string;
const base = (b: boolean) => (b ? ' — base' : '');

/** Whole dollars, so money is compared to the dollar rather than to the exhibit's $M display. */
function prepare(s0: CapState): CapState {
  const s: CapState = JSON.parse(JSON.stringify(s0));
  s.meta.precision = 'whole';
  s.meta.showSOFR = true;
  return s;
}

function sensitivity(name: string, s: CapState): void {
  const { ctx, rs } = computeAll(s);
  const html = render(s, 'renderSensitivity').get('sensGrid')!.innerHTML;
  const [ltcTable, jrTable] = tables(html);
  const text = notes(html).join('\n');

  const ltc = ltcSensitivity(s, ctx, rs);
  assert.deepEqual(ltcTable.slice(1), ltc.rows.map(x => [
    pct(x.ltc) + base(x.base) + (x.over ? '‡' : ''),
    money(x.r.seniorAmt), money(x.r.commonEquity), money(x.r.sponsorApplied), money(x.r.lpRequired),
    Math.abs(x.r.gap) <= 5000 ? 'Balanced' : money(Math.abs(x.r.gap)) + (x.r.gap > 0 ? ' short' : ' excess'),
  ]), `${name}: senior LTC table`);
  assert.ok(text.includes('Sponsor equity held constant at ' + money(ltc.sponsorApplied)), `${name}: held sponsor equity`);
  assert.equal(text.includes('Range truncated at 25 rows'), ltc.truncated, `${name}: truncation note`);
  assert.equal(html.includes('Those rows are not fundable'), ltc.anyOver, `${name}: ceiling footnote`);
  if (ltc.rows.length) assert.ok(html.includes('<div class="heat-key"><span>' + X.esc(money(ltc.lo)) + '</span>'), `${name}: LTC colour scale low`);

  const jr = juniorSensitivity(s, ctx, rs);
  const body = jrTable.slice(1);
  if (jr.kind === 'none') {
    assert.equal(body.length, 1, `${name}: no junior tranche`);
    assert.match(body[0][0], /has no junior tranche/);
  } else if (jr.kind === 'debt') {
    assert.deepEqual(body, jr.rows.map(x => [
      rate(x.rate) + base(x.base), x.blended === null ? '—' : rate(x.blended),
      x.interest === null ? '—' : money(x.interest), x.vsRef === null ? '—' : money(x.vsRef),
    ]), `${name}: junior pricing table`);
    assert.ok(text.includes('common equity requirement by ' + money(jr.commonEquityChange)), `${name}: common equity change`);
    assert.ok(text.includes(' = ' + pct(jr.weights.senior) + ' senior') && text.includes(' = ' + pct(jr.weights.junior) + ' junior'), `${name}: debt weights`);
    if (jr.rows.some(x => x.blended !== null)) assert.ok(html.includes('<div class="heat-key"><span>' + X.esc(rate(jr.lo)) + '</span>'), `${name}: junior colour scale`);
  } else {
    assert.deepEqual(body, jr.rows.map(x => [
      rate(x.rate) + base(x.base), money(x.accrual), money(x.balancePlusAccrual),
      x.accrualToCommon === null ? '—' : pct(x.accrualToCommon), x.aheadCost === null ? '—' : rate(x.aheadCost),
    ]), `${name}: preferred equity table`);
    assert.ok(text.includes('common equity requirement by ' + money(jr.commonEquityChange) + ' at every rate'), `${name}: common equity change`);
    if (jr.rows.some(x => x.aheadCost !== null)) assert.ok(html.includes('<div class="heat-key"><span>' + X.esc(rate(jr.lo)) + '</span>'), `${name}: preferred colour scale`);
  }
}

function baseRates(name: string, s: CapState): void {
  const { ctx, rs } = computeAll(s);
  const got = tables(render(s, 'renderSOFRTable').get('sofrBody')!.innerHTML);
  const mine = baseRateSensitivity(s, ctx, rs);
  assert.equal(got.length, mine.length, `${name}: one table per scenario`);
  mine.forEach((t, i) => assert.deepEqual(got[i].slice(1), t.rows.map(x => [
    rate(x.rate) + base(x.base), rate(x.seniorRate), x.blended ? range(x.blended, rate) : '—',
    x.carry ? range(x.carry, money) : 'Not modeled',
    x.carry ? range(x.carryPlusFees!, money) : (x.feesOnly ? money(x.carryPlusFees!.lo) + ' fees only' : 'Not modeled'),
  ]), `${name}: base rate table ${i}`));
}

function comparison(name: string, s: CapState): void {
  const { ctx, rs } = computeAll(s);
  const cls = cellClasses(render(s, 'renderComparison').get('cmpBody')!.innerHTML);
  const marks = (best: number) => ['', ...rs.map((_, i) => (i === best ? 'best' : ''))];
  assert.deepEqual(cls[6], marks(lowestIndex(rs.map(r => (r.blendedDebt ? r.blendedDebt.lo : null)))), `${name}: lowest blended cost`);
  assert.deepEqual(cls[7], marks(lowestIndex(rs.map(r => (r.feesEntered ? r.feesTotal : null)))), `${name}: lowest fees`);
  assert.deepEqual(cls[9], ['', ...rs.map(r => (Math.abs(r.gap) <= 5000 ? 'best' : 'bad'))], `${name}: sources against uses`);

  const matrix = tables(render(s, 'renderMatrix').get('matrixBody')!.innerHTML)[0];
  const row = matrix.find(r => r[0] === 'Preferred equity component (difference)')!;
  assert.deepEqual(row.slice(1), rs.map(r => pct(prefComponent(r))), `${name}: preferred equity component`);

  const mast = render(s, 'renderMast').get('mastMetrics')!.innerHTML;
  const cpu = costPerUnit(s, ctx);
  assert.ok(mast.includes('<div class="k">Cost per unit</div><div class="v">' + (cpu ? X.fmtMoney(cpu, 'whole') : '—') + '</div>'), `${name}: cost per unit`);

  if (rs.length > 1) {
    const close = render(s, 'renderPresentClose').get('presentClose')!.innerHTML;
    const sp = spreads(rs, ctx);
    const names = rs.map(r => X.esc(r.sc.name) as string);
    assert.ok(close.includes(sp.lp.differs
      ? 'LP equity required runs from <b>' + money(sp.lp.lo) + '</b> (' + names[sp.lp.loIdx] + ') to <b>' + money(sp.lp.hi) + '</b> (' + names[sp.lp.hiIdx] +
        ') — a spread of ' + money(sp.lp.spread) + ', or ' + pct(sp.lp.spreadPctTDC) + ' of total development cost.'
      : 'LP equity required is <b>' + money(sp.lp.hi) + '</b> in every structure compared'), `${name}: LP equity spread`);
    if (sp.blended) {
      assert.ok(close.includes('Blended cost of debt across the same structures runs from ' + rate(sp.blended.lo) + ' to ' + rate(sp.blended.hi) +
        ' — a spread of ' + X.fmtBps(sp.blended.spread) + ', before financing fees and interest carry.'), `${name}: blended spread`);
    } else assert.ok(!close.includes('Blended cost of debt across'), `${name}: no blended spread`);
  }
}

const cases = (): [string, CapState][] => [
  ...variants(),
  ...Array.from({ length: 150 }, (_, k): [string, CapState] => [`random case ${2000 + k}`, randomState(2000 + k)]),
];

test('Senior LTC and junior pricing tables match the exhibit', () => {
  for (const [name, s] of cases()) sensitivity(name, prepare(s));
});

test('Base rate tables match the exhibit', () => {
  for (const [name, s] of cases()) baseRates(name, prepare(s));
});

test('Comparison markers, matrix, cost per unit and summary spreads match the exhibit', () => {
  for (const [name, s] of cases()) comparison(name, prepare(s));
});
