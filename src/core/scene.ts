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
export const STACK = 33.8;
const BED = px(4.8), MOUNT_UP = px(8.8), HOLD = px(9);
export const MAST_FULL = px(44), MAST_SMALL = px(17);
/** Ship translate y: seated on a booster that stands on the button, and hanging in the arms. */
export const SHIP_SEAT = GROUND - STACK, SHIP_CATCH = -49.93;
/** Where today's icon rests in this frame: a px above the bells-on-button line (the stylesheet seats it by its optical middle). */
export const REST = -1.72;
/** How far each height is above today's seat on the bare button (units): what the flight adds to its launch and catch points. */
export const SEAT_LIFT = REST - SHIP_SEAT, CATCH_LIFT = REST - SHIP_CATCH;
/** Carriage translate y that puts the arms under a booster's fins, and under the ship. */
const armsOnBooster = (boosterY: number) => boosterY - 26.56;
const armsOnShip = (shipY: number) => shipY - 22.08;
export const BOOSTER_HELD = GROUND - HOLD;
/** The top of the arms' beam while they wait for or hold a booster. */
export const ARMS_CATCH_Y = 31.26 + armsOnBooster(BOOSTER_HELD);
const ARMS_LOW = armsOnBooster(GROUND), ARMS_FOLDED = -1.7 - (MAST_SMALL - px(5));
/** Swing of the arms: 0 folded into the mast, OPEN waiting for a catch, 1 closed. */
const OPEN = 0.3;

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
  /** Mast height above the button (0: no tower). */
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
  const up = s.tower !== 'off', folded = s.mast === 'folded';
  const boosterHere = s.boosterAt === 'pad' || s.boosterAt === 'arms';
  const shipHeld = s.ship === 'arms' || (s.ship === 'landing' && s.tower === 'caught') || (s.ship === 'pad' && s.tower === 'caught' && !s.stacked);
  const swing = !up || folded ? 0 : s.tower === 'open' ? OPEN : 1;
  // Where the carriage waits: round the stack on the pad, at the booster's catch while one is out, at the ship's otherwise.
  const arms = up && folded ? ARMS_FOLDED
    : s.boosterAt === 'arms' || (s.ship === 'flight' && s.boosterAt === 'flight') ? armsOnBooster(BOOSTER_HELD)
      : s.ship === 'landing' || s.ship === 'arms' || shipHeld ? armsOnShip(SHIP_CATCH) : ARMS_LOW;
  return {
    ...EMPTY,
    ship: s.ship === 'arms' || shipHeld ? SHIP_CATCH : SHIP_SEAT,
    booster: s.boosterAt === 'arms' ? BOOSTER_HELD : GROUND,
    boosterShown: boosterHere ? 1 : 0,
    mast: !up ? 0 : folded ? MAST_SMALL : MAST_FULL,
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

/** The one table. Each piece of work: its whole length, when the load changes hands, and the windows of its moves (ms). */
export const WORK = {
  delivery: { ms: 1290, hand: 710, roadOut: [0, 220], drive: [30, 570], mountUp: [450, 710], leave: [700, 1060], mountDown: [960, 1240], roadIn: [1070, 1290] },
  clear: { ms: 1560, hand: 920, roadOut: [40, 240], drive: [100, 620], lower: [620, 920], release: [920, 1140], leave: [1060, 1500], roadIn: [1360, 1560] },
  restack: { ms: 1430, hand: 960, roadOut: [80, 260], drive: [100, 580], mountUp: [420, 680], leave: [670, 1040], lower: [680, 960], release: [960, 1130], mountDown: [1110, 1430], roadIn: [1180, 1380] },
} as const satisfies Record<PadWork, { ms: number; hand: number } & Record<string, number | Span>>;

/** The pose `ms` into a piece of work; `off` is how far right of the pad the truck is out of sight. */
export function workPose(work: PadWork, ms: number, off: number): Pose {
  if (work === 'delivery') {
    const T = WORK.delivery, truckX = visit(ms, off, T.drive, T.leave);
    const mount = MOUNT_UP * ease(ms, T.mountUp) * (1 - ease(ms, T.mountDown));
    const h = ms < T.leave[0] ? Math.max(BED, mount) : mount;
    const x = ms < T.drive[1] ? truckX : 0;
    return { ...EMPTY, truckX, truckShown: ms > T.drive[0] && ms < T.leave[1] ? 1 : 0, mount, deck: road(ms, T.roadOut, T.roadIn), boosterX: x, booster: GROUND - h, boosterShown: 1, shipX: x, ship: GROUND - h - STACK };
  }
  if (work === 'clear') {
    const T = WORK.clear, truckX = visit(ms, off, T.drive, T.leave);
    const h = lerp(HOLD, BED, ease(ms, T.lower));
    const held = ms < T.release[0];
    return {
      ...EMPTY, truckX, truckShown: ms > T.drive[0] && ms < T.leave[1] ? 1 : 0, deck: road(ms, T.roadOut, T.roadIn),
      booster: GROUND - h, boosterX: ms < T.leave[0] ? 0 : truckX, boosterShown: ms < T.leave[1] ? 1 : 0,
      mast: MAST_FULL, arms: armsOnBooster(GROUND - (held ? h : BED)), swing: lerp(1, OPEN, ease(ms, T.release)), boosterHeld: 1 - ease(ms, [T.release[0], T.release[0] + 110]),
    };
  }
  const T = WORK.restack, truckX = visit(ms, off, T.drive, T.leave);
  const mount = MOUNT_UP * ease(ms, T.mountUp) * (1 - ease(ms, T.mountDown));
  const h = ms < T.leave[0] ? Math.max(BED, mount) : mount;
  const seatOnMount = GROUND - MOUNT_UP - STACK;
  const ship = ms < T.lower[1] ? lerp(SHIP_CATCH, seatOnMount, ease(ms, T.lower)) : GROUND - mount - STACK;
  const held = ms < T.release[0];
  return {
    ...EMPTY, truckX, truckShown: ms > T.drive[0] && ms < T.leave[1] ? 1 : 0, mount, deck: road(ms, T.roadOut, T.roadIn),
    booster: GROUND - h, boosterX: ms < T.drive[1] ? truckX : 0, boosterShown: ms > T.drive[0] ? 1 : 0, ship,
    mast: MAST_FULL, arms: armsOnShip(held ? ship : seatOnMount), swing: lerp(1, OPEN, ease(ms, T.release)), shipHeld: held ? 1 : 0,
  };
}

const outCubic = (p: number) => 1 - (1 - p) ** 3;
/** The tower going from one rest to another: up it stands first and then swings its arms out; down the arms fold first. */
export function towerTween(from: Pose, to: Pose): { ms: number; at: (ms: number) => Pick<Pose, (typeof TOWER_KEYS)[number]> } {
  const rise = to.mast > from.mast + 0.5, fold = to.mast < from.mast - 0.5;
  const spans: Record<'mast' | 'swing' | 'arms', Span> = rise ? { mast: [0, 260], swing: [220, 410], arms: from.mast ? [0, 600] : [0, 1] }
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
