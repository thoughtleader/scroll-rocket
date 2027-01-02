/**
 * The pad's choreography: where every part of the pad stands, at rest for a sequencer state and at each moment of a piece of pad work.
 * Pure: no DOM and no timers. Lengths are units of the rocket art's 24-wide frame (x 12 is the pad's axis, y 29.56 the button's top,
 * y down); times are ms from the start of the piece of work. The player (stage/padStage) and the flight read this and nothing else.
 */
import { umbilical } from '../assets/pad-details';
import { detailAt, tyreLoad } from '../assets/small-details';
import type { PadState, PadWork } from './pad';
import { clamp, lerp, smooth } from './math';

/** px above the button at the default pad scale (20 px glyph, 29.2 tall box, 0.86), as units. */
const px = (v: number) => v / ((20 / 29.2) * 0.86);

/** Booster translate y with its engine bells on the button. */
export const GROUND = 1.36;
/** The ship sits this far above the booster under it. */
export const STACK = 42.8;
const BED = px(4.8);
/** The mast: it stands at its full height whenever there is a pad; only its arms move. */
export const MAST_FULL = px(44);
/** Ship translate y: seated on a booster that stands on the button. The arms catch it at that very height, so a booster rolls in under it and nothing is lifted or lowered. */
export const SHIP_SEAT = GROUND - STACK, SHIP_CATCH = SHIP_SEAT;
/** Where today's icon rests in this frame: a px above the bells-on-button line (the stylesheet seats it by its optical middle). */
export const REST = -1.72;
/** How far each height is above today's seat on the bare button (units): what the flight adds to its launch and catch points. */
export const SEAT_LIFT = REST - SHIP_SEAT, CATCH_LIFT = REST - SHIP_CATCH;
/** Carriage translate y that puts the arms under a booster's fins, and under the ship. */
const armsOnBooster = (boosterY: number) => boosterY - 35.56;
const armsOnShip = (shipY: number) => shipY - 22.08;
/** Caught at the top of the tower. */
export const BOOSTER_HELD = -40.42;
const HOLD = GROUND - BOOSTER_HELD;
/** The top of the arms' beam while they wait for or hold a booster. */
export const ARMS_CATCH_Y = 31.26 + armsOnBooster(BOOSTER_HELD);
const ARMS_LOW = armsOnBooster(GROUND);
/** Swing of the arms: 0 folded into the mast, OPEN waiting for a catch, 1 closed. */
const OPEN = 0.3;
/** The arm that feeds the stack on the pad (the quick disconnect): out as far as the booster's shoulder, under its fins. */
export const FEED = 0.42;

export type Pose = {
  /** The pad's ship (the resting icon): how far sideways and down, in the art's frame (today's icon rests at REST). */
  shipX: number; ship: number;
  /** The pad's booster. */
  boosterX: number; booster: number; boosterShown: number;
  truckX: number; truckShown: number;
  /** How far the load on the bed spreads the truck's tyres: 0 unladen. A share of each tyre's width, before its own share of the weight (TYRES). */
  tyres: number;
  /** Height of the mount's table. */
  mount: number;
  /** The truck's road, 0 away to 1 out. */
  deck: number;
  /** Mast height above the button (0: no pad here). */
  mast: number;
  arms: number; swing: number;
  /** 1 while the arms hold the ship alone. */
  shipHeld: number;
  /** 1 while the arms are round a booster: the arm in front of it shows. */
  boosterHeld: number;
  /** The service hose from the mast to the ship: 0 plugged in under its window, 1 let go and folded against the mast. */
  hose: number;
};

/** The parts the tower's channel moves; the rest belong to the vehicles. */
export const TOWER_KEYS = ['mast', 'arms', 'swing', 'shipHeld', 'boosterHeld', 'hose'] as const;
export const VEHICLE_KEYS = ['shipX', 'ship', 'boosterX', 'booster', 'boosterShown', 'truckX', 'truckShown', 'tyres', 'mount', 'deck'] as const;

const EMPTY: Pose = { shipX: 0, ship: SHIP_SEAT, boosterX: 0, booster: GROUND, boosterShown: 0, truckX: 0, truckShown: 0, tyres: 0, mount: 0, deck: 0, mast: 0, arms: ARMS_LOW, swing: 0, shipHeld: 0, boosterHeld: 0, hose: 1 };

