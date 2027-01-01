/**
 * Grounded: the reader's own switch (`<Rocket grounded>`). While it is on the ship comes home and stays, and once it is down and the pad is
 * quiet the flight marks <html> with `data-rocket-grounded`. From then every part stands as it does for reduced motion: each reads the mark
 * together with the media query it already had, through the one helper here. Nothing is stored: the mark goes when the prop does.
 *
 * A host that keeps its reader's choice may set the same mark on <html> before the flight is up (an inline script in the head), so that a grounded
 * reader's page has its scrollbar from the first paint and nothing steps when the flight arrives. The flight takes that mark for its own when it
 * comes up with `grounded` on, and takes it off when it comes up without (Rocket).
 */
import type { PadState } from './core/pad';

export const GROUNDED = 'data-rocket-grounded';
/** How long (ms) the pad must have stood unchanged before the mark is set: the tower's fold and the hose's way back are done by then (core/scene). */
export const GROUND_SETTLE = 1200;

type Query = Pick<MediaQueryList, 'matches' | 'addEventListener' | 'removeEventListener'>;
type Root = Pick<Element, 'hasAttribute'> | null | undefined;

/** A media query and the mark as one answer, with one `change` for both. It listens to either only while somebody listens to it. */
function joined(mq: Partial<Query> | null | undefined, root: Root, both: (media: boolean, mark: boolean) => boolean): MediaQueryList {
  const read = () => both(!!mq?.matches, !!root?.hasAttribute?.(GROUNDED));
  const heard = new Set<() => void>();
  let was = false, mo: MutationObserver | null = null;
  const tell = () => { const is = read(); if (is === was) return; was = is; for (const f of [...heard]) f(); };
  const q = {
    get matches() { return read(); },
    addEventListener(_type: string, f: () => void) {
      if (!heard.size) {
        was = read();
        mq?.addEventListener?.('change', tell);
        if (root && typeof MutationObserver === 'function' && typeof Node === 'function' && root instanceof Node) (mo = new MutationObserver(tell)).observe(root, { attributes: true, attributeFilter: [GROUNDED] });
      }
      heard.add(f);
    },
    removeEventListener(_type: string, f: () => void) {
      if (!heard.delete(f) || heard.size) return;
      mq?.removeEventListener?.('change', tell);
      mo?.disconnect(); mo = null;
    },
  };
  return q as unknown as MediaQueryList;
}
const page = (): Root => (typeof document === 'undefined' ? null : document.documentElement);

/** "Be still": the reduced-motion query it is given, or the mark. */
export const orGrounded = (mq: Partial<Query> | null | undefined, root: Root = page()) => joined(mq, root, (media, mark) => media || mark);
/** A query for where something flies (the planet's `TARGET_MQ`), and no mark. */
export const notGrounded = (mq: Partial<Query> | null | undefined, root: Root = page()) => joined(mq, root, (media, mark) => media && !mark);

/** Grounded with the ship out: it is sent home as a host's `home()` sends it, once the pad is clear for it (the booster is not hurried). */
export const groundedHome = (flying: boolean, whole: boolean, wanted: boolean, clear: boolean) => flying && whole && !wanted && clear;
/** Grounded and home: the mark may be set. Not while the pad still works, a launch is owed or the tower is up, or its picture would jump. */
export const groundedHolds = (pad: Pick<PadState, 'ship' | 'tower' | 'work' | 'wake' | 'pre' | 'launchQueued'>) =>
  pad.ship === 'pad' && pad.tower === 'off' && pad.work === null && pad.wake === null && pad.pre === null && !pad.launchQueued;
