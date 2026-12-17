'use client';
// Sensitivity tables: LP equity as senior LTC moves, junior pricing, and (when switched on) the base rate.
// Every row is a full engine run (src/lib/capital-stack/analysis.ts). Selecting a shaded cell loads that case into the
// scenario, as the exhibit does; Undo takes it back.
import type { CapState } from '@/lib/capital-stack/model.ts';
import { JUNIOR_TYPES } from '@/lib/capital-stack/model.ts';
import type { Context, ScenarioResult } from '@/lib/capital-stack/engine.ts';
import { MAX_SENS_ROWS, baseRateSensitivity, juniorSensitivity, ltcSensitivity } from '@/lib/capital-stack/analysis.ts';
import { loadBaseRate, loadJuniorRate, loadSeniorLtc } from '@/lib/capital-stack/actions.ts';
import pe from '../waterfall-pe/pe.module.css';
import cap from './cross.module.css';
import { balanced, money, pct, rate2, rng, shortName, tm, yrs } from './text';
import type { TipPoint } from './tipping';

/** The rows of a table with a gold rule where each tipping point falls between them. Values must ascend. */
function withTips<T>(rows: T[], value: (x: T) => number, tips: TipPoint[], cols: number, row: (x: T) => React.ReactNode, key: (x: T) => string | number) {
  const vs = rows.map(value);
  const up = vs.every((v, k) => k === 0 || v > vs[k - 1]);
  const placed = up ? tips.filter(t => t.at >= vs[0] - 1e-9 && t.at <= vs[vs.length - 1] + 1e-9) : [];
  const out: React.ReactNode[] = [];
  rows.forEach((x, k) => {
    out.push(row(x));
    const next = k + 1 < rows.length ? vs[k + 1] : Infinity;
    placed.filter(t => t.at >= vs[k] - 1e-9 && t.at < next - 1e-9).sort((a, b) => a.at - b.at).forEach(t => out.push(
      <tr key={`tip${t.id}${key(x)}`} className={cap.tipRow} data-tip={t.id}>
        <td colSpan={cols}><div className={cap.tipRule}><span>{t.short}</span></div></td>
      </tr>,
    ));
  });
  return out;
}

export type Load = (next: (s: CapState) => CapState, said: string) => void;
type Tone = 'lp' | 'debt';

const shade = (v: number | null, lo: number, hi: number, tone: Tone) => {
  const t = v === null || !Number.isFinite(v) || !(hi > lo) ? 0.5 : (v - lo) / (hi - lo);
  return `rgba(var(${tone === 'lp' ? '--lp-cell' : '--debt-cell'}), ${(0.06 + 0.32 * t).toFixed(3)})`;
};

function HeatCell({ v, lo, hi, tone, text, base, label, onClick, mark }: {
  v: number | null; lo: number; hi: number; tone: Tone; text: string; base: boolean; label: string; onClick?: () => void; mark?: string;
}) {
  return (
    <td className="!p-[2px]">
      <button type="button" className={`${cap.heatBtn} ${base ? pe.baseCell : ''}`} style={{ background: shade(v, lo, hi, tone) }}
        aria-label={label} title={label} aria-current={base || undefined} onClick={onClick}>
        {text}{base && <span className="ml-1 text-[11px] text-[var(--muted)]">base</span>}{mark && <sup>{mark}</sup>}
      </button>
    </td>
  );
}

function Key({ lo, hi, fmt, tone, what }: { lo: number; hi: number; fmt: (v: number) => string; tone: Tone; what: string }) {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return null;
  const c = tone === 'lp' ? '--lp-cell' : '--debt-cell';
  return (
    <div className={`${cap.heatKey} mt-2`}>
      <span className="w-full">Shaded by {what}</span><span>{fmt(lo)}</span>
      <span className={cap.heatRamp} style={{ background: `linear-gradient(to right, rgba(var(${c}), 0.06), rgba(var(${c}), 0.38))` }} aria-hidden />
      <span>{fmt(hi)}</span>
    </div>
  );
}

/** One table with its title, and its key and notes beside it on a wide screen (below it on a narrow one). */
function Block({ title, sub, table, aside }: { title: string; sub?: React.ReactNode; table?: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <div className={`${pe.serif} text-[17px]`}>{title}</div>
      {sub && <div className="mt-0.5 text-[12.5px] text-[var(--muted)]">{sub}</div>}
      <div className="mt-3 grid grid-cols-1 gap-x-10 gap-y-1 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 overflow-x-auto">{table}</div>
        <div className="min-w-0">{aside}</div>
      </div>
    </div>
  );
}