/** The pose a state stands in when no work is running. */
export function restPose(s: PadState): Pose {
  const up = s.tower !== 'off', folded = s.mast === 'folded', standing = s.booster && s.mode !== 'compact';
  const boosterHere = s.boosterAt === 'pad' || s.boosterAt === 'arms';
  const shipHeld = s.ship === 'arms' || (s.ship === 'landing' && s.tower === 'caught') || (s.ship === 'pad' && s.tower === 'caught' && !s.stacked);
  const feeding = standing && s.stacked && s.ship === 'pad', leaving = s.stacked && s.ship === 'flight' && s.clearT < 0;
  const swing = feeding ? FEED : leaving || !up || folded ? 0 : s.tower === 'open' ? OPEN : 1;
  // Where the carriage waits: round the stack on the pad, at the booster's catch while one is out, at the ship's otherwise.
  const arms = feeding || leaving ? ARMS_LOW
    : up && folded ? armsOnShip(SHIP_CATCH)
    : s.boosterAt === 'arms' || (s.ship === 'flight' && s.boosterAt === 'flight') ? armsOnBooster(BOOSTER_HELD)
      : s.ship === 'landing' || s.ship === 'arms' || shipHeld ? armsOnShip(SHIP_CATCH) : ARMS_LOW;
  return {
    ...EMPTY,
    ship: s.ship === 'arms' || shipHeld ? SHIP_CATCH : SHIP_SEAT,
    booster: s.boosterAt === 'arms' ? BOOSTER_HELD : GROUND,
    boosterShown: boosterHere ? 1 : 0,
    mast: standing ? MAST_FULL : 0,
    arms, swing, shipHeld: up && shipHeld ? 1 : 0,
    boosterHeld: up && swing === 1 && boosterHere && !shipHeld ? 1 : 0,
    // The hose is in only while a whole stack stands with nothing under way: a launch that waits on pad work finds it folded already.
    hose: feeding && s.work === null && !s.launchQueued ? 0 : 1,
  };
}

type Span = readonly [number, number];
const at = (t: number, [a, b]: Span) => clamp((t - a) / (b - a), 0, 1);
const ease = (t: number, w: Span) => smooth(at(t, w));
/** Quintic: the truck gathers way and stops without a jolt. */
const roll = (p: number) => p * p * p * (p * (p * 6 - 15) + 10);
/** The truck's place: from `off` in during `drive`, parked, then back out during `leave`. */
const visit = (t: number, off: number, drive: Span, leave: Span) => (t < drive[1] ? lerp(off, 0, roll(at(t, drive))) : t < leave[0] ? 0 : lerp(0, off, roll(at(t, leave))));
const road = (t: number, out: Span, back: Span) => ease(t, out) * (1 - ease(t, back));

/**
 * What the arms give under a caught booster as they take its weight: this far on the screen, however small the pad is drawn (`far`, 1 near),
 * but never more than GIVE_MOST of it at the pad's own size, so that a tiny far pad does not buckle. In units, for `u` px of them on the pad.
 */
const GIVE_PX = 2.5, GIVE_MOST = 4.5;
export const giveFor = (u: number, far: number) => Math.min(GIVE_PX / far, GIVE_MOST) / u;

/**
 * The truck takes the caught booster's weight on its tyres: they spread sideways as the arms set it down on the bed, give back and stay a little
 * spread while it drives off (assets/small-details). Each wheel widens about its own middle and keeps its height, so it still stands on the road:
 * the truck, its bed and the booster on it do not move up or down. `share` is each wheel's part of the load, left to right (the booster stands over
 * the first three; the cab's wheel carries next to none). The weight comes on `lead` ms before the load changes hands, as the booster's last half
 * px of the way down ends on the bed, and the pack's beat is played `slow` times as long: a wheel is 3 px across at the pad's size, and the beat as
 * delivered was over in six frames. So it is done just as the truck begins to pull away.
 *
 * That truck works behind the far pad's cut line, where a reader cannot see it. The two trucks a reader does see, at the pad's own size, arrive
 * loaded: the one that brings the whole stack in (`stack`, the track's most) and the one that brings the booster back under the ship (`booster`).
 * Their tyres stand spread from the moment they come into sight and round out over `ease` ms once the load has changed hands, as they pull away.
 */
