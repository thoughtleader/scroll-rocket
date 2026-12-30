/**
 * The pad's choreography: where every part of the pad stands, at rest for a sequencer state and at each moment of a piece of pad work.
 * Pure: no DOM and no timers. Lengths are units of the rocket art's 24-wide frame (x 12 is the pad's axis, y 29.56 the button's top,
 * y down); times are ms from the start of the piece of work. The player (stage/padStage) and the flight read this and nothing else.
 */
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
};

/** The parts the tower's channel moves; the rest belong to the vehicles. */
export const TOWER_KEYS = ['mast', 'arms', 'swing', 'shipHeld', 'boosterHeld'] as const;
export const VEHICLE_KEYS = ['shipX', 'ship', 'boosterX', 'booster', 'boosterShown', 'truckX', 'truckShown', 'mount', 'deck'] as const;

const EMPTY: Pose = { shipX: 0, ship: SHIP_SEAT, boosterX: 0, booster: GROUND, boosterShown: 0, truckX: 0, truckShown: 0, mount: 0, deck: 0, mast: 0, arms: ARMS_LOW, swing: 0, shipHeld: 0, boosterHeld: 0 };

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

/** The one table. Each piece of work: its whole length, when the load changes hands, and the windows of its moves (ms). */
export const WORK = {
  delivery: { ms: 1160, hand: 640, roadOut: [0, 220], drive: [30, 570], leave: [640, 1000], roadIn: [940, 1160] },
  // the arms give under the booster and take it back up, heavily damped, and only then lower it
  clear: { ms: 1960, hand: 1320, roadOut: [40, 240], drive: [100, 620], yields: [0, 130], settles: [130, 480], lower: [560, 1320], release: [1320, 1540], leave: [1460, 1900], roadIn: [1760, 1960] },
  // the booster rolls in under the ship at the height it will stand at: neither moves up or down
  restack: { ms: 1180, hand: 700, roadOut: [80, 260], drive: [100, 640], leave: [720, 1080], roadIn: [980, 1180], release: [700, 940] },
} as const satisfies Record<PadWork, { ms: number; hand: number } & Record<string, number | Span>>;

/** The pose `ms` into a piece of work; `off` is how far right of the pad the truck is out of sight, `give` the arms' under a caught booster. */
export function workPose(work: PadWork, ms: number, off: number, give = giveFor(1 / px(1), 1)): Pose {
  if (work === 'delivery') {
    const T = WORK.delivery, truckX = visit(ms, off, T.drive, T.leave);
    const x = ms < T.drive[1] ? truckX : 0;
    return { ...EMPTY, truckX, truckShown: ms > T.drive[0] && ms < T.leave[1] ? 1 : 0, deck: road(ms, T.roadOut, T.roadIn), boosterX: x, booster: GROUND, boosterShown: 1, shipX: x, ship: SHIP_SEAT };
  }
  if (work === 'clear') {
    const T = WORK.clear, truckX = visit(ms, off, T.drive, T.leave);
    // (down and back to the catch's height, never above it: the carriage is at the top of the mast there)
    const h = lerp(HOLD, BED, ease(ms, T.lower)) - give * (ease(ms, T.yields) - ease(ms, T.settles));
    const held = ms < T.release[0];
    return {
      ...EMPTY, truckX, truckShown: ms > T.drive[0] && ms < T.leave[1] ? 1 : 0, deck: road(ms, T.roadOut, T.roadIn),
      booster: GROUND - h, boosterX: ms < T.leave[0] ? 0 : truckX, boosterShown: ms < T.leave[1] ? 1 : 0,
      mast: MAST_FULL, arms: armsOnBooster(GROUND - (held ? h : BED)), swing: lerp(1, OPEN, ease(ms, T.release)), boosterHeld: 1 - ease(ms, [T.release[0], T.release[0] + 110]),
    };
  }
  const T = WORK.restack, truckX = visit(ms, off, T.drive, T.leave);
  const held = ms < T.release[0];
  return {
    ...EMPTY, truckX, truckShown: ms > T.drive[0] && ms < T.leave[1] ? 1 : 0, deck: road(ms, T.roadOut, T.roadIn),
    booster: GROUND, boosterX: ms < T.drive[1] ? truckX : 0, boosterShown: ms > T.drive[0] ? 1 : 0, ship: SHIP_SEAT,
    mast: MAST_FULL, arms: armsOnShip(SHIP_SEAT), swing: lerp(1, FEED, ease(ms, T.release)), shipHeld: held ? 1 : 0,
  };
}

const outCubic = (p: number) => 1 - (1 - p) ** 3;
/** The tower going from one rest to another. The mast only comes or goes with the pad itself: up it stands first and then swings its arms out; down the arms fold first. */
export function towerTween(from: Pose, to: Pose): { ms: number; at: (ms: number) => Pick<Pose, (typeof TOWER_KEYS)[number]> } {
  const rise = to.mast > from.mast + 0.5, fold = to.mast < from.mast - 0.5;
  // The stack leaving: the feed arm holds on until it moves, then lets go.
  const letsGo = from.swing === FEED && to.swing === 0 && from.arms === to.arms;
  const spans: Record<'mast' | 'swing' | 'arms', Span> = letsGo ? { mast: [0, 1], swing: [520, 1080], arms: [0, 1] } : rise ? { mast: [0, 260], swing: [220, 410], arms: from.mast ? [0, 600] : [0, 1] }
    : fold ? { mast: [180, 560], swing: [0, 220], arms: [0, 300] } : { mast: [0, 1], swing: [0, 220], arms: [0, 600] };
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
    }),
  };
}
