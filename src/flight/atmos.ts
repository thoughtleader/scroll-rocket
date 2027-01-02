/**
 * The air over the pad: a few clouds of three kinds that are always on their way across it, the water that floods the pad just before a launch,
 * the smoke that is thrown out from under the stack to both sides and stands up in two banks with the stack in the clear between them, and the
 * pulses of its engines, shimmers that run out through the smoke and the clouds and push them aside as they pass.
 * One small canvas over the strip by the pad. The clouds are there before anything happens and drift the whole time; a launch climbs through them
 * (one right in its way is split in two and drifts shut again), a landing comes down through them and its last burn blows them aside and sends
 * a little vapour along the button. Now and then, while the rocket stands parked, two birds cross under them. While the rocket is up and away,
 * nothing is drawn at all.
 */
import { birdBeat, birdEscape, birdPoint, birdSpeed, skyBirds } from '../assets/birds';
import { type CloudFamily, cloudCut, cloudFamilies, cloudPasses, cloudRamp, cloudSplit, cloudTravel } from '../assets/clouds';
import { extrasOn } from '../core/extras';
import { clamp, lerp, smooth } from '../core/math';
import { mayLaunch } from '../core/pad';
import { PLUME, delugeOn, plumeGap } from '../core/scene';
import { quietTicker } from '../core/ticker';
import { NARROW } from '../core/tune';
import { CLOUD_SWEEP, cloudsLeft, seen, type View } from '../core/view';
import { orGrounded } from '../grounded';
import type { Rig } from './rig';

// (kept in a file of its own, so that what needs only this does not carry the air with it)
export { quietTicker };

/** The strip, px: how far left of the pad it goes, and how far above it. */
const LEFT = 230, UP = 470;
/**
 * In a window under 768 px the page's text comes close to the pad, and less of it is covered: the strip goes no farther than `left` px left of the
 * pad, there are `few` to `many` clouds, and the smoke of the left side is thrown out `throw` times as far.
 */
export const TIGHT = { left: 120, few: 2, many: 3, throw: 0.6 } as const;
/**
 * The sky: how many clouds at once, their pace across (px a second, as from the ground), and how big one is at the back of its way (where it comes
 * in, on the right) and at the front (where it leaves, on the left). Each goes one straight line, right to left and toward you, at one pace.
 */
const SKY = { few: 5, many: 7, pace: [7, 13], back: 0.6, front: 1.2, meet: 0.3 } as const;
/**
 * The three kinds of cloud, highest first: long thin broken wisps far back, middle ones with rounded tops on a level base, big soft lopsided
 * banks low and close (assets/clouds has their shapes). For each: its size against the pack's, its pace against the middle kind's, how near it hangs, least to most
 * (the nearer, the more the view moves it), and how dark its shade is on a ship that comes down through it. `meet` above: how often a new
 * cloud is sent after a slower, farther one to pass in front of it.
 */
const KINDS: readonly { fam: CloudFamily; big: number; pace: number; near: readonly [number, number]; dark: number }[] = [
  { fam: cloudFamilies.high, big: 1.3, pace: 0.45, near: [0.8, 0.95], dark: 0.45 },
  { fam: cloudFamilies.middle, big: 1, pace: 1, near: [1.05, 1.3], dark: 0.8 },
  { fam: cloudFamilies.low, big: 1, pace: 1.2, near: [1.45, 1.7], dark: 1 },
];
/** The lowest height (share of the climb to the parting) of a high cloud and of a middle one. */
const BAND = [0.8, 0.65] as const;
/** Which kind a cloud at this height is: 0 high, 1 middle, 2 low. */
export const cloudKind = (share: number) => (share >= BAND[0] ? 0 : share >= BAND[1] ? 1 : 2);
/** How far from each edge of the strip a cloud's puff begins to go, px beyond its own drawn radius: left, top, and the button's edge below. (The window's right edge: the tune's `cloudEdge`.) */
const FADE = { left: 34, top: 20, foot: 14 } as const;
/**
 * Smoke and mist past the button's left edge: how far out (in the puff's own height) its floor has turned up to a slope of one in one, over how
 * many px the mist thins to nothing, and how far inside the edge (over the button's rounded corner, where its top already falls away) both begin.
 */
const OFF_EDGE = { turn: 1.6, mist: 44, lead: 12 } as const;
/**
 * How far the floor has risen under a puff `off` px left of the button's left edge (0 over the button), `ry` its half height: there is no ground out
 * there, so the floor curves up from the edge, sooner under a small puff than a big one, and what rolls off the end rounds up instead of standing on
 * a straight line over empty page.
 */
export const offEdge = (off: number, ry: number) => { const turn = OFF_EDGE.turn * ry; return off <= 0 ? 0 : off < turn ? (off * off) / (2 * turn) : off - turn / 2; };
/**
 * How much of a puff is left near an edge of the strip (0 to 1). `gap` is from its centre to the edge, `reach` its drawn radius that way, `over`
 * the length of the fade, all px: it is gone by the time its own edge gets there, so the strip's edge never cuts it straight.
 */
export const edgeFade = (gap: number, reach: number, over: number) => smooth(clamp((gap - reach) / over, 0, 1));
/**
 * How much of a cloud's puff at `x`, `r` its radius, is there yet on its way in from the window's right edge at `edge`: nothing as its own edge crosses it, all of
 * it `over` px further in (0: the window cuts it, as it did).
 */
export const cloudRim = (x: number, r: number, edge: number, over: number) => (over > 0 ? edgeFade(edge - x, r * 1.7, over) : 1);
/**
 * A cloud the stack goes through. `reach`: how near its middle the stack must pass (in half widths); `ahead`: how far under its middle the nose
 * is when it begins to part (the air ahead of the nose opens it); `part`: how far the two pieces go, against the pack's travel; then (ms after)
 * when they begin to drift back and how long that takes, when the curled edges begin to lie flat again and how long that takes, and when it is
 * whole. `tuft`: how often a small piece goes up after the booster, `rise` how much of the way to its bells, `tuftMs` for how long.
 */
export const SPLIT = { reach: 0.7, ahead: 10, part: 0.7, shutFrom: 700, shutMs: 2100, flatFrom: 500, flatMs: 1300, end: 2800, tuft: 0.35, rise: 0.6, tuftMs: 1500 } as const;
/** How far apart the two pieces are, 0 to 1, `ms` after the stack went through: open in a third of a second, shut again over a couple. */
export const splitGap = (ms: number) => cloudRamp(ms, 0, cloudSplit.openMs) * (1 - cloudRamp(ms, SPLIT.shutFrom, SPLIT.shutMs));
/** How far their edges are rolled back, 0 to 1. */
export const splitCurl = (ms: number) => cloudRamp(ms, cloudSplit.curlFromMs, cloudSplit.curlMs) * (1 - cloudRamp(ms, SPLIT.flatFrom, SPLIT.flatMs));
/** The last burn of a landing: how far its exhaust pushes a cloud's puff aside (px), and the wash along the button: puffs a second, and how high the bells may be over it (px) for all of it and for none. */
const JET = { push: 22, wash: 34, near: 45, far: 120 } as const;
/**
 * The birds: how long after the rocket has parked a pair sets out (s, least and most), how far past the pad's axis (px) one still turns back the way it came when the
 * engines light, and how often the sky is drawn while they glide over a sleeping page (s between draws: a bird moves about a px a draw, as the fastest cloud does).
 */
const BIRDS = { wait: [14, 30], turn: 6, tick: 0.045 } as const;
/**
 * When the birds come: at most one pass in a parked spell, in `percent` of the spells, and never in the page's first where the pad crew
 * comes (that spell is the crew's). Ask as a spell begins: the seconds until the pair sets out, or Infinity for none.
 */
export function createBirdPlan(rand: () => number = Math.random) {
  let spells = 0;
  return (percent: number, crew: number) => {
    spells++;
    if (percent <= 0 || (spells < 2 && crew > 0)) return Infinity;
    return rand() * 100 < percent ? lerp(BIRDS.wait[0], BIRDS.wait[1], rand()) : Infinity;
  };
}
/** How often the sky is drawn while nothing else moves (ms), and the gap (s) after which it is a new sky. */
const IDLE_MS = 90, NEW_SKY = 4;
/** How often the host's ink and paper are looked at again, ms (from the timer that draws the resting sky, never from a frame). */
const INK_MS = 400;
/** The most the view may move a cloud sideways from its own place, px: the ones far out to the side are not flung about as the rocket goes by. */
const SIDE = 26;
/** The most smoke at once, the most streaks of the deluge's water, and how many heads each bank of smoke stands up in. */
const MOST = 210, WET = 72, HEADS = 4;
/** The pulses: seconds after ignition for those on the pad, and the share of the climb to the parting at which each of the rest leaves the rocket. */
const THUMPS = [0.2, 0.9, 1.7], BOOMS = [0.3, 0.5];
/**
 * The smoke's edge, by the tune's `smokeEdge` (0 to 1; at 0 smoke wears the clouds' soft stamp and nothing here is done). A puff is a round of shade with a
 * pale top over it: with an edge, the shade is stamped from a set of its own that stays solid further out (`mid`, `rim`: how far out its two inner stops
 * have moved at 1), and the pale top stays soft, so a bank of smoke has an outline and no hard pale rounds inside it. `first`, `last`: the shades of that
 * set the smoke's shade can take (in 25ths of the way from paper to ink), each made ahead while nothing moves. `vary`: by how much the pale top of one puff
 * differs from the next one's in size and in place, at 1. `bare`: the share of puffs that have no pale top (wholly bare from a strength of a half up).
 */
