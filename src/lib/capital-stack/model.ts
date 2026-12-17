// Capital stack model: the assumption set, its defaults and the fixed classifications.
// Ported from the original model (kept for tests in __tests__/reference-model.html), which stays the source of truth: every number, rule and
// default here matches the exhibit, and the tests compare against the exhibit's own code. Only display text differs,
// where the exhibit used dashes as punctuation.

export type Precision = 'm' | 'k' | 'whole';
export type JuniorType = 'none' | 'second' | 'mezz' | 'pref' | 'structured' | 'other';
export type OtherClass = 'soft' | 'grant' | 'other' | 'tce';
export type SponsorClass = 'cash' | 'noncash' | 'deferred' | 'thirdparty' | 'other';
export type RateType = 'sofr' | 'prime' | 'fixed';
export type Sizing = 'ltc' | 'amount';
export type RangeCase = 'range' | 'low' | 'mid' | 'high';
export type SponsorBasis = 'credited' | 'total';

export interface Meta { version: number; precision: Precision; showSOFR: boolean; mode: 'edit' | 'present' }

export interface Project {
  name: string; location: string; asOf: string;
  units: number;
  /** Total development cost: total uses. Every source is sized against it. */
  tdc: number;
  /** Informational only. */
  landBasis: number;
  /** Feeds interest carry and the unused fee. */
  constructionMonths: number;
  financingMonths: number;
  stabilizationMonths: number;
  exitAssumption: string;
}

export interface Market { sofr: number; prime: number; sofrLabel: string }

export interface Conv {
  /** Assumed maximum combined LTC: the leverage ceiling. */
  maxCombinedLTC: number;
  ltcBasis: 'tdc';
  /** Which sponsor dollars count toward the lender equity covenant. */
  sponsorBasis: SponsorBasis;
  sensMin: number; sensMax: number; sensStep: number;
  /** Junior cost cases in percent, as typed: "12, 14, 15.5, 17, 18". */
  jrSensList: string;
  /** Base rate cases in percent, as typed. */
  sofrList: string;
  /** Scenario ids the two sensitivity tables test. */
  sensScenA: string; sensScenB: string;
}

export interface SponsorLine { id: string; label: string; cls: SponsorClass; amount: number; credit: boolean }
export interface OtherSource { id: string; label: string; cls: OtherClass; amount: number; rate: number | null }

export interface Senior {
  lender: string; type: string; mode: Sizing; ltc: number; amount: number;
  rateType: RateType; spreadBps: number; fixedRate: number;
  useFloor: boolean; floor: number; useCap: boolean; cap: number;
  origBps: number; exitBps: number; extBps: number; unusedBps: number;
  legal: number; thirdParty: number; appraisal: number; engineering: number; closing: number;
  interestReserve: string;
}

export interface Junior {
  type: JuniorType; label: string; mode: Sizing; ltc: number; amount: number;
  /** On: inside total debt and blended debt cost. Off: preferred equity, outside both. */
  treatAsDebt: boolean;
  rateMode: 'single' | 'range'; rate: number; rateLo: number; rateHi: number; rangeCase: RangeCase;
  /** Disclosure only. Carry is charged on the full balance. */
  currentPay: number;
  origBps: number; exitBps: number; termMonths: number;
}

export interface Carry {
  on: boolean;
  /** Average outstanding balance as a share of the commitment. */
  avgOut: number;
  useSchedule: boolean;
  /** Outstanding balance by period in percent, as typed: "10,25,40". Its average replaces avgOut. */
  schedule: string;
}

export interface Scenario {
  id: string; name: string; tag: string;
  senior: Senior; junior: Junior; carry: Carry;
  /** Required returns. Blank (null) means not assumed: the weighted cost of capital is then withheld. */
  ret: { gp: number | null; lp: number | null };
  lpOverride: { on: boolean; amount: number };
}

export interface CapState {
  meta: Meta; project: Project; market: Market; conv: Conv;
  sponsor: SponsorLine[]; other: OtherSource[]; scenarios: Scenario[];
}

export function defaultState(): CapState {
  return {
    meta: { version: 1, precision: 'm', showSOFR: false, mode: 'edit' },
    project: {
      name: '316-Unit Affordable / Workforce Housing',
      location: 'Austin, TX',
      asOf: 'June 2026',
      units: 316,
      tdc: 73800000,
      landBasis: 0,
      constructionMonths: 24,
      financingMonths: 36,
      stabilizationMonths: 0,
      exitAssumption: 'Not modeled',
    },
    market: { sofr: 0.0355, prime: 0.0725, sofrLabel: 'SOFR held flat' },
    conv: {
      maxCombinedLTC: 0.85,
      ltcBasis: 'tdc',
      sponsorBasis: 'credited',
      sensMin: 0.70, sensMax: 0.85, sensStep: 0.05,
      jrSensList: '12, 14, 15.5, 17, 18',
      sofrList: '2.50, 3.00, 3.55, 4.00, 4.50, 5.00',
      sensScenA: 'A', sensScenB: 'B',
    },
    sponsor: [
      { id: 'sp1', label: 'Sponsor sources (GP), composition to be confirmed', cls: 'other', amount: 9760000, credit: true },
    ],
    other: [],
    scenarios: [scenarioA(), scenarioB()],
  };
}

export function blankSenior(): Senior {
  return {
    lender: '', type: 'Senior construction loan', mode: 'ltc', ltc: 0.65, amount: 47970000,
    rateType: 'sofr', spreadBps: 275, fixedRate: 0.0630, useFloor: false, floor: 0.0300,
    useCap: false, cap: 0.0500,
    origBps: 0, exitBps: 0, extBps: 0, unusedBps: 0,
    legal: 0, thirdParty: 0, appraisal: 0, engineering: 0, closing: 0,
    interestReserve: 'Not modeled',
  };
}