export function Sensitivity({ state, ctx, rs, onLoad, tips = [] }: { state: CapState; ctx: Context; rs: ScenarioResult[]; onLoad: Load; tips?: TipPoint[] }) {
  const L = ltcSensitivity(state, ctx, rs);
  const A = rs[L.scenario];
  const J = juniorSensitivity(state, ctx, rs);
  const B = rs[J.scenario], ref = rs[J.ref];
  const thL = 'text-right';
  return (
    <div className="space-y-12">
      <Block title={A.name} sub="LP equity as senior LTC moves. Select a senior LTC to load it."
        table={
          <table className={pe.grid5}>
            <thead>
              <tr>
                <th className="!text-left">Senior LTC</th><th className={thL}>Senior loan</th><th className={thL}>Common equity</th>
                <th className={thL}>Sponsor sources</th><th className={thL}>LP required</th><th className={thL}>Gap</th>
              </tr>
            </thead>
            <tbody>
              {withTips(L.rows, x => x.ltc, tips.filter(t => t.input === 'seniorLTC' && t.vary === L.scenario), 6, x => (
                <tr key={x.ltc}>
                  <HeatCell v={x.r.lpRequired} lo={L.lo} hi={L.hi} tone="lp" text={pct(x.ltc)} base={x.base} mark={x.over ? '‡' : undefined}
                    label={`Senior LTC ${pct(x.ltc)}: LP required ${tm(x.r.lpRequired)}. Select to load this senior LTC into ${A.name}.`}
                    onClick={() => onLoad(s => loadSeniorLtc(s, L.scenario, x.ltc), `Loaded a senior LTC of ${pct(x.ltc)} into ${A.name}.`)} />
                  <td>{tm(x.r.seniorAmt)}</td><td>{tm(x.r.commonEquity)}</td><td>{tm(x.r.sponsorApplied)}</td>
                  <td className="text-[var(--x-lp-ink)]">{tm(x.r.lpRequired)}</td>
                  <td>{balanced(x.r) ? 'Balanced' : `${tm(Math.abs(x.r.gap))} ${x.r.gap > 0 ? 'short' : 'excess'}`}</td>
                </tr>
              ), x => x.ltc)}
            </tbody>
          </table>
        }
        aside={
          <>
            <Key lo={L.lo} hi={L.hi} fmt={money} tone="lp" what="LP required" />
            <div className={`${cap.note} mt-3`}>
              {`LP equity = TDC − senior debt − junior debt − preferred equity − sponsor sources − other sources\nSponsor equity held constant at ${money(L.sponsorApplied)} (${state.conv.sponsorBasis === 'credited' ? 'credited' : 'total'} basis).`}
              {L.anyOver && `\n‡ Total leverage at this senior LTC is above the assumed ceiling of ${pct(ctx.maxCombinedLTC)}. Those rows are not fundable under the stated constraint.`}
              {L.truncated && `\nRange stops at ${MAX_SENS_ROWS} rows. Widen the step to cover the full range.`}
            </div>
          </>
        } />

      {J.kind === 'none' && (
        <Block title={B.name} sub={<>{B.name} has no junior tranche. Add junior capital to fill this table.</>} />
      )}
      {J.kind === 'debt' && (
        <Block title={B.name} sub="Blended debt cost as junior pricing moves. Select a junior cost to load it."
          table={
            <table className={pe.grid5}>
              <thead>
                <tr>
                  <th className="!text-left">Junior cost</th><th className={thL}>Blended</th>
                  <th className={thL}>Annual interest, fully drawn</th><th className={thL}>vs {shortName(ref.sc.name)}</th>
                </tr>
              </thead>
              <tbody>
                {withTips(J.rows, x => x.rate, tips.filter(t => t.input === 'juniorRate' && t.vary === J.scenario), 4, x => (
                  <tr key={x.rate}>
                    <HeatCell v={x.blended} lo={J.lo} hi={J.hi} tone="debt" text={rate2(x.rate)} base={x.base}
                      label={`Junior cost ${rate2(x.rate)}: blended debt cost ${x.blended === null ? 'not available' : rate2(x.blended)}. Select to load this junior cost into ${B.name}.`}
                      onClick={() => onLoad(s => loadJuniorRate(s, J.scenario, x.rate), `Loaded a junior cost of ${rate2(x.rate)} into ${B.name}.`)} />
                    <td>{x.blended === null ? 'n/a' : rate2(x.blended)}</td>
                    <td>{x.interest === null ? 'n/a' : tm(x.interest)}</td>
                    <td>{x.vsRef === null ? 'n/a' : tm(x.vsRef)}</td>
                  </tr>
                ), x => x.rate)}
              </tbody>
            </table>
          }
          aside={
            <>
              <Key lo={J.lo} hi={J.hi} fmt={rate2} tone="debt" what="blended cost" />
              <div className={`${cap.note} mt-3`}>
                {`Blended = (senior × senior rate + junior × junior rate + soft debt × its rate) ÷ total debt\nDebt weights do not move with junior pricing: ${pct(J.weights.senior)} senior, ${pct(J.weights.junior)} junior${J.weights.soft > 0 ? `, ${pct(J.weights.soft)} soft` : ''}.\nCommon equity does not move with it either. Against ${ref.sc.name}, this structure changes the common equity requirement by ${tm(J.commonEquityChange)} at every rate in the table.\nInterest is annualized on the full balance. It is not a draw weighted carry figure.`}
              </div>
            </>
          } />
      )}
      {J.kind === 'pref' && (
        <Block title={B.name} sub="Cost of the capital standing ahead of common equity. Select a preferred return to load it."
          table={
            <table className={pe.grid5}>
              <thead>
                <tr>
                  <th className="!text-left">Preferred return</th><th className={thL}>Accrued over {yrs(ctx.years)} years</th>
                  <th className={thL}>Balance and accrual</th><th className={thL}>Accrual ÷ common</th><th className={thL}>Cost ahead of common</th>
                </tr>
              </thead>
              <tbody>
                {J.rows.map(x => (
                  <tr key={x.rate}>
                    <HeatCell v={x.aheadCost} lo={J.lo} hi={J.hi} tone="debt" text={rate2(x.rate)} base={x.base}
                      label={`Preferred return ${rate2(x.rate)}: cost of capital ahead of common ${x.aheadCost === null ? 'not available' : rate2(x.aheadCost)}. Select to load this rate into ${B.name}.`}
                      onClick={() => onLoad(s => loadJuniorRate(s, J.scenario, x.rate), `Loaded a preferred return of ${rate2(x.rate)} into ${B.name}.`)} />
                    <td>{tm(x.accrual)}</td><td>{tm(x.balancePlusAccrual)}</td>
                    <td>{x.accrualToCommon === null ? 'n/a' : pct(x.accrualToCommon)}</td>
                    <td>{x.aheadCost === null ? 'n/a' : rate2(x.aheadCost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          }
          aside={
            <>
              <Key lo={J.lo} hi={J.hi} fmt={rate2} tone="debt" what="cost ahead of common" />
              <div className={`${cap.note} mt-3`}>
                {`${JUNIOR_TYPES[B.sc.junior.type] || 'This tranche'} is classified outside total debt, so it carries no debt weight and does not move blended debt cost. Its pricing moves the cost of the capital standing ahead of common equity.\nBalance ${tm(B.prefEquity)}, common equity behind it ${tm(B.commonEquity)}, accrual on ${pct(B.avgOut, 0)} average outstanding over ${yrs(ctx.years)} years.\nAccrual is simple, not compounded. An accruing or PIK balance costs more than these figures.\nAgainst ${ref.sc.name}, this structure changes the common equity requirement by ${tm(J.commonEquityChange)} at every rate in the table.`}
              </div>
            </>
          } />
      )}
    </div>
  );
}

/** Each structure repriced at each base rate case. Shown only when the base rate table is switched on. */
export function BaseRateTables({ state, ctx, rs, onLoad }: { state: CapState; ctx: Context; rs: ScenarioResult[]; onLoad: Load }) {
  const tables = baseRateSensitivity(state, ctx, rs);
  const thL = 'text-right';
  return (
    <div className="space-y-12">
      {tables.map(({ r, rows, lo, hi }, i) => (
        <Block key={r.id + i} title={r.name}
          table={
            <table className={pe.grid5}>
              <thead>
                <tr>
                  <th className="!text-left">Base rate</th><th className={thL}>Senior rate</th><th className={thL}>Blended</th>
                  <th className={thL}>Interest carry</th><th className={thL}>Carry and fees</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(x => (
                  <tr key={x.rate}>
                    <HeatCell v={x.blended ? x.blended.lo : null} lo={lo} hi={hi} tone="debt" text={rate2(x.rate)} base={x.base}
                      label={`Base rate ${rate2(x.rate)}: blended debt cost ${x.blended ? rate2(x.blended.lo) : 'not available'}. Select to load this base rate.`}
                      onClick={() => onLoad(s => loadBaseRate(s, x.rate), `Loaded a base rate of ${rate2(x.rate)}.`)} />
                    <td>{rate2(x.seniorRate)}</td>
                    <td>{x.blended ? rng(x.blended, rate2) : 'n/a'}</td>
                    <td>{x.carry ? rng(x.carry, money) : 'Not modeled'}</td>
                    <td>{x.carryPlusFees ? `${rng(x.carryPlusFees, money)}${x.feesOnly ? ' fees only' : ''}` : 'Not modeled'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          }
          aside={
            <>
              <Key lo={lo} hi={hi} fmt={rate2} tone="debt" what="blended cost" />
              <div className={`${cap.note} mt-3`}>
                {r.carryOn
                  ? `Carry = balance × rate × ${yrs(ctx.years)} years × ${pct(r.avgOut, 0)} average outstanding balance.`
                  : 'Interest carry is not modeled for this scenario. Turn on interest carry in its assumptions to fill the last two columns.'}
                {r.sc.senior.rateType === 'fixed' && '\nThe senior tranche is fixed rate and does not reprice.'}
                {!r.feesEntered && '\nNo lender or third-party fees are entered.'}
              </div>
            </>
          } />
      ))}
    </div>
  );
}
