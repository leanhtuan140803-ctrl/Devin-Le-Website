'use client';
// The letterhead's links, with a gold rule under the section being read. The rule is one element that slides from link
// to link (transform and opacity only); with reduced motion it moves at once.
import { useEffect, useRef, useState } from 'react';
import { CV_PATH } from '@/data/profile';
import s from './memo.module.css';

const LINKS = [
  { id: 'about', label: 'About' },
  { id: 'exhibits', label: 'Exhibits' },
  { id: 'record', label: 'Track record' },
  { id: 'contact', label: 'Contact' },
];

export default function Nav() {
  const nav = useRef<HTMLElement>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [mark, setMark] = useState<{ x: number; y: number; w: number } | null>(null);

  // The section being read is the last one whose top has passed a line in the upper part of the screen. At the foot of
  // the page it is the last section, which may be too short to reach that line.
  useEffect(() => {
    let raf = 0;
    const read = () => {
      raf = 0;
      const line = window.innerHeight * 0.4;
      const atEnd = window.scrollY > 0 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      let id = LINKS[0].id;
      for (const l of LINKS) {
        const el = document.getElementById(l.id);
        if (el && el.getBoundingClientRect().top <= line) id = l.id;
      }
      setCurrent(atEnd ? LINKS[LINKS.length - 1].id : id);
    };
    const ask = () => { if (!raf) raf = requestAnimationFrame(read); };
    read();
    window.addEventListener('scroll', ask, { passive: true });
    window.addEventListener('resize', ask);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('scroll', ask); window.removeEventListener('resize', ask); };
  }, []);

  // Where the rule sits, measured again when the links reflow or the typeface arrives.
  useEffect(() => {
    const el = nav.current;
    if (!el || !current) return;
    const place = () => {
      const a = el.querySelector<HTMLElement>(`a[href="#${current}"]`);
      if (a) setMark({ x: a.offsetLeft, y: a.offsetTop + a.offsetHeight + 1, w: a.offsetWidth });
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el);
    el.querySelectorAll('a').forEach(a => ro.observe(a));
    return () => ro.disconnect();
  }, [current]);

  return (
    <nav ref={nav} aria-label="Sections" className={s.nav}>
      {LINKS.map(l => (
        <a key={l.id} href={`#${l.id}`} aria-current={l.id === current ? 'location' : undefined}>{l.label}</a>
      ))}
      <a href={CV_PATH}>Résumé</a>
      {mark && <span className={s.navMark} style={{ transform: `translate(${mark.x}px, ${mark.y}px) scaleX(${mark.w / 100})` }} aria-hidden />}
    </nav>
  );
}
