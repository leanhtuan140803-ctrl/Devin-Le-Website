// Display text for the Cross Section capital stack: number formats, check and confirmation wording, band tooltips.
// Display only: never feeds back into the engine. Figures come from src/lib/capital-stack.
// Conventions for this page: negatives in parentheses (deltas too), $B and $MM in headlines, $MM in tables,
// spreads in bps, every column of figures right aligned in tabular digits.
import { JUNIOR_TYPES, OTHER_CLASSES } from '@/lib/capital-stack/model.ts';
import type { CapState, OtherClass } from '@/lib/capital-stack/model.ts';
import type { Context, Range, ScenarioResult, Segment } from '@/lib/capital-stack/engine.ts';
import type { Confirm, Flag, Level } from '@/lib/capital-stack/checks.ts';

/** Wraps a negative figure in parentheses. A figure that rounds to zero carries no sign. */
const neg = (s: string, v: number, zero: boolean) => (v < 0 && !zero ? `(${s})` : s);

/** Headline money: $1.25B, $73.80MM, $950.0K, $950, ($2.79MM). The unit follows the rounded figure. */
export function money(v: number): string {
  const a = Math.abs(v);
  let s: string;
  if (a >= 1e9 || +(a / 1e6).toFixed(2) >= 1000) s = `$${(a / 1e9).toFixed(2)}B`;
  else if (a >= 1e6 || +(a / 1e3).toFixed(1) >= 1000) s = `$${(a / 1e6).toFixed(2)}MM`;
  else if (a >= 1e3 || +a.toFixed(0) >= 1000) s = `$${(a / 1e3).toFixed(1)}K`;
  else s = `$${a.toFixed(0)}`;
  return neg(s, v, Number(s.replace(/[^0-9.]/g, '')) === 0);
}
/** Table money, always in $MM with two decimals: $73.80MM, $1,250.00MM, ($2.79MM). */
export function tm(v: number): string {
  const x = Math.abs(v) / 1e6;
  const s = x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return neg(`$${s}MM`, v, Number(x.toFixed(2)) === 0);
}
/** Full dollars for the audit trail: $1,234,568 or ($1,234,568). */
export function fullMoney(v: number, decimals = 0): string {
  const s = Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return neg(`$${s}`, v, Math.abs(v) < 0.5 * Math.pow(10, -decimals));
}

/** Percent with fixed decimals: 80.0%, (2.5%). */
export function pct(v: number | null | undefined, d = 1): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'n/a';
  const s = Math.abs(v * 100).toFixed(d);
  return neg(`${s}%`, v, Number(s) === 0);
}
/** Interest rates take two decimals: 8.80%. */
export const rate2 = (v: number | null | undefined) => pct(v, 2);
export const bps = (v: number) => neg(`${Math.abs(Math.round(v * 10000)).toLocaleString('en-US')} bps`, v, Math.round(v * 10000) === 0);
/** A low and high, or one figure when they read the same: "14.00% to 17.00%". */
export const rng = (o: Range | null | undefined, f: (v: number) => string) => (!o ? 'n/a' : f(o.lo) === f(o.hi) ? f(o.lo) : `${f(o.lo)} to ${f(o.hi)}`);
/** Years without trailing zeros: 2, 1.5. */
export const yrs = (n: number) => String(+n.toFixed(2));
/** Signed changes against a pinned baseline or between structures: +$2.79MM, ($2.79MM). */
export const dMoney = (d: number) => (d < 0 ? money(d) : `+${money(d)}`);
export const dBps = (d: number) => { const n = Math.round(Math.abs(d) * 10000); return d < 0 && n !== 0 ? `(${n} bps)` : `+${n} bps`; };
export const dPts = (d: number) => { const s = (Math.abs(d) * 100).toFixed(1); return d < 0 && Number(s) !== 0 ? `(${s} pts)` : `+${s} pts`; };
/** A spread as "SOFR + 525 bps". */
export const spreadText = (base: string, v: number) => `${base} + ${Math.round(v * 10000).toLocaleString('en-US')} bps`;

