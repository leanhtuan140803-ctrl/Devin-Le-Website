'use client';

import { useEffect, useState } from 'react';

interface CountUpProps {
  /** Final number as text, e.g. "3.82" or "316". Decimals are kept as written. */
  value: string;
  /** Flip to true to play the count once. */
  start: boolean;
  durationMs?: number;
  /** Text shown before and after the number, e.g. "$" and "M". */
  prefix?: string;
  suffix?: string;
}

/** Counts from 0 up to `value` once. Shows the final value without JS or with reduced motion. */
export default function CountUp({ value, start, durationMs = 1400, prefix = '', suffix = '' }: CountUpProps) {
  const target = parseFloat(value);
  const decimals = (value.split('.')[1] || '').length;
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    if (!start || Number.isNaN(target)) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let frame = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / durationMs);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay((target * eased).toFixed(decimals));
      if (p < 1) frame = requestAnimationFrame(tick);
      else setDisplay(value);
    };
    setDisplay((0).toFixed(decimals));
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [start, target, decimals, durationMs, value]);

  return (
    <span className="tabular-nums" aria-label={`${prefix}${value}${suffix}`}>
      {prefix}
      {display}
      {suffix}
    </span>
  );
}