const EDGE = { mid: 0.3, rim: 0.15, first: 3, last: 13, vary: 0.5, bare: 1 / 3 } as const;
/** Where the two inner stops of a puff's stamp are (of its radius) at a strength of the smoke's edge: the clouds' own at 0. */
export const smokeStops = (edge: number): [number, number] => [0.5 + EDGE.mid * edge, 0.78 + EDGE.rim * edge];
/**
 * A number of a puff's own, 0 to 1, the same for as long as it lasts: from two things chance gave it when it was made (how long it lasts, its shade), so
 * nothing more is kept for it and no more chance is drawn. `n` picks one of several that do not go together.
 */
export const puffOwn = (life: number, tone: number, n: number) => { const v = Math.sin(life * 127.1 + tone * 311.7 + n * 74.7) * 43758.5453; return v - Math.floor(v); };
/** How big a puff's pale top is against the usual, or how far from its middle (`own` 0 to 1, the puff's own): up to `vary` either way at a strength of 1, none at 0. */
export const topVary = (own: number, edge: number) => 1 + EDGE.vary * edge * (2 * own - 1);
/** How much of a puff's pale top is drawn: one puff in three loses it as the strength goes to a half, so the tops do not line up like beads. */
export const topLeft = (own: number, edge: number) => (own < EDGE.bare ? 1 - Math.min(1, 2 * edge) : 1);
/**
 * How the smoke that still hangs over the pad thins once the stack has gone (the tune's `smokeThin`): `over` is how long that takes from the parting, s,
 * and `most` the share of it that is then gone at a strength of 1.
 */
const THIN = { over: 1.5, most: 0.65 } as const;
/**
 * How much of the smoke that was there at the parting is left, `gone` s after it: all of it for as long as the stack is there (`gone` 0), so the tower is
 * covered as ever, then less, eased, so that what is left behind does not stand as big dark rounds beside a small tower. All of it at a strength of 0.
 */
export const smokeThin = (gone: number, thin: number) => 1 - Math.min(1, THIN.most * thin) * smooth(clamp(gone / THIN.over, 0, 1));

/**
 * The banks as lumps (the tune's `smokeHeads`, `k` below: 0 as they were, 1 all of it, in between part of the way; no further chance is drawn for any of it).
 * `floor`: how high a bank puff's floor may rise past the button's left edge, px, the least and what one puff's own may add; `spread` and `fade`: once the
 * stack has parted each puff begins to thin at a moment of its own within `spread` s and has thinned `fade` s later. The two together are `THIN.over`, so
 * from then on the bank is as the smoke without lumps: as much of it hangs over the pad, for as long.
 */
const LUMPS = { floor: [5, 16], spread: 0.6, fade: 0.9, far: [100, 175], room: [820, 1000] } as const;
/** How much room a window `cw` px wide leaves beside the pad for the far heads to go out into: none at 820 and under, all of it from 1000 up (0 to 1). */
export const bankRoom = (cw: number) => clamp((cw - LUMPS.room[0]) / (LUMPS.room[1] - LUMPS.room[0]), 0, 1);
/**
 * A bank puff's floor past the button's edge: where the slope of `offEdge` would have it (`rise`, px), levelling off at a height of its own (`own`, 0 to 1),
 * so a bank lies low out there with no straight line under it and does not climb away as one slanted club.
 */
export const bankFloor = (rise: number, own: number, k: number) => {
  if (!(k > 0) || rise <= 0) return rise;
  const most = LUMPS.floor[0] + LUMPS.floor[1] * own;
  return lerp(rise, most * (1 - Math.exp(-rise / most)), k);
};
/**
 * How fast a puff of a bank's head is thrown out, px/s, `far` 0 to 1 out along the bank: as lumps the near ones go slower and the far ones faster, so they
 * stand apart. `open` (bankRoom): in a narrow window, where the page's text comes close to the pad, the farthest goes no faster than it did.
 */
export const bankThrow = (far: number, k: number, open = 1) => lerp(70, 45, k) + lerp(75, lerp(LUMPS.far[0], LUMPS.far[1], open), k) * far;
/** How big such a puff ends, px: by how high it goes (`high`, 0 to 1) and by chance (`u`, 0 to 1). Smaller as lumps, so the tops show between them. */
export const bankEnd = (high: number, u: number, k: number) => lerp(9, 7, k) + lerp(11, 8, k) * high + lerp(5, 4, k) * u;
/**
 * How much of a bank puff is left `gone` s after the parting. At `k` 0 all of them thin together (`smokeThin`); as lumps each thins at its own moment
 * (`own`, 0 to 1), down to the same share, so the bank is uneven while it thins and then hangs on until each puff's own life ends. `thin` is the tune's
 * `smokeThin`, as in `smokeThin`.
 */
export const bankLeft = (gone: number, own: number, thin: number, k: number) => {
  const together = smokeThin(gone, thin);
  if (!(k > 0)) return together;
  return lerp(together, 1 - Math.min(1, THIN.most * thin) * smooth(clamp((gone - LUMPS.spread * own) / LUMPS.fade, 0, 1)), k);
};

/**
 * The column under the flame as one trail (the tune's `smokeColumn`, `k` below: 0 as it was). `tall`: how much taller than wide a young puff is, held for
 * `hold` s and round again `ease` s later; `size`: by what share one puff's size differs from the next one's, either way; `grow`: how much wider an older
 * puff spreads, from `from` s over `over` s; `lean` and `scatter`: the drift it comes to, px/s, to the side the clouds go, and by how much one's differs from
 * the next one's.
 */
const COLUMN = { tall: 0.5, hold: 0.5, ease: 1.5, size: 0.35, grow: 0.3, from: 0.3, over: 0.9, lean: 7, scatter: 5 } as const;
/** A column puff's height against its width, `t` s old: stretched along the climb while it is new, round again as it slows. */
export const columnTall = (t: number, k: number) => 1 + k * COLUMN.tall * (1 - smooth(clamp((t - COLUMN.hold) / COLUMN.ease, 0, 1)));
/** Its size against the usual, `t` s old (`own` 0 to 1, the puff's own): more unalike, and the older, lower ones spread a little sooner. */
export const columnSize = (own: number, t: number, k: number) => (1 + k * COLUMN.size * (2 * own - 1)) * (1 + k * COLUMN.grow * smooth(clamp((t - COLUMN.from) / COLUMN.over, 0, 1)));
/** The sideways drift it slows to, px/s (under 0: leftward): it comes to it gently, so the lower part of the trail leans and the top stands straight. */
export const columnDrift = (own: number, k: number) => -k * (COLUMN.lean + COLUMN.scatter * (2 * own - 1));
/** Whether it keeps its pale top: as one trail about half do not, so they are not counted off one by one. */
export const columnTop = (own: number, k: number) => (own < 0.5 ? 1 - k : 1);

/** A puff of the landing burn: how long it lasts, ms, and how big it is at its first and at its last (times the pool's puff, 7 px across). */
export const BURN_PUFF = { life: 750, s0: 0.8, s1: 2.3 } as const;
/**
 * `push`: how fast a puff of the landing burn is sent off the ship's axis by the end of the burn, px/s in the middle of the lot, over the scatter it has
 * anyway; `uneven`: by what share one puff's push differs from that, either way; `short`: by what share the slowest of the puffs held back over the button
 * stops short of the fastest (never slower than the ship for that). Without the two shares they line up as two arches of beads.
 */
const BURN = { push: 50, uneven: 0.75, short: 0.35 } as const;
/**
 * How fast a puff of the landing burn goes sideways, px/s: `u` is its own chance (0 to 1), `done` how far the burn has come (0 as high as the ship
 * turns upright, 1 where it comes to rest), `k` the tune's `burnSmoke`. The push is to the side its scatter already takes it, and grows with `done`;
 * how hard is the puff's own too (drawn out of the same chance: a further draw would move every chance after it).
 */
export const burnPuffVx = (u: number, done: number, k: number) => (u - 0.5) * 60 + (u < 0.5 ? -k : k) * BURN.push * done * (1 + BURN.uneven * (2 * ((u * 7) % 1) - 1));
/**
 * How fast it goes down, px/s. Of itself it leaves at 30 to 70 (`u`, its own chance); a ship that falls faster than that ran down through its own smoke,
 * so it also takes the ship's fall (`fall`, px/s, none while the ship still rises). Close over the button it is held back so that its way ends short of it
 * (`room`: the px its lower edge may still travel, none if it is there already); the ship is braking by then and barely gains on it. `zK`: what the pool
 * multiplies a speed by (the ship's depth); `fall` and `room` are in window px. At `k` 0 it is its own speed and no more.
 */
