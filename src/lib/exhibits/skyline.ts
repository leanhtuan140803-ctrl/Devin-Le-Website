// Exhibit B's figures, computed by The Skyline's own engine from the inputs that page opens with. Lookups and sums only:
// no waterfall math lives here. The page starts its deal on today's date, and an IRR depends on the start date, so the
// homepage runs this again in the visitor's browser; both pages then quote the same figures on the same day.
import { DEFAULT_INPUTS, PERIODS_PER_YEAR, buildModel } from '../waterfall/model.ts';
import { sum } from '../waterfall/engine.ts';

export interface SkylineTier {
  name: string;
  /** What the tier pays up to: "to 6.5% IRR", or "above 12.0% IRR" for the last one. */
  role: string;
  /** Cash that flowed through the tier, and how it divided. */
  cash: number;
  investor: number;
  sponsor: number;
  /** The promote the sponsor earns in this tier, as a fraction. */
  promote: number;
}

export interface SkylineSide { equity: number; receives: number; multiple: number; irr: number | null }

export interface SkylineFigures {
  totalCash: number;
  totalEquity: number;
  investor: SkylineSide;
  sponsor: SkylineSide;
  /** Each hurdle as a fraction, and the year the investor cleared it, or null. */
  hurdles: { rate: number; year: number | null }[];
  tiers: SkylineTier[];
}

const rate = (v: number) => `${(v * 100).toFixed(1)}%`;

/** The page's opening case. `startDate` (YYYY-MM-DD) defaults to today, as on the page. */
export function skylineFigures(startDate?: string): SkylineFigures {
  const base = DEFAULT_INPUTS();
  const app = startDate ? { ...base, startDate } : base;
  const m = buildModel(app);
  const r = m.results;
  if (!r) throw new Error('The Skyline opening case did not run');
  const perYear = PERIODS_PER_YEAR[app.frequency], n = app.hurdles.length;
  return {
    totalCash: r.totals.lpDist + r.totals.gpDist,
    totalEquity: -(r.totals.lpContrib + r.totals.gpContrib),
    investor: { equity: -r.totals.lpContrib, receives: r.totals.lpDist, multiple: r.lpEMx, irr: r.lpIRR },
    sponsor: { equity: -r.totals.gpContrib, receives: r.totals.gpDist, multiple: r.gpEMx, irr: r.gpIRR },
    hurdles: app.hurdles.map((h, k) => {
      const at = m.zeroPeriods[k];
      return { rate: h, year: at === null || at === undefined ? null : Math.ceil(at / perYear) };
    }),
    tiers: r.tierLP.map((row, k) => {
      const investor = sum(row), sponsor = sum(r.tierGP[k]);
      return {
        name: `Tier ${k + 1}`,
        role: k < n ? `to ${rate(app.hurdles[k])} IRR` : `above ${rate(app.hurdles[n - 1])} IRR`,
        cash: investor + sponsor, investor, sponsor, promote: app.promotes[k] ?? 0,
      };
    }),
  };
}
