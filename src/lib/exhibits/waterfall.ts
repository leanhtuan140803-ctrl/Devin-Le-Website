// Exhibit B's figures, computed by the exhibit's own code. The homepage reads the published waterfall page, takes its
// engine, its tier names, its base case and the function that turns the base case into the engine's inputs, and runs
// them exactly as the page does on load. No figure is copied by hand, so the homepage cannot disagree with the exhibit.
// Server only: it reads the file when the page is built.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

export const WATERFALL_FILE = path.join(process.cwd(), 'public', 'exhibits', 'equity-distribution-waterfall.html');

export interface WaterfallTier {
  name: string;
  role: string;
  /** Cash that flowed through the tier, and how it divided. */
  cash: number;
  investor: number;
  sponsor: number;
  /** The incentive the sponsor takes off the top in this tier, as a fraction. */
  incentive: number;
}

export interface WaterfallSide { equity: number; receives: number; multiple: number | null; irr: number | null }

export interface WaterfallFigures {
  totalCash: number;
  years: number;
  totalEquity: number;
  investor: WaterfallSide;
  sponsor: WaterfallSide;
  /** Each threshold as a fraction, and the year it was reached, or null. */
  thresholds: { rate: number; reached: number | null }[];
  tiers: WaterfallTier[];
}

/** The source between a start marker and the first end marker after it, both included. */
function slice(src: string, start: string, end: string): string {
  const a = src.indexOf(start);
  if (a < 0) throw new Error(`Waterfall exhibit changed: "${start}" not found`);
  const b = src.indexOf(end, a);
  if (b < 0) throw new Error(`Waterfall exhibit changed: the end of "${start}" not found`);
  return src.slice(a, b + end.length);
}

/** The exhibit's base case run through the exhibit's engine. */
export function waterfallFigures(file: string = WATERFALL_FILE): WaterfallFigures {
  const html = readFileSync(file, 'utf8');
  const code = [
    slice(html, 'var Engine = (function(){', '\n})();'),
    slice(html, 'var TIERS = [', '];'),
    slice(html, 'var BASE = {', '};'),
    'var state = Object.assign({}, BASE);',
    slice(html, 'function assumptions(){', '\n}'),
    'var R = Engine.run(assumptions());',
  ].join('\n');
  const box: Record<string, unknown> = {};
  vm.createContext(box);
  vm.runInContext(code, box, { filename: 'equity-distribution-waterfall.html', timeout: 2000 });
  // Copied out of the sandbox as plain data.
  const R = JSON.parse(JSON.stringify(box.R)) as {
    totalCash: number; years: number; totalEquity: number; gpEquity: number; lpEquity: number;
    gpTotal: number; lpTotal: number; gpMult: number | null; lpMult: number | null; gpIrr: number | null; lpIrr: number | null;
    hurdles: number[]; reached: (number | null)[]; promotes: number[];
    tierCash: number[]; lpByTier: number[]; gpByTier: number[];
  };
  const tiers = JSON.parse(JSON.stringify(box.TIERS)) as { name: string; role: string }[];
  return {
    totalCash: R.totalCash,
    years: R.years,
    totalEquity: R.totalEquity,
    investor: { equity: R.lpEquity, receives: R.lpTotal, multiple: R.lpMult, irr: R.lpIrr },
    sponsor: { equity: R.gpEquity, receives: R.gpTotal, multiple: R.gpMult, irr: R.gpIrr },
    thresholds: R.hurdles.map((rate, i) => ({ rate, reached: R.reached[i] ?? null })),
    tiers: R.tierCash.map((cash, i) => ({
      name: tiers[i]?.name ?? `Tier ${i + 1}`,
      role: tiers[i]?.role ?? '',
      cash,
      investor: R.lpByTier[i],
      sponsor: R.gpByTier[i],
      incentive: R.promotes[i] ?? 0,
    })),
  };
}
