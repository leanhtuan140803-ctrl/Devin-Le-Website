'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { reducedNow } from '../waterfall-pe/Motion';

const useLayout = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/**
 * Holds a drawing until enough of it is on screen to be watched: true while it waits. A drawing already on screen when
 * the page opens, reduced motion and printing all show it at once, and so does the page without scripts.
 */
export function useHeld<T extends HTMLElement>(share = 0.5): [React.RefObject<T>, boolean] {
  const ref = useRef<T>(null);
  const [held, setHeld] = useState(false);
  useLayout(() => {
    const el = ref.current;
    if (!el || reducedNow() || typeof IntersectionObserver === 'undefined') return;
    if (el.getBoundingClientRect().top < window.innerHeight) return;
    setHeld(true);
    const show = () => { setHeld(false); io.disconnect(); };
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) show(); }, { threshold: share });
    io.observe(el);
    window.addEventListener('beforeprint', show);
    return () => { io.disconnect(); window.removeEventListener('beforeprint', show); };
  }, [share]);
  return [ref, held];
}
