'use client';
import { useCallback, useRef, useState } from 'react';

/** Width of an element, kept current. A callback ref, so the observer is let go when React detaches the element (the
 * ref is called with null), not in an effect cleanup, which development's double mount would run while it stays. */
export function useWidth<T extends HTMLElement>(): [(el: T | null) => void, number] {
  const [w, setW] = useState(0);
  const ro = useRef<ResizeObserver | null>(null);
  const ref = useCallback((el: T | null) => {
    ro.current?.disconnect();
    ro.current = null;
    if (!el) return;
    setW(el.offsetWidth);
    ro.current = new ResizeObserver(es => { const x = Math.round(es[0].contentRect.width); if (x > 0) setW(x); });
    ro.current.observe(el);
  }, []);
  return [ref, w];
}
