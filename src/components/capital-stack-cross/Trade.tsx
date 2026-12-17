'use client';
// The trade in plain words. Two questions anyone asks of a financing: how much cash investors must put in, and how much
// interest the loans cost each year. Each is drawn for every structure on one scale and answered in a sentence. A gold
// tick is a tipping point: the level another structure sets, marked on the bar of the structure whose input would have
// to move to reach it. Every figure is an engine result; the sentences only compare them, and name no winner.
import { calcScenario } from '@/lib/capital-stack/engine.ts';
import type { Context, Range, ScenarioResult } from '@/lib/capital-stack/engine.ts';
import cap from './cross.module.css';
import { bandFill } from './layers';
import { QBar, QCard, QFlip, QRow, names, same, short } from './Plain';
import { fullMoney, money, pct, rate2, rng } from './text';
import type { TipPoint } from './tipping';
import { tipLtc, tipRate } from './tipping';

const point = (x: Range) => same(x.lo, x.hi);

/** The trade as a title, and in one line for a reader new to it. */
export const TRADE_TITLE = 'Less cash from investors, or less interest to pay';
export const TRADE_LEAD = 'Like buying a home: a bigger loan means a smaller down payment, but more interest each year.';

/** Which structure needs less from investors. */
export function cashAnswer(rs: ScenarioResult[]): string {
  if (!rs.length) return '';
  const v = rs.map(r => r.lpRequired);
  if (rs.length === 1) return `${short(rs[0])} needs ${money(v[0])} from investors.`;
  const lo = Math.min(...v), hi = Math.max(...v);
  if (same(lo, hi)) return `${rs.length === 2 ? 'Both structures need' : 'Every structure needs'} ${money(lo)} from investors.`;
  if (rs.length === 2) return `${short(rs[v[0] <= v[1] ? 0 : 1])} needs ${money(hi - lo)} less from investors.`;
  const least = rs.filter(r => same(r.lpRequired, lo));
  return `${names(least)} need${least.length === 1 ? 's' : ''} the least from investors, ${money(lo)}.`;
}

/** Which structure pays less interest a year, or that it turns on the junior lender's rate. */
export function interestAnswer(rs: ScenarioResult[]): string {
  const xs = rs.map(r => r.annualDebtInterest);
  const lender = xs.filter(x => x && !point(x)).length > 1 ? 'the junior lenders charge' : 'the junior lender charges';
  if (!rs.length) return '';
  if (rs.length === 1) return xs[0] ? `${short(rs[0])} pays ${rng(xs[0], money)} a year in interest.` : `${short(rs[0])} has no loans, so it pays no interest.`;
  if (xs.every(x => !x)) return 'No structure borrows, so none pays interest.';
  if (rs.length === 2) {
    const [a, b] = xs;
    if (!a || !b) return `${short(rs[a ? 1 : 0])} has no loans, so it pays no interest.`;
    if (point(a) && point(b)) {
      const d = b.lo - a.lo;
      return same(Math.abs(d), 0) ? `Both pay ${money(a.lo)} a year in interest.` : `${short(rs[d < 0 ? 1 : 0])} pays ${money(Math.abs(d))} less interest a year.`;
    }
    if (b.hi < a.lo) return `${short(rs[1])} pays less interest, whatever ${lender}.`;
    if (a.hi < b.lo) return `${short(rs[0])} pays less interest, whatever ${lender}.`;
    return `Which pays less interest depends on what ${lender}.`;
  }
  const live = xs.filter((x): x is Range => !!x);
  const lo = Math.min(...live.map(x => x.lo)), hi = Math.max(...live.map(x => x.hi));
  return same(lo, hi) ? `Every structure that borrows pays ${money(lo)} a year in interest.` : `Interest runs from ${money(lo)} to ${money(hi)} a year.`;
}

/**
 * A tipping point as a plain sentence, told from where the structure stands now: the move that would flip the answer,
 * or, where the assumed junior rate already spans the point, the rate past which it flips. The LTC one says so when
 * reaching the point would take the loans past the leverage ceiling.
 */
export function tipPlain(t: TipPoint, rs: ScenarioResult[], ctx: Context): string {
  const v = rs[t.vary], V = short(v), R = short(rs[t.ref]);
  // Past the point (a higher input) the moving structure's figure runs higher when above is 1; short of it, lower.
  const past = (more: string, less: string) => (t.above > 0 ? more : less);
  const before = (more: string, less: string) => (t.above > 0 ? less : more);
  if (t.id === 'lp') {
    const level = `${R}'s ${money(t.level)}`;
    if (v.seniorLTC < t.at - 1e-9) {
      const over = calcScenario(v.sc, ctx, { seniorLTC: t.at }).totalLeverage >= ctx.maxCombinedLTC - 1e-9;
      return `If ${V}'s senior loan rose above ${tipLtc(t.at)} of the cost, ${V} would need ${past('more', 'less')} from investors than ${level}${over ? `, but its loans would pass the ${pct(ctx.maxCombinedLTC)} ceiling` : ''}.`;
    }
    if (v.seniorLTC > t.at + 1e-9) return `If ${V}'s senior loan fell below ${tipLtc(t.at)} of the cost, ${V} would need ${before('more', 'less')} from investors than ${level}.`;
    return `At a senior loan of ${tipLtc(t.at)} of the cost, ${V} needs the same from investors as ${level}.`;
  }
  const x = rs[t.ref].annualDebtInterest, low = !!x && !point(x);
  const level = low ? `the low end of ${R}'s range, ${money(t.level)}` : `${R}'s ${money(t.level)}`;
  const jr = v.juniorRate;
  if (jr && jr.hi < t.at - 1e-9) return `If ${V}'s junior lender charged more than ${tipRate(t.at)} a year, ${V} would pay ${past('more', 'less')} interest than ${level}.`;
  if (jr && jr.lo > t.at + 1e-9) return `If ${V}'s junior lender charged less than ${tipRate(t.at)} a year, ${V} would pay ${before('more', 'less')} interest than ${level}.`;
  return `${V} pays ${past('more', 'less')} interest than ${level} once its junior lender charges more than ${tipRate(t.at)} a year${jr && rate2(jr.lo) !== rate2(jr.hi) ? `. The rate assumed runs from ${rate2(jr.lo)} to ${rate2(jr.hi)}` : ''}.`;
}

