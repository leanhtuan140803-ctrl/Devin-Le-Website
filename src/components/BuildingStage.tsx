'use client';

import { useEffect, useRef } from 'react';
import type { TowerLevel } from '@/lib/towerScene';

/**
 * The building behind the page from Education down to Contact.
 * Each section is a level: Education pours the foundation, the rest add floors
 * as you scroll. Background only, no interaction.
 * Lives in page.tsx inside the .building-zone wrapper; globals.css makes the
 * sections in that zone transparent so the building shows through.
 */

const LEVELS: TowerLevel[] = [
  { id: 'education', label: 'Education', floors: 1, kind: 'foundation' },
  { id: 'experience', label: 'Experience', floors: 3 },
  { id: 'projects', label: 'Projects', floors: 5 },
  { id: 'leadership', label: 'Involvement', floors: 1, kind: 'amenity' },
  { id: 'cv', label: 'CV', floors: 1 },
  { id: 'contact', label: 'Contact', floors: 1, kind: 'penthouse' },
];

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

function readProgress() {
  const vh = window.innerHeight;
  return LEVELS.map((l) => {
    const el = document.getElementById(l.id);
    if (!el) return 0;
    const r = el.getBoundingClientRect();
    // Starts when the section's top is 85% down the screen, done after 60% of a screen more
    return clamp01((vh * 0.85 - r.top) / Math.max(1, Math.min(r.height, vh) * 0.6));
  });
}

function readActive() {
  const line = window.innerHeight * 0.45;
  for (let i = LEVELS.length - 1; i >= 0; i--) {
    const el = document.getElementById(LEVELS[i].id);
    if (el && el.getBoundingClientRect().top <= line) return i;
  }
  return -1;
}

export default function BuildingStage() {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let api: { dispose: () => void } | null = null;
    let cancelled = false;

    (async () => {
      try {
        const THREE = await import('three');
        const { createTowerScene } = await import('@/lib/towerScene');
        if (cancelled || !hostRef.current) return;
        api = createTowerScene(THREE, hostRef.current, LEVELS, { getProgress: readProgress, getActive: readActive }, reduced);
      } catch {
        // No WebGL: the zone keeps its plain grid background
      }
    })();

    return () => {
      cancelled = true;
      api?.dispose();
    };
  }, []);

  return (
    <div className="building-stage absolute inset-0 z-0 pointer-events-none no-print" aria-hidden="true">
      <div ref={hostRef} className="sticky top-0 h-screen w-full" />
    </div>
  );
}
