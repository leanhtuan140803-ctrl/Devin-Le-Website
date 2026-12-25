'use client';
// Exhibit A as a plate: both structures to scale, their figures side by side, and the answer in the exhibit's own words.
// The engine computes every figure and the exhibit's own sentences compare them. The columns pour as the drawing does
// when half of the plate's drawing is on screen.
import { useMemo } from 'react';
import { computeAll } from '@/lib/capital-stack/engine.ts';
import { defaultState } from '@/lib/capital-stack/model.ts';
import { POUR } from '../capital-stack-cross/CrossSection';
import { ORDER, bandFill } from '../capital-stack-cross/layers';
import { BAND_NAME, money, pct, rate2, rng, shortName } from '../capital-stack-cross/text';
import { cashAnswer, interestAnswer, tipPlain } from '../capital-stack-cross/Trade';
import { tippingPoints } from '../capital-stack-cross/tipping';
import { EASE_OUT } from '../waterfall-pe/Motion';
import pe from '../waterfall-pe/pe.module.css';
import cap from '../capital-stack-cross/cross.module.css';
import s from './memo.module.css';
import { useHeld } from './useInView';
import { plainName } from './names';

export default function StackPlate() {
  const { state, ctx, rs, tip } = useMemo(() => {
    const st = defaultState();
    const { ctx: c, rs: list } = computeAll(st);
    return { state: st, ctx: c, rs: list, tip: tippingPoints(st, c, list).find(t => t.id === 'interest') ?? null };
  }, []);
  const [ref, hidden] = useHeld<HTMLDivElement>();
  const scale = Math.max(ctx.tdc, ...rs.map(x => x.stackScale), 1);
  const ceil = ctx.tdc > 0 ? (ctx.maxCombinedLTC * ctx.tdc) / scale : null;
  // Every kind of layer drawn, in stack order, for the key.
  const kinds = Array.from(new Set(rs.flatMap(r => r.segments.map(x => x.key)))).sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));

  return (
    <article className={s.plate} aria-labelledby="exhibit-a">
      <div className={s.plateHead}>
        <div>
          <p className={s.plateLabel}>Exhibit A</p>
          <h3 id="exhibit-a" className={s.plateTitle}>Capital stack comparison</h3>
        </div>
      </div>
      <p className={s.plateQ}>
        Two ways to finance the {state.project.units}-unit project: which needs less cash from investors, and which pays less interest?
      </p>

      <div className={s.plateBody}>
        <div className={`${pe.root} ${cap.root} ${s.exhibit}`}>
          <div ref={ref} className={s.twins} aria-hidden>
            {rs.map((r, i) => {
              let run = 0;
              return (
                <div key={r.id} className={s.twin}>
                  <div className={s.twinCol}>
                    {r.segments.map((x, k) => {
                      const b = run / scale;
                      run += x.amt;
                      return (
                        <span key={k} className={s.twinLayer} style={{
                          ...bandFill(x.key),
                          bottom: `${(b * 100).toFixed(3)}%`, height: `${((x.amt / scale) * 100).toFixed(3)}%`,
                          transform: hidden ? 'scaleY(0)' : 'none',
                          transition: hidden ? 'none' : `transform ${POUR.layer}ms ${EASE_OUT} ${POUR.first + i * POUR.stagger + k * POUR.stagger}ms`,
                        }} />
                      );
                    })}
                    {ceil !== null && (
                      <span className={s.twinCeil} style={{
                        bottom: `${(ceil * 100).toFixed(3)}%`, opacity: hidden ? 0 : 1,
                        transition: hidden ? 'none' : `opacity 500ms ease-out ${POUR.datum}ms`,
                      }} />
                    )}
                    <span className={s.twinGround} style={{
                      transform: hidden ? 'scaleX(0)' : 'none', transition: hidden ? 'none' : `transform 700ms ${EASE_OUT} ${POUR.ground}ms`,
                    }} />
                  </div>
                  <div className={s.twinName}>{shortName(r.name)}<br />{plainName(r.name)}</div>
                </div>
              );
            })}
          </div>
          <div className={s.twinKey} aria-hidden>
            {kinds.map(k => <span key={k}><i style={bandFill(k)} />{BAND_NAME[k]}</span>)}
            {ceil !== null && <span><i className={s.ceilKey} />Leverage ceiling, {pct(ctx.maxCombinedLTC)}</span>}
          </div>
        </div>

        <div>
          <table className={s.cmp}>
            <caption className={s.srOnly}>The two structures compared</caption>
            <thead>
              <tr>
                <th scope="col"><span className={s.srOnly}>Figure</span></th>
                {rs.map(r => <th key={r.id} scope="col"><span className={s.nowrap}>{shortName(r.name)}</span><span className={s.sub}>{plainName(r.name)}</span></th>)}
              </tr>
            </thead>
            <tbody>
              <tr><th scope="row">Senior loan, LTC</th>{rs.map(r => <td key={r.id}>{pct(r.seniorLTC)}</td>)}</tr>
              <tr><th scope="row">Junior capital, LTC</th>{rs.map(r => <td key={r.id}>{r.juniorOn ? pct(r.juniorLTC) : 'None'}</td>)}</tr>
              <tr><th scope="row">Junior rate</th>{rs.map(r => <td key={r.id}>{r.juniorOn ? rng(r.juniorRate, rate2) : 'None'}</td>)}</tr>
              <tr><th scope="row">Cash from investors</th>{rs.map(r => <td key={r.id} className={s.lpFig}>{money(r.lpRequired)}</td>)}</tr>
              <tr><th scope="row">Interest each year</th>{rs.map(r => <td key={r.id}>{r.annualDebtInterest ? rng(r.annualDebtInterest, money) : 'None'}</td>)}</tr>
            </tbody>
          </table>

          <div className={s.answer}>
            <p>{cashAnswer(rs)} {interestAnswer(rs)}</p>
            {tip && <p>{tipPlain(tip, rs, ctx)}</p>}
          </div>
          <div className={s.actions}>
            <a className={s.btn} href="/capital-stack-institutional">Open the model</a>
          </div>
        </div>
      </div>
    </article>
  );
}