export const burnPuffVy = (u: number, fall: number, room: number, zK: number, k: number) => {
  const own = 30 + u * 40;
  if (!(k > 0)) return own;
  const ship = Math.max(0, fall) / zK, most = Math.max(0, room) / ((BURN_PUFF.life / 1000) * zK);
  const to = Math.min(own + ship, Math.max((1 - BURN.short * (1 - u)) * most, Math.min(most, ship)));
  return own + k * (to - own);
};

/**
 * A puff of smoke, at the pad's own size. `side` is the bank it belongs to (-1 left, 1 right; 0: the column under the flame, which the channel
 * does not hold off), `out` the drift it slows to (px a second) at the rate `drag`, `lift` how fast it comes to rise (at the rate `ease`),
 * `flat` how low it lies (1: round). `col`: it is of the column under the flame.
 */
type Billow = { x: number; y: number; vx: number; vy: number; r0: number; r1: number; t: number; life: number; tone: number; side: number; out: number; drag: number; lift: number; ease: number; flat: number; col: boolean };
/** A streak of the deluge's water: thrown out low, it falls back onto the pad and lies there as mist. `w` is half its width, `fly` the share of its life it is a streak for. */
type Spray = { x: number; y: number; vx: number; vy: number; t: number; life: number; w: number; fly: number };
/** `h` its height and `across` its place, as from the ground; x, y and k as seen now. */
type Pulse = { across: number; h: number; k: number; x: number; y: number; t: number; flat: number; max: number; life: number; a: number };
/** A puff of a cloud: its place in it, its size, how solid it is, where it is in its slow swell, and how far a pulse has pushed it; then as last drawn: where, how big, how much of it. */
type Bit = { x: number; y: number; r: number; a: number; ph: number; dx: number; dy: number; sx: number; sy: number; sr: number; e: number };
/**
 * `x` across from the pad as from the ground, `share` its height (of the climb to the parting), `w` its half width, `deep` how much farther back or nearer than the rest it goes.
 * `kind` and `shape` say which of the pack's it is. Split by the stack: `ct` is how long ago (s; -1 never, -2 over and whole again), `cut` where
 * (px from its middle, at its own size), `tuft` whether a small piece went up after the booster, from `tx`.
 */
type Cloud = { id: number; x: number; share: number; w: number; kind: number; shape: number; near: number; deep: number; v: number; bits: Bit[]; ax: number; ay: number; k: number; ct: number; cut: number; tuft: number; tx: number };

