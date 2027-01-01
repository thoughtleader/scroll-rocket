/** The rocket's state, one object for each part of it. Pure data: the frame loop owns the objects, the functions that work on them live beside it. */
import { createOrbit } from './orbit';
import { DEFAULTS, type Tune, type Tuned } from './tune';
import { createHullLight } from './wear';

export type Man = { kind: 'tumble' | 'side' | 'flip'; t0: number; dur: number; dir: number; n: number; acc: number };
export type Fx = { spin: number; ox: number; oy: number; thrust: number; flame: number | null; brake: boolean };
export const NO_FX: Fx = { spin: 0, ox: 0, oy: 0, thrust: 1, flame: null, brake: false };
/** One axis of the burn-and-coast law: 0 coast, 1 main burn, 2 braking burn. */
export type Ax = { m: 0 | 1 | 2; dir: number; vc: number; a: number; endT: number };
type Moon = { x: number; y: number; r: number; z?: number };

/** What the flight needs from the planet target (ScrollTarget's shared object fits). */
export type Sky = {
  on: boolean; left: number; moonN: number;
  /** The left edge of the canvas the planet and the 3D rocket are drawn in, window px. */
  glLeft: number;
  /** The planet where it settles, window px, and the 3D space it is drawn in (none: the flat planet). */
  pos?: { cx: number; cy: number; r: number }; gl?: unknown;
  /** How many times their resting pace the planet's moons go round at: above 1 while a scroll has spun it up. */
  whirl?: number;
  moonAt: (i: number, tau: number, out: Moon) => void;
  stow: { req: boolean; busy: boolean };
};

/** The window, the page, the pad (the launcher's glyph) and the pill round it, the gutter beside the grid. */
export type Dims = {
  vh: number; cw: number; sh: number; arrow: number; room: number;
  pad: { x: number; y: number; g: number; ok: boolean };
  pill: { l: number; t: number; r: number; b: number; ok: boolean };
  towerL: number;
};

export type World = Tuned & { dims: Dims; eligible: boolean; lastMeasure: number; far: number;
  /** How far the view has come in on the pad at a launch (1: not at all): everything there is drawn this much bigger, about the pad's foot. */
  zoom: number };
export const createWorld = (vh: number, cw: number, sh: number): World => ({
  tune: { ...DEFAULTS } as Tune, r3dCfg: 1, r3dBankCfg: 1, r3dDepthCfg: 1, r3dScaleCfg: 1, r3dPark: 0.55, r3dFloor: 12, r3dFadeCfg: 0,
  /** How far off the pad looks: its size as a share of its size close by (flight/padDepth). */
  far: 1, zoom: 1,
  dims: { vh, cw, sh, arrow: 0, room: 0, pad: { x: 0, y: 0, g: 20, ok: false }, pill: { l: 0, t: 0, r: 0, b: 0, ok: false }, towerL: 0 },
  eligible: false, lastMeasure: -1e9,
});

