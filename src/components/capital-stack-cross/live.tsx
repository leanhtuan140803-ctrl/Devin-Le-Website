'use client';
// What the drawings need to know about the live session, without threading props through every scene: the revision
// they are compared against (for the dashed outline and the change tags), whether figures can be edited in place or
// dragged, and the clashes to mark. The page provides edit and drag; the deck and the audience screen do not.
import { createContext, useContext } from 'react';
import type { CapState } from '@/lib/capital-stack/model.ts';
import type { Context, ScenarioResult } from '@/lib/capital-stack/engine.ts';
import type { EditKey } from './edits';
import type { Clash } from './clash';
import type { AuditKey } from './Readout';

export interface LiveRef {
  /** The revision number compared against, or null for a pinned baseline taken outside the journal. */
  n: number | null;
  /** How the reference reads in a note: "Rev 3" or "the pinned baseline". */
  name: string;
  rs: Map<string, ScenarioResult>;
  ctx: Context;
  state: CapState;
}

export interface DragApi {
  /** A drag starts: one undo step for the whole gesture, and the drawing keeps this scale until it ends. */
  begin: (scale: number) => void;
  move: (next: (s: CapState) => CapState) => void;
  end: () => void;
}

export interface Live {
  state: CapState | null;
  /** The reference the change marks compare against. Null: no marks. */
  ref: LiveRef | null;
  /** The revision number the change tags carry. */
  tag: number | null;
  /** What changed in that revision, in a line. */
  tagLabel: string | null;
  /** A drag is under way: figures change at once and layers follow the pointer. */
  instant: boolean;
  scaleLock: number | null;
  edit: ((key: EditKey, v: number, how: 'type' | 'nudge') => void) | null;
  drag: DragApi | null;
  clash: Map<string, Clash>;
  /** Says why a typed figure was not taken, in the status line. */
  warn: ((msg: string) => void) | null;
  /** A change tag on the drawing opens this figure's calculation. */
  onTag: ((id: string, k: AuditKey) => void) | null;
}

export const NO_LIVE: Live = {
  state: null, ref: null, tag: null, tagLabel: null, instant: false, scaleLock: null, edit: null, drag: null,
  clash: new Map(), warn: null, onTag: null,
};
export const LiveCtx = createContext<Live>(NO_LIVE);
export const useLive = () => useContext(LiveCtx);

/** The reference result for one structure, when marks are on. */
export const refOf = (live: Live, id: string): ScenarioResult | null => live.ref?.rs.get(id) ?? null;