export const TYRES = { share: tyreLoad.weight, slow: 1.75, lead: 80, stack: 0.31, booster: 0.24, ease: 220 } as const;
/** How far the tyres are spread `ms` after the weight came on (under 0: not yet). */
export const tyreSpread = (ms: number) => detailAt(tyreLoad.track, ms / TYRES.slow);
/** The tyres of a truck that came loaded by `load`, `ms` into its work: spread until the load changes hands at `hand`, then round again over `over` ms. */
export const tyreCarry = (ms: number, hand: number, load: number, over: number = TYRES.ease) => load * (1 - ease(ms, [hand, hand + over]));

/** The one table. Each piece of work: its whole length, when the load changes hands, and the windows of its moves (ms). */
export const WORK = {
  delivery: { ms: 1160, hand: 640, roadOut: [0, 220], drive: [30, 570], leave: [640, 1000], roadIn: [940, 1160] },
  // the arms give under the booster and take it back up, heavily damped, and only then lower it
  clear: { ms: 1960, hand: 1320, roadOut: [40, 240], drive: [100, 620], yields: [0, 130], settles: [130, 480], lower: [560, 1320], release: [1320, 1540], leave: [1460, 1900], roadIn: [1760, 1960] },
  // the booster rolls in under the ship at the height it will stand at: neither moves up or down
  restack: { ms: 1180, hand: 700, roadOut: [80, 260], drive: [100, 640], leave: [720, 1080], roadIn: [980, 1180], release: [700, 940] },
} as const satisfies Record<PadWork, { ms: number; hand: number } & Record<string, number | Span>>;

/**
 * The restack with nobody waiting on it, at a pace of 2 (the --rocket-truck-pace tune; WORK.restack above is pace 1, the visit as short as a waiting launch needs
 * it): twice as long in all. The truck drives in over 900 ms, stands 450 ms while the arms set the ship down on its load, and drives off over 800 ms, so that at
 * the pad's own size it is never as fast as the ship is when it parts from its booster; the road has the time to come out ahead of it and go back in behind it.
 */
const RESTACK_CALM = { ms: 2360, hand: 1235, roadOut: [0, 520], drive: [110, 1010], leave: [1460, 2260], roadIn: [1840, 2360], release: [1235, 1675] } as const;
type Restack = { ms: number; hand: number; roadOut: Span; drive: Span; leave: Span; roadIn: Span; release: Span };
const between = (a: Span, b: Span, k: number): Span => [lerp(a[0], b[0], k), lerp(a[1], b[1], k)];
let paced: { pace: number; T: Restack } = { pace: 1, T: WORK.restack };
/**
 * The restack as written for a `pace`: every moment of it that far from the short visit (1) toward the unhurried one (2) and on past it, so its whole length is
 * `pace` times the short visit's. With a launch waiting it is played HURRY times `pace` as fast (core/pad workSpeed), which is the short visit's own hurried
 * length whatever the pace: the truck's manners never hold a launch up.
 */
export function restackAt(pace: number): Restack {
  if (pace === 1) return WORK.restack;
  if (paced.pace !== pace) {
    const A = WORK.restack, B = RESTACK_CALM, k = pace - 1, roadOut = between(A.roadOut, B.roadOut, k);
    // (past the unhurried visit the road would be on its way before the work began: it starts with the work)
    paced = { pace, T: { ms: lerp(A.ms, B.ms, k), hand: lerp(A.hand, B.hand, k), roadOut: [Math.max(0, roadOut[0]), roadOut[1]], drive: between(A.drive, B.drive, k), leave: between(A.leave, B.leave, k), roadIn: between(A.roadIn, B.roadIn, k), release: between(A.release, B.release, k) } };
  }
  return paced.T;
}
/** A piece of work's whole length and the moment its load changes hands, ms as written: the restack's at its `pace`, the other two as the table has them. */
export const workSpan = (work: PadWork, pace = 1): { ms: number; hand: number } => (work === 'restack' ? restackAt(pace) : WORK[work]);

/**
 * The pose `ms` into a piece of work; `off` is how far right of the pad the truck is out of sight, `give` the arms' under a caught booster, `pace` the
 * restack's (restackAt; 1 is the table's own).
 */
