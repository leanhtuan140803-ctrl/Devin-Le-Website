'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { HEADSHOT_PATH } from '@/data/profile';

/**
 * Hero portrait. Shows the real headshot first; a button switches to an
 * interactive 3D figure with an IRR slider: the higher the IRR, the happier
 * he gets (grinning, cheering at the top); a really low IRR makes him sad.
 * Falls back to the photo if WebGL is unavailable.
 */

const IRR_MIN = -10;
const IRR_MAX = 35;
const IRR_START = 15;

/** IRR (%) to mood: about 8% is neutral, 22%+ is thrilled, -6% or less is upset */
const moodFor = (irr: number) => Math.max(-1, Math.min(1, (irr - 8) / 14));

function verdict(irr: number) {
  if (irr >= 25) return { text: 'Home run deal', color: 'text-emerald-700' };
  if (irr >= 15) return { text: 'Strong returns', color: 'text-emerald-700' };
  if (irr >= 8) return { text: 'Solid deal', color: 'text-charcoal' };
  if (irr >= 0) return { text: 'Thin margins', color: 'text-burnt-orange' };
  return { text: 'Losing money', color: 'text-red-700' };
}

export default function HeroFigure() {
  const hostRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<{ setMood: (m: number) => void } | null>(null);
  const irrRef = useRef(IRR_START);
  const [mode, setMode] = useState<'photo' | 'figure'>('photo');
  const [failed, setFailed] = useState(false);
  const [irr, setIrr] = useState(IRR_START);

  useEffect(() => {
    if (mode !== 'figure') return;
    let cancelled = false;
    let dispose: (() => void) | null = null;

    (async () => {
      try {
        const THREE = await import('three');
        const { createFigureScene } = await import('@/lib/figureScene');
        if (cancelled || !hostRef.current) return;
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const api = createFigureScene(THREE, hostRef.current, {
          reducedMotion: reduced,
          startDelayMs: 0,
          onGreet: () => {},
        });
        api.setMood(moodFor(irrRef.current));
        apiRef.current = api;
        dispose = api.dispose;
      } catch {
        setFailed(true);
        setMode('photo');
      }
    })();

    return () => {
      cancelled = true;
      apiRef.current = null;
      dispose?.();
    };
  }, [mode]);

  const onIrr = (value: number) => {
    irrRef.current = value;
    setIrr(value);
    apiRef.current?.setMood(moodFor(value));
  };

  const showPhoto = mode === 'photo';
  const v = verdict(irr);

  return (
    <div className="relative w-72 h-80 sm:w-80 sm:h-96 lg:w-96 lg:h-[480px] rounded-lg overflow-hidden shadow-card hero-photo figure-stage">
      {showPhoto ? (
        <Image
          src={HEADSHOT_PATH}
          alt="Professional headshot of Devin Le, Economics student at The University of Texas at Austin"
          fill
          priority
          sizes="(max-width: 640px) 288px, (max-width: 1024px) 320px, 384px"
          className="object-cover object-top"
        />
      ) : (
        <>
          <div
            ref={hostRef}
            className="absolute inset-0 cursor-grab active:cursor-grabbing"
            role="img"
            aria-label={`Interactive 3D figure of Devin Le. His mood follows the IRR slider, now at ${irr}%. Drag to spin, click to make him wave.`}
          />

          {/* IRR slider: drives his mood */}
          <div className="absolute left-3 right-3 bottom-3 px-4 py-3 rounded-lg bg-white/92 shadow-card">
            <div className="flex items-baseline justify-between gap-3 mb-1.5">
              <label htmlFor="irr-slider" className="text-xs font-semibold tracking-widest uppercase text-medium-gray">
                Deal IRR
              </label>
              <span className={`text-xs font-semibold ${v.color}`} aria-live="polite">
                {v.text}
              </span>
              <span className="font-serif text-2xl font-bold text-charcoal tabular-nums leading-none">{irr}%</span>
            </div>
            <input
              id="irr-slider"
              type="range"
              min={IRR_MIN}
              max={IRR_MAX}
              step={1}
              value={irr}
              onChange={(e) => onIrr(Number(e.target.value))}
              className="irr-slider w-full"
              aria-valuetext={`${irr}% IRR, ${v.text}`}
            />
            <div className="flex justify-between text-[10px] text-medium-gray mt-0.5" aria-hidden="true">
              <span>{IRR_MIN}%</span>
              <span>Drag him to spin · Click to wave</span>
              <span>{IRR_MAX}%</span>
            </div>
          </div>
        </>
      )}

      {!failed && (
        <button
          type="button"
          onClick={() => setMode(showPhoto ? 'figure' : 'photo')}
          aria-pressed={mode === 'figure'}
          className="btn-motion absolute top-3 right-3 z-10 px-3 py-1.5 rounded-full bg-white/90 text-charcoal text-xs font-semibold shadow-card hover:bg-white focus-visible:ring-2 focus-visible:ring-burnt-orange"
        >
          {showPhoto ? 'Show 3D me' : 'Show photo'}
        </button>
      )}
    </div>
  );
}
