'use client';
// The deck on the room's display, driven from the presenter's page in the same browser (see screenLink.ts). It has no
// controls of its own beyond full screen: slides, the black screen and the structure in focus all come from the page,
// and every change made on the page redraws here as it happens.
import { useEffect, useMemo, useRef, useState } from 'react';
import { computeAll } from '@/lib/capital-stack/engine.ts';
import { validate } from '@/lib/capital-stack/checks.ts';
import pe from '../waterfall-pe/pe.module.css';
import cap from './cross.module.css';
import { clashesOf } from './clash';
import { LiveCtx, NO_LIVE } from './live';
import type { Live, LiveRef } from './live';
import { Present } from './Present';
import { openChannel } from './screenLink';
import type { DeckCmd, DeckPos, ScreenMsg, Snap } from './screenLink';
import { tippingPoints } from './tipping';

export function AudienceScreen() {
  const [snap, setSnap] = useState<Snap | null>(null);
  const [cmd, setCmd] = useState<{ seq: number; c: DeckCmd } | null>(null);
  const chan = useRef<BroadcastChannel | null>(null);
  const pos = useRef<DeckPos | null>(null);
  const lastFocus = useRef<number | null>(null);
  const seq = useRef(0);
  useEffect(() => {
    const ch = openChannel();
    chan.current = ch;
    if (!ch) return;
    const run = (c: DeckCmd) => setCmd({ seq: ++seq.current, c });
    ch.onmessage = (e: MessageEvent<ScreenMsg>) => {
      const m = e.data;
      if (m.t === 'snap') {
        if (lastFocus.current !== null && m.snap.focus !== lastFocus.current) run({ cmd: 'focus', i: m.snap.focus });
        lastFocus.current = m.snap.focus;
        setSnap(m.snap);
      } else if (m.t === 'cmd') run(m.c);
      else if (m.t === 'ping') ch.postMessage(pos.current ? { t: 'deck', pos: pos.current } : { t: 'hello' });
      else if (m.t === 'close') window.close();
    };
    ch.postMessage({ t: 'hello' } satisfies ScreenMsg);
    const bye = () => ch.postMessage({ t: 'bye' } satisfies ScreenMsg);
    window.addEventListener('pagehide', bye);
    return () => { window.removeEventListener('pagehide', bye); ch.close(); chan.current = null; };
  }, []);

  const calc = useMemo(() => {
    if (!snap) return null;
    const { ctx, rs } = computeAll(snap.state);
    const flags = validate(snap.state, rs, ctx);
    let ref: LiveRef | null = null;
    if (snap.ref) {
      const R = computeAll(snap.ref.state);
      ref = { n: snap.ref.n, name: snap.ref.name, ctx: R.ctx, state: snap.ref.state, rs: new Map(R.rs.map(x => [x.id, x])) };
    }
    const live: Live = { ...NO_LIVE, ref, tag: ref ? snap.tag : null, tagLabel: snap.tagLabel, clash: clashesOf(rs, ctx, flags) };
    return { ctx, rs, tips: tippingPoints(snap.state, ctx, rs), live };
  }, [snap]);

  if (!snap || !calc) {
    return (
      <div className={`${pe.root} ${cap.root} ${cap.waitScreen}`} data-theme="dark">
        <div className="max-w-[60ch] px-8">
          <div className={pe.label}>Audience screen</div>
          <p className={`${pe.serif} mt-3 text-[32px] leading-tight`}>Waiting for the presenter&apos;s page</p>
          <p className="mt-3 text-[15px] leading-6 text-[var(--muted)]">
            Open the capital stack page in this browser and choose Audience screen in its toolbar. The deck shows here and
            follows every change made on the page.
          </p>
        </div>
      </div>
    );
  }
  return (
    <LiveCtx.Provider value={calc.live}>
      <Present state={snap.state} ctx={calc.ctx} rs={calc.rs} theme={snap.theme} startFocus={snap.focus}
        tips={calc.tips} onExit={() => {}} audience remote={cmd}
        onPos={p => { pos.current = p; chan.current?.postMessage({ t: 'deck', pos: p } satisfies ScreenMsg); }} />
    </LiveCtx.Provider>
  );
}