export function workPose(work: PadWork, ms: number, off: number, give = giveFor(1 / px(1), 1), pace = 1): Pose {
  if (work === 'delivery') {
    const T = WORK.delivery, truckX = visit(ms, off, T.drive, T.leave);
    const x = ms < T.drive[1] ? truckX : 0;
    return { ...EMPTY, truckX, truckShown: ms > T.drive[0] && ms < T.leave[1] ? 1 : 0, deck: road(ms, T.roadOut, T.roadIn), boosterX: x, booster: GROUND, boosterShown: 1, shipX: x, ship: SHIP_SEAT, tyres: tyreCarry(ms, T.hand, TYRES.stack) };
  }
  if (work === 'clear') {
    const T = WORK.clear, truckX = visit(ms, off, T.drive, T.leave);
    // (down and back to the catch's height, never above it: the carriage is at the top of the mast there)
    const h = lerp(HOLD, BED, ease(ms, T.lower)) - give * (ease(ms, T.yields) - ease(ms, T.settles));
    const held = ms < T.release[0];
    return {
      ...EMPTY, truckX, truckShown: ms > T.drive[0] && ms < T.leave[1] ? 1 : 0, deck: road(ms, T.roadOut, T.roadIn),
      booster: GROUND - h, boosterX: ms < T.leave[0] ? 0 : truckX, boosterShown: ms < T.leave[1] ? 1 : 0, tyres: tyreSpread(ms - T.hand + TYRES.lead),
      mast: MAST_FULL, arms: armsOnBooster(GROUND - (held ? h : BED)), swing: lerp(1, OPEN, ease(ms, T.release)), boosterHeld: 1 - ease(ms, [T.release[0], T.release[0] + 110]),
    };
  }
  const T = restackAt(pace), truckX = visit(ms, off, T.drive, T.leave);
  const held = ms < T.release[0];
  return {
    ...EMPTY, truckX, truckShown: ms > T.drive[0] && ms < T.leave[1] ? 1 : 0, deck: road(ms, T.roadOut, T.roadIn),
    booster: GROUND, boosterX: ms < T.drive[1] ? truckX : 0, boosterShown: ms > T.drive[0] ? 1 : 0, ship: SHIP_SEAT, tyres: tyreCarry(ms, T.hand, TYRES.booster, TYRES.ease * pace),
    mast: MAST_FULL, arms: armsOnShip(SHIP_SEAT), swing: lerp(1, FEED, ease(ms, T.release)), shipHeld: held ? 1 : 0,
  };
}

const outCubic = (p: number) => 1 - (1 - p) ** 3;
/** The tower going from one rest to another. The mast only comes or goes with the pad itself: up it stands first and then swings its arms out; down the arms fold first. */
export function towerTween(from: Pose, to: Pose): { ms: number; at: (ms: number) => Pick<Pose, (typeof TOWER_KEYS)[number]> } {
  const rise = to.mast > from.mast + 0.5, fold = to.mast < from.mast - 0.5;
  // The stack leaving: the feed arm holds on until it moves, then lets go.
  const letsGo = from.swing === FEED && to.swing === 0 && from.arms === to.arms;
  // The hose lets go at one pace from wherever it is (a tween begun again mid-way keeps it), and goes back in more slowly, once arms on their way down are past it.
  const out = to.hose > from.hose, wait = !out && from.arms !== to.arms ? UMBILICAL.clear : 0;
  const hose: Span = [wait, wait + Math.max(1, (out ? UMBILICAL.lead : UMBILICAL.back) * Math.abs(to.hose - from.hose))];
  const spans: Record<'mast' | 'swing' | 'arms' | 'hose', Span> = letsGo ? { mast: [0, 1], swing: [520, 1080], arms: [0, 1], hose } : rise ? { mast: [0, 260], swing: [220, 410], arms: from.mast ? [0, 600] : [0, 1], hose }
    : fold ? { mast: [180, 560], swing: [0, 220], arms: [0, 300], hose } : { mast: [0, 1], swing: [0, 220], arms: [0, 600], hose };
  const ms = Math.max(...Object.entries(spans).filter(([k]) => from[k as 'mast'] !== to[k as 'mast']).map(([, w]) => w[1]), 0);
  return {
    ms,
    at: (t) => ({
      mast: lerp(from.mast, to.mast, rise ? outCubic(at(t, spans.mast)) : ease(t, spans.mast)),
      swing: lerp(from.swing, to.swing, ease(t, spans.swing)),
      arms: lerp(from.arms, to.arms, ease(t, spans.arms)),
      // the arms let go at once and take hold only once they are round it
      shipHeld: to.shipHeld && at(t, spans.swing) >= 1 ? 1 : 0,
      boosterHeld: to.boosterHeld && at(t, spans.swing) >= 0.65 ? 1 : 0,
      // (its poses are timed already: letting go runs through them evenly)
      hose: lerp(from.hose, to.hose, out ? at(t, spans.hose) : ease(t, spans.hose)),
    }),
  };
}

