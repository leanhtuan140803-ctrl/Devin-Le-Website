'use client';
// Plain words for the lower sections. Each card asks one question a newcomer would ask of a financing, draws every
// structure's answer on one scale, then says it in a sentence. Bar lengths and figures are engine results; the words
// only compare them. Gold marks a tipping point or the lender's minimum, as it marks the leverage ceiling in the drawing.
import type { CSSProperties, ReactNode } from 'react';
import type { ScenarioResult, Segment } from '@/lib/capital-stack/engine.ts';
import cap from './cross.module.css';
import { money, shortName } from './text';

/** Plain names for the layers of a stack, for readers new to the terms. */
export const PLAIN: Record<Segment['key'], string> = {
  senior: 'Senior loan', junior: 'Junior loan', soft: 'Soft loans', pref: 'Preferred equity',
  grant: 'Grants', othersrc: 'Other sources', tce: 'Tax credit investors',
  gp: 'Developer', lp: 'Investors', gap: 'Not yet funded',
};

export const short = (r: ScenarioResult) => shortName(r.name);
/** Two dollar figures that read the same on screen. */
export const same = (a: number, b: number) => money(a) === money(b);
/** "Scenario A", "Scenario A and Scenario B", "Scenario A, Scenario B and Scenario C". */
export const names = (rs: ScenarioResult[]) => {
  const n = rs.map(short);
  return n.length < 2 ? n.join('') : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`;
};

export interface BarPart { key: string; v: number; style?: CSSProperties; className?: string; title?: string; flush?: boolean }

/**
 * One bar on a scale from zero to max: parts laid end to end with a hairline of page between them, gold ticks at
 * values, and a hatched overrun where a bar runs past a limit. A meter draws its whole scale as a pale track.
 */
export function QBar({ parts, max, ticks = [], over, meter = false, label }: {
  parts: BarPart[]; max: number; ticks?: { at: number; title?: string }[];
  over?: { from: number; to: number } | null; meter?: boolean; label: string;
}) {
  const at = (v: number) => `${(Math.max(0, Math.min(1, max > 0 ? v / max : 0)) * 100).toFixed(3)}%`;
  const shown = parts.filter(p => p.v > 0.5);
  let run = 0;
  return (
    <span className={`${cap.qTrack} ${meter ? cap.qMeter : ''}`} role="img" aria-label={label}>
      {shown.map((p, k) => {
        const left = run;
        run += p.v;
        return (
          <span key={p.key} className={`${cap.qSeg} ${p.className ?? ''}`} data-flush={p.flush || k === shown.length - 1 || undefined}
            style={{ ...p.style, left: at(left), width: at(p.v) }} title={p.title} />
        );
      })}
      {over && over.to - over.from > 0.5 && <span className={cap.qOver} style={{ left: at(over.from), width: at(over.to - over.from) }} />}
      {ticks.map((t, k) => <span key={k} className={cap.qTick} style={{ left: at(t.at) }} title={t.title} />)}
    </span>
  );
}

/** A structure's line in a card: its name and figure, its bar, and a note under the bar. */
export function QRow({ name, value, fig, raw, note, bad = false, onPick, children }: {
  name: string; value: ReactNode; fig?: string; raw?: number; note?: ReactNode; bad?: boolean;
  onPick?: () => void; children?: ReactNode;
}) {
  const body = (
    <>
      <span className={cap.qHead}>
        <span className={cap.qName}>{name}</span>
        <span className={cap.qVal} data-fig={fig} data-raw={raw}>{value}</span>
      </span>
      {children}
      {note && <span className={`${cap.qNote} ${bad ? cap.qBad : ''}`}>{note}</span>}
    </>
  );
  return onPick
    ? <button type="button" className={cap.qRow} onClick={onPick} title={`Show ${name} in the drawing`}>{body}</button>
    : <div className={cap.qRow}>{body}</div>;
}

/** A question, every structure's answer drawn on one scale, and the answer in a sentence. */
export function QCard({ q, term, legend, answer, ok, after, hidden = false, children }: {
  q: string; term: ReactNode; legend?: ReactNode; answer?: ReactNode; ok?: boolean; after?: ReactNode; hidden?: boolean; children: ReactNode;
}) {
  return (
    <div className={cap.qCard} data-hidden={hidden || undefined} aria-hidden={hidden || undefined}>
      <h3 className={cap.qQ}>{q}</h3>
      <p className={cap.qTerm}>{term}</p>
      <div className={cap.qRows}>{children}</div>
      {legend}
      {answer && (
        <p className={cap.qAnswer}>
          {ok !== undefined && <span className={`${cap.qMark} ${ok ? '' : cap.qBad}`} aria-hidden>{ok ? '✓' : '✕'}</span>}
          {answer}
        </p>
      )}
      {after}
    </div>
  );
}

/** A dimension line under the bars, from zero to a value on the same scale, labelled at its middle. */
export function QDim({ at, max, label }: { at: number; max: number; label: string }) {
  return (
    <div className={cap.qDim}>
      <span className={cap.qDimLine} style={{ width: `${(Math.max(0, Math.min(1, max > 0 ? at / max : 0)) * 100).toFixed(3)}%` }}>
        <span className={cap.qDimTxt}>{label}</span>
      </span>
    </div>
  );
}

export function QLegend({ items }: { items: { key: string; label: string; style?: CSSProperties; className?: string }[] }) {
  return (
    <ul className={cap.qLegend}>
      {items.map(x => <li key={x.key}><span className={`${cap.qSwatch} ${x.className ?? ''}`} style={x.style} aria-hidden />{x.label}</li>)}
    </ul>
  );
}

/** A tipping point in words, keyed by the gold tick it explains. */
export function QFlip({ id, children }: { id: string; children: ReactNode }) {
  return <p className={cap.qFlip} data-tip={id}>{children}</p>;
}