/** The article before a figure, by how the figure is said: an 85.0% ceiling, an 11.0% rate, a 75.0% ceiling, a 110.0% one. */
export const aAn = (fig: string) => (/^(8|1[18](?!\d))/.test(fig.replace(/^[($+]+/, '')) ? 'an' : 'a');

/** "Scenario A: Debt fund" reads "Scenario A" where space is short. A name without a colon is kept whole. */
export const shortName = (name: string) => (name.includes(':') ? name.split(':')[0].trim() : name);

/** Within $5,000 of uses, sources and uses balance. The exhibit's tolerance. */
export const balanced = (r: ScenarioResult) => Math.abs(r.gap) <= 5000;

/**
 * Lender equity against the requirement, as a distance in each unit. The exhibit computes the same difference in its
 * sources and uses table (sourcesUses): |covEquity − covRequired| and |covEquityPct − covRequiredPct|.
 */
export const covenantMargin = (r: ScenarioResult) => ({ amt: Math.abs(r.covEquity - r.covRequired), pct: Math.abs(r.covEquityPct - r.covRequiredPct) });

export const LEVEL: Record<Level, { mark: string; word: string }> = {
  e: { mark: '✕', word: 'Error' },
  w: { mark: '!', word: 'Review' },
  i: { mark: 'i', word: 'Note' },
};

const FIELD: Record<NonNullable<Flag['field']>, string> = {
  maxCombinedLTC: 'The assumed maximum combined LTC',
  sensMin: 'The sensitivity minimum LTC',
  sensMax: 'The sensitivity maximum LTC',
};
const quoted = (label: string | undefined) => `“${label || 'unlabeled'}”`;
const clsName = (c: OtherClass | undefined) => (c ? OTHER_CLASSES[c].label.toLowerCase() : 'classified');

/** A model check as a sentence. The scenario it belongs to is shown beside it, not inside it. */
export function flagText(f: Flag, state: CapState, rs: ScenarioResult[]): string {
  const r = f.scenario !== undefined ? rs[f.scenario] : undefined;
  const type = r ? JUNIOR_TYPES[r.sc.junior.type] : '';
  switch (f.code) {
    case 'tdcZero': return 'Total development cost is zero. Enter a project cost before reading any output.';
    case 'pctOver100': return `${FIELD[f.field!]} is ${pct(f.value)}. A figure above 100% looks like an entry error, such as 850 typed for 85.`;
    case 'sensRangeInverted': return `The sensitivity minimum LTC of ${pct(+state.conv.sensMin)} is not below the maximum of ${pct(+state.conv.sensMax)}, so the senior LTC table shows the base case only.`;
    case 'sponsorZero': return 'Sponsor sources total $0.';
    case 'sponsorUncredited': return `Sponsor sources of ${money(f.amount!)} are not recognized by the lender as equity. They still fund the project and count in sources and uses. Only the lender equity covenant test leaves them out.`;
    case 'otherUnclassified': return `Other project source ${quoted(f.label)} has no class. It stays outside total debt, combined debt LTC and the cost of capital until a class is chosen.`;
    case 'otherNoRate': return `Other project source ${quoted(f.label)} is classed as ${clsName(f.cls)} but has no rate or required return, so the weighted cost of capital is withheld.`;
    case 'seniorOver100': return `Senior LTC of ${pct(f.value)} is above 100% of total development cost.`;
    case 'leverageOverCeiling': return `Total leverage of ${pct(f.value)} is above the ${pct(f.ceiling)} ceiling.`;
    case 'seniorOverCeiling': return `Senior LTC of ${pct(f.value)} on its own is above the ${pct(f.ceiling)} combined leverage ceiling.`;
    case 'covenantShort': return `Lender recognized equity of ${money(f.amount!)} (${pct(f.value)} of total development cost) is below the ${pct(f.ceiling)} the leverage ceiling implies. It is short by ${money(f.shortfall!)}.`;
    case 'overFunded': return `Sponsor and tax credit sources exceed the common equity requirement by ${money(f.amount!)}. No LP equity is needed, and the project is overfunded by that amount.`;
    case 'gap': return f.amount! > 0
      ? `Unfunded gap of ${money(f.amount!)}. Sources do not cover uses.`
      : `Excess sources of ${money(-f.amount!)}. Sources run past uses.`;
    case 'stackNot100': return `The capital stack sums to ${pct(f.value, 2)}, not 100%.`;
    case 'seniorRateHigh': return `A senior all in rate of ${rate2(f.value)} looks like a percentage entry error, such as 630 typed for 6.30.`;
    case 'juniorRateHigh': return `A junior cost of ${rate2(f.value)} looks like a percentage entry error.`;
    case 'juniorRateMissing': return 'The junior capital cost is not entered.';
    case 'seniorRateZero': return 'The senior interest rate is zero.';
    case 'juniorRangeInverted': return 'The junior cost range is inverted: the low is above the high.';
    case 'juniorExcluded': return `${type} is left out of the debt figures by the classification setting.`;
    case 'prefAsDebt': return `${type} is counted in total debt and blended debt cost. That is an analytical convention, not a default.`;
    case 'juniorOverCapacity': return `Junior debt of ${money(f.amount!)} is above the ${money(f.capacity!)} of junior capacity under the leverage ceiling.`;
    case 'feesHigh': return `Financing fees of ${money(f.amount!)} are ${pct(f.value)} of total development cost. Check the unit on the fee and closing cost fields.`;
    case 'lpOverridden': return 'LP equity is entered by hand, not calculated as the residual.';
  }
}

/** An assumption that is modeled rather than confirmed, as a sentence. */
export function confirmText(c: Confirm, state: CapState, rs: ScenarioResult[]): string {
  const r = c.scenario !== undefined ? rs[c.scenario] : undefined;
  switch (c.code) {
    case 'ceilingAssumed': return `The combined leverage ceiling of ${pct(c.value)} is a chosen constraint, not an industry rule.`;
    case 'baseRateHeld': return `Base rate: ${state.market.sofrLabel} at ${rate2(c.value)}. No forward curve is modeled.`;
    case 'noFloor': return 'No senior base rate floor is applied. Floor terms are unconfirmed.';
    case 'noLender': return 'The senior lender is not identified.';
    case 'juniorUndetermined': return 'The junior capital structure is undetermined. Second-lien debt, mezzanine debt and preferred equity carry different leverage and priority treatment.';
    case 'juniorRange': return `Junior capital is priced as a range, ${rate2(r!.sc.junior.rateLo)} to ${rate2(r!.sc.junior.rateHi)}, not a confirmed quote.`;
    case 'feesNotEntered': return 'Lender fees, legal costs and third-party reports are not entered, so the financing costs shown leave them out.';
    case 'carryNotModeled': {
      const ir = (r!.sc.senior.interestReserve || '').trim();
      return `Interest reserve and carry are not modeled${ir && ir.toLowerCase() !== 'not modeled' ? ` (${ir})` : ''}.`;
    }
    case 'currentPayDisclosure': return `Current pay of ${pct(c.value, 0)} is disclosure only. Any accrued or PIK balance compounds, so balance × rate × years understates the cost of the accruing portion.`;
    case 'juniorDrawCurve': return `The junior tranche is carried on the senior loan's average outstanding balance of ${pct(c.value, 0)}. That is an assumption, not a modeled draw schedule.`;
    case 'waccWithheld': return `The weighted cost of capital is not calculated. It needs the ${c.labels!.join(' and the ')}.`;
    case 'sponsorUncreditedLines': return `Sponsor sources not credited as lender equity: ${c.labels!.join('; ')}.`;
    case 'sponsorAggregate': return 'Sponsor sources are shown as one line. The itemization and each line’s lender equity credit are not confirmed.';
    case 'landBasisMissing': return 'Land basis is not entered separately from total development cost.';
  }
}

/** The tooltip for one band of the stack: what it is, how it is classed and what it costs. Ported from stackTip(). */
export function bandLines(r: ScenarioResult, s: Segment, ctx: Context): string[] {
  const sc = r.sc, L: string[] = [];
  L.push(`Amount: ${money(s.amt)}`);
  L.push(`Share of total development cost: ${pct(s.pct, 2)}`);
  if (s.key === 'senior') {
    L.push(`Lender: ${sc.senior.lender || 'Not identified'}`);
    L.push('Classification: senior secured debt');
    L.push(`LTC: ${pct(r.seniorLTC, 2)}`);
    if (sc.senior.rateType === 'fixed') L.push(`Rate: ${rate2(r.seniorRate)} fixed`);
    else {
      L.push(`Pricing: ${spreadText(sc.senior.rateType === 'prime' ? 'Prime' : 'SOFR', r.spread)}`);
      L.push(`Base: ${rate2(r.baseRate)}${sc.senior.useFloor ? ` (floored at ${rate2(sc.senior.floor)})` : ''}`);
      L.push(`All in rate: ${rate2(r.seniorRate)}`);
    }
  } else if (s.key === 'junior' || s.key === 'pref') {
    L.push(`Instrument: ${JUNIOR_TYPES[sc.junior.type]}`);
    L.push(s.key === 'junior' ? 'Classification: debt, inside combined debt LTC' : 'Classification: equity for leverage purposes, outside total debt');
    L.push(`Cost: ${rng(r.juniorRate, rate2)}`);
    L.push(`Current pay: ${pct(sc.junior.currentPay, 0)}`);
  } else if (s.key === 'gp') {
    L.push('Classification: sponsor (GP) common equity');
    L.push(`Recognized by the lender: ${money(ctx.sponsorCredited)}`);
    L.push(`Share of common equity: ${pct(r.gpShare)}`);
  } else if (s.key === 'lp') {
    L.push('Classification: LP common equity, the residual requirement');
    L.push(`Share of common equity: ${pct(r.lpShare)}`);
  } else if (s.key === 'gap') {
    L.push('Sources fall short of uses by this amount.');
  } else {
    const ck: OtherClass = s.key === 'othersrc' ? 'other' : s.key;
    L.push(`Class: ${OTHER_CLASSES[ck].label}`);
    L.push(`Treatment: ${OTHER_CLASSES[ck].note}`);
    if (ck === 'soft' || ck === 'tce') {
      const ln = ctx.otherLines.find(l => l.cls === ck && (l.label || OTHER_CLASSES[ck].label) === s.label);
      L.push(`${ck === 'soft' ? 'Rate' : 'Required return'}: ${ln && ln.rate !== null ? rate2(ln.rate) : 'not entered'}`);
    }
  }
  return L;
}

/** The name each band goes by in the legend. */
export const BAND_NAME: Record<Segment['key'], string> = {
  senior: 'Senior debt', junior: 'Junior debt', soft: 'Soft debt', pref: 'Preferred equity',
  grant: 'Grant or subsidy', othersrc: 'Other source', tce: 'Tax credit equity',
  gp: 'Sponsor (GP)', lp: 'LP equity', gap: 'Unfunded gap',
};