/**
 * The service hose (the upper umbilical): from the mast's near rail to the ship, just under its window. It lets go in the last `lead` ms before
 * the engines light, inside the beat that is there already (it adds no wait), and goes back in over `back` ms when a stack stands again;
 * arms coming down past it are given `clear` ms first. `frame` is taken off a wait that was only estimated, so that it has let go by ignition.
 */
export const UMBILICAL = { lead: -umbilical.release[0][0], back: 320, clear: 300, frame: 17 } as const;

/** The hose `k` of the way from plugged in (0) to folded on the mast (1): turned this far clockwise about its pin (degrees), with this reach and depth. */
export function hoseAt(k: number): { deg: number; sx: number; sy: number } {
  const rows = umbilical.release, ms = lerp(rows[0][0], rows[rows.length - 1]![0], clamp(k, 0, 1));
  let i = 1;
  while (i < rows.length - 1 && rows[i]![0] < ms) i++;
  const a = rows[i - 1]!, b = rows[i]!, f = clamp((ms - a[0]) / (b[0] - a[0]), 0, 1);
  return { deg: lerp(a[1], b[1], f), sx: lerp(a[2], b[2], f), sy: lerp(a[3], b[3], f) };
}

/**
 * The hover count: how long from the frame the sequencer stands the tower up under the numbers (core/pad 'countdown': the only word of the count
 * the pad gets) to the engines lighting, at the end of the third number. The stage times the hose by it.
 */
export const countLeft = (countT: number, towerDur: number) => 3 * countT - Math.max(0, Math.min(0.5 * countT, 2 * countT - 1.15 * towerDur));

/**
 * The plume of a launch, in px at the pad's own size, heights above the button's top. The water of the deluge comes first, low and wide to both
 * sides; the engines turn it to a flat skirt of steam along the ground, and the smoke is thrown out along that and stands up in a bank on each
 * side, with a clear channel between the two where the stack, the tower and the flame are seen. The air (flight/atmos) draws it.
 */
export const PLUME = {
  /** The water comes on this long before the engines light (ms), and goes off once the stack is this far up (px) or this long after ignition (s). */
  lead: 600, offUp: 48, offAge: 3.2,
  /** The channel: its middle (px right of the pad's axis: the stack and the tower stand in it together), half its width near the ground and how fast it widens upward. */
  mid: 2, gap: 8, flare: 0.14,
  /** The smoke closes in behind the stack this long after its bells have gone by (s), over this much height (px). */
  curl: 0.4, shut: 30,
} as const;

/** Whether the deluge runs: `toGo` ms to ignition as far as the pad knows (Infinity: none is due), `age` s since ignition (under 0: not lit), `up` px the stack has climbed. */
export const delugeOn = (toGo: number, age: number, up: number) => (age < 0 ? toGo <= PLUME.lead : up < PLUME.offUp && age < PLUME.offAge);

/**
 * Half the width of the clear channel `h` px above the foot: none along the ground (the skirt of steam runs across it), then a V that opens
 * upward. `wake` is how high the stack's bells were a moment ago (0 while it stands): well under that the smoke has closed in again.
 */
export const plumeGap = (h: number, wake = 0) => (PLUME.gap + PLUME.flare * h) * smooth(clamp((h - 3) / 9, 0, 1)) * smooth(clamp((h - wake + PLUME.shut + 10) / PLUME.shut, 0, 1));