/** How a tipping point is found, with the engine's figures at the point. */
export function tipHow(t: TipPoint, rs: ScenarioResult[]): string {
  const V = short(rs[t.vary]), R = short(rs[t.ref]);
  const what = t.input === 'juniorRate' ? `${V}'s junior rate` : `${V}'s senior LTC`;
  const scan = `The engine runs ${what} from ${pct(t.scan.lo, 0)} to ${pct(t.scan.hi, 0)} in steps of ${pct(t.scan.step, 1)}, then halves the interval where the two figures cross until they meet.`;
  if (t.id === 'interest') return `${scan} At ${tipRate(t.at)}, ${V} pays ${fullMoney(t.check.varied)} a year in interest and ${R} pays ${fullMoney(t.check.ref)}.`;
  if (t.id === 'blended') return `${scan} At ${tipRate(t.at)}, ${V}'s blended cost of debt is ${pct(t.check.varied, 3)} and ${R}'s is ${pct(t.check.ref, 3)}.`;
  return `${scan} At ${tipLtc(t.at)}, ${V} needs ${fullMoney(t.check.varied)} of LP equity and ${R} needs ${fullMoney(t.check.ref)}.`;
}

/** The tipping points the trade shows: one per question. */
export const tradeTips = (tips: TipPoint[]) => tips.filter(t => t.id === 'lp' || t.id === 'interest');

export function Trade({ rs, ctx, tips = [], onPick, show = 2 }: {
  rs: ScenarioResult[]; ctx: Context; tips?: TipPoint[]; onPick?: (i: number) => void;
  /** Cards shown: the deck reveals the second on its build. */
  show?: 1 | 2;
}) {
  const xs = rs.map(r => r.annualDebtInterest);
  const lpMax = Math.max(0, ...rs.map(r => r.lpRequired));
  const intMax = Math.max(0, ...xs.map(x => (x ? x.hi : 0)));
  const tLp = tips.find(t => t.id === 'lp'), tInt = tips.find(t => t.id === 'interest');
  const many = rs.length > 1;
  const pickAt = (i: number) => (onPick && many ? () => onPick(i) : undefined);
  const debt = { backgroundColor: 'var(--q-debt)' };
  return (
    <div className={cap.qPanel}>
      <QCard q="How much cash must investors put in?" term="LP equity: the part of the cost raised from outside investors"
        answer={cashAnswer(rs)} after={tLp && <QFlip id="lp">{tipPlain(tLp, rs, ctx)}</QFlip>}>
        {rs.map((r, i) => (
          <QRow key={r.id + i} name={r.name} value={money(r.lpRequired)} fig={`cash:${r.id}`} raw={r.lpRequired}
            note={`${pct(r.lpPctTDC)} of the cost`} onPick={pickAt(i)}>
            <QBar max={lpMax} label={`${r.name}: ${money(r.lpRequired)} from investors`}
              parts={[{ key: 'lp', v: r.lpRequired, style: bandFill('lp') }]}
              ticks={tLp && tLp.vary === i ? [{ at: tLp.level, title: `${short(rs[tLp.ref])}: ${money(tLp.level)}` }] : []} />
          </QRow>
        ))}
      </QCard>
      <QCard q="How much interest do the loans cost each year?" term="All the loans together, at their blended rate, before fees"
        answer={interestAnswer(rs)} hidden={show < 2} after={tInt && <QFlip id="interest">{tipPlain(tInt, rs, ctx)}</QFlip>}>
        {rs.map((r, i) => {
          const x = xs[i];
          const ranged = !!x && !point(x);
          return (
            <QRow key={r.id + i} name={r.name} value={x ? rng(x, money) : 'No loans'} fig={x ? `interest:${r.id}` : undefined} raw={x?.lo}
              note={r.blendedDebt ? `${rng(r.blendedDebt, rate2)} average rate${ranged ? ", by the junior lender's rate" : ''}` : undefined}
              onPick={pickAt(i)}>
              {x && (
                <QBar max={intMax} label={`${r.name}: ${rng(x, money)} a year in interest`}
                  parts={[
                    { key: 'lo', v: x.lo, style: debt, flush: ranged },
                    ...(ranged ? [{ key: 'hi', v: x.hi - x.lo, style: debt, className: cap.qRange, title: `${rng(x, money)}, by the junior lender's rate` }] : []),
                  ]}
                  ticks={tInt && tInt.vary === i ? [{ at: tInt.level, title: `${short(rs[tInt.ref])}: ${money(tInt.level)}` }] : []} />
              )}
            </QRow>
          );
        })}
      </QCard>
    </div>
  );
}
