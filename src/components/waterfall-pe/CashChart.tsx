'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Model } from '@/lib/waterfall/model.ts';
import { fullMoney, headMoney, shortUTC } from './format';
import { yearOf } from './facts';
import css from './sky.module.css';

function niceStep(raw: number): number {
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

/** Cumulative net cash position of each partner: contributions down, distributions up. */
export function CashChart({ model, drawn }: { model: Model; drawn: boolean }) {
  const r = model.results!;
  const i = model.inputs;
  const boxRef = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(es => setW(Math.floor(es[0].contentRect.width)));
    ro.observe(el);
    setW(Math.floor(el.getBoundingClientRect().width));
    return () => ro.disconnect();
  }, []);
  const [hover, setHover] = useState<number | null>(null);

  const data = useMemo(() => {
    let last = Math.min(i.holdPeriod, i.cashFlows.length - 1);
    for (let t = i.cashFlows.length - 1; t > last; t--) if (r.lpNet[t] !== 0 || r.gpNet[t] !== 0) { last = t; break; }
    const lp: number[] = [], gp: number[] = [];
    let a = 0, b = 0;
    for (let t = 0; t <= last; t++) { a += r.lpNet[t]; b += r.gpNet[t]; lp.push(a); gp.push(b); }
    const lo = Math.min(0, ...lp, ...gp), hi = Math.max(0, ...lp, ...gp);
    const step = niceStep((hi - lo) / 4 || 1);
    const y0 = Math.floor(lo / step) * step, y1 = Math.ceil(hi / step) * step;
    const ticks: number[] = [];
    for (let v = y0; v <= y1 + step / 2; v += step) ticks.push(v);
    return { lp, gp, last, y0, y1, ticks };
  }, [r, i]);

  const H = 260, padL = 70, padR = 16, padT = 12, padB = 28;
  const iw = Math.max(10, w - padL - padR), ih = H - padT - padB;
  const t0 = i.dates[0].getTime(), t1 = i.dates[data.last].getTime() || t0 + 1;
  const X = (t: number) => padL + ((i.dates[t].getTime() - t0) / (t1 - t0 || 1)) * iw;
  const Y = (v: number) => padT + (1 - (v - data.y0) / (data.y1 - data.y0 || 1)) * ih;
  const path = (s: number[]) => s.map((v, t) => `${t ? 'L' : 'M'}${X(t).toFixed(1)},${Y(v).toFixed(1)}`).join('');
  const years: number[] = [];
  const p = i.periodsPerYear;
  const yStep = Math.max(1, Math.ceil(yearOf(data.last, p) / 8));
  for (let y = 0; y * p <= data.last; y += yStep) years.push(y * p);

  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - box.left;
    let best = 0, bd = Infinity;
    for (let t = 0; t <= data.last; t++) { const d = Math.abs(X(t) - x); if (d < bd) { bd = d; best = t; } }
    setHover(best);
  };

  return (
    <div ref={boxRef} className="relative">
      {w > 0 && (
        <svg width={w} height={H} role="img" aria-label="Cumulative net cash position for the LP and GP"
          onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
          {data.ticks.map(v => (
            <g key={v}>
              <line x1={padL} x2={w - padR} y1={Y(v)} y2={Y(v)} stroke={v === 0 ? 'var(--muted)' : 'var(--rule)'} strokeWidth={1} />
              <text x={padL - 8} y={Y(v) + 4} textAnchor="end" fontSize={11} fill="var(--muted)">{headMoney(v)}</text>
            </g>
          ))}
          {years.map(t => (
            <text key={t} x={X(t)} y={H - 8} textAnchor="middle" fontSize={11} fill="var(--muted)">Yr {yearOf(t, p)}</text>
          ))}
          <path d={path(data.lp)} fill="none" stroke="var(--lp)" strokeWidth={2} strokeLinejoin="round" />
          <path d={path(data.gp)} fill="none" stroke="var(--gp)" strokeWidth={2} strokeLinejoin="round" />
          {hover !== null && (
            <g pointerEvents="none">
              <line x1={X(hover)} x2={X(hover)} y1={padT} y2={padT + ih} stroke="var(--ink)" strokeWidth={0.75} opacity={0.6} />
              <circle cx={X(hover)} cy={Y(data.lp[hover])} r={3.5} fill="var(--surface)" stroke="var(--lp)" strokeWidth={1.5} />
              <circle cx={X(hover)} cy={Y(data.gp[hover])} r={3.5} fill="var(--surface)" stroke="var(--gp)" strokeWidth={1.5} />
            </g>
          )}
        </svg>
      )}
      {hover !== null && (
        <div className={css.tip} style={{ left: X(hover) + 12, top: 8, transform: X(hover) > w * 0.6 ? 'translateX(calc(-100% - 24px))' : undefined }}>
          <div className="mb-1 font-medium">Period {hover}, {shortUTC(i.dates[hover])}</div>
          <div className="flex justify-between gap-6"><span className="text-[var(--muted)]">LP cumulative net</span><span className="text-[var(--lp-ink)]">{fullMoney(data.lp[hover])}</span></div>
          <div className="flex justify-between gap-6"><span className="text-[var(--muted)]">GP cumulative net</span><span className="text-[var(--gp-ink)]">{fullMoney(data.gp[hover])}</span></div>
          <div className="flex justify-between gap-6"><span className="text-[var(--muted)]">Property cash this period</span><span>{fullMoney(i.cashFlows[hover])}</span></div>
        </div>
      )}
      <div className={css.chartCover} style={{ transform: drawn ? 'scaleX(0)' : 'scaleX(1)' }} aria-hidden />
      <div className="mt-2 flex gap-5 text-[12px] text-[var(--muted)]">
        <span className="inline-flex items-center gap-2"><span className="inline-block h-[2px] w-5" style={{ background: 'var(--lp)' }} />LP</span>
        <span className="inline-flex items-center gap-2"><span className="inline-block h-[2px] w-5" style={{ background: 'var(--gp)' }} />GP</span>
      </div>
    </div>
  );
}
