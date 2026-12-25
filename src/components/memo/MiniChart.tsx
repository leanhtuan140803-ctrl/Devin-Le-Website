'use client';
// Small sketch beside a paper in "Also on file": the regression's scatter and fit line, or the portfolio against its
// benchmark. Illustrations, not data: no axis values, hidden from screen readers. Ported from the original site's
// project cards in the memo's colors. It fades in when scrolled into view (opacity and transform only); with reduced
// motion it simply appears.
import { useEffect, useRef, useState } from 'react';
import s from './memo.module.css';

export type MiniChartKind = 'regression' | 'lines';

const NAVY = '#051e42';
const GOLD = '#b08a3e';
const GRAY = '#b7c0cb';

const delay = (ms: number) => ({ transitionDelay: `${ms}ms` });

function Regression() {
  const pts: [number, number][] = [
    [92, 86], [110, 92], [124, 78], [140, 84], [156, 70], [170, 77], [188, 62],
    [204, 68], [220, 52], [236, 60], [254, 45], [270, 50], [288, 36], [306, 42], [326, 28],
  ];
  return (
    <>
      <path d="M78 20 V100 H342" stroke={GRAY} strokeWidth="1" fill="none" />
      {pts.map(([x, y], i) => (
        <circle key={i} className={s.miniPop} cx={x} cy={y} r="4" fill={NAVY} fillOpacity="0.7" style={{ ...delay(i * 45), transformOrigin: `${x}px ${y}px` }} />
      ))}
      <line className={s.miniFade} x1="84" y1="93" x2="336" y2="27" stroke={GOLD} strokeWidth="2.5" strokeLinecap="round" style={delay(750)} />
    </>
  );
}

function Lines() {
  return (
    <>
      <line x1="78" x2="342" y1="100" y2="100" stroke={GRAY} strokeWidth="1" />
      <polyline className={s.miniFade} points="82,82 110,76 138,79 166,66 194,69 222,58 250,60 278,50 306,47 334,40"
        fill="none" stroke={GRAY} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={delay(0)} />
      <polyline className={s.miniFade} points="82,82 110,84 138,68 166,74 194,56 222,66 250,48 278,56 306,38 334,40"
        fill="none" stroke={GOLD} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={delay(300)} />
      <circle className={s.miniPop} cx="334" cy="40" r="5" fill={GOLD} style={{ ...delay(700), transformOrigin: '334px 40px' }} />
    </>
  );
}

export default function MiniChart({ kind }: { kind: MiniChartKind }) {
  const ref = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') { setOn(true); return; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setOn(true); io.disconnect(); } }, { threshold: 0.4 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className={`${s.mini} ${on ? s.miniOn : ''}`} aria-hidden="true">
      <svg viewBox="70 14 280 94" preserveAspectRatio="xMidYMid meet" fill="none">
        {kind === 'regression' ? <Regression /> : <Lines />}
      </svg>
    </div>
  );
}
