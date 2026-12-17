'use client';
// Motion primitives for the institutional view. Transform, opacity and text only. Smooth ease out, never overshoot.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

export const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';
export const reducedNow = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => reducedNow());
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  return reduced;
}

const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);

/** A number that rolls to each new value. duration 0 or reduced motion sets it at once. */
/** Splits a formatted figure from its trailing unit: "$16.50MM" into "$16.50" and "MM", "10.4%" into "10.4" and "%". */
export function splitUnit(s: string): [string, string] {
  const m = /(MM|B|K|%)$/.exec(s);
  return m ? [s.slice(0, -m[1].length), m[1]] : [s, ''];
}

export function Roll({ value, fmt, duration = 400, className, style, unitClass }: {
  value: number; fmt: (v: number) => string; duration?: number; className?: string; style?: React.CSSProperties;
  /** Set the trailing unit (MM, K, B, %) in its own span with this class, e.g. to size it down. */
  unitClass?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const cur = useRef(value);
  const text = fmt(value);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const paint = (s: string) => {
      if (!unitClass) { el.textContent = s; return; }
      const [n, u] = splitUnit(s);
      (el.firstChild as HTMLElement).textContent = n;
      (el.lastChild as HTMLElement).textContent = u;
    };
    const from = cur.current, to = value;
    if (duration <= 0 || from === to || reducedNow() || !Number.isFinite(from) || !Number.isFinite(to)) {
      cur.current = to; paint(fmt(to)); return;
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const x = Math.min(1, (now - t0) / duration);
      const v = x >= 1 ? to : from + (to - from) * easeOut(x);
      cur.current = v;
      paint(fmt(v));
      if (x < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    // Printing never captures a number mid roll.
    const finish = () => { cancelAnimationFrame(raf); cur.current = to; paint(fmt(to)); };
    window.addEventListener('beforeprint', finish);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('beforeprint', finish); };
    // fmt changes identity every render; the formatted target text stands in for it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, duration, text, unitClass]);
  return unitClass
    ? <span ref={ref} className={className} style={style}><span /><span className={unitClass} /></span>
    : <span ref={ref} className={className} style={style} />;
}

/**
 * An absolutely positioned bar, left and width as fractions of its parent.
 * Changes animate with a FLIP transform over 400ms, so layout never animates in a loop.
 */
export function FlipBar({ left, width, className, style, children, enabled = true }: {
  left: number; width: number; className?: string; style?: React.CSSProperties; children?: React.ReactNode; enabled?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const prev = useRef<{ left: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const p = prev.current;
    prev.current = { left, width };
    if (!el || !p || !enabled || reducedNow() || width <= 0) return;
    // Layout width, not the on-screen box: inside a scaled stage the transform runs in unscaled pixels.
    const parentW = el.parentElement?.offsetWidth ?? 0;
    const dx = (p.left - left) * parentW;
    const sx = Math.max(0.001, p.width / width);
    if (Math.abs(dx) < 0.5 && Math.abs(sx - 1) < 0.002) return;
    el.style.transition = 'none';
    el.style.transformOrigin = 'left center';
    el.style.transform = `translateX(${dx}px) scaleX(${sx})`;
    void el.getBoundingClientRect();
    el.style.transition = `transform 400ms ${EASE_OUT}`;
    el.style.transform = '';
  }, [left, width, enabled]);
  return (
    <div ref={ref} className={className}
      style={{ position: 'absolute', top: 0, bottom: 0, left: `${left * 100}%`, width: `${width * 100}%`, ...style }}>
      {children}
    </div>
  );
}

/**
 * Gentle fade and short rise as a section enters view. A section already on screen at load is shown as is,
 * so everything above the fold is readable immediately.
 */
export function useReveal<T extends HTMLElement>(): [React.RefObject<T>, boolean] {
  const ref = useRef<T>(null);
  const [state, setState] = useState<'idle' | 'hidden' | 'shown'>('idle');
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (reducedNow() || r.top < window.innerHeight) { setState('shown'); return; }
    setState('hidden');
    const io = new IntersectionObserver(es => {
      if (es.some(e => e.isIntersecting)) { setState('shown'); io.disconnect(); }
    }, { rootMargin: '0px 0px -8% 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, state === 'hidden'];
}