/** The ship: where it is, what it is doing and what its engines were asked for. The flight physics works on this and nothing else of its own. */
export const createShip = () => ({
  phase: 'pad' as 'pad' | 'chase' | 'land', stage: 'flop' as 'flop' | 'flip' | 'bounce',
  x: 0, y: 0, vx: 0, vy: 0, ang: 0, angV: 0, sCur: 1, liftT: -1, launchT: -1e9, acc: 0, rising: false, goAround: false, returning: false, inLane: false, thrNow: 0, plasmaCur: 0, scorch: 0, scorchTo: 0, visited: false, lostT: -1, poise: 0 as 0 | 1, poiseK: 0,
  // coming home (`landRound`: it was called out of an orbit, so the fall begins with the turn's beat; the flight sets it at every call)
  landWanted: false, landWhy: 'idle', landQuick: false, landRound: true, landShade: -1, homing: false, holdY: -1, x0: 0, y0: 0, yFlip: 0, vTerm: 600, landT: 0, anchorY: 0, bounceT: 0, touched: false, stowWaitT: -1,
  man: null as Man | null, manCount: 0, fxNow: NO_FX, jinkT: -1e9, near: 0,
  // The shy sidestep: the home point shifts (eased) away from a resting cursor and stays there; one sidestep per cooldown.
  shyOff: 0, shyTgt: 0, shyCool: -1e9, Tact: 0, Rx: 0, Ry: 0, rcsT: { r: -1e9 }, trailT: -1e9, homeAskT: -1e9,
  // The roll the hull shows on top of the roll program's, deg: the orbit's turn up over the poles (core/orbit `bank`), eased away where the orbit ends under it.
  bank: 0,
  // The step aside from a piece of wreckage coming down the hull (assets/dodge; flight/sats starts it, flight/flight makes it): its clock, ms (-1: none), the
  // way it steps in the window (a unit vector) and how far, px, the side of the hull that is (1 its right, -1 its left), how many of its thruster ticks have
  // fired, and when it was called off (clock ms, -1: it was not), from when what is left of it eases away. The step itself is in `fxNow` with the rest.
  dodge: { ms: -1, nx: 0, ny: 0, px: 0, side: 1, jets: 0, offT: -1 },
  // The two things of an orbit that keep well apart (core/orbit orbitQuiet): when the turn up over the poles was last being announced or made, and when
  // satellites were last on their way out (the flight's clock, ms; -1: not on this flight). Each waits for a quiet stretch after the other. `wait`: this flight
  // opens with the satellites and they have still to come, so the turn waits for them (flight/sats writes it; core/orbit turnWaits).
  apart: { turnT: -1, satsT: -1, wait: false },
  // How startled the ship is, 0 to 1: up as a piece of wreckage comes for it and it steps aside, back to 0 as it settles on its orbit again. Whatever draws
  // the porthole may open its iris by this much of the way from rest to wide.
  alarm: 0,
  // The propellant budget: it burns, then coasts. One axis is a little state machine: 0 coast, 1 main burn, 2 braking burn.
  bAx: { m: 0, dir: 0, vc: 0, a: 0, endT: -1e9 } as Ax, bAy: { m: 0, dir: 0, vc: 0, a: 0, endT: -1e9 } as Ax,
  // Every burn is logged [clock ms, axis, kind]; dv is the propellant used (px/s of velocity change, main engine included).
  fuel: { dv: 0, n: 0, log: [] as [number, string, string][] },
  angVPrev: 0, orbK: 0, orbKT: 0, tyF: 0, tyFL: -1, stepN: 0,
  // The orbit: a slow ellipse about the post (kinematic: no thrust, no puff, no fuel). Its offset is part of where the rocket is, and the post it steers to includes it.
  // A transfer ends ON it, moving along it (the braking burn ends at the orbit's own velocity), so it never arrives at rest.
  orb: { th: 0, wp: 0, ox: 0, oy: 0, vx: 0, vy: 0 }, // th: the orbit's angle, wp: the breathing's phase (both advance per fixed step, never per frame)
  // A transfer (stepXf): 0 orbit, 1 turn, 2 burn, 3 coast, 4 flip, 5 brake, 6 settle.
  xf: { ph: 0, tt: 0, t0: 0, endT: -1e9, ux: 0, uy: -1, vc: 0, aA: 0, aB: 0, want: 0, v0: 0, th: 0, thTop: 0, a0: 0, dA: 0, rd: 0.3, eox: 0, eoy: 0, thS: 0, so: 0, d0: 0, tl: 0, sub: 0 },
  // What the last frame's steps asked of the engines (summed over the steps), for the thruster puffs.
  out: { T: 0, rx: 0, ry: 0, h: 0 },
  // The frame's plan: where it is steering.
  ctl: { ty: 0, ty0: 0, tyRaw: 0, tx: 0, thumb: 0, station: false, legacy: true, coughF: 1, avx: 0, avy: 0, avd: 0 },
  // The small shift of its post round a moon (planAvoid).
  avoid: { x: 0, y: 0, hold: 0, next: 0 }, mAt: { x: 0, y: 0, r: 0 } as Moon,
  stowHoldT: -1, // when a departure from a park began waiting for the bay to stow (stepChase)
  // The small touches (flight/touches): the probe's kicks answered so far (-1: none read yet), and the phase the drawn ships' marks were last written in ('' : it has none of its own yet).
  kickSeen: -1, scarsIn: '' as '' | 'pad' | 'chase' | 'land', worn: false,
  // The light on its hull (core/wear): the heat of a flight home, which the flight steps (flight/touches), with the two faint things that pass over it: the
  // shade of a low cloud it comes down through (`shade`, below) and the planet's reflection along the steel on a close pass (the planet's own uniform: planet3d).
  hull: createHullLight(),
  // The shade of a cloud on the hull as the ship comes down through the low sky (flight/atmos writes it; whatever lights the hull may read it): `k` how
  // deep (0: none, 1: right under the middle of a heavy cloud), `y` where along the hull the cloud's middle is (drawing units from the ship's own middle, toward the nose).
  shade: { k: 0, y: 0 },
  scrolledOutT: -1, // when a scroll arrived while the bay was still out: the departure it asks for waits for the stow however long the thumb takes to leave the dead band
  tThumbPrev: 0, coughEnd: 0, coughNext: 0, smokeAcc: 0,
  // How it is drawn, which the flight reads too. r3d: the 3D flier has it. Depth scale: zf is how far into the scene it is (0 on the pad's plane, 1 at the planet's depth),
  // zN the gap between those planes (px of world), zK the size the camera gives it against its flat size (1 on the pad, about the near ratio at the planet).
  // Everything drawn in 2D on it or off it (plasma, puffs, the lane, the moons' clearance) scales by zK.
  r3d: false, zf: 0, zN: 0, zR: 0, zK: 1,
  // The way up with a booster (core/arc): how far along (1: over, or none), when the booster parted (clock ms, -1 not yet), how long the rest takes (s) and the share of that gone by.
  orbit: createOrbit(), shown: 1, homeSize: 1, // round the planet (core/orbit); its size as last drawn, whatever its depth, and as it was when it left for home
  // (`from`: how far along it was when the booster parted, where that was short of the usual place: the rest of the way starts there)
  // (`pace`: how fast the way's own clock runs on this step: 1 as planned; under 1 where the plan would have the ship faster than it may go, so the way takes
  // longer; over 1 where it would all but stand over the top, core/arc overPace)
  arc: { s: 1, t0: -1, T: 0, q: 0, up: 0, out: 0, low: 0, from: 0, pace: 1 },
});
export type Ship = ReturnType<typeof createShip>;

