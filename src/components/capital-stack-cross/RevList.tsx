'use client';
// The revision list: every settled change to the model, numbered as revisions are on a drawing. Any revision can be
// shown again (the drawing rebuilds to it), any two can be drawn side by side, and the list prints on its own.
import { useMemo, useState } from 'react';
import { computeAll } from '@/lib/capital-stack/engine.ts';
import pe from '../waterfall-pe/pe.module.css';
import cap from './cross.module.css';
import { LiveCtx, NO_LIVE } from './live';
import { Multiples, TWIN_MIN, Twin, twinGeo } from './Pair';
import type { Rev } from './revisions';
import { clock } from './revisions';
import { money, pct, shortName } from './text';

export function RevPanel({ revs, pos, focusId, width, onGo, onPrint }: {
  revs: Rev[]; pos: number; focusId: string; width: number; onGo: (n: number) => void; onPrint: () => void;
}) {
  const [pick, setPick] = useState<number[]>([]);
  const toggle = (n: number) => setPick(p => (p.includes(n) ? p.filter(x => x !== n) : [...p, n].slice(-2)));
  const key = pick.length === 2 ? [...pick].sort((a, b) => a - b).join(',') : '';
  const cmp = useMemo(() => {
    if (!key) return null;
    const [x, y] = key.split(',').map(n => revs[Number(n)]);
    const A = computeAll(x.state), B = computeAll(y.state);
    const ra = A.rs.find(r => r.id === focusId) ?? A.rs[0], rb = B.rs.find(r => r.id === focusId) ?? B.rs[0];
    if (!ra || !rb) return null;
    const diff: string[] = [];
    if (money(A.ctx.tdc) !== money(B.ctx.tdc)) diff.push(`total development cost was ${money(A.ctx.tdc)} at Rev ${x.n}`);
    if (pct(A.ctx.maxCombinedLTC) !== pct(B.ctx.maxCombinedLTC)) diff.push(`the ceiling was ${pct(A.ctx.maxCombinedLTC)} at Rev ${x.n}`);
    return {
      x, y, ctx: B.ctx, diff, name: shortName(rb.name),
      rs: [
        { ...ra, id: `${ra.id}@${x.n}`, name: `Rev ${x.n}: ${shortName(ra.name)}` },
        { ...rb, id: `${rb.id}@${y.n}`, name: `Rev ${y.n}: ${shortName(rb.name)}` },
      ],
    };
  }, [key, revs, focusId]);

  return (
    <div className={`${cap.revPanel} noPrint mt-4`}>
      <div className="overflow-x-auto">
        <table className={`${pe.table} ${cap.revTable}`}>
          <caption className="sr-only">Revisions, newest first</caption>
          <thead><tr><th>Revision</th><th>Time</th><th>What changed</th><th>Edited from</th><th>Compare</th></tr></thead>
          <tbody>
            {revs.slice().reverse().map(r => (
              <tr key={r.n} data-current={r.n === pos || undefined}>
                <td>
                  <button className={cap.revGo} onClick={() => onGo(r.n)} aria-current={r.n === pos || undefined}
                    title={r.n === pos ? 'The revision on the drawing' : `Rebuild the drawing to Rev ${r.n}`}>Rev {r.n}</button>
                </td>
                <td>{clock(r.at)}</td>
                <td>{r.label}</td>
                <td>{r.from === null ? '' : `Rev ${r.from}`}</td>
                <td><input type="checkbox" className={cap.revPick} checked={pick.includes(r.n)} onChange={() => toggle(r.n)} aria-label={`Compare Rev ${r.n}`} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <span className="min-w-0 flex-1 text-[12.5px] text-[var(--muted)]">
          {cmp ? `${cmp.name} at Rev ${cmp.x.n} and at Rev ${cmp.y.n}, drawn to one scale.${cmp.diff.length ? ` Drawn against Rev ${cmp.y.n}'s inputs: ${cmp.diff.join(', and ')}.` : ''}`
            : 'Tick two revisions to draw them side by side.'}
        </span>
        <button className={pe.btnGhost} onClick={onPrint}>Print revisions</button>
      </div>
      {cmp && (
        <LiveCtx.Provider value={NO_LIVE}>
          <div className="mt-5">
            {width >= TWIN_MIN
              ? <Twin rs={cmp.rs} ctx={cmp.ctx} phase="done" geo={twinGeo(width)} />
              : <Multiples rs={cmp.rs} ctx={cmp.ctx} phase="done" w={width} h={width < 640 ? 180 : 220} />}
          </div>
        </LiveCtx.Provider>
      )}
    </div>
  );
}

/** The revision list as printed: Print revisions shows only this. */
export function RevPrint({ revs, name }: { revs: Rev[]; name: string }) {
  return (
    <div className={cap.revPrint}>
      <div className={pe.label}>Revisions</div>
      <div className={`${pe.serif} mt-1 text-[22px] leading-tight`}>{name}</div>
      <table className={`${pe.table} mt-4`}>
        <thead><tr><th>Revision</th><th>Time</th><th>What changed</th><th>Edited from</th></tr></thead>
        <tbody>
          {revs.map(r => (
            <tr key={r.n}><td>Rev {r.n}</td><td>{clock(r.at)}</td><td>{r.label}</td><td>{r.from === null ? '' : `Rev ${r.from}`}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