export function createAtmos(r: Rig) {
  const { ship, world, seq, geo, cnt, time } = r;
  const { layerEl } = r.els;
  let canvas: HTMLCanvasElement | null = null, g: CanvasRenderingContext2D | null = null, dpr = 1, W = 0, H = 0, left = 0, top = 0;
  let on = false, clear = 1, age = 1e9, gone = 0, owed = 0, thumps = 0, booms = 0, seenLaunch = -1e9, zoomed = 1;
  let narrow = false, reach: number = LEFT;
  // the liftoff whose dust has been looked at
  let blown = NaN;
  let lx = NaN, lf = NaN, lw = NaN, drawnAt = -1e9, sky: Cloud[] = [], stale = false, swell = 0, eye = NaN, blank = true;
  let ink = [28, 27, 25], paper = [252, 251, 247], inkCss = '#1c1b19';
  let pulses: Pulse[] = [], ringsDue = false;
  /** `made`: how many clouds so far; `jet`: how hard a landing's last burn blows (0 to 1, dying away after the cutoff) and from where; `washOwed`: the vapour it owes the button. */
  let made = 0, jet = 0, jetX = 0, jetY = 0, washOwed = 0, tufted = false, tailDx = 0, tailDy = 0, tailX = 0, tailY = 0;
  /**
   * The birds. `flock`: a pair is out; `birdX` the leader's place (window px) and `birdT` how long they have been out (s); `birdDue` how long after
   * parking (`parked`, s) the next pair sets out; `scare` how long ago the engines lit under them (s, -1: they have not). Each bird, once it has
   * turned away, keeps the beat, place and side it turned at (`held`, three numbers a bird). `wing`: the frame asked for while they fly.
   */
  let flock = false, birdX = 0, birdT = 0, birdDue = Infinity, parked = 0, wasHome = false, scare = -1, wing = 0;
  const held = new Float32Array(skyBirds.length * 3), birdPlan = createBirdPlan();
  // The smoke and the water are two fixed pools, the live ones first (`nS`, `nW` of them) and the smoke oldest first: nothing is made while it flies.
  const smoke: Billow[] = Array.from({ length: MOST }, () => ({ x: 0, y: 0, vx: 0, vy: 0, r0: 0, r1: 0, t: 0, life: 1, tone: 0, side: 0, out: 0, drag: 0, lift: 0, ease: 0, flat: 1, col: false }));
  const spray: Spray[] = Array.from({ length: WET }, () => ({ x: 0, y: 0, vx: 0, vy: 0, t: 0, life: 1, w: 1, fly: 0.5 }));
  /** `flow`: how hard the water runs (0 to 1); `wake`: how high the stack's bells were a moment ago; `white` and `haze`: the water's two shades. */
  let nS = 0, nW = 0, flow = 0, wet = 0, wake = 0, white = -0.04, haze = 0.13, pX = 0, pY = 0;
  /** The heads of the two banks, left then right: how far out each stands and how high it goes (0 to 1). New at every launch, so no two plumes are alike. */
  const headFar = new Float32Array(HEADS * 2), headHigh = new Float32Array(HEADS * 2);
  const heads = () => {
    for (let i = 0; i < HEADS * 2; i++) { headFar[i] = ((i % HEADS) + Math.random()) / HEADS; headHigh[i] = 0.35 + 0.5 * Math.random(); }
    // (one on each side is the tall one)
    for (const at of [0, HEADS]) headHigh[at + Math.floor(Math.random() * HEADS)] = 0.9 + 0.1 * Math.random();
  };

  const rgb = (css: string, d: number[]) => {
    const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    if (!probe) return d;
    probe.fillStyle = css; probe.fillRect(0, 0, 1, 1);
    return Array.from(probe.getImageData(0, 0, 1, 1).data.slice(0, 3));
  };
  /** A soft round puff per shade (0 paper to 1 ink), drawn once and stamped: solid in the middle, gone at its edge. `mid` and `rim`: where its two inner stops are. */
  const puffs = new Map<number, HTMLCanvasElement>();
  const dab = (c: HTMLCanvasElement, k: number, mid: number, rim: number) => {
    const x = c.getContext('2d');
    if (!x) return;
    x.clearRect(0, 0, 96, 96);
    const gr = x.createRadialGradient(48, 48, 0, 48, 48, 48);
    gr.addColorStop(0, tone(k, 1)); gr.addColorStop(mid, tone(k, 0.86)); gr.addColorStop(rim, tone(k, 0.34)); gr.addColorStop(1, tone(k, 0));
    x.fillStyle = gr; x.fillRect(0, 0, 96, 96);
  };
  const disc = (into: Map<number, HTMLCanvasElement>, shade: number, mid: number, rim: number) => {
    const k = Math.round(shade * 25) / 25, had = into.get(k);
    if (had) return had;
    const c = document.createElement('canvas'); c.width = c.height = 96;
    dab(c, k, mid, rim);
    into.set(k, c);
    return c;
  };
  const puff = (shade: number) => disc(puffs, shade, 0.5, 0.78);
  /**
   * The stamps for the shade of a puff of smoke, solid further out by the tune's `smokeEdge` (`firmAt`: the strength they are made for; `firmStops`: their
   * two stops; `firmNext`: the next shade to make ahead). The clouds, the water and the smoke's pale tops wear `puff` whatever the strength, and at 0 so does
   * the smoke's shade.
   */
  const firms = new Map<number, HTMLCanvasElement>();
  let firmAt = 0, firmStops = smokeStops(0), firmNext: number = EDGE.first;
  const firm = (shade: number) => (firmAt > 0 ? disc(firms, shade, firmStops[0], firmStops[1]) : puff(shade));
  const stamp = (shade: number, a: number, x: number, y: number, rx: number, ry = rx, of = puff) => {
    if (!g || a < 0.004) return;
    g.globalAlpha = Math.min(1, a); g.drawImage(of(shade), x - rx, y - ry, rx * 2, ry * 2);
  };
  /** Ink over paper at a strength, as a solid colour (under 0: whiter than the paper). */
  const tone = (k: number, a: number) => `rgba(${ink.map((v, i) => clamp(Math.round(lerp(paper[i]!, v, k)), 0, 255)).join(',')},${a.toFixed(3)})`;

  /** The host's ink and paper as the stamps were last made from them, and when they were last looked at. */
  let inkSeen = '', inkAt = 0;
  /** Reads them; true where they are not what they were. */
  const readInk = () => {
    const cs = getComputedStyle(r.docEl), i = cs.getPropertyValue('--ink') || '#1c1b19', p = cs.getPropertyValue('--paper') || '#fcfbf7';
    if (`${i}|${p}` === inkSeen) return false;
    inkSeen = `${i}|${p}`;
    ink = rgb(i, ink); paper = rgb(p, paper); inkCss = tone(1, 1);
    // (water is the brightest thing here: whiter than a light page; on a dark one it is the ink's side that is bright)
    const day = paper[0]! + paper[1]! + paper[2]! > ink[0]! + ink[1]! + ink[2]!;
    white = day ? -0.04 : 0.84; haze = day ? 0.24 : 0.5;
    return true;
  };
  /**
   * The host's colours may change while the page is open: where they have, every stamp made so far is painted again in the new ones, into its own canvas.
   * All of them at once and between two frames (the few dozen there are cost about a frame's smallest part), so no draw finds half of them old and none
   * in flight has to make them.
   */
  const reInk = (t: number) => {
    if (!canvas || t - inkAt < INK_MS) return;
    inkAt = t;
    if (!readInk()) return;
    for (const [k, c] of puffs) dab(c, k, 0.5, 0.78);
    for (const [k, c] of firms) dab(c, k, firmStops[0], firmStops[1]);
  };

  /** The canvas over the strip, laid out afresh whenever the pad has moved. */
  const layout = () => {
    if (!canvas) {
      canvas = document.createElement('canvas'); canvas.className = 'rocket__air';
      layerEl.prepend(canvas); g = canvas.getContext('2d');
      inkSeen = ''; readInk();
      puffs.clear(); firms.clear(); firmNext = EDGE.first;
    }
    const pad = world.dims.pad, foot = geo.artY(29.56), was = narrow;
    narrow = innerWidth < NARROW; reach = narrow ? TIGHT.left : LEFT;
    // (a window that crosses 768 px while the sky is up gets a new sky, of as many clouds as it now holds)
    if (on && was !== narrow) stale = true;
    lx = pad.x; lf = foot; lw = world.dims.cw;
    dpr = Math.min(2, devicePixelRatio || 1);
    left = Math.max(0, Math.round(pad.x - reach)); top = Math.max(0, Math.round(foot - UP));
    W = world.dims.cw - left; H = Math.round(foot) - top;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    // (it shows while the rest of the layer is hidden: the sky is there when nothing flies)
    canvas.style.cssText = `left:${left}px;top:${top}px;width:${W}px;height:${H}px;display:none;visibility:visible`; zoomed = 1; blank = true;
  };
  const show = (yes: boolean) => { if (canvas && blank === yes) { blank = !yes; canvas.style.display = yes ? 'block' : 'none'; } };
  const end = () => { on = false; nS = nW = 0; flow = wet = 0; pulses = []; flock = false; jet = washOwed = 0; ship.shade.k = 0; show(false); };

  /** The ends of a cloud's way, across from the pad as from the ground: in from beyond the window's right edge, out past the strip's left. */
  const way = () => ({ inn: world.dims.cw - world.dims.pad.x + 40 + SIDE, out: -(reach + 40 + SIDE) });
  /** A height for a new cloud at `x` that the others have left free. */
  const free = (x: number) => {
    let share = 0.5, best = -1;
    for (let i = 0; i < 4; i++) {
      const at = 0.5 + Math.random() * 0.44, room = sky.reduce((m, c) => Math.min(m, Math.abs(c.share - at) + Math.abs(c.x - x) / 900), 1);
      if (room > best) { best = room; share = at; }
    }
    return share;
  };
  /** A height just under a slower, farther cloud a little way ahead of `x`, for one that is to catch it up, pass in front of it and part from it; -1 where there is none to catch. */
  const under = (x: number) => {
    for (const t of sky) if (t.kind < 2 && t.x < x - 30 && t.x > x - 220 && t.share - BAND[t.kind]! < 0.06) return BAND[t.kind]! - 0.015 - 0.03 * Math.random();
    return -1;
  };
  /** A new cloud at `x`: its height says which kind it is; its own size, shape, pace and depth. */
  const cloud = (x: number): Cloud => {
    const after = Math.random() < SKY.meet ? under(x) : -1, share = after < 0 ? free(x) : after, kind = cloudKind(share), { fam, big, pace, near } = KINDS[kind]!;
    const w = fam.w * big * (0.85 + Math.random() * 0.4), q = w / fam.w, ph = Math.random() * 6.28;
    // (not the shape another of its kind has now, where there is one to spare)
    let shape = Math.floor(Math.random() * fam.variants.length);
    for (let i = 1; i < fam.variants.length && sky.some((c) => c.kind === kind && c.shape === shape); i++) shape = (shape + 1) % fam.variants.length;
    // (a wisp's puffs swell together, so the gaps in it stay open; the others' each in its own time)
    const bits = fam.variants[shape]!.map(([bx, by, br, a], i) => ({ x: bx * q, y: by * q, r: br * q, a, ph: kind ? Math.random() * 6.28 : ph + i * 0.3, dx: 0, dy: 0, sx: 0, sy: 0, sr: 0, e: 0 }));
    // (one sent after another goes at its kind's best pace, to get there)
    const v = after < 0 ? lerp(SKY.pace[0], SKY.pace[1], Math.random()) * pace : SKY.pace[1] * pace * 1.15;
    return { id: ++made, x, share, w, kind, shape, near: lerp(near[0], near[1], Math.random()), deep: (Math.random() - 0.5) * 0.24, v, bits, ax: 0, ay: 0, k: 1, ct: -1, cut: 0, tuft: 0, tx: 0 };
  };
  /** They are drawn the farthest first: a nearer one goes by in front of a farther one. */
  const order = () => sky.sort((a, b) => a.kind - b.kind || a.near - b.near);
  /** A whole new sky, already on its way: the clouds spread over the strip, no two alike. */
  const seed = () => {
    const { inn, out } = way(), few = narrow ? TIGHT.few : SKY.few, many = narrow ? TIGHT.many : SKY.many, n = few + Math.floor(Math.random() * (many - few + 1));
    sky = []; flock = false;
    for (let i = 0; i < n; i++) sky.push(cloud(lerp(out, inn, (i + 0.15 + Math.random() * 0.7) / n)));
    order();
  };
  /** How far along its way a cloud is: 0 at the back (coming in), 1 at the front (leaving). */
  const along = (c: Cloud, inn: number, out: number) => clamp((inn - c.x) / (inn - out) + c.deep, 0, 1);

  /** A new puff of smoke, if there is room for one. Left to itself (the column under the flame) it only slows; a bank's is thrown out, slows to a drift and rises. */
  const billow = (x: number, y: number, vx: number, vy: number, r0: number, r1: number, life: number, side = 0, out = 0, drag = 0.95, lift = 0, ease = 0.35, flat = 1, tone = 0.1 + Math.random() * 0.17) => {
    if (nS >= MOST) return;
    const b = smoke[nS++]!;
    b.x = x; b.y = y; b.vx = vx; b.vy = vy; b.r0 = r0; b.r1 = r1; b.t = 0; b.life = life; b.tone = tone; b.side = side; b.out = out; b.drag = drag; b.lift = lift; b.ease = ease; b.flat = flat; b.col = false;
    return b;
  };
  /** How hard a pulse pushes a point outward now, px (into `pX`, `pY`): only as its front goes by. */
  const push = (x: number, y: number) => {
    pX = pY = 0;
    for (const p of pulses) {
      const k = p.t / p.life, R = p.max * p.k * (1 - (1 - k) ** 2), dx = x - p.x, dy = (y - p.y) / p.flat, d = Math.hypot(dx, dy) || 1;
      const f = 7 * p.a * (1 - k) * Math.exp(-(((d - R) / 11) ** 2));
      pX += (dx / d) * f; pY += (dy / d) * f * 0.7;
    }
  };
  // The window's right edge as the sky is drawn (nearer the pad while a launch is looked at from close in), and how long the clouds' way in from it is, px.
  let rimX = 0, rimOver = 0;
  const rim = (x: number, r: number) => cloudRim(x, r, rimX, rimOver);
  /** One of a cloud's puffs, or of a split one's curled edge or its tuft: the shade under, or the paper over it. */
  const daub = (pass: number, a: number, lit: number, x: number, y: number, r: number) => {
    if (pass) stamp(0, cloudPasses.lightAlpha * a, x, y - r * 0.3, r * 1.35, r * 0.6);
    else stamp(cloudPasses.shade + 0.2 * lit, cloudPasses.shadowAlpha * a, x, y, r * 1.7, r * 0.72);
  };
  /**
   * The two edges of a split cloud, rolled up and back on themselves (the pack's lip, the same few puffs for each side, mirrored, the smaller
   * piece's smaller), and the small piece that goes up after the booster and falls back: three puffs, one after another.
   */
  const torn = (c: Cloud, pass: number, ms: number, gap: number, a: number) => {
    const curl = splitCurl(ms);
    if (curl > 0.01) for (let side = -1; side <= 1; side += 2) {
      const dx = SPLIT.part * cloudTravel(side as -1 | 1, c.w, c.cut) * gap, d = (c.w / 38) * (side * c.cut > 0 ? 0.81 : 1);
      for (let i = 0; i < cloudSplit.lip.length; i++) {
        const p = cloudSplit.lip[i]!, r = p[2] * d * (0.5 + 0.5 * curl) * c.k, x = c.ax + (c.cut + dx - side * p[0] * d * curl) * c.k, y = c.ay + p[1] * d * curl * c.k;
        daub(pass, a * p[3] * curl * edgeFade(x - left, r * 1.7, FADE.left) * rim(x, r), 0, x, y, r);
      }
    }
    if (c.tuft && ms < SPLIT.tuftMs) for (let i = 0; i < 3; i++) {
      const m = ms - i * 70, go = cloudRamp(m, 0, 420) * (1 - cloudRamp(m, 520, 900));
      if (go <= 0.01) continue;
      // (from the cloud's top part of the way to the bells, which are leaving it fast: up after them, and back as it lets go)
      const x0 = c.ax + c.tx * c.k, y0 = c.ay - 6 * c.k, up = SPLIT.rise * go * (1 - 0.2 * i);
      daub(pass, a * 0.9 * Math.sqrt(go), 0, x0 + (tailX - x0) * up + Math.sin(m / 190 + i) * 1.6 * c.k, y0 + (Math.min(y0, tailY + 12 * c.k) - y0) * up, (4.8 - i) * (c.w / 38) * c.k);
    }
  };
  /** A bird's outline: four curves through the pack's twelve points for its pose, filled. `turn` mirrors it (1 or -1), `bank` leans it into its turn. */
  const outline = (bird: (typeof skyBirds)[number], beat: number, bank: number, x: number, y: number, size: number, turn: number) => {
    if (!g) return;
    const kx = size * turn;
    g.beginPath(); g.moveTo(x + kx * birdPoint(bird, beat, 0, bank), y + size * birdPoint(bird, beat, 1, bank));
    for (let i = 2; i < 24; i += 6) {
      const to = (i + 4) % 24;
      g.bezierCurveTo(x + kx * birdPoint(bird, beat, i, bank), y + size * birdPoint(bird, beat, i + 1, bank), x + kx * birdPoint(bird, beat, i + 2, bank), y + size * birdPoint(bird, beat, i + 3, bank), x + kx * birdPoint(bird, beat, to, bank), y + size * birdPoint(bird, beat, to + 1, bank));
    }
    g.fill();
  };
  /** A pair sets out from beyond the window's right edge. */
  const fly = () => { flock = true; birdX = world.dims.cw + 8; birdT = 0; scare = -1; held.fill(NaN); if (!wing) wing = requestAnimationFrame(glide); };
  // While the birds are out the sky is drawn about twenty times a second, not the idle pace's eleven (at that they would hop) and not every frame (the whole
  // sky is drawn each time, and they are slow); the page's own loop does it when it is awake. Nothing runs when they are not out.
  const glide = () => {
    wing = 0;
    if (!flock) return;
    const gap = (performance.now() - drawnAt) / 1000;
    if (!r.loop.raf && gap >= BIRDS.tick) frame(Math.min(gap, 0.25));
    if (flock && !wing) wing = requestAnimationFrame(glide);
  };

  /** One pulse's band of light and shade, `R` out from (x, y) and `w` wide, at strength `a`; its middle is a hole once it is out past its own width. */
  const ring = (g: CanvasRenderingContext2D, x: number, y: number, flat: number, R: number, w: number, a: number) => {
    const r0 = Math.max(0, R - w * 1.6), gr = g.createRadialGradient(0, 0, r0, 0, 0, R + w);
    gr.addColorStop(0, tone(0.5, 0)); gr.addColorStop(0.24, tone(0.5, 0.05 * a)); gr.addColorStop(0.42, tone(0, 0.2 * a)); gr.addColorStop(0.6, tone(0.55, 0.15 * a));
    gr.addColorStop(0.78, tone(0, 0.42 * a)); gr.addColorStop(1, tone(0, 0));
    g.save(); g.translate(x, y); g.scale(1, flat); g.fillStyle = gr;
    g.beginPath(); g.arc(0, 0, R + w, 0, 7); g.arc(0, 0, r0, 0, 7, true); g.fill('evenodd'); g.restore();
  };
  /** Each frame, after the ship has moved (and now and then while nothing moves: the sky goes on drifting). */
  const frame = (dt: number) => {
    drawnAt = performance.now();
    const launched = ship.phase === 'chase' && seq.s.booster && ship.launchT > -1e8;
    // (in a narrow window what a liftoff blows off the pad, flight/particles, goes out `throw` times as far, as the smoke does: it is taken up here
    // before it is first drawn, so none of it jumps)
    if (ship.launchT !== blown) {
      blown = ship.launchT;
      if (innerWidth < NARROW) for (const p of r.fx.puffs) if (p.live && !p.vap && p.t0 === blown) p.vx *= TIGHT.throw;
    }
    if (launched && ship.launchT !== seenLaunch) { seenLaunch = ship.launchT; age = 0; gone = 0; owed = 0; thumps = booms = 0; wake = 0; heads(); if (flock) scare = 0; }
    if (!seq.s.booster || seq.s.mode !== 'fly' || world.tune.atmos <= 0 || !world.dims.pad.ok || r.openRef.current) { if (on) end(); return; }
    if (!canvas || Math.abs(world.dims.pad.x - lx) > 0.5 || Math.abs(geo.artY(29.56) - lf) > 0.5 || world.dims.cw !== lw) layout();
    if (!g) return;
    if (!on) { on = true; clear = ship.phase === 'chase' ? 0 : 1; seed(); }
    age += dt; swell += dt;
    // (how long since the stack parted: its smoke thins from there)
    gone = seq.s.stacked ? 0 : gone + dt;
    if (canvas && zoomed !== world.zoom) { zoomed = world.zoom; canvas.style.transformOrigin = `${(world.dims.pad.x - left).toFixed(1)}px ${(geo.artY(29.56) - top).toFixed(1)}px`; canvas.style.scale = zoomed === 1 ? '' : zoomed.toFixed(4); }
    const k = world.tune.atmos, pad = world.dims.pad, foot = geo.artY(29.56), home = ship.phase === 'pad', stacked = seq.s.stacked && ship.phase === 'chase';
    // (how far the banks are lumps and the column one trail: 0 both as they were)
    const lumps = world.tune.smokeHeads, trail = world.tune.smokeColumn;
    // (the smoke's own stamps are for one strength of its edge: at another they are made again)
    const firmer = world.tune.smokeEdge;
    if (firmer !== firmAt) { firmAt = firmer; firmStops = smokeStops(firmer); firms.clear(); firmNext = EDGE.first; }
    rimX = pad.x + (world.dims.cw - pad.x) / Math.max(1, world.zoom); rimOver = world.tune.cloudEdge;
    // where the sky is seen from: the ship in flight; at home its seat on the pad, come to gently from wherever the arms caught it
    eye = home && eye === eye ? eye + (geo.parkY() - eye) * (1 - Math.exp(-dt / 0.7)) : home ? geo.parkY() : ship.y;
    const up = geo.parkY() - eye, rise = up / world.tune.stageUp, f = world.far, go = geo.farGo(), axis = pad.x + go.x, base = foot + go.y;
    const view: View = { far: f, size: home ? 1 : (ship.sCur * ship.zK) / geo.sPad(), up: foot - eye, go };
    // The deluge: the water comes on a moment before the engines light (the pad knows when: the beat before a scroll launch, the end of the
    // count), bursts out low and wide to both sides, runs on through ignition and goes off once the stack has left.
    const due = seq.s.pre ? seq.s.pre.go - time.clock : cnt.cd === 'count' ? cnt.cd0 + 3 * world.tune.countT - time.clock : Infinity;
    const water = world.tune.deluge > 0 && (stacked || (home && mayLaunch(seq.s))) && delugeOn(due, stacked ? age : -1, up / f);
    flow += ((water ? 1 : 0) - flow) * (1 - Math.exp(-dt / (water ? 0.1 : 0.35)));
    if (flow > 0.02) {
      // (once the engines are lit it is blown out harder and flatter)
      const hot = stacked ? smooth(clamp(age / 0.5, 0, 1)) : 0, reach = 0.85 + 0.15 * world.tune.deluge;
      wet += dt * 130 * flow * Math.min(1.5, world.tune.deluge) * Math.min(1, k);
      while (wet >= 1) {
        wet -= 1;
        if (nW >= WET) continue;
        const s = spray[nW++]!, side = Math.random() < 0.5 ? -1 : 1, u = Math.random(), v = (80 + 90 * Math.random()) * (1 + 0.4 * hot) * reach, tilt = (0.06 + 0.75 * u * u) * (1 - 0.45 * hot);
        s.x = pad.x + side * (2 + 3 * Math.random()); s.y = foot - 1 - 3 * Math.random(); s.vx = side * v * Math.cos(tilt); s.vy = -v * Math.sin(tilt);
        s.t = 0; s.life = 0.5 + 0.4 * Math.random(); s.w = 1.4 + 1.2 * Math.random(); s.fly = lerp(0.55, 0.3, hot);
      }
    } else wet = 0;
    // The engines on the pad. First a flat skirt of steam, fast along the button to both sides (whiter the more water there is); then the smoke,
    // thrown out along it, which slows, stands up and goes on rising in a bank on each side, the bigger heads the higher. None of it stays in
    // front of the stack. Once the stack is up, a column under the flame, and a little that curls back in to where it stood and hangs there.
    if (stacked && up < 150) {
      const n = geo.nozzle(2), low = clamp(1 - (up / f - 24) / 60, 0, 1), full = smooth(clamp((age - 0.1) / 0.6, 0, 1)), steam = flow * Math.min(1, world.tune.deluge);
      // (a pad close to the window's edge has little room on that side: less goes that way, not as far, in smaller heads)
      const tight = clamp((world.dims.cw - pad.x) / 90, 0.5, 1), near = narrow ? TIGHT.throw : 1;
      owed += dt * k * (low > 0 ? 34 + 60 * full : 26);
      while (owed >= 1) {
        owed -= 1;
        const side = Math.random() < (tight < 1 ? 0.6 : 0.5) ? -1 : 1, room = side > 0 ? tight : near;
        if (Math.random() >= low) {
          if (up / f > 26 && Math.random() < 0.3) billow(pad.x + PLUME.mid + side * (plumeGap(12) + 9 + 14 * Math.random()), foot - 4 - 10 * Math.random(), -side * (10 + 12 * Math.random()), 0, 5, 11 + 6 * Math.random(), 4.5 + 2.5 * Math.random(), side, 0, 1.2, 3 + 5 * Math.random(), 1.2, 0.75, 0.05 + 0.06 * Math.random());
          else {
            const b = billow(pad.x + (n.x - axis) / f + (Math.random() - 0.5) * 7, foot + (n.y - base) / f + 5 + Math.random() * 9, (Math.random() - 0.5) * 16, 6 + Math.random() * 12, 2.5, 8 + Math.random() * 6, 1.5 + Math.random() * 1.1);
            if (b) { b.col = true; if (trail > 0) b.out = columnDrift(puffOwn(b.life, b.tone, 5), trail); }
          }
        } else if (Math.random() < lerp(0.8, 0.3, full)) {
          billow(pad.x + side * (3 + 4 * Math.random()), foot - 1.5 - 2.5 * Math.random(), side * (130 + 100 * Math.random()) * room, -6 * Math.random(), 2.5, 6 + 4 * Math.random(), 0.8 + 0.7 * Math.random(), side, side * (6 + 8 * Math.random()), 2.8, 2 + 5 * Math.random(), 1.2, 0.5, lerp(0.14, 0.03, steam) + 0.05 * Math.random());
        } else {
          // most of it goes to one head or another of its bank, the rest anywhere between them
          const at = Math.random() < 0.75 ? (side > 0 ? HEADS : 0) + Math.floor(Math.random() * HEADS) : -1;
          const far = at < 0 ? Math.random() : clamp(headFar[at]! + (Math.random() - 0.5) * 0.16, 0, 1), high = at < 0 ? Math.random() * 0.7 : headHigh[at]! * (0.5 + 0.5 * Math.random());
          // (the first of it is smaller and stays lower: the banks build as the engines come up. The tower stands in the right bank, which has
          // the window's edge close beyond it: there a head is thrown and grows as it did, so the tower is as covered as ever)
          const spaced = side < 0 ? lumps : 0;
          billow(pad.x + side * (4 + 5 * Math.random()), foot - 2 - 4 * Math.random(), side * bankThrow(far, spaced, bankRoom(world.dims.cw)) * room, -(2 + 8 * Math.random()), 4, bankEnd(high, Math.random(), spaced) * lerp(0.75, 1, full) * lerp(1, room, 0.7), 3.4 + 2.6 * Math.random(), side, side * (2 + 4 * Math.random() + 3 * high), 2.3, (8 + 38 * high) * lerp(0.6, 1, full), 1.2, 1, 0.1 + 0.11 * Math.random() + 0.07 * far);
        }
      }
    } else owed = 0;
    // The last burn of a landing blows down on what is under it: `jet` is how hard, from the bells (after the cutoff it dies away, not at once).
    const burn = ship.phase === 'land' && ship.stage === 'flip' && ship.thrNow > 0, tall = geo.bodyHalf() * ship.sCur * ship.zK;
    jet += ((burn ? clamp(ship.thrNow / (0.4 * world.tune.main), 0, 1) : 0) - jet) * (1 - Math.exp(-dt / (burn ? 0.15 : 0.35)));
    if (burn) { jetX = ship.x; jetY = ship.y + tall; } else if (jet < 0.01) jet = 0;
    // Close over the pad it reaches the button: a little pale vapour runs out along its upper edge to both sides. No more comes once the
    // engine is cut and the ship hangs still in the arms; what is out runs on and is gone in about half a second.
    if (burn) {
      const tight = clamp((world.dims.cw - pad.x) / 90, 0.5, 1);
      washOwed += dt * Math.min(1, k) * JET.wash * jet * smooth(clamp((JET.far - (foot - jetY) / f) / (JET.far - JET.near), 0, 1));
      while (washOwed >= 1) {
        washOwed -= 1;
        const side = Math.random() < (tight < 1 ? 0.62 : 0.5) ? -1 : 1;
        billow(pad.x + side * (2 + 4 * Math.random()), foot - 1.5 - 2 * Math.random(), side * (55 + 75 * Math.random()) * (side > 0 ? tight : narrow ? TIGHT.throw : 1), -4 * Math.random(), 2, 4.5 + 3 * Math.random(), 0.55 + 0.4 * Math.random(), 0, side * (4 + 5 * Math.random()), 2.6, 1.5 + 3 * Math.random(), 1.2, 0.5, 0.04 + 0.05 * Math.random());
      }
    } else washOwed = 0;
    while (stacked && thumps < THUMPS.length && age > THUMPS[thumps]!) { thumps++; pulses.push({ across: 0, h: 4, k: 1, x: pad.x, y: foot - 4, t: 0, flat: 0.85, max: 330, life: 1.5, a: 0.9 }); }
    while (stacked && booms < BOOMS.length && rise > BOOMS[booms]!) { booms++; pulses.push({ across: ship.x - pad.x, h: (foot - ship.y - 12) / f, k: 1, x: ship.x, y: ship.y + 12, t: 0, flat: 0.6, max: 130, life: 1, a: 1 }); }
    for (const p of pulses) {
      const at = p.h > 10 ? seen(view, p.across, p.h) : { across: go.x, height: p.h * f - go.y, k: f };
      p.t += dt; p.x = pad.x + at.across; p.y = foot - at.height; p.k = at.k;
    }
    pulses = pulses.filter((p) => p.t < p.life);

    // The clouds go on across whatever else happens, each at its own steady pace: in over the right edge small and far back, leftward and nearer
    // all the way, out past the left. One that has left comes in again as a new cloud.
    const { inn, out } = way();
    let born = false;
    for (let i = 0; i < sky.length; i++) {
      const c = sky[i]!;
      c.x -= c.v * lerp(0.8, 1.25, along(c, inn, out)) * dt;
      if (c.x < out) { sky[i] = cloud(inn + Math.random() * 50); born = true; }
    }
    if (born) order();
    // Seen from the pad and on the way up and down: small ahead of the rocket, big as it goes by, then left behind with the pad. Gone once it is up and
    // away (a second after it heads on, or when it has hung about low down for a while), and there again for the way home, as a new sky.
    const there = ship.phase !== 'chase' || (launched && age <= 7 && ship.arc.s <= 0.75);
    clear = there ? Math.min(1, clear + dt / 0.9) : Math.max(0, clear - dt / 1.2);
    const thin = clear * cloudsLeft(rise) * Math.min(1, k);
    if (thin <= 0.004) {
      stale = true; ship.shade.k = 0;
      if (!nS && !nW && !pulses.length) { show(false); return; }
    } else if (stale) { stale = false; seed(); }
    // A parked spell begins: whether two birds will cross in it, and when. They set out only under a whole sky with nothing about to happen.
    if (home !== wasHome) { wasHome = home; parked = 0; birdDue = home && extrasOn() ? birdPlan(world.tune.birds, world.tune.crew) : Infinity; }
    if (home) parked += dt;
    if (!flock && home && parked >= birdDue && thin > 0.9 && mayLaunch(seq.s) && !seq.s.pre && cnt.cd === 'idle' && !r.blocked()) { birdDue = Infinity; fly(); }
    show(true);
    g.setTransform(dpr, 0, 0, dpr, -left * dpr, -top * dpr);
    g.clearRect(left, top, W, H);
    if (thin > 0.004) {
      // Their way down past the rocket begins gently: none of it while the stack is still on the pad, all of it by the time it is well up
      // (and the other way round as it comes home), so nothing lurches when it lifts.
      const sweep = smooth(clamp(rise / 0.6, 0, 1));
      // (a ship coming down upright through them is in their shade as each goes by: `unit` is a px of its length as it is drawn)
      const upright = ship.phase === 'land' && ship.stage === 'flip', unit = Math.max(0.01, (world.tune.size / 24) * ship.shown * Math.cos((ship.ang * Math.PI) / 180));
      let dark = 0;
      for (const c of sky) {
        const z = along(c, inn, out), s = seen(view, 0, c.share * world.tune.stageUp * lerp(0.9, 1, z), c.near, (c.near + CLOUD_SWEEP) * sweep);
        // (sideways the view spreads them from the pad's axis as the rocket comes up to them, but only so far)
        c.ax = pad.x + s.across + c.x + SIDE * Math.tanh((c.x * 0.55 * c.near * (s.k - 1)) / SIDE); c.ay = foot - s.height; c.k = s.k * lerp(SKY.back, SKY.front, z);
        // The stack's nose comes up under a cloud with some body to it, near enough its middle: it is split there, once. (A wisp, or one the
        // stack only brushes, is pushed by the pulses and no more.)
        if (c.ct >= 0) { c.ct += dt; if (c.ct * 1000 >= SPLIT.end) c.ct = -2; }
        else if (c.ct === -1 && stacked && c.kind > 0 && thin > 0.3) {
          const off = (ship.x - c.ax) / c.k;
          if (Math.abs(off) < SPLIT.reach * c.w && ship.y - tall < c.ay + SPLIT.ahead * c.k && ship.y > c.ay - 20 * c.k) {
            c.ct = 0; c.cut = cloudCut(off, c.w); c.tx = off; c.tuft = tufted || (extrasOn() && Math.random() < SPLIT.tuft) ? 1 : 0; tufted = false;
            // (where the bells are from the ship's middle, for a piece that goes after them)
            if (c.tuft) { const n = geo.nozzle(0); tailDx = n.x - ship.x; tailDy = n.y - ship.y; }
          }
        }
        if (upright) {
          const off = Math.abs(ship.x - c.ax) / (0.58 * c.w * c.k), at = (ship.y - c.ay) / unit;
          if (off < 1 && Math.abs(at) < 24) {
            const d = smooth(1 - Math.abs(at) / 24) * smooth(clamp((1 - off) / 0.4, 0, 1)) * thin * KINDS[c.kind]!.dark;
            if (d > dark) { dark = d; ship.shade.y = at; }
          }
        }
      }
      ship.shade.k = upright ? ship.shade.k + (dark - ship.shade.k) * (1 - Math.exp(-dt / 0.08)) : 0;
      // Each cloud whole, the farthest first: the shade of its puffs, then the paper over them. A puff is pushed aside as a pulse goes through
      // (leaning into it, not jumping) and by a landing's exhaust, and drifts back slowly; each swells and settles a little, slowly, so a
      // cloud is never quite the same shape. The two pieces of a split one are moved apart whole, thinner and flatter toward the gap.
      const back = Math.exp(-dt / 0.55), to = 1 - Math.exp(-dt / 0.12);
      tailX = ship.x + tailDx; tailY = ship.y + tailDy;
      for (const c of sky) {
        const ms = c.ct >= 0 ? c.ct * 1000 : -1, gap = ms < 0 ? 0 : splitGap(ms);
        for (const b of c.bits) {
          let bx = b.x, by = b.y, br = b.r;
          if (gap > 0) {
            const edge = Math.max(0, 1 - Math.abs(bx - c.cut) / (0.48 * c.w)) * gap;
            bx += SPLIT.part * cloudTravel(bx < c.cut ? -1 : 1, c.w, c.cut) * gap; by *= 1 - 0.7 * edge; br *= 1 - 0.38 * edge;
          }
          const r = br * c.k, x = c.ax + (bx + Math.sin(swell * 0.31 + b.ph) * 0.05 * c.w) * c.k, y = c.ay + (by + Math.cos(swell * 0.23 + b.ph * 1.7) * 0.03 * c.w) * c.k;
          if (x + r * 1.7 < left || y - r > foot) { b.e = 0; continue; }
          push(x, y);
          const lit = Math.min(1, Math.hypot(pX, pY) / 5);
          if (jet > 0) {
            const ex = x - jetX, ey = y - jetY;
            if (ey > -40 && ey < 120 && Math.abs(ex) < 80) { const blow = JET.push * jet * Math.exp(-(((ey - 28) / 34) ** 2) - (ex / 26) ** 2); pX += (ex / (Math.abs(ex) + 6)) * blow; pY += 0.3 * blow; }
          }
          b.dx = Math.abs(pX) > Math.abs(b.dx) ? b.dx + (pX - b.dx) * to : b.dx * back; b.dy = Math.abs(pY) > Math.abs(b.dy) ? b.dy + (pY - b.dy) * to : b.dy * back;
          b.sx = x + b.dx; b.sy = y + b.dy; b.sr = r;
          // (it is gone by the time its own edge reaches the strip's left or top, or the button's, and is not there yet as it crosses the window's right edge on
          // its way in: none is ever cut straight)
          b.e = b.a * thin * edgeFade(b.sx - left, r * 1.7, FADE.left) * edgeFade(b.sy - top, r * 0.72, FADE.top) * edgeFade(foot - b.sy, r * 0.72, FADE.foot) * rim(b.sx, r);
          daub(0, b.e, lit, b.sx, b.sy, r);
        }
        if (gap > 0) torn(c, 0, ms, gap, thin);
        for (const b of c.bits) if (b.e > 0) daub(1, b.e, 0, b.sx, b.sy, b.sr);
        if (gap > 0) torn(c, 1, ms, gap, thin);
      }
    }
    // the smoke, older under newer: a dark edge below, pale on top. It belongs to the pad: it fills out in its first second, goes on swelling
    // slowly, and is as big as the tower looks. What stands in a bank keeps out of the channel round the stack (eased out of it as it grows,
    // never jumped), until the stack has gone by and the channel shuts behind it.
    wake += (Math.max(0, up) / f - wake) * (1 - Math.exp(-dt / PLUME.curl));
    const cool = Math.exp(-dt * 0.22), give = 1 - Math.exp(-dt / 0.12), mid = pad.x + PLUME.mid;
    let kept = 0;
    for (let i = 0; i < nS; i++) {
      const b = smoke[i]!;
      b.t += dt;
      if (b.t >= b.life) continue;
      b.vx += (b.out - b.vx) * (1 - Math.exp(-dt * b.drag)); b.vy += (-b.lift - b.vy) * (1 - Math.exp(-dt * b.ease)); b.lift *= cool; b.x += b.vx * dt; b.y += b.vy * dt;
      if (kept !== i) { smoke[i] = smoke[kept]!; smoke[kept] = b; }
      kept++;
    }
    nS = kept;
    // (the flame lights what is near it: paler, and from the flame's side)
    const glow = stacked ? smooth(clamp(age / 0.6, 0, 1)) : 0, bells = Math.max(0, up) / f, brink = world.dims.pill.ok ? world.dims.pill.l + OFF_EDGE.lead : -1e9;
    // (with an edge to it, each puff's shade is stamped firm, and its pale top is its own, in size, in place, or not there)
    // (what the stack has left behind thins; a puff made since it parted, a landing's vapour, is not of it)
    const thinned = smokeThin(gone, world.tune.smokeThin);
    // (the strip's left edge, by a name the puffs' own `left` does not hide)
    const strip = left;
    for (let i = 0; i < nS; i++) {
      const b = smoke[i]!, q = b.t / b.life, Rp = lerp(b.r0, b.r1, 1 - (1 - Math.min(1, b.t / (b.side ? 0.5 + b.r1 * 0.07 : 0.9))) ** 3) * (1 + 0.06 * b.t), R = Rp * f;
      if (b.side) {
        const edge = mid + b.side * (plumeGap(Math.max(foot - b.y, Rp * 1.3 * b.flat), wake) + Rp * 1.05);
        if ((b.x - edge) * b.side < 0) b.x += (edge - b.x) * give;
      }
      push(axis + (b.x - pad.x) * f, base + (b.y - foot) * f);
      // (a puff of the column is a size of its own and, new, stretched along the climb: all of it 1 for every other puff and with the column as it was)
      const own = b.col && trail > 0, wide = own ? columnSize(puffOwn(b.life, b.tone, 6), b.t, trail) : 1, tall = own ? columnTall(b.t, trail) : 1, Rw = R * wide, bank = b.side && lumps > 0;
      // (it stands on the button; left of the button's edge its floor rises away: offEdge, and a bank of lumps levels off low out there)
      const x = axis + (b.x - pad.x) * f + pX, ry = Rw * 1.3 * b.flat * tall, rise = offEdge(brink - x, ry);
      const y = Math.min(base + (b.y - foot) * f + pY, foot - ry - (bank ? bankFloor(rise, puffOwn(b.life, b.tone, 3), lumps) : rise));
      const left = b.t < gone ? 1 : bank ? bankLeft(gone, puffOwn(b.life, b.tone, 4), world.tune.smokeThin, lumps) : thinned;
      // (in a narrow window a puff is gone by the time its own edge reaches the strip's left, so the strip never cuts it straight)
      const a = Math.min(1, b.t / 0.12) * (1 - q) ** 1.1 * left * (narrow ? edgeFade(x - strip, Rw * 1.3, FADE.left) : 1);
      const lit = glow * clamp(1 - Math.hypot(b.x - pad.x, foot - b.y - bells) / 60, 0, 1), to = b.side || (b.x < pad.x ? -1 : 1);
      let topR = Rw * 0.86, topOff = 1, topA = 0.76 * a;
      if (firmer > 0) { topR *= topVary(puffOwn(b.life, b.tone, 0), firmer); topOff = topVary(puffOwn(b.life, b.tone, 1), firmer); topA *= topLeft(puffOwn(b.life, b.tone, 2), firmer); }
      if (own) topA *= columnTop(puffOwn(b.life, b.tone, 7), trail);
      stamp(b.tone + 0.22 - 0.13 * lit, 0.8 * a, x, y, Rw * 1.3, ry, firm);
      stamp(b.tone * 0.5 * (1 - 0.6 * lit), topA, x + Rw * lerp(-0.26, -0.24 * to, lit) * topOff, y - Rw * lerp(0.36, 0.14, lit) * b.flat * topOff * tall, topR, topR * b.flat * tall);
    }
    // the water over it: each streak along its own way, long and thin while it flies, a low round of mist once it has slowed
    if (nW) {
      const air = Math.exp(-dt * 2.2), ground = Math.exp(-dt * 4);
      kept = 0;
      for (let i = 0; i < nW; i++) {
        const s = spray[i]!;
        s.t += dt;
        if (s.t >= s.life) continue;
        if (s.y < foot - 1 || s.vy < 0) { s.vx *= air; s.vy += 260 * dt; s.x += s.vx * dt; s.y = Math.min(foot - 1, s.y + s.vy * dt); if (s.y >= foot - 1) s.vy = 0; }
        else { s.vx *= ground; s.x += s.vx * dt; }
        if (kept !== i) { spray[i] = spray[kept]!; spray[kept] = s; }
        kept++;
        const q = s.t / s.life, v = Math.hypot(s.vx, s.vy) || 1, fly = 1 - smooth(clamp(q / s.fly, 0, 1)), mist = 3.5 + 8 * q;
        const len = lerp(mist, 3 + v * 0.06, fly) * f, wid = lerp(mist * 0.62, s.w, fly) * f, x = axis + (s.x - pad.x) * f, past = brink - x;
        // (the mist lies on the button too: past its left edge it thins to nothing and its floor rises, like the smoke's)
        const a = Math.min(1, s.t / 0.04) * (1 - q) ** 1.3 * Math.min(1, k) * (past > 0 ? 1 - smooth(clamp(past / OFF_EDGE.mist, 0, 1)) : 1);
        if (a < 0.004) continue;
        const y = Math.min(base + (s.y - foot) * f, foot - wid - offEdge(past, wid)), c = s.vx / v, n = s.vy / v;
        g.setTransform(c * dpr, n * dpr, -n * dpr, c * dpr, (x - left) * dpr, (y - top) * dpr);
        // (its shade lies under it, whichever way it flies)
        g.globalAlpha = 0.8 * a; g.drawImage(puff(haze), n * wid * 0.7 - len * 1.35, c * wid * 0.7 - wid * 1.5, len * 2.7, wid * 3);
        g.globalAlpha = a; g.drawImage(puff(white), -len, -wid, len * 2, wid * 2);
      }
      nW = kept;
      g.setTransform(dpr, 0, 0, dpr, -left * dpr, -top * dpr);
    }
    // the pulses: nothing in clear air; where there is cloud or smoke a band of light and shade ripples out through it
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-atop';
    for (const p of pulses) {
      const q = p.t / p.life;
      ring(g, p.x, p.y, p.flat, p.max * p.k * (1 - (1 - q) ** 2), 20 * p.k + 6, p.a * Math.min(1, k) * (1 - q) ** 0.8 * Math.min(1, p.t / 0.08));
    }
    // Once, when told to (`prime`, as the page opens): two rings no eye can see, in the strip's corner and at a hundredth of full strength. The browser
    // builds what draws a ring the first time one is drawn, the picture standing still for 0.1 to 0.2 s meanwhile, and once more for a ring with a hole
    // in it: so it does both now, not in the first second of a launch. As wide as a launch's first two.
    if (ringsDue) { ringsDue = false; ring(g, left + 90, top + 90, 1, 13, 26, 0.01); ring(g, left + 90, top + 90, 1, 60, 26, 0.01); }
    g.globalCompositeOperation = 'source-over';
    // The birds, over it all: in from the right under the clouds, a few beats and a long glide, the smaller one behind and a little higher,
    // out through the strip's left like the clouds. When the engines light under them each turns, one a moment after the other, banks up and
    // away from the stack (back the way it came, if it had not yet passed the pad) and is gone within a second.
    if (flock) {
      birdT += dt; birdX -= birdSpeed * dt;
      if (scare >= 0) scare += dt;
      let gone = 0;
      g.fillStyle = inkCss;
      // (drawn `--rocket-bird-size` times the pack's size: at its own, a bird is twelve px from wing tip to wing tip and is not noticed)
      const big = world.tune.birdSize;
      for (let i = 0; i < skyBirds.length; i++) {
        const bird = skyBirds[i]!, since = scare < 0 ? -1 : scare * 1000 - bird.delayMs, h = i * 3;
        let x = birdX + bird.dx, y = foot - bird.height + Math.sin(birdT * 0.9 + i * 2) * 1.4, beat = birdBeat(bird, birdT * 1000), bank = 0, size = big, a: number = bird.opacity, turn = 1;
        if (since >= 0) {
          if (held[h] !== held[h]) { held[h] = beat; held[h + 1] = x; held[h + 2] = y; }
          let j = 1;
          while (j < birdEscape.length - 1 && birdEscape[j]![0] < since) j++;
          const e0 = birdEscape[j - 1]!, e1 = birdEscape[j]!, u = clamp((since - e0[0]) / (e1[0] - e0[0]), 0, 1);
          turn = held[h + 1]! > pad.x + BIRDS.turn ? -1 : 1; beat = held[h]!;
          x = held[h + 1]! + turn * lerp(e0[1], e1[1], u); y = held[h + 2]! + lerp(e0[2], e1[2], u); bank = lerp(e0[3], e1[3], u); size = big * lerp(e0[4], e1[4], u); a *= lerp(e0[5], e1[5], u);
          if (u >= 1) { gone++; continue; }
        } else if (x + 7 < left) { gone++; continue; }
        g.globalAlpha = a * edgeFade(x - left, 6, FADE.left) * Math.min(1, k);
        outline(bird, beat, bank, x, y, size, turn);
      }
      g.globalAlpha = 1;
      if (gone === skyBirds.length) flock = false;
    }
  };
  // While nothing else moves the page's own loop is asleep: the sky is drawn from here, a few times a second (its drift is slow), and not at all in a
  // hidden tab, with motion reduced (no timer runs then) or where the rocket does not fly. After a long gap it is a new sky, but not after reduced motion.
  const quiet = quietTicker(() => {
    const t = performance.now(), gap = (t - drawnAt) / 1000;
    reInk(t);
    if (gap < 0.06) return;
    if (r.blocked()) { if (on) end(); drawnAt = t; return; }
    if (gap > NEW_SKY) stale = true;
    frame(Math.min(gap, 0.25));
    // (and one more of the stamps for the smoke's shade, so that a launch finds them made: one a draw, so none of these draws is a long one)
    if (canvas && firmAt > 0 && firmNext <= EDGE.last) firm(firmNext++ / 25);
  }, IDLE_MS, document, orGrounded(matchMedia('(prefers-reduced-motion: reduce)')), (reduced) => { if (reduced && on) end(); drawnAt = performance.now(); });
  // Dev checks: `__air()` says where the clouds are (and each one's kind, puffs as last drawn and split, the birds, the landing's jet and the
  // shade on the hull). `__air.seed()` is a new sky; `__air.raw()` the clouds themselves; `__air.birds()` sends a pair now; `__air.split(tuft, x)`
  // puts a low or middle cloud in the stack's way and holds it there, so the next launch splits it (`tuft`: and a piece follows the booster).
  // `stamps` in `__air()`: how many soft stamps are made (clouds, water, the smoke's pale tops, and its shade with no edge), and how many of the smoke's own.
  if (process.env.NODE_ENV !== 'production') (window as unknown as { __air?: unknown }).__air = Object.assign(
    () => ({ far: world.far, eye, y: ship.y, size: (ship.sCur * ship.zK) / geo.sPad(), sky: sky.map((c) => [c.ax, c.ay, c.k]), ids: sky.map((c) => c.id), kinds: sky.map((c) => c.kind), split: sky.map((c) => c.ct), puffs: sky.map((c) => c.bits.map((b) => [b.sx, b.sy, b.e])), birds: flock ? { x: birdX, t: birdT, scare } : null, jet, smoke: nS, stamps: [puffs.size, firms.size], shade: { ...ship.shade }, strip: { left, top, foot: lf } }),
    {
      seed: () => { if (on) seed(); },
      raw: () => sky,
      birds: () => { if (on) fly(); return flock; },
      split: (tuft = false, x = 4) => {
        const c = sky.find((q) => q.kind === 2) ?? sky.find((q) => q.kind === 1);
        if (!c) return false;
        c.x = x; c.v = 0.5; c.ct = -1; tufted = tuft;
        return true;
      },
    },
  );
  /** Smoke or a pulse still in the air (the sky alone keeps nothing awake). */
  return { frame, end, busy: () => nS > 0 || nW > 0 || pulses.length > 0, /** The next frame drawn also makes the rings' first paints (flight/prime). */ prime: () => { ringsDue = true; }, dispose: () => { quiet(); cancelAnimationFrame(wing); end(); canvas?.remove(); canvas = null; delete (window as unknown as { __air?: unknown }).__air; } };
}