/** The visitor, as the rocket knows them. The mission: it stays out while they are engaged (any scroll, pointer, wheel, key, selection) and lands on one of four triggers. */
export const createMind = () => ({
  navT: -1e9, userT: -1e9, jumpOkT: -1e9, prevScrollY: 0, pointerHeld: false, engT: -1e9, stayFrom: -1e9, maxScroll: 0, prevPillD: Infinity,
  lastScroll: -1e9, engageT: -1e9,
  // Which source last re-armed the idle timer, readable on window.__planet3d.lastEng (that object is there in a dev build only), so a slow landing says why.
  lastEng: { src: 'none', t: -1e9 } as { src: string; t: number },
  lastMv: null as { x: number; y: number } | null, // the last pointer position that counted as engagement
  mouse: null as { x: number; y: number } | null, padInside: false, hoverPill: false, hoverHold: false,
});
export type Mind = ReturnType<typeof createMind>;

/** Fueling: the boil-off's level and timers. */
export const createVapor = () => ({ fuelLvl: 0, vm: 0, burstNext: 0, trickleNext: 0, shiver: false, iconBox: { l: 0, t: 0, w: 0, h: 0 } });
export type Vapor = ReturnType<typeof createVapor>;

/** The self-launch (flight/countdown.ts): dwell -> count -> liftoff. The grace is the wait after the pointer leaves mid-count. */
export const createCount = () => ({ cd: 'idle' as 'idle' | 'dwell' | 'count', cdDwell0: 0, cd0: 0, cdGraceEnd: -1, cdBlock: false, cdUi: false, heat: 0 });
export type Count = ReturnType<typeof createCount>;

/**
 * What the flight and the drawn ship tell each other about the gear's jobs (there is one ship, so one record; nothing here steps or draws by itself).
 * flight/sats asks, sets the switches and offers a panel; rocketParts3d takes what is asked when it can, moves the panel and says how it ended; sats3d
 * draws the panel and the satellite's pulse.
 */
export const gear = {
  /** What the flight would like the gear to do at its next chance: 0 nothing, 1 a relay through the satellites, 2 catch the panel offered below. Back to 0 as the gear takes it up. */
  ask: 0 as 0 | 1 | 2,
  /** How the one taken up ended: 0 not yet, 1 done (the relay went round, the panel is inside), 2 it did not come off. */
  did: 0 as 0 | 1 | 2,
  /** The gear looks for real things to work on (0: it works as it did without), and how many salvages in 100 are to miss. */
  jobs: 1, miss: 30,
  /** Dev checks: the gear to bring out next (1 dish, 2 probe, 3 arm), a panel to be set at the start of its pass whatever is about, and how that pass ends (0 by chance, 1 caught, 2 missed). */
  force: 0, staged: false, fate: 0 as 0 | 1 | 2,
  /** The satellite that shows a white pulse (-1: none) and how white, 0 to 1; and how many times the pack's time each of a relay's lights is held at its full. */
  lit: -1, white: 0, hold: 4,
  /**
   * The panel: `on` 0 none, 1 offered (still piece `i` of the swarm), 2 taken out of the swarm and moved by the ship, 3 let go, to be a piece of the swarm again.
   * Offered or let go: where it is from the planet's middle and how fast it passes the ship, px and px/s as the swarm has them. Taken: where it is in the planet's
   * scene, and how far the claw that has it has turned it on the page, rad.
   */
  panel: { on: 0 as 0 | 1 | 2 | 3, i: -1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, roll: 0, turn: 0, rate: 0, size: 1 },
};
export type Gear = typeof gear;
