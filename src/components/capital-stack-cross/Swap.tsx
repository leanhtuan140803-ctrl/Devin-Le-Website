'use client';
// A figure that changes by crossfade, never by counting: the old engine figure fades out as the new one fades in,
// so no number that the engine did not produce is ever on screen. While a layer is dragged the figure changes at once,
// so it keeps up with the pointer.
import { useEffect, useRef, useState } from 'react';
import { reducedNow } from '../waterfall-pe/Motion';
import cap from './cross.module.css';
import { useLive } from './live';

export function Swap({ text, className, style }: { text: string; className?: string; style?: React.CSSProperties }) {
  const [shown, setShown] = useState<{ cur: string; old: string | null; n: number }>({ cur: text, old: null, n: 0 });
  const timer = useRef(0);
  const instant = useLive().instant;
  useEffect(() => {
    if (text === shown.cur) return;
    if (instant) { clearTimeout(timer.current); setShown(s => ({ cur: text, old: null, n: s.n })); return; }
    if (reducedNow()) { setShown(s => ({ cur: text, old: null, n: s.n + 1 })); return; }
    setShown(s => ({ cur: text, old: s.cur, n: s.n + 1 }));
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setShown(s => ({ ...s, old: null })), 420);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <span className={`${cap.swap} ${className ?? ''}`} style={style}>
      <span key={shown.n} className={shown.old !== null ? cap.swapIn : undefined}>{shown.cur}</span>
      {shown.old !== null && <span key={`o${shown.n}`} className={cap.swapOut} aria-hidden>{shown.old}</span>}
    </span>
  );
}
