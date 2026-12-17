// Runs the original exhibit's own JavaScript, so the tests compare the TypeScript engine with the exhibit's code
// rather than with numbers typed by hand. The exhibit file is read, never changed.
//
// Loaded into a sandbox: the exhibit's engine section as written (defaults through confirmations), plus its renderers
// for the tables whose figures are computed while drawing. A small stand-in for `document` records what they write.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const FILE = new URL('../../../../public/exhibits/capital-stack-model.html', import.meta.url);
const html = readFileSync(FILE, 'utf8');
const lines = html.slice(html.indexOf('<script>') + '<script>'.length, html.lastIndexOf('</script>')).split('\n');

function find(pred: (l: string) => boolean, what: string, from = 0): number {
  const i = lines.findIndex((l, k) => k >= from && pred(l));
  if (i < 0) throw new Error(`Exhibit changed: ${what} not found`);
  return i;
}

// Section 1 (defaults) through section 4 (confirmations), ending before the UI layer banner.
const start = find(l => l.startsWith('/* ---------- 1. DEFAULT ASSUMPTION SET'), 'the defaults section');
const ui = find(l => l.includes('UI LAYER'), 'the UI layer banner');
const engine = lines.slice(start, ui - 1).join('\n');

/** A top level function, from its first line to the closing brace at column 0 (or a one line function). */
function fn(name: string): string {
  const i = find(l => l.startsWith(`function ${name}(`), `function ${name}`);
  const first = lines[i];
  const open = (first.match(/{/g) ?? []).length, close = (first.match(/}/g) ?? []).length;
  if (open > 0 && open === close) return first;
  const j = find(l => l === '}', `the end of ${name}`, i + 1);
  return lines.slice(i, j + 1).join('\n');
}
function constBlock(name: string): string {
  const i = find(l => l.startsWith(`const ${name}={`), `const ${name}`);
  const j = find(l => l === '};', `the end of ${name}`, i);
  return lines.slice(i, j + 1).join('\n');
}

const RENDER = ['clone', 'migrate', 'trimNum', 'tipAttr', 'infoIcon', 'heatRampColor', 'heatRgbCss', 'heatInkOn', 'heatCell', 'heatKey',
  'applyPresetTo', 'renderMast', 'renderPresentClose', 'renderComparison', 'renderSensitivity', 'renderSOFRTable', 'renderMatrix'];

const source = [
  '"use strict";',
  engine,
  constBlock('T'),
  ...RENDER.map(fn),
  `({
    setState(s) { state = s; }, getState() { return state; },
    defaultState, scenarioA, scenarioB, blankSenior, buildContext, calcScenario, effectiveBase, seniorRateOf,
    juniorRatePair, avgOutstanding, parseList, validate, confirmations,
    fmtMoney, fmtPct, fmtRate, fmtBps, rng, esc, trimNum,
    PRESETS, JUNIOR_TYPES, DEBT_BY_DEFAULT, OTHER_CLASSES, SPONSOR_CLASSES,
    applyPresetTo, migrate, renderMast, renderPresentClose, renderComparison, renderSensitivity, renderSOFRTable, renderMatrix,
  })`,
].join('\n');

interface El { innerHTML: string; textContent: string; style: Record<string, string> }
const dom = new Map<string, El>();
const document = {
  getElementById(id: string): El {
    if (!dom.has(id)) dom.set(id, { innerHTML: '', textContent: '', style: {} });
    return dom.get(id)!;
  },
};

/* eslint-disable @typescript-eslint/no-explicit-any */
export const X: any = vm.runInContext(source, vm.createContext({ document }), { filename: 'capital-stack-model.html' });

/** Point the exhibit at a copy of a state, so neither side can change the other's. */
export function useState(s: unknown): void { X.setState(JSON.parse(JSON.stringify(s))); }

/** Run the exhibit on a state: context, results, checks and confirmations, as its computeAll does. */
export function runExhibit(s: unknown) {
  useState(s);
  const ctx = X.buildContext();
  const rs = X.getState().scenarios.map((sc: unknown) => X.calcScenario(sc, ctx));
  return { ctx, rs, flags: X.validate(rs, ctx) as { lvl: string; msg: string }[], confirms: X.confirmations(rs, ctx) as string[] };
}

/** Run one of the exhibit's renderers on a state and return what it wrote, by element id. */
export function render(s: unknown, name: string): Map<string, El> {
  useState(s);
  dom.clear();
  const ctx = X.buildContext();
  const rs = X.getState().scenarios.map((sc: unknown) => X.calcScenario(sc, ctx));
  X[name](ctx, rs, X.confirmations(rs, ctx));
  return new Map(dom);
}

/** Tables in rendered HTML as rows of cell text: tags stripped, entities decoded. */
export function tables(htmlText: string): string[][][] {
  const text = (h: string) => h.replace(/<[^>]*>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').trim();
  return htmlText.split('<table').slice(1).map(t => {
    const body = t.slice(0, t.indexOf('</table>'));
    return Array.from(body.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g), m => Array.from(m[1].matchAll(/<t[dh]([^>]*)>([\s\S]*?)<\/t[dh]>/g), c => text(c[2])));
  });
}

/** The class attribute of every body cell, row by row, for the lowest-cost marker. */
export function cellClasses(htmlText: string): string[][] {
  const body = htmlText.slice(htmlText.indexOf('<tbody>'));
  return Array.from(body.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g), m => Array.from(m[1].matchAll(/<td([^>]*)>/g), c => (/class="([^"]*)"/.exec(c[1])?.[1] ?? '')));
}

/** Notes under the tables, as plain text. */
export function notes(htmlText: string): string[] {
  return Array.from(htmlText.matchAll(/<div class="(?:boxnote|footnote)">([\s\S]*?)<\/div>/g), m => m[1].replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"'));
}