export function scenarioA(): Scenario {
  return {
    id: 'A', name: 'Scenario A: Debt fund', tag: 'Single-lender',
    senior: { ...blankSenior(), lender: 'Debt fund', mode: 'ltc', ltc: 0.80, amount: 59040000, spreadBps: 525 },
    junior: {
      type: 'none', label: '', mode: 'ltc', ltc: 0.20, amount: 14760000, treatAsDebt: true,
      rateMode: 'single', rate: 0.1400, rateLo: 0.1400, rateHi: 0.1700, rangeCase: 'range',
      currentPay: 1.00, origBps: 0, exitBps: 0, termMonths: 36,
    },
    carry: { on: false, avgOut: 0.60, useSchedule: false, schedule: '10,25,40,55,70,85,95,100' },
    ret: { gp: null, lp: null },
    lpOverride: { on: false, amount: 0 },
  };
}

export function scenarioB(): Scenario {
  return {
    id: 'B', name: 'Scenario B: Bank + junior capital', tag: 'Two-tranche',
    senior: { ...blankSenior(), lender: 'Commercial bank', mode: 'ltc', ltc: 0.65, amount: 47970000, spreadBps: 275 },
    junior: {
      type: 'other', label: 'Junior capital, structure to be confirmed', mode: 'ltc', ltc: 0.20, amount: 14760000,
      treatAsDebt: true, rateMode: 'range', rate: 0.1400, rateLo: 0.1400, rateHi: 0.1700, rangeCase: 'range',
      currentPay: 1.00, origBps: 0, exitBps: 0, termMonths: 36,
    },
    carry: { on: false, avgOut: 0.60, useSchedule: false, schedule: '10,25,40,55,70,85,95,100' },
    ret: { gp: null, lp: null },
    lpOverride: { on: false, amount: 0 },
  };
}

export const JUNIOR_TYPES: Record<JuniorType, string> = {
  none: 'None',
  second: 'Second-lien debt',
  mezz: 'Mezzanine debt',
  pref: 'Preferred equity',
  structured: 'Structured equity',
  other: 'Other, structure to be confirmed',
};

/** Whether each junior instrument starts out inside total debt. Choosing an instrument resets the toggle to this. */
export const DEBT_BY_DEFAULT: Record<JuniorType, boolean> = { second: true, mezz: true, other: true, pref: false, structured: false, none: false };

/**
 * Other project sources by class: treatment in leverage, in the cost of capital (rate, zero or none) and stack
 * priority (lower order is more senior).
 */
export const OTHER_CLASSES: Record<OtherClass, { label: string; debt: boolean; wacc: 'rate' | 'zero' | 'none'; order: number; note: string }> = {
  soft: { label: 'Soft / subordinate debt', debt: true, wacc: 'rate', order: 3, note: 'Repayable, so it sits inside total debt and combined debt LTC' },
  grant: { label: 'Subsidy or grant', debt: false, wacc: 'zero', order: 5, note: 'Not repayable, so it sits outside total debt at 0% cost' },
  other: { label: 'Other', debt: false, wacc: 'none', order: 6, note: 'Treatment not determined, so it is left out of the cost of capital' },
  tce: { label: 'Tax-credit equity', debt: false, wacc: 'rate', order: 7, note: 'Inside common equity and outside total debt' },
};

export const SPONSOR_CLASSES: Record<SponsorClass, string> = {
  cash: 'Cash', noncash: 'Non-cash', deferred: 'Deferred cost', thirdparty: 'Third-party contribution', other: 'Other',
};

export type PresetKey = 'debtfund' | 'bank' | 'mezz' | 'pref';
export interface Preset { label: string; senior: Partial<Senior>; junior: Partial<Junior>; tag: string }

export const PRESETS: Record<PresetKey, Preset> = {
  debtfund: {
    label: 'Debt fund, single lender',
    senior: { lender: 'Debt fund', type: 'Senior construction loan', mode: 'ltc', ltc: 0.80, rateType: 'sofr', spreadBps: 525, origBps: 100, exitBps: 50 },
    junior: { type: 'none' }, tag: 'Single-lender',
  },
  bank: {
    label: 'Conventional bank',
    senior: { lender: 'Commercial bank', type: 'Senior construction loan', mode: 'ltc', ltc: 0.60, rateType: 'sofr', spreadBps: 250, origBps: 75, exitBps: 0 },
    junior: { type: 'none' }, tag: 'Single-lender',
  },
  mezz: {
    label: 'Bank + mezzanine debt',
    senior: { lender: 'Commercial bank', type: 'Senior construction loan', mode: 'ltc', ltc: 0.65, rateType: 'sofr', spreadBps: 275, origBps: 75, exitBps: 0 },
    junior: { type: 'mezz', label: 'Mezzanine debt', mode: 'ltc', ltc: 0.20, rateMode: 'single', rate: 0.1400, treatAsDebt: true, origBps: 200 },
    tag: 'Two-tranche',
  },
  pref: {
    label: 'Bank + preferred equity',
    senior: { lender: 'Commercial bank', type: 'Senior construction loan', mode: 'ltc', ltc: 0.65, rateType: 'sofr', spreadBps: 275, origBps: 75, exitBps: 0 },
    junior: { type: 'pref', label: 'Preferred equity', mode: 'ltc', ltc: 0.20, rateMode: 'single', rate: 0.1300, treatAsDebt: false, currentPay: 0.50 },
    tag: 'Two-tranche',
  },
};
