// The audience screen: a second window in the same browser that shows the deck on the room's display while the
// presenter keeps the page. The two talk over a BroadcastChannel, so nothing leaves the machine and no server is
// involved. The page sends the model itself and the audience screen runs the engine on it, so every figure there is an
// engine result, never a copied number.
import type { CapState } from '@/lib/capital-stack/model.ts';

export const CHANNEL = 'capital-stack-cross-v1';

export type DeckCmd = { cmd: 'next' } | { cmd: 'back' } | { cmd: 'black' } | { cmd: 'focus'; i: number };

export interface Snap {
  state: CapState;
  theme: 'light' | 'dark';
  focus: number;
  /** The revision the change marks compare against, and the tag they carry. */
  ref: { state: CapState; name: string; n: number | null } | null;
  tag: number | null;
  tagLabel: string | null;
}

/** Where the audience deck is: reported back so the page can show it. */
export interface DeckPos { s: number; b: number; total: number; name: string; black: boolean; focus: number }

export type ScreenMsg =
  | { t: 'hello' } | { t: 'ping' } | { t: 'bye' } | { t: 'close' }
  | { t: 'snap'; snap: Snap }
  | { t: 'cmd'; seq: number; c: DeckCmd }
  | { t: 'deck'; pos: DeckPos };

export const openChannel = () => (typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL));
