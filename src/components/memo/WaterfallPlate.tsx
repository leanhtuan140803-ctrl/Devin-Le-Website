'use client';
// Exhibit B as a plate: the cash of the case The Skyline opens with through each tier, to scale, split between investor
// and sponsor, and what each side receives. The figures come from that page's own engine. Once half the drawing is on
// screen the cash runs through it in the order it is paid: tier by tier, the investor's share and then the sponsor's.
import { useEffect, useState } from 'react';
import type { SkylineFigures } from '@/lib/exhibits/skyline.ts';
import { money, pct } from '../capital-stack-cross/text';
import { mult } from '../waterfall-pe/format';
import { EASE_OUT } from '../waterfall-pe/Motion';
import { useHeld } from './useInView';
import s from './memo.module.css';

const irr = (v: number | null) => (v === null ? 'n/a' : pct(v));
/** "8.0%", "6.5% and 8.0%", "6.5%, 8.0% and 12.0%" */
const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/** Each tier starts as the one before it finishes: the investor's share, then the sponsor's. */
const RUN = { tier: 380, investor: 420, sponsor: 240, spAfter: 260 };

/** Which hurdles are cleared and when, and the first one that is not. */
function hurdleSentence(f: SkylineFigures): string {
  const years = Array.from(new Set(f.hurdles.flatMap(h => (h.year === null ? [] : [h.year]))));
  const out = years.map(y => {
    const at = f.hurdles.filter(h => h.year === y).map(h => pct(h.rate));
    return `The ${list(at)} ${at.length > 1 ? 'hurdles are' : 'hurdle is'} cleared in year ${y}.`;
  });
  const miss = f.hurdles.findIndex(h => h.year === null);
  if (miss >= 0) {
    const next = f.tiers[miss + 1];
    out.push(`The ${pct(f.hurdles[miss].rate)} hurdle is not${next && next.cash === 0 ? `, so no cash reaches ${next.name}` : ''}.`);
  }
  return out.join(' ');
}

export default function WaterfallPlate({ f: built }: { f: SkylineFigures }) {
  // The Skyline starts its deal today, and an IRR moves a little with the start date. The page is built once, so its
  // figures are run again here for today; the engine loads after the page and nothing else waits for it.
  const [f, setF] = useState(built);
  useEffect(() => {
    let gone = false;
    import('@/lib/exhibits/skyline.ts').then(m => { if (!gone) setF(m.skylineFigures()); }, () => {});
    return () => { gone = true; };
  }, []);

  const [ref, held] = useHeld<HTMLDivElement>();
  const total = f.totalCash > 0 ? f.totalCash : 1;
  const sp = f.sponsor, inv = f.investor;
  const paid = f.tiers.filter(t => t.cash > 0 && t.promote > 0).map(t => t.name.replace(/^Tier /, ''));
  const grow = (ms: number, at: number): React.CSSProperties => ({
    transform: held ? 'scaleX(0)' : 'none', transition: held ? 'none' : `transform ${ms}ms ${EASE_OUT} ${at}ms`,
  });
  const fade = (at: number): React.CSSProperties => ({
    opacity: held ? 0 : 1, transition: held ? 'none' : `opacity 320ms ease-out ${at}ms`,
  });

  return (
    <article className={s.plate} aria-labelledby="exhibit-b">
      <div className={s.plateHead}>
        <div>
          <p className={s.plateLabel}>Exhibit B</p>
          <h3 id="exhibit-b" className={s.plateTitle}>Equity distribution waterfall</h3>
        </div>
      </div>
      <p className={s.plateQ}>
        How cash from a joint venture is divided between the sponsor and its investor as each return hurdle is cleared, shown on a sample deal.
      </p>

      <div className={s.plateBody}>
        <div>
          <div ref={ref} className={s.tiers} data-held={held || undefined}>
            {f.tiers.map((t, i) => {
              const at = i * RUN.tier;
              return (
                <div key={t.name}>
                  <div className={s.tierHead}>
                    <span><b>{t.name}</b> <span className={s.tierRole}>{t.role}</span></span>
                    <span className={s.tnum} style={fade(at + 120)}>{t.cash > 0 ? money(t.cash) : 'Not reached'}</span>
                  </div>
                  <div className={s.tierTrack} aria-hidden>
                    {t.cash > 0 ? (
                      <span className={s.tierBar} style={{ width: `${((t.cash / total) * 100).toFixed(3)}%` }}>
                        <span className={s.tierInv} style={{ width: `${((t.investor / t.cash) * 100).toFixed(3)}%`, ...grow(RUN.investor, at) }} />
                        <span className={s.tierSp} style={{ width: `${((t.sponsor / t.cash) * 100).toFixed(3)}%`, ...grow(RUN.sponsor, at + RUN.spAfter) }} />
                      </span>
                    ) : <span className={s.tierNone} style={fade(at + 120)} />}
                  </div>
                  {t.cash > 0 && <div className={s.tierSplit} style={fade(at + 200)}>Investor {money(t.investor)}, sponsor {money(t.sponsor)}</div>}
                </div>
              );
            })}
            <div className={s.legend} aria-hidden>
              <span><i className={s.tierInv} />Investor (LP)</span>
              <span><i className={s.tierSp} />Sponsor (GP)</span>
            </div>
          </div>
        </div>

        <div>
          <table className={s.cmp}>
            <caption className={s.srOnly}>What each side puts in and receives</caption>
            <thead>
              <tr>
                <th scope="col"><span className={s.srOnly}>Figure</span></th>
                <th scope="col">Investor (LP)</th>
                <th scope="col">Sponsor (GP)</th>
              </tr>
            </thead>
            <tbody>
              <tr><th scope="row">Puts in</th><td>{money(inv.equity)}</td><td>{money(sp.equity)}</td></tr>
              <tr><th scope="row">Receives</th><td className={s.lpFig}>{money(inv.receives)}</td><td>{money(sp.receives)}</td></tr>
              <tr><th scope="row">Equity multiple</th><td>{mult(inv.multiple)}</td><td>{mult(sp.multiple)}</td></tr>
              <tr><th scope="row">IRR</th><td data-fig="lp-irr">{irr(inv.irr)}</td><td data-fig="gp-irr">{irr(sp.irr)}</td></tr>
            </tbody>
          </table>

          <div className={s.answer}>
            <p>{hurdleSentence(f)}</p>
            {f.totalEquity > 0 && f.totalCash > 0 && (
              <p>
                The sponsor puts in {pct(sp.equity / f.totalEquity)} of the equity and receives {pct(sp.receives / f.totalCash)} of
                the cash{paid.length ? `; the difference is its promote in ${paid.length > 1 ? 'Tiers' : 'Tier'} ${list(paid)}` : ''}.
              </p>
            )}
          </div>
          <div className={s.actions}>
            <a className={s.btn} href="/waterfall-institutional">Open the model</a>
          </div>
        </div>
      </div>
    </article>
  );
}
