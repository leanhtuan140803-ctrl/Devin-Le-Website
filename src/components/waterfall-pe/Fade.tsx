'use client';
// A figure that changes by crossfade, never by counting, the same rule as the capital stack: the old engine figure
// fades out as the new one fades in, so no number the engine did not produce is ever on screen. While the sale price
// is dragged (instant) the figure changes at once, so it keeps up with the pointer.
import { useEffect, useRef, useState } from 'react';
import { reducedNow, splitUnit } from './Motion';
import css from './sky.module.css';

export function Fade({ text, instant, unitClass, className, style }: {
  text: string; instant?: boolean;
  /** Set the trailing unit (MM, K, B, %) in its own span with this class, e.g. to size it down. */
  unitClass?: string;
  className?: string; style?: React.CSSProperties;
}) {
  const [shown, setShown] = useState<{ cur: string; old: string | null; n: number }>({ cur: text, old: null, n: 0 });
  const timer = useRef(0);
  useEffect(() => {
    if (text === shown.cur) return;
    clearTimeout(timer.current);
    if (instant || reducedNow()) { setShown(s => ({ cur: text, old: null, n: s.n + 1 })); return; }
    setShown(s => ({ cur: text, old: s.cur, n: s.n + 1 }));
    timer.current = window.setTimeout(() => setShown(s => ({ ...s, old: null })), 420);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const body = (s: string) => {
    if (!unitClass) return s;
    const [n, u] = splitUnit(s);
    return <>{n}{u && <span className={unitClass}>{u}</span>}</>;
  };
  return (
    <span className={`${css.swap} ${className ?? ''}`} style={style}>
      <span key={shown.n} className={shown.old !== null ? css.swapIn : undefined}>{body(shown.cur)}</span>
      {shown.old !== null && <span key={`o${shown.n}`} className={css.swapOut} aria-hidden>{body(shown.old)}</span>}
    </span>
  );
}
